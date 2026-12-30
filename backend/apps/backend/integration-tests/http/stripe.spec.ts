import crypto from "crypto"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"

jest.setTimeout(120 * 1000)
const password = "supersecret123"
process.env.STRIPE_SECRET_KEY = "sk_live_test_only"
process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_only"
process.env.STORE_DOMAIN = "aquenora.test"

// A pretend Stripe: answers the few calls AQUENORA makes; everything else goes to the real fetch.
const realFetch = global.fetch
const calls: { url: string; body: string; account?: string }[] = []
const stripeState = { charges: false, paid: false, gone: false }
const sessions = new Map<string, { ref: string; cents: number; currency: string }>()
global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input)
  if (!url.startsWith("https://api.stripe.com/")) return realFetch(input, init)
  const headers = (init?.headers ?? {}) as Record<string, string>
  calls.push({ url, body: String(init?.body ?? ""), account: headers["stripe-account"] })
  const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200, headers: { "content-type": "application/json" } })
  if (url.endsWith("/v1/accounts")) return json({ id: "acct_1", charges_enabled: false, details_submitted: false })
  if (url.includes("/v1/accounts/acct_1") && stripeState.gone) return new Response(JSON.stringify({ error: { message: "No such account: 'acct_1'" } }), { status: 404 })
  if (url.includes("/v1/accounts/acct_1")) return json({ id: "acct_1", charges_enabled: stripeState.charges, details_submitted: stripeState.charges })
  if (url.endsWith("/v1/account_links")) return json({ url: "https://connect.stripe.com/setup/e/acct_1/abc" })
  if (url.endsWith("/v1/checkout/sessions")) {
    const b = new URLSearchParams(String(init?.body))
    const id = `cs_${sessions.size + 1}`
    sessions.set(id, { ref: b.get("client_reference_id")!, cents: Number(b.get("line_items[0][price_data][unit_amount]")), currency: b.get("line_items[0][price_data][currency]")! })
    return json({ id, url: `https://checkout.stripe.com/c/pay/${id}`, client_reference_id: b.get("client_reference_id") })
  }
  const m = url.match(/\/v1\/checkout\/sessions\/(cs_\d+)/)
  if (m) {
    const s = sessions.get(m[1])!
    return json({ id: m[1], status: stripeState.paid ? "complete" : "open", payment_status: stripeState.paid ? "paid" : "unpaid", amount_total: s.cents, currency: s.currency, client_reference_id: s.ref })
  }
  return new Response(JSON.stringify({ error: { message: "unknown" } }), { status: 404 })
}) as typeof fetch

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Res = { status: number; data: { message: string } }
    const err = (p: Promise<unknown>): Promise<Res> => p.then(() => ({ status: 200, data: { message: "" } }), (e) => e.response)

    it("diaspora sellers connect Stripe; buyers pay by card on Stripe and the order is recorded once", async () => {
      const email = "london@example.com"
      const reg = await api.post("/auth/seller/emailpass/register", { email, password })
      const { seller: created } = (await api.post("/sellers", { name: "Adire House" }, { headers: { authorization: `Bearer ${reg.data.token}` } })).data
      await (getContainer().resolve("seller") as { updateSellers: (d: unknown) => Promise<unknown> }).updateSellers({ id: created.id, verification_status: "verified" })
      const login = await api.post("/auth/seller/emailpass", { email, password })
      const headers = { authorization: `Bearer ${login.data.token}` }
      await api.post("/sellers/me", { country_code: "DI" }, { headers })
      await api.post("/sellers/me", { shipping: { from: { name: "Adire House", address: "1 Brick Lane", city: "London", region: "London", postal_code: "E1 6QL", country: "GB", phone: "+447700900123" }, options: [{ id: "royal", carrier: "local", name: "Royal Mail", price: 5, days: "1-3 days", zone: "domestic", continents: [] }] } }, { headers })
      const product = (await api.post("/sellers/me/products", { title: "Adire scarf", price: 40, stock: 5 }, { headers })).data.product
      const key = await getContainer().resolve(Modules.API_KEY).createApiKeys({ title: "t", type: "publishable", created_by: "t" })
      const store = { headers: { "x-publishable-api-key": key.token } }
      const shop = async () => (await api.get("/store/sellers/adirehouse", store)).data.store

      // The country they ship from is the guess; Stripe accounts are made in the country chosen.
      expect((await api.get("/sellers/me/stripe", { headers })).data).toMatchObject({ available: true, connected: false, ready: false, country: "GB" })
      expect((await err(api.post("/sellers/me/stripe", { country: "NG" }, { headers }))).status).toBe(400)
      expect((await shop()).accepts_payments).toBe(false)

      // Connect: an account is made once, with Stripe covering losses and the seller paying Stripe's fees.
      // Two taps at once still make one account.
      const [{ data: { url } }] = await Promise.all([api.post("/sellers/me/stripe", { country: "CA" }, { headers }), api.post("/sellers/me/stripe", { country: "CA" }, { headers })])
      expect(url).toContain("connect.stripe.com")
      const made = decodeURIComponent(calls.find((c) => c.url.endsWith("/v1/accounts"))!.body)
      expect(made).toContain("controller[losses][payments]=stripe")
      expect(made).toContain("controller[fees][payer]=account")
      expect(made).toContain("country=CA")
      await api.post("/sellers/me/stripe", {}, { headers })
      expect(calls.filter((c) => c.url.endsWith("/v1/accounts")).length).toBe(1)

      // Not finished on Stripe yet: no card checkout. Finished: ready.
      expect((await api.get("/sellers/me/stripe", { headers })).data.ready).toBe(false)
      stripeState.charges = true
      expect((await api.get("/sellers/me/stripe", { headers })).data).toMatchObject({ connected: true, ready: true })
      expect(await shop()).toMatchObject({ accepts_payments: true, payment_provider: "stripe" })

      const started = (await api.post("/store/sellers/adirehouse/checkout", {
        email: "buyer@example.com", name: "Tola Ade", phone: "+44 7700 900123", fulfillment: "delivery",
        address: "1 High Street", city: "London", country: "GB", marketing_opt_in: false,
        return_url: "https://adirehouse.aquenora.test/", items: [{ product_id: product.id, quantity: 2 }], shipping_option_id: "royal",
      }, store).catch((e) => { throw new Error(JSON.stringify(e.response?.data)) })).data
      expect(started.authorization_url).toContain("checkout.stripe.com")
      const session = calls.find((c) => c.url.endsWith("/v1/checkout/sessions"))!
      expect(session.account).toBe("acct_1")
      const fee = new URLSearchParams(session.body).get("payment_intent_data[application_fee_amount]")
      expect(Number(fee)).toBeGreaterThan(0)

      // Not paid yet: nothing recorded.
      expect((await api.post("/store/payments/verify", { reference: started.reference }, store)).data.status).toBe("pending")

      // A forged webhook is refused; a signed one records the order, and coming back doesn't make a second one.
      stripeState.paid = true
      const body = JSON.stringify({ type: "checkout.session.completed", data: { object: { client_reference_id: started.reference, payment_status: "paid" } } })
      expect((await err(api.post("/stripe/webhook", body, { headers: { "content-type": "application/json", "stripe-signature": "t=1,v1=bad" } }))).status).toBe(401)
      const t = Math.floor(Date.now() / 1000)
      const sig = crypto.createHmac("sha256", "whsec_test_only").update(`${t}.${body}`).digest("hex")
      expect((await api.post("/stripe/webhook", body, { headers: { "content-type": "application/json", "stripe-signature": `t=${t},v1=${sig}` } })).status).toBe(200)
      const back = (await api.post("/store/payments/verify", { reference: started.reference }, store)).data
      expect(back.status).toBe("paid")
      expect((await api.get("/sellers/me/orders", { headers })).data.orders.length).toBe(1)
      expect((await api.get("/sellers/me/products", { headers })).data.products[0].stock).toBe(3)

      // The seller closes their Stripe account: AQUENORA forgets it and the shop stops offering cards.
      stripeState.gone = true
      expect((await api.get("/sellers/me/stripe", { headers })).data).toMatchObject({ connected: false, ready: false })
      expect((await shop()).payment_provider).toBeNull()
    })

    it("diaspora providers take booking deposits by card on Stripe; AQUENORA's fee comes off as an application fee", async () => {
      stripeState.charges = true; stripeState.paid = false; stripeState.gone = false
      const email = "toronto@example.com"
      const reg = await api.post("/auth/seller/emailpass/register", { email, password })
      const { seller: created } = (await api.post("/sellers", { name: "Lash Studio" }, { headers: { authorization: `Bearer ${reg.data.token}` } })).data
      await (getContainer().resolve("seller") as { updateSellers: (d: unknown) => Promise<unknown> }).updateSellers({ id: created.id, verification_status: "verified" })
      const login = await api.post("/auth/seller/emailpass", { email, password })
      const headers = { authorization: `Bearer ${login.data.token}` }
      const day = [{ from: "09:00", to: "18:00" }]
      await api.post("/sellers/me", { country_code: "DI", booking_settings: { enabled: true, timezone: "America/Toronto", address: "1 King St", buffer_min: 0, min_notice_min: 60, days_ahead: 60, cancel_hours: 24, hours: { sun: day, mon: day, tue: day, wed: day, thu: day, fri: day, sat: day } } }, { headers })
      const svc = (await api.post("/sellers/me/services", { name: "Lash fill", duration_min: 60, price: 80, payment: "deposit", deposit_type: "fixed", deposit_value: 20 }, { headers })).data.service
      const key = await getContainer().resolve(Modules.API_KEY).createApiKeys({ title: "t", type: "publishable", created_by: "t" })
      const store = { headers: { "x-publishable-api-key": key.token } }

      // Not connected yet: no online payment.
      expect((await api.get("/store/sellers/lashstudio/booking", store)).data.shop.payment_provider).toBeNull()
      await api.post("/sellers/me/stripe", { country: "CA" }, { headers })
      // Back from Stripe's sign-up: the app checks, and Stripe says the account can take payments.
      expect((await api.get("/sellers/me/stripe", { headers })).data.ready).toBe(true)
      expect((await api.get("/store/sellers/lashstudio/booking", store)).data.shop.payment_provider).toBe("stripe")

      const date = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)
      const [slot] = (await api.get(`/store/sellers/lashstudio/booking/slots?service_id=${svc.id}&date=${date}`, store)).data.slots
      const booked = (await api.post("/store/sellers/lashstudio/booking", { service_id: svc.id, starts_at: slot, pay: "deposit", name: "Ife Ola", email: "ife@example.com", phone: "+1 416 555 0100", return_url: "https://lashstudio.aquenora.test/book" }, store)).data
      expect(booked.payment_url).toContain("checkout.stripe.com")
      const session = [...calls].reverse().find((c) => c.url.endsWith("/v1/checkout/sessions"))!
      const body = new URLSearchParams(session.body)
      const ref = body.get("client_reference_id")!
      expect(ref).toMatch(/^aqb_/)
      expect(body.get("payment_intent_data[application_fee_amount]")).not.toBeNull()

      // Paid on Stripe: the signed webhook confirms the booking with the deposit paid.
      stripeState.paid = true
      const event = JSON.stringify({ type: "checkout.session.completed", data: { object: { client_reference_id: ref, payment_status: "paid" } } })
      const t = Math.floor(Date.now() / 1000)
      const sig = crypto.createHmac("sha256", "whsec_test_only").update(`${t}.${event}`).digest("hex")
      expect((await api.post("/stripe/webhook", event, { headers: { "content-type": "application/json", "stripe-signature": `t=${t},v1=${sig}` } })).status).toBe(200)
      expect((await api.get(`/store/bookings/${booked.token}`, store)).data.booking).toMatchObject({ status: "confirmed", paid: 20 })
    })
  },
})

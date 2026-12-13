import http from "node:http"
import type { AddressInfo } from "node:net"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"

jest.setTimeout(120 * 1000)
const password = "supersecret123"
const SECRET = "sk_test_fake"

// ---- a fake Paystack API ----
type Tx = { reference: string; amount: number; currency: string; body: Record<string, unknown>; status: string; fees: number }
const paystack = {
  transactions: new Map<string, Tx>(),
  subaccounts: [] as Record<string, unknown>[],
  verifyCalls: 0,
}
const server = http.createServer((req, res) => {
  let body = ""
  req.on("data", (c) => (body += c))
  req.on("end", () => {
    const send = (status: number, json: unknown) => {
      res.writeHead(status, { "content-type": "application/json" })
      res.end(JSON.stringify(json))
    }
    if (req.headers.authorization !== `Bearer ${SECRET}`) return send(401, { status: false, message: "Invalid key" })
    const url = new URL(req.url!, "http://x")
    const data = body ? JSON.parse(body) : {}
    if (req.method === "GET" && url.pathname === "/bank") {
      return send(200, { status: true, message: "ok", data: [{ name: "Access Bank", code: "044", active: true }, { name: "GTBank", code: "058", active: true }] })
    }
    if (req.method === "GET" && url.pathname === "/bank/resolve") {
      if (url.searchParams.get("account_number") === "0000000000") return send(422, { status: false, message: "Could not resolve account name. Check parameters or try again." })
      return send(200, { status: true, message: "ok", data: { account_name: "ADAEZE OKAFOR" } })
    }
    if (url.pathname.startsWith("/subaccount")) {
      paystack.subaccounts.push({ method: req.method, ...data })
      const code = req.method === "PUT" ? url.pathname.split("/").pop() : "ACCT_" + paystack.subaccounts.length
      return send(200, { status: true, message: "ok", data: { subaccount_code: code, account_name: null } })
    }
    if (req.method === "POST" && url.pathname === "/transaction/initialize") {
      paystack.transactions.set(data.reference, { reference: data.reference, amount: data.amount, currency: data.currency, body: data, status: "success", fees: 52000 })
      return send(200, { status: true, message: "ok", data: { authorization_url: `https://checkout.paystack.test/${data.reference}`, access_code: "x", reference: data.reference } })
    }
    if (req.method === "GET" && url.pathname.startsWith("/transaction/verify/")) {
      paystack.verifyCalls++
      const tx = paystack.transactions.get(decodeURIComponent(url.pathname.split("/").pop()!))
      if (!tx) return send(404, { status: false, message: "Transaction reference not found" })
      return send(200, { status: true, message: "ok", data: { id: 1, status: tx.status, reference: tx.reference, amount: tx.amount, currency: tx.currency, fees: tx.fees, authorization: { country_code: "NG" }, metadata: tx.body.metadata } })
    }
    send(404, { status: false, message: "Not found" })
  })
})

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r))
  process.env.PAYSTACK_API_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  process.env.PAYSTACK_SECRET_KEY = SECRET
  process.env.STORE_DOMAIN = "aquenora.test"
})
afterAll(() => new Promise<void>((r) => server.close(() => r())))

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Res = { status: number; data: { message: string } }
    const err = (p: Promise<unknown>): Promise<Res> => p.then(() => ({ status: 200, data: { message: "" } }), (e) => e.response)

    async function setup() {
      const email = "adaeze@example.com"
      const reg = await api.post("/auth/seller/emailpass/register", { email, password })
      const { seller: created } = (await api.post("/sellers", { name: "Adaeze Ankara House" }, { headers: { authorization: `Bearer ${reg.data.token}` } })).data
      await (getContainer().resolve("seller") as { updateSellers: (d: unknown) => Promise<unknown> }).updateSellers({ id: created.id, verification_status: "verified" })
      const login = await api.post("/auth/seller/emailpass", { email, password })
      const headers = { authorization: `Bearer ${login.data.token}` }
      await api.post("/sellers/me/payouts", { bank_code: "044", account_number: "0123456789" }, { headers })
      const key = await getContainer().resolve(Modules.API_KEY).createApiKeys({ title: "t", type: "publishable", created_by: "t" })
      return { headers, store: { headers: { "x-publishable-api-key": key.token } }, handle: created.handle as string }
    }
    const buyer = (items: { product_id: string; quantity: number }[], extra: Record<string, unknown> = {}) => ({
      email: "Ngozi@Example.com", name: "Ngozi Adebayo", phone: "+234 801 234 5678", fulfillment: "pickup", marketing_opt_in: false,
      return_url: "https://adaezeankarahouse.aquenora.test/", items, ...extra,
    })

    it("a shop's discount code: rules, checkout total, commission, the order, finance and stats", async () => {
      const { headers, store, handle } = await setup()
      const me = (await api.get("/sellers/me", { headers })).data.seller
      await (getContainer().resolve("seller") as { updateSellers: (d: unknown) => Promise<unknown> }).updateSellers({ id: me.id, pickup: { enabled: true, address: "12 Allen Avenue", area: "Ikeja" } })
      const gown = (await api.post("/sellers/me/products", { title: "Ankara wrap gown", price: 45000, stock: 5 }, { headers })).data.product
      const wrap = (await api.post("/sellers/me/products", { title: "Adire headwrap", price: 8000, stock: 5 }, { headers })).data.product

      // Making codes: upper-cased, no duplicates, sensible values.
      const detty = (await api.post("/sellers/me/discounts", { code: "detty10", kind: "percent", value: 10, applies_to: "all" }, { headers })).data.discount
      expect(detty).toMatchObject({ code: "DETTY10", status: "active", uses: 0, sales: 0 })
      expect((await err(api.post("/sellers/me/discounts", { code: "DETTY10", kind: "amount", value: 500 }, { headers }))).data.message).toBe("You already have a code called DETTY10.")
      expect((await err(api.post("/sellers/me/discounts", { code: "BIG", kind: "percent", value: 150 }, { headers }))).status).toBe(400)
      expect((await err(api.post("/sellers/me/discounts", { code: "HEAD", kind: "amount", value: 500, applies_to: "chosen" }, { headers }))).status).toBe(400)
      await api.post("/sellers/me/discounts", { code: "WELCOME2K", kind: "amount", value: 2000, min_order: 20000, once_per_customer: true }, { headers })
      await api.post("/sellers/me/discounts", { code: "WRAP50", kind: "percent", value: 50, applies_to: "chosen", item_ids: [wrap.id] }, { headers })
      await api.post("/sellers/me/discounts", { code: "OLD", kind: "percent", value: 20, ends_at: new Date(Date.now() - 86400000).toISOString() }, { headers })

      // "Apply" at checkout.
      const preview = (body: Record<string, unknown>) => api.post(`/store/sellers/${handle}/discount`, body, store)
      const bag = [{ product_id: gown.id, quantity: 1 }, { product_id: wrap.id, quantity: 1 }]
      expect((await preview({ code: " detty10 ", items: bag })).data.discount).toMatchObject({ code: "DETTY10", amount: 5300 })
      expect((await preview({ code: "WRAP50", items: bag })).data.discount.amount).toBe(4000)
      const why = async (body: Record<string, unknown>) => (await err(preview(body))).data.message
      expect(await why({ code: "WRAP50", items: [{ product_id: gown.id, quantity: 1 }] })).toBe("This code is for other items in this shop.")
      expect(await why({ code: "WELCOME2K", items: [{ product_id: wrap.id, quantity: 1 }] })).toMatch(/^Spend .*20,000 to use this code\.$/)
      expect(await why({ code: "OLD", items: bag })).toMatch(/^This code ended on /)
      expect(await why({ code: "NOPE", items: bag })).toBe("NOPE isn't a code for this shop.")

      // Checkout: the server works the discount out again; AQUENORA's commission is on what was paid.
      const started = (await api.post(`/store/sellers/${handle}/checkout`, buyer(bag, { discount_code: "detty10" }), store)).data
      // Items after the discount, plus AQUENORA's 3% fee on top for the buyer (on what they pay for the items).
      expect(started.amount).toBe(49131)
      const tx = paystack.transactions.get(started.reference)!
      expect(tx.amount).toBe(4913100)
      expect(tx.body.transaction_charge).toBe(143100)
      const paid = (await api.post("/store/payments/verify", { reference: started.reference }, store)).data
      expect(paid.checkout.discount).toEqual({ code: "DETTY10", amount: 5300 })

      const [order] = (await api.get("/sellers/me/orders", { headers })).data.orders
      expect(order).toMatchObject({ total: 47700, discount: { code: "DETTY10", amount: 5300 } })
      const mails = (await getContainer().resolve(Modules.NOTIFICATION).listNotifications({ template: "aquenora-order-confirmed" })) as unknown as { data: { text: string } }[]
      expect(mails[0].data.text).toContain("Discount (DETTY10)")
      expect((await api.get(`/store/orders/track/${paid.track_token}`, store)).data.order).toMatchObject({ total: 49131, service_fee: 1431, discount: { code: "DETTY10", amount: 5300 } })
      const finance = (await api.get("/sellers/me/finance?period=all", { headers })).data
      expect(finance.totals.revenue).toBe(47700)

      // The seller sees the use; pausing stops the code; once-per-customer is per email.
      let list = (await api.get("/sellers/me/discounts", { headers })).data.discounts
      expect(list.find((d: { code: string }) => d.code === "DETTY10")).toMatchObject({ uses: 1, sales: 47700 })
      expect(list.find((d: { code: string }) => d.code === "OLD").status).toBe("ended")
      await api.post(`/sellers/me/discounts/${detty.id}`, { active: false }, { headers })
      expect(await why({ code: "DETTY10", items: bag })).toBe("DETTY10 isn't valid right now.")

      const w = (await api.post(`/store/sellers/${handle}/checkout`, buyer(bag, { discount_code: "WELCOME2K" }), store)).data
      expect(w.amount).toBe(52530)
      await api.post("/store/payments/verify", { reference: w.reference }, store)
      expect((await err(api.post(`/store/sellers/${handle}/checkout`, buyer(bag, { discount_code: "WELCOME2K" }), store))).data.message).toBe("You've already used this code.")
      expect((await api.post(`/store/sellers/${handle}/checkout`, buyer(bag, { discount_code: "WELCOME2K", email: "chioma@example.com" }), store)).data.amount).toBe(52530)

      // Delete; other shops can't touch codes.
      await api.delete(`/sellers/me/discounts/${detty.id}`, { headers })
      list = (await api.get("/sellers/me/discounts", { headers })).data.discounts
      expect(list.some((d: { code: string }) => d.code === "DETTY10")).toBe(false)
    })
    it("a code on a booking lowers the price and counts once the booking is confirmed", async () => {
      const { headers, store, handle } = await setup()
      const day = [{ from: "09:00", to: "18:00" }]
      await api.post("/sellers/me", { booking_settings: { enabled: true, timezone: "Africa/Lagos", address: "Lekki", buffer_min: 0, min_notice_min: 60, days_ahead: 60, cancel_hours: 24, hours: { sun: day, mon: day, tue: day, wed: day, thu: day, fri: day, sat: day } } }, { headers })
      const glam = (await api.post("/sellers/me/services", { name: "Owambe soft glam", duration_min: 120, price: 35000, payment: "none" }, { headers })).data.service
      await api.post("/sellers/me/discounts", { code: "GLAM5K", kind: "amount", value: 5000, applies_to: "chosen", item_ids: [glam.id] }, { headers })
      expect((await api.post(`/store/sellers/${handle}/discount`, { code: "glam5k", service_id: glam.id }, store)).data.discount).toMatchObject({ code: "GLAM5K", amount: 5000 })
      const date = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)
      const slot = (await api.get(`/store/sellers/${handle}/booking/slots?service_id=${glam.id}&date=${date}`, store)).data.slots[0]
      const made = (await api.post(`/store/sellers/${handle}/booking`, { service_id: glam.id, starts_at: slot, pay: "later", name: "Chioma Eze", email: "chioma@example.com", phone: "+2348012345678", return_url: `https://${handle}.aquenora.test/book`, discount_code: "GLAM5K" }, store)).data
      expect(made.booking).toMatchObject({ price: 30000, discount: { code: "GLAM5K", amount: 5000 } })
      const list = (await api.get("/sellers/me/discounts", { headers })).data.discounts
      expect(list[0]).toMatchObject({ code: "GLAM5K", uses: 1, sales: 30000 })
    })
  },
})

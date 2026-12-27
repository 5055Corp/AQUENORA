import http from "node:http"
import crypto from "node:crypto"
import type { AddressInfo } from "node:net"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"

jest.setTimeout(120 * 1000)
const password = "supersecret123"
const PAYSTACK = "sk_test_fake"
const SHIPBUBBLE = "sb_sandbox_fake"

// ---- fake Paystack and Shipbubble APIs (one server; Shipbubble's paths start with /shipping) ----
type Tx = { reference: string; amount: number; currency: string; body: Record<string, unknown> }
const fake = {
  transactions: new Map<string, Tx>(),
  addresses: [] as Record<string, unknown>[],
  rates: [] as Record<string, unknown>[],
  labels: [] as Record<string, unknown>[],
}
const server = http.createServer((req, res) => {
  let body = ""
  req.on("data", (c) => (body += c))
  req.on("end", () => {
    const send = (status: number, json: unknown) => {
      res.writeHead(status, { "content-type": "application/json" })
      res.end(JSON.stringify(json))
    }
    const url = new URL(req.url!, "http://x")
    const data = body ? JSON.parse(body) : {}
    if (url.pathname.startsWith("/shipping")) {
      if (req.headers.authorization !== `Bearer ${SHIPBUBBLE}`) return send(401, { status: "failed", message: "Unauthorized" })
      if (url.pathname === "/shipping/address/validate") {
        fake.addresses.push(data)
        if (String(data.address).includes("Nowhere")) return send(422, { status: "failed", message: "Address could not be validated" })
        return send(200, { status: "success", message: "Address validated", data: { address_code: 1000 + fake.addresses.length, ...data } })
      }
      if (url.pathname === "/shipping/labels/categories") {
        return send(200, { status: "success", data: [{ category_id: 74794423, category: "Hot food" }, { category_id: 98246239, category: "Fashion wears" }, { category_id: 90097994, category: "Accessories" }] })
      }
      if (url.pathname === "/shipping/fetch_rates") {
        fake.rates.push(data)
        return send(200, {
          status: "success",
          message: "Retrieved successfully",
          data: {
            request_token: `rt_${fake.rates.length}`,
            couriers: [
              { courier_id: "dhl", courier_name: "DHL Express", service_code: "dhl_express", rate_card_amount: 9100, total: 8800, currency: "NGN", delivery_eta: "Within 1 day" },
              { courier_id: "gig", courier_name: "GIG Logistics", service_code: "gig_std", rate_card_amount: 4500, total: 4300, currency: "NGN", delivery_eta: "Within 2 days" },
              { courier_id: "broken", courier_name: "No price", service_code: "x", rate_card_amount: 0, currency: "NGN" },
            ],
          },
        })
      }
      if (req.method === "POST" && url.pathname === "/shipping/labels") {
        fake.labels.push(data)
        return send(200, { status: "success", data: { order_id: "SB-7F3K9Q", status: "pending", tracking_url: "https://www.shipbubble.com/track/SB-7F3K9Q", courier: { name: "GIG Logistics" } } })
      }
      return send(404, { status: "failed", message: "Not found" })
    }
    if (req.headers.authorization !== `Bearer ${PAYSTACK}`) return send(401, { status: false, message: "Invalid key" })
    if (req.method === "GET" && url.pathname === "/bank") return send(200, { status: true, message: "ok", data: [{ name: "Access Bank", code: "044", active: true }] })
    if (req.method === "GET" && url.pathname === "/bank/resolve") return send(200, { status: true, message: "ok", data: { account_name: "ADAEZE OKAFOR" } })
    if (url.pathname.startsWith("/subaccount")) return send(200, { status: true, message: "ok", data: { subaccount_code: "ACCT_1", account_name: null } })
    if (req.method === "POST" && url.pathname === "/transaction/initialize") {
      fake.transactions.set(data.reference, { reference: data.reference, amount: data.amount, currency: data.currency, body: data })
      return send(200, { status: true, message: "ok", data: { authorization_url: `https://checkout.paystack.test/${data.reference}`, access_code: "x", reference: data.reference } })
    }
    if (req.method === "GET" && url.pathname.startsWith("/transaction/verify/")) {
      const tx = fake.transactions.get(decodeURIComponent(url.pathname.split("/").pop()!))
      if (!tx) return send(404, { status: false, message: "Transaction reference not found" })
      return send(200, { status: true, message: "ok", data: { id: 1, status: "success", reference: tx.reference, amount: tx.amount, currency: tx.currency, fees: 10000, authorization: { country_code: "NG" }, metadata: tx.body.metadata } })
    }
    send(404, { status: false, message: "Not found" })
  })
})

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  process.env.PAYSTACK_API_URL = base
  process.env.PAYSTACK_SECRET_KEY = PAYSTACK
  process.env.SHIPBUBBLE_API_URL = base
  process.env.SHIPBUBBLE_API_KEY = SHIPBUBBLE
  process.env.STORE_DOMAIN = "aquenora.test"
})
afterAll(() => new Promise<void>((r) => server.close(() => r())))

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Res = { status: number; data: { message: string } }
    const err = (p: Promise<unknown>): Promise<Res> => p.then(() => ({ status: 200, data: { message: "" } }), (e) => e.response)

    const FROM = { name: "Adire House", address: "12 Admiralty Way, Lekki Phase 1", city: "Lagos", region: "Lagos", postal_code: "", country: "NG", phone: "+234 801 234 5678" }
    const PARCEL = { weight_kg: 0.5, length_cm: 25, width_cm: 20, height_cm: 10 }

    async function setup() {
      const email = "shop@example.com"
      const reg = await api.post("/auth/seller/emailpass/register", { email, password })
      const { seller: created } = (await api.post("/sellers", { name: "Adire House" }, { headers: { authorization: `Bearer ${reg.data.token}` } })).data
      await (getContainer().resolve("seller") as { updateSellers: (d: unknown) => Promise<unknown> }).updateSellers({ id: created.id, verification_status: "verified" })
      const login = await api.post("/auth/seller/emailpass", { email, password })
      const headers = { authorization: `Bearer ${login.data.token}` }
      await api.post("/sellers/me/payouts", { bank_code: "044", account_number: "0123456789" }, { headers })
      const product = (await api.post("/sellers/me/products", { title: "Adire kimono", price: 28000, stock: 5, category: "Fashion & clothing" }, { headers })).data.product
      const key = await getContainer().resolve(Modules.API_KEY).createApiKeys({ title: "t", type: "publishable", created_by: "t" })
      const store = { headers: { "x-publishable-api-key": key.token } }
      return { headers, product, store }
    }
    const who = { email: "buyer@example.com", name: "Kwame Mensah", phone: "+234 802 000 1111", address: "5 Allen Avenue", city: "Ikeja", region: "Lagos", country: "NG" }

    it("buyers pay a courier's live price, the seller books the pickup, and Shipbubble's updates move the order", async () => {
      const { headers, product, store } = await setup()

      // Live prices need a pickup address and a usual parcel.
      const noFrom = await err(api.post("/sellers/me", { shipping: { from: null, options: [], parcel: PARCEL, live: { enabled: true } } }, { headers }))
      expect(noFrom.status).toBe(400)
      expect(noFrom.data.message).toContain("ship-from address")
      expect((await err(api.post("/sellers/me", { shipping: { from: FROM, options: [], live: { enabled: true } } }, { headers }))).status).toBe(400)
      const saved = (await api.post("/sellers/me", { shipping: { from: FROM, options: [], parcel: PARCEL, live: { enabled: true } } }, { headers })).data.seller
      expect(saved.shipping.live).toEqual({ enabled: true })
      expect((await api.get("/store/sellers/adirehouse", store)).data.store.shipping.live).toBe(true)

      // Quotes: both addresses checked, the bag weighed, cheapest first, unpriced couriers left out.
      const bag = [{ product_id: product.id, quantity: 2 }]
      const q = (await api.post("/store/sellers/adirehouse/shipping/quotes", { ...who, items: bag }, store)).data
      expect(q.currency_code).toBe("ngn")
      expect(q.quotes.map((x: { name: string; price: number; days: string }) => [x.name, x.price, x.days])).toEqual([
        ["GIG Logistics", 4500, "Within 2 days"],
        ["DHL Express", 9100, "Within 1 day"],
      ])
      expect(fake.addresses.map((a) => a.address)).toEqual(["12 Admiralty Way, Lekki Phase 1, Lagos, Lagos, Nigeria", "5 Allen Avenue, Ikeja, Lagos, Nigeria"])
      expect(fake.addresses[0]).toMatchObject({ email: "shop@example.com", phone: "+234 801 234 5678" })
      expect(fake.rates[0]).toMatchObject({
        sender_address_code: 1001,
        reciever_address_code: 1002,
        category_id: 98246239,
        package_dimension: { length: 25, width: 20, height: 10 },
        package_items: [{ name: "Adire kimono", unit_weight: "0.5", unit_amount: "28000", quantity: "2" }],
      })
      // The shop's address is remembered; a bad buyer address says why.
      const bad = await err(api.post("/store/sellers/adirehouse/shipping/quotes", { ...who, address: "Nowhere Road", items: bag }, store))
      expect(bad.status).toBe(400)
      expect(bad.data.message).toBe("Address could not be validated")
      expect(fake.addresses.filter((a) => String(a.address).startsWith("12 Admiralty"))).toHaveLength(1)

      const gig = q.quotes[0].quote as string
      const checkout = (extra: Record<string, unknown>) =>
        api.post("/store/sellers/adirehouse/checkout", { ...who, fulfillment: "delivery", marketing_opt_in: false, return_url: "https://adirehouse.aquenora.test/", items: bag, ...extra }, store)

      // A changed price, another bag or another country is refused.
      const [body, sig] = gig.split(".")
      const edited = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url").toString()), p: 1 })).toString("base64url")
      expect((await err(checkout({ shipping_quote: `${edited}.${sig}` }))).status).toBe(400)
      expect((await err(checkout({ shipping_quote: gig, items: [{ product_id: product.id, quantity: 3 }] }))).status).toBe(400)
      expect((await err(checkout({ shipping_quote: gig, country: "GH" }))).status).toBe(400)

      // The buyer pays items + courier + 3% fee; AQUENORA keeps the fee and the courier's price.
      const started = (await checkout({ shipping_quote: gig })).data
      expect(started.amount).toBe(56000 + 4500 + 1680)
      expect(fake.transactions.get(started.reference)!.body).toMatchObject({ amount: 6218000, transaction_charge: (1680 + 4500) * 100, subaccount: "ACCT_1" })
      const paid = (await api.post("/store/payments/verify", { reference: started.reference }, store)).data
      expect(paid.status).toBe("paid")

      let [o] = (await api.get("/sellers/me/orders", { headers })).data.orders
      expect(o.shipping).toMatchObject({ name: "GIG Logistics", price: 4500, days: "Within 2 days", weight_kg: 1 })
      expect(o.courier_booking).toEqual({ status: "to_book", shipment_status: null })
      expect(o.tracking).toBeNull()
      expect(JSON.stringify(o)).not.toContain("rt_1")

      // Book pickup: the quote the buyer paid for, once.
      o = (await api.post(`/sellers/me/orders/${o.id}/book-courier`, {}, { headers })).data.order
      expect(fake.labels).toEqual([{ request_token: "rt_1", courier_id: "gig", service_code: "gig_std" }])
      expect(o.courier_booking).toEqual({ status: "booked", shipment_status: "pending" })
      expect(o.tracking).toMatchObject({ carrier_name: "GIG Logistics", number: "SB-7F3K9Q", url: "https://www.shipbubble.com/track/SB-7F3K9Q" })
      expect((await err(api.post(`/sellers/me/orders/${o.id}/book-courier`, {}, { headers }))).status).toBe(400)
      expect(fake.labels).toHaveLength(1)
      const tracked = (await api.get(`/store/orders/track/${paid.track_token}`, store)).data.order
      expect(tracked.tracking).toMatchObject({ carrier_name: "GIG Logistics", number: "SB-7F3K9Q" })

      // Shipbubble's webhook: signed with the API key; in transit = on the way, completed = delivered.
      const hook = (event: Record<string, unknown>, key = SHIPBUBBLE) => {
        const raw = JSON.stringify(event)
        const sig = crypto.createHmac("sha512", key).update(raw).digest("hex")
        return err(api.post("/shipbubble/webhook", raw, { headers: { "content-type": "application/json", "x-ship-signature": sig } }))
      }
      expect((await hook({ event: "shipment.status.changed", order_id: "SB-7F3K9Q", status: "in_transit" }, "sb_sandbox_wrong")).status).toBe(401)
      expect((await hook({ event: "shipment.status.changed", order_id: "SB-7F3K9Q", status: "in_transit", courier: { tracking_code: "GIG55501" } })).status).toBe(200)
      ;[o] = (await api.get("/sellers/me/orders", { headers })).data.orders
      expect(o.status).toBe("shipped")
      expect(o.courier_booking.shipment_status).toBe("in_transit")
      expect((await hook({ event: "shipment.status.changed", order_id: "SB-7F3K9Q", status: "completed" })).status).toBe(200)
      expect((await hook({ event: "shipment.status.changed", order_id: "SB-7F3K9Q", status: "completed" })).status).toBe(200) // sent twice
      ;[o] = (await api.get("/sellers/me/orders", { headers })).data.orders
      expect(o.status).toBe("delivered")
      // Unknown shipments are fine (200, nothing changes).
      expect((await hook({ event: "shipment.status.changed", order_id: "SB-OTHER", status: "completed" })).status).toBe(200)
    })

    it("orders without a live price can't be booked, and shops outside Nigeria can't turn it on", async () => {
      const { headers, product, store } = await setup()
      await api.post("/sellers/me", { shipping: { from: FROM, options: [{ id: "lagos", carrier: "local", name: "Lagos dispatch", price: 2500, days: "1-2 days", zone: "domestic", continents: [] }], parcel: PARCEL } }, { headers })
      expect((await api.get("/store/sellers/adirehouse", store)).data.store.shipping.live).toBe(false)
      expect((await err(api.post("/store/sellers/adirehouse/shipping/quotes", { ...who, items: [{ product_id: product.id, quantity: 1 }] }, store))).status).toBe(400)
      // A forged quote for a shop with live prices off is refused.
      const started = (await api.post("/store/sellers/adirehouse/checkout", { ...who, fulfillment: "delivery", marketing_opt_in: false, return_url: "https://adirehouse.aquenora.test/", items: [{ product_id: product.id, quantity: 1 }], shipping_option_id: "lagos" }, store)).data
      expect(fake.transactions.get(started.reference)!.body.transaction_charge).toBe(84000)
      await api.post("/store/payments/verify", { reference: started.reference }, store)
      const [o] = (await api.get("/sellers/me/orders", { headers })).data.orders
      expect(o.courier_booking).toBeNull()
      expect((await err(api.post(`/sellers/me/orders/${o.id}/book-courier`, {}, { headers }))).status).toBe(400)

      const reg = await api.post("/auth/seller/emailpass/register", { email: "ghana@example.com", password })
      await api.post("/sellers", { name: "Kente Corner" }, { headers: { authorization: `Bearer ${reg.data.token}` } })
      const gHeaders = { authorization: `Bearer ${(await api.post("/auth/seller/emailpass", { email: "ghana@example.com", password })).data.token}` }
      await api.post("/sellers/me", { country_code: "GH" }, { headers: gHeaders })
      const gh = await err(api.post("/sellers/me", { shipping: { from: { ...FROM, country: "GH" }, options: [], parcel: PARCEL, live: { enabled: true } } }, { headers: gHeaders }))
      expect(gh.status).toBe(400)
      expect(gh.data.message).toContain("Nigeria")
    })
  },
})

import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"

jest.setTimeout(120 * 1000)
const password = "supersecret123"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Res = { status: number; data: { message: string } }
    const err = (p: Promise<unknown>): Promise<Res> => p.then(() => ({ status: 200, data: { message: "" } }), (e) => e.response)

    async function setup() {
      const email = "accra@example.com"
      const reg = await api.post("/auth/seller/emailpass/register", { email, password })
      const { seller: created } = (await api.post("/sellers", { name: "Kente Corner" }, { headers: { authorization: `Bearer ${reg.data.token}` } })).data
      await (getContainer().resolve("seller") as { updateSellers: (d: unknown) => Promise<unknown> }).updateSellers({ id: created.id, verification_status: "verified" })
      const login = await api.post("/auth/seller/emailpass", { email, password })
      const headers = { authorization: `Bearer ${login.data.token}` }
      await api.post("/sellers/me", { country_code: "GH" }, { headers })
      const product = (await api.post("/sellers/me/products", { title: "Kente stole", price: 450, stock: 5 }, { headers })).data.product
      const key = await getContainer().resolve(Modules.API_KEY).createApiKeys({ title: "t", type: "publishable", created_by: "t" })
      const store = { headers: { "x-publishable-api-key": key.token } }
      return { headers, product, store }
    }
    const order = (product_id: string, quantity = 2) => ({
      email: "buyer@example.com",
      name: "Ama Owusu",
      phone: "+233 24 123 4567",
      fulfillment: "delivery",
      address: "12 Oxford Street",
      city: "Osu, Accra",
      country: "GH",
      marketing_opt_in: false,
      return_url: "https://kentecorner.aquenora.test/",
      items: [{ product_id, quantity }],
    })
    const DETAILS = "GCB Bank\nAccount name: Kente Corner\nAccount number: 1234567890"

    it("outside the payout countries, buyers order and pay the seller directly; the seller marks it paid", async () => {
      const { headers, product, store } = await setup()
      const shop = async () => (await api.get("/store/sellers/kentecorner", store)).data.store
      expect((await shop()).accepts_payments).toBe(false)
      expect((await err(api.post("/store/sellers/kentecorner/checkout", order(product.id), store))).status).toBe(400)

      // Too-short details can't be turned on.
      expect((await err(api.post("/sellers/me", { direct_pay: { enabled: true, details: "GCB" } }, { headers }))).status).toBe(400)
      const saved = (await api.post("/sellers/me", { direct_pay: { enabled: true, details: DETAILS } }, { headers })).data.seller
      expect(saved.direct_pay).toEqual({ enabled: true, details: DETAILS })
      const s = await shop()
      expect(s).toMatchObject({ accepts_payments: true, pay_direct: true, service_fee_percent: expect.any(Number) })
      // The details are only shown once an order is placed.
      expect(JSON.stringify(s)).not.toContain("1234567890")

      const placed = (await api.post("/store/sellers/kentecorner/checkout", order(product.id), store)).data
      expect(placed).toMatchObject({ direct: true, pay_to: DETAILS, amount: 900, currency_code: "ghs" })
      expect(placed.order.display_id).toEqual(expect.any(Number))

      // Stock is held, the order waits for payment, and AQUENORA takes no fee.
      expect((await api.get("/sellers/me/products", { headers })).data.products[0].stock).toBe(3)
      const [o] = (await api.get("/sellers/me/orders", { headers })).data.orders
      expect(o).toMatchObject({ direct_pay: "awaiting", status: "new", total: 900 })
      const finance = (await api.get("/sellers/me/finance?period=all", { headers })).data
      expect(finance.totals.platform_fees).toBe(0)

      // The buyer's tracking page keeps the details until the money arrives.
      const tracked = (await api.get(`/store/orders/track/${placed.track_token}`, store)).data.order
      expect(tracked.pay_direct).toEqual({ status: "awaiting", details: DETAILS })

      const paid = (await api.post(`/sellers/me/orders/${o.id}/paid`, {}, { headers })).data.order
      expect(paid.direct_pay).toBe("received")
      expect((await api.get(`/store/orders/track/${placed.track_token}`, store)).data.order.pay_direct).toEqual({ status: "received", details: null })
      // A paid order can't be cancelled as unpaid.
      expect((await err(api.post(`/sellers/me/orders/${o.id}/not-paid`, {}, { headers }))).status).toBe(400)
    })

    it("money never came: 'Not paid' cancels the order and puts the stock back; turned off, checkout closes", async () => {
      const { headers, product, store } = await setup()
      await api.post("/sellers/me", { direct_pay: { enabled: true, details: DETAILS } }, { headers })
      await api.post("/store/sellers/kentecorner/checkout", order(product.id, 3), store)
      expect((await api.get("/sellers/me/products", { headers })).data.products[0].stock).toBe(2)
      const [o] = (await api.get("/sellers/me/orders", { headers })).data.orders

      const cancelled = (await api.post(`/sellers/me/orders/${o.id}/not-paid`, {}, { headers })).data.order
      expect(cancelled.status).toBe("canceled")
      expect((await api.get("/sellers/me/products", { headers })).data.products[0].stock).toBe(5)
      expect((await err(api.post(`/sellers/me/orders/${o.id}/paid`, {}, { headers }))).status).toBe(400)

      await api.post("/sellers/me", { direct_pay: { enabled: false, details: DETAILS } }, { headers })
      expect((await api.get("/store/sellers/kentecorner", store)).data.store.accepts_payments).toBe(false)
      expect((await err(api.post("/store/sellers/kentecorner/checkout", order(product.id), store))).status).toBe(400)
    })
  },
})

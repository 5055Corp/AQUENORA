import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"

jest.setTimeout(120 * 1000)
const password = "supersecret123"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Res = { status: number; data: { message: string } }
    const err = (p: Promise<unknown>): Promise<Res> => p.then(() => ({ status: 200, data: { message: "" } }), (e) => e.response)

    async function seller(email: string, name: string) {
      const reg = await api.post("/auth/seller/emailpass/register", { email, password })
      const { seller: created } = (await api.post("/sellers", { name }, { headers: { authorization: `Bearer ${reg.data.token}` } })).data
      await (getContainer().resolve("seller") as { updateSellers: (d: unknown) => Promise<unknown> }).updateSellers({ id: created.id, verification_status: "verified" })
      const login = await api.post("/auth/seller/emailpass", { email, password })
      const headers = { authorization: `Bearer ${login.data.token}` }
      await api.post("/sellers/me", { country_code: "GH", direct_pay: { enabled: true, details: "GCB Bank 1234567890" } }, { headers })
      return headers
    }

    const SMALL = { weight_kg: 0.5, length_cm: 25, width_cm: 20, height_cm: 10 }

    it("shops set a usual parcel and products their own weight and box size", async () => {
      const headers = await seller("parcel@example.com", "Kente Corner")
      const saved = (await api.post("/sellers/me", { shipping: { from: null, options: [], parcel: SMALL } }, { headers })).data.seller
      expect(saved.shipping.parcel).toEqual(SMALL)
      expect((await err(api.post("/sellers/me", { shipping: { from: null, options: [], parcel: { weight_kg: 0 } } }, { headers }))).status).toBe(400)

      const created = (await api.post("/sellers/me/products", { title: "Kente stole", price: 450, stock: 5 }, { headers })).data.product
      expect(created.parcel).toBeNull()
      const heavy = { weight_kg: 3.25, length_cm: 50, width_cm: 40, height_cm: 30 }
      expect((await api.post(`/sellers/me/products/${created.id}`, { parcel: heavy }, { headers })).data.product.parcel).toEqual(heavy)
      // Other edits keep it; null goes back to the shop's usual parcel.
      expect((await api.post(`/sellers/me/products/${created.id}`, { price: 500 }, { headers })).data.product.parcel).toEqual(heavy)
      expect((await api.post(`/sellers/me/products/${created.id}`, { parcel: null }, { headers })).data.product.parcel).toBeNull()
      expect((await err(api.post(`/sellers/me/products/${created.id}`, { parcel: { ...heavy, height_cm: 0 } }, { headers }))).status).toBe(400)
    })

    it("sellers add a waybill number and buyers see it with the courier's tracking link", async () => {
      const headers = await seller("waybill@example.com", "Kente Corner")
      const other = await seller("other@example.com", "Other Shop")
      const product = (await api.post("/sellers/me/products", { title: "Kente stole", price: 450, stock: 5 }, { headers })).data.product
      const key = await getContainer().resolve(Modules.API_KEY).createApiKeys({ title: "t", type: "publishable", created_by: "t" })
      const store = { headers: { "x-publishable-api-key": key.token } }
      const placed = (
        await api.post(
          "/store/sellers/kentecorner/checkout",
          {
            email: "buyer@example.com", name: "Ama Owusu", phone: "+233 24 123 4567", fulfillment: "delivery",
            address: "12 Oxford Street", city: "Osu, Accra", country: "GH", marketing_opt_in: false,
            return_url: "https://kentecorner.aquenora.test/", items: [{ product_id: product.id, quantity: 1 }],
          },
          store
        )
      ).data
      const [o] = (await api.get("/sellers/me/orders", { headers })).data.orders
      expect(o.tracking).toBeNull()
      expect((await api.get(`/store/orders/track/${placed.track_token}`, store)).data.order.tracking).toBeNull()

      // Bad input and other shops are refused.
      expect((await err(api.post(`/sellers/me/orders/${o.id}/tracking`, { tracking: { carrier: "dhl", number: "<b>" } }, { headers }))).status).toBe(400)
      expect((await err(api.post(`/sellers/me/orders/${o.id}/tracking`, { tracking: { carrier: "gig", number: "GIG123", url: "http://x.test" } }, { headers }))).status).toBe(400)
      expect((await err(api.post(`/sellers/me/orders/${o.id}/tracking`, { tracking: { carrier: "dhl", number: "1234567890" } }, { headers: other }))).status).toBe(404)

      const updated = (await api.post(`/sellers/me/orders/${o.id}/tracking`, { tracking: { carrier: "dhl", number: "12 3456 7890" } }, { headers })).data.order
      expect(updated.tracking).toMatchObject({
        carrier: "dhl",
        carrier_name: "DHL",
        number: "12 3456 7890",
        url: "https://www.dhl.com/global-en/home/tracking/tracking-express.html?submit=1&tracking-id=1234567890",
      })
      const tracked = (await api.get(`/store/orders/track/${placed.track_token}`, store)).data.order
      expect(tracked.tracking).toMatchObject({ carrier_name: "DHL", number: "12 3456 7890", url: updated.tracking.url })

      // Other couriers use the seller's link; null removes the waybill.
      const gig = (await api.post(`/sellers/me/orders/${o.id}/tracking`, { tracking: { carrier: "gig", number: "gig123", url: "https://giglogistics.test/t/GIG123" } }, { headers })).data.order
      expect(gig.tracking).toMatchObject({ carrier_name: "GIG Logistics", number: "GIG123", url: "https://giglogistics.test/t/GIG123" })
      expect((await api.post(`/sellers/me/orders/${o.id}/tracking`, { tracking: null }, { headers })).data.order.tracking).toBeNull()
    })
  },
})

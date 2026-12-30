import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"

jest.setTimeout(120 * 1000)
const password = "supersecret123"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Res = { status: number; data: { message: string } }
    const err = (p: Promise<unknown>): Promise<Res> => p.then(() => ({ status: 200, data: { message: "" } }), (e) => e.response)
    const allWeek = { from: "08:00", to: "20:00" }
    const food = { enabled: true, hours: { sun: allWeek, mon: allWeek, tue: allWeek, wed: allWeek, thu: allWeek, fri: allWeek, sat: allWeek }, slot_minutes: 120, same_day_cutoff: null, days_ahead: 14, catering: true }

    async function setup() {
      const reg = await api.post("/auth/seller/emailpass/register", { email: "kemi@example.com", password })
      const { seller } = (await api.post("/sellers", { name: "Mama Kemi", category: "Food & drinks" }, { headers: { authorization: `Bearer ${reg.data.token}` } })).data
      // Ghana: no payout provider in tests, so orders use direct pay (the slot rules are the same).
      await (getContainer().resolve("seller") as { updateSellers: (d: unknown) => Promise<unknown> }).updateSellers({ id: seller.id, verification_status: "verified" })
      const headers = { authorization: `Bearer ${(await api.post("/auth/seller/emailpass", { email: "kemi@example.com", password })).data.token}` }
      await api.post("/sellers/me", { country_code: "GH", category: "Food & drinks", direct_pay: { enabled: true, details: "MTN MoMo 024 000 0000 (Kemi)" } }, { headers })
      const tray = (await api.post("/sellers/me/products", { title: "Party jollof tray", price: 450, stock: 1000, daily_limit: 3 }, { headers })).data.product
      const cake = (await api.post("/sellers/me/products", { title: "Birthday cake", price: 300, stock: 1000, notice_days: 2 }, { headers })).data.product
      const key = await getContainer().resolve(Modules.API_KEY).createApiKeys({ title: "t", type: "publishable", created_by: "t" })
      return { headers, tray, cake, store: { headers: { "x-publishable-api-key": key.token } } }
    }
    const order = (items: { product_id: string; quantity: number }[], food_slot?: { date: string; from: string }) => ({
      email: "ama@example.com", name: "Ama Owusu", phone: "+233 24 123 4567", fulfillment: "delivery", address: "12 Oxford Street", city: "Osu, Accra", country: "GH", marketing_opt_in: false,
      return_url: "https://mamakemi.aquenora.test/", items, ...(food_slot ? { food_slot } : {}),
    })

    it("food orders: day and slot required; daily limits, notice and catering requests", async () => {
      const { headers, tray, cake, store } = await setup()
      // Off: no slots page.
      expect((await err(api.get("/store/sellers/mamakemi/food", store))).status).toBe(404)
      await api.post("/sellers/me", { food_orders: food }, { headers })
      const page = (await api.get("/store/sellers/mamakemi/food", store)).data
      expect(page.days).toHaveLength(15)
      expect(page.limits[tray.id]).toEqual({ daily_limit: 3, notice_days: 0 })
      expect(page.limits[cake.id]).toEqual({ daily_limit: null, notice_days: 2 })
      const tomorrow = page.days[1]
      expect(tomorrow.slots[0]).toEqual({ from: "08:00", to: "10:00" })
      expect((await api.get("/store/sellers/mamakemi", store)).data.store.food_orders).toEqual({ enabled: true, catering: true })

      // A day and slot are required, and must exist.
      expect((await err(api.post("/store/sellers/mamakemi/checkout", order([{ product_id: tray.id, quantity: 1 }]), store))).data.message).toContain("Choose the day and time")
      expect((await err(api.post("/store/sellers/mamakemi/checkout", order([{ product_id: tray.id, quantity: 1 }], { date: tomorrow.date, from: "07:00" }), store))).status).toBe(400)
      // Cakes need 2 days' notice.
      expect((await err(api.post("/store/sellers/mamakemi/checkout", order([{ product_id: cake.id, quantity: 1 }], { date: tomorrow.date, from: "10:00" }), store))).data.message).toContain("needs 2 days' notice")

      // 3 trays a day: 2 then 1 fit; the 4th doesn't.
      const first = (await api.post("/store/sellers/mamakemi/checkout", order([{ product_id: tray.id, quantity: 2 }], { date: tomorrow.date, from: "12:00" }), store)).data
      expect(first.direct).toBe(true)
      expect((await err(api.post("/store/sellers/mamakemi/checkout", order([{ product_id: tray.id, quantity: 2 }], { date: tomorrow.date, from: "14:00" }), store))).data.message).toContain("Only 1 more")
      await api.post("/store/sellers/mamakemi/checkout", order([{ product_id: tray.id, quantity: 1 }], { date: tomorrow.date, from: "14:00" }), store)
      expect((await api.get("/store/sellers/mamakemi/food", store)).data.used[tomorrow.date][tray.id]).toBe(3)
      expect((await err(api.post("/store/sellers/mamakemi/checkout", order([{ product_id: tray.id, quantity: 1 }], { date: tomorrow.date, from: "16:00" }), store))).data.message).toContain("fully booked")

      // The seller sees the slot on the order.
      const mine = (await api.get("/sellers/me/orders", { headers })).data.orders
      expect(mine.map((o: { food_slot: { from: string } }) => o.food_slot.from).sort()).toEqual(["12:00", "14:00"])

      // Catering: saved for the seller, who marks it replied.
      expect((await err(api.post("/store/sellers/mamakemi/catering", { name: "Kofi", email: "kofi@example.com", phone: "+233 20 000 0000", occasion: "Wedding", event_date: "2027-01-17 14:00", guests: 150, menu: "Jollof, small chops", service: "delivery" }, store))).status).toBe(400)
      expect((await api.post("/store/sellers/mamakemi/catering", { name: "Kofi", email: "kofi@example.com", phone: "+233 20 000 0000", occasion: "Wedding", event_date: "2027-01-17 14:00", guests: 150, menu: "Jollof, small chops", service: "delivery", address: "Labadi Beach Hotel" }, store)).status).toBe(201)
      const [req] = (await api.get("/sellers/me/catering", { headers })).data.requests
      expect(req).toMatchObject({ occasion: "Wedding", guests: 150, status: "new" })
      expect((await api.post(`/sellers/me/catering/${req.id}`, { status: "replied" }, { headers })).data.request.status).toBe("replied")
    })
  },
})

import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import { createSellerOrderWorkflow } from "../../src/workflows/create-seller-order"
import { moderateReviewWorkflow } from "../../src/workflows/reviews"
import { sendReviewRequests } from "../../src/lib/review-requests"
import { reviewToken } from "../../src/lib/reviews"
import { tamper } from "../helpers/tamper"

jest.setTimeout(120 * 1000)
const password = "supersecret123"

beforeAll(() => {
  process.env.STORE_DOMAIN = "aquenora.test"
})

// A tiny real PNG (1x1), as base64.
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Res = { status: number; data: { message: string } }
    const err = (p: Promise<unknown>): Promise<Res> => p.then(() => ({ status: 200, data: { message: "" } }), (e) => e.response)
    const seller = () => getContainer().resolve("seller") as {
      updateSellers: (d: unknown) => Promise<unknown>
      listBookings: (f: unknown) => Promise<{ id: string }[]>
      updateBookings: (d: unknown) => Promise<unknown>
      listReviews: (f: unknown) => Promise<{ id: string; status: string; ask_at: Date }[]>
      updateReviews: (d: unknown) => Promise<unknown>
    }
    const mails = async () =>
      (await getContainer().resolve(Modules.NOTIFICATION).listNotifications({ template: "aquenora-review-request" })) as unknown as { to: string; data: { subject: string; text: string; html: string } }[]
    const tokenFrom = (text: string) => decodeURIComponent(/review=([^&\s]+)/.exec(text)![1])

    async function setup(name: string, email: string) {
      const reg = await api.post("/auth/seller/emailpass/register", { email, password })
      const { seller: created } = (await api.post("/sellers", { name }, { headers: { authorization: `Bearer ${reg.data.token}` } })).data
      const login = await api.post("/auth/seller/emailpass", { email, password })
      const key = await getContainer().resolve(Modules.API_KEY).createApiKeys({ title: "t", type: "publishable", created_by: "t" })
      return { headers: { authorization: `Bearer ${login.data.token}` }, store: { headers: { "x-publishable-api-key": key.token } }, sellerId: created.id as string, handle: created.handle as string }
    }

    it("a delivered order asks for a review the next day; the customer posts it once; the shop shows its rating", async () => {
      const { headers, store, sellerId, handle } = await setup("Adaeze Ankara House", "adaeze@example.com")
      const gown = (await api.post("/sellers/me/products", { title: "Ankara gown", price: 45000, stock: 5 }, { headers })).data.product
      const { result: order } = await createSellerOrderWorkflow(getContainer()).run({
        input: { seller_id: sellerId, email: "ngozi@example.com", customer_name: "Ngozi Adebayo", items: [{ product_id: gown.id, quantity: 1 }] },
      })
      // Not delivered yet: nothing to review.
      await api.post(`/sellers/me/orders/${order.id}`, { status: "shipped" }, { headers })
      expect(await seller().listReviews({ seller_id: sellerId })).toHaveLength(0)
      await api.post(`/sellers/me/orders/${order.id}`, { status: "delivered" }, { headers })
      const [queued] = await seller().listReviews({ seller_id: sellerId })
      expect(queued.status).toBe("waiting")
      // Asked a day later, not straight away.
      expect(await sendReviewRequests(getContainer())).toBe(0)
      expect(await sendReviewRequests(getContainer(), Date.now() + 25 * 3600000)).toBe(1)
      const [mail] = await mails()
      expect(mail.to).toBe("ngozi@example.com")
      expect(mail.data.subject).toBe("How was your order from Adaeze Ankara House?")
      expect(mail.data.text).toContain(`https://${handle}.aquenora.test?review=`)
      // Sent once only.
      expect(await sendReviewRequests(getContainer(), Date.now() + 26 * 3600000)).toBe(0)

      const token = tokenFrom(mail.data.text)
      expect((await err(api.get(`/store/reviews/${tamper(token)}`, store))).status).toBe(404)
      const page = (await api.get(`/store/reviews/${token}`, store)).data
      expect(page).toMatchObject({ shop: { name: "Adaeze Ankara House", handle }, review: { status: "asked", source: "order", item_title: "Ankara gown", suggested_name: "Ngozi A." } })

      expect((await err(api.post(`/store/reviews/${token}`, { rating: 6, name: "Ngozi A." }, store))).status).toBe(400)
      const posted = (await api.post(`/store/reviews/${token}`, { rating: 5, body: "Perfect fit, fast delivery!", name: "Ngozi A.", photo: { mime_type: "image/png", data: PNG } }, store)).data.review
      expect(posted).toMatchObject({ rating: 5, name: "Ngozi A.", body: "Perfect fit, fast delivery!", product_ids: [gown.id], source: "order" })
      expect(posted.photo).toMatch(/^http/)
      expect(posted).not.toHaveProperty("email")
      // Only once.
      expect((await err(api.post(`/store/reviews/${token}`, { rating: 1, name: "Ngozi A." }, store))).status).toBe(400)
      expect((await api.get(`/store/sellers/${handle}`, store)).data.store.rating).toEqual({ average: 5, count: 1 })
      const list = (await api.get(`/store/sellers/${handle}/reviews`, store)).data
      expect(list.summary).toEqual({ average: 5, count: 1, counts: [1, 0, 0, 0, 0] })
      expect(list.reviews[0]).toMatchObject({ name: "Ngozi A.", rating: 5 })
    })

    it("an appointment that has ended asks for a review; the seller replies and reports; AQUENORA hides it", async () => {
      const { headers, store, sellerId, handle } = await setup("Glam by Temi", "temi@example.com")
      const day = [{ from: "09:00", to: "18:00" }]
      await api.post("/sellers/me", { booking_settings: { enabled: true, timezone: "Africa/Lagos", address: "Lekki", buffer_min: 0, min_notice_min: 60, days_ahead: 60, cancel_hours: 24, hours: { sun: day, mon: day, tue: day, wed: day, thu: day, fri: day, sat: day } } }, { headers })
      const glam = (await api.post("/sellers/me/services", { name: "Owambe soft glam", duration_min: 150, price: 35000, payment: "none" }, { headers })).data.service
      const date = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)
      const slot = (await api.get(`/store/sellers/${handle}/booking/slots?service_id=${glam.id}&date=${date}`, store)).data.slots[0]
      await api.post(`/store/sellers/${handle}/booking`, { service_id: glam.id, starts_at: slot, pay: "later", name: "Chioma Eze", email: "chioma@example.com", phone: "+2348012345678", return_url: `https://${handle}.aquenora.test/book` }, store)

      // The confirmation names the shop (it used to say "{shop}").
      const booked = (await getContainer().resolve(Modules.NOTIFICATION).listNotifications({ template: "aquenora-booking" })) as unknown as { to: string; data: { subject: string; text: string } }[]
      const conf = booked.find((m) => m.to === "chioma@example.com")!
      expect(conf.data.subject).toBe("Your appointment with Glam by Temi is booked")
      expect(conf.data.text).toContain("Thank you for booking Owambe soft glam with Glam by Temi.")
      // Still upcoming: no review yet.
      await sendReviewRequests(getContainer())
      expect(await seller().listReviews({ seller_id: sellerId })).toHaveLength(0)
      // It took place yesterday.
      const [b] = await seller().listBookings({ seller_id: sellerId })
      await seller().updateBookings({ id: b.id, starts_at: new Date(Date.now() - 30 * 3600000), ends_at: new Date(Date.now() - 27 * 3600000) })
      // A walk-in the seller added (even with a customer email) is never asked: only real bookings.
      const walkIn = (await api.post("/sellers/me/bookings", { service_id: glam.id, starts_at: slot, name: "My Cousin", email: "cousin@example.com" }, { headers })).data.booking
      await seller().updateBookings({ id: walkIn.id, starts_at: new Date(Date.now() - 30 * 3600000), ends_at: new Date(Date.now() - 27 * 3600000) })
      await api.post(`/sellers/me/bookings/${walkIn.id}`, { action: "complete" }, { headers })
      // Paid nothing online and not marked done yet: not verified, so not asked.
      expect(await sendReviewRequests(getContainer())).toBe(0)
      // The seller marks it done: verified.
      await api.post(`/sellers/me/bookings/${b.id}`, { action: "complete" }, { headers })
      expect(await sendReviewRequests(getContainer())).toBe(1)
      expect((await mails()).some((m) => m.to === "cousin@example.com")).toBe(false)
      const mail = (await mails()).find((m) => m.to === "chioma@example.com")!
      expect(mail.data.subject).toBe("How was your appointment with Glam by Temi?")
      // Running again doesn't ask twice.
      expect(await sendReviewRequests(getContainer())).toBe(0)

      const token = tokenFrom(mail.data.text)
      expect((await api.get(`/store/reviews/${token}`, store)).data.review).toMatchObject({ source: "booking", item_title: "Owambe soft glam", suggested_name: "Chioma E." })
      await api.post(`/store/reviews/${token}`, { rating: 2, body: "Started late.", name: "Chioma E." }, store)

      // The seller's view: reply, edit the reply, report.
      let mine = (await api.get("/sellers/me/reviews", { headers })).data
      expect(mine.summary).toMatchObject({ average: 2, count: 1 })
      const id = mine.reviews[0].id
      expect(mine.reviews[0]).toMatchObject({ status: "posted", report_status: "none", service_id: glam.id })
      expect((await api.post(`/sellers/me/reviews/${id}`, { action: "reply", reply: "So sorry, Chioma." }, { headers })).data.review.reply).toBe("So sorry, Chioma.")
      expect((await api.post(`/sellers/me/reviews/${id}`, { action: "report", reason: "She arrived 40 minutes late herself" }, { headers })).data.review).toMatchObject({ report_status: "open" })
      // Other sellers can't touch it.
      const other = await setup("Other Shop", "other@example.com")
      expect((await err(api.post(`/sellers/me/reviews/${id}`, { action: "reply", reply: "x" }, { headers: other.headers }))).status).toBe(404)

      // AQUENORA hides it: gone from the shop, still listed (marked) for the seller.
      await moderateReviewWorkflow(getContainer()).run({ input: { id, action: "hide" } })
      expect((await api.get(`/store/sellers/${handle}/reviews`, store)).data.reviews).toHaveLength(0)
      expect((await api.get(`/store/sellers/${handle}`, store)).data.store.rating).toEqual({ average: 0, count: 0 })
      mine = (await api.get("/sellers/me/reviews", { headers })).data
      expect(mine.reviews[0].status).toBe("hidden")
    })

    it("refuses a fake photo", async () => {
      const { sellerId, store } = await setup("Shop Three", "three@example.com")
      // A review row made directly (as the job would), then the photo check.
      const sellers = getContainer().resolve("seller") as { createReviews: (d: unknown) => Promise<{ id: string }> }
      const r = await sellers.createReviews({ seller_id: sellerId, source: "order", source_id: "order_x", item_title: "Bag", email: "x@example.com", ask_at: new Date() })
      const bad = await err(api.post(`/store/reviews/${reviewToken(r.id)}`, { rating: 4, name: "X", photo: { mime_type: "image/png", data: Buffer.from("not really a png at all").toString("base64") } }, store))
      expect(bad.status).toBe(400)
    })
  },
})

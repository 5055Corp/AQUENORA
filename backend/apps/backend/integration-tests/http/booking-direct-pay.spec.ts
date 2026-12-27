import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import { expireDirectBookings } from "../../src/lib/booking-flow"

jest.setTimeout(120 * 1000)
const password = "supersecret123"

// Providers outside the payout countries: customers pay the deposit to the provider directly.
medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Res = { status: number; data: { message: string } }
    const err = (p: Promise<unknown>): Promise<Res> => p.then(() => ({ status: 200, data: { message: "" } }), (e) => e.response)
    const sellerModule = () => getContainer().resolve("seller") as {
      updateSellers: (d: unknown) => Promise<unknown>
      updateBookings: (d: unknown) => Promise<unknown>
      retrieveBooking: (id: string) => Promise<{ direct_pay: Record<string, unknown> }>
    }
    const mails = async () =>
      (await getContainer().resolve(Modules.NOTIFICATION).listNotifications({ template: "aquenora-booking" })) as unknown as { to: string; data: { subject: string; text: string } }[]

    const day = [{ from: "09:00", to: "18:00" }]
    const settings = {
      enabled: true, timezone: "Africa/Accra", address: "5 Oxford Street, Osu", buffer_min: 0, min_notice_min: 60, days_ahead: 60, cancel_hours: 24,
      hours: { sun: day, mon: day, tue: day, wed: day, thu: day, fri: day, sat: day },
    }
    const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
    const DETAILS = "MTN Mobile Money\n024 000 0000\nAma Mensah (Ama's Braids)"

    async function setup(direct = true) {
      const email = "ama@example.com"
      const reg = await api.post("/auth/seller/emailpass/register", { email, password })
      const { seller: created } = (await api.post("/sellers", { name: "Amas Braids" }, { headers: { authorization: `Bearer ${reg.data.token}` } })).data
      await sellerModule().updateSellers({ id: created.id, verification_status: "verified" })
      const login = await api.post("/auth/seller/emailpass", { email, password })
      const headers = { authorization: `Bearer ${login.data.token}` }
      await api.post("/sellers/me", { country_code: "GH", booking_settings: settings }, { headers })
      if (direct) await api.post("/sellers/me", { direct_pay: { enabled: true, details: DETAILS } }, { headers })
      const braids = (await api.post("/sellers/me/services", { name: "Knotless braids", duration_min: 240, price: 450, payment: "deposit", deposit_type: "fixed", deposit_value: 100 }, { headers })).data.service
      const wash = (await api.post("/sellers/me/services", { name: "Wash and blow-dry", duration_min: 60, price: 80, payment: "none" }, { headers })).data.service
      const key = await getContainer().resolve(Modules.API_KEY).createApiKeys({ title: "t", type: "publishable", created_by: "t" })
      const store = { headers: { "x-publishable-api-key": key.token } }
      return { headers, store, braids, wash }
    }
    const customer = (service_id: string, starts_at: string, pay: string, name = "Efua Boateng", email = "efua@example.com") => ({
      service_id, starts_at, pay, name, email, phone: "+233 24 123 4567", return_url: "https://amasbraids.aquenora.test/book",
    })
    const slotsOn = async (store: object, serviceId: string, date: string): Promise<string[]> =>
      (await api.get(`/store/sellers/amasbraids/booking/slots?service_id=${serviceId}&date=${date}`, store)).data.slots

    it("the customer books, sees how to pay the provider, and the provider marks the deposit paid", async () => {
      const { headers, store, braids, wash } = await setup()
      const page = (await api.get("/store/sellers/amasbraids/booking", store)).data
      // Deposit services are bookable again, with no AQUENORA fee; the details only come after booking.
      expect(page).toMatchObject({ pay_direct: true, fee_percent: 0 })
      expect(page.services.map((s: { name: string; pay_choices: string[] }) => [s.name, s.pay_choices])).toEqual([["Knotless braids", ["deposit", "full"]], ["Wash and blow-dry", ["later", "full"]]])
      expect(JSON.stringify(page)).not.toContain("024 000 0000")

      const date = inDays(3)
      const slots = await slotsOn(store, braids.id, date)
      const booked = (await api.post("/store/sellers/amasbraids/booking", customer(braids.id, slots[0], "deposit"), store)).data
      expect(booked.payment_url).toBeNull()
      expect(booked.booking).toMatchObject({ status: "confirmed", price: 450, paid: 0, owed: 450, direct_pay: { status: "awaiting", amount: 100, details: DETAILS, reference: expect.stringMatching(/^BK-[A-Z0-9]{6}$/) } })
      // Pay by: 24 hours from now (the appointment is days away).
      const payBy = new Date(booked.booking.direct_pay.pay_by).getTime()
      expect(Math.abs(payBy - (Date.now() + 86400000))).toBeLessThan(120000)
      // The time is held.
      expect(await slotsOn(store, braids.id, date)).not.toContain(slots[0])

      // The customer is emailed the details and reference; the provider is told to expect it.
      const ref = booked.booking.direct_pay.reference
      let sent = await mails()
      const mine = sent.find((m) => m.to === "efua@example.com")!
      expect(mine.data.subject).toMatch(/^Send your GHS\s100 to hold your booking/)
      expect(mine.data.text).toContain("024 000 0000")
      expect(mine.data.text).toContain(ref)
      expect(sent.find((m) => m.to === "ama@example.com")!.data.subject).toMatch(/waiting for GHS\s100/)

      // The customer's link keeps the details until it's paid.
      expect((await api.get(`/store/bookings/${booked.token}`, store)).data.booking.direct_pay).toMatchObject({ status: "awaiting", details: DETAILS })

      // The provider's list shows it waiting.
      const [row] = (await api.get("/sellers/me/bookings", { headers })).data.bookings
      expect(row.direct_pay).toMatchObject({ status: "awaiting", amount: 100, reference: ref })

      const paid = (await api.post(`/sellers/me/bookings/${row.id}`, { action: "deposit_paid" }, { headers })).data.booking
      expect(paid).toMatchObject({ status: "confirmed", paid: 100, owed: 350, direct_pay: { status: "received" } })
      expect((await api.get(`/store/bookings/${booked.token}`, store)).data.booking.direct_pay).toMatchObject({ status: "received", details: null })
      // Now the shop's own confirmation email goes out.
      sent = await mails()
      expect(sent.filter((m) => m.to === "efua@example.com").some((m) => m.data.subject.includes("is booked"))).toBe(true)
      expect((await err(api.post(`/sellers/me/bookings/${row.id}`, { action: "deposit_paid" }, { headers }))).status).toBe(400)
      expect((await err(api.post(`/sellers/me/bookings/${row.id}`, { action: "deposit_not_paid" }, { headers }))).status).toBe(400)

      // Cancelled in time by the customer: the deposit they paid is owed back.
      expect((await api.post(`/store/bookings/${booked.token}`, { action: "cancel" }, store)).data.booking).toMatchObject({ status: "cancelled", refund_due: 100 })

      // Pay-at-the-appointment services are unchanged: confirmed, nothing to send.
      const washSlots = await slotsOn(store, wash.id, inDays(4))
      const later = (await api.post("/store/sellers/amasbraids/booking", customer(wash.id, washSlots[0], "later"), store)).data
      expect(later.booking).toMatchObject({ status: "confirmed", direct_pay: null })
    })

    it("'Not paid' cancels the booking and frees the time", async () => {
      const { headers, store, braids } = await setup()
      const date = inDays(3)
      const [first] = await slotsOn(store, braids.id, date)
      const booked = (await api.post("/store/sellers/amasbraids/booking", customer(braids.id, first, "full"), store)).data
      expect(booked.booking.direct_pay).toMatchObject({ status: "awaiting", amount: 450 })
      const id = booked.token.split(".")[0]

      const cancelled = (await api.post(`/sellers/me/bookings/${id}`, { action: "deposit_not_paid" }, { headers })).data.booking
      expect(cancelled).toMatchObject({ status: "cancelled", cancelled_by: "seller", refund_due: 0, direct_pay: { status: "not_paid" } })
      expect(await slotsOn(store, braids.id, date)).toContain(first)
      expect((await mails()).some((m) => m.to === "efua@example.com" && m.data.text.includes("didn't receive your payment"))).toBe(true)
      expect((await err(api.post(`/sellers/me/bookings/${id}`, { action: "deposit_paid" }, { headers }))).status).toBe(400)
    })

    it("not paid in 24 hours: the booking is cancelled; the provider can still mark it paid while the time is free", async () => {
      const { headers, store, braids } = await setup()
      const date = inDays(3)
      const [first] = await slotsOn(store, braids.id, date)
      const a = (await api.post("/store/sellers/amasbraids/booking", customer(braids.id, first, "deposit"), store)).data
      const id = a.token.split(".")[0]

      // Not due yet: nothing happens.
      expect(await expireDirectBookings(getContainer())).toBe(0)
      const row = await sellerModule().retrieveBooking(id)
      await sellerModule().updateBookings({ id, direct_pay: { ...row.direct_pay, pay_by: new Date(Date.now() - 60000).toISOString() } })
      expect(await expireDirectBookings(getContainer())).toBe(1)
      expect((await api.get(`/store/bookings/${a.token}`, store)).data.booking).toMatchObject({ status: "cancelled", direct_pay: { status: "expired", details: null } })
      expect(await slotsOn(store, braids.id, date)).toContain(first)
      const sent = await mails()
      expect(sent.some((m) => m.to === "efua@example.com" && m.data.text.includes("didn't receive your"))).toBe(true)
      expect(sent.some((m) => m.to === "ama@example.com" && m.data.subject.includes("not paid"))).toBe(true)
      // Only once.
      expect(await expireDirectBookings(getContainer())).toBe(0)

      // The money did arrive late, and the time is still free: back on.
      expect((await api.post(`/sellers/me/bookings/${id}`, { action: "deposit_paid" }, { headers })).data.booking).toMatchObject({ status: "confirmed", paid: 100, direct_pay: { status: "received" } })

      // Expired again on another booking, but someone else took the time: it can't come back.
      const b = (await api.post("/store/sellers/amasbraids/booking", customer(braids.id, (await slotsOn(store, braids.id, date))[0], "deposit"), store)).data
      const bid = b.token.split(".")[0]
      const brow = await sellerModule().retrieveBooking(bid)
      await sellerModule().updateBookings({ id: bid, direct_pay: { ...brow.direct_pay, pay_by: new Date(Date.now() - 60000).toISOString() } })
      expect(await expireDirectBookings(getContainer())).toBe(1)
      await api.post("/store/sellers/amasbraids/booking", customer(braids.id, b.booking.starts_at, "deposit", "Akosua Darko", "akosua@example.com"), store)
      const clash = await err(api.post(`/sellers/me/bookings/${bid}`, { action: "deposit_paid" }, { headers }))
      expect(clash.status).toBe(400)
      expect(clash.data.message).toContain("Akosua Darko")
    })

    it("without direct pay switched on, deposit services can't be booked", async () => {
      const { store, braids } = await setup(false)
      const page = (await api.get("/store/sellers/amasbraids/booking", store)).data
      expect(page.pay_direct).toBe(false)
      expect(page.services.map((s: { name: string }) => s.name)).toEqual(["Wash and blow-dry"])
      const [first] = await slotsOn(store, braids.id, inDays(3))
      expect((await err(api.post("/store/sellers/amasbraids/booking", customer(braids.id, first, "deposit"), store))).status).toBe(400)
    })
  },
})

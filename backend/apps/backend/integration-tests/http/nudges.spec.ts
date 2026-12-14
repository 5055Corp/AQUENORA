import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import { dueStep, sendNudges } from "../../src/lib/seller-nudges"
import { sendHelpMessage } from "../../src/lib/help-message"
import { sendOffer } from "../../src/lib/seller-offers"

jest.setTimeout(120 * 1000)
const password = "supersecret123"
const DAY = 86400000

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    async function shop(email: string, name: string) {
      const reg = await api.post("/auth/seller/emailpass/register", { email, password })
      const seller = (await api.post("/sellers", { name }, { headers: { authorization: `Bearer ${reg.data.token}` } })).data.seller
      const headers = { authorization: `Bearer ${(await api.post("/auth/seller/emailpass", { email, password })).data.token}` }
      return { seller, headers }
    }
    const emails = async () => {
      const list = await getContainer().resolve(Modules.NOTIFICATION).listNotifications({ template: "aquenora-add-products" })
      // (Same-day "Reminder:" resends are checked on their own.)
      return list.map((n) => ({ to: n.to, subject: (n.data as { subject: string }).subject })).filter((m) => !m.subject.startsWith("Reminder:"))
    }

    it("which reminder is due: day 1, 3, 7, once each, never twice in a day", () => {
      const now = Date.parse("2027-01-10T09:00:00Z")
      const made = (days: number) => new Date(now - days * DAY)
      expect(dueStep({ created_at: made(0.5), nudges: null }, "schedule", now)).toBeNull()
      expect(dueStep({ created_at: made(1.2), nudges: null }, "schedule", now)).toBe("day1")
      expect(dueStep({ created_at: made(8), nudges: null }, "schedule", now)).toBe("day7")
      expect(dueStep({ created_at: made(3.1), nudges: { sent: [{ step: "day1", at: made(2).toISOString() }] } }, "schedule", now)).toBe("day3")
      expect(dueStep({ created_at: made(3.1), nudges: { sent: [{ step: "day3", at: made(1).toISOString() }] } }, "schedule", now)).toBeNull()
      expect(dueStep({ created_at: made(5), nudges: { sent: [{ step: "manual", at: made(0.2).toISOString() }] } }, "now", now)).toBeNull()
      expect(dueStep({ created_at: made(5), nudges: null }, "now", now)).toBe("manual")
      expect(dueStep({ created_at: made(0.01), nudges: null }, "now", now)).toBeNull()
      // "Send again" the same day: fine 2 hours later, not within the hour (a double tap).
      expect(dueStep({ created_at: made(5), nudges: { sent: [{ step: "manual", at: made(2 / 24).toISOString() }] } }, "again", now)).toBe("again")
      expect(dueStep({ created_at: made(5), nudges: { sent: [{ step: "manual", at: made(0.5 / 24).toISOString() }] } }, "again", now)).toBeNull()
    })

    it("'Remind all now' emails only empty shops, once a day; owner login needed", async () => {
      const empty = await shop("empty@example.com", "Mama Put Kitchen")
      const full = await shop("full@example.com", "Adire House")
      await api.post("/sellers/me/products", { title: "Wrap", price: 5000 }, { headers: full.headers })
      const sellerModule = getContainer().resolve("seller") as { updateSellers: (d: unknown) => Promise<unknown> }
      await sellerModule.updateSellers({ id: full.seller.id, verification_status: "verified" })

      const adminReg = await api.post("/auth/user/emailpass/register", { email: "owner@aquenora.com", password })
      const { createUserAccountWorkflow } = await import("@medusajs/medusa/core-flows")
      const authIdentityId = JSON.parse(Buffer.from(adminReg.data.token.split(".")[1], "base64").toString()).auth_identity_id
      await createUserAccountWorkflow(getContainer()).run({ input: { authIdentityId, userData: { email: "owner@aquenora.com" } } })
      const admin = { authorization: `Bearer ${(await api.post("/auth/user/emailpass", { email: "owner@aquenora.com", password })).data.token}` }

      expect(await api.get("/admin/nudges").then(() => 200, (e) => e.response.status)).toBe(401)
      // Visits across AQUENORA: store pages and the shopping home.
      const key = await getContainer().resolve(Modules.API_KEY).createApiKeys({ title: "t", type: "publishable", created_by: "t" })
      const store = { headers: { "x-publishable-api-key": key.token } }
      await api.post("/store/sellers/adirehouse/visit", { source: "whatsapp" }, store)
      await api.post("/store/sellers/adirehouse/visit", { source: "instagram" }, store)
      await api.post("/store/marketplace/visit", {}, store)
      const visits = (await api.get("/admin/visits", { headers: admin })).data
      expect(visits).toMatchObject({ stores: { total: 2 }, shop_home: { total: 1 }, top_stores: [{ handle: "adirehouse", visits: 2 }] })
      expect(visits.days).toHaveLength(14)
      expect(visits.sources.map((x: { name: string }) => x.name).sort()).toEqual(["instagram", "whatsapp"])
      expect(await api.get("/admin/visits").then(() => 200, (e) => e.response.status)).toBe(401)
      expect((await api.get("/admin/nudges", { headers: admin })).data).toEqual({ empty: 1, products: 1, services: 0, verify: 0, last_sent_at: null })

      // Shops younger than an hour aren't reminded yet.
      expect((await api.post("/admin/nudges", {}, { headers: admin })).data).toEqual({ sent: 0, empty: 1 })
      const later = Date.now() + 2 * 3600000
      expect(await sendNudges(getContainer(), "now", later)).toEqual({ sent: 1, empty: 1 })
      expect(await sendNudges(getContainer(), "now", later + 3600000)).toEqual({ sent: 0, empty: 1 })
      expect(await emails()).toEqual([{ to: "empty@example.com", subject: "Add your first product to Mama Put Kitchen 🛍️" }])
      expect((await api.get("/admin/nudges", { headers: admin })).data.last_sent_at).toBeTruthy()
      // "Send again" the same day (they may have missed it): not within the hour, then in a different look.
      expect(await sendNudges(getContainer(), "again", later + 1800000)).toEqual({ sent: 0, empty: 1 })
      expect(await sendNudges(getContainer(), "again", later + 2 * 3600000)).toEqual({ sent: 1, empty: 1 })
      const all = await getContainer().resolve(Modules.NOTIFICATION).listNotifications({ template: "aquenora-add-products" })
      const second = all.map((n) => n.data as { subject: string; html: string }).find((d) => d.subject.startsWith("Reminder:"))!
      expect(second.subject).toBe("Reminder: Add your first product to Mama Put Kitchen 🛍️")
      expect(second.html).toContain("Georgia")
      expect(second.html).toContain("In case you missed it")
      // The admin endpoint takes { again: true } (the last reminder was over an hour before "now").
      expect((await api.post("/admin/nudges", { again: true }, { headers: admin })).status).toBe(200)

      // The daily job: day 3 is due two days later; a product stops the reminders.
      expect(await sendNudges(getContainer(), "schedule", Date.now() + 3.2 * DAY)).toEqual({ sent: 1, empty: 1 })
      expect((await emails())[1]).toEqual({ to: "empty@example.com", subject: "Customers can't buy from Mama Put Kitchen yet" })
      // A product: no more "add products" reminders. Not verified yet: the "verify" reminder instead.
      await api.post("/sellers/me/products", { title: "Jollof", price: 3000 }, { headers: empty.headers })
      expect(await sendNudges(getContainer(), "schedule", Date.now() + 8 * DAY)).toEqual({ sent: 1, empty: 1 })
      expect((await emails())[2]).toEqual({ to: "empty@example.com", subject: "Mama Put Kitchen still can't take payments" })
      // Sent for verification: no more reminders while AQUENORA checks.
      await sellerModule.updateSellers({ id: empty.seller.id, verification_status: "pending" })
      expect(await sendNudges(getContainer(), "now", Date.now() + 10 * DAY)).toEqual({ sent: 0, empty: 0 })
    })

    it("'We're here to help': offers support and to build the store, not twice in 3 days", async () => {
      await shop("empty@example.com", "Mama Put Kitchen")
      const full = await shop("full@example.com", "Adire House")
      await api.post("/sellers/me/products", { title: "Wrap", price: 5000 }, { headers: full.headers })
      expect(await sendHelpMessage(getContainer(), "empty")).toEqual({ sent: 1, skipped: 0, matched: 1 })
      const list = await getContainer().resolve(Modules.NOTIFICATION).listNotifications({ template: "aquenora-help" })
      expect(list.map((n) => [n.to, (n.data as { subject: string }).subject])).toEqual([["empty@example.com", "We're here to help with Mama Put Kitchen"]])
      expect((list[0].data as { html: string }).html).toContain("Build my store for me")
      expect(await sendHelpMessage(getContainer(), "all")).toEqual({ sent: 1, skipped: 1, matched: 2 })
      expect(await sendHelpMessage(getContainer(), "all", Date.now() + 4 * DAY)).toEqual({ sent: 2, skipped: 0, matched: 2 })
    })

    it("offers by email: invite 3 friends (everyone), try Pro (live, verified, never tried); 14 days apart", async () => {
      await shop("empty@example.com", "Mama Put Kitchen")
      const full = await shop("full@example.com", "Adire House")
      await api.post("/sellers/me/products", { title: "Wrap", price: 5000 }, { headers: full.headers })
      const sellerModule = getContainer().resolve("seller") as { updateSellers: (d: unknown) => Promise<unknown> }
      await sellerModule.updateSellers({ id: full.seller.id, verification_status: "verified" })
      expect(await sendOffer(getContainer(), "referral")).toEqual({ sent: 2, skipped: 0, matched: 2 })
      expect(await sendOffer(getContainer(), "pro")).toEqual({ sent: 1, skipped: 0, matched: 1 })
      expect(await sendOffer(getContainer(), "pro")).toEqual({ sent: 0, skipped: 1, matched: 1 })
      const pro = await getContainer().resolve(Modules.NOTIFICATION).listNotifications({ template: "aquenora-offer-pro" })
      expect(pro.map((n) => [n.to, (n.data as { subject: string }).subject])).toEqual([["full@example.com", "Try AQUENORA Pro free for 14 days"]])
      const ref = await getContainer().resolve(Modules.NOTIFICATION).listNotifications({ template: "aquenora-offer-referral" })
      expect((ref[0].data as { html: string }).html).toContain("?ref=")
    })

    it("service providers with no services get an 'add your first service' reminder", async () => {
      const salon = await shop("salon@example.com", "Glow by Ada")
      const sellers = getContainer().resolve("seller") as {
        updateSellers: (d: unknown) => Promise<unknown>
        createBookingServices: (d: unknown) => Promise<unknown>
      }
      // Bookings on, products but no services: still reminded, about services.
      await api.post("/sellers/me/products", { title: "Hair oil", price: 4000 }, { headers: salon.headers })
      await sellers.updateSellers({ id: salon.seller.id, booking_settings: { enabled: true } })
      expect(await sendNudges(getContainer(), "now", Date.now() + 2 * 3600000)).toEqual({ sent: 1, empty: 1 })
      expect(await emails()).toEqual([{ to: "salon@example.com", subject: "Add your first service to Glow by Ada 📅" }])
      await sellers.createBookingServices({ seller_id: salon.seller.id, name: "Braids", duration_min: 180, price: 30000 })
      await sellers.updateSellers({ id: salon.seller.id, verification_status: "verified" })
      expect(await sendNudges(getContainer(), "now", Date.now() + 30 * 3600000)).toEqual({ sent: 0, empty: 0 })
    })

    it("News for sellers: the rate card news goes to service providers only, once each", async () => {
      const salon = await shop("salon@example.com", "Glow by Ada")
      const photo = await shop("photo@example.com", "Lens by Temi")
      await shop("goods@example.com", "Adire House")
      const sellerModule = getContainer().resolve("seller") as { updateSellers: (d: unknown) => Promise<unknown> }
      await sellerModule.updateSellers({ id: salon.seller.id, booking_settings: { enabled: true } })
      await sellerModule.updateSellers({ id: photo.seller.id, category: "Services & bookings" })

      const adminReg = await api.post("/auth/user/emailpass/register", { email: "owner2@aquenora.com", password })
      const { createUserAccountWorkflow } = await import("@medusajs/medusa/core-flows")
      const authIdentityId = JSON.parse(Buffer.from(adminReg.data.token.split(".")[1], "base64").toString()).auth_identity_id
      await createUserAccountWorkflow(getContainer()).run({ input: { authIdentityId, userData: { email: "owner2@aquenora.com" } } })
      const admin = { authorization: `Bearer ${(await api.post("/auth/user/emailpass", { email: "owner2@aquenora.com", password })).data.token}` }

      expect(await api.get("/admin/news").then(() => 200, (e) => e.response.status)).toBe(401)
      const [card] = (await api.get("/admin/news", { headers: admin })).data.news
      expect(card).toMatchObject({ id: "rate-card", eligible: 2, sent: 0, waiting: 2 })
      const news = async () => (await getContainer().resolve(Modules.NOTIFICATION).listNotifications({ template: "aquenora-news" })).map((n) => n.to).sort()

      expect((await api.post("/admin/news", { id: "rate-card", test: true }, { headers: admin })).data).toMatchObject({ sent: 1, test: true })
      expect(await news()).toEqual([process.env.ADMIN_ALERT_EMAIL || process.env.SUPPORT_EMAIL || "support@aquenora.com"])
      expect((await api.post("/admin/news", { id: "rate-card" }, { headers: admin })).data).toMatchObject({ sent: 2, skipped: 0, matched: 2 })
      expect((await news()).filter((t) => t !== (process.env.ADMIN_ALERT_EMAIL || process.env.SUPPORT_EMAIL || "support@aquenora.com"))).toEqual(["photo@example.com", "salon@example.com"])
      expect((await api.post("/admin/news", { id: "rate-card" }, { headers: admin })).data).toMatchObject({ sent: 0, skipped: 2 })
      expect((await api.get("/admin/news", { headers: admin })).data.news[0]).toMatchObject({ sent: 2, waiting: 0 })
      expect(await api.post("/admin/news", { id: "nope" }, { headers: admin }).then(() => 200, (e) => e.response.status)).toBe(404)
    })
  },
})

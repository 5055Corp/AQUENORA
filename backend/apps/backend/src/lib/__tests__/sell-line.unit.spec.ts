import { defaultBookingSettings, bookingConfirmedEmail, bookingUpdateEmail, sellerBookingEmail, type BookingRow } from "../bookings"
import { renderCampaignEmail } from "../campaign-email"
import { renderOrderConfirmation } from "../order-email"
import { planFor } from "../plans"
import { reviewRequestEmail } from "../reviews"
import { sellFor, sellLine } from "../sell-line"
import { backInStockEmail } from "../stock-alerts"

const now = new Date("2026-12-27T12:00:00Z")
const future = "2027-01-27T00:00:00Z"
const past = "2026-11-01T00:00:00Z"

describe("Sell like this on AQUENORA", () => {
  const prev = process.env.STORE_DOMAIN
  beforeAll(() => { process.env.STORE_DOMAIN = "aquenora.com" })
  afterAll(() => { process.env.STORE_DOMAIN = prev })

  it("follows the Powered by AQUENORA rule: Free and trial shops show it, paid Pro hides it", () => {
    const settings = { pro_commission_percent: 1, free_commission_percent: 3 } as never
    const cases = [
      { seller: { handle: "adire" }, shows: true }, // Free
      { seller: { handle: "adire", trial_ends_at: future }, shows: true }, // trial keeps it
      { seller: { handle: "adire", pro_paid_until: past }, shows: true }, // Pro lapsed: back
      { seller: { handle: "adire", pro_paid_until: future }, shows: false }, // paid Pro
    ]
    for (const c of cases) {
      expect(sellFor(c.seller, false, now) !== null).toBe(c.shows)
      expect(planFor(c.seller, settings, now).show_badge).toBe(c.shows)
    }
  })

  it("links to the home page with the shop's invite, in the right words", () => {
    const line = sellLine({ handle: "adire", services: false })
    expect(line.html).toContain('href="https://aquenora.com/?ref=adire&amp;from=email"')
    expect(line.html).toContain("Sell like this on AQUENORA")
    expect(line.text).toBe("\n\nSell like this on AQUENORA: https://aquenora.com/?ref=adire&from=email")
    expect(sellLine({ handle: "glow", services: true }).text).toContain("Take bookings like this on AQUENORA")
    expect(sellLine(null)).toEqual({ html: "", text: "" })
  })

  it("is in the order confirmation only for Free shops", () => {
    const base = { shopName: "Adire House", buyerName: "Ada", orderNo: 12, currency: "NGN", items: [{ title: "Scarf", quantity: 1, unit_price: 5000 }], pickup: false, madeToOrderDays: null, trackUrl: null }
    const free = renderOrderConfirmation({ ...base, sell: sellFor({ handle: "adire" }, false, now) })
    expect(free.html).toContain("Sell like this on AQUENORA")
    expect(free.text).toContain("?ref=adire")
    const pro = renderOrderConfirmation({ ...base, sell: sellFor({ handle: "adire", pro_paid_until: future }, false, now) })
    expect(pro.html).not.toContain("like this on AQUENORA")
    expect(pro.text).not.toContain("like this on AQUENORA")
  })

  it("is in buyer booking emails (not cancellations, not the provider's own emails)", () => {
    const b = {
      id: "bk_1", seller_id: "s1", service_id: "sv1", service_name: "Silk press", duration_min: 60,
      starts_at: "2027-01-10T10:00:00Z", ends_at: "2027-01-10T11:00:00Z", status: "confirmed", customer_name: "Ada", email: "ada@example.com",
      phone: "1", note: null, currency_code: "ngn", price: 20000, deposit: 0, paid: 20000, tips: 0, refund_due: 0, refunded_at: null, cancelled_by: null, rescheduled: 0,
    } as unknown as BookingRow
    const s = defaultBookingSettings("NG")
    const shop = { name: "Glow", handle: "glow" }
    expect(bookingConfirmedEmail(b, shop, s).html).toContain("Take bookings like this on AQUENORA")
    expect(bookingUpdateEmail(b, shop, s, "rescheduled").text).toContain("Take bookings like this on AQUENORA")
    expect(bookingUpdateEmail(b, shop, s, "cancelled").html).not.toContain("like this on AQUENORA")
    expect(sellerBookingEmail("me@glow.com", b, shop, s, "new").html).not.toContain("like this on AQUENORA")
    expect(bookingConfirmedEmail(b, { ...shop, pro_paid_until: "2999-01-01T00:00:00Z" }, s).html).not.toContain("like this on AQUENORA")
  })

  it("is in review requests and back-in-stock emails when given", () => {
    const review = reviewRequestEmail({ to: "a@b.c", name: "Ada", shopName: "Glow", item: "Silk press", source: "booking", link: "https://x/?review=1", sell: { handle: "glow", services: true } })
    expect(review.html).toContain("Take bookings like this on AQUENORA")
    const stock = backInStockEmail({ to: "a@b.c", shopName: "Adire", handle: "adire", productTitle: "Scarf", productHandle: "scarf", choice: "", sell: null })
    expect(stock.html).not.toContain("like this on AQUENORA")
  })

  it("marketing emails: Free shops get the line and logo, paid Pro only a tiny grey credit", () => {
    const base = { shopName: "Adire", subject: "New in", message: "Hello {name}", recipientName: "Ada", storeUrl: null, unsubscribeUrl: "https://api/unsub/t" }
    const free = renderCampaignEmail({ ...base, sell: { handle: "adire", services: false } })
    expect(free.html).toContain("Sell like this on AQUENORA")
    expect(free.html).toContain("from=campaign")
    expect(free.html).toContain("aquenora-logo-horizontal-light.png")
    expect(free.text).toContain("Sent with AQUENORA. Sell like this on AQUENORA: https://aquenora.com/?ref=adire&from=campaign")
    const pro = renderCampaignEmail({ ...base, sell: null })
    expect(pro.html).toContain('<span style="font-size:10px;color:#a8a196;">Sent with AQUENORA</span>')
    expect(pro.html).not.toContain("like this on AQUENORA")
    expect(pro.html).not.toContain("Illuminating possibilities")
    expect(pro.html).not.toContain("aquenora-logo")
    expect(pro.text.endsWith("Sent with AQUENORA")).toBe(true)
  })
})

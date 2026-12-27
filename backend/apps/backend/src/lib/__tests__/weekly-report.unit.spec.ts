import { change, isPaidOrder, offToken, pickTip, readOffToken, renderWeeklyReport, reportWeek, skipReason, weekLabel, weekNumbers, type ShopWeek, type TipFacts } from "../weekly-report"

// Monday Dec 28, 2026, 07:00 UTC: the report covers Mon Dec 21 to Sun Dec 27.
const NOW = new Date("2026-12-28T07:00:00Z")
const week = reportWeek(NOW)

const facts = (f: Partial<TipFacts> = {}): TipFacts => ({
  services: false, unverified: false, best_stock: null, past_buyers: 0, free_emails_left: 100, free_emails_per_month: 100,
  products_without_cost: 0, listed: true, services_without_addons: 0, services_count: 0, ...f,
})
const numbers = (w: Partial<ShopWeek> = {}): ShopWeek => ({
  visits: 20, prev_visits: 10, sources: [{ name: "instagram", count: 10 }, { name: "whatsapp", count: 10 }], orders: 2, prev_orders: 1,
  sales: 50000, prev_sales: 20000, bookings: 0, prev_bookings: 0, new_clients: 0, best: [], ...w,
})

describe("weekly shop report", () => {
  it("covers last Monday to Sunday, whichever day it runs", () => {
    expect(week.key).toBe("2026-12-21")
    expect(week.end.toISOString()).toBe("2026-12-28T00:00:00.000Z")
    expect(week.prevStart.toISOString()).toBe("2026-12-14T00:00:00.000Z")
    expect(reportWeek(new Date("2026-12-30T12:00:00Z")).key).toBe("2026-12-21")
    expect(weekLabel(week.start)).toBe("Dec 21 to Dec 27")
  })

  it("counts visits, paid orders, sales and best sellers for the week, and the week before", () => {
    const w = weekNumbers(
      {
        visits: [
          { day: "2026-12-21", source: "instagram", count: 30 },
          { day: "2026-12-27", source: "whatsapp", count: 10 },
          { day: "2026-12-28", source: "whatsapp", count: 99 }, // this week: not counted
          { day: "2026-12-15", source: "whatsapp", count: 25 },
        ],
        orders: [
          { created_at: "2026-12-22T10:00:00Z", status: "pending", items: [{ product_id: "p1", title: "Bone straight wig", quantity: 2, unit_price: 50000 }] },
          { created_at: "2026-12-23T10:00:00Z", status: "completed", metadata: { discount: { amount: 5000 } }, items: [{ product_id: "p2", title: "Edge brush", quantity: 3, unit_price: 5000 }, { product_id: "p1", title: "Bone straight wig", quantity: 1, unit_price: 50000 }] },
          { created_at: "2026-12-24T10:00:00Z", status: "canceled", items: [{ product_id: "p2", title: "Edge brush", quantity: 9, unit_price: 5000 }] },
          { created_at: "2026-12-24T11:00:00Z", status: "pending", metadata: { payment_method: "direct", direct_pay_status: "awaiting" }, items: [{ product_id: "p2", title: "Edge brush", quantity: 9, unit_price: 5000 }] },
          { created_at: "2026-12-16T10:00:00Z", status: "pending", items: [{ product_id: "p1", title: "Bone straight wig", quantity: 1, unit_price: 40000 }] },
        ],
        bookings: [],
        products: [{ id: "p1", title: "Bone Straight Wig 22\"", thumbnail: "https://files.example/p1.jpg" }],
        services: [],
      },
      week
    )
    expect(w.visits).toBe(40)
    expect(w.prev_visits).toBe(25)
    expect(w.sources[0]).toEqual({ name: "instagram", count: 30 })
    expect(w.orders).toBe(2)
    expect(w.prev_orders).toBe(1)
    expect(w.sales).toBe(100000 + 65000 - 5000)
    expect(w.prev_sales).toBe(40000)
    expect(w.best.map((b) => [b.name, b.count])).toEqual([["Bone Straight Wig 22\"", 3], ["Edge brush", 3]])
    expect(w.best[0].image).toBe("https://files.example/p1.jpg")
  })

  it("counts bookings, new clients and most-booked services for service providers", () => {
    const w = weekNumbers(
      {
        visits: [],
        orders: [],
        bookings: [
          { created_at: "2026-12-22T09:00:00Z", status: "confirmed", email: "ada@x.com", service_id: "s1", service_name: "Knotless braids" },
          { created_at: "2026-12-23T09:00:00Z", status: "completed", email: "Bola@x.com", service_id: "s1", service_name: "Knotless braids + curls" },
          { created_at: "2026-12-23T09:00:00Z", status: "pending", email: "c@x.com", service_id: "s2", service_name: "Lashes" },
          { created_at: "2026-12-24T09:00:00Z", status: "cancelled", email: "d@x.com", service_id: "s2", service_name: "Lashes" },
          { created_at: "2026-12-26T09:00:00Z", status: "confirmed", email: "e@x.com", service_id: "s2", service_name: "Lashes" },
          { created_at: "2026-11-01T09:00:00Z", status: "completed", email: "bola@x.com", service_id: "s2", service_name: "Lashes" },
        ],
        products: [],
        services: [{ id: "s1", name: "Knotless braids", images: ["https://files.example/s1.jpg"] }, { id: "s2", name: "Lashes" }],
      },
      week
    )
    expect(w.bookings).toBe(3)
    expect(w.new_clients).toBe(2) // Bola booked before
    expect(w.best.map((b) => [b.name, b.count, b.image])).toEqual([["Knotless braids", 2, "https://files.example/s1.jpg"], ["Lashes", 1, null]])
  })

  it("counts a pay-me-directly order only once the money is received", () => {
    expect(isPaidOrder({ created_at: "", status: "pending", metadata: { payment_method: "direct", direct_pay_status: "awaiting" } })).toBe(false)
    expect(isPaidOrder({ created_at: "", status: "pending", metadata: { payment_method: "direct", direct_pay_status: "received" } })).toBe(true)
    expect(isPaidOrder({ created_at: "", status: "canceled" })).toBe(false)
  })

  it("describes the change from the week before", () => {
    expect(change(118, 100)).toBe("up 18%")
    expect(change(95, 100)).toBe("down 5%")
    expect(change(10, 10)).toBe("same as the week before")
    expect(change(10, 0)).toBeNull()
  })

  it("picks the first tip that fits, and not last week's", () => {
    expect(pickTip(numbers(), facts({ unverified: true })).id).toBe("verify")
    expect(pickTip(numbers({ orders: 0 }), facts()).id).toBe("looking-not-buying")
    expect(pickTip(numbers({ bookings: 0 }), facts({ services: true })).id).toBe("looking-not-booking")
    const restock = pickTip(numbers(), facts({ best_stock: { name: "Edge brush", left: 2 } }))
    expect(restock.text).toContain("Edge brush has only 2 left")
    expect(pickTip(numbers({ sources: [{ name: "instagram", count: 18 }] }), facts()).text).toContain("Most of your visits came from Instagram")
    expect(pickTip(numbers({ sources: [{ name: "whatsapp", count: 18 }] }), facts()).text).toContain("Instagram and TikTok bio")
    expect(pickTip(numbers(), facts({ past_buyers: 12 })).text).toContain("12 past buyers")
    expect(pickTip(numbers(), facts({ past_buyers: 12, free_emails_left: 60 })).id).toBe("status") // already emailing this month
    expect(pickTip(numbers(), facts({ products_without_cost: 1 })).text).toContain("1 of your products has no cost price")
    expect(pickTip(numbers(), facts({ listed: false })).id).toBe("listed")
    expect(pickTip(numbers({ bookings: 2 }), facts({ services: true, services_count: 2, services_without_addons: 2 })).id).toBe("addons")
    // Same as last week: the next one that fits.
    expect(pickTip(numbers(), facts({ unverified: true, listed: false }), "verify").id).toBe("listed")
    expect(pickTip(numbers(), facts(), "status").id).toBe("bio")
    expect(pickTip(numbers(), facts(), "bio").id).toBe("status")
  })

  it("only signs off-links for the shop they belong to", () => {
    process.env.WEEKLY_REPORT_SECRET = "test-secret"
    const t = offToken("sel_123")
    expect(readOffToken(t)).toBe("sel_123")
    expect(readOffToken(t.replace("sel_123", "sel_456"))).toBeNull()
    expect(readOffToken("sel_123")).toBeNull()
    expect(readOffToken("sel_123.short")).toBeNull()
  })

  it("skips turned-off, empty and suspended shops, and never sends twice in a week", () => {
    const s = { suspended_at: null, email: "a@b.com", weekly_report_off: false, weekly_report: null }
    expect(skipReason(s, true, week.key)).toBeNull()
    expect(skipReason({ ...s, weekly_report_off: true }, true, week.key)).toBe("turned off")
    expect(skipReason(s, false, week.key)).toBe("empty shop")
    expect(skipReason({ ...s, suspended_at: new Date() }, true, week.key)).toBe("suspended")
    expect(skipReason({ ...s, weekly_report: { last_week: week.key } }, true, week.key)).toBe("already sent")
  })

  it("writes the email: numbers, best sellers, tip and the turn-off link (shop name escaped)", () => {
    const tip = { id: "status", title: "Share your link this week", text: "Post your shop link on your WhatsApp Status." }
    const m = renderWeeklyReport({
      shopName: "Ada's <Wigs>", currency: "ngn", services: false, label: "Dec 21 to Dec 27", offUrl: "https://api.example/weekly-report/off/x",
      week: numbers({ visits: 124, prev_visits: 105, orders: 6, best: [{ id: "p1", name: "Bone straight wig", count: 4, image: null }] }), tip,
    })
    expect(m.subject).toBe("How Ada's <Wigs> did last week: 124 visits, 6 orders")
    expect(m.html).toContain("Ada&#39;s &lt;Wigs&gt;")
    expect(m.html).not.toContain("<Wigs>")
    expect(m.html).toContain("up 18%")
    expect(m.html).toContain("Bone straight wig")
    expect(m.html).toContain("Share your link this week")
    expect(m.html).toContain("https://api.example/weekly-report/off/x")
    expect(m.text).toContain("Visits: 124 (up 18%)")
    expect(m.headers["List-Unsubscribe"]).toBe("<https://api.example/weekly-report/off/x>")
    // Nothing running low: no empty section.
    expect(m.html).not.toContain("Running low")

    const quiet = renderWeeklyReport({ shopName: "Ada's Wigs", currency: "ngn", services: false, label: "Dec 21 to Dec 27", offUrl: "u", week: numbers({ visits: 0, orders: 0, sources: [] }), tip })
    expect(quiet.subject).toBe("Ada's Wigs last week, and one tip")
    expect(quiet.html).toContain("had a quiet week")

    const services = renderWeeklyReport({ shopName: "Glow Studio", currency: "ngn", services: true, label: "Dec 21 to Dec 27", offUrl: "u", week: numbers({ orders: 0, bookings: 9, new_clients: 3 }), tip })
    expect(services.subject).toBe("How Glow Studio did last week: 20 visits, 9 bookings")
    expect(services.html).toContain("3 new clients")
    expect(services.html).not.toContain(">Orders<")
  })

  it("lists running-low products with Add stock links", () => {
    const tip = { id: "status", title: "Share your link", text: "Post it." }
    const m = renderWeeklyReport({
      shopName: "Ada", currency: "ngn", services: false, label: "Dec 21 to Dec 27", offUrl: "u", week: numbers(), tip,
      low: [{ product_id: "p9", name: "Body wave wig (22 inch)", left: 0 }, { product_id: "p2", name: "Adire tote", left: 2 }],
    })
    expect(m.html).toContain("Running low")
    expect(m.html).toContain("?restock=p9")
    expect(m.html).toContain("Sold out")
    expect(m.text).toContain("Adire tote: 2 left")
  })
})

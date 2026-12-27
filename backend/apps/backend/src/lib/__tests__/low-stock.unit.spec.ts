import { lowItems, lowStockChange, lowStockEmail, lowStockPushes, syncLowAlerted, warnAt } from "../low-stock"
import { runningLow } from "../weekly-report"

const wig = (stocks: number[], extra: Record<string, unknown> = {}) => ({
  stock: stocks.reduce((a, n) => a + n, 0),
  options: { stock_per_choice: true, groups: [{ name: "Length", choices: stocks.map((stock, i) => ({ label: `${18 + i * 2} inch`, stock })) }] },
  ...extra,
})

describe("warn me at", () => {
  it("is 3 when never set, off at 0, and off for made-to-order and digital products", () => {
    expect(warnAt({ stock: 10 })).toBe(3)
    expect(warnAt({ stock: 10, warn_at: 5 })).toBe(5)
    expect(warnAt({ stock: 10, warn_at: 0 })).toBe(0)
    expect(warnAt({ stock: 10, made_to_order: 7 })).toBe(0)
    expect(warnAt({ digital: { files: [{ id: "f" }], link: null } })).toBe(0)
  })

  it("finds the product, or each choice with its own stock, at or below the number", () => {
    expect(lowItems({ stock: 4 })).toEqual([])
    expect(lowItems({ stock: 3 })).toEqual([{ choice: "", left: 3 }])
    expect(lowItems({ stock: 1, warn_at: 0 })).toEqual([])
    expect(lowItems(wig([10, 2, 0]))).toEqual([{ choice: "20 inch", left: 2 }, { choice: "22 inch", left: 0 }])
  })
})

describe("crossing the number", () => {
  it("alerts once when stock drops to the number, not again while it stays low", () => {
    const first = lowStockChange({ stock: 3, low_alerted: [] })
    expect(first.fresh).toEqual([{ choice: "", left: 3 }])
    expect(lowStockChange({ stock: 2, low_alerted: first.alerted }).fresh).toEqual([])
  })

  it("alerts again when the last one sells", () => {
    expect(lowStockChange({ stock: 0, low_alerted: ["low:"] }).fresh).toEqual([{ choice: "", left: 0 }])
  })

  it("forgets the alert once stock is back above the number", () => {
    const back = lowStockChange({ stock: 12, low_alerted: ["low:"] })
    expect(back).toEqual({ fresh: [], alerted: [], changed: true })
    expect(lowStockChange({ stock: 3, low_alerted: back.alerted }).fresh).toHaveLength(1)
  })

  it("treats each choice on its own", () => {
    expect(lowStockChange(wig([10, 2, 5], { low_alerted: ["low:20 inch"] })).fresh).toEqual([])
    expect(lowStockChange(wig([3, 2, 5], { low_alerted: ["low:20 inch"] })).fresh).toEqual([{ choice: "18 inch", left: 3 }])
  })

  it("doesn't alert for what the seller saved themselves", () => {
    const m: Record<string, unknown> = { stock: 2 }
    syncLowAlerted(m)
    expect(lowStockChange(m).fresh).toEqual([])
  })
})

describe("messages", () => {
  const alerts = [
    { product_id: "p1", title: "Adire tote bag", choice: "", left: 3 },
    { product_id: "p2", title: "Body wave wig", choice: "22 inch", left: 0 },
    { product_id: "p3", title: "Silk scarf", choice: "", left: 1 },
    { product_id: "p4", title: "Head wrap", choice: "", left: 2 },
    { product_id: "p5", title: "Beads", choice: "", left: 2 },
  ]

  it("sends up to 3 pushes, then one for the rest", () => {
    const p = lowStockPushes(alerts)
    expect(p).toHaveLength(4)
    expect(p[0]).toEqual({ title: "Running low", body: "Adire tote bag has 3 left. Tap to add stock.", tab: "products", product: "p1" })
    expect(p[1]).toMatchObject({ title: "Sold out", body: "Body wave wig (22 inch) is sold out. Tap to add stock." })
    expect(p[3].body).toBe("And 2 more products running low. Tap to see them.")
  })

  it("puts every product from one order in one email, with Add stock links", () => {
    const e = lowStockEmail({ shopName: "Ada's <Wigs>", alerts: alerts.slice(0, 2), settingsUrl: "https://app.example/?tab=settings" })
    expect(e.subject).toBe("Running low: 2 products at Ada's <Wigs>")
    expect(e.html).toContain("Ada&#39;s &lt;Wigs&gt;")
    expect(e.html).toContain("?restock=p2")
    expect(e.text).toContain("Body wave wig (22 inch): sold out")
    expect(lowStockEmail({ shopName: "S", alerts: alerts.slice(0, 1), settingsUrl: "u" }).subject).toBe("Running low: Adire tote bag has 3 left")
  })
})

describe("weekly report", () => {
  it("lists up to 5 running-low items, sold out first", () => {
    const products = [
      { id: "a", title: "Tote", metadata: { stock: 2 } },
      { id: "b", title: "Wig", metadata: wig([0, 9]) },
      { id: "c", title: "Scarf", metadata: { stock: 40 } },
      { id: "d", title: "Mug", metadata: { stock: 1, warn_at: 0 } },
    ]
    expect(runningLow(products).map((l) => [l.name, l.left])).toEqual([["Wig (18 inch)", 0], ["Tote", 2]])
  })
})

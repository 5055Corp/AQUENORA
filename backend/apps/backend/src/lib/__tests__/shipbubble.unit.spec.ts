import crypto from "node:crypto"
import { bagKey, orderStepFor, pickupDate, readQuote, signQuote, verifyWebhook } from "../shipbubble"

describe("Shipbubble helpers", () => {
  const quote = { h: "adirehouse", bag: "p1x2", cc: "NG", rt: "rt_1", c: "gig", s: "gig_std", n: "GIG Logistics", p: 4500, d: "Within 2 days", exp: Date.now() + 60_000 }

  it("signs quotes so prices can't be changed, and lets them expire", () => {
    const token = signQuote(quote)
    expect(readQuote(token)).toEqual(quote)
    const [body, sig] = token.split(".")
    const edited = Buffer.from(JSON.stringify({ ...quote, p: 1 })).toString("base64url")
    expect(readQuote(`${edited}.${sig}`)).toBeNull()
    expect(readQuote(`${body}.${sig[0] === "x" ? "y" : "x"}${sig.slice(1)}`)).toBeNull()
    expect(readQuote(signQuote({ ...quote, exp: Date.now() - 1 }))).toBeNull()
    expect(readQuote("")).toBeNull()
    expect(readQuote("nodot")).toBeNull()
  })

  it("gives the same bag the same key", () => {
    expect(bagKey([{ product_id: "b", quantity: 1 }, { product_id: "a", quantity: 2 }, { product_id: "b", quantity: 1 }])).toBe("ax2,bx2")
  })

  it("maps shipment statuses to order steps", () => {
    expect(orderStepFor("picked_up")).toBe("shipped")
    expect(orderStepFor("in_transit")).toBe("shipped")
    expect(orderStepFor("completed")).toBe("delivered")
    expect(orderStepFor("pending")).toBeNull()
    expect(orderStepFor("cancelled")).toBeNull()
  })

  it("books after 6pm Lagos time for the next day", () => {
    expect(pickupDate(new Date("2026-12-27T10:00:00Z"))).toBe("2026-12-27")
    expect(pickupDate(new Date("2026-12-27T17:30:00Z"))).toBe("2026-12-28") // 18:30 in Lagos
  })

  it("checks the webhook signature (hex or base64)", () => {
    const key = "sb_sandbox_x"
    process.env.SHIPBUBBLE_API_KEY = key
    const raw = JSON.stringify({ order_id: "SB-1", status: "completed" })
    const mac = crypto.createHmac("sha512", key).update(raw).digest()
    expect(verifyWebhook(raw, mac.toString("hex"))).toBe(true)
    expect(verifyWebhook(raw, mac.toString("base64"))).toBe(true)
    expect(verifyWebhook(raw + " ", mac.toString("hex"))).toBe(false)
    expect(verifyWebhook(raw, undefined)).toBe(false)
    delete process.env.SHIPBUBBLE_API_KEY
    expect(verifyWebhook(raw, mac.toString("hex"))).toBe(false)
  })
})

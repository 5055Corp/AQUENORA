import { ParcelSchema, readParcel, readTracking, TrackingSchema, trackingLink } from "../parcel"
import { bagWeight, optionPrice, ShippingSchema } from "../../modules/seller/shipping"
import { optionMetadata } from "../product-options"

describe("parcels", () => {
  it("accepts a weight and box size", () => {
    expect(ParcelSchema.parse({ weight_kg: 0.5, length_cm: 30, width_cm: 20, height_cm: 10 })).toEqual({
      weight_kg: 0.5,
      length_cm: 30,
      width_cm: 20,
      height_cm: 10,
    })
  })

  it("rejects a parcel with no weight or a missing side", () => {
    expect(ParcelSchema.safeParse({ weight_kg: 0, length_cm: 30, width_cm: 20, height_cm: 10 }).success).toBe(false)
    expect(ParcelSchema.safeParse({ weight_kg: 1, length_cm: 30, width_cm: 20 }).success).toBe(false)
  })

  it("ignores malformed stored parcels", () => {
    expect(readParcel({ weight_kg: "heavy" })).toBeNull()
    expect(readParcel(undefined)).toBeNull()
  })

  it("saves a product's parcel in metadata, and null clears it", () => {
    const parcel = { weight_kg: 2, length_cm: 40, width_cm: 30, height_cm: 15 }
    expect(optionMetadata({ parcel })).toEqual({ parcel })
    expect(optionMetadata({ parcel: null })).toEqual({ parcel: null })
    expect(optionMetadata({})).toEqual({})
  })

  it("lets a shop set its usual parcel", () => {
    const parcel = { weight_kg: 0.5, length_cm: 25, width_cm: 20, height_cm: 5 }
    expect(ShippingSchema.parse({ from: null, options: [], parcel }).parcel).toEqual(parcel)
    expect(ShippingSchema.parse({ from: null, options: [] }).parcel).toBeUndefined()
  })
})

describe("waybills", () => {
  it("links DHL, FedEx and UPS numbers to the courier's tracking page", () => {
    expect(trackingLink({ carrier: "dhl", number: "12 3456 7890" })).toBe(
      "https://www.dhl.com/global-en/home/tracking/tracking-express.html?submit=1&tracking-id=1234567890"
    )
    expect(trackingLink({ carrier: "fedex", number: "7777" })).toBe("https://www.fedex.com/fedextrack/?trknbr=7777")
    expect(trackingLink({ carrier: "ups", number: "1Z999" })).toBe("https://www.ups.com/track?tracknum=1Z999")
  })

  it("uses the seller's link for other couriers", () => {
    expect(trackingLink({ carrier: "gig", number: "GIG123", url: "https://example.com/t/GIG123" })).toBe("https://example.com/t/GIG123")
    expect(trackingLink({ carrier: "post", number: "RR123" })).toBeNull()
  })

  it("only accepts https tracking links and tidy numbers", () => {
    expect(TrackingSchema.safeParse({ carrier: "other", number: "AB123", url: "http://example.com" }).success).toBe(false)
    expect(TrackingSchema.safeParse({ carrier: "other", number: "AB123", url: "javascript:alert(1)" }).success).toBe(false)
    expect(TrackingSchema.safeParse({ carrier: "dhl", number: "<script>" }).success).toBe(false)
    expect(TrackingSchema.safeParse({ carrier: "dhl", number: "1234567890" }).success).toBe(true)
  })

  it("reads a stored waybill with its courier name and link", () => {
    expect(readTracking({ tracking: { carrier: "dhl", number: "123", added_at: "2026-12-27T00:00:00.000Z" } })).toEqual({
      carrier: "dhl",
      carrier_name: "DHL",
      number: "123",
      url: "https://www.dhl.com/global-en/home/tracking/tracking-express.html?submit=1&tracking-id=123",
      added_at: "2026-12-27T00:00:00.000Z",
    })
    expect(readTracking({ tracking: { carrier: "pigeon", number: "1" } })).toBeNull()
    expect(readTracking(null)).toBeNull()
  })
})

describe("prices by weight", () => {
  const base = { id: "a", carrier: "dhl" as const, name: "DHL (agent)", price: 0, days: "", zone: "domestic" as const, continents: [] }
  const agent = { ...base, rates: [{ up_to_kg: 0.5, price: 20000 }, { up_to_kg: 1, price: 25000 }, { up_to_kg: 2, price: 38000 }], extra_per_kg: 12000 }

  it("charges the price for the first weight the bag fits under", () => {
    expect(optionPrice(agent, 0.3)).toBe(20000)
    expect(optionPrice(agent, 0.5)).toBe(20000)
    expect(optionPrice(agent, 0.51)).toBe(25000)
    expect(optionPrice(agent, 2)).toBe(38000)
  })

  it("adds the price per extra kg (or part of one) above the last weight", () => {
    expect(optionPrice(agent, 2.2)).toBe(50000)
    expect(optionPrice(agent, 4)).toBe(62000)
    expect(optionPrice({ ...agent, extra_per_kg: null }, 2.2)).toBeNull()
  })

  it("keeps flat prices as they are", () => {
    expect(optionPrice({ ...base, price: 3500 }, 9)).toBe(3500)
  })

  it("weighs a bag with each product's weight or the shop's usual one", () => {
    expect(bagWeight([{ quantity: 2, weight_kg: 1.2 }, { quantity: 1, weight_kg: null }, { quantity: 3, weight_kg: null, digital: true }], 0.5)).toBe(2.9)
  })
})

// Parcels and waybills: the groundwork for live delivery prices and courier tracking.
//
// A product's parcel (weight and box size) lives in product metadata.parcel; a shop's default
// parcel, used for every product without one, in seller.shipping.parcel. Couriers need both to
// quote a live price.
//
// A waybill (the courier and its tracking number) lives in order metadata.tracking. The seller adds
// it when the parcel goes out, and the buyer's tracking page links straight to the courier's own
// tracking page. Keep in sync with app/src/shipping.ts.

import { z } from "@medusajs/framework/zod"

export const ParcelSchema = z
  .object({
    weight_kg: z.number().min(0.01, "Weight must be at least 0.01 kg").max(300, "Weight can be up to 300 kg"),
    length_cm: z.number().min(1).max(300),
    width_cm: z.number().min(1).max(300),
    height_cm: z.number().min(1).max(300),
  })
  .strict()

export type Parcel = z.infer<typeof ParcelSchema>

/** A product's own parcel, or null (then the shop's default applies). Malformed data is ignored. */
export function readParcel(value: unknown): Parcel | null {
  const parsed = ParcelSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

/** Couriers a seller can name on a waybill. */
export const TRACKING_CARRIERS = ["dhl", "fedex", "ups", "aramex", "gig", "post", "other"] as const
export type TrackingCarrier = (typeof TRACKING_CARRIERS)[number]

export const TRACKING_CARRIER_NAMES: Record<TrackingCarrier, string> = {
  dhl: "DHL",
  fedex: "FedEx",
  ups: "UPS",
  aramex: "Aramex",
  gig: "GIG Logistics",
  post: "Post office",
  other: "Other courier",
}

const httpsUrl = z
  .string()
  .trim()
  .max(500)
  .refine((u) => {
    try {
      return new URL(u).protocol === "https:"
    } catch {
      return false
    }
  }, "Tracking links start with https://")

export const TrackingSchema = z
  .object({
    carrier: z.enum(TRACKING_CARRIERS),
    number: z
      .string()
      .trim()
      .min(3, "Enter the waybill or tracking number")
      .max(40, "That tracking number looks too long")
      .regex(/^[A-Za-z0-9][A-Za-z0-9 -]*$/, "Use only letters, numbers, spaces and dashes"),
    /** The courier's tracking page, for couriers AQUENORA doesn't link to itself. */
    url: httpsUrl.nullable().optional(),
  })
  .strict()

export type TrackingInput = z.infer<typeof TrackingSchema>

/** The courier's own tracking page for this number, or the seller's link, or null. */
export function trackingLink(t: { carrier: string; number: string; url?: string | null }): string | null {
  const n = encodeURIComponent(t.number.replace(/\s+/g, ""))
  switch (t.carrier) {
    case "dhl":
      return `https://www.dhl.com/global-en/home/tracking/tracking-express.html?submit=1&tracking-id=${n}`
    case "fedex":
      return `https://www.fedex.com/fedextrack/?trknbr=${n}`
    case "ups":
      return `https://www.ups.com/track?tracknum=${n}`
    default:
      return t.url ?? null
  }
}

export type OrderTracking = { carrier: TrackingCarrier; carrier_name: string; number: string; url: string | null; added_at: string | null }

/** Reads order metadata.tracking for the seller app and the buyer's tracking page. */
export function readTracking(meta: Record<string, unknown> | null | undefined): OrderTracking | null {
  const t = meta?.tracking as { carrier?: unknown; name?: unknown; number?: unknown; url?: unknown; added_at?: unknown } | undefined
  if (!t || typeof t.number !== "string" || !TRACKING_CARRIERS.includes(t.carrier as TrackingCarrier)) return null
  const carrier = t.carrier as TrackingCarrier
  const url = typeof t.url === "string" ? t.url : null
  return {
    carrier,
    // A courier booked through live prices (Shipbubble) keeps its own name, e.g. "GIG Logistics".
    carrier_name: typeof t.name === "string" && t.name ? t.name : TRACKING_CARRIER_NAMES[carrier],
    number: t.number,
    url: trackingLink({ carrier, number: t.number, url }),
    added_at: typeof t.added_at === "string" ? t.added_at : null,
  }
}

import { z } from "@medusajs/framework/zod"
import { WORLD_BY_CODE, type Continent } from "../../lib/countries"
import { ParcelSchema } from "../../lib/parcel"

// Shipping: where the seller ships from, and the delivery options buyers choose at checkout
// (e.g. "DHL Express, 3-5 working days, NGN 45,000 to Europe and North America").
// Rates are the seller's own prices: one flat price, or prices by weight from their own courier or
// agent's rate card (e.g. up to 1 kg NGN 25,000, up to 2 kg NGN 38,000, then NGN 12,000 per extra kg).
// Keep in sync with app/src/shipping.ts.

export const CARRIERS = ["dhl", "fedex", "ups", "aramex", "post", "local", "other"] as const
export const CONTINENT_CODES = ["AF", "EU", "NA", "SA", "AS", "OC"] as const satisfies readonly Continent[]

const text = (max: number) => z.string().max(max).transform((s) => s.replace(/[\u0000-\u001f\u007f]/g, " ").trim())
const country = z.string().regex(/^[A-Z]{2}$/).refine((c) => WORLD_BY_CODE.has(c), "Unknown country")

// One line of an agent's rate card: the price for parcels up to this weight.
const RateBand = z
  .object({
    up_to_kg: z.number().min(0.01).max(300),
    price: z.number().min(0).max(100_000_000),
  })
  .strict()

const ShippingOption = z
  .object({
    id: z.string().regex(/^[a-z0-9_-]{1,24}$/),
    carrier: z.enum(CARRIERS),
    // Shown to buyers, e.g. "DHL Express Worldwide"
    name: text(60).refine((s) => s.length > 0, "Give each delivery option a name"),
    // Flat price in the seller's currency (whole units).
    price: z.number().min(0).max(100_000_000),
    // e.g. "3-5 working days"
    days: text(40),
    // "domestic": within the seller's own country. "international": to the chosen continents.
    zone: z.enum(["domestic", "international"]),
    continents: z.array(z.enum(CONTINENT_CODES)).max(6),
    // Priced by weight: the price for bags up to each weight, lightest first. Absent = the flat price.
    rates: z.array(RateBand).max(20).optional(),
    // Heavier than the last weight: this much more for each extra kg (or part of one). null = not offered.
    extra_per_kg: z.number().min(0).max(100_000_000).nullable().optional(),
  })
  .strict()
  .refine((o) => o.zone === "domestic" || o.continents.length > 0, "Choose where each international option ships to")
  .refine(
    (o) => (o.rates ?? []).every((b, i, all) => i === 0 || b.up_to_kg > all[i - 1].up_to_kg),
    "List the weights from lightest to heaviest, each one only once"
  )

export const ShippingSchema = z
  .object({
    // Sender details printed on shipment forms.
    from: z
      .object({
        name: text(100),
        address: text(200),
        city: text(80),
        region: text(80),
        postal_code: text(20),
        country,
        phone: text(30),
      })
      .strict()
      .nullable(),
    options: z.array(ShippingOption).max(20),
    // Countries the seller doesn't deliver to, even though an option covers their continent.
    excluded: z.array(country).max(250).optional(),
    // Same-day cut-off (food and fresh goods): orders after this time (shop's clock) are prepared the next day.
    cutoff: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Times look like 14:00").nullable().optional(),
    // The usual parcel (weight and box size) for products that don't have their own.
    parcel: ParcelSchema.nullable().optional(),
    // Live courier prices (Shipbubble, Nigeria): buyers see couriers' prices for their address next to
    // the shop's own options, and the seller books the pickup from the order.
    live: z.object({ enabled: z.boolean() }).strict().nullable().optional(),
    // How the printable shipping form looks (Business → Shipping forms).
    form: z
      .object({
        layout: z.enum(["dhl", "fedex", "ups", "gig", "plain"]),
        paper: z.enum(["a4", "label"]),
        fields: z
          .object({ values: z.boolean(), phone: z.boolean(), email: z.boolean(), dropoff: z.boolean(), signature: z.boolean() })
          .strict(),
        logo: z.boolean(),
        note: text(200),
        // "Shipping form PDF" straight from each new order.
        ready: z.boolean(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((s) => new Set(s.options.map((o) => o.id)).size === s.options.length, "Each delivery option needs its own id")
  .refine(
    (s) => !s.options.some((o) => o.rates?.length) || !!s.parcel,
    "Set your usual parcel weight first, so prices by weight work for every product"
  )
  .refine(
    (s) => !s.live?.enabled || (!!s.from?.address && !!s.from.city && !!s.from.phone),
    "Add your ship-from address and phone first, so couriers know where to pick up"
  )
  .refine((s) => !s.live?.enabled || !!s.parcel, "Set your usual parcel weight first, so couriers can price your orders")

export type Shipping = z.infer<typeof ShippingSchema>
export type ShippingOptionT = Shipping["options"][number]

/** The country a seller ships from: their business country, or (sellers abroad) their ship-from address. */
export function homeCountry(seller: { country_code: string; shipping?: Shipping | null }): string | null {
  return seller.country_code === "DI" ? seller.shipping?.from?.country ?? null : seller.country_code
}

/** Delivery options a buyer in `country` can choose. */
export function optionsFor(seller: { country_code: string; shipping?: Shipping | null }, country: string): ShippingOptionT[] {
  const home = homeCountry(seller)
  if (seller.shipping?.excluded?.includes(country)) return []
  const continent = WORLD_BY_CODE.get(country)?.continent
  return (seller.shipping?.options ?? []).filter((o) =>
    o.zone === "domestic" ? country === home : country !== home && !!continent && o.continents.includes(continent)
  )
}

/** Prices by weight for this option, or null when it has one flat price. */
export function weightRates(o: ShippingOptionT): { up_to_kg: number; price: number }[] | null {
  return o.rates?.length ? o.rates : null
}

/**
 * What this option costs for a bag weighing `kg`: the flat price, or the agent's price for that weight.
 * null = too heavy for this option.
 */
export function optionPrice(o: ShippingOptionT, kg: number): number | null {
  const rates = weightRates(o)
  if (!rates) return o.price
  const band = rates.find((b) => kg <= b.up_to_kg + 1e-9)
  if (band) return band.price
  if (o.extra_per_kg == null) return null
  const last = rates[rates.length - 1]
  return last.price + Math.ceil(kg - last.up_to_kg - 1e-9) * o.extra_per_kg
}

/** Total weight of a bag: each item's own parcel weight, or the shop's usual one. Downloads weigh nothing. */
export function bagWeight(items: { quantity: number; weight_kg: number | null; digital?: boolean }[], usual: number | null): number {
  const kg = items.reduce((a, i) => a + (i.digital ? 0 : i.quantity * (i.weight_kg ?? usual ?? 0)), 0)
  return Math.round(kg * 1000) / 1000
}

/** Delivery options a buyer in `country` can choose for a bag weighing `kg`, each with its price. */
export function pricedOptionsFor(seller: { country_code: string; shipping?: Shipping | null }, country: string, kg: number): (ShippingOptionT & { price: number })[] {
  return optionsFor(seller, country).flatMap((o) => {
    const price = optionPrice(o, kg)
    return price == null ? [] : [{ ...o, price }]
  })
}

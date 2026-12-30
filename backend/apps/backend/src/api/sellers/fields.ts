/** Seller fields returned by the API (everything the seller app needs; no auth data). */
export const SELLER_FIELDS = [
  "id",
  "email",
  "name",
  "handle",
  "category",
  "country_code",
  "city",
  "size_guide",
  "rate_card",
  "direct_pay",
  "currency_code",
  "sells_abroad",
  "paystack_subaccount_code",
  "flutterwave",
  "stripe",
  "food_orders",
  "payout",
  "suspended_at",
  "suspend_reason",
  "collections",
  "booking_settings",
  "booking_email",
  "email_usage",
  "email_credits",
  "theme",
  "accent",
  "font",
  "announcement",
  "design",
  "pickup",
  "shipping",
  "onboarding_completed",
  "marketplace_listed",
  "weekly_report_off",
  "low_stock_email_off",
  "google_shopping",
  "returns_policy",
  "verification_status",
  "created_at",
]

export const PRODUCT_FIELDS = [
  "products.id",
  "products.title",
  "products.handle",
  "products.description",
  "products.status",
  "products.thumbnail",
  "products.images.url",
  "products.images.rank",
  "products.metadata",
  "products.created_at",
  "products.variants.id",
  "products.variants.prices.amount",
  "products.variants.prices.currency_code",
]

/** Order fields for the seller's order list (adds the buyer's name, phone and delivery address). */
export const SELLER_ORDER_ADDRESS_FIELDS = [
  "orders.shipping_address.first_name",
  "orders.shipping_address.last_name",
  "orders.shipping_address.phone",
  "orders.shipping_address.address_1",
  "orders.shipping_address.city",
  "orders.shipping_address.province",
  "orders.shipping_address.postal_code",
  "orders.shipping_address.country_code",
]

/** Turns an order from query.graph (ORDER_FIELDS) into what the seller app shows. */
export function toSellerOrder(raw: unknown) {
  const o = raw as {
    id: string
    display_id: number
    created_at: string | Date
    status: string
    email: string | null
    currency_code: string
    metadata: Record<string, unknown> | null
    shipping_address?: {
      first_name?: string | null
      last_name?: string | null
      phone?: string | null
      address_1?: string | null
      city?: string | null
      province?: string | null
      postal_code?: string | null
      country_code?: string | null
    } | null
    items?: ({ title: string; quantity: unknown; unit_price: unknown; metadata?: Record<string, unknown> | null } | null)[] | null
  }
  const items = (o.items ?? []).filter(Boolean).map((i) => ({
    title: i!.title,
    quantity: Number(i!.quantity) || 0,
    unit_price: Number(i!.unit_price) || 0,
    /** What the buyer chose, e.g. [{ name: "Length", value: "20 inch" }]. */
    options: Array.isArray(i!.metadata?.options) ? (i!.metadata!.options as { name: string; value: string }[]) : [],
    /** The buyer's measurements or special requests. */
    note: typeof i!.metadata?.note === "string" ? i!.metadata.note : null,
  }))
  const name = [o.shipping_address?.first_name, o.shipping_address?.last_name].filter(Boolean).join(" ")
  const d = o.metadata?.discount as { code?: unknown; amount?: unknown } | undefined
  const discount = d && typeof d.code === "string" && Number(d.amount) > 0 ? { code: d.code, amount: Number(d.amount) } : null
  return {
    id: o.id,
    display_id: o.display_id,
    created_at: o.created_at,
    customer_name: name || null,
    email: o.email,
    currency_code: o.currency_code,
    // Delivery: "new" (paid, ready to pack) -> "shipped" -> "delivered".
    // Pickup: "new" -> "ready" (ready for pickup) -> "collected". Cancelled orders show as such.
    status: o.status === "canceled" ? "canceled" : (o.metadata?.seller_status as string) ?? "new",
    international: o.metadata?.international === true,
    fulfillment: o.metadata?.fulfillment === "pickup" ? "pickup" : "delivery",
    items,
    // Items only (after any discount code); shipping is shown separately.
    total: items.reduce((a, i) => a + i.quantity * i.unit_price, 0) - (discount?.amount ?? 0),
    discount,
    shipping: shippingOf(o.metadata),
    /** The courier and waybill number, once the seller adds them. */
    tracking: readTracking(o.metadata),
    /** Delivery paid with a live courier price: the seller books the pickup ("to_book"), then it's booked. */
    courier_booking: courierBooking(o.metadata),
    phone: o.shipping_address?.phone ?? null,
    address: o.shipping_address?.address_1
      ? {
          address: o.shipping_address.address_1,
          city: o.shipping_address.city ?? "",
          region: o.shipping_address.province ?? "",
          postal_code: o.shipping_address.postal_code ?? "",
          country: (o.shipping_address.country_code ?? "").toUpperCase(),
        }
      : null,
    display_currency: typeof o.metadata?.display_currency === "string" ? o.metadata.display_currency : null,
    // Food orders: the day and time slot the customer wants it.
    food_slot: (o.metadata?.food_slot as { date: string; from: string; to: string } | undefined) ?? null,
    // Paid directly to the seller (outside the payout countries): "awaiting" until they mark it paid.
    direct_pay: o.metadata?.payment_method === "direct" ? (o.metadata?.direct_pay_status === "received" ? "received" : "awaiting") : null,
  }
}

function courierBooking(meta: Record<string, unknown> | null): { status: "to_book" | "booked"; shipment_status: string | null } | null {
  const live = (meta?.shipping as { live?: unknown } | undefined)?.live
  if (!live || typeof live !== "object") return null
  const shipment = meta?.live_shipment as { status?: unknown } | undefined
  if (!shipment || typeof shipment !== "object") return { status: "to_book", shipment_status: null }
  return { status: "booked", shipment_status: typeof shipment.status === "string" ? shipment.status : null }
}

function shippingOf(meta: Record<string, unknown> | null) {
  const s = meta?.shipping as { carrier?: unknown; name?: unknown; price?: unknown; days?: unknown; weight_kg?: unknown } | undefined
  if (!s || typeof s !== "object" || typeof s.name !== "string") {
    return null
  }
  return {
    carrier: String(s.carrier ?? "other"),
    name: s.name,
    price: Number(s.price) || 0,
    days: typeof s.days === "string" ? s.days : "",
    // The bag's weight at checkout (products' parcels), for booking the courier.
    weight_kg: Number(s.weight_kg) > 0 ? Number(s.weight_kg) : null,
  }
}

type RawProduct = {
  id: string
  title: string
  handle: string
  description?: string | null
  status: string
  thumbnail?: string | null
  images?: ({ url: string; rank?: number | null } | null)[] | null
  metadata?: Record<string, unknown> | null
  created_at: string | Date
  variants?: { prices?: { amount: number | string; currency_code: string }[] }[]
}

/**
 * Flattens a Medusa product (as returned by query.graph with PRODUCT_FIELDS) into the simple
 * shape the seller app and storefront use. Typed loosely because query.graph's generated types
 * differ by entry point (seller.products vs product).
 */
import { digitalOf, digitalPreview, fromPrice, madeToOrderDays, foodLimits, notePrompt, readOptions } from "../../lib/product-options"
import { productCategory } from "../../lib/categories"
import { readParcel, readTracking } from "../../lib/parcel"
import { warnAt } from "../../lib/low-stock"

/** A product as its seller sees it (owner: the downloads too) or as buyers see it (file names only). */
export function toSellerProduct(raw: unknown, owner = false) {
  const p = raw as RawProduct
  const price = p.variants?.[0]?.prices?.[0]
  const stock = Number(p.metadata?.stock ?? 0)
  const cost = p.metadata?.cost_price
  const costPrice = cost == null || cost === "" ? null : Number(cost)
  return {
    id: p.id,
    title: p.title,
    handle: p.handle,
    description: p.description ?? null,
    status: p.status,
    thumbnail: p.thumbnail ?? null,
    // Main photo first (the order the seller chose).
    images: (p.images ?? [])
      .filter((i): i is { url: string; rank?: number | null } => !!i?.url)
      .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
      .map((i) => i.url),
    price: price ? Number(price.amount) : 0,
    currency_code: price?.currency_code ?? null,
    stock: Number.isFinite(stock) ? stock : 0,
    cost_price: costPrice != null && Number.isFinite(costPrice) ? costPrice : null,
    /** Hidden from buyers by AQUENORA (moderation), with the reason the seller was given. */
    hidden: !!p.metadata?.hidden_by_aquenora,
    hidden_reason: (p.metadata?.hidden_by_aquenora as { reason?: string } | undefined)?.reason ?? null,
    collections: Array.isArray(p.metadata?.collections) ? (p.metadata!.collections as string[]) : [],
    options: readOptions(p.metadata),
    made_to_order_days: madeToOrderDays(p.metadata),
    /** Food orders: daily limit and days' notice. */
    ...foodLimits(p.metadata),
    /** "Warn me at" number (0 = off); only the seller sees it. */
    ...(owner ? { warn_at: warnAt(p.metadata) } : {}),
    note_prompt: notePrompt(p.metadata),
    ...productCategory(p.metadata),
    /** Digital download: the seller sees the files and link; buyers only names and sizes. */
    digital: owner ? digitalOf(p.metadata) : digitalPreview(digitalOf(p.metadata)),
    /** Lowest price with options ("From ₦45,000"); the same as price without. */
    from_price: fromPrice(readOptions(p.metadata), price ? Number(price.amount) : 0),
    /** Weight and box size for couriers; null = the shop's usual parcel. */
    parcel: readParcel(p.metadata?.parcel),
    created_at: p.created_at,
  }
}

export function newestFirst<T extends { created_at: string | Date }>(items: T[]): T[] {
  return [...items].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
}

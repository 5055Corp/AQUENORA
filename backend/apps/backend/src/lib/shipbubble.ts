// Shipbubble: live courier prices, bookings and tracking for shops in Nigeria.
//
// How it fits together:
//   1. A Nigerian shop turns on "Live courier prices" (seller.shipping.live). Its ship-from address is
//      the pickup address.
//   2. At checkout the store asks for quotes (POST /store/sellers/:handle/shipping/quotes). We check
//      both addresses with Shipbubble, then ask for rates for the bag (weights from products' parcels).
//      Each quote goes back to the buyer as a signed token, so the price can't be changed in the browser.
//   3. The buyer pays the courier's price with the order. AQUENORA keeps that part of the payment
//      (Paystack transaction_charge) because AQUENORA's Shipbubble wallet pays the courier.
//   4. The seller taps "Book pickup" on the order: we book the courier with the quote, and save the
//      Shipbubble order id and tracking link on the order.
//   5. Shipbubble's webhook (POST /shipbubble/webhook) moves the order to "on the way" and "delivered".
//
// Settings (environment): SHIPBUBBLE_API_KEY (sb_sandbox_... for testing, sb_prod_... for real).
// SHIPBUBBLE_API_URL is only for tests (a fake Shipbubble server).

import crypto from "node:crypto"
import { MedusaError } from "@medusajs/framework/utils"
import { signingSecret } from "./order-tracking"

const apiUrl = () => (process.env.SHIPBUBBLE_API_URL || "https://api.shipbubble.com/v1").replace(/\/$/, "")
const apiKey = () => process.env.SHIPBUBBLE_API_KEY || ""

export const shipbubbleEnabled = () => !!apiKey()

/** Countries Shipbubble picks parcels up from (AQUENORA's account is Nigerian). */
export const LIVE_ORIGINS = new Set(["NG"])

type Envelope<T> = { status?: string; message?: string; data?: T; errors?: unknown }

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  if (!shipbubbleEnabled()) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Live courier prices aren't switched on yet.")
  }
  let res: Response
  try {
    res = await fetch(apiUrl() + path, {
      method,
      headers: { authorization: `Bearer ${apiKey()}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Couldn't reach the courier service. Please try again.")
  }
  const json = (await res.json().catch(() => null)) as Envelope<T> | null
  if (!res.ok || !json || json.status !== "success" || json.data === undefined) {
    const msg = typeof json?.message === "string" && json.message.length < 200 ? json.message : "The courier service couldn't do that."
    throw new MedusaError(res.status === 422 || res.status === 400 ? MedusaError.Types.INVALID_DATA : MedusaError.Types.UNEXPECTED_STATE, msg)
  }
  return json.data
}

export type ShipbubbleContact = { name: string; email: string; phone: string; address: string }

// Checked addresses are kept for a while, so each checkout doesn't check the shop's address again.
const addressCodes = new Map<string, { code: number; at: number }>()

/** Shipbubble's code for an address (checked by Shipbubble). */
export async function addressCode(c: ShipbubbleContact): Promise<number> {
  const key = JSON.stringify([c.name, c.email, c.phone, c.address].map((s) => s.trim().toLowerCase()))
  const hit = addressCodes.get(key)
  if (hit && Date.now() - hit.at < 24 * 3600_000) return hit.code
  const data = await call<{ address_code: number }>("POST", "/shipping/address/validate", c)
  if (typeof data.address_code !== "number") {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "We couldn't find that address. Check it and try again.")
  }
  if (addressCodes.size > 2000) addressCodes.clear()
  addressCodes.set(key, { code: data.address_code, at: Date.now() })
  return data.address_code
}

// Shipbubble's package categories (fetched once), matched to AQUENORA's product categories.
let categories: { category_id: number; category: string }[] | null = null
const CATEGORY_WORDS: Record<string, string[]> = {
  "Fashion & clothing": ["fashion"],
  "Beauty & hair": ["accessor", "beauty", "fashion"],
  "Food & drinks": ["food"],
  "Home & decor": ["accessor"],
  "Art & crafts": ["accessor"],
}

export async function categoryFor(productCategory: string | null): Promise<number> {
  if (!categories) {
    const data = await call<{ category_id: number; category: string }[]>("GET", "/shipping/labels/categories")
    categories = Array.isArray(data) ? data.filter((c) => typeof c?.category_id === "number") : []
  }
  if (!categories.length) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "The courier service isn't ready. Please try again.")
  const words = (productCategory && CATEGORY_WORDS[productCategory]) || ["accessor", "fashion"]
  for (const w of words) {
    const hit = categories.find((c) => c.category.toLowerCase().includes(w))
    if (hit) return hit.category_id
  }
  return categories[0].category_id
}

export type ShipbubbleRate = {
  courier_id: string
  courier_name: string
  service_code: string
  /** What the buyer pays (Shipbubble's rate card price). */
  price: number
  currency: string
  /** e.g. "Within 23 hrs" */
  delivery_eta: string
}

/** Courier prices for a parcel from one address to another. request_token books it later (valid 7 days). */
export async function fetchRates(input: {
  sender_address_code: number
  reciever_address_code: number
  category_id: number
  items: { name: string; description: string; unit_weight: number; unit_amount: number; quantity: number }[]
  dimension: { length: number; width: number; height: number }
}): Promise<{ request_token: string; rates: ShipbubbleRate[] }> {
  const data = await call<{ request_token?: string; couriers?: Record<string, unknown>[] }>("POST", "/shipping/fetch_rates", {
    sender_address_code: input.sender_address_code,
    reciever_address_code: input.reciever_address_code,
    pickup_date: pickupDate(),
    category_id: input.category_id,
    package_items: input.items.map((i) => ({
      name: i.name.slice(0, 100),
      description: i.description.slice(0, 200) || i.name.slice(0, 100),
      unit_weight: String(Math.max(0.01, i.unit_weight)),
      unit_amount: String(i.unit_amount),
      quantity: String(i.quantity),
    })),
    package_dimension: input.dimension,
  })
  if (typeof data.request_token !== "string") {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "The courier service didn't return prices. Please try again.")
  }
  const rates = (data.couriers ?? []).flatMap((c): ShipbubbleRate[] => {
    const price = Number(c.rate_card_amount ?? c.total)
    if (typeof c.courier_id !== "string" || typeof c.service_code !== "string" || !(price > 0)) return []
    return [{
      courier_id: c.courier_id,
      courier_name: typeof c.courier_name === "string" ? c.courier_name.slice(0, 60) : c.courier_id,
      service_code: c.service_code,
      price: Math.round(price),
      currency: String(c.rate_card_currency ?? c.currency ?? "NGN").toLowerCase(),
      delivery_eta: typeof c.delivery_eta === "string" ? c.delivery_eta.slice(0, 40) : "",
    }]
  })
  return { request_token: data.request_token, rates }
}

/** Shipbubble takes requests after 6pm (Lagos) as the next day's. */
export function pickupDate(now = new Date()): string {
  const lagos = new Date(now.getTime() + 3600_000)
  if (lagos.getUTCHours() >= 18) lagos.setUTCDate(lagos.getUTCDate() + 1)
  return lagos.toISOString().slice(0, 10)
}

/** Books the courier for a quote the buyer paid for. */
export async function createShipment(q: { request_token: string; courier_id: string; service_code: string }): Promise<{ order_id: string; tracking_url: string | null; status: string }> {
  const data = await call<{ order_id?: string; tracking_url?: string; status?: string }>("POST", "/shipping/labels", q)
  if (typeof data.order_id !== "string") {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "The courier wasn't booked. Please try again.")
  }
  const url = typeof data.tracking_url === "string" && /^https:\/\//.test(data.tracking_url) ? data.tracking_url : null
  return { order_id: data.order_id, tracking_url: url, status: typeof data.status === "string" ? data.status : "pending" }
}

/** Is this webhook really from Shipbubble? x-ship-signature = HMAC-SHA512 of the body with the API key. */
export function verifyWebhook(rawBody: string | Buffer, signature: string | undefined): boolean {
  if (!shipbubbleEnabled() || !signature) return false
  const mac = crypto.createHmac("sha512", apiKey()).update(rawBody)
  const digest = mac.digest()
  const given = signature.trim()
  for (const expected of [digest.toString("hex"), digest.toString("base64")]) {
    const a = Buffer.from(expected)
    const b = Buffer.from(given)
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true
  }
  return false
}

// ---- Quotes the buyer can choose (signed, so the price can't be edited) ----

export type LiveQuote = {
  /** Shop handle and what was quoted for: the bag and the buyer's country. */
  h: string
  bag: string
  cc: string
  rt: string
  c: string
  s: string
  n: string
  p: number
  d: string
  exp: number
}

const sign = (body: string) => crypto.createHmac("sha256", signingSecret()).update(`shipquote:${body}`).digest("base64url")

export function signQuote(q: LiveQuote): string {
  const body = Buffer.from(JSON.stringify(q)).toString("base64url")
  return `${body}.${sign(body)}`
}

/** The quote inside a token, if it's genuine and not expired. */
export function readQuote(token: string | undefined | null): LiveQuote | null {
  if (!token || token.length > 4000) return null
  const dot = token.lastIndexOf(".")
  if (dot <= 0) return null
  const body = token.slice(0, dot)
  const a = Buffer.from(token.slice(dot + 1))
  const b = Buffer.from(sign(body))
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const q = JSON.parse(Buffer.from(body, "base64url").toString()) as LiveQuote
    return q.exp > Date.now() ? q : null
  } catch {
    return null
  }
}

/** The same bag gives the same key (product and quantity, in any order). */
export function bagKey(items: { product_id: string; quantity: number }[]): string {
  const by = new Map<string, number>()
  for (const i of items) by.set(i.product_id, (by.get(i.product_id) ?? 0) + i.quantity)
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([id, q]) => `${id}x${q}`).join(",")
}

/** Shipbubble's shipment statuses, as AQUENORA order steps. */
export function orderStepFor(status: string): "shipped" | "delivered" | null {
  const s = status.toLowerCase()
  if (s === "picked_up" || s === "in_transit") return "shipped"
  if (s === "completed" || s === "delivered") return "delivered"
  return null
}

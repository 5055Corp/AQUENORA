// Customer reviews: private review links, what buyers and sellers see, ratings, and the "How was it?" email.

import { createHmac, timingSafeEqual } from "node:crypto"
import { shopUrl } from "./campaign-email"
import { signingSecret } from "./order-tracking"
import { sellLine, type Sell } from "./sell-line"

/** When to ask: a day after delivery or pickup, and a few hours after an appointment ends. */
export const ASK_AFTER_ORDER_MS = 24 * 3600000
export const ASK_AFTER_BOOKING_MS = 3 * 3600000

export type ReviewRow = {
  id: string
  seller_id: string
  source: "order" | "booking"
  source_id: string
  item_title: string
  product_ids: string[] | null
  service_id: string | null
  staff_name: string | null
  email: string
  customer_name: string | null
  status: "waiting" | "asked" | "posted" | "hidden"
  ask_at: Date | string
  asked_at: Date | string | null
  rating: number | null
  body: string | null
  name: string | null
  photo: string | null
  posted_at: Date | string | null
  reply: string | null
  replied_at: Date | string | null
  report_status: "none" | "open" | "kept"
  report_reason: string | null
  reported_at: Date | string | null
  created_at?: Date | string
}

// ---------------- private links ----------------

const sign = (id: string) => createHmac("sha256", signingSecret()).update(`review:${id}`).digest("base64url").slice(0, 24)
export const reviewToken = (id: string) => `${id}.${sign(id)}`
export function reviewIdFromToken(token: string): string | null {
  const dot = token.lastIndexOf(".")
  if (dot <= 0) return null
  const id = token.slice(0, dot)
  const a = Buffer.from(token.slice(dot + 1))
  const b = Buffer.from(sign(id))
  return a.length === b.length && timingSafeEqual(a, b) ? id : null
}

/** The customer's "leave a review" page on the shop's own address. */
export function reviewUrl(handle: string, reviewId: string): string | null {
  const shop = shopUrl(handle)
  return shop ? `${shop}${shop.includes("?") ? "&" : "?"}review=${encodeURIComponent(reviewToken(reviewId))}` : null
}

// ---------------- names and views ----------------

/** "Chioma Okafor" -> "Chioma O." (what's shown unless the customer changes it). */
export function shortName(full: string | null | undefined): string {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return ""
  const first = parts[0].charAt(0).toUpperCase() + parts[0].slice(1)
  return parts.length > 1 ? `${first} ${parts[parts.length - 1].charAt(0).toUpperCase()}.` : first
}

const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null)

/** A posted review as anyone can see it on the shop. */
export function publicReview(r: ReviewRow) {
  return {
    id: r.id,
    rating: r.rating ?? 0,
    body: r.body,
    name: r.name || "A customer",
    photo: r.photo,
    item_title: r.item_title,
    source: r.source,
    product_ids: r.product_ids ?? [],
    service_id: r.service_id,
    staff_name: r.staff_name,
    posted_at: iso(r.posted_at),
    reply: r.reply,
    replied_at: iso(r.replied_at),
  }
}

/** What the seller sees: also hidden reviews and their report. Never the customer's email. */
export function sellerReview(r: ReviewRow) {
  return { ...publicReview(r), status: r.status, report_status: r.report_status, report_reason: r.report_reason, reported_at: iso(r.reported_at) }
}

export type RatingSummary = { average: number; count: number; counts: [number, number, number, number, number] }

/** Average (one decimal), how many, and how many of each star (5 down to 1). */
export function summarize(rows: { rating: number | null }[]): RatingSummary {
  const counts: [number, number, number, number, number] = [0, 0, 0, 0, 0]
  let sum = 0
  let n = 0
  for (const r of rows) {
    const v = Math.round(Number(r.rating))
    if (v < 1 || v > 5) continue
    counts[5 - v]++
    sum += v
    n++
  }
  return { average: n ? Math.round((sum / n) * 10) / 10 : 0, count: n, counts }
}

/** "Kente wrap dress", or "Kente wrap dress + 2 more". */
export function orderItemTitle(titles: string[]): string {
  const list = titles.filter(Boolean)
  if (!list.length) return "Your order"
  return list.length === 1 ? list[0] : `${list[0]} + ${list.length - 1} more`
}

// ---------------- the "How was it?" email ----------------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

export function reviewRequestEmail(input: { to: string; name: string | null; shopName: string; item: string; source: "order" | "booking"; link: string; /** "Sell like this on AQUENORA" (Free shops only). */ sell?: Sell }) {
  const sell = sellLine(input.sell ?? null)
  const hi = input.name ? `Hi ${input.name.split(" ")[0]},` : "Hi,"
  const what = input.source === "booking" ? `your ${input.item} appointment` : `your ${input.item}`
  const subject = input.source === "booking" ? `How was your appointment with ${input.shopName}?` : `How was your order from ${input.shopName}?`
  const text = `${hi}\n\nHow was ${what} ${input.source === "booking" ? "with" : "from"} ${input.shopName}? It takes 30 seconds to leave a review, and it really helps a small business.\n\nLeave a review: ${input.link}\n\nAQUENORA${sell.text}`
  const stars = [1, 2, 3, 4, 5]
    .map((n) => `<a href="${esc(`${input.link}&stars=${n}`)}" style="text-decoration:none;font-size:34px;color:#e0a100;padding:0 3px;">&#9733;</a>`)
    .join("")
  const html = `<!doctype html><html><body style="margin:0;background:#f6f3ee;font-family:Arial,Helvetica,sans-serif;color:#1c1a17;"><div style="max-width:520px;margin:0 auto;padding:28px 16px;">
<div style="background:#0A0612;color:#fff;border-radius:16px 16px 0 0;padding:18px;text-align:center;"><div style="font-weight:800;font-size:18px;">${esc(input.shopName)}</div><div style="font-size:11px;letter-spacing:3px;color:#cdbcf2;margin-top:3px;">ON AQUENORA</div></div>
<div style="background:#fff;border-radius:0 0 16px 16px;padding:24px;text-align:center;">
<p style="font-size:15px;margin:0 0 6px;text-align:left;">${esc(hi)}</p>
<h1 style="font-size:21px;margin:10px 0 6px;">How was ${esc(what)}?</h1>
<p style="font-size:14px;color:#6b645a;margin:0 0 14px;">Tap a star. It takes 30 seconds and really helps a small business.</p>
<div style="margin:0 0 18px;">${stars}</div>
<a href="${esc(input.link)}" style="display:inline-block;background:#5B21B6;color:#fff;text-decoration:none;font-weight:700;padding:13px 26px;border-radius:999px;">Leave a review</a>
</div>${sell.html}</div></body></html>`
  return { to: input.to, subject, text, html }
}

// The weekly "How your shop did" email (and push) for sellers: last week's visits, orders or
// bookings, best sellers and one tip from the shop's own numbers. Sent every Monday morning
// (jobs/weekly-report.ts). From AQUENORA, so it doesn't use the seller's free campaign emails.
// Sellers turn it off in Business → Settings, or with the one-tap link in the email.

import { createHmac, timingSafeEqual } from "node:crypto"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { BILLING_MODULE } from "../modules/billing"
import type BillingModuleService from "../modules/billing/service"
import { MARKETING_MODULE } from "../modules/marketing"
import type MarketingModuleService from "../modules/marketing/service"
import { SELLER_MODULE } from "../modules/seller"
import type SellerModuleService from "../modules/seller/service"
import { appUrl, supportEmail } from "./account-email"
import { publicApiUrl } from "./campaign-email"
import { monthKey, type EmailUsage } from "./email-allowance"
import { ORDER_FIELDS } from "./finance"
import { money } from "./order-email"
import { digitalOf, madeToOrderDays, readOptions, totalStock } from "./product-options"
import { pushToSeller } from "./push"
import { lowItems, restockLink } from "./low-stock"
import { dayOf } from "./visits"

const DAY = 86400000
/** After this many quiet weeks in a row (no visits, orders or bookings), reports pause until something happens. */
export const MAX_QUIET_WEEKS = 4

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")

/** What the job remembers on the seller (seller.weekly_report). */
export type WeeklyState = { last_week?: string; last_tip?: string; quiet_weeks?: number; sent_at?: string }

// ---------------------------------------------------------------- the week

/** Last full week, Monday 00:00 to Monday 00:00 (UTC), and the week before it. key = the Monday it starts. */
export function reportWeek(now = new Date()) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const sinceMonday = (new Date(today).getUTCDay() + 6) % 7
  const end = new Date(today - sinceMonday * DAY)
  const start = new Date(end.getTime() - 7 * DAY)
  const prevStart = new Date(start.getTime() - 7 * DAY)
  return { start, end, prevStart, key: dayOf(start) }
}

/** "Dec 14 to Dec 20" */
export function weekLabel(start: Date) {
  const f = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
  return `${f(start)} to ${f(new Date(start.getTime() + 6 * DAY))}`
}

// ---------------------------------------------------------------- the numbers

export type VisitRow = { day: string; source: string; count: number }
export type ReportOrder = {
  created_at: string | Date
  status: string
  metadata?: Record<string, unknown> | null
  items?: ({ product_id?: string | null; title: string; quantity: number | string; unit_price: number | string } | null)[] | null
}
export type ReportBooking = { created_at: string | Date; status: string; email: string; service_id: string; service_name: string }
export type ReportProduct = { id: string; title: string; thumbnail?: string | null; metadata?: Record<string, unknown> | null }

export type ShopWeek = {
  visits: number
  prev_visits: number
  /** Where this week's visits came from, most first. */
  sources: { name: string; count: number }[]
  orders: number
  prev_orders: number
  sales: number
  prev_sales: number
  bookings: number
  prev_bookings: number
  /** Booked for the first time ever this week. */
  new_clients: number
  /** Top 3 products by number sold, or services by bookings. */
  best: { id: string; name: string; count: number; image: string | null }[]
}

/** Paid and not cancelled. A "pay me directly" order counts once the seller marks the money received. */
export function isPaidOrder(o: ReportOrder) {
  if (o.status === "canceled") return false
  if (o.metadata?.payment_method === "direct") return o.metadata?.direct_pay_status === "received"
  return true
}

const BOOKED = new Set(["confirmed", "completed", "no_show"])
const inRange = (d: string | Date, from: Date, to: Date) => {
  const t = new Date(d).getTime()
  return t >= from.getTime() && t < to.getTime()
}

export function weekNumbers(
  input: { visits: VisitRow[]; orders: ReportOrder[]; bookings: ReportBooking[]; products: ReportProduct[]; services: { id: string; name: string; images?: unknown }[] },
  week: ReturnType<typeof reportWeek>
): ShopWeek {
  const thisWeek = new Set(Array.from({ length: 7 }, (_, i) => dayOf(new Date(week.start.getTime() + i * DAY))))
  const lastWeek = new Set(Array.from({ length: 7 }, (_, i) => dayOf(new Date(week.prevStart.getTime() + i * DAY))))
  let visits = 0
  let prevVisits = 0
  const sources: Record<string, number> = {}
  for (const v of input.visits) {
    const n = Number(v.count) || 0
    if (thisWeek.has(v.day)) {
      visits += n
      sources[v.source] = (sources[v.source] ?? 0) + n
    } else if (lastWeek.has(v.day)) prevVisits += n
  }

  const revenue = (o: ReportOrder) => {
    const items = (o.items ?? []).reduce((a, i) => a + (i ? Number(i.quantity) * Number(i.unit_price) : 0), 0)
    const discount = Number((o.metadata?.discount as { amount?: unknown } | undefined)?.amount) || 0
    return Math.max(0, items - discount)
  }
  const paid = input.orders.filter(isPaidOrder)
  const now = paid.filter((o) => inRange(o.created_at, week.start, week.end))
  const before = paid.filter((o) => inRange(o.created_at, week.prevStart, week.start))

  const products = new Map(input.products.map((p) => [p.id, p]))
  const sold = new Map<string, { id: string; name: string; count: number; image: string | null }>()
  for (const o of now) {
    for (const i of o.items ?? []) {
      if (!i) continue
      const id = i.product_id ?? i.title
      const p = i.product_id ? products.get(i.product_id) : undefined
      const row = sold.get(id) ?? { id, name: p?.title ?? i.title, count: 0, image: p?.thumbnail ?? null }
      row.count += Number(i.quantity) || 0
      sold.set(id, row)
    }
  }

  const booked = input.bookings.filter((b) => BOOKED.has(b.status))
  const bNow = booked.filter((b) => inRange(b.created_at, week.start, week.end))
  const firstBooking = new Map<string, number>()
  for (const b of booked) {
    const e = b.email.trim().toLowerCase()
    const t = new Date(b.created_at).getTime()
    if (!firstBooking.has(e) || t < firstBooking.get(e)!) firstBooking.set(e, t)
  }
  const newClients = new Set(bNow.map((b) => b.email.trim().toLowerCase()).filter((e) => inRange(new Date(firstBooking.get(e)!), week.start, week.end)))
  const services = new Map(input.services.map((s) => [s.id, s]))
  const bookedServices = new Map<string, { id: string; name: string; count: number; image: string | null }>()
  for (const b of bNow) {
    const s = services.get(b.service_id)
    const images = Array.isArray(s?.images) ? (s!.images as unknown[]).filter((x): x is string => typeof x === "string") : []
    const row = bookedServices.get(b.service_id) ?? { id: b.service_id, name: s?.name ?? b.service_name, count: 0, image: images[0] ?? null }
    row.count++
    bookedServices.set(b.service_id, row)
  }

  const top = (m: Map<string, { id: string; name: string; count: number; image: string | null }>) =>
    [...m.values()].filter((r) => r.count > 0).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 3)
  const bestProducts = top(sold)
  return {
    visits,
    prev_visits: prevVisits,
    sources: Object.entries(sources).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    orders: now.length,
    prev_orders: before.length,
    sales: now.reduce((a, o) => a + revenue(o), 0),
    prev_sales: before.reduce((a, o) => a + revenue(o), 0),
    bookings: bNow.length,
    prev_bookings: booked.filter((b) => inRange(b.created_at, week.prevStart, week.start)).length,
    new_clients: newClients.size,
    best: bestProducts.length ? bestProducts : top(bookedServices),
  }
}

export const isQuiet = (w: ShopWeek) => w.visits === 0 && w.orders === 0 && w.bookings === 0

/** "up 18%", "down 5%", "same as the week before", or null when there's nothing to compare with. */
export function change(now: number, before: number): string | null {
  if (!before) return null
  const pct = Math.round(((now - before) / before) * 100)
  if (pct === 0) return "same as the week before"
  return pct > 0 ? `up ${pct}%` : `down ${-pct}%`
}

// ---------------------------------------------------------------- the tip

export type TipFacts = {
  /** Has services and bookings on (a service provider), rather than a product shop. */
  services: boolean
  unverified: boolean
  /** Stock left of the week's best-selling product, when it's tracked. */
  best_stock: { name: string; left: number } | null
  past_buyers: number
  free_emails_left: number
  free_emails_per_month: number
  products_without_cost: number
  listed: boolean
  services_without_addons: number
  services_count: number
}

export type Tip = { id: string; title: string; text: string }

/** A product (or one choice of it) at or below its "warn me at" number. */
export type RunningLow = { product_id: string; name: string; left: number; image?: string | null }

/** Up to 5 running-low items, sold out first, then fewest left. */
export function runningLow(products: ReportProduct[], max = 5): RunningLow[] {
  return products
    .flatMap((p) => lowItems(p.metadata).map((i) => ({ product_id: p.id, name: i.choice ? `${p.title} (${i.choice})` : p.title, left: i.left, image: p.thumbnail ?? null })))
    .sort((a, b) => a.left - b.left || a.name.localeCompare(b.name))
    .slice(0, max)
}

export const SOURCE_NAMES: Record<string, string> = {
  whatsapp: "WhatsApp", instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", google: "Google",
  aquenora: "AQUENORA shopping", direct: "saved or typed links", other: "other websites",
}

/** One tip: the first rule that fits, but not the same one as last week. */
export function pickTip(w: ShopWeek, f: TipFacts, lastTip?: string | null): Tip {
  const sales = f.services ? w.bookings : w.orders
  const top = w.sources[0]
  const rules: (Tip | null)[] = [
    f.unverified
      ? { id: "verify", title: "Verify your business", text: "Customers can't pay you until your business is verified. On Home, tap Verify now. It takes about 2 minutes." }
      : null,
    w.visits >= 5 && sales === 0
      ? f.services
        ? { id: "looking-not-booking", title: "People are looking but not booking", text: `${w.visits} people visited last week but nobody booked. Add photos of your work to each service and a short description of what's included.` }
        : { id: "looking-not-buying", title: "People are looking but not buying", text: `${w.visits} people visited last week but nobody bought. Clear photos and a short description help customers decide.` }
      : null,
    f.best_stock && f.best_stock.left > 0 && f.best_stock.left <= 3
      ? { id: "restock", title: "Restock your best seller", text: `${f.best_stock.name} has only ${f.best_stock.left} left. Restock it in Products before it sells out.` }
      : null,
    top && w.visits >= 10 && top.count / w.visits >= 0.7
      ? top.name === "whatsapp"
        ? { id: "one-source", title: "Reach new people", text: "Most of your visits came from WhatsApp. Put your link in your Instagram and TikTok bio too, so new customers can find you." }
        : { id: "one-source", title: "Share where your customers are", text: `Most of your visits came from ${SOURCE_NAMES[top.name] ?? top.name}. Share your link on your WhatsApp Status too.` }
      : null,
    f.past_buyers > 0 && f.free_emails_left >= f.free_emails_per_month && f.free_emails_per_month > 0
      ? { id: "email-buyers", title: "Tell past buyers what's new", text: `${f.past_buyers} past ${f.past_buyers === 1 ? "buyer has" : "buyers have"} agreed to hear from you, and you have ${f.free_emails_left} free emails this month. Send them a campaign from Buyers.` }
      : null,
    !f.services && f.products_without_cost > 0
      ? { id: "cost-prices", title: "See your real profit", text: `${f.products_without_cost} of your products ${f.products_without_cost === 1 ? "has" : "have"} no cost price. Add what each one costs you, and Financials will show your real profit.` }
      : null,
    !f.listed
      ? { id: "listed", title: "Let new buyers find you", text: "Your shop is hidden from AQUENORA search. Turn it on in Business, then Settings, so new buyers can find you." }
      : null,
    f.services && f.services_count > 0 && f.services_without_addons === f.services_count
      ? { id: "addons", title: "Earn more per booking", text: "Add extras to your services, like a lash tint or a quick trim. Clients pick them when they book, and your calendar blocks the extra time." }
      : null,
  ]
  const fallbacks: Tip[] = [
    { id: "status", title: "Share your link this week", text: `Post your ${f.services ? "booking" : "shop"} link on your WhatsApp Status. It's where most AQUENORA customers come from.` },
    { id: "bio", title: "Put your link in your bio", text: `Add your ${f.services ? "booking" : "shop"} link to your Instagram and TikTok bio, so every visitor can ${f.services ? "book" : "buy"} in one tap.` },
  ]
  return [...rules.filter((t): t is Tip => !!t), ...fallbacks].find((t) => t.id !== lastTip)!
}

// ---------------------------------------------------------------- turning it off

const secret = () => process.env.WEEKLY_REPORT_SECRET || process.env.JWT_SECRET || "supersecret"
const sign = (sellerId: string) => createHmac("sha256", secret()).update(`weekly-report:${sellerId}`).digest("base64url").slice(0, 24)

/** The one-tap "Turn off weekly reports" link's token: the seller id and a signature (no login needed). */
export const offToken = (sellerId: string) => `${sellerId}.${sign(sellerId)}`

/** The seller id, if the token is genuine. */
export function readOffToken(token: string): string | null {
  const [id, sig] = token.split(".")
  if (!id || !sig) return null
  const a = Buffer.from(sig)
  const b = Buffer.from(sign(id))
  return a.length === b.length && timingSafeEqual(a, b) ? id : null
}

export const offUrl = (sellerId: string) => `${publicApiUrl()}/weekly-report/off/${encodeURIComponent(offToken(sellerId))}`

// ---------------------------------------------------------------- the email

export function renderWeeklyReport(input: { shopName: string; currency: string; services: boolean; week: ShopWeek; tip: Tip; label: string; offUrl: string; low?: RunningLow[] }) {
  const name = input.shopName.trim() || "Your shop"
  const w = input.week
  const quiet = isQuiet(w)
  const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`
  const sales = input.services ? w.bookings : w.orders
  const subject = quiet
    ? `${name} last week, and one tip`
    : sales
      ? `How ${name} did last week: ${plural(w.visits, "visit")}, ${input.services ? plural(w.bookings, "booking") : plural(w.orders, "order")}`
      : `${name} last week: ${plural(w.visits, "visit")}`

  const stats: { label: string; value: string; note: string | null }[] = [
    { label: "Visits", value: w.visits.toLocaleString("en"), note: change(w.visits, w.prev_visits) },
  ]
  if (input.services) {
    stats.push({ label: "Bookings", value: w.bookings.toLocaleString("en"), note: w.new_clients ? plural(w.new_clients, "new client") : change(w.bookings, w.prev_bookings) })
  }
  if (!input.services || w.orders) {
    stats.push({ label: "Orders", value: w.orders.toLocaleString("en"), note: change(w.orders, w.prev_orders) })
    stats.push({ label: "Sales", value: money(w.sales, input.currency), note: change(w.sales, w.prev_sales) })
  }
  const from = w.sources[0] && w.visits ? `Most visits came from ${SOURCE_NAMES[w.sources[0].name] ?? w.sources[0].name}.` : null
  const intro = quiet
    ? `${name} had a quiet week (${input.label}). Here's one thing that can bring customers in this week.`
    : `Here's how ${name} did last week, ${input.label}.`
  const bestTitle = w.orders ? "Best sellers" : "Most booked"
  const low = input.low ?? []
  const link = appUrl()

  // Plain text
  const text = [
    `Hi there,`,
    intro,
    quiet ? null : stats.map((s) => `${s.label}: ${s.value}${s.note ? ` (${s.note})` : ""}`).join("\n") + (from ? `\n${from}` : ""),
    low.length ? `Running low:\n${low.map((l) => `${l.name}: ${l.left === 0 ? "sold out" : `${l.left} left`}. Add stock: ${restockLink(l.product_id)}`).join("\n")}` : null,
    w.best.length ? `${bestTitle}:\n${w.best.map((b, i) => `${i + 1}. ${b.name}: ${w.orders ? `${b.count} sold` : plural(b.count, "booking")}`).join("\n")}` : null,
    `Tip: ${input.tip.title}\n${input.tip.text}`,
    `Open AQUENORA: ${link}`,
    `Need help? Reply to this email or write to ${supportEmail()}.`,
    `You get this every Monday. Turn off weekly reports: ${input.offUrl}`,
    `AQUENORA. Illuminating possibilities. Connecting the world.`,
  ].filter(Boolean).join("\n\n")

  // HTML (tables, so it holds together in Gmail and Outlook)
  const statCells = stats
    .map((s) => `<td style="width:${Math.floor(100 / stats.length)}%;padding:4px;vertical-align:top;"><div style="background:#f6f3ee;border-radius:12px;padding:12px 10px;text-align:center;">
<div style="font-size:12px;color:#6b645a;text-transform:uppercase;letter-spacing:1px;">${escape(s.label)}</div>
<div style="font-size:22px;font-weight:800;margin:4px 0 2px;">${escape(s.value)}</div>
<div style="font-size:12px;color:${s.note?.startsWith("down") ? "#b45309" : "#5B21B6"};">${escape(s.note ?? " ")}</div></div></td>`)
    .join("")
  const best = w.best
    .map((b, i) => `<tr><td style="padding:6px 0;width:56px;">${b.image ? `<img src="${escape(b.image)}" width="48" height="48" alt="" style="display:block;border-radius:8px;object-fit:cover;">` : `<div style="width:48px;height:48px;border-radius:8px;background:#ede9f6;color:#5B21B6;font-weight:800;line-height:48px;text-align:center;">${i + 1}</div>`}</td>
<td style="padding:6px 0;font-size:15px;">${escape(b.name)}</td><td style="padding:6px 0;font-size:14px;color:#6b645a;text-align:right;white-space:nowrap;">${escape(w.orders ? `${b.count} sold` : plural(b.count, "booking"))}</td></tr>`)
    .join("")
  const lowRows = low
    .map((l) => `<tr><td style="padding:6px 0;width:56px;">${l.image ? `<img src="${escape(l.image)}" width="48" height="48" alt="" style="display:block;border-radius:8px;object-fit:cover;">` : `<div style="width:48px;height:48px;border-radius:8px;background:#fef3e2;"></div>`}</td>
<td style="padding:6px 0;font-size:15px;">${escape(l.name)}<br><span style="font-size:13px;font-weight:700;color:${l.left === 0 ? "#b42318" : "#b54708"};">${l.left === 0 ? "Sold out" : `${l.left} left`}</span></td>
<td style="padding:6px 0;text-align:right;"><a href="${escape(restockLink(l.product_id))}" style="display:inline-block;background:#5B21B6;color:#fff;text-decoration:none;font-weight:700;font-size:13px;padding:8px 14px;border-radius:999px;white-space:nowrap;">Add stock</a></td></tr>`)
    .join("")
  const html = `<!doctype html><html><body style="margin:0;background:#f6f3ee;font-family:Arial,Helvetica,sans-serif;color:#1c1a17;">
<div style="max-width:520px;margin:0 auto;padding:28px 16px;">
<div style="background:#0A0612;color:#fff;border-radius:16px 16px 0 0;padding:22px;text-align:center;font-weight:800;letter-spacing:4px;font-size:20px;">AQUENORA</div>
<div style="background:#fff;border-radius:0 0 16px 16px;padding:24px;">
<div style="font-size:12px;color:#6b645a;text-transform:uppercase;letter-spacing:1px;margin:0 0 6px;">Your week · ${escape(input.label)}</div>
<h1 style="font-size:20px;margin:0 0 12px;">${escape(quiet ? `${name} had a quiet week` : `How ${name} did last week`)}</h1>
<p style="font-size:15px;line-height:1.5;margin:0 0 16px;">Hi there, ${escape(quiet ? "here's one thing that can bring customers in this week." : "here are your numbers.")}</p>
${quiet ? "" : `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 -4px 8px;"><tr>${statCells}</tr></table>${from ? `<p style="font-size:14px;color:#4a443c;margin:0 0 18px;">${escape(from)}</p>` : ""}`}
${lowRows ? `<h2 style="font-size:16px;margin:8px 0 6px;">Running low</h2><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px;">${lowRows}</table>` : ""}
${best ? `<h2 style="font-size:16px;margin:8px 0 6px;">${bestTitle}</h2><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px;">${best}</table>` : ""}
<div style="background:#f3efff;border-left:4px solid #5B21B6;border-radius:10px;padding:14px 16px;margin:0 0 20px;">
<div style="font-size:12px;color:#5B21B6;font-weight:700;text-transform:uppercase;letter-spacing:1px;margin:0 0 4px;">💡 Tip of the week</div>
<div style="font-size:16px;font-weight:700;margin:0 0 4px;">${escape(input.tip.title)}</div>
<div style="font-size:15px;line-height:1.5;">${escape(input.tip.text)}</div></div>
<p style="text-align:center;margin:0 0 18px;"><a href="${escape(link)}" style="display:inline-block;background:#5B21B6;color:#fff;text-decoration:none;font-weight:700;padding:13px 24px;border-radius:999px;">Open AQUENORA</a></p>
<p style="font-size:13px;line-height:1.5;color:#6b645a;margin:0;">Need help? Reply to this email or write to <a href="mailto:${escape(supportEmail())}" style="color:#5B21B6;">${escape(supportEmail())}</a>.</p>
</div>
<p style="font-size:12px;line-height:1.5;color:#6b645a;text-align:center;margin:14px 0 0;">You get this every Monday. <a href="${escape(input.offUrl)}" style="color:#6b645a;">Turn off weekly reports</a><br><em>Illuminating possibilities. Connecting the world.</em></p>
</div></body></html>`
  return {
    subject,
    text,
    html,
    reply_to: supportEmail(),
    headers: { "List-Unsubscribe": `<${input.offUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  }
}

export function reportPush(w: ShopWeek, services: boolean, shopName: string) {
  if (isQuiet(w)) return { title: "Your week on AQUENORA", body: `A quiet week for ${shopName}. Here's one tip to bring customers in.`, tab: "home" }
  const plural = (n: number, one: string) => `${n.toLocaleString("en")} ${one}${n === 1 ? "" : "s"}`
  const main = services ? plural(w.bookings, "booking") : plural(w.orders, "order")
  return { title: "Your week on AQUENORA", body: `${main}, ${plural(w.visits, "visit")}. Tap to see your best sellers and a tip.`, tab: "home" }
}

// ---------------------------------------------------------------- gathering and sending

type SellerRow = {
  id: string
  name: string
  email: string
  currency_code: string
  suspended_at: string | Date | null
  verification_status: string
  marketplace_listed: boolean
  booking_settings: { enabled?: boolean } | null
  email_usage: unknown
  weekly_report_off: boolean | null
  weekly_report: WeeklyState | null
  products?: (ReportProduct | null)[] | null
  orders?: unknown[] | null
}

const SELLER_FIELDS = [
  "id", "name", "email", "currency_code", "suspended_at", "verification_status", "marketplace_listed", "booking_settings",
  "email_usage", "weekly_report_off", "weekly_report", "products.id",
]

/** Everything one seller's report needs, worked out for the week before `now`. */
export async function buildReport(container: MedusaContainer, sellerId: string, now = new Date(), lastTip?: string | null) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)
  const week = reportWeek(now)
  const { data } = await query.graph({
    entity: "seller",
    fields: [...SELLER_FIELDS, "products.title", "products.thumbnail", "products.metadata", ...ORDER_FIELDS],
    filters: { id: sellerId },
  })
  const s = data[0] as unknown as SellerRow | undefined
  if (!s) return null
  const since = week.prevStart
  const [visits, bookings, services, contacts, settings] = await Promise.all([
    sellers.listStoreVisits({ seller_id: s.id, day: { $gte: dayOf(since) } } as never, { take: 2000 }),
    sellers.listBookings({ seller_id: s.id }, { select: ["created_at", "status", "email", "service_id", "service_name"], take: 20000 }),
    sellers.listBookingServices({ seller_id: s.id, active: true }, { select: ["id", "name", "images", "addons"] }),
    container.resolve<MarketingModuleService>(MARKETING_MODULE).listMarketingContacts({ seller_id: s.id, subscribed: true }, { select: ["id"], take: 10000 }),
    container.resolve<BillingModuleService>(BILLING_MODULE).getSettings(),
  ])
  const products = (s.products ?? []).filter((p): p is ReportProduct => !!p)
  const orders = (s.orders ?? []).filter(Boolean) as ReportOrder[]
  const svc = services as unknown as { id: string; name: string; images?: unknown; addons?: unknown }[]
  const isServices = !!s.booking_settings?.enabled
  const w = weekNumbers({ visits: visits as unknown as VisitRow[], orders, bookings: bookings as unknown as ReportBooking[], products, services: svc }, week)

  const bestProduct = w.orders ? products.find((p) => p.id === w.best[0]?.id) : undefined
  let bestStock: TipFacts["best_stock"] = null
  if (bestProduct && !madeToOrderDays(bestProduct.metadata) && !digitalOf(bestProduct.metadata) && bestProduct.metadata?.stock != null) {
    bestStock = { name: bestProduct.title, left: totalStock(readOptions(bestProduct.metadata), Number(bestProduct.metadata.stock) || 0) }
  }
  const usage = (s.email_usage ?? null) as EmailUsage
  const used = usage?.month === monthKey(now) ? Number(usage.sent) || 0 : 0
  const facts: TipFacts = {
    services: isServices,
    unverified: s.verification_status === "unverified" || s.verification_status === "rejected",
    best_stock: bestStock,
    past_buyers: contacts.length,
    free_emails_left: Math.max(0, settings.free_emails_per_month - used),
    free_emails_per_month: settings.free_emails_per_month,
    products_without_cost: products.filter((p) => !digitalOf(p.metadata) && p.metadata?.cost_price == null).length,
    listed: s.marketplace_listed !== false,
    services_without_addons: svc.filter((x) => !Array.isArray(x.addons) || !x.addons.length).length,
    services_count: svc.length,
  }
  const tip = pickTip(w, facts, lastTip === undefined ? s.weekly_report?.last_tip : lastTip)
  const email = renderWeeklyReport({ shopName: s.name, currency: s.currency_code, services: isServices, week: w, tip, label: weekLabel(week.start), offUrl: offUrl(s.id), low: runningLow(products) })
  return { seller: s, week, numbers: w, tip, email, push: reportPush(w, isServices, s.name), services: isServices }
}

/** Should this seller get a report for this week? Returns why not, or null. */
export function skipReason(s: Pick<SellerRow, "suspended_at" | "email" | "weekly_report_off" | "weekly_report">, hasSomething: boolean, weekKey: string): string | null {
  if (s.suspended_at) return "suspended"
  if (!s.email) return "no email"
  if (s.weekly_report_off) return "turned off"
  if (!hasSomething) return "empty shop"
  if (s.weekly_report?.last_week === weekKey) return "already sent"
  return null
}

/** Monday's run: every shop that's due gets its report once per week. `to` sends one seller's report to another address (owner's test). */
export async function sendWeeklyReports(container: MedusaContainer, now = new Date(), options: { onlyId?: string; to?: string } = {}) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const sellerModule = container.resolve<SellerModuleService>(SELLER_MODULE)
  const notifications = container.resolve(Modules.NOTIFICATION)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const week = reportWeek(now)

  // A test to the owner: always sent, nothing recorded on the seller.
  if (options.to && options.onlyId) {
    const r = await buildReport(container, options.onlyId, now)
    if (!r) return { sent: 0, paused: 0, skipped: 0 }
    await notifications.createNotifications({ to: options.to, channel: "email", template: "aquenora-weekly-report", data: { ...r.email, subject: `[Test] ${r.email.subject}` } })
    return { sent: 1, paused: 0, skipped: 0 }
  }

  const { data } = await query.graph({ entity: "seller", fields: SELLER_FIELDS, ...(options.onlyId ? { filters: { id: options.onlyId } } : {}) })
  const services = await sellerModule.listBookingServices({ active: true }, { select: ["seller_id"] })
  const hasServices = new Set((services as unknown as { seller_id: string }[]).map((x) => x.seller_id))
  let sent = 0
  let paused = 0
  let skipped = 0
  for (const s of data as unknown as SellerRow[]) {
    const hasSomething = s.booking_settings?.enabled ? hasServices.has(s.id) : (s.products ?? []).length > 0
    if (skipReason(s, hasSomething, week.key)) {
      skipped++
      continue
    }
    try {
      const r = await buildReport(container, s.id, now)
      if (!r) continue
      const state = s.weekly_report ?? {}
      const quiet = isQuiet(r.numbers)
      const quietWeeks = quiet ? (state.quiet_weeks ?? 0) + 1 : 0
      if (quiet && (state.quiet_weeks ?? 0) >= MAX_QUIET_WEEKS) {
        // Paused: no email until the shop gets a visit, an order or a booking again.
        await sellerModule.updateSellers({ id: s.id, weekly_report: { ...state, last_week: week.key, quiet_weeks: quietWeeks } } as never)
        paused++
        continue
      }
      await notifications.createNotifications({ to: s.email, channel: "email", template: "aquenora-weekly-report", data: r.email })
      await sellerModule.updateSellers({ id: s.id, weekly_report: { last_week: week.key, last_tip: r.tip.id, quiet_weeks: quietWeeks, sent_at: now.toISOString() } } as never)
      await pushToSeller(container, s.id, r.push).catch(() => undefined)
      sent++
    } catch (e) {
      logger.warn(`Weekly report to ${s.id} failed: ${e instanceof Error ? e.message : e}`)
    }
  }
  return { sent, paused, skipped }
}

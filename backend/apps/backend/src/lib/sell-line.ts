// "Sell like this on AQUENORA": a small, quiet line in buyer emails from Free shops (and during the Pro
// trial). It follows the same rule as "Powered by AQUENORA" on the store: gone once the seller pays for Pro.
// The link carries the shop's web address (?ref=), so a shop that signs up from it counts as that shop's
// invite (see referrals.ts).
import { showsBadge, type PlanSeller } from "./plans"

/** Who the line credits and which words it uses; null = don't show it. */
export type Sell = { handle: string; services: boolean } | null

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")

/** AQUENORA's home page: https://<STORE_DOMAIN>, else aquenora.com. */
export function homeUrl(): string {
  const domain = (process.env.STORE_DOMAIN ?? "").replace(/^\.+|\.+$/g, "")
  return `https://${domain || "aquenora.com"}`
}

/** The line for a shop, or null when it has paid for Pro. services: "Take bookings like this" wording. */
export function sellFor(seller: Pick<PlanSeller, "pro_paid_until"> & { handle?: string | null }, services: boolean, now = new Date()): Sell {
  return seller.handle && showsBadge(seller, now) ? { handle: seller.handle, services } : null
}

export function sellUrl(handle: string, from = "email"): string {
  return `${homeUrl()}/?ref=${encodeURIComponent(handle)}&from=${encodeURIComponent(from)}`
}

export const sellWords = (services: boolean) => `${services ? "Take bookings" : "Sell"} like this on AQUENORA`

/** The line for an email: html goes under the white card, text at the very end. Empty when sell is null. */
export function sellLine(sell: Sell, from = "email"): { html: string; text: string } {
  if (!sell) return { html: "", text: "" }
  const url = sellUrl(sell.handle, from)
  const words = sellWords(sell.services)
  return {
    html: `<p style="text-align:center;font-size:11px;line-height:1.5;margin:14px 0 0;"><a href="${escape(url)}" style="color:#9a9388;text-decoration:none;">${escape(words)} &rarr;</a></p>`,
    text: `\n\n${words}: ${url}`,
  }
}

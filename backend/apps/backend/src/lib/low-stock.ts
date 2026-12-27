// Low stock alerts for sellers: each product has a "warn me at" number (metadata.warn_at, 3 when
// never set, 0 = off). When a sale takes stock down to that number, the seller gets a push and one
// email for the order. metadata.low_alerted remembers what was already alerted, so a product that
// stays low is not alerted again; adding stock above the number clears it for the next drop.
// Selling the last one is its own alert ("Sold out"), even after a "Running low" one.

import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"
import { appUrl } from "./account-email"
import { digitalOf, madeToOrderDays, readOptions } from "./product-options"
import { pushToSeller } from "./push"
import { SELLER_MODULE } from "../modules/seller"
import type SellerModuleService from "../modules/seller/service"

export const DEFAULT_WARN_AT = 3

type Meta = Record<string, unknown> | null | undefined

/** The product's "warn me at" number: 0 = off (digital and made-to-order products have no stock). */
export function warnAt(metadata: Meta): number {
  if (madeToOrderDays(metadata) || digitalOf(metadata)) return 0
  const n = metadata?.warn_at
  if (n == null || n === "") return DEFAULT_WARN_AT
  const v = Number(n)
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0
}

export type LowItem = { /** "" for the product, or the choice's label with stock per choice. */ choice: string; left: number }

/** What is at or below the number right now: the product, or each choice that has its own stock. */
export function lowItems(metadata: Meta): LowItem[] {
  const at = warnAt(metadata)
  if (!at) return []
  const o = readOptions(metadata)
  if (o?.stock_per_choice) {
    return o.groups[0].choices.filter((c) => (c.stock ?? 0) <= at).map((c) => ({ choice: c.label, left: c.stock ?? 0 }))
  }
  const stock = Number(metadata?.stock ?? 0)
  const left = Number.isFinite(stock) ? stock : 0
  return left <= at ? [{ choice: "", left }] : []
}

const alertedOf = (metadata: Meta): string[] => (Array.isArray(metadata?.low_alerted) ? (metadata!.low_alerted as unknown[]).filter((x): x is string => typeof x === "string") : [])

/**
 * Compares what is low now with what was already alerted: `fresh` needs an alert, `alerted` is the
 * list to save (items back above the number drop out, so the next drop alerts again).
 */
export function lowStockChange(metadata: Meta): { fresh: LowItem[]; alerted: string[]; changed: boolean } {
  const before = alertedOf(metadata)
  const low = lowItems(metadata)
  const key = (i: LowItem) => `${i.left === 0 ? "out" : "low"}:${i.choice}`
  const alerted = low.map(key)
  const fresh = low.filter((i) => !before.includes(key(i)))
  const changed = alerted.length !== before.length || alerted.some((k) => !before.includes(k))
  return { fresh, alerted, changed }
}

/** The seller set stock themselves: remember what is low now without alerting (they're looking at it). */
export function syncLowAlerted(metadata: Record<string, unknown>): void {
  const { alerted } = lowStockChange(metadata)
  metadata.low_alerted = alerted
}

/** Opens the Add stock sheet for a product in the seller app. */
export const restockLink = (productId: string) => `${appUrl()}/?restock=${encodeURIComponent(productId)}`

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")

export type LowAlert = { product_id: string; title: string; choice: string; left: number; image?: string | null }

const leftText = (n: number) => (n === 0 ? "is sold out" : `has ${n} left`)

/** One push per item, up to 3, then one "and 2 more". */
export function lowStockPushes(alerts: LowAlert[]): { title: string; body: string; tab: string; product?: string }[] {
  const shown: { title: string; body: string; tab: string; product?: string }[] = alerts.slice(0, 3).map((a) => ({
    title: a.left === 0 ? "Sold out" : "Running low",
    body: `${a.title}${a.choice ? ` (${a.choice})` : ""} ${leftText(a.left)}. Tap to add stock.`,
    tab: "products",
    product: a.product_id,
  }))
  const more = alerts.length - shown.length
  if (more > 0) shown.push({ title: "Running low", body: `And ${more} more product${more === 1 ? "" : "s"} running low. Tap to see them.`, tab: "products" })
  return shown
}

export function lowStockEmail(input: { shopName: string; alerts: LowAlert[]; settingsUrl: string }) {
  const n = input.alerts.length
  const first = input.alerts[0]
  const subject = n === 1 ? `Running low: ${first.title}${first.choice ? ` (${first.choice})` : ""} ${leftText(first.left)}` : `Running low: ${n} products at ${input.shopName}`
  const line = (a: LowAlert) => `${a.title}${a.choice ? ` (${a.choice})` : ""}: ${a.left === 0 ? "sold out" : `${a.left} left`}`
  const text = `${n === 1 ? "A product is" : `${n} products are`} running low at ${input.shopName}.\n\n${input.alerts.map((a) => `${line(a)}\nAdd stock: ${restockLink(a.product_id)}`).join("\n\n")}\n\nYou can change the "Warn me at" number on each product, or turn these emails off in Settings: ${input.settingsUrl}\n\nAQUENORA`
  const rows = input.alerts
    .map(
      (a) => `<tr>${a.image ? `<td style="padding:10px 0;border-bottom:1px solid #eee7dc;width:56px;"><img src="${esc(a.image)}" alt="" width="48" height="48" style="border-radius:10px;object-fit:cover;display:block;"></td>` : ""}
<td${a.image ? "" : ' colspan="2"'} style="padding:10px ${a.image ? 8 : 0}px;border-bottom:1px solid #eee7dc;font-size:14px;"><b>${esc(a.title)}</b>${a.choice ? `<br><span style="color:#6b645a;">${esc(a.choice)}</span>` : ""}<br><span style="color:${a.left === 0 ? "#b42318" : "#b54708"};font-weight:700;">${a.left === 0 ? "Sold out" : `${a.left} left`}</span></td>
<td style="padding:10px 0;border-bottom:1px solid #eee7dc;text-align:right;"><a href="${esc(restockLink(a.product_id))}" style="display:inline-block;background:#5B21B6;color:#fff;text-decoration:none;font-weight:700;font-size:13px;padding:9px 16px;border-radius:999px;">Add stock</a></td></tr>`
    )
    .join("")
  const html = `<!doctype html><html><body style="margin:0;background:#f6f3ee;font-family:Arial,Helvetica,sans-serif;color:#1c1a17;"><div style="max-width:520px;margin:0 auto;padding:28px 16px;">
<div style="background:#0A0612;color:#fff;border-radius:16px 16px 0 0;padding:18px;text-align:center;"><div style="font-weight:800;font-size:18px;">${esc(input.shopName)}</div><div style="font-size:11px;letter-spacing:3px;color:#cdbcf2;margin-top:3px;">AQUENORA</div></div>
<div style="background:#fff;border-radius:0 0 16px 16px;padding:22px;">
<h1 style="font-size:20px;margin:0 0 8px;">${n === 1 ? "A product is running low" : `${n} products are running low`}</h1>
<p style="font-size:15px;line-height:1.5;margin:0 0 10px;">Add stock before buyers find ${n === 1 ? "it" : "them"} sold out.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 16px;">${rows}</table>
<p style="font-size:12.5px;color:#6b645a;margin:0;">You get this when a product reaches its "Warn me at" number (3 unless you change it on the product). <a href="${esc(input.settingsUrl)}" style="color:#5B21B6;">Turn these emails off</a></p>
</div></div></body></html>`
  return { subject, text, html }
}

type ProductRow = { id: string; title: string; thumbnail?: string | null; metadata: Record<string, unknown> | null }

/**
 * After a sale: alerts the seller about products the order took down to their number. Never throws,
 * so an alert can't break an order.
 */
export async function checkLowStock(container: MedusaContainer, sellerId: string, productIds: string[]): Promise<LowAlert[]> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  try {
    const ids = [...new Set(productIds)]
    if (!ids.length) return []
    const productService = container.resolve(Modules.PRODUCT)
    const products = (await productService.listProducts({ id: ids }, { select: ["id", "title", "thumbnail", "metadata"] })) as unknown as ProductRow[]
    const alerts: LowAlert[] = []
    for (const p of products) {
      const { fresh, alerted, changed } = lowStockChange(p.metadata)
      if (changed) await productService.updateProducts(p.id, { metadata: { ...(p.metadata ?? {}), low_alerted: alerted } })
      for (const f of fresh) alerts.push({ product_id: p.id, title: p.title, choice: f.choice, left: f.left, image: p.thumbnail ?? null })
    }
    if (!alerts.length) return alerts
    for (const msg of lowStockPushes(alerts)) await pushToSeller(container, sellerId, msg)
    const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)
    const s = (await sellers.retrieveSeller(sellerId, { select: ["id", "name", "email", "low_stock_email_off", "suspended_at"] })) as unknown as { name: string; email: string | null; low_stock_email_off?: boolean; suspended_at?: Date | null }
    if (s.email && !s.low_stock_email_off && !s.suspended_at) {
      const email = lowStockEmail({ shopName: s.name, alerts, settingsUrl: `${appUrl()}/?tab=settings` })
      await container.resolve(Modules.NOTIFICATION).createNotifications({ to: s.email, channel: "email", template: "aquenora-low-stock", data: email })
    }
    return alerts
  } catch (e) {
    logger.warn(`Low stock alert for ${sellerId} failed: ${e instanceof Error ? e.message : e}`)
    return []
  }
}

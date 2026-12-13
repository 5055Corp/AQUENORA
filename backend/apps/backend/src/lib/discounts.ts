// Shop discount codes: checking a code against a bag or a booking, and what the seller sees.

import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../modules/seller"
import type SellerModuleService from "../modules/seller/service"
import { money } from "./order-email"

export type DiscountRow = {
  id: string
  seller_id: string
  code: string
  kind: "percent" | "amount"
  value: number
  applies_to: "all" | "chosen"
  item_ids: string[] | null
  ends_at: Date | string | null
  min_order: number | null
  once_per_customer: boolean
  max_uses: number | null
  active: boolean
  created_at?: Date | string
}

/** What an order or booking keeps: the code and the money off. */
export type AppliedDiscount = { code: string; amount: number }

const round2 = (n: number) => Math.round(n * 100) / 100

/** "detty 10" -> "DETTY10". */
export const normalizeCode = (code: string) => code.trim().toUpperCase().replace(/\s+/g, "")

const shortDate = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })

/** "10% off everything", "₦2,000 off chosen products". */
export function describeDiscount(d: Pick<DiscountRow, "kind" | "value" | "applies_to" | "min_order">, currency: string): string {
  const off = d.kind === "percent" ? `${d.value}% off` : `${money(d.value, currency)} off`
  const what = d.applies_to === "chosen" ? "chosen items" : "everything"
  return d.min_order ? `${off} ${what} over ${money(d.min_order, currency)}` : `${off} ${what}`
}

export type DiscountLine = { id: string; total: number }

/**
 * Works out the money off, or throws a message the customer can act on.
 * `lines` are the products or service being bought (id + line total); `uses` / `usedByCustomer` come from the database.
 */
export function evaluateDiscount(
  d: DiscountRow,
  input: { lines: DiscountLine[]; currency: string; uses: number; usedByCustomer: boolean; now?: number }
): AppliedDiscount {
  const now = input.now ?? Date.now()
  const no = (m: string) => new MedusaError(MedusaError.Types.NOT_ALLOWED, m)
  if (!d.active) throw no(`${d.code} isn't valid right now.`)
  if (d.ends_at && new Date(d.ends_at).getTime() <= now) throw no(`This code ended on ${shortDate(d.ends_at)}.`)
  if (d.max_uses != null && input.uses >= d.max_uses) throw no("This code has been fully used.")
  if (d.once_per_customer && input.usedByCustomer) throw no("You've already used this code.")
  const subtotal = round2(input.lines.reduce((a, l) => a + l.total, 0))
  if (d.min_order && subtotal < d.min_order) throw no(`Spend ${money(d.min_order, input.currency)} to use this code.`)
  const chosen = new Set(d.item_ids ?? [])
  const eligible = round2(input.lines.filter((l) => d.applies_to === "all" || chosen.has(l.id)).reduce((a, l) => a + l.total, 0))
  if (eligible <= 0) throw no("This code is for other items in this shop.")
  const amount = d.kind === "percent" ? round2((eligible * Math.min(100, d.value)) / 100) : Math.min(d.value, eligible)
  return { code: d.code, amount: round2(Math.min(amount, subtotal)) }
}

const sellersOf = (c: MedusaContainer) => c.resolve<SellerModuleService>(SELLER_MODULE)

/** Finds the shop's code and checks it. `email` is checked for "once per customer" when known. */
export async function applyDiscount(
  c: MedusaContainer,
  input: { seller_id: string; code: string; email?: string | null; lines: DiscountLine[]; currency: string }
): Promise<{ discount: DiscountRow; applied: AppliedDiscount }> {
  const sellers = sellersOf(c)
  const code = normalizeCode(input.code)
  const [d] = (await sellers.listDiscountCodes({ seller_id: input.seller_id, code }, { take: 1 })) as unknown as DiscountRow[]
  if (!d) throw new MedusaError(MedusaError.Types.NOT_FOUND, `${code || "That code"} isn't a code for this shop.`)
  const [, uses] = d.max_uses != null ? await sellers.listAndCountDiscountUses({ discount_id: d.id }, { take: 1 }) : [[], 0]
  const email = input.email?.trim().toLowerCase()
  const usedByCustomer = !!(d.once_per_customer && email && (await sellers.listDiscountUses({ discount_id: d.id, email }, { take: 1 })).length)
  return { discount: d, applied: evaluateDiscount(d, { lines: input.lines, currency: input.currency, uses, usedByCustomer }) }
}

/** Records a paid order or confirmed booking that used a code (once per order/booking). */
export async function recordDiscountUse(
  c: MedusaContainer,
  input: { seller_id: string; code: string; amount: number; sales: number; email: string; source: "order" | "booking"; source_id: string }
) {
  const sellers = sellersOf(c)
  const [d] = (await sellers.listDiscountCodes({ seller_id: input.seller_id, code: input.code }, { take: 1, withDeleted: true })) as unknown as DiscountRow[]
  if (!d) return
  const [existing] = await sellers.listDiscountUses({ source_id: input.source_id }, { take: 1 })
  if (existing) return
  await sellers.createDiscountUses({
    discount_id: d.id,
    seller_id: input.seller_id,
    code: d.code,
    email: input.email.toLowerCase(),
    source: input.source,
    source_id: input.source_id,
    amount: round2(input.amount),
    sales: round2(input.sales),
  })
}

/** What the seller sees for each code, with how often it was used and the sales it brought in. */
export function sellerDiscount(d: DiscountRow, stats: { uses: number; sales: number } | undefined, now = Date.now()) {
  const ended = !!d.ends_at && new Date(d.ends_at).getTime() <= now
  const full = d.max_uses != null && (stats?.uses ?? 0) >= d.max_uses
  return {
    id: d.id,
    code: d.code,
    kind: d.kind,
    value: Number(d.value),
    applies_to: d.applies_to,
    item_ids: d.item_ids ?? [],
    ends_at: d.ends_at ? new Date(d.ends_at).toISOString() : null,
    min_order: d.min_order == null ? null : Number(d.min_order),
    once_per_customer: d.once_per_customer,
    max_uses: d.max_uses,
    active: d.active,
    status: ended ? ("ended" as const) : full ? ("used_up" as const) : d.active ? ("active" as const) : ("paused" as const),
    uses: stats?.uses ?? 0,
    sales: round2(stats?.sales ?? 0),
    created_at: d.created_at ? new Date(d.created_at).toISOString() : null,
  }
}

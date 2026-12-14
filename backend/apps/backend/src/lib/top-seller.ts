// "Top Seller": verified shops that sell or get booked a lot, with happy customers. Shown on the
// store page and in AQUENORA shopping. Worked out from the last 90 days; kept for 10 minutes.
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../modules/seller"
import type SellerModuleService from "../modules/seller/service"

export const TOP_SELLER = {
  /** Paid orders + bookings in the window. */
  sales: 10,
  days: 90,
  /** Average stars needed once a shop has this many reviews. */
  rating: 4.5,
  minReviews: 3,
}

let cache: { at: number; ids: Set<string> } | null = null

export function isTopSeller(input: { verified: boolean; suspended: boolean; sales: number; ratings: number[]; escalated: boolean }): boolean {
  if (!input.verified || input.suspended || input.escalated) return false
  if (input.sales < TOP_SELLER.sales) return false
  if (input.ratings.length >= TOP_SELLER.minReviews) {
    const avg = input.ratings.reduce((a, r) => a + r, 0) / input.ratings.length
    if (avg < TOP_SELLER.rating) return false
  }
  return true
}

export async function topSellerIds(container: MedusaContainer, now = Date.now()): Promise<Set<string>> {
  if (cache && now - cache.at < 10 * 60000) return cache.ids
  const since = new Date(now - TOP_SELLER.days * 86400000)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)
  const [{ data: orders }, bookings, reviews, escalated, verified] = await Promise.all([
    query.graph({ entity: "order", fields: ["id", "status", "seller.id"], filters: { created_at: { $gte: since } } as never }),
    sellers.listBookings({ starts_at: { $gte: since }, status: ["confirmed", "completed"] } as never, { select: ["seller_id"], take: 100000 }),
    sellers.listReviews({ status: "posted" }, { select: ["seller_id", "rating"], take: 100000 }),
    sellers.listDisputes({ status: "escalated" }, { select: ["seller_id"], take: 10000 }),
    sellers.listSellers({ verification_status: "verified" }, { select: ["id", "suspended_at"], take: 100000 }),
  ])
  const sales = new Map<string, number>()
  for (const o of orders as unknown as { status: string; seller?: { id: string } | null }[]) {
    if (o.status === "canceled" || !o.seller) continue
    sales.set(o.seller.id, (sales.get(o.seller.id) ?? 0) + 1)
  }
  for (const b of bookings as unknown as { seller_id: string }[]) sales.set(b.seller_id, (sales.get(b.seller_id) ?? 0) + 1)
  const ratings = new Map<string, number[]>()
  for (const r of reviews as unknown as { seller_id: string; rating: number | null }[]) {
    if (r.rating == null) continue
    ratings.set(r.seller_id, [...(ratings.get(r.seller_id) ?? []), r.rating])
  }
  const disputed = new Set((escalated as unknown as { seller_id: string }[]).map((d) => d.seller_id))
  const ids = new Set(
    (verified as unknown as { id: string; suspended_at: unknown }[])
      .filter((s) => isTopSeller({ verified: true, suspended: !!s.suspended_at, sales: sales.get(s.id) ?? 0, ratings: ratings.get(s.id) ?? [], escalated: disputed.has(s.id) }))
      .map((s) => s.id)
  )
  cache = { at: now, ids }
  return ids
}

/** Tests: forget the cached list. */
export const resetTopSellers = () => { cache = null }

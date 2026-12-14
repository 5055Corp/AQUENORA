import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { SELLER_MODULE } from "../../../modules/seller"
import type SellerModuleService from "../../../modules/seller/service"
import { dayOf, SHOP_HOME } from "../../../lib/visits"

/**
 * GET /admin/visits?days=14
 * Visits across AQUENORA: store pages per day, the shopping home per day, where store visitors came
 * from, and the most visited stores. Only counts are kept, never who visited.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const n = Math.min(90, Math.max(7, Number(req.query.days) || 14))
  const now = new Date()
  const days = Array.from({ length: n }, (_, i) => dayOf(new Date(now.getTime() - (n - 1 - i) * 86400000)))
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const rows = (await sellers.listStoreVisits({ day: { $gte: days[0] } } as never, { select: ["seller_id", "day", "source", "count"], take: 200000 })) as unknown as { seller_id: string; day: string; source: string; count: number }[]
  const stores = new Map(days.map((d) => [d, 0]))
  const shop = new Map(days.map((d) => [d, 0]))
  const sources: Record<string, number> = {}
  const perStore = new Map<string, number>()
  for (const r of rows) {
    const c = Number(r.count) || 0
    if (r.seller_id === SHOP_HOME) {
      shop.set(r.day, (shop.get(r.day) ?? 0) + c)
      continue
    }
    stores.set(r.day, (stores.get(r.day) ?? 0) + c)
    sources[r.source] = (sources[r.source] ?? 0) + c
    perStore.set(r.seller_id, (perStore.get(r.seller_id) ?? 0) + c)
  }
  const topIds = [...perStore.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
  const named = topIds.length ? await sellers.listSellers({ id: topIds.map(([id]) => id) }, { select: ["id", "name", "handle"] }) : []
  const nameOf = new Map(named.map((s) => [s.id, s]))
  const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0)
  res.json({
    days,
    stores: { by_day: days.map((d) => stores.get(d) ?? 0), total: sum(stores) },
    shop_home: { by_day: days.map((d) => shop.get(d) ?? 0), total: sum(shop) },
    sources: Object.entries(sources).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    top_stores: topIds.flatMap(([id, visits]) => (nameOf.get(id) ? [{ name: nameOf.get(id)!.name, handle: nameOf.get(id)!.handle, visits }] : [])),
  })
}

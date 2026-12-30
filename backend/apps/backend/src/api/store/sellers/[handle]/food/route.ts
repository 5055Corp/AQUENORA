import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { FOOD_CATEGORY, foodSettingsOf, foodUsage, orderDays } from "../../../../../lib/food-orders"
import { foodLimits } from "../../../../../lib/product-options"

/**
 * GET /store/sellers/:handle/food: when customers can order from a food shop. The days and slots,
 * how many of each product are already ordered per day, and each product's daily limit and notice.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "seller",
    fields: ["id", "category", "country_code", "suspended_at", "food_orders", "products.id", "products.metadata", "products.status"],
    filters: { handle: req.params.handle },
  })
  const seller = data[0] as unknown as { id: string; category: string; country_code: string; suspended_at: string | null; food_orders: unknown; products?: ({ id: string; status: string; metadata: Record<string, unknown> | null } | null)[] } | undefined
  const s = foodSettingsOf(seller?.food_orders)
  if (!seller || seller.suspended_at || seller.category !== FOOD_CATEGORY || !s.enabled) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "This shop doesn't take orders for a set time.")
  }
  const days = orderDays(s, seller.country_code)
  const limits = Object.fromEntries((seller.products ?? []).filter((p) => p && p.status === "published").map((p) => [p!.id, foodLimits(p!.metadata)]))
  res.json({
    slot_minutes: s.slot_minutes,
    same_day_cutoff: s.same_day_cutoff,
    catering: s.catering,
    days,
    used: await foodUsage(req.scope, seller.id, days[0].date, s.days_ahead),
    limits,
  })
}

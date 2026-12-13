import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { sellerDiscount, type DiscountRow } from "../../../../lib/discounts"
import { SELLER_MODULE } from "../../../../modules/seller"
import type SellerModuleService from "../../../../modules/seller/service"
import { createDiscountWorkflow } from "../../../../workflows/discounts"
import type { CreateDiscountBody } from "../../validators"

/** GET /sellers/me/discounts: the shop's codes, newest first, with uses and sales. */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const seller_id = req.auth_context.actor_id
  const codes = (await sellers.listDiscountCodes({ seller_id }, { order: { created_at: "DESC" }, take: 500 })) as unknown as DiscountRow[]
  const uses = (await sellers.listDiscountUses({ seller_id }, { select: ["discount_id", "sales"], take: 100000 })) as unknown as { discount_id: string; sales: number }[]
  const stats = new Map<string, { uses: number; sales: number }>()
  for (const u of uses) {
    const s = stats.get(u.discount_id) ?? { uses: 0, sales: 0 }
    s.uses++
    s.sales += Number(u.sales) || 0
    stats.set(u.discount_id, s)
  }
  res.json({ discounts: codes.map((d) => sellerDiscount(d, stats.get(d.id))) })
}

/** POST /sellers/me/discounts: a new code. */
export async function POST(req: AuthenticatedMedusaRequest<CreateDiscountBody>, res: MedusaResponse) {
  const { result } = await createDiscountWorkflow(req.scope).run({ input: { seller_id: req.auth_context.actor_id, fields: req.validatedBody } })
  res.json({ discount: sellerDiscount(result, undefined) })
}

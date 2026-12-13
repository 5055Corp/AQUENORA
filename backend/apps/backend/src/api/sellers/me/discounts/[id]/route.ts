import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { sellerDiscount } from "../../../../../lib/discounts"
import { SELLER_MODULE } from "../../../../../modules/seller"
import type SellerModuleService from "../../../../../modules/seller/service"
import { deleteDiscountWorkflow, updateDiscountWorkflow } from "../../../../../workflows/discounts"
import type { UpdateDiscountBody } from "../../../validators"

/** POST /sellers/me/discounts/:id: edit, pause or turn back on. */
export async function POST(req: AuthenticatedMedusaRequest<UpdateDiscountBody>, res: MedusaResponse) {
  const seller_id = req.auth_context.actor_id
  const { result } = await updateDiscountWorkflow(req.scope).run({ input: { seller_id, id: req.params.id, fields: req.validatedBody } })
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const uses = (await sellers.listDiscountUses({ discount_id: result.id }, { select: ["sales"], take: 100000 })) as unknown as { sales: number }[]
  res.json({ discount: sellerDiscount(result, { uses: uses.length, sales: uses.reduce((a, u) => a + (Number(u.sales) || 0), 0) }) })
}

/** DELETE /sellers/me/discounts/:id */
export async function DELETE(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  await deleteDiscountWorkflow(req.scope).run({ input: { seller_id: req.auth_context.actor_id, id: req.params.id } })
  res.json({ id: req.params.id, deleted: true })
}

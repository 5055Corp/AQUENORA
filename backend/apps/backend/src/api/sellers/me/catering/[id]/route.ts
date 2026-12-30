import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../../../../../modules/seller"
import type SellerModuleService from "../../../../../modules/seller/service"
import type { CateringStatusBody } from "../../../../sellers/validators"

/** POST /sellers/me/catering/:id { status }: the seller marks a request replied to or done. */
export async function POST(req: AuthenticatedMedusaRequest<CateringStatusBody>, res: MedusaResponse) {
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const [r] = await sellers.listCateringRequests({ id: req.params.id, seller_id: req.auth_context.actor_id }, { take: 1 })
  if (!r) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Request not found")
  res.json({ request: await sellers.updateCateringRequests({ id: r.id, status: req.validatedBody.status }) })
}

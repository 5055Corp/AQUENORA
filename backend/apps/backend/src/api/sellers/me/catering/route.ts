import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { SELLER_MODULE } from "../../../../modules/seller"
import type SellerModuleService from "../../../../modules/seller/service"

/** GET /sellers/me/catering: the shop's catering requests, newest first. */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const requests = await req.scope.resolve<SellerModuleService>(SELLER_MODULE).listCateringRequests({ seller_id: req.auth_context.actor_id }, { order: { created_at: "DESC" }, take: 200 })
  res.json({ requests })
}

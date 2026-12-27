import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../../../../modules/seller"
import type SellerModuleService from "../../../../modules/seller/service"
import { ENDED, findByToken, isUsable, publicView, tooManyLookups } from "../../../../lib/shop-invites"

/** GET /sellers/shop-invites/:token: the draft shop behind a "Claim your shop" link (marks it opened). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (tooManyLookups(req)) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Too many tries. Please wait a few minutes.")
  const invite = await findByToken(req.scope, String(req.params.token ?? ""))
  if (!invite || !isUsable(invite)) throw new MedusaError(MedusaError.Types.NOT_FOUND, ENDED)
  if (!invite.opened_at) {
    await req.scope.resolve<SellerModuleService>(SELLER_MODULE).updateShopInvites({ id: invite.id, opened_at: new Date() })
  }
  res.setHeader("X-Robots-Tag", "noindex, nofollow")
  res.json({ invite: publicView(invite) })
}

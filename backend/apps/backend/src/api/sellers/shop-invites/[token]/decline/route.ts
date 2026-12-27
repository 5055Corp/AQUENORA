import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../../../../../modules/seller"
import type SellerModuleService from "../../../../../modules/seller/service"
import { declineWipe, ENDED, findByToken, isUsable, tooManyLookups } from "../../../../../lib/shop-invites"

/**
 * POST /sellers/shop-invites/:token/decline: "Not mine, or not interested". Deletes the business's name,
 * web address, category, country and city at once and ends the link. Only the word "declined" and a
 * one-way fingerprint stay, so AQUENORA is warned before inviting them again.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (tooManyLookups(req)) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Too many tries. Please wait a few minutes.")
  const invite = await findByToken(req.scope, String(req.params.token ?? ""))
  if (!invite || !isUsable(invite)) throw new MedusaError(MedusaError.Types.NOT_FOUND, ENDED)
  await req.scope.resolve<SellerModuleService>(SELLER_MODULE).updateShopInvites({ id: invite.id, status: "declined", ended_at: new Date(), ...declineWipe })
  res.json({ deleted: true })
}

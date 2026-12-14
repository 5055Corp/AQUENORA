import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../../../../../modules/seller"
import type SellerModuleService from "../../../../../modules/seller/service"

/** DELETE /sellers/me/staff/:id: remove someone from the team. Their access stops at once. */
export async function DELETE(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const [member] = await sellers.listSellerStaffs({ id: req.params.id, seller_id: req.auth_context.actor_id }, { take: 1 })
  if (!member) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Team member not found.")
  await sellers.updateSellerStaffs({ id: member.id, status: "removed" })
  // Their login no longer opens this shop.
  if (member.auth_identity_id) {
    const auth = req.scope.resolve(Modules.AUTH)
    const identity = await auth.retrieveAuthIdentity(member.auth_identity_id).catch(() => null)
    if (identity) {
      const meta = { ...(identity.app_metadata ?? {}) } as Record<string, unknown>
      delete meta.seller_id
      delete meta.staff_id
      await auth.updateAuthIdentities({ id: identity.id, app_metadata: meta })
    }
  }
  res.json({ id: member.id, removed: true })
}

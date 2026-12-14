import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../../../../../modules/seller"
import type SellerModuleService from "../../../../../modules/seller/service"
import { staffIdFromToken } from "../../../../../lib/staff"

/**
 * POST /sellers/staff-invites/:token/accept: the invited person, signed up with the invited email,
 * joins the team. Their login then opens the shop (log in again to get a new token).
 */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const id = staffIdFromToken(String(req.params.token ?? ""))
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const [member] = id ? await sellers.listSellerStaffs({ id }, { take: 1 }) : []
  if (!member || member.status === "removed") throw new MedusaError(MedusaError.Types.NOT_FOUND, "This invite has ended. Ask the shop owner to invite you again.")
  const auth = req.scope.resolve(Modules.AUTH)
  const identity = await auth.retrieveAuthIdentity(req.auth_context.auth_identity_id, { relations: ["provider_identities"] })
  const email = identity.provider_identities?.find((p) => p?.provider === "emailpass")?.entity_id?.toLowerCase()
  if (email !== member.email.toLowerCase()) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `Sign up with ${member.email}, the email the invite was sent to.`)
  const meta = (identity.app_metadata ?? {}) as Record<string, unknown>
  if (meta.seller_id && meta.staff_id !== member.id) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This email already has its own shop. Ask the owner to invite a different email.")
  await auth.updateAuthIdentities({ id: identity.id, app_metadata: { ...meta, seller_id: member.seller_id, staff_id: member.id } })
  await sellers.updateSellerStaffs({ id: member.id, status: "active", auth_identity_id: identity.id, joined_at: new Date() })
  res.json({ joined: true })
}

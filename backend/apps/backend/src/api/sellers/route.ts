import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { createSellerWorkflow } from "../../workflows/create-seller"
import { SELLER_MODULE } from "../../modules/seller"
import type SellerModuleService from "../../modules/seller/service"
import type { CreateSellerBody } from "./validators"
import { extendFrom } from "../../lib/pro-billing"
import { ENDED, findByToken, isUsable, PERK_DAYS, sendClaimedEmail } from "../../lib/shop-invites"

/**
 * POST /sellers
 * Creates the store for a newly registered seller login.
 * Call /auth/seller/emailpass/register first and send its token as the Bearer token.
 */
export async function POST(req: AuthenticatedMedusaRequest<CreateSellerBody>, res: MedusaResponse) {
  if (req.auth_context.actor_id) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "This login already has a store.")
  }

  const authModule = req.scope.resolve(Modules.AUTH)
  const identity = await authModule.retrieveAuthIdentity(req.auth_context.auth_identity_id, {
    relations: ["provider_identities"],
  })
  const email = identity.provider_identities?.find((p) => p.provider === "emailpass")?.entity_id

  if (!email) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Sign up with an email and password first.")
  }

  // Invited by another seller: both get a free Pro month after this store's first sale.
  const { referral, invite: inviteToken, ...body } = req.validatedBody
  let referredBy: string | null = null
  if (referral) {
    const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
    const [inviter] = await sellers.listSellers({ handle: referral.toLowerCase() }, { take: 1, select: ["id", "suspended_at"] })
    referredBy = inviter && !inviter.suspended_at ? inviter.id : null
  }

  // Claiming a "Claim your shop" invite: the shop gets the invite's held web address. The web address is
  // unique, so a link can only ever make one shop. Claimed within PERK_DAYS: a free month of Pro (told by email).
  const now = new Date()
  const invite = inviteToken ? await findByToken(req.scope, inviteToken) : null
  if (inviteToken && (!invite || !isUsable(invite, now) || !invite.handle)) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, ENDED)
  }
  const proUntil = invite && now.getTime() - new Date(invite.created_at).getTime() <= PERK_DAYS * 86400000 ? extendFrom(null, now) : null

  const { result: seller } = await createSellerWorkflow(req.scope).run({
    input: {
      auth_identity_id: req.auth_context.auth_identity_id,
      seller: { ...body, email, referred_by: referredBy, ...(invite ? { handle: invite.handle!, pro_paid_until: proUntil } : {}) },
      invite_id: invite?.id,
    },
  })

  if (invite) {
    const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
    await sellers.updateShopInvites({ id: invite.id, status: "claimed", seller_id: seller.id, ended_at: now, opened_at: invite.opened_at ? new Date(invite.opened_at) : now })
    await sendClaimedEmail(req.scope, { to: email, shopName: seller.name, handle: seller.handle, proUntil }).catch(() => undefined)
  }

  res.status(201).json({ seller })
}

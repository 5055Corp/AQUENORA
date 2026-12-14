import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { FRIENDS_PER_MONTH, inviteLink } from "../../../../lib/referrals"
import { SELLER_MODULE } from "../../../../modules/seller"
import type SellerModuleService from "../../../../modules/seller/service"

/**
 * GET /sellers/me/referrals: the seller's invite link, how many joined, how many have a live shop,
 * how many more are needed for the next free month, and the free months earned.
 */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const me = await sellers.retrieveSeller(req.auth_context.actor_id, { select: ["id", "handle", "referral_bonus_months"] })
  const joined = await sellers.listSellers({ referred_by: me.id } as never, { take: 1000, select: ["id", "referral_rewarded_at"] })
  const live = joined.filter((s) => (s as unknown as { referral_rewarded_at: Date | null }).referral_rewarded_at).length
  res.json({
    link: inviteLink(me.handle),
    joined: joined.length,
    live,
    // Kept for older apps: invited shops that earned their reward.
    rewarded: live,
    per_month: FRIENDS_PER_MONTH,
    next_in: FRIENDS_PER_MONTH - (live % FRIENDS_PER_MONTH),
    months: (me as unknown as { referral_bonus_months?: number }).referral_bonus_months ?? 0,
  })
}

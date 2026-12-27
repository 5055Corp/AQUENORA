import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../../../../modules/seller"
import type SellerModuleService from "../../../../modules/seller/service"
import { claimUrl, ensureHandleFree, INVITE_DAYS, inviteMessage, newToken, ownerView, type InviteRow } from "../../../../lib/shop-invites"
import type { ShopInviteActionBody } from "../../../sellers/validators"

/**
 * POST /admin/shop-invites/:id
 * { action: "cancel" }: the link stops working and the web address is freed (only open invites hold one; deleted with the clean-up later).
 * { action: "renew" }: a new link for 30 more days (the old link stops working). Not for claimed or declined invites.
 */
export async function POST(req: MedusaRequest<ShopInviteActionBody>, res: MedusaResponse) {
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const [row] = (await sellers.listShopInvites({ id: String(req.params.id) }, { take: 1 })) as unknown as InviteRow[]
  if (!row) throw new MedusaError(MedusaError.Types.NOT_FOUND, "That invite is gone.")
  if (row.status === "claimed" || row.status === "declined") {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, row.status === "claimed" ? "This shop was already claimed." : "This business declined. Start a new invite if they change their mind.")
  }
  const now = new Date()

  if (req.validatedBody.action === "cancel") {
    if (row.status !== "open") throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This invite has already ended.")
    const updated = (await sellers.updateShopInvites({ id: row.id, status: "cancelled", ended_at: now })) as unknown as InviteRow
    res.json({ invite: ownerView(updated, now) })
    return
  }

  // Renew: the web address held again (it may have been taken meanwhile).
  const handle = row.handle
  if (!handle || !row.name) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This invite can't be renewed. Start a new one.")
  await ensureHandleFree(req.scope, handle, row.id)
  const { token, hash } = newToken()
  const updated = (await sellers.updateShopInvites({
    id: row.id, token_hash: hash, status: "open", handle, opened_at: null, ended_at: null,
    expires_at: new Date(now.getTime() + INVITE_DAYS * 86400000),
  })) as unknown as InviteRow
  const link = claimUrl(token)
  res.json({ invite: ownerView(updated, now), link, message: inviteMessage(updated, link) })
}

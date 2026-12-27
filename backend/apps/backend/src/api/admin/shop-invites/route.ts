import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../../../modules/seller"
import type SellerModuleService from "../../../modules/seller/service"
import { toHandle } from "../../../workflows/create-seller"
import {
  claimUrl, ensureHandleFree, fingerprint, INVITE_DAYS, inviteMessage, isUsable, MAX_OPEN, newToken, ownerView, type InviteRow,
} from "../../../lib/shop-invites"
import type { CreateShopInviteBody } from "../../sellers/validators"

/** GET /admin/shop-invites: the owner's "Claim your shop" invites, newest first. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const rows = (await sellers.listShopInvites({}, { take: 500, order: { created_at: "DESC" } })) as unknown as InviteRow[]
  const now = new Date()
  res.json({ invites: rows.map((r) => ownerView(r, now)), open: rows.filter((r) => isUsable(r, now)).length, max_open: MAX_OPEN })
}

/**
 * POST /admin/shop-invites: start a private draft shop and get its link (shown once: only its hash is kept).
 * A business that declined before is refused unless confirm_declined is true.
 */
export async function POST(req: MedusaRequest<CreateShopInviteBody>, res: MedusaResponse) {
  const body = req.validatedBody
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const now = new Date()
  const open = ((await sellers.listShopInvites({ status: "open" }, { take: 1000 })) as unknown as InviteRow[]).filter((r) => isUsable(r, now))
  if (open.length >= MAX_OPEN) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `You have ${MAX_OPEN} open invites. Cancel some, or wait for them to be claimed or end.`)
  }
  const fp = fingerprint(body.name, body.city ?? null)
  if (!body.confirm_declined) {
    const [declined] = await sellers.listShopInvites({ fingerprint: fp, status: "declined" }, { take: 1 })
    if (declined) {
      res.status(409).json({ type: "declined", message: `This business declined an earlier invite on ${new Date((declined as unknown as InviteRow).ended_at ?? now).toDateString().slice(4)}. Invite them again anyway?` })
      return
    }
  }
  const handle = toHandle(body.handle ?? body.name)
  await ensureHandleFree(req.scope, handle)

  const { token, hash } = newToken()
  const row = (await sellers.createShopInvites({
    token_hash: hash,
    status: "open",
    name: body.name,
    handle,
    category: body.category,
    country_code: body.country_code,
    city: body.city ?? null,
    fingerprint: fp,
    expires_at: new Date(now.getTime() + INVITE_DAYS * 86400000),
  })) as unknown as InviteRow
  const link = claimUrl(token)
  res.status(201).json({ invite: ownerView(row, now), link, message: inviteMessage(row, link) })
}

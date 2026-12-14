import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../../../../modules/seller"
import type SellerModuleService from "../../../../modules/seller/service"
import { staffIdFromToken } from "../../../../lib/staff"

/** GET /sellers/staff-invites/:token: which shop invited you, and the email to sign up with. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const id = staffIdFromToken(String(req.params.token ?? ""))
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const [member] = id ? await sellers.listSellerStaffs({ id }, { take: 1 }) : []
  if (!member || member.status === "removed") throw new MedusaError(MedusaError.Types.NOT_FOUND, "This invite has ended. Ask the shop owner to invite you again.")
  const shop = await sellers.retrieveSeller(member.seller_id, { select: ["name"] })
  res.json({ invite: { shop: shop.name, email: member.email, name: member.name, accepted: member.status === "active" } })
}

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { publicReview, summarize, type ReviewRow } from "../../../../../lib/reviews"
import { SELLER_MODULE } from "../../../../../modules/seller"
import type SellerModuleService from "../../../../../modules/seller/service"

/** GET /store/sellers/:handle/reviews: the shop's rating and its newest reviews. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const [seller] = await sellers.listSellers({ handle: req.params.handle }, { select: ["id", "suspended_at"] })
  if (!seller || (seller as { suspended_at?: Date | null }).suspended_at) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Store not found.")
  const rows = (await sellers.listReviews({ seller_id: seller.id, status: "posted" }, { order: { posted_at: "DESC" }, take: 1000 })) as unknown as ReviewRow[]
  res.json({ summary: summarize(rows), reviews: rows.slice(0, 200).map(publicReview) })
}

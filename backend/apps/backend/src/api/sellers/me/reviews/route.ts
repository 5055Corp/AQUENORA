import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { sellerReview, summarize, type ReviewRow } from "../../../../lib/reviews"
import { SELLER_MODULE } from "../../../../modules/seller"
import type SellerModuleService from "../../../../modules/seller/service"

/** GET /sellers/me/reviews: the shop's rating and every posted review (hidden ones too, marked). */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const rows = (await sellers.listReviews(
    { seller_id: req.auth_context.actor_id, status: ["posted", "hidden"] } as never,
    { order: { posted_at: "DESC" }, take: 1000 }
  )) as unknown as ReviewRow[]
  res.json({ summary: summarize(rows.filter((r) => r.status === "posted")), reviews: rows.map(sellerReview) })
}

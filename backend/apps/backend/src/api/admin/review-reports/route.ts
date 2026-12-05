import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { sellerReview, type ReviewRow } from "../../../lib/reviews"
import { SELLER_MODULE } from "../../../modules/seller"
import type SellerModuleService from "../../../modules/seller/service"

/** GET /admin/review-reports: reviews sellers have reported, waiting for AQUENORA's decision. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const rows = (await sellers.listReviews({ status: "posted", report_status: "open" }, { order: { reported_at: "ASC" }, take: 200 })) as unknown as ReviewRow[]
  const shops = rows.length ? await sellers.listSellers({ id: [...new Set(rows.map((r) => r.seller_id))] }, { select: ["id", "name", "handle"] }) : []
  const s = new Map(shops.map((x) => [x.id, x]))
  res.json({ reports: rows.map((r) => ({ ...sellerReview(r), seller: s.get(r.seller_id) ?? null })) })
}

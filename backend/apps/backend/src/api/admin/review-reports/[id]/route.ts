import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { sellerReview } from "../../../../lib/reviews"
import { moderateReviewWorkflow } from "../../../../workflows/reviews"
import type { ModerateReviewBody } from "../../../sellers/validators"

/** POST /admin/review-reports/:id { action: hide | keep } */
export async function POST(req: MedusaRequest<ModerateReviewBody>, res: MedusaResponse) {
  const { result } = await moderateReviewWorkflow(req.scope).run({ input: { id: req.params.id, action: req.validatedBody.action } })
  res.json({ review: sellerReview(result) })
}

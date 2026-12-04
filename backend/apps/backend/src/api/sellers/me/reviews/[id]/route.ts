import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { sellerReview } from "../../../../../lib/reviews"
import { replyToReviewWorkflow, reportReviewWorkflow } from "../../../../../workflows/reviews"
import type { SellerReviewActionBody } from "../../../validators"

/** POST /sellers/me/reviews/:id { action: reply, reply } | { action: report, reason } */
export async function POST(req: AuthenticatedMedusaRequest<SellerReviewActionBody>, res: MedusaResponse) {
  const seller_id = req.auth_context.actor_id
  const body = req.validatedBody
  const { result } =
    body.action === "reply"
      ? await replyToReviewWorkflow(req.scope).run({ input: { seller_id, id: req.params.id, reply: body.reply } })
      : await reportReviewWorkflow(req.scope).run({ input: { seller_id, id: req.params.id, reason: body.reason } })
  res.json({ review: sellerReview(result) })
}

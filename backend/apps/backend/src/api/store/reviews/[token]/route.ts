import crypto from "node:crypto"
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { uploadFilesWorkflow } from "@medusajs/medusa/core-flows"
import { IMAGE_EXT, looksLikeImage } from "../../../../lib/image-bytes"
import { pushToSeller } from "../../../../lib/push"
import { publicReview, reviewIdFromToken, type ReviewRow } from "../../../../lib/reviews"
import { SELLER_MODULE } from "../../../../modules/seller"
import type SellerModuleService from "../../../../modules/seller/service"
import { postReviewWorkflow } from "../../../../workflows/reviews"
import type { PostReviewBody } from "../../../sellers/validators"

async function load(req: MedusaRequest) {
  const id = reviewIdFromToken(String(req.params.token ?? ""))
  if (!id) throw new MedusaError(MedusaError.Types.NOT_FOUND, "We couldn't find that review link.")
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const [r] = await sellers.listReviews({ id })
  if (!r) throw new MedusaError(MedusaError.Types.NOT_FOUND, "We couldn't find that review link.")
  const shop = await sellers.retrieveSeller(r.seller_id, { select: ["id", "name", "handle", "accent", "suspended_at"] })
  if ((shop as { suspended_at?: Date | null }).suspended_at) throw new MedusaError(MedusaError.Types.NOT_FOUND, "This shop is not available.")
  return { review: r as unknown as ReviewRow, shop: shop as unknown as { id: string; name: string; handle: string; accent: string | null } }
}

/** GET /store/reviews/:token: what the "How was it?" page needs (from the customer's private link). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { review: r, shop } = await load(req)
  res.json({
    review: {
      status: r.status === "hidden" ? "posted" : r.status,
      source: r.source,
      item_title: r.item_title,
      staff_name: r.staff_name,
      suggested_name: r.customer_name,
      posted: r.status === "posted" || r.status === "hidden" ? publicReview(r) : null,
    },
    shop: { name: shop.name, handle: shop.handle, accent: shop.accent },
  })
}

/** POST /store/reviews/:token { rating, body?, name, photo? }: posts the review (once). */
export async function POST(req: MedusaRequest<PostReviewBody>, res: MedusaResponse) {
  const { review: r, shop } = await load(req)
  const body = req.validatedBody
  let photo: string | null = null
  if (body.photo) {
    const buf = Buffer.from(body.photo.data, "base64")
    if (buf.length > 2 * 1024 * 1024) throw new MedusaError(MedusaError.Types.INVALID_DATA, "That photo is too big. Use one under 2 MB.")
    if (!looksLikeImage(buf, body.photo.mime_type)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "That file isn't a photo we can use. Try a JPG, PNG or WebP.")
    const name = `review-${r.id}-${crypto.randomBytes(4).toString("hex")}.${IMAGE_EXT[body.photo.mime_type]}`
    const { result } = await uploadFilesWorkflow(req.scope).run({ input: { files: [{ filename: name, mimeType: body.photo.mime_type, content: body.photo.data, access: "public" }] } })
    photo = result[0].url
  }
  const { result } = await postReviewWorkflow(req.scope).run({ input: { review_id: r.id, rating: body.rating, body: body.body ?? null, name: body.name, photo } })
  // Tell the seller (never blocks or fails the review).
  void pushToSeller(req.scope, shop.id, { title: `New ${"★".repeat(result.rating ?? 0)} review`, body: `${result.name}: ${result.body?.slice(0, 90) || result.item_title}`, tab: "business" })
  res.json({ review: publicReview(result) })
}

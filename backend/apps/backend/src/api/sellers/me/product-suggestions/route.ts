import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { looksLikeImage } from "../../../../lib/image-bytes"
import {
  addPhotoUse,
  failureReason,
  monthOf,
  type PhotoAiUsage,
  photoAiConfig,
  photoAllowance,
  PhotoSuggestError,
  type PhotoSuggestResult,
  suggestFromPhoto,
} from "../../../../lib/photo-suggest"
import { resolvePlan } from "../../../../lib/plans"
import { BILLING_MODULE } from "../../../../modules/billing"
import type BillingModuleService from "../../../../modules/billing/service"
import { SELLER_MODULE } from "../../../../modules/seller"
import type SellerModuleService from "../../../../modules/seller/service"
import { recordPhotoSuggestionWorkflow } from "../../../../workflows/photo-suggestions"
import type { ProductSuggestionBody } from "../../validators"

type SellerRow = { id: string; category: string | null; photo_ai_usage: PhotoAiUsage; trial_ends_at: Date | null; pro_paid_until: Date | null }

async function load(req: AuthenticatedMedusaRequest) {
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const seller = (await sellers.retrieveSeller(req.auth_context.actor_id)) as unknown as SellerRow
  const { plan } = await resolvePlan(req.scope, seller)
  const cfg = photoAiConfig()
  return { sellers, seller, cfg, allowance: photoAllowance(seller.photo_ai_usage, plan, cfg) }
}

/** GET /sellers/me/product-suggestions: whether photo suggestions are on, and how many are left. */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { allowance } = await load(req)
  res.json({ allowance })
}

/**
 * POST /sellers/me/product-suggestions { mime_type, data (base64) }
 * Suggests a name, description, category and type from one product photo. Saves nothing: the seller
 * checks the suggestion and adds the product as usual. `suggestion` is null when the photo isn't a product,
 * or when the AI gave no answer: then `failed` says why ("key", "credit", "busy" or "unreadable").
 */
export async function POST(req: AuthenticatedMedusaRequest<ProductSuggestionBody>, res: MedusaResponse) {
  const { mime_type, data } = req.validatedBody
  const { seller, cfg, allowance } = await load(req)
  if (!cfg.enabled) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Photo suggestions aren't switched on yet. Fill in the details yourself.")
  }
  if (allowance.left <= 0) {
    const msg =
      allowance.month_left <= 0
        ? // No mention of Pro here: the iPhone app shows this too (App Store rule 3.1.1). The app adds it elsewhere.
          `You've used this month's ${allowance.per_month} photo suggestions. They come back on the 1st.`
        : "You've used today's photo suggestions. Try again tomorrow."
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, msg)
  }
  const billing = req.scope.resolve<BillingModuleService>(BILLING_MODULE)
  const month = monthOf(new Date())
  if (cfg.monthly_budget_usd > 0 && (await billing.getAiSpend(month)) >= cfg.monthly_budget_usd) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Photo suggestions are paused for now. Fill in the details yourself.")
  }
  const buf = Buffer.from(data, "base64")
  if (buf.length > 1.5 * 1024 * 1024 || !looksLikeImage(buf, mime_type)) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "That file isn't a photo we can read. Try a JPG, PNG or WebP photo.")
  }

  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  let result: PhotoSuggestResult
  try {
    result = await suggestFromPhoto({ model: cfg.model, mime_type, data, store_category: seller.category })
  } catch (e) {
    // No usable answer (AI declined, slow, down, or the key is wrong): the seller fills the form in themselves.
    // A billed answer still counts toward AQUENORA's spend, but not against the seller's allowance.
    const billed = e instanceof PhotoSuggestError ? e.billed : undefined
    if (billed) await recordPhotoSuggestionWorkflow(req.scope).run({ input: { seller_id: seller.id, cost_usd: billed.cost_usd, count: false } })
    const reason = failureReason(e)
    logger.warn(`photo-suggest failed seller=${seller.id} reason=${reason} ${(e as Error).name}: ${(e as Error).message}`)
    // Not an error response: the app shows a message for the reason, and the seller fills in the form.
    res.json({ suggestion: null, failed: reason, allowance })
    return
  }
  await recordPhotoSuggestionWorkflow(req.scope).run({ input: { seller_id: seller.id, cost_usd: result.cost_usd, count: true } })
  logger.info(`photo-suggest seller=${seller.id} model=${result.model} in=${result.input_tokens} out=${result.output_tokens} usd=${result.cost_usd.toFixed(5)}`)
  res.json({ suggestion: result.suggestion, allowance: photoAllowance(addPhotoUse(seller.photo_ai_usage), allowance.plan, cfg) })
}

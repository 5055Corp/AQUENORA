import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { addPhotoUse, monthOf, type PhotoAiUsage } from "../lib/photo-suggest"
import { BILLING_MODULE } from "../modules/billing"
import type BillingModuleService from "../modules/billing/service"
import { SELLER_MODULE } from "../modules/seller"
import type SellerModuleService from "../modules/seller/service"

/** count: false = the answer wasn't usable, so it costs AQUENORA but not the seller's allowance. */
type Input = { seller_id: string; cost_usd: number; count: boolean }

/** One more photo suggestion against the seller's month and day. */
const countPhotoUseStep = createStep("count-photo-use", async (input: Input, { container }) => {
  if (!input.count) return new StepResponse(null, null)
  const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)
  const s = (await sellers.retrieveSeller(input.seller_id, { select: ["id", "photo_ai_usage"] })) as unknown as { photo_ai_usage: PhotoAiUsage }
  const next = addPhotoUse(s.photo_ai_usage)
  await sellers.updateSellers({ id: input.seller_id, photo_ai_usage: next } as never)
  return new StepResponse(next, { id: input.seller_id, photo_ai_usage: s.photo_ai_usage })
}, async (before, { container }) => {
  if (before) await container.resolve<SellerModuleService>(SELLER_MODULE).updateSellers(before as never)
})

/** Adds what the AI call cost to this month's total (checked against the owner's spend ceiling). */
const addAiSpendStep = createStep("add-ai-spend", async (input: Input, { container }) => {
  await container.resolve<BillingModuleService>(BILLING_MODULE).addAiSpend(monthOf(new Date()), input.cost_usd)
  return new StepResponse(true)
})

/** Records one photo suggestion: the seller's allowance and AQUENORA's AI spend. */
export const recordPhotoSuggestionWorkflow = createWorkflow("record-photo-suggestion", function (input: Input) {
  addAiSpendStep(input)
  return new WorkflowResponse(countPhotoUseStep(input))
})

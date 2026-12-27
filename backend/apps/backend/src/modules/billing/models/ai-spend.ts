import { model } from "@medusajs/framework/utils"

/**
 * What AQUENORA spent on AI in one month (product suggestions from a photo), summed over all sellers.
 * Checked against PHOTO_AI_MONTHLY_BUDGET_USD so the feature pauses before the bill passes it.
 */
const AiSpend = model.define("ai_spend", {
  id: model.id({ prefix: "aisp" }).primaryKey(),
  // "2026-12"
  month: model.text().unique(),
  cost_usd: model.float().default(0),
  requests: model.number().default(0),
})

export default AiSpend

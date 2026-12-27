// Add a product from a photo: Claude (Anthropic's AI) looks at one product photo and suggests a name,
// description, category and type. The seller always checks and edits them before adding the product;
// nothing is saved here. Price, stock and options are never suggested.
//
// AQUENORA pays for each photo (Anthropic bills the ANTHROPIC_API_KEY account per use). Settings, all optional
// except the key:
//   ANTHROPIC_API_KEY             turns the feature on
//   PHOTO_AI_MODEL                default claude-haiku-5-5 (cheapest); claude-sonnet-5-6 or claude-opus-5-6 if it needs to be more accurate
//   PHOTO_AI_FREE_PER_MONTH       photos a month on the Free plan (default 20)
//   PHOTO_AI_PRO_PER_MONTH        photos a month on Pro and the free trial (default 300)
//   PHOTO_AI_DAILY_CAP            photos a day per seller, any plan (default 50)
//   PHOTO_AI_MONTHLY_BUDGET_USD   pause for everyone once the month's AI spend reaches this (default 50; 0 = no limit)

import Anthropic from "@anthropic-ai/sdk"
import { PRODUCT_CATEGORIES, SUBCATEGORIES } from "./categories"

export type PhotoAiUsage = { month: string; used: number; day: string; day_used: number } | null

export type PhotoAiConfig = {
  enabled: boolean
  model: string
  free_per_month: number
  pro_per_month: number
  daily_cap: number
  monthly_budget_usd: number
}

const num = (v: string | undefined, d: number) => {
  const n = Number(v)
  return v !== undefined && v.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : d
}

export function photoAiConfig(env: NodeJS.ProcessEnv = process.env): PhotoAiConfig {
  return {
    enabled: !!env.ANTHROPIC_API_KEY?.trim(),
    model: env.PHOTO_AI_MODEL?.trim() || "claude-haiku-5-5",
    free_per_month: Math.floor(num(env.PHOTO_AI_FREE_PER_MONTH, 20)),
    pro_per_month: Math.floor(num(env.PHOTO_AI_PRO_PER_MONTH, 300)),
    daily_cap: Math.floor(num(env.PHOTO_AI_DAILY_CAP, 50)),
    monthly_budget_usd: num(env.PHOTO_AI_MONTHLY_BUDGET_USD, 50),
  }
}

export const monthOf = (now: Date) => now.toISOString().slice(0, 7)
export const dayOf = (now: Date) => now.toISOString().slice(0, 10)

/** What a seller has left this month and today. */
export function photoAllowance(usage: PhotoAiUsage, plan: "free" | "pro", cfg: PhotoAiConfig, now = new Date()) {
  const used = usage?.month === monthOf(now) ? Number(usage.used) || 0 : 0
  const dayUsed = usage?.day === dayOf(now) ? Number(usage.day_used) || 0 : 0
  const perMonth = plan === "pro" ? cfg.pro_per_month : cfg.free_per_month
  return {
    enabled: cfg.enabled,
    plan,
    per_month: perMonth,
    used_this_month: used,
    left: Math.max(0, Math.min(perMonth - used, cfg.daily_cap - dayUsed)),
    month_left: Math.max(0, perMonth - used),
    resets_at: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString(),
  }
}

/** Usage after one more photo. */
export function addPhotoUse(usage: PhotoAiUsage, now = new Date()): NonNullable<PhotoAiUsage> {
  const month = monthOf(now)
  const day = dayOf(now)
  return {
    month,
    used: (usage?.month === month ? Number(usage.used) || 0 : 0) + 1,
    day,
    day_used: (usage?.day === day ? Number(usage.day_used) || 0 : 0) + 1,
  }
}

/** Anthropic list prices, US dollars per million tokens (Dec 2026). Unknown models are priced like Opus. */
const PRICES: Record<string, { input: number; output: number }> = {
  "claude-opus-5-6": { input: 4, output: 20 },
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-opus-5": { input: 5, output: 25 },
  "claude-opus-4-8": { input: 5, output: 25 },
  "claude-sonnet-5-6": { input: 2, output: 10 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-sonnet-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
}

export function costUsd(model: string, input_tokens: number, output_tokens: number): number {
  const p = PRICES[model] ?? { input: 5, output: 25 }
  return (input_tokens * p.input + output_tokens * p.output) / 1_000_000
}

const ALL_TYPES = [...new Set(Object.values(SUBCATEGORIES).flat())]

/** The answer's shape. Structured outputs keep Claude to it, so a category outside AQUENORA's list can't come back. */
export const SUGGESTION_SCHEMA = {
  type: "object",
  properties: {
    is_product: { type: "boolean", description: "False if the photo doesn't show something a shop could sell, or shows an item AQUENORA doesn't allow." },
    name: { type: "string", description: "Product name, at most 80 characters. Empty when is_product is false." },
    description: { type: "string", description: "2 to 4 short sentences, at most 600 characters. Empty when is_product is false." },
    category: { type: "string", enum: PRODUCT_CATEGORIES },
    subcategory: { type: "string", enum: [...ALL_TYPES, ""], description: "A type from the chosen category's list, or empty if none fits." },
  },
  required: ["is_product", "name", "description", "category", "subcategory"],
  additionalProperties: false,
} as const

const typesList = Object.entries(SUBCATEGORIES)
  .map(([c, types]) => `- ${c}: ${types.join(", ")}`)
  .join("\n")

export const SYSTEM_PROMPT = `You help sellers on AQUENORA, an online store builder for African sellers and the diaspora, list a product from one photo. The seller checks and edits your suggestion before anything is published.

Look at the photo and suggest:
- name: what a shopper would search for, specific and plain, at most 80 characters. Include colour, material or style when the photo shows them. Example: "Red and gold Ankara wrap dress".
- description: 2 to 4 short, warm sentences, at most 600 characters, about what the photo shows: what it is, what it looks like, what it's good for.
- category and subcategory (type), chosen only from this list. Leave subcategory empty if none fits.
${typesList}

Rules:
- Describe only what you can see. Don't guess sizes, quantities, weights or ingredients that aren't visible.
- No brand names unless the brand is clearly printed on the item, and never words like "original", "authentic" or "genuine".
- No health, medical, weight-loss or whitening claims for food, skincare or hair products.
- No prices, stock, delivery or shipping promises.
- If a person is in the photo, describe only the item they wear or hold, never the person.
- Plain English in short sentences. No hype words like "amazing", "stunning" or "best", no emoji, no hashtags.
- Set is_product to false, with empty name and description, if the photo isn't a sellable product (a screenshot, a selfie, a blank or unclear image) or shows weapons, drugs, tobacco, alcohol, medicines, live animals, adult content or counterfeit goods.`

export type Suggestion = { name: string; description: string; category: string; subcategory: string | null }

/** Tidies Claude's answer: trims, cuts to length, drops a type that isn't in the chosen category. Null = not a product. */
export function cleanSuggestion(raw: unknown): Suggestion | null {
  const r = (raw ?? {}) as Record<string, unknown>
  if (r.is_product !== true) return null
  const text = (v: unknown, max: number) => {
    const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : ""
    return s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s
  }
  const name = text(r.name, 80)
  if (!name) return null
  const category = typeof r.category === "string" && SUBCATEGORIES[r.category] ? r.category : null
  if (!category) return null
  const sub = typeof r.subcategory === "string" && SUBCATEGORIES[category].includes(r.subcategory) ? r.subcategory : null
  return { name, description: text(r.description, 600), category, subcategory: sub }
}

export type Billed = { model: string; input_tokens: number; output_tokens: number; cost_usd: number }

/** No usable answer. `billed` is set when Anthropic still charged for the request. */
export class PhotoSuggestError extends Error {
  constructor(message: string, readonly billed?: Billed) {
    super(message)
    this.name = "PhotoSuggestError"
  }
}

export type PhotoSuggestResult = {
  suggestion: Suggestion | null
  model: string
  input_tokens: number
  output_tokens: number
  cost_usd: number
}

let client: Anthropic | null = null
const getClient = () => (client ??= new Anthropic({ timeout: 30_000, maxRetries: 1 }))

/**
 * Asks Claude for a suggestion. Throws PhotoSuggestError when no usable answer came back
 * (the error carries the cost when one was billed, so it still counts toward the spend ceiling).
 */
export async function suggestFromPhoto(input: {
  model: string
  mime_type: "image/webp" | "image/jpeg" | "image/png"
  data: string
  store_category: string | null
  api?: Pick<Anthropic, "beta">
}): Promise<PhotoSuggestResult> {
  const api = input.api ?? getClient()
  // Haiku has no server-side fallback; on the others, a declined request is retried on a fallback model.
  const fallback = input.model.startsWith("claude-haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
  const hint = input.store_category ? `The shop's main category is "${input.store_category}", but choose whatever fits this product.` : ""
  const response = await api.beta.messages.create({
    model: input.model,
    max_tokens: 4000,
    system: SYSTEM_PROMPT,
    output_config: { effort: "low", format: { type: "json_schema", schema: SUGGESTION_SCHEMA as unknown as { [key: string]: unknown } } },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: input.mime_type, data: input.data } },
          { type: "text", text: `Suggest a listing for this product photo. ${hint}`.trim() },
        ],
      },
    ],
    ...fallback,
  })
  const model = response.model || input.model
  const input_tokens = response.usage?.input_tokens ?? 0
  const output_tokens = response.usage?.output_tokens ?? 0
  const cost_usd = costUsd(model, input_tokens, output_tokens)
  const billed: Billed = { model, input_tokens, output_tokens, cost_usd }
  if (response.stop_reason !== "end_turn") {
    throw new PhotoSuggestError(`No usable answer (${response.stop_reason})`, billed)
  }
  const texts = response.content.filter((b) => b.type === "text") as { text: string }[]
  const last = texts[texts.length - 1]
  let parsed: unknown
  try {
    parsed = JSON.parse(last?.text ?? "")
  } catch {
    throw new PhotoSuggestError("The answer wasn't valid JSON", billed)
  }
  return { suggestion: cleanSuggestion(parsed), ...billed }
}

/**
 * Why a suggestion failed, as a short code the app turns into a message:
 * "key" (key rejected), "credit" (no AI credit left), "busy" (AI slow, busy or unreachable), "unreadable" (no usable answer).
 */
export function failureReason(e: unknown): "key" | "credit" | "busy" | "unreadable" {
  if (e instanceof PhotoSuggestError) return "unreadable"
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return "key"
  if (e instanceof Anthropic.BadRequestError && /credit|billing|balance/i.test(e.message)) return "credit"
  if (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError || e instanceof Anthropic.APIConnectionError) return "busy"
  return "unreadable"
}

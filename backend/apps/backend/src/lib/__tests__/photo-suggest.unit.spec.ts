import Anthropic from "@anthropic-ai/sdk"
import { addPhotoUse, failureReason, cleanSuggestion, costUsd, photoAiConfig, photoAllowance, PhotoSuggestError, suggestFromPhoto, SUGGESTION_SCHEMA } from "../photo-suggest"

const now = new Date("2026-12-27T10:00:00Z")
const cfg = photoAiConfig({ ANTHROPIC_API_KEY: "k" } as NodeJS.ProcessEnv)

describe("photo suggestions", () => {
  it("reads settings with defaults", () => {
    expect(cfg).toEqual({ enabled: true, model: "claude-haiku-5-5", free_per_month: 20, pro_per_month: 300, daily_cap: 50, monthly_budget_usd: 50 })
    const c = photoAiConfig({ PHOTO_AI_MODEL: "claude-opus-5-6", PHOTO_AI_FREE_PER_MONTH: "5", PHOTO_AI_MONTHLY_BUDGET_USD: "0", PHOTO_AI_DAILY_CAP: "bad" } as NodeJS.ProcessEnv)
    expect(c).toMatchObject({ enabled: false, model: "claude-opus-5-6", free_per_month: 5, monthly_budget_usd: 0, daily_cap: 50 })
  })

  it("counts the month and the day, and resets them", () => {
    expect(photoAllowance(null, "free", cfg, now)).toMatchObject({ per_month: 20, used_this_month: 0, left: 20, resets_at: "2027-01-01T00:00:00.000Z" })
    expect(photoAllowance({ month: "2026-12", used: 18, day: "2026-12-27", day_used: 3 }, "free", cfg, now).left).toBe(2)
    expect(photoAllowance({ month: "2026-11", used: 20, day: "2026-11-30", day_used: 50 }, "free", cfg, now).left).toBe(20)
    // Pro: the daily cap is what stops them.
    expect(photoAllowance({ month: "2026-12", used: 100, day: "2026-12-27", day_used: 50 }, "pro", cfg, now)).toMatchObject({ left: 0, month_left: 200 })
    expect(addPhotoUse({ month: "2026-12", used: 4, day: "2026-12-26", day_used: 9 }, now)).toEqual({ month: "2026-12", used: 5, day: "2026-12-27", day_used: 1 })
    expect(addPhotoUse(null, now)).toEqual({ month: "2026-12", used: 1, day: "2026-12-27", day_used: 1 })
  })

  it("prices tokens per model", () => {
    expect(costUsd("claude-opus-5-6", 2000, 500)).toBeCloseTo(0.018)
    expect(costUsd("claude-haiku-5-5", 2000, 500)).toBeCloseTo(0.00045)
    expect(costUsd("some-new-model", 1_000_000, 0)).toBe(5)
  })

  it("tidies the answer and only keeps AQUENORA's categories", () => {
    expect(cleanSuggestion({ is_product: true, name: "  Red Ankara  dress ", description: "Bright wrap dress.", category: "Fashion & clothing", subcategory: "Ankara & African prints" }))
      .toEqual({ name: "Red Ankara dress", description: "Bright wrap dress.", category: "Fashion & clothing", subcategory: "Ankara & African prints" })
    // A type from another category is dropped.
    expect(cleanSuggestion({ is_product: true, name: "Shea butter", description: "", category: "Beauty & hair", subcategory: "Snacks" })?.subcategory).toBeNull()
    expect(cleanSuggestion({ is_product: true, name: "x".repeat(120), description: "", category: "Beauty & hair", subcategory: "" })?.name).toHaveLength(80)
    expect(cleanSuggestion({ is_product: false, name: "", description: "", category: "Beauty & hair", subcategory: "" })).toBeNull()
    expect(cleanSuggestion({ is_product: true, name: "Thing", description: "", category: "Cars", subcategory: "" })).toBeNull()
  })

  it("keeps every type in the schema", () => {
    expect(SUGGESTION_SCHEMA.properties.subcategory.enum).toContain("Wigs & hair")
    expect(SUGGESTION_SCHEMA.properties.category.enum).toHaveLength(6)
  })

  const fake = (response: object) => {
    const create = jest.fn().mockResolvedValue(response)
    return { create, api: { beta: { messages: { create } } } as never }
  }
  const input = { model: "claude-opus-5-6", mime_type: "image/jpeg" as const, data: "abcd", store_category: "Beauty & hair" }

  it("asks Claude with the photo and returns the cleaned suggestion and its cost", async () => {
    const { create, api } = fake({
      model: "claude-opus-5-6",
      stop_reason: "end_turn",
      usage: { input_tokens: 2000, output_tokens: 500 },
      content: [{ type: "thinking", thinking: "" }, { type: "text", text: JSON.stringify({ is_product: true, name: "Body butter", description: "Whipped shea body butter in a jar.", category: "Beauty & hair", subcategory: "Skincare" }) }],
    })
    const r = await suggestFromPhoto({ ...input, api })
    expect(r.suggestion).toEqual({ name: "Body butter", description: "Whipped shea body butter in a jar.", category: "Beauty & hair", subcategory: "Skincare" })
    expect(r.cost_usd).toBeCloseTo(0.018)
    const req = create.mock.calls[0][0]
    expect(req.messages[0].content[0]).toEqual({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "abcd" } })
    expect(req.output_config.format.type).toBe("json_schema")
    expect(req.fallbacks).toBe("default")
  })

  it("leaves out fallbacks on Haiku", async () => {
    const { create, api } = fake({ model: "claude-haiku-5-5", stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: '{"is_product":false,"name":"","description":"","category":"Beauty & hair","subcategory":""}' }] })
    const r = await suggestFromPhoto({ ...input, model: "claude-haiku-5-5", api })
    expect(r.suggestion).toBeNull()
    expect(create.mock.calls[0][0].fallbacks).toBeUndefined()
  })

  it("throws with the billed cost when no usable answer came back", async () => {
    const { api } = fake({ model: "claude-opus-5-6", stop_reason: "refusal", usage: { input_tokens: 1000, output_tokens: 0 }, content: [] })
    await expect(suggestFromPhoto({ ...input, api })).rejects.toBeInstanceOf(PhotoSuggestError)
    await suggestFromPhoto({ ...input, api }).catch((e) => expect(e.billed.cost_usd).toBeCloseTo(0.004))
  })

  it("names why a suggestion failed", () => {
    const h = new Headers()
    expect(failureReason(new Anthropic.AuthenticationError(401, { message: "invalid x-api-key" }, "invalid x-api-key", h))).toBe("key")
    expect(failureReason(new Anthropic.BadRequestError(400, { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } }, undefined, h))).toBe("credit")
    expect(failureReason(new Anthropic.RateLimitError(429, {}, "rate limited", h))).toBe("busy")
    expect(failureReason(new Anthropic.APIConnectionError({ message: "down" }))).toBe("busy")
    expect(failureReason(new PhotoSuggestError("refusal"))).toBe("unreadable")
    expect(failureReason(new Error("other"))).toBe("unreadable")
  })
})

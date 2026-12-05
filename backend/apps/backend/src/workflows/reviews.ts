import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { ASK_AFTER_ORDER_MS, orderItemTitle, shortName, type ReviewRow } from "../lib/reviews"
import { SELLER_MODULE } from "../modules/seller"
import type SellerModuleService from "../modules/seller/service"

const service = (container: { resolve: <T>(k: string) => T }) => container.resolve<SellerModuleService>(SELLER_MODULE)

// ---------------- an order is delivered or picked up: ask for a review tomorrow ----------------

/** Queues one review request per order (only when it reaches delivered / picked up). */
export const requestOrderReviewStep = createStep(
  "request-order-review",
  async (input: { seller_id: string; order_id: string; status: string }, { container }) => {
    if (input.status !== "delivered" && input.status !== "collected") return new StepResponse(null, null as string | null)
    const sellers = service(container)
    const [existing] = await sellers.listReviews({ source: "order", source_id: input.order_id }, { select: ["id"] })
    if (existing) return new StepResponse(existing.id, null as string | null)
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "order",
      fields: ["id", "email", "items.title", "items.product_id", "shipping_address.first_name", "shipping_address.last_name"],
      filters: { id: input.order_id },
    })
    const o = data[0] as unknown as
      | { id: string; email: string | null; items: { title: string; product_id: string | null }[] | null; shipping_address: { first_name: string | null; last_name: string | null } | null }
      | undefined
    if (!o?.email) return new StepResponse(null, null as string | null)
    const items = o.items ?? []
    const made = await sellers.createReviews({
      seller_id: input.seller_id,
      source: "order",
      source_id: o.id,
      item_title: orderItemTitle(items.map((i) => i.title)),
      product_ids: [...new Set(items.map((i) => i.product_id).filter((x): x is string => !!x))] as never,
      email: o.email,
      customer_name: shortName([o.shipping_address?.first_name, o.shipping_address?.last_name].filter(Boolean).join(" ")) || null,
      ask_at: new Date(Date.now() + ASK_AFTER_ORDER_MS),
    })
    return new StepResponse(made.id, made.id as string | null)
  },
  async (id, { container }) => {
    if (id) await service(container).deleteReviews(id)
  }
)

export const requestOrderReviewWorkflow = createWorkflow("request-order-review", function (input: { seller_id: string; order_id: string; status: string }) {
  return new WorkflowResponse(requestOrderReviewStep(input))
})

// ---------------- appointments that have ended: ask a few hours later ----------------

type NewBookingReview = { seller_id: string; booking_id: string; item_title: string; service_id: string; staff_name: string | null; email: string; customer_name: string; ask_at: Date }

const queueBookingReviewsStep = createStep(
  "queue-booking-reviews",
  async (input: { rows: NewBookingReview[] }, { container }) => {
    if (!input.rows.length) return new StepResponse([] as string[], [] as string[])
    const sellers = service(container)
    const existing = new Set((await sellers.listReviews({ source: "booking", source_id: input.rows.map((r) => r.booking_id) }, { select: ["source_id"] })).map((r) => r.source_id))
    const fresh = input.rows.filter((r) => !existing.has(r.booking_id))
    if (!fresh.length) return new StepResponse([] as string[], [] as string[])
    const made = await sellers.createReviews(
      fresh.map((r) => ({
        seller_id: r.seller_id,
        source: "booking" as const,
        source_id: r.booking_id,
        item_title: r.item_title,
        service_id: r.service_id,
        staff_name: r.staff_name,
        email: r.email,
        customer_name: shortName(r.customer_name) || null,
        ask_at: r.ask_at,
      }))
    )
    const ids = made.map((m) => m.id)
    return new StepResponse(ids, ids)
  },
  async (ids, { container }) => {
    if (ids?.length) await service(container).deleteReviews(ids)
  }
)

export const queueBookingReviewsWorkflow = createWorkflow("queue-booking-reviews", function (input: { rows: NewBookingReview[] }) {
  return new WorkflowResponse(queueBookingReviewsStep(input))
})

const markReviewsAskedStep = createStep("mark-reviews-asked", async (input: { ids: string[] }, { container }) => {
  if (input.ids.length) await service(container).updateReviews(input.ids.map((id) => ({ id, status: "asked" as const, asked_at: new Date() })))
  return new StepResponse(input.ids.length)
})

export const markReviewsAskedWorkflow = createWorkflow("mark-reviews-asked", function (input: { ids: string[] }) {
  return new WorkflowResponse(markReviewsAskedStep(input))
})

// ---------------- the customer posts their review ----------------

type PostInput = { review_id: string; rating: number; body?: string | null; name: string; photo?: string | null }

const postReviewStep = createStep(
  "post-review",
  async (input: PostInput, { container }) => {
    const sellers = service(container)
    const r = (await sellers.retrieveReview(input.review_id)) as unknown as ReviewRow
    if (r.status === "posted" || r.status === "hidden") throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "You've already left a review for this. Thank you!")
    const before = { id: r.id, status: r.status, rating: r.rating, body: r.body, name: r.name, photo: r.photo, posted_at: r.posted_at }
    const updated = await sellers.updateReviews({
      id: r.id,
      status: "posted",
      rating: Math.max(1, Math.min(5, Math.round(input.rating))),
      body: input.body?.trim() || null,
      name: input.name.trim(),
      photo: input.photo ?? null,
      posted_at: new Date(),
    })
    return new StepResponse(updated as unknown as ReviewRow, before)
  },
  async (before, { container }) => {
    if (before) await service(container).updateReviews(before as never)
  }
)

export const postReviewWorkflow = createWorkflow("post-review", function (input: PostInput) {
  return new WorkflowResponse(postReviewStep(input))
})

// ---------------- the seller replies or reports ----------------

const ownReview = async (container: { resolve: <T>(k: string) => T }, seller_id: string, id: string) => {
  const [r] = await service(container).listReviews({ id, seller_id })
  if (!r || (r.status !== "posted" && r.status !== "hidden")) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Review not found.")
  return r as unknown as ReviewRow
}

const replyToReviewStep = createStep(
  "reply-to-review",
  async (input: { seller_id: string; id: string; reply: string }, { container }) => {
    const r = await ownReview(container, input.seller_id, input.id)
    const reply = input.reply.trim()
    const updated = await service(container).updateReviews({ id: r.id, reply: reply || null, replied_at: reply ? new Date() : null })
    return new StepResponse(updated as unknown as ReviewRow, { id: r.id, reply: r.reply, replied_at: r.replied_at })
  },
  async (before, { container }) => {
    if (before) await service(container).updateReviews(before as never)
  }
)

export const replyToReviewWorkflow = createWorkflow("reply-to-review", function (input: { seller_id: string; id: string; reply: string }) {
  return new WorkflowResponse(replyToReviewStep(input))
})

const reportReviewStep = createStep(
  "report-review",
  async (input: { seller_id: string; id: string; reason: string }, { container }) => {
    const r = await ownReview(container, input.seller_id, input.id)
    if (r.report_status === "kept") throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "AQUENORA has already looked at this review and kept it.")
    const updated = await service(container).updateReviews({ id: r.id, report_status: "open", report_reason: input.reason.trim(), reported_at: new Date() })
    return new StepResponse(updated as unknown as ReviewRow, { id: r.id, report_status: r.report_status, report_reason: r.report_reason, reported_at: r.reported_at })
  },
  async (before, { container }) => {
    if (before) await service(container).updateReviews(before as never)
  }
)

export const reportReviewWorkflow = createWorkflow("report-review", function (input: { seller_id: string; id: string; reason: string }) {
  return new WorkflowResponse(reportReviewStep(input))
})

// ---------------- AQUENORA hides a reported review, or keeps it ----------------

const moderateReviewStep = createStep(
  "moderate-review",
  async (input: { id: string; action: "hide" | "keep" }, { container }) => {
    const sellers = service(container)
    const r = (await sellers.retrieveReview(input.id)) as unknown as ReviewRow
    if (r.status !== "posted" && r.status !== "hidden") throw new MedusaError(MedusaError.Types.NOT_FOUND, "Review not found.")
    const updated = await sellers.updateReviews({
      id: r.id,
      status: input.action === "hide" ? "hidden" : "posted",
      report_status: input.action === "hide" ? r.report_status : "kept",
    })
    return new StepResponse(updated as unknown as ReviewRow, { id: r.id, status: r.status, report_status: r.report_status })
  },
  async (before, { container }) => {
    if (before) await service(container).updateReviews(before as never)
  }
)

export const moderateReviewWorkflow = createWorkflow("moderate-review", function (input: { id: string; action: "hide" | "keep" }) {
  return new WorkflowResponse(moderateReviewStep(input))
})

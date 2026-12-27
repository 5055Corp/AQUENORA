// The "How was it?" emails: queues appointments that have ended, then emails every review request
// that is due (orders: a day after delivery; appointments: a few hours after they end). Run by a job.
import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { supportEmail } from "./account-email"
import { ASK_AFTER_BOOKING_MS, reviewRequestEmail, reviewUrl, type ReviewRow } from "./reviews"
import { SELLER_MODULE } from "../modules/seller"
import type SellerModuleService from "../modules/seller/service"
import { markReviewsAskedWorkflow, queueBookingReviewsWorkflow } from "../workflows/reviews"
import { sellFor } from "./sell-line"

const DAY = 24 * 3600000

export async function sendReviewRequests(container: MedusaContainer, now = Date.now()) {
  const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)

  // Appointments that ended 3 hours to 7 days ago and weren't cancelled or missed. Only real customer
  // bookings count (never walk-ins the seller added), and only once they're verified: paid online, or
  // marked done by the seller. That stops fake bookings being used to collect reviews.
  const candidates = (await sellers.listBookings(
    { status: ["confirmed", "completed"], manual: false, ends_at: { $gte: new Date(now - 7 * DAY), $lte: new Date(now - ASK_AFTER_BOOKING_MS) } } as never,
    { take: 500, select: ["id", "seller_id", "service_id", "service_name", "staff_name", "email", "customer_name", "status"] }
  )) as unknown as { id: string; seller_id: string; service_id: string; service_name: string; staff_name: string | null; email: string; customer_name: string; status: string }[]
  const paidOnline = candidates.length
    ? new Set((await sellers.listBookingPayments({ booking_id: candidates.map((b) => b.id), status: "paid", kind: "booking" } as never, { select: ["booking_id"], take: 2000 })).map((p) => p.booking_id))
    : new Set<string>()
  const ended = candidates.filter((b) => b.status === "completed" || paidOnline.has(b.id))
  if (ended.length) {
    await queueBookingReviewsWorkflow(container).run({
      input: {
        rows: ended
          .filter((b) => b.email)
          .map((b) => ({ seller_id: b.seller_id, booking_id: b.id, item_title: b.service_name, service_id: b.service_id, staff_name: b.staff_name, email: b.email, customer_name: b.customer_name, ask_at: new Date(now) })),
      },
    })
  }

  const due = (await sellers.listReviews({ status: "waiting", ask_at: { $lte: new Date(now) } } as never, { take: 300 })) as unknown as ReviewRow[]
  if (!due.length) return 0
  const shops = new Map((await sellers.listSellers({ id: [...new Set(due.map((r) => r.seller_id))] }, { select: ["id", "name", "handle", "suspended_at", "pro_paid_until"] })).map((s) => [s.id, s]))
  const mails = due.flatMap((r) => {
    const s = shops.get(r.seller_id) as { name: string; handle: string; suspended_at?: Date | null; pro_paid_until?: Date | null } | undefined
    const link = s && !s.suspended_at ? reviewUrl(s.handle, r.id) : null
    return link ? [reviewRequestEmail({ to: r.email, name: r.customer_name, shopName: s!.name, item: r.item_title, source: r.source, link, sell: sellFor(s!, r.source === "booking") })] : []
  })
  if (mails.length) {
    await container.resolve(Modules.NOTIFICATION).createNotifications(
      mails.map((m) => ({ to: m.to, channel: "email", template: "aquenora-review-request", data: { subject: m.subject, text: m.text, html: m.html, reply_to: supportEmail() } }))
    )
  }
  // Marked as asked either way, so a shop without a link isn't retried every time.
  await markReviewsAskedWorkflow(container).run({ input: { ids: due.map((r) => r.id) } })
  return mails.length
}

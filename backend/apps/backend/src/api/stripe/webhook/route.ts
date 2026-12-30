import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { confirmPayment } from "../../../lib/checkout"
import { validWebhookSignature } from "../../../lib/stripe"
import { confirmBookingPaymentWorkflow } from "../../../workflows/bookings"

/**
 * POST /stripe/webhook
 * Stripe calls this after each payment on a seller's account (Stripe → Developers → Webhooks: a
 * "Connected accounts" endpoint for checkout.session.completed, with its signing secret saved as
 * STRIPE_WEBHOOK_SECRET). It records the order or booking payment even if the buyer closed the page before coming back.
 * The payment is always looked up with Stripe again before the order is made.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const raw = (req as MedusaRequest & { rawBody?: Buffer }).rawBody
  if (!raw || !validWebhookSignature(raw, req.headers["stripe-signature"] as string | undefined)) {
    res.status(401).json({ message: "Invalid signature" })
    return
  }
  const event = req.body as { type?: string; data?: { object?: { client_reference_id?: string | null; payment_status?: string } } }
  const ref = event.data?.object?.client_reference_id ?? ""
  if ((event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") && /^aqb?_/.test(ref)) {
    try {
      // aq_ = a shop order; aqb_ = a booking payment (deposit, full, the rest, tip).
      if (ref.startsWith("aqb_")) await confirmBookingPaymentWorkflow(req.scope).run({ input: { reference: ref } })
      else await confirmPayment(req.scope, ref)
    } catch (e) {
      // A 500 makes Stripe retry later.
      req.scope.resolve(ContainerRegistrationKeys.LOGGER).error(`Stripe webhook ${ref}: ${(e as Error).message}`)
      res.status(500).json({ message: "Couldn't record it yet" })
      return
    }
  }
  res.status(200).json({ received: true })
}

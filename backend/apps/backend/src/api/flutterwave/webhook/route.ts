import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { confirmPayment } from "../../../lib/checkout"
import { validWebhookHash } from "../../../lib/flutterwave"
import { confirmBookingPaymentWorkflow } from "../../../workflows/bookings"

/**
 * POST /flutterwave/webhook
 * Flutterwave calls this after each payment (Flutterwave → Settings → Webhooks: this URL, plus the
 * secret hash saved as FLUTTERWAVE_WEBHOOK_HASH). It records the order or booking payment even if
 * the buyer closed the page before coming back. The payment is always checked with Flutterwave first.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!validWebhookHash(req.headers["verif-hash"] as string | undefined)) {
    res.status(401).json({ message: "Invalid signature" })
    return
  }
  const body = req.body as { event?: string; data?: { tx_ref?: string; status?: string } }
  const ref = body.data?.tx_ref ?? ""
  if (body.event === "charge.completed" && body.data?.status === "successful" && /^aqb?_/.test(ref)) {
    try {
      if (ref.startsWith("aqb_")) await confirmBookingPaymentWorkflow(req.scope).run({ input: { reference: ref } })
      else await confirmPayment(req.scope, ref)
    } catch (e) {
      // A 500 makes Flutterwave retry later.
      req.scope.resolve(ContainerRegistrationKeys.LOGGER).error(`Flutterwave webhook ${ref}: ${(e as Error).message}`)
      res.status(500).json({ message: "Couldn't record it yet" })
      return
    }
  }
  res.status(200).json({ received: true })
}

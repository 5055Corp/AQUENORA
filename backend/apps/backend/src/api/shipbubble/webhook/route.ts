import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { orderStepFor, verifyWebhook } from "../../../lib/shipbubble"
import { updateSellerOrderStatusWorkflow, type SellerOrderStatus } from "../../../workflows/update-seller-order-status"

type Event = { event?: string; order_id?: string; status?: string; tracking_url?: string; courier?: { tracking_code?: string } }

/**
 * POST /shipbubble/webhook
 * Shipbubble calls this when a booked parcel moves (set it as the Webhook URL in Shipbubble:
 * Account settings → API keys & webhooks). Picked up or in transit: the order shows "On the way";
 * delivered: "Delivered" (and the buyer is asked for a review).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const raw = (req as MedusaRequest & { rawBody?: Buffer }).rawBody
  if (!raw || !verifyWebhook(raw, req.headers["x-ship-signature"] as string | undefined)) {
    res.status(401).json({ message: "Invalid signature" })
    return
  }
  const e = req.body as Event
  const shipmentId = typeof e.order_id === "string" ? e.order_id : ""
  if (!shipmentId || typeof e.status !== "string") {
    res.status(200).json({ received: true })
    return
  }
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  try {
    await applyShipmentStatus(req, shipmentId, e)
  } catch (err) {
    // A 500 makes Shipbubble try again in 5 minutes.
    logger.error(`Shipbubble webhook ${shipmentId}: ${(err as Error).message}`)
    res.status(500).json({ message: "Couldn't update the order yet" })
    return
  }
  res.status(200).json({ received: true })
}

async function applyShipmentStatus(req: MedusaRequest, shipmentId: string, e: Event) {
  const pg = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const row = await pg("order")
    .select("id", "metadata")
    .whereRaw(`metadata->'live_shipment'->>'order_id' = ?`, [shipmentId])
    .whereNull("deleted_at")
    .first()
  if (!row) return
  const metadata = (row.metadata ?? {}) as Record<string, unknown>
  const shipment = (metadata.live_shipment ?? {}) as Record<string, unknown>
  const code = typeof e.courier?.tracking_code === "string" ? e.courier.tracking_code.slice(0, 60) : null
  const url = typeof e.tracking_url === "string" && /^https:\/\//.test(e.tracking_url) ? e.tracking_url : null
  await req.scope.resolve(Modules.ORDER).updateOrders(row.id, {
    metadata: {
      ...metadata,
      live_shipment: { ...shipment, status: e.status!.slice(0, 40), ...(code ? { courier_tracking: code } : {}), ...(url ? { tracking_url: url } : {}) },
      ...(url && metadata.tracking && typeof metadata.tracking === "object" ? { tracking: { ...(metadata.tracking as object), url } } : {}),
    },
  })

  const target = orderStepFor(e.status!)
  const sellerId = typeof shipment.seller_id === "string" ? shipment.seller_id : null
  if (!target || !sellerId) return
  const current = (metadata.seller_status as SellerOrderStatus | undefined) ?? "new"
  const steps: SellerOrderStatus[] =
    target === "shipped" ? (current === "new" ? ["shipped"] : []) : current === "new" ? ["shipped", "delivered"] : current === "shipped" ? ["delivered"] : []
  for (const status of steps) {
    await updateSellerOrderStatusWorkflow(req.scope).run({ input: { seller_id: sellerId, order_id: row.id, status } })
  }
}

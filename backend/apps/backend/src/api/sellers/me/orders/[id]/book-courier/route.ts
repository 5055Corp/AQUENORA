import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { ORDER_FIELDS } from "../../../../../../lib/finance"
import { createShipment } from "../../../../../../lib/shipbubble"
import { SELLER_ORDER_ADDRESS_FIELDS, toSellerOrder } from "../../../../fields"

type Row = { id: string; status: string; metadata: Record<string, unknown> | null }
type Live = { request_token?: string; courier_id?: string; service_code?: string }

// One booking at a time per order (a double tap mustn't book two couriers).
const booking = new Set<string>()

/**
 * POST /sellers/me/orders/:id/book-courier: books the courier the buyer chose and paid for at checkout
 * (live courier prices). AQUENORA's Shipbubble wallet pays; the courier comes to the shop's ship-from
 * address. The Shipbubble order number and tracking link are saved on the order for the buyer.
 */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: sellers } = await query.graph({
    entity: "seller",
    fields: ["id", "orders.id", "orders.status", "orders.metadata"],
    filters: { id: req.auth_context.actor_id },
  })
  const seller = sellers[0] as unknown as { orders?: (Row | null)[] } | undefined
  const order = (seller?.orders ?? []).find((o) => o?.id === req.params.id)
  if (!order) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Order not found")
  if (order.status === "canceled") throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This order is cancelled.")
  const shipping = order.metadata?.shipping as { name?: string; live?: Live } | undefined
  const live = shipping?.live
  if (!live?.request_token || !live.courier_id || !live.service_code) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This order's delivery wasn't booked through AQUENORA. Add the tracking number yourself.")
  }
  if (order.metadata?.live_shipment) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "The courier is already booked for this order.")
  }

  if (booking.has(order.id)) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "The courier is being booked. Please wait a moment.")
  booking.add(order.id)
  try {
    await book(req, order, shipping?.name ?? "Courier", live as Required<Live>)
  } finally {
    booking.delete(order.id)
  }

  const { data } = await query.graph({
    entity: "order",
    fields: [...ORDER_FIELDS, ...SELLER_ORDER_ADDRESS_FIELDS].map((f) => f.replace(/^orders\./, "")),
    filters: { id: order.id },
  })
  res.json({ order: toSellerOrder(data[0]) })
}

async function book(req: AuthenticatedMedusaRequest, order: Row, courier: string, live: Required<Live>) {
  const booked = await createShipment({ request_token: live.request_token, courier_id: live.courier_id, service_code: live.service_code })
  const now = new Date().toISOString()
  await req.scope.resolve(Modules.ORDER).updateOrders(order.id, {
    metadata: {
      ...(order.metadata ?? {}),
      // seller_id: Shipbubble's status updates (webhook) move the order along for this shop.
      live_shipment: { order_id: booked.order_id, status: booked.status, tracking_url: booked.tracking_url, booked_at: now, seller_id: req.auth_context.actor_id },
      tracking: {
        carrier: "other",
        name: courier,
        number: booked.order_id,
        ...(booked.tracking_url ? { url: booked.tracking_url } : {}),
        added_at: now,
      },
    },
  })
}

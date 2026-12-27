import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { ORDER_FIELDS } from "../../../../../../lib/finance"
import { SELLER_ORDER_ADDRESS_FIELDS, toSellerOrder } from "../../../../fields"

/**
 * POST /sellers/me/orders/:id/paid: the buyer paid the seller directly (bank or mobile money)
 * and the money has arrived. Only for the seller's own "waiting for payment" orders.
 */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: sellers } = await query.graph({
    entity: "seller",
    fields: ["id", "orders.id", "orders.status", "orders.metadata"],
    filters: { id: req.auth_context.actor_id },
  })
  const orders = ((sellers[0] as unknown as { orders?: ({ id: string; status: string; metadata: Record<string, unknown> | null } | null)[] } | undefined)?.orders ?? [])
  const order = orders.find((o) => o?.id === req.params.id)
  if (!order) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Order not found")
  if (order.metadata?.payment_method !== "direct") {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This order was paid online.")
  }
  if (order.status === "canceled") {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This order was cancelled.")
  }
  await req.scope.resolve(Modules.ORDER).updateOrders(order.id, {
    metadata: { ...order.metadata, direct_pay_status: "received", direct_paid_at: new Date().toISOString() },
  })
  const { data } = await query.graph({
    entity: "order",
    fields: [...ORDER_FIELDS, ...SELLER_ORDER_ADDRESS_FIELDS].map((f) => f.replace(/^orders\./, "")),
    filters: { id: order.id },
  })
  res.json({ order: toSellerOrder(data[0]) })
}

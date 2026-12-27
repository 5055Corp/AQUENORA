import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { ORDER_FIELDS } from "../../../../../../lib/finance"
import { SELLER_ORDER_ADDRESS_FIELDS, toSellerOrder } from "../../../../fields"
import type { SetOrderTrackingBody } from "../../../../validators"

type Row = { id: string; status: string; metadata: Record<string, unknown> | null }

/**
 * POST /sellers/me/orders/:id/tracking: the courier and waybill number of a delivery order
 * ({ tracking: null } removes them). The buyer's tracking page then links to the courier's own page.
 */
export async function POST(req: AuthenticatedMedusaRequest<SetOrderTrackingBody>, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: sellers } = await query.graph({
    entity: "seller",
    fields: ["id", "orders.id", "orders.status", "orders.metadata"],
    filters: { id: req.auth_context.actor_id },
  })
  const seller = sellers[0] as unknown as { orders?: (Row | null)[] } | undefined
  const order = (seller?.orders ?? []).find((o) => o?.id === req.params.id)
  // Same answer whether the order doesn't exist or belongs to another shop.
  if (!order) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Order not found")
  const fulfillment = order.metadata?.fulfillment
  if (fulfillment === "pickup" || fulfillment === "digital") {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Only delivery orders have a tracking number.")
  }
  if (order.status === "canceled") throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This order is cancelled.")

  const t = req.validatedBody.tracking
  const metadata = { ...(order.metadata ?? {}) }
  if (t) {
    metadata.tracking = {
      carrier: t.carrier,
      number: t.number.toUpperCase(),
      ...(t.url ? { url: t.url } : {}),
      added_at: new Date().toISOString(),
    }
  } else {
    // Medusa merges metadata on update; an empty string is how a key is removed.
    metadata.tracking = ""
  }
  await req.scope.resolve(Modules.ORDER).updateOrders(order.id, { metadata })

  const { data } = await query.graph({
    entity: "order",
    fields: [...ORDER_FIELDS, ...SELLER_ORDER_ADDRESS_FIELDS].map((f) => f.replace(/^orders\./, "")),
    filters: { id: order.id },
  })
  res.json({ order: toSellerOrder(data[0]) })
}

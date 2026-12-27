import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { ORDER_FIELDS } from "../../../../../../lib/finance"
import { readOptions, totalStock } from "../../../../../../lib/product-options"
import { SELLER_ORDER_ADDRESS_FIELDS, toSellerOrder } from "../../../../fields"

type Row = { id: string; status: string; metadata: Record<string, unknown> | null; items?: ({ product_id?: string | null; quantity: unknown; metadata?: Record<string, unknown> | null } | null)[] | null }

/**
 * POST /sellers/me/orders/:id/not-paid: a "pay the shop directly" order whose money never came.
 * The order is cancelled and its items go back into stock.
 */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: sellers } = await query.graph({
    entity: "seller",
    fields: ["id", "orders.id", "orders.status", "orders.metadata", "orders.items.product_id", "orders.items.quantity", "orders.items.metadata", "products.id", "products.metadata"],
    filters: { id: req.auth_context.actor_id },
  })
  const seller = sellers[0] as unknown as { orders?: (Row | null)[]; products?: ({ id: string; metadata: Record<string, unknown> | null } | null)[] } | undefined
  const order = (seller?.orders ?? []).find((o) => o?.id === req.params.id)
  if (!order) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Order not found")
  if (order.metadata?.payment_method !== "direct" || order.metadata?.direct_pay_status === "received") {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Only unpaid orders can be cancelled here.")
  }
  if (order.status === "canceled") throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This order is already cancelled.")

  const orders = req.scope.resolve(Modules.ORDER)
  await orders.updateOrders(order.id, { metadata: { ...order.metadata, direct_pay_status: "not_paid" } })
  await orders.cancel(order.id)

  // Put the items back into stock (made-to-order products have none).
  const products = req.scope.resolve(Modules.PRODUCT)
  const current = new Map((seller?.products ?? []).filter(Boolean).map((p) => [p!.id, { ...(p!.metadata ?? {}) }]))
  for (const item of order.items ?? []) {
    const meta = item?.product_id ? current.get(item.product_id) : undefined
    if (!item || !meta || meta.made_to_order_days) continue
    const qty = Number(item.quantity) || 0
    const options = readOptions(meta)
    const chosen = (item.metadata?.options as { value: string }[] | undefined)?.[0]?.value
    if (options?.stock_per_choice && chosen) {
      const choices = options.groups[0].choices.map((c) => (c.label === chosen ? { ...c, stock: (c.stock ?? 0) + qty } : c))
      const next = { ...options, groups: [{ ...options.groups[0], choices }, ...options.groups.slice(1)] }
      meta.options = next
      meta.stock = totalStock(next, 0)
    } else {
      meta.stock = (Number(meta.stock) || 0) + qty
    }
    await products.updateProducts(item.product_id!, { metadata: meta })
  }

  const { data } = await query.graph({
    entity: "order",
    fields: [...ORDER_FIELDS, ...SELLER_ORDER_ADDRESS_FIELDS].map((f) => f.replace(/^orders\./, "")),
    filters: { id: order.id },
  })
  res.json({ order: toSellerOrder(data[0]) })
}

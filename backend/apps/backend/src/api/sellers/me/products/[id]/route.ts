import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { deleteSellerProductWorkflow } from "../../../../../workflows/delete-seller-product"
import { updateSellerProductWorkflow } from "../../../../../workflows/update-seller-product"
import { notifyRestockWorkflow } from "../../../../../workflows/stock-alerts"
import { PRODUCT_FIELDS, toSellerProduct } from "../../../fields"
import type { UpdateSellerProductBody } from "../../../validators"

/** POST /sellers/me/products/:id: change a product's name, description, price, cost price, stock or photos. */
export async function POST(req: AuthenticatedMedusaRequest<UpdateSellerProductBody>, res: MedusaResponse) {
  await updateSellerProductWorkflow(req.scope).run({
    input: { seller_id: req.auth_context.actor_id, product_id: req.params.id, ...req.validatedBody },
  })
  // Shoppers waiting for this product (or one of its choices) are emailed if it's back in stock.
  await notifyRestockWorkflow(req.scope).run({ input: { product_id: req.params.id } })
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product",
    fields: PRODUCT_FIELDS.map((f) => f.replace(/^products\./, "")),
    filters: { id: req.params.id },
  })
  res.json({ product: toSellerProduct(data[0], true) })
}

/** DELETE /sellers/me/products/:id: remove a product from the store for good. */
export async function DELETE(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  await deleteSellerProductWorkflow(req.scope).run({
    input: { seller_id: req.auth_context.actor_id, product_id: req.params.id },
  })
  res.json({ id: req.params.id, deleted: true })
}

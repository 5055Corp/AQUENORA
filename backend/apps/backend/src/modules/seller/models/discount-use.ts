import { model } from "@medusajs/framework/utils"

/** One paid order or confirmed booking that used a discount code (for limits and the seller's stats). */
const DiscountUse = model.define("discount_use", {
  id: model.id({ prefix: "duse" }).primaryKey(),
  discount_id: model.text().index(),
  seller_id: model.text().index(),
  code: model.text(),
  email: model.text(),
  source: model.enum(["order", "booking"]),
  source_id: model.text().unique(),
  /** Money off, and what the customer paid for the items or service after it. */
  amount: model.float(),
  sales: model.float(),
})

export default DiscountUse

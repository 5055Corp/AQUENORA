import { model } from "@medusajs/framework/utils"

/**
 * A shop's discount code (e.g. DETTY10): % or amount off, on everything or chosen products/services.
 * Optional end date, minimum order, once per customer and a total-use limit. Codes are upper case.
 */
const DiscountCode = model.define("discount_code", {
  id: model.id({ prefix: "disc" }).primaryKey(),
  seller_id: model.text().index(),
  code: model.text(),
  kind: model.enum(["percent", "amount"]),
  /** Percent (1-100) or an amount in the shop's currency. */
  value: model.float(),
  applies_to: model.enum(["all", "chosen"]).default("all"),
  /** Product and service ids, when applies_to is "chosen". */
  item_ids: model.json().nullable(),
  ends_at: model.dateTime().nullable(),
  min_order: model.float().nullable(),
  once_per_customer: model.boolean().default(false),
  max_uses: model.number().nullable(),
  /** The seller can pause a code without deleting it. */
  active: model.boolean().default(true),
})

export default DiscountCode

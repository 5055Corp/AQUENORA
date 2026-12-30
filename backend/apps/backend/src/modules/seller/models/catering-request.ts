import { model } from "@medusajs/framework/utils"

/** A customer's request for a catering quote (food shops): the seller replies with a price. */
const CateringRequest = model.define("catering_request", {
  id: model.id({ prefix: "cat" }).primaryKey(),
  seller_id: model.text().index(),
  name: model.text(),
  email: model.text(),
  phone: model.text(),
  occasion: model.text(),
  /** "2026-01-17 14:00" (as the customer chose it, shop time). */
  event_date: model.text(),
  guests: model.number(),
  menu: model.text(),
  budget: model.text().nullable(),
  /** "delivery" (deliver and set up) or "pickup" (the customer collects). */
  service: model.text().default("delivery"),
  address: model.text().nullable(),
  /** "new" | "replied" | "done" */
  status: model.text().default("new"),
})

export default CateringRequest

import { model } from "@medusajs/framework/utils"

/**
 * A customer's review of a shop, for one delivered order or one appointment.
 * Made as "waiting" when the order is delivered (or the appointment has ended); the customer is
 * emailed a private link at ask_at ("asked"), and posting it makes it public ("posted").
 * AQUENORA can hide a reported review ("hidden"). Sellers can reply and report, never edit or delete.
 */
const Review = model.define("review", {
  id: model.id({ prefix: "rev" }).primaryKey(),
  seller_id: model.text().index(),
  source: model.enum(["order", "booking"]),
  source_id: model.text().index(),
  /** What was bought or booked, e.g. "Owambe soft glam" or "Kente wrap dress + 1 more". */
  item_title: model.text(),
  /** Products in the order (for product ratings), or null for a booking. */
  product_ids: model.json().nullable(),
  service_id: model.text().nullable(),
  staff_name: model.text().nullable(),
  email: model.text(),
  /** Suggested name to show ("Chioma O."); the customer can change it. */
  customer_name: model.text().nullable(),
  status: model.enum(["waiting", "asked", "posted", "hidden"]).default("waiting"),
  ask_at: model.dateTime().index(),
  asked_at: model.dateTime().nullable(),
  rating: model.number().nullable(),
  body: model.text().nullable(),
  name: model.text().nullable(),
  photo: model.text().nullable(),
  posted_at: model.dateTime().nullable(),
  reply: model.text().nullable(),
  replied_at: model.dateTime().nullable(),
  report_status: model.enum(["none", "open", "kept"]).default("none"),
  report_reason: model.text().nullable(),
  reported_at: model.dateTime().nullable(),
})

export default Review

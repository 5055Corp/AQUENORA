import { model } from "@medusajs/framework/utils"

/**
 * One appointment. Times are UTC; the seller's time zone is in booking_settings.
 * "pending" holds the slot while the customer pays (it expires after 30 minutes).
 * Money is in the seller's currency: price = the service price, paid = what the provider has
 * received online (not counting AQUENORA's fee or tips), refund_due = what the provider owes back.
 */
const Booking = model.define("booking", {
  id: model.id({ prefix: "bkg" }).primaryKey(),
  seller_id: model.text().index(),
  service_id: model.text().index(),
  service_name: model.text(),
  // The team member it's with (null: a one-person business).
  staff_id: model.text().nullable(),
  staff_name: model.text().nullable(),
  // Add-ons chosen: [{ name, price, duration_min }] (already in service_name, price and duration).
  addons: model.json().nullable(),
  duration_min: model.number(),
  starts_at: model.dateTime().index(),
  ends_at: model.dateTime(),
  status: model.enum(["pending", "confirmed", "cancelled", "completed", "no_show"]).default("pending"),
  customer_name: model.text(),
  email: model.text(),
  phone: model.text(),
  note: model.text().nullable(),
  // The customer's address, when the provider comes to them (null: at the provider's place).
  address: model.text().nullable(),
  currency_code: model.text(),
  price: model.bigNumber(),
  deposit: model.bigNumber(),
  paid: model.bigNumber(),
  tips: model.bigNumber(),
  refund_due: model.bigNumber(),
  refunded_at: model.dateTime().nullable(),
  cancelled_by: model.enum(["customer", "seller"]).nullable(),
  reminded_day_at: model.dateTime().nullable(),
  reminded_hour_at: model.dateTime().nullable(),
  rescheduled: model.number().default(0),
  /** Added by the seller (walk-in or phone), not booked by the customer online: never asked for a review. */
  manual: model.boolean().default(false),
  /** A discount code used when booking: { code, amount } (price is already after it). */
  discount: model.json().nullable(),
  /**
   * Paid to the provider directly (providers outside the payout countries):
   * { status: "awaiting" | "received" | "not_paid" | "expired", amount, pay_by, details }.
   * The time is held until pay_by; the provider marks it paid or not paid.
   */
  direct_pay: model.json().nullable(),
})

export default Booking

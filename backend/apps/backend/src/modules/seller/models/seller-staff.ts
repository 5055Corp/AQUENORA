import { model } from "@medusajs/framework/utils"

/**
 * A team member with their own login to a shop (Team logins). They see orders, products and bookings,
 * never money, payouts, the plan or the team. "removed" stops their access at once.
 */
const SellerStaff = model.define("seller_staff", {
  id: model.id({ prefix: "sstf" }).primaryKey(),
  seller_id: model.text().index(),
  email: model.text(),
  name: model.text(),
  status: model.enum(["invited", "active", "removed"]).default("invited"),
  /** Their login (set when they accept the invite). */
  auth_identity_id: model.text().nullable(),
  joined_at: model.dateTime().nullable(),
})

export default SellerStaff

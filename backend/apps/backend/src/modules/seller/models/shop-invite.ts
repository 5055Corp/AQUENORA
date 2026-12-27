import { model } from "@medusajs/framework/utils"

/**
 * "Claim your shop": a shop AQUENORA starts for a business from its public name, city and category,
 * which the business finishes after signing up. Until it's claimed it's only this private draft:
 * not a seller, so it's never in AQUENORA search, the sitemap, the Google Shopping feed or at a web address.
 * The link carries a secret; only its SHA-256 hash is kept. Nothing about how to reach the business is kept.
 * Declining wipes name, handle, category and city at once (only a fingerprint of name + city stays, so the
 * owner is warned before inviting them again). Open invites end after 30 days and are deleted 14 days later.
 */
const ShopInvite = model.define("shop_invite", {
  id: model.id({ prefix: "sinv" }).primaryKey(),
  token_hash: model.text().unique(),
  status: model.enum(["open", "claimed", "declined", "cancelled", "expired"]).default("open"),
  name: model.text().nullable(),
  // The web address held for this invite while it's open (null once it ends).
  handle: model.text().index().nullable(),
  category: model.text().nullable(),
  country_code: model.text().nullable(),
  city: model.text().nullable(),
  // A one-way hash of name + city, kept after a decline.
  fingerprint: model.text().index(),
  expires_at: model.dateTime(),
  opened_at: model.dateTime().nullable(),
  ended_at: model.dateTime().nullable(),
  seller_id: model.text().nullable(),
})

export default ShopInvite

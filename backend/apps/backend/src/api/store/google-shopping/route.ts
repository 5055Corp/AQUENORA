import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { FEED_SELLER_FIELDS, feedCountries, googleFeed, type FeedSeller } from "../../../lib/google-shopping"

/**
 * GET /store/google-shopping?country=NG
 * The Google Shopping items for shops that ship from that country (app.aquenora.com/google-shopping/ng.xml
 * turns them into the feed Google Merchant Center fetches). Without a country: which countries have products.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "seller", fields: FEED_SELLER_FIELDS })
  const sellers = data as unknown as FeedSeller[]
  const country = typeof req.query.country === "string" ? req.query.country.trim().toUpperCase() : ""
  if (!country) {
    res.json({ countries: feedCountries(sellers) })
    return
  }
  res.json({ country, items: /^[A-Z]{2}$/.test(country) ? googleFeed(sellers, country) : [] })
}

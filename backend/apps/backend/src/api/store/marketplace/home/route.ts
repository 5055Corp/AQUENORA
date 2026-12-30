import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { countryParam, home, inCountry, listedStores, storeCountries } from "../../../../lib/marketplace"

/**
 * GET /store/marketplace/home?country=GH: categories, featured stores and new products for the shop
 * home page, from stores in that country (no country: everywhere), plus the countries that have stores.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const listed = await listedStores(req.scope)
  const country = countryParam(req.query.country)
  res.json({ ...home(inCountry(listed, country)), country, countries: storeCountries(listed) })
}

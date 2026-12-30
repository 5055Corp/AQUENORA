import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { countryParam, inCountry, listedStores, search } from "../../../lib/marketplace"

/**
 * GET /store/marketplace?q=adire&category=Fashion%20%26%20clothing&country=NG
 * AQUENORA shopping search: matching products grouped by store (see lib/marketplace.ts).
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : ""
  const category = typeof req.query.category === "string" ? req.query.category.trim() : ""
  if (q.length > 80 || category.length > 60) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "That search is too long.")
  }
  if (!q && !category) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Type something to search for.")
  }
  const sub = typeof req.query.sub === "string" ? req.query.sub.trim().slice(0, 60) : ""
  // ?country=GH: only stores in that country (the buyer's switcher); none = everywhere.
  res.json(search(inCountry(await listedStores(req.scope), countryParam(req.query.country)), q, category || undefined, sub || undefined))
}

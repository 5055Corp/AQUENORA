import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ownerSellers, SELLER_FILTERS, type SellerFilter } from "../../../lib/owner-sellers"

/**
 * GET /admin/sellers?q=adire&filter=new|unverified|pending|empty|pro|paused
 * Stores (newest first, 100 at most) with city, category, products, orders and WhatsApp.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const q = String(req.query.q ?? "").slice(0, 80)
  const filter = (SELLER_FILTERS as readonly string[]).includes(String(req.query.filter)) ? (String(req.query.filter) as SellerFilter) : "all"
  res.json(await ownerSellers(req.scope, q, filter))
}

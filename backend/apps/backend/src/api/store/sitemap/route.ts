import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { listedStores } from "../../../lib/marketplace"

/**
 * GET /store/sitemap
 * The shops Google should be told about (app.aquenora.com/sitemap.xml points at each one's own
 * sitemap). The same shops as AQUENORA search: shown there by the seller's choice, able to take
 * orders, and with something to buy or book.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const listed = await listedStores(req.scope)
  res.json({
    shops: listed.map(({ store, products }) => ({
      handle: store.handle,
      // Newest product: tells Google when the shop last changed.
      updated_at: products[0]?.created_at ?? null,
    })),
  })
}

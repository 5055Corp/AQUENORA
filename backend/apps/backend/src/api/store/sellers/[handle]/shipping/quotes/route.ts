import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { liveShippingQuotes } from "../../../../../../lib/checkout"
import type { LiveQuotesBody } from "../../../../../sellers/validators"

/**
 * POST /store/sellers/:handle/shipping/quotes { name, email, phone, address, city, region, country, items }
 * "Get delivery prices" at checkout: couriers' live prices for this address and bag (Nigerian shops with
 * live courier prices on). Send the chosen quote as shipping_quote with the checkout.
 */
export async function POST(req: MedusaRequest<LiveQuotesBody>, res: MedusaResponse) {
  res.json(await liveShippingQuotes(req.scope, req.params.handle, req.validatedBody))
}

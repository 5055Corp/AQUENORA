import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { updateSellerWorkflow } from "../../../../../workflows/update-seller"
import type { SellerCountryBody } from "../../../../sellers/validators"

/**
 * POST /admin/sellers/:id/country { country_code }: moves a store to another country (its currency
 * follows). For the owner's test stores, e.g. trying Flutterwave as a Ghanaian seller without a new
 * account. Prices aren't converted.
 */
export async function POST(req: MedusaRequest<SellerCountryBody>, res: MedusaResponse) {
  await updateSellerWorkflow(req.scope).run({ input: { id: req.params.id, data: { country_code: req.validatedBody.country_code } } })
  res.json({ country_code: req.validatedBody.country_code })
}

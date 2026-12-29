import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { listBanks, PAYSTACK_CURRENCY } from "../../../../../lib/paystack"
import { flutterwaveCurrency, listBanks as listFlutterwaveBanks } from "../../../../../lib/flutterwave"

/** GET /sellers/me/payouts/banks: banks the seller can be paid into (from Paystack, for their currency). */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph(
    { entity: "seller", fields: ["id", "country_code"], filters: { id: req.auth_context.actor_id } },
    { throwIfKeyNotFound: true }
  )
  const country = (data[0] as { country_code: string }).country_code
  // Outside Nigeria: Flutterwave's banks and mobile money for the seller's country.
  if (flutterwaveCurrency(country)) {
    res.json({ provider: "flutterwave", banks: await listFlutterwaveBanks(country) })
    return
  }
  const currency = PAYSTACK_CURRENCY[country]
  if (!currency) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Paystack doesn't support payouts in your country yet.")
  }
  res.json({ provider: "paystack", banks: await listBanks(currency) })
}

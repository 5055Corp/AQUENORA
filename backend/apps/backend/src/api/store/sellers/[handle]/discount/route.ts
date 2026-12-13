import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { previewBagDiscount } from "../../../../../lib/checkout"
import { previewBookingDiscount } from "../../../../../lib/booking-flow"
import type { PreviewDiscountBody } from "../../../../sellers/validators"

/**
 * POST /store/sellers/:handle/discount { code, items } or { code, service_id, addon_ids }
 * "Apply" at checkout or on the booking page: the money off, or a message saying why not.
 */
export async function POST(req: MedusaRequest<PreviewDiscountBody>, res: MedusaResponse) {
  const b = req.validatedBody
  if (b.service_id) {
    res.json({ discount: await previewBookingDiscount(req.scope, req.params.handle, { code: b.code, email: b.email, service_id: b.service_id, addon_ids: b.addon_ids }) })
    return
  }
  if (!b.items?.length) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Your bag is empty.")
  res.json({ discount: await previewBagDiscount(req.scope, req.params.handle, { code: b.code, email: b.email, items: b.items }) })
}

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { OFFERS, sendOffer, type Offer } from "../../../lib/seller-offers"

/**
 * POST /admin/offers { offer: "referral" | "pro" }: emails sellers an offer (email only, never a phone
 * notification: the iPhone app can't mention Pro). Each seller gets each offer at most every 14 days.
 */
export async function POST(req: MedusaRequest<{ offer?: string }>, res: MedusaResponse) {
  const o = String((req.body as { offer?: unknown } | undefined)?.offer ?? "")
  if (!(OFFERS as readonly string[]).includes(o)) {
    res.status(400).json({ message: "Choose an offer: referral or pro." })
    return
  }
  res.json(await sendOffer(req.scope, o as Offer))
}

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { sendNudges } from "../../../../lib/seller-nudges"

/** POST /admin/nudges/:id: remind one seller now (add products / services, or verify). Not twice within 20 hours. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { sent, empty } = await sendNudges(req.scope, "now", Date.now(), req.params.id)
  res.json({ sent, due: empty > 0 })
}

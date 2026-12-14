import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { recordVisit, SHOP_HOME } from "../../../../lib/visits"

/** POST /store/marketplace/visit: the shopping home was opened (once per browser per day). Only a count. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  await recordVisit(req.scope, SHOP_HOME, "aquenora")
  res.status(204).send()
}

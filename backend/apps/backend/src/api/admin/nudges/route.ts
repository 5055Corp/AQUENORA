import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { emptyShops, sendNudges } from "../../../lib/seller-nudges"

/** GET /admin/nudges: how many shops have no products yet, and when they were last reminded. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const shops = await emptyShops(req.scope)
  const last = shops.flatMap((s) => s.nudges?.sent ?? []).reduce((a, x) => (x.at > a ? x.at : a), "")
  res.json({ empty: shops.length, last_sent_at: last || null })
}

/** POST /admin/nudges: "Remind all now". Shops reminded in the last 20 hours are skipped. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  res.json(await sendNudges(req.scope, "now"))
}

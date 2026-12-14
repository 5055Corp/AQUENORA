import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { emptyShops, sendNudges } from "../../../lib/seller-nudges"

/** GET /admin/nudges: how many shops have no products, and service providers no services, yet, and when they were last reminded. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const shops = await emptyShops(req.scope)
  const last = shops.flatMap((s) => s.nudges?.sent ?? []).reduce((a, x) => (x.at > a ? x.at : a), "")
  const count = (k: string) => shops.filter((s) => s.kind === k).length
  res.json({ empty: shops.length, products: count("products"), services: count("services"), verify: count("verify"), last_sent_at: last || null })
}

/**
 * POST /admin/nudges: "Remind all now". Shops reminded in the last 20 hours are skipped.
 * { again: true }: "Send again" the same day, in a different look (skips only shops reminded in the last hour).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const again = (req.body as { again?: unknown } | undefined)?.again === true
  res.json(await sendNudges(req.scope, again ? "again" : "now"))
}

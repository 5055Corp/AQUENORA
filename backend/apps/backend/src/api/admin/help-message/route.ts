import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { HELP_AUDIENCES, sendHelpMessage, type HelpAudience } from "../../../lib/help-message"

/**
 * POST /admin/help-message { audience: "all" | "empty" | "unverified" | "new" }
 * Emails (and notifies) those sellers: contact support with any problem, or ask AQUENORA to build
 * their store or booking page. Sellers who got it in the last 3 days are skipped.
 */
export async function POST(req: MedusaRequest<{ audience?: string }>, res: MedusaResponse) {
  const a = String((req.body as { audience?: unknown } | undefined)?.audience ?? "all")
  const audience = (HELP_AUDIENCES as readonly string[]).includes(a) ? (a as HelpAudience) : "all"
  res.json(await sendHelpMessage(req.scope, audience))
}

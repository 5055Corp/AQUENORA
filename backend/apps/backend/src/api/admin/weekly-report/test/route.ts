import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { adminAlertEmail } from "../../../../lib/verification-email"
import { sendWeeklyReports } from "../../../../lib/weekly-report"
import { pickShop } from "../helpers"

/** POST /admin/weekly-report/test { shop? }: sends that shop's report to the signed-in admin (marked [Test]). The seller gets nothing. */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const id = await pickShop(req.scope, (req.body as { shop?: unknown } | undefined)?.shop)
  const user = await req.scope.resolve(Modules.USER).retrieveUser(req.auth_context.actor_id).catch(() => null)
  const to = user?.email || adminAlertEmail()
  await sendWeeklyReports(req.scope, new Date(), { onlyId: id, to })
  res.json({ sent_to: to })
}

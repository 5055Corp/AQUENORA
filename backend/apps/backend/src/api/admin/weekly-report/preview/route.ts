import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { buildReport } from "../../../../lib/weekly-report"
import { pickShop } from "../helpers"

/** GET /admin/weekly-report/preview?shop=<handle>: the email that shop would get on Monday (nothing is sent). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const id = await pickShop(req.scope, req.query.shop)
  const r = await buildReport(req.scope, id)
  if (!r) return res.status(404).json({ message: "Shop not found." })
  res.json({ shop: { id: r.seller.id, name: r.seller.name }, subject: r.email.subject, html: r.email.html, tip: r.tip.id, numbers: r.numbers, push: r.push })
}

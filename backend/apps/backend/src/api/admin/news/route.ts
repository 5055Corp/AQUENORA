import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { listNews, sendNews } from "../../../lib/seller-news"

/** GET /admin/news: feature announcements and how many sellers each would reach. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json({ news: await listNews(req.scope) })
}

/** POST /admin/news { id, test? }: send it (each seller once), or only a test to AQUENORA's inbox. */
export async function POST(req: MedusaRequest<{ id?: string; test?: boolean }>, res: MedusaResponse) {
  const body = (req.body ?? {}) as { id?: unknown; test?: unknown }
  const r = await sendNews(req.scope, String(body.id ?? ""), body.test === true)
  if (!r) throw new MedusaError(MedusaError.Types.NOT_FOUND, "No such announcement.")
  res.json(r)
}

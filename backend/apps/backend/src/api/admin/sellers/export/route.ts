import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ownerSellers, SELLER_FILTERS, sellersCsv, type SellerFilter } from "../../../../lib/owner-sellers"

/** GET /admin/sellers/export?filter=…: the seller list as a spreadsheet (CSV). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const filter = (SELLER_FILTERS as readonly string[]).includes(String(req.query.filter)) ? (String(req.query.filter) as SellerFilter) : "all"
  const { sellers } = await ownerSellers(req.scope, "", filter, 100000)
  res.setHeader("Content-Type", "text/csv; charset=utf-8")
  res.setHeader("Content-Disposition", `attachment; filename="aquenora-sellers-${new Date().toISOString().slice(0, 10)}.csv"`)
  res.send("﻿" + sellersCsv(sellers))
}

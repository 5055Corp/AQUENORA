import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { SELLER_MODULE } from "../../../modules/seller"
import type SellerModuleService from "../../../modules/seller/service"
import { MAX_QUIET_WEEKS, reportWeek, type WeeklyState } from "../../../lib/weekly-report"

/** GET /admin/weekly-report: how many shops got last Monday's report, and how many turned it off. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const rows = (await sellers.listSellers({}, { select: ["id", "weekly_report_off", "weekly_report"] as never, take: 100000 })) as unknown as { weekly_report_off: boolean; weekly_report: WeeklyState | null }[]
  const week = reportWeek().key
  const sentThisWeek = rows.filter((r) => r.weekly_report?.last_week === week && r.weekly_report?.sent_at)
  const last = rows.reduce((a, r) => (r.weekly_report?.sent_at && r.weekly_report.sent_at > a ? r.weekly_report.sent_at : a), "")
  res.json({
    week,
    sent: sentThisWeek.length,
    paused: rows.filter((r) => r.weekly_report?.last_week === week && (r.weekly_report?.quiet_weeks ?? 0) > MAX_QUIET_WEEKS).length,
    turned_off: rows.filter((r) => r.weekly_report_off).length,
    last_sent_at: last || null,
  })
}

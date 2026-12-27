import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { sendWeeklyReports } from "../lib/weekly-report"

/** Every Monday at 8am Lagos time (07:00 UTC): last week's "How your shop did" email and push to each seller. */
export default async function weeklyReportJob(container: MedusaContainer) {
  const { sent, paused } = await sendWeeklyReports(container)
  container.resolve(ContainerRegistrationKeys.LOGGER).info(`Weekly shop reports sent: ${sent}${paused ? ` (${paused} quiet shops paused)` : ""}`)
}

export const config = { name: "weekly-report", schedule: "0 7 * * 1" }

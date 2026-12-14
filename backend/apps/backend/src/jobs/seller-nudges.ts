import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { sendNudges } from "../lib/seller-nudges"

/** Every day at 10am Lagos time: "add your first product" emails to shops that are 1, 3 or 7 days old and empty. */
export default async function sellerNudgesJob(container: MedusaContainer) {
  const { sent } = await sendNudges(container, "schedule")
  if (sent) container.resolve(ContainerRegistrationKeys.LOGGER).info(`Add-products reminders sent: ${sent}`)
}

export const config = { name: "seller-nudges", schedule: "0 9 * * *" }

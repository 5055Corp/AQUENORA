import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { settleReferrals } from "../lib/referrals"

/** Every 30 minutes: free Pro months for invited shops that went live (and their inviters, every 3). */
export default async function referralRewardsJob(container: MedusaContainer) {
  const sent = await settleReferrals(container)
  if (sent) container.resolve(ContainerRegistrationKeys.LOGGER).info(`Referral emails sent: ${sent}`)
}

export const config = { name: "referral-rewards", schedule: "*/30 * * * *" }

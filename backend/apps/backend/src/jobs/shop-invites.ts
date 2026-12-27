import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { cleanUpInvites } from "../lib/shop-invites"

/** Daily: "Claim your shop" links past 30 days end, and ended invites are deleted 14 days later. */
export default async function shopInvitesJob(container: MedusaContainer) {
  const { expired, deleted } = await cleanUpInvites(container)
  if (expired || deleted) container.resolve(ContainerRegistrationKeys.LOGGER).info(`Shop invites: ${expired} expired, ${deleted} deleted`)
}

export const config = { name: "shop-invites", schedule: "15 3 * * *" }

import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { sendReviewRequests } from "../lib/review-requests"

/** Every 30 minutes: "How was it?" emails asking customers for a review. */
export default async function reviewRequestsJob(container: MedusaContainer) {
  const sent = await sendReviewRequests(container)
  if (sent) container.resolve(ContainerRegistrationKeys.LOGGER).info(`Review requests: ${sent} sent`)
}

export const config = {
  name: "review-requests",
  schedule: "*/30 * * * *",
}

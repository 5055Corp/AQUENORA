import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { expireDirectBookingsWorkflow } from "../workflows/bookings"

/** Every 10 minutes: bookings paid to the provider directly that weren't paid in time free their time. */
export default async function directBookingHoldsJob(container: MedusaContainer) {
  const { result } = await expireDirectBookingsWorkflow(container).run({ input: {} })
  if (result) container.resolve(ContainerRegistrationKeys.LOGGER).info(`Direct booking holds: ${result} cancelled (not paid in time)`)
}

export const config = {
  name: "direct-booking-holds",
  schedule: "*/10 * * * *",
}

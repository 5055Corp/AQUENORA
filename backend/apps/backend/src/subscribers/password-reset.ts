import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { sendPasswordResetWorkflow } from "../workflows/send-password-reset"

/** POST /auth/{customer|seller|user}/emailpass/reset-password -> email the reset link (admins: to the web admin). */
export default async function passwordReset({ event, container }: SubscriberArgs<{ entity_id: string; token: string; actor_type?: string; actorType?: string }>) {
  const actor_type = event.data.actor_type ?? event.data.actorType
  await sendPasswordResetWorkflow(container).run({ input: { email: event.data.entity_id, token: event.data.token, actor_type } })
}

export const config: SubscriberConfig = { event: "auth.password_reset" }

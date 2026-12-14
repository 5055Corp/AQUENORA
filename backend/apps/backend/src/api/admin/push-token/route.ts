import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { validPushToken, withPushToken, type PushToken } from "../../../lib/push"

async function save(req: AuthenticatedMedusaRequest, change: (tokens: PushToken[]) => PushToken[]) {
  const token = (req.body as { token?: unknown } | undefined)?.token
  if (!validPushToken(token)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "A push token is needed.")
  const users = req.scope.resolve(Modules.USER)
  const user = await users.retrieveUser(req.auth_context.actor_id, { select: ["id", "metadata"] })
  const meta = (user.metadata ?? {}) as { push_tokens?: PushToken[] }
  await users.updateUsers({ id: user.id, metadata: { ...meta, push_tokens: change(meta.push_tokens ?? []) } })
  return token
}

/** POST /admin/push-token { token }: this iPhone gets owner alerts (e.g. a business sent in verification). */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  await save(req, (tokens) => withPushToken(tokens, String((req.body as { token: string }).token)))
  res.json({ saved: true })
}

/** DELETE /admin/push-token { token }: stop (on owner sign-out). */
export async function DELETE(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  await save(req, (tokens) => tokens.filter((t) => t.token !== (req.body as { token: string }).token))
  res.json({ saved: false })
}

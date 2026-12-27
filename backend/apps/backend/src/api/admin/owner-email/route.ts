import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"

type Body = { email: string; password: string }

/**
 * POST /admin/owner-email { email, password }: changes the signed-in admin's login email (owner area →
 * "Admin login email"). The current password confirms it's really them. The new email is saved in
 * lower case, so capital letters never matter again. Refused if that email already has a login.
 */
export async function POST(req: AuthenticatedMedusaRequest<Body>, res: MedusaResponse) {
  const email = req.validatedBody.email.trim().toLowerCase()
  const { password } = req.validatedBody
  const auth = req.scope.resolve(Modules.AUTH)
  const identity = await auth.retrieveAuthIdentity(req.auth_context.auth_identity_id, { relations: ["provider_identities"] })
  const login = (identity.provider_identities ?? []).find((p) => p.provider === "emailpass")
  if (!login) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This admin doesn't sign in with an email and password.")

  const check = await auth.authenticate("emailpass", { body: { email: login.entity_id, password }, headers: {}, query: {}, url: "", protocol: "https" } as never)
  if (!check.success || check.authIdentity?.id !== identity.id) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Your current password isn't right.")
  }
  if (login.entity_id.toLowerCase() !== email) {
    const same = (await auth.listProviderIdentities({ provider: "emailpass" }, { relations: ["auth_identity"] })).filter((p) => p.id !== login.id && p.entity_id.toLowerCase() === email)
    for (const p of same) {
      const meta = (p.auth_identity?.app_metadata ?? {}) as Record<string, unknown>
      // A login left over from a half-finished sign-up or admin invite, with no account behind it: remove it.
      if (!Object.keys(meta).some((k) => k.endsWith("_id") && meta[k])) {
        await auth.deleteAuthIdentities([p.auth_identity_id ?? p.auth_identity!.id])
        continue
      }
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "That email already has an AQUENORA login (for shopping or selling). Use a different email.")
    }
  }
  await auth.updateProviderIdentities({ id: login.id, entity_id: email } as never)
  await req.scope.resolve(Modules.USER).updateUsers({ id: req.auth_context.actor_id, email } as never)
  res.json({ email })
}

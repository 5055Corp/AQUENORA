import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { generateJwtTokenWithChecks } from "@medusajs/medusa/api/auth/utils/generate-jwt-token"

type Body = { email: string; password: string }

// A few tries per 10 minutes per email, so this login can't be used to guess passwords.
const tries = new Map<string, number[]>()
function tooMany(key: string, now = Date.now()) {
  const recent = (tries.get(key) ?? []).filter((t) => now - t < 10 * 60_000)
  recent.push(now)
  tries.set(key, recent)
  return recent.length > 10
}

/**
 * POST /auth/owner-login: AQUENORA's admin login for the app's owner area. Unlike /auth/user/emailpass,
 * the email's capital letters don't matter (the admin login is stored exactly as it was first typed,
 * and phones change capitals). Returns the same admin token. Wrong details: one generic answer.
 */
export async function POST(req: MedusaRequest<Body>, res: MedusaResponse) {
  const { email, password } = req.validatedBody
  // Per email (everyone can share one address behind the proxy), so guessing one password is slow.
  if (tooMany(email.trim().toLowerCase())) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Too many tries. Wait a few minutes and try again.")
  }
  const fail = () => new MedusaError(MedusaError.Types.UNAUTHORIZED, "That email and password don't match an AQUENORA admin.")
  const auth = req.scope.resolve(Modules.AUTH)
  const wanted = email.trim().toLowerCase()
  const identities = await auth.listProviderIdentities({ provider: "emailpass" }, { relations: ["auth_identity"] })
  const match = identities.filter((p) => p.entity_id.toLowerCase() === wanted)
  for (const p of match) {
    const { success, authIdentity } = await auth.authenticate("emailpass", { body: { email: p.entity_id, password }, headers: {}, query: {}, url: "", protocol: "https" } as never)
    if (!success || !authIdentity?.app_metadata?.user_id) continue
    const result = await generateJwtTokenWithChecks(req.scope, { authIdentity, actorType: "user", authProvider: "emailpass" })
    if ("token" in result && result.token && !("mfa_required" in result) && !("verification_required" in result)) {
      return res.json({ token: result.token })
    }
  }
  req.scope.resolve(ContainerRegistrationKeys.LOGGER).info(`Owner login refused (${match.length ? "wrong password or not an admin" : "no login with that email"}).`)
  throw fail()
}

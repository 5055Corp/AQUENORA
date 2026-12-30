import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { appUrl } from "../../../../lib/account-email"
import { createAccount, onboardingLink, retrieveAccount, usesStripe, type SellerStripe } from "../../../../lib/stripe"
import { updateSellerWorkflow } from "../../../../workflows/update-seller"

type Row = { id: string; name: string; email: string; country_code: string; stripe: SellerStripe | null }

async function load(req: AuthenticatedMedusaRequest): Promise<Row> {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "seller", fields: ["id", "name", "email", "country_code", "stripe"], filters: { id: req.auth_context.actor_id } }, { throwIfKeyNotFound: true })
  return data[0] as unknown as Row
}

/** Asks Stripe whether the seller's account can take payments yet and saves the answer. */
async function refresh(req: AuthenticatedMedusaRequest, seller: Row): Promise<SellerStripe | null> {
  if (!seller.stripe?.account_id) return seller.stripe
  const a = await retrieveAccount(seller.stripe.account_id)
  const next: SellerStripe = { account_id: a.id, charges_enabled: a.charges_enabled, details_submitted: a.details_submitted }
  if (next.charges_enabled !== seller.stripe.charges_enabled || next.details_submitted !== seller.stripe.details_submitted) {
    await updateSellerWorkflow(req.scope).run({ input: { id: seller.id, data: { stripe: next } } })
  }
  return next
}

/** GET /sellers/me/stripe: is Stripe for this shop, and is the seller's account ready to take card payments? */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const seller = await load(req)
  const available = usesStripe(seller.country_code)
  const stripe = available ? await refresh(req, seller).catch(() => seller.stripe) : seller.stripe
  res.json({ available, connected: !!stripe?.account_id, ready: !!stripe?.charges_enabled, details_submitted: !!stripe?.details_submitted })
}

/**
 * POST /sellers/me/stripe: start (or carry on with) connecting Stripe. Creates the seller's Stripe
 * account the first time, then returns a link to Stripe's own sign-up pages.
 */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const seller = await load(req)
  if (!usesStripe(seller.country_code)) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Stripe isn't available for shops in your country.")
  let accountId = seller.stripe?.account_id
  if (!accountId) {
    const a = await createAccount({ email: seller.email, business_name: seller.name })
    accountId = a.id
    await updateSellerWorkflow(req.scope).run({ input: { id: seller.id, data: { stripe: { account_id: a.id, charges_enabled: a.charges_enabled, details_submitted: a.details_submitted } } } })
  }
  const back = `${appUrl()}/?tab=money&stripe=done`
  const url = await onboardingLink(accountId, back, `${appUrl()}/?tab=money&stripe=retry`)
  res.json({ url })
}

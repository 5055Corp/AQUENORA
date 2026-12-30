import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { appUrl } from "../../../../lib/account-email"
import { accountGone, createAccount, onboardingLink, retrieveAccount, STRIPE_SELLER_COUNTRIES, usesStripe, type SellerStripe } from "../../../../lib/stripe"
import { updateSellerWorkflow } from "../../../../workflows/update-seller"
import type { StripeConnectBody } from "../../validators"

type Row = { id: string; name: string; email: string; country_code: string; stripe: SellerStripe | null; shipping: { from?: { country?: string } | null } | null }

async function load(req: AuthenticatedMedusaRequest): Promise<Row> {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "seller", fields: ["id", "name", "email", "country_code", "stripe", "shipping"], filters: { id: req.auth_context.actor_id } }, { throwIfKeyNotFound: true })
  return data[0] as unknown as Row
}

const save = (req: AuthenticatedMedusaRequest, id: string, stripe: SellerStripe | null) =>
  updateSellerWorkflow(req.scope).run({ input: { id, data: { stripe } } })

/**
 * Asks Stripe whether the seller's account can take payments yet and saves the answer. An account
 * that's gone (closed, or disconnected from AQUENORA) is forgotten, so the shop falls back to
 * paying directly and the seller can connect again.
 */
async function refresh(req: AuthenticatedMedusaRequest, seller: Row): Promise<SellerStripe | null> {
  if (!seller.stripe?.account_id) return seller.stripe
  let a: Awaited<ReturnType<typeof retrieveAccount>>
  try {
    a = await retrieveAccount(seller.stripe.account_id)
  } catch (e) {
    if (!accountGone(e)) return seller.stripe
    await save(req, seller.id, null)
    return null
  }
  const next: SellerStripe = { ...seller.stripe, account_id: a.id, charges_enabled: a.charges_enabled, details_submitted: a.details_submitted }
  if (next.charges_enabled !== seller.stripe.charges_enabled || next.details_submitted !== seller.stripe.details_submitted) await save(req, seller.id, next)
  return next
}

/** Where the seller probably lives: the country they ship from, if Stripe supports it. */
const guessCountry = (seller: Row) => {
  const c = (seller.shipping?.from?.country ?? "").toUpperCase()
  return STRIPE_SELLER_COUNTRIES[c] ? c : null
}

/** GET /sellers/me/stripe: is Stripe for this shop, and is the seller's account ready to take card payments? */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const seller = await load(req)
  const available = usesStripe(seller.country_code)
  const stripe = available ? await refresh(req, seller) : seller.stripe
  res.json({
    available,
    connected: !!stripe?.account_id,
    ready: !!stripe?.charges_enabled,
    details_submitted: !!stripe?.details_submitted,
    country: stripe?.country ?? guessCountry(seller),
    countries: Object.entries(STRIPE_SELLER_COUNTRIES).map(([code, name]) => ({ code, name })),
  })
}

/**
 * POST /sellers/me/stripe { country }: start (or carry on with) connecting Stripe. Creates the
 * seller's Stripe account the first time, in the country they live in (Stripe can't change it
 * later), then returns a link to Stripe's own sign-up pages.
 */
export async function POST(req: AuthenticatedMedusaRequest<StripeConnectBody>, res: MedusaResponse) {
  const id = req.auth_context.actor_id
  // One at a time per seller, so two taps can't make two Stripe accounts.
  const accountId = await req.scope.resolve(Modules.LOCKING).execute(`stripe-connect:${id}`, async () => {
    const seller = await load(req)
    if (!usesStripe(seller.country_code)) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Stripe isn't available for shops in your country.")
    const existing = (await refresh(req, seller))?.account_id
    if (existing) return existing
    const country = req.validatedBody?.country ?? guessCountry(seller)
    if (!country || !STRIPE_SELLER_COUNTRIES[country]) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose the country you live in.")
    const a = await createAccount({ email: seller.email, business_name: seller.name, country })
    await save(req, seller.id, { account_id: a.id, country, charges_enabled: a.charges_enabled, details_submitted: a.details_submitted })
    return a.id
  }, { timeout: 30 })
  const url = await onboardingLink(accountId, `${appUrl()}/?tab=money&stripe=done`, `${appUrl()}/?tab=money&stripe=retry`)
  res.json({ url })
}

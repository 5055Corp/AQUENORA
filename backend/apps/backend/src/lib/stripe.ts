// Stripe Connect for diaspora sellers (shops outside Africa): shoppers pay by card on Stripe's own
// checkout page, straight into the seller's Stripe account ("direct charges"); AQUENORA's service
// fee comes off each payment as an application fee. Stripe covers losses (refunds, chargebacks the
// seller can't pay) and sellers pay Stripe's processing fees, as set up in Stripe → Connect.
//
// Settings (backend environment, Railway): STRIPE_SECRET_KEY (live secret key), optionally
// STRIPE_WEBHOOK_SECRET (the signing secret of the Connect webhook, "whsec_…") and STRIPE_COUNTRIES
// (seller countries that use Stripe; default "DI", the diaspora).

import crypto from "crypto"
import { MedusaError } from "@medusajs/framework/utils"

const API = "https://api.stripe.com/v1"
const secret = () => process.env.STRIPE_SECRET_KEY || ""

export const stripeEnabled = () => !!secret()

/** Seller countries that take card payments through Stripe (default: the diaspora). */
export function stripeCountries(): Set<string> {
  return new Set((process.env.STRIPE_COUNTRIES || "DI").split(",").map((c) => c.trim().toUpperCase()).filter(Boolean))
}

/** Is Stripe the payment page for this seller's country (and switched on)? */
export const usesStripe = (countryCode: string | null | undefined) => stripeEnabled() && stripeCountries().has((countryCode ?? "").toUpperCase())

/**
 * Countries where a seller can open a Stripe account and be paid out (where diaspora sellers live).
 * Stripe fixes an account's country when it's created, so the seller chooses it first.
 */
export const STRIPE_SELLER_COUNTRIES: Record<string, string> = {
  US: "United States", GB: "United Kingdom", CA: "Canada", IE: "Ireland", FR: "France", DE: "Germany",
  NL: "Netherlands", BE: "Belgium", IT: "Italy", ES: "Spain", PT: "Portugal", AT: "Austria", CH: "Switzerland",
  SE: "Sweden", NO: "Norway", DK: "Denmark", FI: "Finland", PL: "Poland", AU: "Australia", NZ: "New Zealand",
  AE: "United Arab Emirates", SG: "Singapore", JP: "Japan", HK: "Hong Kong",
}

/** Stripe's answer when the account is gone or no longer connected to AQUENORA. */
export const accountGone = (e: unknown) => /no such account|not connected|does not have access|revoked|account.*(deleted|closed)/i.test((e as Error)?.message ?? "")

/** What AQUENORA keeps on the seller: their Stripe account and whether it can take payments yet. */
export type SellerStripe = { account_id?: string; country?: string; charges_enabled?: boolean; details_submitted?: boolean }

/** Stripe's form encoding: { a: { b: 1 }, c: [{ d: 2 }] } → a[b]=1&c[0][d]=2 */
function form(obj: Record<string, unknown>, prefix = "", out = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue
    const key = prefix ? `${prefix}[${k}]` : k
    if (Array.isArray(v)) v.forEach((item, i) => (typeof item === "object" ? form(item as Record<string, unknown>, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, String(item))))
    else if (typeof v === "object") form(v as Record<string, unknown>, key, out)
    else out.append(key, String(v))
  }
  return out
}

async function call<T>(method: "GET" | "POST", path: string, body?: Record<string, unknown>, account?: string): Promise<T> {
  if (!stripeEnabled()) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Card payments with Stripe aren't switched on yet.")
  let res: Response
  try {
    res = await fetch(API + path, {
      method,
      headers: {
        authorization: `Bearer ${secret()}`,
        "content-type": "application/x-www-form-urlencoded",
        ...(account ? { "stripe-account": account } : {}),
      },
      body: body ? form(body).toString() : undefined,
    })
  } catch {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Couldn't reach Stripe. Please try again.")
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: { message?: string } }) | null
  if (!res.ok || !json) {
    const msg = json?.error?.message || "Stripe couldn't complete that. Please try again."
    throw new MedusaError(res.status >= 500 ? MedusaError.Types.UNEXPECTED_STATE : MedusaError.Types.INVALID_DATA, msg)
  }
  return json
}

type Account = { id: string; charges_enabled: boolean; details_submitted: boolean }

/**
 * A new connected account for a seller, with the properties chosen in Stripe → Connect → Platform
 * setup: the seller pays Stripe's fees, Stripe covers losses, the seller gets the full Stripe Dashboard.
 */
export async function createAccount(input: { email: string; business_name: string; country: string }): Promise<Account> {
  return call<Account>("POST", "/accounts", {
    country: input.country,
    email: input.email,
    business_profile: { name: input.business_name },
    controller: {
      fees: { payer: "account" },
      losses: { payments: "stripe" },
      stripe_dashboard: { type: "full" },
    },
    metadata: { platform: "aquenora" },
  })
}

export const retrieveAccount = (id: string) => call<Account>("GET", `/accounts/${encodeURIComponent(id)}`)

/** A one-time link to Stripe's own sign-up pages for this account (expires after a few minutes). */
export async function onboardingLink(account: string, returnUrl: string, refreshUrl: string): Promise<string> {
  const r = await call<{ url: string }>("POST", "/account_links", { account, return_url: returnUrl, refresh_url: refreshUrl, type: "account_onboarding" })
  return r.url
}

/** Amounts in Stripe's smallest unit (cents). Zero-decimal currencies aren't used here (USD, GBP, EUR, CAD). */
export const toCents = (n: number) => Math.round(n * 100)

/** Stripe's hosted checkout page on the seller's account; AQUENORA's fee comes off as an application fee. */
export async function createCheckoutSession(input: {
  account: string
  reference: string
  /** Whole units. */
  amount: number
  currency: string
  /** AQUENORA's fee, whole units. */
  platform_fee: number
  title: string
  description: string
  email: string
  success_url: string
  cancel_url: string
}): Promise<{ id: string; url: string }> {
  return call<{ id: string; url: string }>(
    "POST",
    "/checkout/sessions",
    {
      mode: "payment",
      client_reference_id: input.reference,
      customer_email: input.email,
      line_items: [{ quantity: 1, price_data: { currency: input.currency.toLowerCase(), unit_amount: toCents(input.amount), product_data: { name: input.title, description: input.description.slice(0, 500) || undefined } } }],
      payment_intent_data: {
        ...(input.platform_fee > 0 ? { application_fee_amount: toCents(input.platform_fee) } : {}),
        metadata: { reference: input.reference },
      },
      metadata: { reference: input.reference },
      success_url: input.success_url,
      cancel_url: input.cancel_url,
    },
    input.account
  )
}

export type StripeSession = { id: string; status: string; payment_status: string; amount_total: number; currency: string; client_reference_id: string | null }

export const retrieveSession = (account: string, id: string) => call<StripeSession>("GET", `/checkout/sessions/${encodeURIComponent(id)}`, undefined, account)

/** Checks the Stripe-Signature header ("t=…,v1=…") against the raw body with STRIPE_WEBHOOK_SECRET. */
export function validWebhookSignature(raw: Buffer, header: string | undefined, now = Date.now()): boolean {
  const key = process.env.STRIPE_WEBHOOK_SECRET || ""
  if (!key || !header) return false
  const parts = header.split(",").map((p) => p.split("=") as [string, string])
  const t = parts.find(([k]) => k === "t")?.[1]
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v)
  if (!t || !sigs.length || Math.abs(now / 1000 - Number(t)) > 300) return false
  const expected = crypto.createHmac("sha256", key).update(`${t}.${raw.toString("utf8")}`).digest("hex")
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)))
}

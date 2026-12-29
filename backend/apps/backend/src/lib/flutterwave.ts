// Flutterwave API client: banks, subaccounts (one per seller) and split payments, for sellers outside
// Nigeria (Nigerian sellers stay on Paystack). The seller's country decides which one a shop uses.
//
// How money is split on every payment (Flutterwave does it; AQUENORA never holds sellers' money):
//   - `subaccounts[0].id`   the seller's subaccount: their share settles to their bank or mobile money.
//   - `transaction_charge`  AQUENORA's fee as a flat amount (transaction_charge_type "flat"), settled to
//                           AQUENORA's main Flutterwave account.
//
// Settings (backend environment, Railway): FLUTTERWAVE_SECRET_KEY (live secret key),
// FLUTTERWAVE_WEBHOOK_HASH (the "secret hash" also set in Flutterwave → Settings → Webhooks), and
// optionally FLUTTERWAVE_COUNTRIES (default: every country below).

import { MedusaError } from "@medusajs/framework/utils"

const apiUrl = () => (process.env.FLUTTERWAVE_API_URL || "https://api.flutterwave.com/v3").replace(/\/$/, "")
const secret = () => process.env.FLUTTERWAVE_SECRET_KEY || ""

export const flutterwaveEnabled = () => !!secret()

/** Currencies Flutterwave takes payments in, by seller country. */
export const FLUTTERWAVE_CURRENCY: Record<string, string> = {
  GH: "GHS",
  KE: "KES",
  UG: "UGX",
  TZ: "TZS",
  RW: "RWF",
  ZA: "ZAR",
  CI: "XOF",
  SN: "XOF",
  CM: "XAF",
  ZM: "ZMW",
  MW: "MWK",
}

/** Mobile money a seller can be paid into, by country (Flutterwave's "bank" codes for them). */
const MOBILE_MONEY: Record<string, { code: string; name: string }[]> = {
  GH: [
    { code: "MTN", name: "MTN Mobile Money" },
    { code: "VODAFONE", name: "Telecel Cash (Vodafone)" },
    { code: "TIGO", name: "AirtelTigo Money" },
  ],
  KE: [{ code: "MPS", name: "M-Pesa" }],
  UG: [{ code: "MPS", name: "MTN / Airtel Mobile Money" }],
}

/** Countries switched on (FLUTTERWAVE_COUNTRIES, e.g. "GH,KE"; default all of the above). */
export function flutterwaveCountries(): Set<string> {
  const list = (process.env.FLUTTERWAVE_COUNTRIES || Object.keys(FLUTTERWAVE_CURRENCY).join(",")).split(",")
  return new Set(list.map((c) => c.trim().toUpperCase()).filter((c) => FLUTTERWAVE_CURRENCY[c]))
}

/** The currency this seller's shop takes through Flutterwave, or null if Flutterwave isn't for them. */
export function flutterwaveCurrency(countryCode: string | null | undefined): string | null {
  const c = (countryCode ?? "").toUpperCase()
  return flutterwaveEnabled() && flutterwaveCountries().has(c) ? FLUTTERWAVE_CURRENCY[c] ?? null : null
}

/** A seller's Flutterwave subaccount: `id` (numeric, for updates) and `subaccount_id` ("RS_…", for payments). */
export type FlutterwaveSubaccount = { id: number; subaccount_id: string }

type FlwResponse<T> = { status: string; message: string; data: T }

async function call<T>(method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<T> {
  if (!flutterwaveEnabled()) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Online payments in your country aren't switched on yet.")
  let res: Response
  try {
    res = await fetch(apiUrl() + path, {
      method,
      headers: { authorization: `Bearer ${secret()}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Couldn't reach Flutterwave. Please try again.")
  }
  const json = (await res.json().catch(() => null)) as FlwResponse<T> | null
  if (!res.ok || json?.status !== "success") {
    const msg = json?.message || "Flutterwave couldn't complete that. Please try again."
    throw new MedusaError(res.status >= 500 ? MedusaError.Types.UNEXPECTED_STATE : MedusaError.Types.INVALID_DATA, msg)
  }
  return json.data
}

export type Bank = { name: string; code: string; mobile_money?: boolean }

/** Banks (and mobile money) a seller in this country can be paid into. */
export async function listBanks(countryCode: string): Promise<Bank[]> {
  const c = countryCode.toUpperCase()
  const data = await call<{ code: string; name: string }[]>("GET", `/banks/${encodeURIComponent(c)}`)
  const seen = new Set<string>()
  const banks = data.filter((b) => b.code && !seen.has(b.code) && seen.add(b.code)).map((b) => ({ name: b.name, code: b.code }))
  const momo = (MOBILE_MONEY[c] ?? []).filter((m) => !seen.has(m.code)).map((m) => ({ ...m, mobile_money: true }))
  return [...momo, ...banks.sort((a, b) => a.name.localeCompare(b.name))]
}

export type SubaccountInput = {
  account_bank: string
  account_number: string
  business_name: string
  business_email: string
  business_mobile: string
  country: string
}

export async function createSubaccount(input: SubaccountInput): Promise<FlutterwaveSubaccount & { full_name?: string | null }> {
  const d = await call<{ id: number; subaccount_id: string; full_name?: string }>("POST", "/subaccounts", { ...input, split_type: "flat", split_value: 0 })
  return { id: d.id, subaccount_id: d.subaccount_id, full_name: d.full_name ?? null }
}

export async function updateSubaccount(id: number, input: SubaccountInput): Promise<FlutterwaveSubaccount & { full_name?: string | null }> {
  const d = await call<{ id: number; subaccount_id: string; full_name?: string }>("PUT", `/subaccounts/${id}`, { ...input, split_type: "flat", split_value: 0 })
  return { id: d.id, subaccount_id: d.subaccount_id, full_name: d.full_name ?? null }
}

/** Flutterwave's hosted payment page; the seller's subaccount gets everything except AQUENORA's flat fee. */
export async function initializePayment(input: {
  tx_ref: string
  /** Whole units (not cents). */
  amount: number
  currency: string
  redirect_url: string
  customer: { email: string; name?: string; phonenumber?: string }
  subaccount_id: string
  /** AQUENORA's fee, whole units. */
  platform_fee: number
  title: string
  meta?: Record<string, unknown>
}): Promise<string> {
  const d = await call<{ link: string }>("POST", "/payments", {
    tx_ref: input.tx_ref,
    amount: input.amount,
    currency: input.currency,
    redirect_url: input.redirect_url,
    customer: input.customer,
    subaccounts: [{ id: input.subaccount_id, transaction_charge_type: "flat", transaction_charge: input.platform_fee }],
    customizations: { title: input.title },
    meta: input.meta,
  })
  return d.link
}

export type FlutterwaveTransaction = {
  status: string
  tx_ref: string
  /** Whole units. */
  amount: number
  currency: string
  /** Flutterwave's fee, whole units. */
  app_fee?: number | null
  card?: { country?: string | null } | null
}

/** Looks a payment up by our own reference. */
export async function verifyByReference(txRef: string): Promise<FlutterwaveTransaction> {
  return call("GET", `/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`)
}

/** Flutterwave sends the secret hash we chose in the "verif-hash" header of every webhook. */
export function validWebhookHash(header: string | undefined): boolean {
  const hash = process.env.FLUTTERWAVE_WEBHOOK_HASH || ""
  return !!hash && !!header && header === hash
}

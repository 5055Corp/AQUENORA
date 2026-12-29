import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import {
  createSubaccount,
  listBanks,
  PAYSTACK_CURRENCY,
  payoutCountries,
  resolveAccount,
  updateSubaccount,
} from "../../../../lib/paystack"
import { resolvePlan } from "../../../../lib/plans"
import {
  createSubaccount as createFlutterwaveSubaccount,
  flutterwaveCurrency,
  listBanks as listFlutterwaveBanks,
  updateSubaccount as updateFlutterwaveSubaccount,
  type FlutterwaveSubaccount,
} from "../../../../lib/flutterwave"
import { updateSellerWorkflow } from "../../../../workflows/update-seller"
import { SELLER_FIELDS } from "../../fields"
import type { SetPayoutBody } from "../../validators"

/** Paystack can check the account holder's name for these countries before saving. */
const CAN_RESOLVE = new Set(["NG", "GH"])

/**
 * POST /sellers/me/payouts: connect (or change) the bank account sales are paid into.
 * Creates the seller's Paystack subaccount, or updates it, and returns the seller.
 */
export async function POST(req: AuthenticatedMedusaRequest<SetPayoutBody>, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const id = req.auth_context.actor_id
  const { data } = await query.graph(
    {
      entity: "seller",
      fields: ["id", "name", "email", "country_code", "paystack_subaccount_code", "flutterwave", "trial_ends_at", "pro_paid_until"],
      filters: { id },
    },
    { throwIfKeyNotFound: true }
  )
  const seller = data[0] as unknown as {
    name: string
    email: string
    country_code: string
    paystack_subaccount_code: string | null
    flutterwave: FlutterwaveSubaccount | null
    trial_ends_at: string | null
    pro_paid_until: string | null
  }
  // Outside Nigeria: the seller's Flutterwave subaccount (bank or mobile money).
  if (flutterwaveCurrency(seller.country_code)) {
    const { bank_code, account_number, phone } = req.validatedBody
    if (!phone) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Enter your phone number.")
    const bank = (await listFlutterwaveBanks(seller.country_code)).find((b) => b.code === bank_code)
    if (!bank) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose your bank or mobile money from the list.")
    const input = {
      account_bank: bank_code,
      account_number,
      business_name: seller.name,
      business_email: seller.email,
      business_mobile: phone.replace(/[^\d+]/g, ""),
      country: seller.country_code,
    }
    const sub = seller.flutterwave?.id ? await updateFlutterwaveSubaccount(seller.flutterwave.id, input) : await createFlutterwaveSubaccount(input)
    await updateSellerWorkflow(req.scope).run({
      input: {
        id,
        data: {
          flutterwave: { id: sub.id, subaccount_id: sub.subaccount_id },
          payout: {
            provider: "flutterwave",
            bank_name: bank.name,
            bank_code,
            mobile_money: !!bank.mobile_money,
            account_last4: account_number.slice(-4),
            account_name: sub.full_name ?? null,
            connected_at: new Date().toISOString(),
          },
        },
      },
    })
    const { data: updated } = await query.graph({ entity: "seller", fields: SELLER_FIELDS, filters: { id } })
    res.json({ seller: updated[0] })
    return
  }
  const currency = PAYSTACK_CURRENCY[seller.country_code]
  if (!currency || !payoutCountries().has(seller.country_code)) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Payouts in your country are coming soon. We'll let you know as soon as you can connect your bank.")
  }
  const { bank_code, account_number } = req.validatedBody
  const bank = (await listBanks(currency)).find((b) => b.code === bank_code)
  if (!bank) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose your bank from the list.")
  }
  const accountName = CAN_RESOLVE.has(seller.country_code) ? await resolveAccount(account_number, bank_code) : null

  const plan = await resolvePlan(req.scope, seller)
  const input = {
    business_name: seller.name,
    settlement_bank: bank_code,
    account_number,
    percentage_charge: plan.commission_percent,
    primary_contact_email: seller.email,
  }
  const sub = seller.paystack_subaccount_code
    ? await updateSubaccount(seller.paystack_subaccount_code, input)
    : await createSubaccount(input)

  await updateSellerWorkflow(req.scope).run({
    input: {
      id,
      data: {
        paystack_subaccount_code: sub.subaccount_code,
        payout: {
          bank_name: bank.name,
          bank_code,
          account_last4: account_number.slice(-4),
          account_name: accountName ?? sub.account_name ?? null,
          connected_at: new Date().toISOString(),
        },
      },
    },
  })
  const { data: updated } = await query.graph({ entity: "seller", fields: SELLER_FIELDS, filters: { id } })
  res.json({ seller: updated[0] })
}

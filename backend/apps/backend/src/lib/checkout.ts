// Buyer checkout with Paystack split payments.
//
//   1. startCheckout: checks the bag against the seller's products and stock, saves a "pending"
//      checkout, and asks Paystack for a payment page. AQUENORA's service fee is added on top for the
//      buyer (items after any discount x the shop's plan rate) and goes to AQUENORA (transaction_charge);
//      the seller's subaccount gets the full price of the items plus delivery, minus Paystack's fee
//      (bearer: subaccount). Live courier prices (Shipbubble, Nigeria) are the exception: the buyer's
//      delivery money goes to AQUENORA too (in transaction_charge), because AQUENORA's Shipbubble
//      wallet pays the courier when the seller books the pickup.
//   2. The buyer pays on Paystack's page and comes back to the store (callback_url ?reference=...).
//   3. confirmPayment runs from the return page (POST /store/payments/verify) and from Paystack's
//      webhook (POST /paystack/webhook), whichever is first. It asks Paystack whether the payment
//      really succeeded for the right amount, then creates exactly one order.

import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import type { CheckoutBody } from "../api/sellers/validators"
import { PRODUCT_FIELDS, toSellerProduct } from "../api/sellers/fields"
import { SELLER_MODULE } from "../modules/seller"
import type SellerModuleService from "../modules/seller/service"
import { requestOrderReviewWorkflow } from "../workflows/reviews"
import { createSellerOrderWorkflow } from "../workflows/create-seller-order"
import { settleReferrals } from "./referrals"
import { pushToSeller } from "./push"
import { checkLowStock } from "./low-stock"
import { money } from "./order-email"
import {
  fromSubunit,
  initializeTransaction,
  newReference,
  PAYSTACK_CURRENCY,
  paystackEnabled,
  payoutCountries,
  toSubunit,
  verifyTransaction,
  type PaystackTransaction,
} from "./paystack"
import { resolvePlan } from "./plans"
import { checkFoodSlot, FOOD_CATEGORY, foodSettingsOf } from "./food-orders"
import { flutterwaveCurrency, initializePayment as initializeFlutterwave, verifyByReference as verifyFlutterwave } from "./flutterwave"
import { createCheckoutSession, retrieveSession, usesStripe, type SellerStripe } from "./stripe"
import { WORLD_BY_CODE } from "./countries"
import { productCategory } from "./categories"
import { addressCode, bagKey, categoryFor, fetchRates, LIVE_ORIGINS, readQuote, shipbubbleEnabled, signQuote } from "./shipbubble"
import { bagWeight, homeCountry, optionsFor, pricedOptionsFor, type Shipping } from "../modules/seller/shipping"
import { readParcel } from "./parcel"
import { availableStock, digitalOf, madeToOrderDays, notePrompt, priceWithChoices } from "./product-options"
import { renderOrderConfirmation, ordersFrom } from "./order-email"
import { sellFor } from "./sell-line"
import { trackToken, trackUrl } from "./order-tracking"
import { supportEmail } from "./account-email"
import { applyDiscount, recordDiscountUse, type AppliedDiscount } from "./discounts"

type CheckoutSeller = {
  id: string
  name: string
  handle: string
  email: string
  country_code: string
  currency_code: string
  custom_domain?: string | null
  paystack_subaccount_code?: string | null
  flutterwave?: { subaccount_id?: string } | null
  stripe?: SellerStripe | null
  category?: string
  food_orders?: unknown
  verification_status?: string | null
  suspended_at?: string | Date | null
  direct_pay?: DirectPay | null
  pickup?: { enabled?: boolean; address?: string; area?: string } | null
  sells_abroad?: boolean
  shipping?: Shipping | null
  trial_ends_at?: string | null
  pro_paid_until?: string | null
  products?: unknown[]
}

/** What a checkout keeps until the payment is confirmed. */
type CheckoutData = {
  email: string
  name: string
  phone: string
  fulfillment: "delivery" | "pickup" | "digital"
  address?: string
  city?: string
  region?: string
  postal_code?: string
  country?: string
  shipping?: {
    id: string
    carrier: string
    name: string
    price: number
    days: string
    weight_kg?: number
    /** A live courier price (Shipbubble): what books the courier later. AQUENORA keeps the delivery money. */
    live?: { request_token: string; courier_id: string; service_code: string }
  }
  display_currency?: string
  marketing_opt_in: boolean
  /** A discount code used: money off the items (the amount already takes it off). */
  discount?: AppliedDiscount
  /** AQUENORA's service fee the buyer paid on top (older checkouts: none, it came out of the seller's share). */
  service_fee?: number
  /** Paid on Flutterwave (sellers outside Nigeria) or Stripe (diaspora); missing = Paystack. */
  provider?: "flutterwave" | "stripe"
  /** Stripe: the seller's account and the checkout session, to look the payment up. */
  stripe?: { account: string; session?: string }
  /** Food orders: the day and time slot the customer wants it (shop time). */
  food_slot?: { date: string; from: string; to: string }
  items: {
    product_id: string
    title: string
    quantity: number
    unit_price: number
    /** What the buyer chose, e.g. [{ name: "Length", value: "20 inch" }]. */
    options?: { name: string; value: string }[]
    /** Index of the first option's choice (stock per choice). */
    first_choice?: number | null
    /** Measurements or special requests. */
    note?: string
    /** Made to order: days to make it. */
    made_to_order_days?: number | null
    /** A digital download (no delivery). */
    digital?: boolean
  }[]
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** A seller outside the payout countries: buyers pay them directly (their bank or mobile money). */
export type DirectPay = { enabled?: boolean; details?: string; paypal?: string }

/** A PayPal.me link for this amount (PayPal.me takes the amount and currency in the link), or null. */
export function paypalLink(d: DirectPay | null | undefined, amount: number, currency: string): string | null {
  const name = d?.enabled ? d.paypal?.trim() : ""
  return name ? `https://paypal.me/${encodeURIComponent(name)}/${amount}${currency.toUpperCase()}` : null
}

/**
 * The seller's payment details when buyers pay them directly, or null. Only for verified shops in
 * countries AQUENORA can't pay out to yet; once Paystack works there, checkout goes through Paystack.
 */
export function directPayDetails(seller: { country_code: string; verification_status?: string | null; suspended_at?: string | Date | null; direct_pay?: DirectPay | null }): string | null {
  if (seller.suspended_at || seller.verification_status !== "verified") return null
  if (PAYSTACK_CURRENCY[seller.country_code] && payoutCountries().has(seller.country_code)) return null
  const d = seller.direct_pay
  const details = d?.enabled ? d.details?.trim() : ""
  if (details && details.length >= 8) return details
  // PayPal only: its link stands in for the details.
  return d?.enabled && d.paypal?.trim() ? `PayPal: paypal.me/${d.paypal.trim()}` : null
}

/** Can buyers check out at this shop (online with Paystack, or paying the seller directly)? */
export const acceptsOrders = (seller: Parameters<typeof paymentsBlocker>[0] & { direct_pay?: DirectPay | null }) =>
  paymentsBlocker(seller) === null || directPayDetails(seller) !== null

/** Which payment page this shop's buyers use (null: none online). */
export function paymentProvider(seller: Parameters<typeof paymentsBlocker>[0]): "paystack" | "flutterwave" | "stripe" | null {
  if (paymentsBlocker(seller)) return null
  if (usesStripe(seller.country_code)) return "stripe"
  return flutterwaveCurrency(seller.country_code) ? "flutterwave" : "paystack"
}

/** Why a store can't take payments right now, or null if it can. */
export function paymentsBlocker(seller: Pick<CheckoutSeller, "country_code" | "paystack_subaccount_code" | "verification_status"> & { suspended_at?: string | Date | null; flutterwave?: { subaccount_id?: string } | null; stripe?: SellerStripe | null }): string | null {
  // Paused by AQUENORA (moderation): no payments at all.
  if (seller.suspended_at) {
    return "This shop is unavailable right now."
  }
  // Diaspora shops: cards on Stripe, once the seller's Stripe account can take payments.
  if (usesStripe(seller.country_code)) {
    if (seller.verification_status !== "verified") return "This shop is finishing its verification. Check back soon."
    if (!seller.stripe?.account_id || !seller.stripe.charges_enabled) return "This shop hasn't set up payments yet."
    return null
  }
  // Outside Nigeria: Flutterwave (when it's switched on for the seller's country).
  if (flutterwaveCurrency(seller.country_code)) {
    if (seller.verification_status !== "verified") return "This shop is finishing its verification. Check back soon."
    if (!seller.flutterwave?.subaccount_id) return "This shop hasn't set up payments yet."
    return null
  }
  if (!paystackEnabled()) {
    return "Paying online isn't switched on yet."
  }
  if (!PAYSTACK_CURRENCY[seller.country_code] || !payoutCountries().has(seller.country_code)) {
    return "Paying online for this shop is coming soon."
  }
  // Only sellers AQUENORA has verified can take money (anti-scam).
  if (seller.verification_status !== "verified") {
    return "This shop is finishing its verification. Check back soon."
  }
  if (!seller.paystack_subaccount_code) {
    return "This shop hasn't set up payments yet."
  }
  return null
}

async function sellerByHandle(container: MedusaContainer, handle: string): Promise<CheckoutSeller> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "seller",
    fields: [
      "id",
      "name",
      "handle",
      "email",
      "country_code",
      "currency_code",
      "custom_domain",
      "category",
      "food_orders",
      "paystack_subaccount_code",
      "flutterwave",
      "stripe",
      "verification_status",
      "suspended_at",
      "direct_pay",
      "pickup",
      "sells_abroad",
      "shipping",
      "trial_ends_at",
      "pro_paid_until",
      ...PRODUCT_FIELDS,
    ],
    filters: { handle },
  })
  const seller = data[0] as unknown as CheckoutSeller | undefined
  if (!seller) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `No store at ${handle}`)
  }
  return seller
}

/** Paystack may only send buyers back to a store page: our own domains or the seller's domain. */
function allowedReturnUrl(url: string, seller: CheckoutSeller): boolean {
  let host: string
  try {
    host = new URL(url).hostname.toLowerCase()
  } catch {
    return false
  }
  const storeDomain = (process.env.STORE_DOMAIN || "").toLowerCase().replace(/^\.+|\.+$/g, "")
  if (storeDomain && (host === storeDomain || host.endsWith("." + storeDomain))) {
    return true
  }
  const own = seller.custom_domain?.toLowerCase()
  if (own && (host === own || host === `www.${own}`)) {
    return true
  }
  const origins = (process.env.STORE_CORS || "").split(",").map((o) => o.trim()).filter(Boolean)
  return origins.some((o) => {
    try {
      return new URL(o).hostname.toLowerCase() === host
    } catch {
      return false
    }
  })
}

export async function startCheckout(container: MedusaContainer, handle: string, body: CheckoutBody) {
  const seller = await sellerByHandle(container, handle)
  const blocker = paymentsBlocker(seller)
  const direct = blocker ? directPayDetails(seller) : null
  if (blocker && !direct) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, blocker)
  }
  if (body.fulfillment === "pickup" && !seller.pickup?.enabled) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This store doesn't offer pickup.")
  }
  if (!direct && !allowedReturnUrl(body.return_url, seller)) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid return address.")
  }

  const items = priceBag(seller, body.items)
  // A bag of downloads only needs no delivery; anything physical does.
  const allDigital = items.every((i) => i.digital)
  if (body.fulfillment === "digital" && !allDigital) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Some things in your bag need delivery. Choose delivery or pickup.")
  }
  // Downloads are delivered the moment they're paid, so they need an online payment.
  if (direct && items.some((i) => i.digital)) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Downloads can't be bought from this shop yet. Remove them from your bag to order the rest.")
  }
  const fulfillment: CheckoutData["fulfillment"] = allDigital ? "digital" : body.fulfillment
  // Food shops taking orders for a set time: the chosen day and slot (notice and daily limits checked).
  const foodSlot = seller.category === FOOD_CATEGORY && foodSettingsOf(seller.food_orders).enabled && fulfillment !== "digital"
    ? await checkFoodSlot(container, seller as never, items, body.food_slot)
    : undefined
  if (fulfillment === "delivery" && (!body.address || !body.city || !body.country)) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Enter your delivery address, city and country")
  }

  const itemsTotal = round2(items.reduce((a, i) => a + i.quantity * i.unit_price, 0))
  if (itemsTotal <= 0) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Your bag is empty.")
  }
  // A discount code comes off the items (never delivery), checked again here with the buyer's email.
  const discount = body.discount_code?.trim()
    ? (await applyDiscount(container, { seller_id: seller.id, code: body.discount_code, email: body.email, lines: discountLines(items), currency: seller.currency_code })).applied
    : undefined
  const itemsPaid = round2(itemsTotal - (discount?.amount ?? 0))
  if (itemsPaid <= 0) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "This code can't make your order free. Please contact the shop.")
  }
  const shipping = fulfillment === "delivery" ? chooseShipping(seller, body, items, !!direct) : undefined
  // The buyer pays for the items (after any discount), delivery, and AQUENORA's service fee on top.
  // The fee is on the items only (never delivery), so the shop gets its full price.
  // Paying the seller directly: AQUENORA takes no fee (the money never passes through us).
  const plan = await resolvePlan(container, seller)
  const rate = direct ? 0 : plan.commission_percent / 100
  const platformFee = round2(itemsPaid * rate)
  const amount = round2(itemsPaid + (shipping?.price ?? 0) + platformFee)
  const reference = newReference()

  const data: CheckoutData = {
    email: body.email.toLowerCase(),
    name: body.name,
    phone: body.phone,
    fulfillment,
    address: fulfillment === "delivery" ? body.address : undefined,
    city: fulfillment === "delivery" ? body.city : undefined,
    region: fulfillment === "delivery" ? body.region : undefined,
    postal_code: fulfillment === "delivery" ? body.postal_code : undefined,
    country: fulfillment === "delivery" ? body.country : undefined,
    shipping,
    display_currency: body.display_currency,
    marketing_opt_in: body.marketing_opt_in,
    ...(discount ? { discount } : {}),
    service_fee: platformFee,
    items,
    ...(foodSlot ? { food_slot: foodSlot } : {}),
  }
  if (direct) {
    return placeDirectOrder(container, { seller, data, reference, amount, details: direct })
  }
  const stripeOn = usesStripe(seller.country_code)
  const flwCurrency = stripeOn ? null : flutterwaveCurrency(seller.country_code)
  if (flwCurrency) data.provider = "flutterwave"
  if (stripeOn) {
    data.provider = "stripe"
    data.stripe = { account: seller.stripe!.account_id! }
  }
  const currency = flwCurrency ?? PAYSTACK_CURRENCY[seller.country_code]!
  const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)
  await sellers.createCheckouts({
    reference,
    seller_id: seller.id,
    currency_code: seller.currency_code,
    amount,
    platform_fee: platformFee,
    commission_rate: rate,
    data,
  })

  const callback = new URL(body.return_url)
  callback.searchParams.set("reference", reference)
  if (stripeOn) {
    const session = await createCheckoutSession({
      account: seller.stripe!.account_id!,
      reference,
      amount,
      currency: seller.currency_code,
      // AQUENORA's fee, plus a live courier's price (AQUENORA's Shipbubble wallet pays the courier).
      platform_fee: round2(platformFee + (shipping?.live ? shipping.price : 0)),
      title: `Order from ${seller.name}`,
      description: items.map((i) => `${i.title} x${i.quantity}`).join(", ") + (shipping ? ` + ${shipping.name}` : ""),
      email: data.email,
      success_url: callback.toString(),
      cancel_url: body.return_url,
    })
    const [saved] = await sellers.listCheckouts({ reference })
    await sellers.updateCheckouts({ id: saved.id, data: { ...data, stripe: { account: seller.stripe!.account_id!, session: session.id } } as never })
    return { reference, authorization_url: session.url, amount, currency_code: seller.currency_code }
  }
  if (flwCurrency) {
    const link = await initializeFlutterwave({
      tx_ref: reference,
      amount,
      currency: flwCurrency,
      redirect_url: callback.toString(),
      customer: { email: data.email, name: data.name, phonenumber: data.phone },
      subaccount_id: seller.flutterwave!.subaccount_id!,
      platform_fee: platformFee,
      title: seller.name,
      meta: { seller: seller.handle, fulfillment: data.fulfillment },
    })
    return { reference, authorization_url: link, amount, currency_code: seller.currency_code }
  }
  const page = await initializeTransaction({
    email: data.email,
    amount: toSubunit(amount),
    currency,
    reference,
    callback_url: callback.toString(),
    subaccount: seller.paystack_subaccount_code!,
    // AQUENORA's fee, plus a live courier's price (AQUENORA's Shipbubble wallet pays the courier).
    transaction_charge: toSubunit(platformFee + (shipping?.live ? shipping.price : 0)),
    metadata: {
      seller: seller.handle,
      fulfillment: data.fulfillment,
      // Shown on the Paystack dashboard.
      custom_fields: [
        { display_name: "Shop", variable_name: "shop", value: seller.name },
        { display_name: "Items", variable_name: "items", value: items.map((i) => `${i.title} x${i.quantity}`).join(", ") },
      ],
    },
  })
  return { reference, authorization_url: page.authorization_url, amount, currency_code: seller.currency_code }
}

/**
 * Pay the seller directly: the order is placed now (stock held) and marked "waiting for payment";
 * the buyer sees the seller's bank or mobile money details, and the seller marks it paid once the
 * money arrives (or cancels it). No Paystack, no AQUENORA fee.
 */
async function placeDirectOrder(
  container: MedusaContainer,
  input: { seller: CheckoutSeller; data: CheckoutData; reference: string; amount: number; details: string }
) {
  const { seller, data, reference, amount, details } = input
  const { result: order } = await createSellerOrderWorkflow(container).run({
    input: {
      seller_id: seller.id,
      email: data.email,
      customer_name: data.name,
      phone: data.phone,
      address: data.address,
      city: data.city,
      region: data.region,
      postal_code: data.postal_code,
      country: data.country,
      shipping: data.shipping,
      display_currency: data.display_currency,
      marketing_opt_in: data.marketing_opt_in,
      fulfillment: data.fulfillment,
      discount: data.discount,
      food_slot: data.food_slot,
      items: data.items.map((i) => ({
        product_id: i.product_id,
        quantity: i.quantity,
        unit_price: i.unit_price,
        title: i.title,
        options: i.options,
        first_choice: i.first_choice,
        note: i.note,
      })),
      reduce_stock: true,
      direct_pay: { reference },
    },
  })
  if (data.discount) {
    const sales = round2(data.items.reduce((a, i) => a + i.quantity * i.unit_price, 0) - data.discount.amount)
    await recordDiscountUse(container, { seller_id: seller.id, code: data.discount.code, amount: data.discount.amount, sales, email: data.email, source: "order", source_id: order.id }).catch(() => undefined)
  }
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: rows } = await query.graph({ entity: "seller", fields: ["design", "pro_paid_until"], filters: { id: seller.id } })
  const extra = rows[0] as { design?: unknown; pro_paid_until?: string | Date | null } | undefined
  await emailBuyer(container, { seller: { name: seller.name, handle: seller.handle, design: extra?.design, pro_paid_until: extra?.pro_paid_until }, data, order, currency: seller.currency_code, payDirect: { details, amount, paypal: paypalLink(seller.direct_pay, amount, seller.currency_code) } })
  await pushToSeller(container, seller.id, {
    title: `New order #${order.display_id}: waiting for payment`,
    body: `${data.name.split(/\s+/)[0]} will pay you ${money(amount, seller.currency_code)} directly for ${data.items.map((i) => `${i.quantity} × ${i.title}`).join(", ")}. Mark it paid once the money arrives.`.slice(0, 180),
    tab: "orders",
  })
  await checkLowStock(container, seller.id, data.items.map((i) => i.product_id))
  return {
    reference,
    direct: true as const,
    pay_to: details,
    // Sellers abroad with PayPal: a "Pay with PayPal" link for the exact amount.
    paypal_url: paypalLink(seller.direct_pay, amount, seller.currency_code),
    order: { id: order.id, display_id: order.display_id },
    track_token: trackToken(order.id),
    amount,
    currency_code: seller.currency_code,
  }
}

/** The bag priced from the seller's own products, with stock checked. */
function priceBag(seller: CheckoutSeller, bodyItems: { product_id: string; quantity: number; choices?: string[]; note?: string }[]): CheckoutData["items"] {
  // Prices and stock come from the server, never from the buyer's browser.
  const products = new Map((seller.products ?? []).filter(Boolean).map((p) => {
    const sp = toSellerProduct(p)
    return [sp.id, sp]
  }))
  // Same product with the same choices and note = one line.
  const lines = new Map<string, { product_id: string; quantity: number; choices?: string[]; note?: string }>()
  for (const i of bodyItems) {
    const note = i.note?.trim() || undefined
    const key = JSON.stringify([i.product_id, (i.choices ?? []).map((c) => c.trim().toLowerCase()), note ?? ""])
    const line = lines.get(key)
    if (line) line.quantity += i.quantity
    else lines.set(key, { product_id: i.product_id, quantity: i.quantity, choices: i.choices, note })
  }
  const items: CheckoutData["items"] = []
  // Stock is checked across lines: two lengths of one wig share its stock unless each length has its own.
  const wanted = new Map<string, number>()
  for (const line of lines.values()) {
    const p = products.get(line.product_id)
    if (!p || p.status !== "published" || p.hidden) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Something in your bag is no longer for sale. Please remove it and try again.")
    }
    const raw = (seller.products ?? []).find((x) => (x as { id?: string } | null)?.id === p.id) as { metadata?: Record<string, unknown> | null }
    const metadata = raw?.metadata ?? null
    const priced = priceWithChoices({ title: p.title, price: p.price, metadata }, line.choices)
    const left = availableStock({ stock: p.stock, metadata }, priced.first_choice)
    const stockKey = `${p.id}:${p.options?.stock_per_choice ? priced.first_choice : ""}`
    const total = (wanted.get(stockKey) ?? 0) + line.quantity
    wanted.set(stockKey, total)
    if (total > left) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        left > 0 ? `Only ${left} left of ${priced.title}.` : `${priced.title} is sold out.`
      )
    }
    items.push({
      product_id: p.id,
      title: priced.title,
      quantity: line.quantity,
      unit_price: priced.unit_price,
      ...(priced.options.length ? { options: priced.options, first_choice: priced.first_choice } : {}),
      // Notes only for products that ask for them.
      ...(line.note && notePrompt(metadata) ? { note: line.note } : {}),
      ...(madeToOrderDays(metadata) ? { made_to_order_days: madeToOrderDays(metadata) } : {}),
      ...(digitalOf(metadata) ? { digital: true } : {}),
    })
  }
  return items
}

/** Lines for a discount code: one per product (so "chosen products" codes match). */
const discountLines = (items: CheckoutData["items"]) => items.map((i) => ({ id: i.product_id, total: round2(i.quantity * i.unit_price) }))

/** "Apply" on the checkout page: the money off for this bag, or why the code doesn't work. */
export async function previewBagDiscount(container: MedusaContainer, handle: string, input: { code: string; email?: string; items: { product_id: string; quantity: number; choices?: string[] }[] }) {
  const seller = await sellerByHandle(container, handle)
  if (seller.suspended_at) throw new MedusaError(MedusaError.Types.NOT_FOUND, `No store at ${handle}`)
  const items = priceBag(seller, input.items)
  const { discount, applied } = await applyDiscount(container, { seller_id: seller.id, code: input.code, email: input.email, lines: discountLines(items), currency: seller.currency_code })
  return { code: applied.code, amount: applied.amount, kind: discount.kind, value: Number(discount.value), currency_code: seller.currency_code }
}

/**
 * The delivery option for this buyer's country. A shop with no delivery options arranges
 * delivery with the buyer in its own country only.
 */
function chooseShipping(seller: CheckoutSeller, body: CheckoutBody, items: CheckoutData["items"], direct: boolean): CheckoutData["shipping"] {
  const country = body.country!
  const where = WORLD_BY_CODE.get(country)
  if (!where) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose your country from the list.")
  }
  const home = homeCountry(seller)
  if (country !== home && seller.sells_abroad === false) {
    const homeName = home ? WORLD_BY_CODE.get(home)?.name : null
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, homeName ? `This shop only delivers within ${homeName}.` : "This shop doesn't deliver abroad.")
  }
  if (seller.shipping?.excluded?.includes(country)) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `This shop doesn't deliver to ${where.name} yet.`)
  }
  // A live courier price the buyer chose: it must be ours, for this shop, this bag and this country.
  if (body.shipping_quote) {
    const q = readQuote(body.shipping_quote)
    if (!q || direct || !liveOn(seller) || q.h !== seller.handle || q.cc !== country || q.bag !== bagKey(items.filter((i) => !i.digital))) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Those delivery prices have changed. Please get delivery prices again.")
    }
    const kg = weighBag(seller, items)
    return {
      id: "live",
      carrier: "other",
      name: q.n,
      price: q.p,
      days: q.d,
      ...(kg > 0 ? { weight_kg: kg } : {}),
      live: { request_token: q.rt, courier_id: q.c, service_code: q.s },
    }
  }
  if (!(seller.shipping?.options ?? []).length && country === home) {
    return undefined
  }
  if (!optionsFor(seller, country).length) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `This shop doesn't deliver to ${where.name} yet.`)
  }
  // Prices by weight (the seller's own agent's rates) use the bag's weight, worked out here, never sent by the buyer.
  const kg = weighBag(seller, items)
  const options = pricedOptionsFor(seller, country, kg)
  if (!options.length) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `This order is too heavy for the shop's delivery to ${where.name}. Contact the shop, or order fewer items.`)
  }
  const chosen = options.find((o) => o.id === body.shipping_option_id)
  if (!chosen) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose a delivery option.")
  }
  return { id: chosen.id, carrier: chosen.carrier, name: chosen.name, price: chosen.price, days: chosen.days, ...(kg > 0 ? { weight_kg: kg } : {}) }
}

/** Live courier prices are on for this shop (Nigeria, paid online through Paystack). */
function liveOn(seller: CheckoutSeller): boolean {
  return (
    !!seller.shipping?.live?.enabled &&
    shipbubbleEnabled() &&
    LIVE_ORIGINS.has(homeCountry(seller) ?? "") &&
    !!seller.shipping.from?.address &&
    paymentsBlocker(seller) === null
  )
}

export const liveShippingOn = (seller: Parameters<typeof liveOn>[0]) => liveOn(seller)

/**
 * "Get delivery prices" at checkout: couriers' live prices (Shipbubble) for this bag from the shop's
 * ship-from address to the buyer's address. Each comes with a signed quote the buyer sends with checkout.
 */
export async function liveShippingQuotes(
  container: MedusaContainer,
  handle: string,
  input: { name: string; email: string; phone: string; address: string; city: string; region?: string; country: string; items: { product_id: string; quantity: number; choices?: string[] }[] }
) {
  const seller = await sellerByHandle(container, handle)
  if (seller.suspended_at || !liveOn(seller)) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This shop doesn't have live delivery prices.")
  }
  const where = WORLD_BY_CODE.get(input.country)
  if (!where) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose your country from the list.")
  const home = homeCountry(seller)
  if (seller.shipping?.excluded?.includes(input.country) || (input.country !== home && seller.sells_abroad === false)) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `This shop doesn't deliver to ${where.name}.`)
  }
  const items = priceBag(seller, input.items).filter((i) => !i.digital)
  if (!items.length) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Nothing in your bag needs delivery.")

  const meta = productMeta(seller)
  const usual = seller.shipping?.parcel ?? null
  const parcels = items.map((i) => readParcel(meta.get(i.product_id)?.parcel) ?? usual)
  // The biggest box in the bag (Shipbubble prices by weight and box size).
  const box = parcels.reduce<{ length: number; width: number; height: number }>(
    (b, p) => (p && p.length_cm * p.width_cm * p.height_cm > b.length * b.width * b.height ? { length: p.length_cm, width: p.width_cm, height: p.height_cm } : b),
    { length: 10, width: 10, height: 5 }
  )
  const from = seller.shipping!.from!
  const place = (parts: (string | undefined | null)[]) => parts.map((p) => p?.trim()).filter(Boolean).join(", ")
  const [sender, receiver] = await Promise.all([
    addressCode({
      name: from.name || seller.name,
      email: seller.email,
      phone: from.phone,
      address: place([from.address, from.city, from.region, WORLD_BY_CODE.get(from.country)?.name]),
    }),
    addressCode({
      name: input.name,
      email: input.email,
      phone: input.phone,
      address: place([input.address, input.city, input.region, where.name]),
    }),
  ])
  const firstMeta = meta.get(items[0].product_id)
  const category = await categoryFor(productCategory(firstMeta).category)
  const { request_token, rates } = await fetchRates({
    sender_address_code: sender,
    reciever_address_code: receiver,
    category_id: category,
    items: items.map((i, n) => ({
      name: i.title,
      description: i.options?.map((o) => o.value).join(", ") || i.title,
      unit_weight: parcels[n]?.weight_kg ?? 0.5,
      unit_amount: i.unit_price,
      quantity: i.quantity,
    })),
    dimension: box,
  })
  const bag = bagKey(items)
  // A quote is good for 2 hours (couriers' prices change; Shipbubble keeps the booking open 7 days).
  const exp = Date.now() + 2 * 3600_000
  const quotes = rates
    .filter((r) => r.currency === seller.currency_code.toLowerCase())
    .sort((a, b) => a.price - b.price)
    .slice(0, 8)
    .map((r) => ({
      name: r.courier_name,
      price: r.price,
      days: r.delivery_eta,
      quote: signQuote({ h: seller.handle, bag, cc: input.country, rt: request_token, c: r.courier_id, s: r.service_code, n: r.courier_name, p: r.price, d: r.delivery_eta, exp }),
    }))
  return { quotes, currency_code: seller.currency_code }
}

function productMeta(seller: CheckoutSeller): Map<string, Record<string, unknown> | null> {
  return new Map((seller.products ?? []).filter(Boolean).map((p) => {
    const raw = p as unknown as { id: string; metadata?: Record<string, unknown> | null }
    return [raw.id, raw.metadata ?? null]
  }))
}

/** The bag's weight: each product's own parcel weight, or the shop's usual parcel. */
function weighBag(seller: CheckoutSeller, items: CheckoutData["items"]): number {
  const meta = productMeta(seller)
  return bagWeight(
    items.map((i) => ({ quantity: i.quantity, digital: i.digital, weight_kg: readParcel(meta.get(i.product_id)?.parcel)?.weight_kg ?? null })),
    seller.shipping?.parcel?.weight_kg ?? null
  )
}

export type ConfirmResult =
  | { status: "paid"; order: { id: string; display_id: number }; checkout: CheckoutSummary; track_token: string }
  | { status: "pending" | "failed"; message: string; checkout: CheckoutSummary | null }

type CheckoutSummary = {
  reference: string
  seller_handle?: string
  amount: number
  currency_code: string
  fulfillment: CheckoutData["fulfillment"]
  items: CheckoutData["items"]
  shipping?: CheckoutData["shipping"]
  discount?: AppliedDiscount
  service_fee?: number
}

/**
 * Confirms a Paystack payment and creates its order once. Safe to call many times, from the
 * return page and from webhooks: a lock per reference plus the checkout's status stop doubles.
 */
export async function confirmPayment(container: MedusaContainer, reference: string): Promise<ConfirmResult> {
  const locking = container.resolve(Modules.LOCKING)
  return locking.execute(`paystack:${reference}`, () => confirmLocked(container, reference), { timeout: 30 })
}

async function confirmLocked(container: MedusaContainer, reference: string): Promise<ConfirmResult> {
  const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)
  const [checkout] = await sellers.listCheckouts({ reference })
  if (!checkout) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "We couldn't find that payment.")
  }
  const data = checkout.data as unknown as CheckoutData
  const amount = Number(checkout.amount)
  const summary: CheckoutSummary = {
    reference,
    amount,
    currency_code: checkout.currency_code,
    fulfillment: data.fulfillment,
    items: data.items,
    shipping: data.shipping,
    ...(data.discount ? { discount: data.discount } : {}),
    ...(data.service_fee ? { service_fee: data.service_fee } : {}),
  }

  if (checkout.status === "paid" && checkout.order_id) {
    return { status: "paid", order: await orderRef(container, checkout.order_id), checkout: summary, track_token: trackToken(checkout.order_id) }
  }

  const tx = await verifyAny(data.provider, reference, data.stripe)
  if (tx.status !== "success") {
    const pending = tx.status === "pending"
    return {
      status: pending ? "pending" : "failed",
      message: pending ? "Your payment hasn't gone through yet." : "Your payment didn't go through. You haven't been charged.",
      checkout: summary,
    }
  }
  // The amount and currency must match what we asked for.
  if (tx.amount !== toSubunit(amount) || tx.currency.toLowerCase() !== currencyFor(checkout.currency_code)) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "This payment doesn't match the order. Please contact the shop.")
  }

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: rows } = await query.graph({
    entity: "seller",
    fields: ["id", "name", "handle", "country_code", "design", "pro_paid_until"],
    filters: { id: checkout.seller_id },
  })
  const seller = rows[0] as unknown as { id: string; name: string; handle: string; country_code: string; design?: unknown; pro_paid_until?: string | Date | null }
  summary.seller_handle = seller.handle
  const cardCountry = tx.authorization?.country_code?.toUpperCase()
  const international = !!cardCountry && seller.country_code !== "DI" && cardCountry !== seller.country_code

  const { result: order } = await createSellerOrderWorkflow(container).run({
    input: {
      seller_id: checkout.seller_id,
      email: data.email,
      customer_name: data.name,
      phone: data.phone,
      address: data.address,
      city: data.city,
      region: data.region,
      postal_code: data.postal_code,
      country: data.country,
      shipping: data.shipping,
      display_currency: data.display_currency,
      international,
      marketing_opt_in: data.marketing_opt_in,
      fulfillment: data.fulfillment,
      discount: data.discount,
      food_slot: data.food_slot,
      items: data.items.map((i) => ({
        product_id: i.product_id,
        quantity: i.quantity,
        unit_price: i.unit_price,
        title: i.title,
        options: i.options,
        first_choice: i.first_choice,
        note: i.note,
      })),
      reduce_stock: true,
      payment: {
        reference,
        fee: tx.fees == null ? null : fromSubunit(tx.fees),
        platform_fee: Number(checkout.platform_fee),
        commission_rate: checkout.commission_rate,
        fee_on_top: data.service_fee != null,
      },
    },
  })
  await sellers.updateCheckouts({ id: checkout.id, status: "paid", order_id: order.id })
  if (data.discount) {
    const sales = round2(data.items.reduce((a, i) => a + i.quantity * i.unit_price, 0) - data.discount.amount)
    await recordDiscountUse(container, { seller_id: seller.id, code: data.discount.code, amount: data.discount.amount, sales, email: data.email, source: "order", source_id: order.id }).catch(() => undefined)
  }
  // Downloads only: it's delivered the moment it's paid, so the buyer is asked for a review later.
  if (data.fulfillment === "digital") {
    await requestOrderReviewWorkflow(container).run({ input: { seller_id: seller.id, order_id: order.id, status: "delivered" } }).catch(() => undefined)
  }
  await emailBuyer(container, { seller, data, order, currency: checkout.currency_code })
  // The seller's iPhone: "New order".
  await pushToSeller(container, seller.id, {
    title: `New order #${order.display_id} 🎉`,
    body: `${data.name.split(/\s+/)[0]} paid ${money(Number(checkout.amount), checkout.currency_code)} for ${data.items.map((i) => `${i.quantity} × ${i.title}`).join(", ")}`.slice(0, 180),
    tab: "orders",
  })
  // "Running low": products this sale took down to their "warn me at" number.
  await checkLowStock(container, seller.id, data.items.map((i) => i.product_id))
  // Invited sellers: their first sale gives them and their inviter a free Pro month (once).
  await settleReferrals(container).catch(() => undefined)
  return { status: "paid", order: { id: order.id, display_id: order.display_id }, checkout: summary, track_token: trackToken(order.id) }
}

/**
 * One answer for both payment pages: status "success" | "pending" | "failed", the amount in subunits,
 * the currency, the provider's fee (subunits) and the paying card's country.
 */
export async function verifyAny(provider: "flutterwave" | "stripe" | undefined, reference: string, stripe?: { account: string; session?: string }): Promise<{ status: "success" | "pending" | "failed"; amount: number; currency: string; fees: number | null; authorization?: { country_code?: string | null } }> {
  if (provider === "stripe") {
    if (!stripe?.session) return { status: "pending", amount: 0, currency: "", fees: null }
    const s = await retrieveSession(stripe.account, stripe.session)
    if (s.client_reference_id && s.client_reference_id !== reference) return { status: "failed", amount: 0, currency: "", fees: null }
    const status = s.payment_status === "paid" ? "success" : s.status === "expired" ? "failed" : "pending"
    return { status, amount: s.amount_total, currency: s.currency, fees: null, authorization: { country_code: null } }
  }
  if (provider === "flutterwave") {
    const t = await verifyFlutterwave(reference).catch((e: Error) => {
      // Not found yet = the buyer hasn't finished paying.
      if (/no transaction|not found/i.test(e.message)) return null
      throw e
    })
    if (!t) return { status: "pending", amount: 0, currency: "", fees: null }
    const status = t.status === "successful" ? "success" : t.status === "failed" || t.status === "cancelled" ? "failed" : "pending"
    return { status, amount: toSubunit(Number(t.amount)), currency: t.currency, fees: t.app_fee == null ? null : toSubunit(Number(t.app_fee)), authorization: { country_code: null } }
  }
  const t: PaystackTransaction = await verifyTransaction(reference)
  const status = t.status === "success" ? "success" : ["ongoing", "pending", "processing", "queued", "abandoned"].includes(t.status) ? "pending" : "failed"
  return { status, amount: t.amount, currency: t.currency, fees: t.fees, authorization: t.authorization }
}

/** Seller currency codes are lowercase Medusa codes ("ngn"); Paystack's are upper case. */
const currencyFor = (code: string) => code.toLowerCase()

async function orderRef(container: MedusaContainer, id: string) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "order", fields: ["id", "display_id"], filters: { id } })
  const o = data[0] as unknown as { id: string; display_id: number }
  return { id: o.id, display_id: o.display_id }
}

/** "Order confirmed" email with the tracking link. A failed email never undoes the order. */
async function emailBuyer(
  container: MedusaContainer,
  input: { seller: { name: string; handle: string; design?: unknown; pro_paid_until?: string | Date | null }; data: CheckoutData; order: { id: string; display_id: number }; currency: string; payDirect?: { details: string; amount: number; paypal?: string | null } }
) {
  try {
    const days = Math.max(0, ...input.data.items.map((i) => i.made_to_order_days ?? 0))
    const email = renderOrderConfirmation({
      shopName: input.seller.name,
      buyerName: input.data.name,
      orderNo: input.order.display_id,
      currency: input.currency,
      items: input.data.items,
      shipping: input.data.shipping ?? null,
      discount: input.data.discount ?? null,
      serviceFee: input.data.service_fee ?? null,
      pickup: input.data.fulfillment === "pickup",
      madeToOrderDays: days || null,
      trackUrl: trackUrl(input.seller.handle, input.order.id),
      downloads: input.data.items.some((i) => i.digital),
      digitalOnly: input.data.fulfillment === "digital",
      whatsapp: (input.seller.design as { social?: { whatsapp?: string } } | null | undefined)?.social?.whatsapp || null,
      payDirect: input.payDirect ?? null,
      foodSlot: input.data.food_slot ?? null,
      sell: sellFor(input.seller, false),
    })
    await container.resolve(Modules.NOTIFICATION).createNotifications({
      to: input.data.email,
      channel: "email",
      template: "aquenora-order-confirmed",
      from: ordersFrom(),
      data: { ...email, reply_to: supportEmail() },
    })
  } catch (e) {
    container.resolve(ContainerRegistrationKeys.LOGGER).warn(`Order confirmation email failed for ${input.order.id}: ${(e as Error).message}`)
  }
}

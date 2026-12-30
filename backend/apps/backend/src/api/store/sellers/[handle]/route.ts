import { FOOD_CATEGORY, foodSettingsOf } from "../../../../lib/food-orders"
import { topSellerIds } from "../../../../lib/top-seller"
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { directPayDetails, liveShippingOn, paymentProvider, paymentsBlocker } from "../../../../lib/checkout"
import { homeCountry, type Shipping } from "../../../../modules/seller/shipping"
import { resolvePlan } from "../../../../lib/plans"
import { SELLER_MODULE } from "../../../../modules/seller"
import type SellerModuleService from "../../../../modules/seller/service"
import { newestFirst, PRODUCT_FIELDS, toSellerProduct } from "../../../sellers/fields"
import { summarize } from "../../../../lib/reviews"

/**
 * GET /store/sellers/:handle
 * Public data for a seller's storefront (adirehouse.aquenora.com): shop name, look and published products.
 * Like all /store routes, it needs an x-publishable-api-key header.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "seller",
    fields: [
      "id",
      "name",
      "handle",
      "category",
      "country_code",
      "city",
      "size_guide",
      "rate_card",
      "currency_code",
      "sells_abroad",
      "theme",
      "accent",
      "font",
      "announcement",
      "design",
      "pickup",
      "paystack_subaccount_code",
      "flutterwave",
      "stripe",
      "verification_status",
      "suspended_at",
      "direct_pay",
      "food_orders",
      "collections",
      "returns_policy",
      "booking_settings",
      "shipping",
      "trial_ends_at",
      "pro_paid_until",
      "custom_domain",
      "domain_verified_at",
      ...PRODUCT_FIELDS,
    ],
    filters: { handle: req.params.handle },
  })

  const seller = data[0]
  if (!seller) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `No store at ${req.params.handle}.aquenora.com`)
  }

  const { products, trial_ends_at, pro_paid_until, custom_domain, domain_verified_at, paystack_subaccount_code, flutterwave, stripe, verification_status, suspended_at, shipping, booking_settings, direct_pay, food_orders, ...store } = seller as typeof seller & {
    direct_pay?: { enabled?: boolean; details?: string } | null
    food_orders?: unknown
    custom_domain?: string | null
    domain_verified_at?: string | Date | null
    booking_settings?: { enabled?: boolean } | null
    suspended_at?: string | Date | null
    trial_ends_at?: string | null
    pro_paid_until?: string | null
    paystack_subaccount_code?: string | null
    flutterwave?: { subaccount_id?: string } | null
    stripe?: { account_id?: string; charges_enabled?: boolean } | null
    verification_status?: string | null
    shipping?: Shipping | null
  }
  // A store AQUENORA has paused looks like no store at all to buyers.
  if (suspended_at) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `No store at ${req.params.handle}.aquenora.com`)
  }
  // Star rating shown under the shop name (posted reviews only).
  const ratings = await req.scope
    .resolve<SellerModuleService>(SELLER_MODULE)
    .listReviews({ seller_id: (store as unknown as { id: string }).id, status: "posted" }, { select: ["rating"], take: 5000 })
  const rating = summarize(ratings as { rating: number | null }[])
  const plan = await resolvePlan(req.scope, { trial_ends_at, pro_paid_until })
  const pickup = (store as unknown as { pickup?: { enabled?: boolean } | null }).pickup
  const payDirect = directPayDetails({ country_code: store.country_code, verification_status, direct_pay })
  res.json({
    store: {
      ...store,
      // Only shown to buyers when the seller has turned pickup on.
      pickup: pickup?.enabled ? pickup : null,
      show_badge: plan.show_badge,
      // The seller's own domain, when it's connected and their plan includes it (www.adirehouse.com).
      // Store pages tell Google this is the shop's main address.
      domain: custom_domain && domain_verified_at && plan.features.custom_domain ? `www.${custom_domain}` : null,
      // AQUENORA's service fee, added on top of the items at checkout (the shop gets its full price).
      service_fee_percent: plan.commission_percent,
      rating: { average: rating.average, count: rating.count },
      // Top Seller badge (verified, lots of sales and bookings, happy customers).
      top_seller: (await topSellerIds(req.scope)).has((store as unknown as { id: string }).id),
      // Whether the Checkout button works (Paystack on, and the seller has connected a bank account).
      // Delivery options buyers can choose (the seller's ship-from address stays private).
      shipping: {
        ships_from: homeCountry({ country_code: store.country_code, shipping }),
        options: shipping?.options ?? [],
        excluded: shipping?.excluded ?? [],
        cutoff: shipping?.cutoff ?? null,
        // The shop's usual parcel weight, for products without their own (prices by weight).
        parcel_kg: shipping?.parcel?.weight_kg ?? null,
        // Live courier prices: the checkout offers "Get delivery prices" for the buyer's address.
        live: liveShippingOn({ ...(store as unknown as { handle: string; country_code: string }), shipping, paystack_subaccount_code, verification_status, suspended_at } as Parameters<typeof liveShippingOn>[0]),
      },
      accepts_payments: paymentsBlocker({ country_code: store.country_code, paystack_subaccount_code, flutterwave, stripe, verification_status }) === null || !!payDirect,
      // Outside the payout countries: buyers pay the shop directly (details are shown after the order is placed).
      // Which payment page buyers go to ("paystack" in Nigeria, "flutterwave" elsewhere).
      // Food shops: customers order for a day and time, and can ask for a catering quote.
      food_orders: store.category === FOOD_CATEGORY && foodSettingsOf(food_orders).enabled ? { enabled: true, catering: foodSettingsOf(food_orders).catering } : null,
      payment_provider: paymentProvider({ country_code: store.country_code, paystack_subaccount_code, flutterwave, stripe, verification_status }),
      pay_direct: !!payDirect && paymentsBlocker({ country_code: store.country_code, paystack_subaccount_code, flutterwave, stripe, verification_status }) !== null,
      verified: verification_status === "verified",
      // Service providers: the store shows "Book an appointment" (details from /store/sellers/:handle/booking).
      bookings: !!booking_settings?.enabled && (await req.scope.resolve<SellerModuleService>(SELLER_MODULE).listBookingServices({ seller_id: store.id, active: true }, { take: 1, select: ["id"] })).length > 0,
    },
    products: newestFirst(
      (products ?? [])
        .filter(Boolean)
        .map((p) => toSellerProduct(p))
        .filter((p) => p.status === "published" && !p.hidden)
    ),
  })
}

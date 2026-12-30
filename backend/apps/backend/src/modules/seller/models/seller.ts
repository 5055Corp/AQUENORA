import { model } from "@medusajs/framework/utils"

/**
 * A seller's store on AQUENORA. One seller = one shop at <handle>.aquenora.com.
 * The seller's login lives in the auth module and points here through
 * `app_metadata.seller_id` (actor type "seller").
 */
const Seller = model.define("seller", {
  id: model.id({ prefix: "sel" }).primaryKey(),
  email: model.text(),
  name: model.text().searchable(),
  handle: model.text().unique(),
  category: model.text().default("Fashion & clothing"),
  // NG, GH, ZA, CI, SN, or DI for a diaspora seller abroad
  country_code: model.enum(["NG", "GH", "ZA", "CI", "SN", "KE", "UG", "TZ", "RW", "CM", "ZM", "MW", "DI"]).default("NG"),
  // City or town, e.g. "Ibadan" (shown as "Ibadan, Nigeria").
  city: model.text().nullable(),
  currency_code: model.text().default("ngn"),
  sells_abroad: model.boolean().default(true),
  // The seller's Paystack subaccount: sales settle to their bank, minus AQUENORA's commission and
  // Paystack's fee (see lib/paystack.ts). Set by POST /sellers/me/payouts.
  paystack_subaccount_code: model.text().nullable(),
  /** Sellers outside Nigeria: their Flutterwave subaccount { id, subaccount_id }. */
  flutterwave: model.json().nullable(),
  // Diaspora sellers: their Stripe connected account ({ account_id, charges_enabled, details_submitted }).
  stripe: model.json().nullable(),
  /** Food orders: order for a day and time (see lib/food-orders.ts). */
  food_orders: model.json().nullable(),
  // What the seller sees about their payout account: { bank_name, bank_code, account_last4, account_name }.
  payout: model.json().nullable(),
  theme: model.enum(["harmattan", "lagos", "savanna"]).default("harmattan"),
  accent: model.enum(["terracotta", "leaf", "indigo", "hibiscus"]).default("terracotta"),
  font: model.enum(["classic", "modern", "friendly"]).default("classic"),
  announcement: model.text().nullable(),
  // Full store design (colours, fonts, layout, banner, about, social links); see design.ts.
  // When empty, the store uses theme/accent/font/announcement above.
  design: model.json().nullable(),
  // In-store pickup: address, area, opening hours per day, instructions (see pickup.ts).
  pickup: model.json().nullable(),
  // Size guide table shown next to Size on product pages: { unit, columns, rows, note }.
  size_guide: model.json().nullable(),
  // Rate card: up to 3 images (price list / packages), shown on the store and booking page.
  rate_card: model.json().nullable(),
  /** Outside the Paystack payout countries: how buyers pay the seller themselves ({ enabled, details }). */
  direct_pay: model.json().nullable(),
  // "Add your first product" reminders sent while the shop is empty: { sent: [{ step, at }] }.
  nudges: model.json().nullable(),
  // Ship-from address and delivery options (DHL, FedEx, UPS... with the seller's flat rates); see shipping.ts.
  shipping: model.json().nullable(),
  onboarding_completed: model.boolean().default(false),
  // ---- verification (anti-scam), reviewed by hand in the admin (Seller verification page) ----
  // Only verified sellers can take payments. Sellers who joined before verification existed are verified.
  verification_status: model.enum(["unverified", "pending", "verified", "rejected"]).default("unverified"),
  // { type: "registered" | "individual", business_name, cac_number, id_type, socials: { instagram, tiktok, facebook },
  //   submitted_at, reviewed_at, reject_reason }
  verification: model.json().nullable(),
  verified_at: model.dateTime().nullable(),
  // Shown in AQUENORA's shopping search (the seller can turn this off in Settings).
  marketplace_listed: model.boolean().default(true),
  // Products sent to Google Shopping's free listings (lib/google-shopping.ts); the seller can turn this off.
  google_shopping: model.boolean().default(true),
  // The shop's returns and refund rules in the seller's words, shown on its store (null = AQUENORA's default text).
  returns_policy: model.text().nullable(),
  // ---- plan ----
  // Pro is active while either date is in the future. A trial keeps the "Powered by AQUENORA" badge.
  trial_ends_at: model.dateTime().nullable(),
  pro_paid_until: model.dateTime().nullable(),
  // Pro by card (see lib/pro-billing.ts): the saved Paystack card and renewal state.
  // { authorization_code, signature, email, brand, last4, exp_month, exp_year, auto_renew,
  //   failures, last_error, last_attempt_at }
  pro_billing: model.json().nullable(),
  // Collections inside the store ("Wigs", "Bundles"...), in the seller's order: [{ id, name }].
  // Products list the ids they belong to in metadata.collections.
  collections: model.json().nullable(),
  // ---- moderation ----
  // A suspended store is hidden everywhere and can't take payments (AQUENORA admin decision).
  suspended_at: model.dateTime().nullable(),
  suspend_reason: model.text().nullable(),
  // ---- sign-in safety ----
  // Devices this seller has confirmed with an emailed code: [{ hash, at }] (newest last, at most 10).
  trusted_devices: model.json().nullable(),
  // The latest emailed code: { hash, device, expires_at, attempts, sends: [iso...] }.
  device_code: model.json().nullable(),
  // iPhones to send push notifications to: [{ token, at }] (newest last, at most 5).
  push_tokens: model.json().nullable(),
  // ---- bookings (service providers) ----
  // { enabled, timezone, address, hours: { mon: [{ from: "09:00", to: "18:00" }], ... }, buffer_min,
  //   min_notice_min, days_ahead, cancel_hours, calendar_key } (see lib/bookings.ts)
  booking_settings: model.json().nullable(),
  // The "Appointment booked" email the seller can edit: { subject, message } with {placeholders}.
  booking_email: model.json().nullable(),
  // ---- email blasts: free allowance per month, then paid extras ----
  // { month: "2026-11", sent: 40 }
  email_usage: model.json().nullable(),
  email_credits: model.number().default(0),
  // ---- product suggestions from a photo (AI): allowance per month and per day ----
  // { month: "2026-12", used: 4, day: "2026-12-27", day_used: 2 }
  photo_ai_usage: model.json().nullable(),
  // ---- referrals ----
  // The seller who invited this one (their id), and when both got their free Pro month.
  referred_by: model.text().nullable(),
  referral_rewarded_at: model.dateTime().nullable(),
  // Free Pro months given to this seller as an inviter (one for every 3 invited shops that went live).
  referral_bonus_months: model.number().default(0),
  // ---- weekly "How your shop did" email (lib/weekly-report.ts) ----
  // The seller turned it off (Business → Settings, or the link in the email).
  weekly_report_off: model.boolean().default(false),
  // What the Monday job remembers: { last_week, last_tip, quiet_weeks, sent_at }.
  weekly_report: model.json().nullable(),
  // ---- low stock alerts (lib/low-stock.ts) ----
  // The seller turned the "Running low" emails off (Settings); pushes still come.
  low_stock_email_off: model.boolean().default(false),
  // ---- own domain (Pro) ----
  custom_domain: model.text().nullable(),
  domain_verified_at: model.dateTime().nullable(),
})

export default Seller

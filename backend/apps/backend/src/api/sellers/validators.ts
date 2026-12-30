import { FoodSettingsSchema } from "../../lib/food-orders"
import { MedusaError } from "@medusajs/framework/utils"
import { isOwnFileUrl } from "../../lib/files"
import { z } from "@medusajs/framework/zod"
import { SELLER_COUNTRIES } from "../../modules/seller/currency"
import { StoreDesignSchema } from "../../modules/seller/design"
import { productOptionFields } from "../../lib/product-options"
import { BookingEmailSchema, BookingSettingsSchema } from "../../lib/bookings"
import { PickupSchema } from "../../modules/seller/pickup"
import { ShippingSchema } from "../../modules/seller/shipping"
import { TrackingSchema } from "../../lib/parcel"

/** The shop's rate card: up to 3 images. */
export const RateCardSchema = z
  .array(z.string().url().max(600))
  .max(3, "A rate card can have up to 3 pictures.")
  .refine((urls) => urls.every(isOwnFileUrl), "Upload pictures through AQUENORA first.")

const shopName = z.string().trim().min(1, "Shop name is required").max(80)
const handle = z
  .string()
  .trim()
  .min(2)
  .max(40)
  .regex(/^[a-zA-Z0-9-]+$/, "Use letters and numbers only")

const cell = z.string().max(24).transform((s) => s.replace(/[\u0000-\u001f\u007f]/g, " ").trim())
/** A size guide: a small table (e.g. Size | Bust | Waist | Hips) in cm or inches. */
export const SizeGuideSchema = z
  .object({
    unit: z.enum(["cm", "in"]),
    columns: z.array(cell).min(2).max(8),
    rows: z.array(z.array(cell)).min(1).max(24),
    note: z.string().max(300).transform((s) => s.trim()),
  })
  .strict()
  .refine((g) => g.rows.every((r) => r.length === g.columns.length), "Each row needs a value for every column")

/** City or town ("Ibadan"); empty means not set. */
const city = z
  .string()
  .max(60)
  .transform((s) => s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim())
  .transform((s) => s || null)

export const CreateSellerSchema = z.object({
  name: shopName,
  handle: handle.optional(),
  category: z.string().trim().min(1).max(60).optional(),
  country_code: z.enum(SELLER_COUNTRIES).optional(),
  city: city.optional(),
  sells_abroad: z.boolean().optional(),
  /** The web address of the seller who invited them (from an invite link). Ignored if unknown. */
  referral: z.string().trim().max(40).optional(),
  /** The secret from a "Claim your shop" link (?claim=): the shop takes the invite's held web address. */
  invite: z.string().trim().max(100).optional(),
})
export type CreateSellerBody = z.infer<typeof CreateSellerSchema>

export const UpdateSellerSchema = z
  .object({
    name: shopName,
    handle,
    category: z.string().trim().min(1).max(60),
    country_code: z.enum(SELLER_COUNTRIES),
    city: city.nullable(),
    size_guide: SizeGuideSchema.nullable(),
    rate_card: RateCardSchema.nullable(),
    /** Outside the payout countries: buyers pay the seller directly. */
    direct_pay: z
      .object({
        enabled: z.boolean(),
        details: z.string().trim().max(600, "Keep your payment details under 600 characters."),
        /** Sellers abroad: their PayPal.me name (buyers can pay with PayPal). */
        paypal: z
          .string()
          .trim()
          .max(100)
          .transform((v) => v.replace(/^(https?:\/\/)?(www\.)?paypal\.me\//i, "").replace(/\/+$/, ""))
          .refine((v) => v === "" || /^[A-Za-z0-9._-]{1,40}$/.test(v), "Enter your PayPal.me link, e.g. paypal.me/yourname")
          .optional(),
      })
      .strict()
      .refine((d) => !d.enabled || d.details.length >= 8 || !!d.paypal, "Add your bank, mobile money or PayPal details first.")
      .nullable(),
    sells_abroad: z.boolean(),
    theme: z.enum(["harmattan", "lagos", "savanna"]),
    accent: z.enum(["terracotta", "leaf", "indigo", "hibiscus"]),
    font: z.enum(["classic", "modern", "friendly"]),
    announcement: z.string().trim().max(120).nullable(),
    onboarding_completed: z.boolean(),
    marketplace_listed: z.boolean(),
    /** Business → Settings → "Weekly shop report" switched off. */
    weekly_report_off: z.boolean(),
    /** Settings → "Running low emails" switched off. */
    low_stock_email_off: z.boolean(),
    google_shopping: z.boolean(),
    /** Returns and refunds in the seller's words (empty = AQUENORA's default). */
    returns_policy: z
      .string()
      .max(1500, "Keep your returns policy under 1,500 characters.")
      .transform((s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim() || null)
      .nullable(),
    design: StoreDesignSchema,
    pickup: PickupSchema,
    shipping: ShippingSchema,
    /** Collections inside the store, in display order. */
    collections: z
      .array(z.object({ id: z.string().regex(/^[a-z0-9-]{1,40}$/), name: z.string().trim().min(1, "Name the collection").max(30) }).strict())
      .max(20, "A store can have up to 20 collections.")
      .refine((c) => new Set(c.map((x) => x.id)).size === c.length, "Two collections have the same id.")
      .refine((c) => new Set(c.map((x) => x.name.toLowerCase())).size === c.length, "Two collections have the same name.")
      .nullable(),
    /** Food orders: order for a day and time (see lib/food-orders.ts). */
    food_orders: FoodSettingsSchema.nullable(),
    /** Bookings: on/off, opening hours, address, notice and cancellation rules (see lib/bookings.ts). */
    booking_settings: BookingSettingsSchema,
    /** The "Appointment booked" email in the provider's words (null = AQUENORA's default). */
    booking_email: BookingEmailSchema.nullable(),
  })
  .partial()
  .strict()
export type UpdateSellerBody = z.infer<typeof UpdateSellerSchema>

const money = z.number().min(0).max(1_000_000_000)

/** Up to 5 product photos, uploaded through AQUENORA first (POST /sellers/me/uploads). The first is the main photo. */
const productImages = z
  .array(z.string().url().max(600))
  .max(5, "A product can have up to 5 photos.")
  .refine((urls) => urls.every(isOwnFileUrl), "Upload photos through AQUENORA first.")
  .refine((urls) => new Set(urls).size === urls.length, "The same photo is in the list twice.")

/** Photos on a booking package: up to 5, uploaded through AQUENORA. */
const serviceImages = z
  .array(z.string().url().max(600))
  .max(5, "A package can have up to 5 photos.")
  .refine((urls) => urls.every(isOwnFileUrl), "Upload photos through AQUENORA first.")
  .refine((urls) => new Set(urls).size === urls.length, "The same photo is in the list twice.")

export const CreateSellerProductSchema = z.object({
  title: z.string().trim().min(1, "Product name is required").max(120),
  price: z.number().int().min(0).max(1_000_000_000),
  description: z.string().trim().max(2000).optional(),
  stock: z.number().int().min(0).max(1_000_000).optional(),
  cost_price: money.optional(),
  images: productImages.optional(),
  options: productOptionFields.options.optional(),
  made_to_order_days: productOptionFields.made_to_order_days.optional(),
  note_prompt: productOptionFields.note_prompt.optional(),
  digital: productOptionFields.digital.optional(),
  category: productOptionFields.category.optional(),
  subcategory: productOptionFields.subcategory.optional(),
  parcel: productOptionFields.parcel.optional(),
  warn_at: productOptionFields.warn_at.optional(),
  daily_limit: productOptionFields.daily_limit.optional(),
  notice_days: productOptionFields.notice_days.optional(),
  collections: z.array(z.string().regex(/^[a-z0-9-]{1,40}$/)).max(20).optional(),
})

export const UpdateSellerProductSchema = z
  .object({
    title: z.string().trim().min(1, "Product name is required").max(120),
    price: z.number().int().min(0).max(1_000_000_000),
    stock: z.number().int().min(0).max(1_000_000),
    cost_price: money.nullable(),
    images: productImages,
    description: z.string().trim().max(2000),
    /** Ids of the store's collections this product is in. */
    collections: z.array(z.string().regex(/^[a-z0-9-]{1,40}$/)).max(20),
    ...productOptionFields,
  })
  .partial()
  .strict()
export type UpdateSellerProductBody = z.infer<typeof UpdateSellerProductSchema>

export const UpdateSellerOrderSchema = z.object({ status: z.enum(["shipped", "delivered", "ready", "collected"]) }).strict()
export type UpdateSellerOrderBody = z.infer<typeof UpdateSellerOrderSchema>

/** The courier and waybill number of a parcel on its way (null removes it). */
export const SetOrderTrackingSchema = z.object({ tracking: TrackingSchema.nullable() }).strict()
export type SetOrderTrackingBody = z.infer<typeof SetOrderTrackingSchema>

export const FinanceQuerySchema = z.object({ period: z.enum(["7d", "30d", "all"]).default("30d") })
export type FinanceQuery = z.infer<typeof FinanceQuerySchema>

/** Reads ?period= for the finance routes; anything else is a 400. */
export function parseFinanceQuery(query: unknown): FinanceQuery {
  const parsed = FinanceQuerySchema.safeParse(query ?? {})
  if (!parsed.success) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "period must be 7d, 30d or all")
  }
  return parsed.data
}
export type CreateSellerProductBody = z.infer<typeof CreateSellerProductSchema>

export const SendCampaignSchema = z
  .object({
    subject: z.string().trim().min(1, "Add a subject").max(120),
    message: z.string().trim().min(1, "Write a message").max(5000),
    audience: z.enum(["all", "repeat", "lapsed"]),
  })
  .strict()
export type SendCampaignBody = z.infer<typeof SendCampaignSchema>

export const SetDomainSchema = z.object({ domain: z.string().trim().min(3).max(253) }).strict()
export type SetDomainBody = z.infer<typeof SetDomainSchema>

export const PlanPricesSchema = z
  .object({
    prices: z
      .array(
        z
          .object({
            country_code: z.enum(SELLER_COUNTRIES),
            monthly_price: z.number().min(0).max(100_000_000),
          })
          .strict()
      )
      .min(1)
      .max(20),
  })
  .strict()
export type PlanPricesBody = z.infer<typeof PlanPricesSchema>

export const BillingSettingsSchema = z
  .object({
    free_commission_percent: z.number().min(0).max(30),
    pro_commission_percent: z.number().min(0).max(30),
    trial_days: z.number().int().min(0).max(90),
    booking_fee_percent: z.number().min(0).max(30),
    free_emails_per_month: z.number().int().min(0).max(100000),
    extra_email_price_ngn: z.number().min(0).max(10000),
  })
  .partial()
  .strict()
export type BillingSettingsBody = z.infer<typeof BillingSettingsSchema>

export const MarkPaidSchema = z.object({ months: z.number().int().min(1).max(24) }).strict()
export type MarkPaidBody = z.infer<typeof MarkPaidSchema>

// ---- payments (Paystack) ----

/** The seller's bank account for payouts. */
export const SetPayoutSchema = z
  .object({
    bank_code: z.string().trim().min(1, "Choose your bank").max(40),
    account_number: z
      .string()
      .trim()
      .regex(/^[0-9A-Za-z]{6,20}$/, "Enter your account number (numbers only, no spaces)"),
    /** Flutterwave (sellers outside Nigeria) asks for the business's phone number. */
    phone: z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, "Enter your phone number").optional(),
  })
  .strict()
export type SetPayoutBody = z.infer<typeof SetPayoutSchema>

/** A buyer's checkout from a store page. */
export const CheckoutSchema = z
  .object({
    email: z.string().trim().email("Enter a valid email address").max(200),
    name: z.string().trim().min(1, "Enter your name").max(100),
    phone: z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, "Enter a valid phone number"),
    /** "digital": a bag of downloads only (no delivery). */
    fulfillment: z.enum(["delivery", "pickup", "digital"]).default("delivery"),
    address: z.string().trim().max(200).optional(),
    city: z.string().trim().max(80).optional(),
    /** Delivery country (ISO code, e.g. "CA"), state or province, and postcode. */
    country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Choose your country").optional(),
    region: z.string().trim().max(80).optional(),
    postal_code: z.string().trim().max(20).optional(),
    /** The delivery option chosen (see the store's shipping options). */
    shipping_option_id: z.string().max(24).optional(),
    /** A live courier price chosen instead (the signed quote from /store/sellers/:handle/shipping/quotes). */
    shipping_quote: z.string().max(4000).optional(),
    /** The currency prices were shown in (for the seller's information; payment is in the seller's currency). */
    display_currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).optional(),
    marketing_opt_in: z.boolean().default(false),
    /** A shop discount code (checked again on the server). */
    discount_code: z.string().trim().max(40).optional(),
    /** Food orders: the day ("2026-12-31") and slot start ("12:00") the customer wants it. */
    food_slot: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), from: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }).strict().optional(),
    /** Where Paystack sends the buyer back to (the store page). Only http(s). */
    return_url: z.string().url().max(500).refine((u) => /^https?:\/\//.test(u), "Invalid return address"),
    items: z
      .array(
        z
          .object({
            product_id: z.string().min(1).max(100),
            quantity: z.number().int().min(1).max(100),
            /** The buyer's choices (e.g. ["20 inch", "Natural black"]), in option order. */
            choices: z.array(z.string().trim().max(40)).max(7).optional(),
            /** Measurements or special requests, when the product asks for them. */
            note: z.string().trim().max(500).optional(),
          })
          .strict()
      )
      .min(1, "Your bag is empty")
      .max(50),
  })
  .strict()
  .refine((b) => b.fulfillment !== "delivery" || (!!b.address && !!b.city && !!b.country), {
    message: "Enter your delivery address, city and country",
    path: ["address"],
  })
export type CheckoutBody = z.infer<typeof CheckoutSchema>

/** "Get delivery prices" at checkout: live courier prices for this address and bag. */
export const LiveQuotesSchema = z
  .object({
    email: z.string().trim().email("Enter a valid email address").max(200),
    name: z.string().trim().min(1, "Enter your name").max(100),
    phone: z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, "Enter a valid phone number"),
    address: z.string().trim().min(3, "Enter your delivery address").max(200),
    city: z.string().trim().min(1, "Enter your city").max(80),
    region: z.string().trim().max(80).optional(),
    country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Choose your country"),
    items: z
      .array(
        z
          .object({
            product_id: z.string().min(1).max(100),
            quantity: z.number().int().min(1).max(100),
            choices: z.array(z.string().trim().max(40)).max(7).optional(),
          })
          .strict()
      )
      .min(1, "Your bag is empty")
      .max(50),
  })
  .strict()
export type LiveQuotesBody = z.infer<typeof LiveQuotesSchema>

export const VerifyPaymentSchema = z.object({ reference: z.string().trim().min(4).max(100) }).strict()
export type VerifyPaymentBody = z.infer<typeof VerifyPaymentSchema>

/** A store image, already resized in the seller's browser. `data` is base64 (no data: prefix). */
export const UploadImageSchema = z
  .object({
    kind: z.enum(["logo", "banner", "product"]),
    mime_type: z.enum(["image/webp", "image/jpeg", "image/png"]),
    // About 2 MB of image at most once decoded.
    data: z.string().min(16).max(2_800_000).regex(/^[A-Za-z0-9+/]+=*$/, "Not an image"),
  })
  .strict()
export type UploadImageBody = z.infer<typeof UploadImageSchema>

// ---- Add a product from a photo (AI suggestions) ----
export const ProductSuggestionSchema = z
  .object({
    mime_type: z.enum(["image/webp", "image/jpeg", "image/png"]),
    // About 1.5 MB of image at most once decoded (the app sends a ~1,000 px copy).
    data: z.string().min(16).max(2_100_000).regex(/^[A-Za-z0-9+/]+=*$/, "Not an image"),
  })
  .strict()
export type ProductSuggestionBody = z.infer<typeof ProductSuggestionSchema>

// ---- Pro by card ----
export const ProCheckoutSchema = z.object({ return_url: z.string().url().max(500) }).strict()
export type ProCheckoutBody = z.infer<typeof ProCheckoutSchema>
export const ProConfirmSchema = z.object({ reference: z.string().trim().regex(/^aq[pr]_[0-9a-f]{8,64}$/) }).strict()
export type ProConfirmBody = z.infer<typeof ProConfirmSchema>
export const AutoRenewSchema = z.object({ on: z.boolean() }).strict()
export type AutoRenewBody = z.infer<typeof AutoRenewSchema>

// ---- seller interview (market research) ----
const answerText = z.string().max(3000).transform((s) => s.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").trim())
export const SubmitInterviewSchema = z
  .object({
    version: z.string().max(20),
    answers: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-z0-9_]{1,40}$/),
            section: z.string().max(80),
            question: z.string().max(300),
            answer: z.union([answerText, z.array(z.string().max(200)).max(30)]),
          })
          .strict()
      )
      .min(3, "Please answer a few questions first")
      .max(120),
    name: z.string().trim().max(100).optional(),
    email: z.string().trim().max(200).optional(),
    phone: z.string().trim().max(30).optional(),
    contact_ok: z.boolean().default(false),
    wants_early_access: z.boolean().default(false),
    country: z.string().trim().max(60).optional(),
    source: z.string().trim().max(60).optional(),
    // Left empty by people; bots fill every field.
    website: z.string().max(200).optional(),
  })
  .strict()
export type SubmitInterviewBody = z.infer<typeof SubmitInterviewSchema>

// ---- seller verification (anti-scam) ----
const socialHandle = z.string().trim().max(80).transform((s) => s.replace(/^@+/, "").replace(/[\u0000-\u001f\u007f<>"']/g, ""))
const VerificationDocSchema = z
  .object({
    kind: z.enum(["cac", "id", "selfie"]),
    mime_type: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]),
    // About 3 MB once decoded.
    data: z.string().min(16).max(4_200_000).regex(/^[A-Za-z0-9+/]+=*$/, "Not a valid file"),
  })
  .strict()
export const SubmitVerificationSchema = z
  .object({
    type: z.enum(["registered", "individual"]),
    business_name: z.string().trim().max(120).optional(),
    cac_number: z.string().trim().toUpperCase().max(20).optional(),
    id_type: z.enum(["nin", "drivers_licence", "passport", "voters_card", "national_id"]).optional(),
    socials: z.object({ instagram: socialHandle.optional(), tiktok: socialHandle.optional(), facebook: socialHandle.optional() }).strict(),
    documents: z.array(VerificationDocSchema).min(1).max(3),
  })
  .strict()
  .superRefine((v, ctx) => {
    const has = (k: string) => v.documents.some((d) => d.kind === k)
    const add = (message: string) => ctx.addIssue({ code: "custom", message })
    if (v.type === "registered") {
      if (!v.cac_number || !/^(RC|BN|IT)?\s?[0-9]{4,10}$/.test(v.cac_number)) add("Enter your CAC number, e.g. RC1234567 or BN1234567.")
      if (!v.business_name) add("Enter your registered business name.")
      if (!has("cac")) add("Upload your CAC certificate.")
    } else {
      if (!v.id_type) add("Choose the type of ID.")
      if (!has("id")) add("Upload a photo of your ID.")
      if (!has("selfie")) add("Take a selfie so we can match it to your ID.")
      if (!v.socials.instagram && !v.socials.tiktok && !v.socials.facebook) add("Add at least one social media handle.")
    }
  })
export type SubmitVerificationBody = z.infer<typeof SubmitVerificationSchema>

export const ReviewVerificationSchema = z
  .object({ decision: z.enum(["approve", "reject"]), reason: z.string().trim().max(500).optional() })
  .strict()
  .refine((v) => v.decision === "approve" || !!v.reason, "Say why, so the seller can fix it.")
export type ReviewVerificationBody = z.infer<typeof ReviewVerificationSchema>

export const StoreVisitSchema = z.object({ source: z.enum(["whatsapp", "instagram", "facebook", "tiktok", "google", "qr", "aquenora", "direct", "other"]) }).strict()
export type StoreVisitBody = z.infer<typeof StoreVisitSchema>

// ---- disputes (a buyer's problem with an order) and moderation ----

const disputeFiles = z
  .array(z.object({ mime_type: z.enum(["image/jpeg", "image/png", "image/webp"]), data: z.string().max(2_100_000) }).strict())
  .max(3, "Add up to 3 photos.")
  .optional()

export const OpenDisputeSchema = z
  .object({
    reason: z.enum(["not_arrived", "wrong_item", "damaged", "not_as_described", "other"]),
    message: z.string().trim().min(3, "Tell the shop what happened.").max(1000),
    files: disputeFiles,
  })
  .strict()
export type OpenDisputeBody = z.infer<typeof OpenDisputeSchema>

export const BuyerDisputeActionSchema = z
  .object({ action: z.enum(["message", "confirm", "escalate"]), text: z.string().trim().max(1000).optional(), files: disputeFiles })
  .strict()
export type BuyerDisputeActionBody = z.infer<typeof BuyerDisputeActionSchema>

export const SellerDisputeActionSchema = z
  .object({
    action: z.enum(["message", "refunded"]),
    text: z.string().trim().max(1000).optional(),
    amount: z.number().min(0).max(1_000_000_000).optional(),
    files: disputeFiles,
  })
  .strict()
export type SellerDisputeActionBody = z.infer<typeof SellerDisputeActionSchema>

export const AdminDisputeActionSchema = z
  .object({
    action: z.enum(["decide", "message", "confirm"]),
    outcome: z.enum(["refund_required", "seller"]).optional(),
    text: z.string().trim().max(1000).optional(),
    amount: z.number().min(0).max(1_000_000_000).optional(),
  })
  .strict()
export type AdminDisputeActionBody = z.infer<typeof AdminDisputeActionSchema>

export const ReportProductSchema = z
  .object({ reason: z.enum(["counterfeit", "prohibited", "misleading", "offensive", "scam", "other"]), note: z.string().trim().max(500).optional() })
  .strict()
export type ReportProductBody = z.infer<typeof ReportProductSchema>

export const ReviewReportSchema = z.object({ action: z.enum(["hide", "dismiss"]), reason: z.string().trim().max(300).optional() }).strict()
export type ReviewReportBody = z.infer<typeof ReviewReportSchema>

export const SuspendSellerSchema = z
  .object({ suspend: z.boolean(), reason: z.string().trim().max(500).optional() })
  .strict()
  .refine((b) => !b.suspend || !!b.reason, { message: "Write the reason (the seller is emailed it).", path: ["reason"] })
export type SuspendSellerBody = z.infer<typeof SuspendSellerSchema>

export const StockAlertSchema = z.object({ email: z.string().trim().email("Enter a valid email address").max(200), choice: z.string().trim().max(40).optional() }).strict()
export type StockAlertBody = z.infer<typeof StockAlertSchema>

/** Many products at once, from a spreadsheet (CSV) the seller filled in. Photos are added afterwards. */
export const ImportProductsSchema = z
  .object({ products: z.array(CreateSellerProductSchema.omit({ images: true }).strict()).min(1, "The file has no products.").max(200, "Up to 200 products at a time.") })
  .strict()
export type ImportProductsBody = z.infer<typeof ImportProductsSchema>

export const DeviceCodeSchema = z.object({ device_name: z.string().trim().max(60).optional() }).strict()
export type DeviceCodeBody = z.infer<typeof DeviceCodeSchema>
export const VerifyDeviceCodeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from the email.") }).strict()
export type VerifyDeviceCodeBody = z.infer<typeof VerifyDeviceCodeSchema>

/** An iPhone's APNs device token (64 hex characters today; allow some room). */
export const PushTokenSchema = z.object({ token: z.string().regex(/^[a-fA-F0-9]{32,200}$/, "Not a valid device token") }).strict()
export type PushTokenBody = z.infer<typeof PushTokenSchema>

// ---- bookings (service providers) ----

const addonSchema = z
  .object({
    /** Kept when editing; new add-ons get one. */
    id: z.string().max(40).optional(),
    name: z.string().trim().min(1, "Name the add-on").max(60),
    price: z.number().min(0).max(1_000_000_000),
    /** Extra time it adds (0 if none). */
    duration_min: z.number().int().min(0).max(480),
  })
  .strict()

const serviceFields = {
  name: z.string().trim().min(1, "Name the service").max(80),
  description: z.string().trim().max(600).nullable(),
  duration_min: z.number().int().min(5, "At least 5 minutes").max(720, "At most 12 hours"),
  price: z.number().min(0).max(1_000_000_000),
  /** "contact": shown on the booking page, but customers get in touch to book. */
  payment: z.enum(["deposit", "full", "none", "contact"]),
  addons: z.array(addonSchema).max(15, "Up to 15 add-ons"),
  images: serviceImages.nullable(),
  deposit_type: z.enum(["fixed", "percent"]),
  deposit_value: z.number().min(0).max(1_000_000_000),
  active: z.boolean(),
  sort: z.number().int().min(0).max(1000),
}
const depositOk = (s: { payment?: string; deposit_type?: string; deposit_value?: number }) =>
  s.payment !== "deposit" || s.deposit_value === undefined || s.deposit_value > 0
const percentOk = (s: { deposit_type?: string; deposit_value?: number }) => s.deposit_type !== "percent" || (s.deposit_value ?? 0) <= 100
export const CreateServiceSchema = z
  .object(serviceFields)
  .partial({ description: true, deposit_type: true, deposit_value: true, active: true, sort: true, addons: true, images: true })
  .strict()
  .refine((s) => s.payment !== "deposit" || (s.deposit_value ?? 0) > 0, { message: "Set the deposit amount", path: ["deposit_value"] })
  .refine(percentOk, { message: "A deposit can't be more than 100%", path: ["deposit_value"] })
export type CreateServiceBody = z.infer<typeof CreateServiceSchema>
// Editing sends the service back: its read-only parts (id, the worked-out deposit, pay_choices) are ignored.
const dropReadOnly = (v: unknown) => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v
  const { id: _id, deposit: _deposit, pay_choices: _pay, seller_id: _seller, created_at: _c, updated_at: _u, ...rest } = v as Record<string, unknown>
  return rest
}
export const UpdateServiceSchema = z.preprocess(dropReadOnly, z.object(serviceFields).partial().strict().refine(depositOk, { message: "Set the deposit amount", path: ["deposit_value"] }).refine(percentOk, { message: "A deposit can't be more than 100%", path: ["deposit_value"] }))
export type UpdateServiceBody = z.infer<typeof UpdateServiceSchema>

const returnUrl = z.string().url().max(500).refine((u) => /^https?:\/\//.test(u), "Invalid return address")
export const StartBookingSchema = z
  .object({
    service_id: z.string().min(1).max(60),
    starts_at: z.string().datetime({ offset: true }),
    name: z.string().trim().min(2, "Enter your name").max(80),
    email: z.string().trim().email("Enter a valid email address").max(200),
    phone: z.string().trim().min(7, "Enter your phone number").max(30),
    note: z.string().trim().max(500).optional(),
    /** The customer's address, for providers who come to them. */
    address: z.string().trim().max(300).optional(),
    pay: z.enum(["deposit", "full", "later"]),
    return_url: returnUrl,
    /** "Send me news and offers from this shop". */
    marketing_opt_in: z.boolean().optional(),
    addon_ids: z.array(z.string().max(40)).max(15).optional(),
    /** A chosen team member; leave out for "anyone available". */
    staff_id: z.string().max(40).nullable().optional(),
    /** A shop discount code. */
    discount_code: z.string().trim().max(40).optional(),
  })
  .strict()
export type StartBookingBody = z.infer<typeof StartBookingSchema>

export const CustomerBookingActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel") }).strict(),
  z.object({ action: z.literal("reschedule"), starts_at: z.string().datetime({ offset: true }) }).strict(),
  z.object({ action: z.literal("pay_balance"), return_url: returnUrl }).strict(),
  z.object({ action: z.literal("tip"), amount: z.number().min(100, "The smallest tip is 100").max(10_000_000), return_url: returnUrl }).strict(),
])
export type CustomerBookingActionBody = z.infer<typeof CustomerBookingActionSchema>

export const SellerBookingActionSchema = z
  .object({ action: z.enum(["complete", "no_show", "refunded", "cancel", "deposit_paid", "deposit_not_paid"]), reason: z.string().trim().max(300).optional() })
  .strict()
export type SellerBookingActionBody = z.infer<typeof SellerBookingActionSchema>

// ---- email blasts ----

export const BuyEmailsSchema = z
  .object({ count: z.number().int().min(50, "Buy at least 50 emails").max(100000), return_url: z.string().url().max(500).refine((u) => /^https?:\/\//.test(u), "Invalid return address") })
  .strict()
export type BuyEmailsBody = z.infer<typeof BuyEmailsSchema>

/** A blast that repeats every week or month, starting at first_send_at. */
export const CreateScheduleSchema = z
  .object({
    subject: z.string().trim().min(1, "Add a subject").max(120),
    message: z.string().trim().min(1, "Write a message").max(5000),
    audience: z.enum(["all", "repeat", "lapsed"]),
    every: z.enum(["week", "month"]),
    first_send_at: z.string().datetime({ offset: true }),
  })
  .strict()
export type CreateScheduleBody = z.infer<typeof CreateScheduleSchema>
export const UpdateScheduleSchema = z.object({ active: z.boolean() }).strict()
export type UpdateScheduleBody = z.infer<typeof UpdateScheduleSchema>

export const ManualBookingSchema = z
  .object({
    service_id: z.string().min(1).max(60),
    starts_at: z.string().datetime({ offset: true }),
    name: z.string().trim().min(1, "Enter the customer's name").max(80),
    phone: z.string().trim().max(30).optional(),
    email: z.union([z.string().trim().email("Enter a valid email address").max(200), z.literal("")]).optional(),
    note: z.string().trim().max(500).optional(),
    /** Already paid (cash, transfer). */
    paid: z.number().min(0).max(1_000_000_000).optional(),
    addon_ids: z.array(z.string().max(40)).max(15).optional(),
    /** The price agreed with the customer, if not the list price. */
    price: z.number().min(0).max(1_000_000_000).optional(),
    staff_id: z.string().max(40).nullable().optional(),
  })
  .strict()
export type ManualBookingBody = z.infer<typeof ManualBookingSchema>

// ---- customer reviews ----
const reviewPhoto = z
  .object({
    mime_type: z.enum(["image/webp", "image/jpeg", "image/png"]),
    data: z.string().min(16).max(2_800_000).regex(/^[A-Za-z0-9+/]+=*$/, "Not an image"),
  })
  .strict()
export const PostReviewSchema = z
  .object({
    rating: z.number().int().min(1, "Choose 1 to 5 stars").max(5),
    body: z.string().max(1500, "Keep it under 1,500 characters").optional().nullable(),
    name: z.string().trim().min(1, "Add the name to show").max(40),
    photo: reviewPhoto.optional().nullable(),
  })
  .strict()
export type PostReviewBody = z.infer<typeof PostReviewSchema>

export const SellerReviewActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("reply"), reply: z.string().max(800, "Keep your reply under 800 characters") }).strict(),
  z.object({ action: z.literal("report"), reason: z.string().trim().min(3, "Say why").max(500) }).strict(),
])
export type SellerReviewActionBody = z.infer<typeof SellerReviewActionSchema>

export const ModerateReviewSchema = z.object({ action: z.enum(["hide", "keep"]) }).strict()
export type ModerateReviewBody = z.infer<typeof ModerateReviewSchema>

// ---- discount codes ----
const discountFields = {
  code: z.string().trim().transform((c) => c.toUpperCase().replace(/\s+/g, "")).pipe(z.string().regex(/^[A-Z0-9_-]{3,20}$/, "Use 3 to 20 letters or numbers, no spaces")),
  kind: z.enum(["percent", "amount"]),
  value: z.number().positive("Enter how much off").max(1_000_000_000),
  applies_to: z.enum(["all", "chosen"]).default("all"),
  item_ids: z.array(z.string().max(100)).max(500).nullable().optional(),
  ends_at: z.string().datetime({ offset: true }).nullable().optional(),
  min_order: z.number().min(0).max(1_000_000_000).nullable().optional(),
  once_per_customer: z.boolean().optional(),
  max_uses: z.number().int().min(1).max(1_000_000).nullable().optional(),
  active: z.boolean().optional(),
}
const percentMax = (d: { kind?: string; value?: number }) => d.kind !== "percent" || d.value === undefined || d.value <= 100
export const CreateDiscountSchema = z
  .object(discountFields)
  .strict()
  .refine(percentMax, { message: "A discount can't be more than 100%", path: ["value"] })
  .refine((d) => d.applies_to !== "chosen" || !!d.item_ids?.length, { message: "Choose at least one product or service", path: ["item_ids"] })
export type CreateDiscountBody = z.infer<typeof CreateDiscountSchema>
export const UpdateDiscountSchema = z
  .object(discountFields)
  .partial()
  .strict()
  .refine(percentMax, { message: "A discount can't be more than 100%", path: ["value"] })
export type UpdateDiscountBody = z.infer<typeof UpdateDiscountSchema>

/** "Apply" at checkout or on the booking page: the bag, or the service and add-ons. */
export const PreviewDiscountSchema = z
  .object({
    code: z.string().trim().min(1, "Enter a code").max(40),
    email: z.string().trim().email().max(200).optional(),
    items: z.array(z.object({ product_id: z.string().min(1).max(100), quantity: z.number().int().min(1).max(100), choices: z.array(z.string().trim().max(40)).max(7).optional() }).strict()).max(50).optional(),
    service_id: z.string().max(60).optional(),
    addon_ids: z.array(z.string().max(40)).max(15).optional(),
  })
  .strict()
export type PreviewDiscountBody = z.infer<typeof PreviewDiscountSchema>

/** The app's owner-area login (AQUENORA admin). */
export const OwnerLoginSchema = z.object({ email: z.string().trim().min(3).max(200), password: z.string().min(1).max(200) }).strict()

/** The owner area's "Admin login email" change. */
export const OwnerEmailSchema = z.object({ email: z.string().trim().email("Enter a valid email address.").max(200), password: z.string().min(1, "Enter your current password.").max(200) }).strict()

/** "Claim your shop": the owner starts a private draft shop for a business (no photos or contact details). */
export const CreateShopInviteSchema = z
  .object({
    name: shopName,
    category: z.enum(["Fashion & clothing", "Beauty & hair", "Art & crafts", "Food & drinks", "Home & decor", "Digital products", "Services & bookings"]),
    country_code: z.enum(SELLER_COUNTRIES),
    city: city.optional(),
    /** Optional: a different web address than the one from the name. */
    handle: handle.optional(),
    /** Create it even though this business declined an earlier invite. */
    confirm_declined: z.boolean().optional(),
  })
  .strict()
export type CreateShopInviteBody = z.infer<typeof CreateShopInviteSchema>

export const ShopInviteActionSchema = z.object({ action: z.enum(["cancel", "renew"]) }).strict()
export type ShopInviteActionBody = z.infer<typeof ShopInviteActionSchema>

/** The owner moves a (test) store to another country. */
export const SellerCountrySchema = z.object({ country_code: z.enum(SELLER_COUNTRIES) }).strict()
export type SellerCountryBody = z.infer<typeof SellerCountrySchema>

/** A customer asks a food shop for a catering quote. */
export const CateringRequestSchema = z
  .object({
    name: z.string().trim().min(2, "Enter your name").max(100),
    email: z.string().trim().email("Enter a valid email address").max(200),
    phone: z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, "Enter a valid phone number"),
    occasion: z.string().trim().min(2, "What's the occasion?").max(100),
    event_date: z.string().trim().min(6, "When is it?").max(40),
    guests: z.number().int().min(1, "How many guests?").max(100_000),
    menu: z.string().trim().min(2, "What would you like?").max(1000),
    budget: z.string().trim().max(60).optional(),
    service: z.enum(["delivery", "pickup"]),
    address: z.string().trim().max(300).optional(),
  })
  .strict()
  .refine((b) => b.service === "pickup" || (b.address ?? "").length >= 4, { message: "Enter the venue address", path: ["address"] })
export type CateringRequestBody = z.infer<typeof CateringRequestSchema>
export const CateringStatusSchema = z.object({ status: z.enum(["new", "replied", "done"]) }).strict()
export type CateringStatusBody = z.infer<typeof CateringStatusSchema>

export const StripeConnectSchema = z.object({ country: z.string().trim().toUpperCase().length(2).optional() }).strict()
export type StripeConnectBody = z.infer<typeof StripeConnectSchema>

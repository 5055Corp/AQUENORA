import {
  authenticate,
  configureStoreSearch,
  defineMiddlewares,
  validateAndTransformBody,
  type MedusaNextFunction,
  type MedusaRequest,
  type MedusaResponse,
} from "@medusajs/framework/http"
import { parseCorsOrigins } from "@medusajs/framework/utils"
import cors from "cors"
import { deviceGuard } from "./device-guard"
import { errorHandlerWithAlerts } from "../lib/error-alerts"
import {
  CreateSellerProductSchema,
  CreateSellerSchema,
  BillingSettingsSchema,
  SubmitInterviewSchema,
  AutoRenewSchema,
  ProCheckoutSchema,
  ProConfirmSchema,
  UploadImageSchema,
  SubmitVerificationSchema,
  ReviewVerificationSchema,
  PostReviewSchema,
  SellerReviewActionSchema,
  ModerateReviewSchema,
  ProductSuggestionSchema,
  CheckoutSchema,
  LiveQuotesSchema,
  CreateDiscountSchema,
  UpdateDiscountSchema,
  PreviewDiscountSchema,
  SetPayoutSchema,
  StripeConnectSchema,
  VerifyPaymentSchema,
  MarkPaidSchema,
  PlanPricesSchema,
  SendCampaignSchema,
  SetDomainSchema,
  UpdateSellerOrderSchema,
  SetOrderTrackingSchema,
  UpdateSellerProductSchema,
  StoreVisitSchema,
  OpenDisputeSchema,
  BuyerDisputeActionSchema,
  SellerDisputeActionSchema,
  AdminDisputeActionSchema,
  ReportProductSchema,
  ReviewReportSchema,
  SuspendSellerSchema,
  StockAlertSchema,
  ImportProductsSchema,
  DeviceCodeSchema,
  VerifyDeviceCodeSchema,
  PushTokenSchema,
  CreateServiceSchema,
  UpdateServiceSchema,
  StartBookingSchema,
  CustomerBookingActionSchema,
  SellerBookingActionSchema,
  ManualBookingSchema,
  BuyEmailsSchema,
  CreateScheduleSchema,
  UpdateScheduleSchema,
  UpdateSellerSchema,
  OwnerLoginSchema,
  CateringRequestSchema,
  CateringStatusSchema,
  SellerCountrySchema,
  OwnerEmailSchema,
  CreateShopInviteSchema,
  ShopInviteActionSchema,
} from "./sellers/validators"

// Medusa only applies CORS to /store, /admin and /auth, so the seller app's
// origins (SELLER_CORS) are allowed on /sellers here.
const sellerCors = (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) =>
  cors({
    origin: parseCorsOrigins(process.env.SELLER_CORS ?? ""),
    credentials: true,
  })(req, res, next)

const sellerAuth = authenticate("seller", ["bearer", "session"])

export default defineMiddlewares({
  // Real server errors also alert AQUENORA (Sentry), when SENTRY_DSN is set.
  errorHandler: errorHandlerWithAlerts,
  routes: [
    // The product index declares filterable `status` and `sales_channel_ids`, so
    // the route narrows it to published products in the key's sales channels.
    {
      methods: ["POST"],
      matcher: "/store/search",
      middlewares: [
        configureStoreSearch({
          allowed_indexes: {
            product: true,
          },
        }),
      ],
    },
    {
      matcher: "/sellers*",
      middlewares: [sellerCors],
    },
    {
      // Sign-in safety: new devices confirm with an emailed code (see api/device-guard.ts).
      matcher: "/sellers/me*",
      middlewares: [deviceGuard],
    },
    // ---- email blasts: buying extra emails ----
    {
      methods: ["POST"],
      matcher: "/sellers/me/email-credits",
      middlewares: [sellerAuth, validateAndTransformBody(BuyEmailsSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/email-credits/verify",
      middlewares: [sellerAuth, validateAndTransformBody(VerifyPaymentSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/campaign-schedules",
      middlewares: [sellerAuth, validateAndTransformBody(CreateScheduleSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/campaign-schedules/:id",
      middlewares: [sellerAuth, validateAndTransformBody(UpdateScheduleSchema)],
    },
    {
      methods: ["DELETE"],
      matcher: "/sellers/me/campaign-schedules/:id",
      middlewares: [sellerAuth],
    },
    // ---- bookings (service providers) ----
    {
      methods: ["POST"],
      matcher: "/sellers/me/services",
      middlewares: [sellerAuth, validateAndTransformBody(CreateServiceSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/services/:id",
      middlewares: [sellerAuth, validateAndTransformBody(UpdateServiceSchema)],
    },
    {
      methods: ["DELETE"],
      matcher: "/sellers/me/services/:id",
      middlewares: [sellerAuth],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/bookings",
      middlewares: [sellerAuth, validateAndTransformBody(ManualBookingSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/bookings/:id",
      middlewares: [sellerAuth, validateAndTransformBody(SellerBookingActionSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/booking-calendar",
      middlewares: [sellerAuth],
    },
    {
      methods: ["POST"],
      matcher: "/store/sellers/:handle/booking",
      middlewares: [validateAndTransformBody(StartBookingSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/store/sellers/:handle/catering",
      middlewares: [validateAndTransformBody(CateringRequestSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/catering/:id",
      middlewares: [sellerAuth, validateAndTransformBody(CateringStatusSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/store/bookings/:token",
      middlewares: [validateAndTransformBody(CustomerBookingActionSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/store/booking-payments/verify",
      middlewares: [validateAndTransformBody(VerifyPaymentSchema)],
    },
    {
      methods: ["POST", "DELETE"],
      matcher: "/sellers/me/push-token",
      middlewares: [sellerAuth, validateAndTransformBody(PushTokenSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/device-code",
      middlewares: [sellerAuth, validateAndTransformBody(DeviceCodeSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/device-code/verify",
      middlewares: [sellerAuth, validateAndTransformBody(VerifyDeviceCodeSchema)],
    },
    {
      // Accepting a team invite: a new login, not yet part of any shop.
      methods: ["POST"],
      matcher: "/sellers/staff-invites/:token/accept",
      middlewares: [authenticate("seller", ["bearer"], { allowUnregistered: true })],
    },
    {
      // A new login has no store yet, so it isn't a registered seller.
      methods: ["POST"],
      matcher: "/sellers",
      middlewares: [
        authenticate("seller", ["bearer"], { allowUnregistered: true }),
        validateAndTransformBody(CreateSellerSchema),
      ],
    },
    {
      methods: ["GET"],
      matcher: "/sellers/me*",
      middlewares: [sellerAuth],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me",
      middlewares: [sellerAuth, validateAndTransformBody(UpdateSellerSchema)],
    },
    {
      // A shopper's orders across AQUENORA stores.
      methods: ["GET"],
      matcher: "/store/me/orders",
      middlewares: [authenticate("customer", ["bearer"])],
    },
    {
      // Seller verification: documents are sent as base64 (shrunk by the app first).
      methods: ["POST"],
      matcher: "/sellers/me/verification",
      bodyParser: { sizeLimit: "14mb" },
      middlewares: [sellerAuth, validateAndTransformBody(SubmitVerificationSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/admin/verifications/:id",
      middlewares: [validateAndTransformBody(ReviewVerificationSchema)],
    },
    // ---- disputes (up to 3 photos, shrunk by the browser first) ----
    {
      methods: ["POST"],
      matcher: "/store/orders/track/:token/dispute",
      bodyParser: { sizeLimit: "8mb" },
      middlewares: [validateAndTransformBody(OpenDisputeSchema)],
    },
    {
      methods: ["PATCH"],
      matcher: "/store/orders/track/:token/dispute",
      bodyParser: { sizeLimit: "8mb" },
      middlewares: [validateAndTransformBody(BuyerDisputeActionSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/disputes/:id",
      bodyParser: { sizeLimit: "8mb" },
      middlewares: [sellerAuth, validateAndTransformBody(SellerDisputeActionSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/admin/disputes/:id",
      middlewares: [validateAndTransformBody(AdminDisputeActionSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/store/products/:id/notify",
      middlewares: [validateAndTransformBody(StockAlertSchema)],
    },
    // ---- moderation ----
    {
      methods: ["POST"],
      matcher: "/store/products/:id/report",
      middlewares: [validateAndTransformBody(ReportProductSchema)],
    },
    // ---- digital products: the file itself is the body (streamed, up to 200 MB) ----
    {
      methods: ["POST"],
      matcher: "/sellers/me/digital-files",
      bodyParser: false,
      middlewares: [sellerAuth],
    },
    // ---- discount codes ----
    {
      methods: ["POST"],
      matcher: "/sellers/me/discounts",
      middlewares: [sellerAuth, validateAndTransformBody(CreateDiscountSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/discounts/:id",
      middlewares: [sellerAuth, validateAndTransformBody(UpdateDiscountSchema)],
    },
    {
      methods: ["DELETE"],
      matcher: "/sellers/me/discounts/:id",
      middlewares: [sellerAuth],
    },
    {
      methods: ["POST"],
      matcher: "/store/sellers/:handle/discount",
      middlewares: [validateAndTransformBody(PreviewDiscountSchema)],
    },
    // ---- customer reviews ----
    {
      methods: ["POST"],
      matcher: "/store/reviews/:token",
      bodyParser: { sizeLimit: "3mb" },
      middlewares: [validateAndTransformBody(PostReviewSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/reviews/:id",
      middlewares: [sellerAuth, validateAndTransformBody(SellerReviewActionSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/admin/review-reports/:id",
      middlewares: [validateAndTransformBody(ModerateReviewSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/admin/reports/:id",
      middlewares: [validateAndTransformBody(ReviewReportSchema)],
    },
    // ---- "Claim your shop" invites (owner) ----
    {
      methods: ["POST"],
      matcher: "/admin/shop-invites",
      middlewares: [validateAndTransformBody(CreateShopInviteSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/admin/shop-invites/:id",
      middlewares: [validateAndTransformBody(ShopInviteActionSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/admin/sellers/:id/suspend",
      middlewares: [validateAndTransformBody(SuspendSellerSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/admin/sellers/:id/country",
      middlewares: [validateAndTransformBody(SellerCountrySchema)],
    },
    {
      // Delete account (Settings → Delete account).
      methods: ["DELETE"],
      matcher: "/sellers/me",
      middlewares: [sellerAuth],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/products",
      middlewares: [sellerAuth, validateAndTransformBody(CreateSellerProductSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/products/:id",
      middlewares: [sellerAuth, validateAndTransformBody(UpdateSellerProductSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/product-imports",
      bodyParser: { sizeLimit: "2mb" },
      middlewares: [sellerAuth, validateAndTransformBody(ImportProductsSchema)],
    },
    {
      methods: ["DELETE"],
      matcher: "/sellers/me/products/:id",
      middlewares: [sellerAuth],
    },
    {
      // Counting a store page visit (public, from the store page).
      methods: ["POST"],
      matcher: "/store/sellers/:handle/visit",
      middlewares: [validateAndTransformBody(StoreVisitSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/admin/owner-email",
      middlewares: [validateAndTransformBody(OwnerEmailSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/auth/owner-login",
      middlewares: [validateAndTransformBody(OwnerLoginSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/orders/:id",
      middlewares: [sellerAuth, validateAndTransformBody(UpdateSellerOrderSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/orders/:id/tracking",
      middlewares: [sellerAuth, validateAndTransformBody(SetOrderTrackingSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/orders/:id/paid",
      middlewares: [sellerAuth],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/orders/:id/not-paid",
      middlewares: [sellerAuth],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/campaigns",
      middlewares: [sellerAuth, validateAndTransformBody(SendCampaignSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/plan/*",
      middlewares: [sellerAuth],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/plan/upgrade",
      middlewares: [validateAndTransformBody(ProCheckoutSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/plan/confirm",
      middlewares: [validateAndTransformBody(ProConfirmSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/plan/auto-renew",
      middlewares: [validateAndTransformBody(AutoRenewSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/domain",
      middlewares: [sellerAuth, validateAndTransformBody(SetDomainSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/domain/verify",
      middlewares: [sellerAuth],
    },
    {
      methods: ["DELETE"],
      matcher: "/sellers/me/domain",
      middlewares: [sellerAuth],
    },
    {
      // Store logo / banner photo, sent as base64 JSON (resized by the app first).
      methods: ["POST"],
      matcher: "/sellers/me/uploads",
      bodyParser: { sizeLimit: "3mb" },
      middlewares: [sellerAuth, validateAndTransformBody(UploadImageSchema)],
    },
    {
      // Add a product from a photo: AI suggests the name, description, category and type.
      methods: ["POST"],
      matcher: "/sellers/me/product-suggestions",
      bodyParser: { sizeLimit: "3mb" },
      middlewares: [sellerAuth, validateAndTransformBody(ProductSuggestionSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/payouts",
      middlewares: [sellerAuth, validateAndTransformBody(SetPayoutSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/store/sellers/:handle/checkout",
      middlewares: [validateAndTransformBody(CheckoutSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/store/sellers/:handle/shipping/quotes",
      middlewares: [validateAndTransformBody(LiveQuotesSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/orders/:id/book-courier",
      middlewares: [sellerAuth],
    },
    {
      // Shipbubble signs the exact bytes it sends, so keep the raw body for the signature check.
      methods: ["POST"],
      matcher: "/shipbubble/webhook",
      bodyParser: { preserveRawBody: true },
      middlewares: [],
    },
    {
      methods: ["POST"],
      matcher: "/store/interviews",
      bodyParser: { sizeLimit: "200kb" },
      middlewares: [validateAndTransformBody(SubmitInterviewSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/store/payments/verify",
      middlewares: [validateAndTransformBody(VerifyPaymentSchema)],
    },
    {
      // Stripe signs the exact bytes it sends, so keep the raw body for the signature check.
      methods: ["POST"],
      matcher: "/stripe/webhook",
      bodyParser: { preserveRawBody: true },
      middlewares: [],
    },
    {
      methods: ["POST"],
      matcher: "/sellers/me/stripe",
      middlewares: [sellerAuth, validateAndTransformBody(StripeConnectSchema)],
    },
    {
      // Paystack signs the exact bytes it sends, so keep the raw body for the signature check.
      methods: ["POST"],
      matcher: "/paystack/webhook",
      bodyParser: { preserveRawBody: true },
      middlewares: [],
    },
    {
      methods: ["POST"],
      matcher: "/admin/billing/prices",
      middlewares: [validateAndTransformBody(PlanPricesSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/admin/billing/settings",
      middlewares: [validateAndTransformBody(BillingSettingsSchema)],
    },
    {
      methods: ["POST"],
      matcher: "/admin/billing/sellers/:id/paid",
      middlewares: [validateAndTransformBody(MarkPaidSchema)],
    },
  ],
})

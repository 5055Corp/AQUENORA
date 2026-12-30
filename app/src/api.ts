// Talks to the AQUENORA backend (backend/ in this repo). Only used when VITE_API_URL is set;
// without it the app runs as the browser-only demo.

import type { CountryId, FontId, ThemeId } from './data';

export const API_URL: string = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
export const LIVE = API_URL !== '';

/**
 * The domain shops live under, e.g. "aquenora.com" → adirehouse.aquenora.com. Leave unset until
 * the domain points at the web server; store links then use store.html?shop=<handle> instead.
 */
export const STORE_DOMAIN: string = (import.meta.env.VITE_STORE_DOMAIN ?? '').toLowerCase().replace(/^\.+|\.+$/g, '');

/** True for a hostname that isn't AQUENORA's own (or a dev/hosting address), i.e. a seller's domain. */
export function isOwnDomain(host: string): boolean {
  const h = host.toLowerCase();
  if (h === 'localhost' || /^[\d.]+$/.test(h) || h.endsWith('.github.io') || h.endsWith('.up.railway.app')) return false;
  return !(STORE_DOMAIN && (h === STORE_DOMAIN || h.endsWith('.' + STORE_DOMAIN)));
}

/**
 * Where store pages send /store requests. On a seller's own domain (www.adirehouse.com) the
 * Cloudflare Worker (cloudflare/store-worker.js) passes /store/* on to the backend, so requests
 * stay on the same address and need no cross-site permission.
 */
function storeApi(): string {
  return typeof window !== 'undefined' && LIVE && STORE_DOMAIN && isOwnDomain(window.location.hostname) ? window.location.origin : API_URL;
}

/** Subdomains that are never shops (keep in sync with RESERVED in server.mjs). */
export const RESERVED_SUBDOMAINS = ['app', 'www', 'api', 'admin', 'mail', 'static', 'cdn', 'stores', 'store', 'shop', 'help', 'support', 'status', 'blog', 'docs', 'billing', 'pay', 'checkout', 'account', 'login', 'signup', 'aquenora', 'aqenora'];

/** A working link to a shop's store page. */
export function storeLink(handle: string): string {
  if (STORE_DOMAIN) return `https://${handle}.${STORE_DOMAIN}`;
  return new URL(`store.html?shop=${encodeURIComponent(handle)}`, window.location.href).href;
}

export type Accent = 'terracotta' | 'leaf' | 'indigo' | 'hibiscus';

export interface StoreCollection { id: string; name: string }

export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';
export type IdType = 'nin' | 'drivers_licence' | 'passport' | 'voters_card' | 'national_id';
export interface VerificationInfo {
  status: VerificationStatus;
  details: { type?: 'registered' | 'individual'; business_name?: string; cac_number?: string; id_type?: IdType; socials?: { instagram?: string; tiktok?: string; facebook?: string }; submitted_at?: string; reject_reason?: string | null } | null;
  verified_at: string | null;
}
export interface VerificationBody {
  type: 'registered' | 'individual';
  business_name?: string;
  cac_number?: string;
  id_type?: IdType;
  socials: { instagram?: string; tiktok?: string; facebook?: string };
  documents: { kind: 'cac' | 'id' | 'selfie'; mime_type: string; data: string }[];
}

/** Invites: who joined, how many have a live shop, and free months earned (one for every 3 live). */
export interface Referrals { link: string; joined: number; rewarded: number; live?: number; next_in?: number; per_month?: number; months?: number }

/** Someone the owner invited to help run the shop, with their own login. */
export interface TeamLogin { id: string; email: string; name: string; status: 'invited' | 'active'; joined_at: string | null; created_at: string }

export interface ApiSeller {
  id: string;
  email: string;
  name: string;
  handle: string;
  category: string;
  country_code: CountryId;
  city?: string | null;
  currency_code: string;
  sells_abroad: boolean;
  paystack_subaccount_code: string | null;
  theme: ThemeId;
  accent: Accent;
  font: FontId;
  announcement: string | null;
  onboarding_completed: boolean;
  /** Shown in AQUENORA's shopping search. */
  marketplace_listed?: boolean;
  /** Products sent to Google Shopping's free listings. */
  google_shopping?: boolean;
  /** The shop's returns policy in the seller's words (null = AQUENORA's default). */
  returns_policy?: string | null;
  /** The seller turned off the Monday "How your shop did" email. */
  weekly_report_off?: boolean;
  /** The seller turned off the "Running low" emails. */
  low_stock_email_off?: boolean;
  /** Anti-scam check by AQUENORA: only verified sellers can take payments. */
  verification_status?: VerificationStatus;
  /** Collections inside the store, in display order. */
  collections?: StoreCollection[] | null;
  /** Paused by AQUENORA (moderation). */
  suspended_at?: string | null;
  suspend_reason?: string | null;
  /** Full store design (see design.ts), or null if the seller hasn't customised it. */
  design: unknown;
  /** In-store pickup settings (see pickup.ts), or null if never set. */
  pickup: unknown;
  /** Size guide table (see sizeGuide.ts), or null. */
  size_guide?: unknown;
  /** Rate card: up to 3 pictures of the price list, on the store and booking page. */
  rate_card?: string[] | null;
  /** Outside the payout countries: buyers pay the seller directly (bank or mobile money details). */
  direct_pay?: { enabled: boolean; details: string; paypal?: string } | null;
  /** Food shops: customers order for a day and time (see food.ts). */
  food_orders?: import('./food').FoodSettings | null;
  /** Ship-from address and delivery options (see shipping.ts), or null if never set. */
  shipping: unknown;
  /** The bank account sales are paid into (set once Paystack is connected). */
  payout: Payout | null;
  /** Bookings (service providers only). null = never set up. */
  booking_settings?: BookingSettings | null;
  /** The "Appointment booked" email in the provider's words (null = AQUENORA's default). */
  booking_email?: BookingEmail | null;
}

// ---- bookings (service providers) ----
export type Day = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';
export interface BookingSettings {
  enabled: boolean;
  timezone: string;
  address: string;
  /** Where appointments happen: at your place, at the customer's (cleaners, mobile spas), or either. */
  where?: 'shop' | 'customer' | 'both';
  hours: Record<Day, { from: string; to: string }[]>;
  buffer_min: number;
  min_notice_min: number;
  days_ahead: number;
  cancel_hours: number;
  /** Shown for "Contact to book" services. */
  phone?: string;
  contact_email?: string;
  /** Blocked-off time: breaks, days off, holidays (once or repeating). */
  blocks?: TimeBlock[];
  /** Team members customers can book (salons with more than one stylist). */
  staff?: Staff[];
  calendar_key?: string;
}
/** Once: `date` (to `end_date`). Repeating: on `days`, from `date` (until `end_date`). Wall-clock times. */
export interface TimeBlock { id: string; label: string; all_day: boolean; from: string; to: string; date: string; end_date?: string | null; days?: Day[]; staff_id?: string | null }
export interface Staff { id: string; name: string; title?: string; service_ids: string[] | null; hours: Record<Day, { from: string; to: string }[]> | null; active: boolean }
export interface BookingEmail { subject: string; message: string }
export interface Service {
  id: string;
  name: string;
  description: string | null;
  duration_min: number;
  price: number;
  /** 'contact': listed, but customers get in touch to book (e.g. bridal). */
  payment: 'deposit' | 'full' | 'none' | 'contact';
  deposit_type: 'fixed' | 'percent';
  deposit_value: number;
  deposit: number;
  /** Extras the customer can add (more money and time), e.g. Hollywood waves. */
  addons?: Addon[];
  /** Up to 5 photos: sample shots or the package's rate card. */
  images?: string[];
  active: boolean;
  sort: number;
}
export interface Addon { id: string; name: string; price: number; duration_min: number }
export type ServiceInput = Partial<Pick<Service, 'name' | 'description' | 'duration_min' | 'price' | 'payment' | 'deposit_type' | 'deposit_value' | 'active' | 'images'>> & { addons?: (Omit<Addon, 'id'> & { id?: string })[] };
export type SellerBookingAction = 'complete' | 'no_show' | 'refunded' | 'cancel' | 'deposit_paid' | 'deposit_not_paid';
export interface SellerBooking {
  id: string;
  service_id: string;
  service_name: string;
  staff_id?: string | null;
  staff_name?: string | null;
  duration_min: number;
  starts_at: string;
  ends_at: string;
  status: 'confirmed' | 'cancelled' | 'completed' | 'no_show';
  customer_name: string;
  email: string;
  phone: string;
  note: string | null;
  /** The customer's address (providers who come to the customer). */
  address?: string | null;
  currency_code: string;
  price: number;
  deposit: number;
  paid: number;
  owed: number;
  tips: number;
  refund_due: number;
  refunded_at: string | null;
  cancelled_by: 'customer' | 'seller' | null;
  /** Paid to the provider directly (outside the payout countries). */
  direct_pay?: DirectBookingPay | null;
}
/** A deposit (or full price) the customer sends to the provider's bank or mobile money. */
export interface DirectBookingPay {
  status: 'awaiting' | 'received' | 'not_paid' | 'expired';
  amount: number;
  /** Unpaid by then: the booking is cancelled and the time freed. */
  pay_by: string;
  /** Put on the transfer so the provider knows who paid. */
  reference: string;
  /** The provider's bank / mobile money details (customer side, only while waiting). */
  details?: string | null;
}
/** Add a product from a photo: AI suggestions left this month and today. */
export interface PhotoAllowance {
  enabled: boolean;
  plan: 'free' | 'pro';
  per_month: number;
  used_this_month: number;
  /** What the seller can still use now (this month's and today's limit). */
  left: number;
  month_left: number;
  resets_at: string;
}

/** What the AI suggests from a product photo; the seller checks it before adding. */
export interface ProductSuggestion {
  name: string;
  description: string;
  category: string;
  subcategory: string | null;
}

export interface EmailAllowance {
  free_per_month: number;
  used_this_month: number;
  free_left: number;
  credits: number;
  price_per_email: number;
  currency_code: string;
  resets_at: string;
}
export interface CampaignSchedule {
  id: string;
  subject: string;
  message: string;
  audience: Audience;
  every: 'week' | 'month';
  next_run_at: string;
  active: boolean;
  last_sent_at: string | null;
  last_error: string | null;
}

export interface Payout {
  bank_name: string;
  bank_code: string;
  account_last4: string;
  account_name: string | null;
}

export interface Bank { name: string; code: string; /** Flutterwave: a mobile money wallet, not a bank. */ mobile_money?: boolean }

/** The delivery option a buyer chose (price in the seller's currency). */
export interface OrderShipping { carrier: string; name: string; price: number; days: string; /** The bag's weight at checkout. */ weight_kg?: number | null }
export interface OrderAddress { address: string; city: string; region: string; postal_code: string; country: string }

/** A digital product's downloads (the seller's view): private files and/or a link. */
export interface DigitalFile { id: string; name: string; size: number; mime: string }
export interface Digital { files: DigitalFile[]; link: string | null }
/** What buyers see before paying: names and sizes only. */
export interface DigitalPreview { files: { name: string; size: number; mime: string }[]; has_link: boolean }

export interface ApiProduct {
  id: string;
  title: string;
  /** Its address on the store page: <shop>.aquenora.com/p/<handle>. */
  handle?: string;
  price: number;
  currency_code: string | null;
  stock: number;
  /** What one item costs the seller; null until they enter it. */
  cost_price: number | null;
  status: string;
  /** Photo addresses; the first is the main photo. */
  images?: string[];
  thumbnail?: string | null;
  description?: string | null;
  options?: import('./options').ProductOptions | null;
  made_to_order_days?: number | null;
  note_prompt?: string | null;
  /** Lowest price with options. */
  from_price?: number;
  /** Ids of the store's collections this product is in. */
  collections?: string[];
  category?: string | null;
  subcategory?: string | null;
  /** Hidden from buyers by AQUENORA, with the reason. */
  hidden?: boolean;
  hidden_reason?: string | null;
  /** Digital download: the seller's own products show the files; the store page only a preview. */
  digital?: Digital | DigitalPreview | null;
  /** Weight and box size for couriers; null = the shop's usual parcel. */
  parcel?: import('./shipping').Parcel | null;
  /** "Warn me at" number for low stock alerts (0 = off); the seller's own products only. */
  warn_at?: number;
  daily_limit?: number | null;
  notice_days?: number;
}

export type SellerOrderStatus = 'new' | 'shipped' | 'delivered' | 'ready' | 'collected' | 'canceled';

export interface ApiOrder {
  id: string;
  display_id: number;
  created_at: string;
  customer_name: string | null;
  email: string | null;
  currency_code: string;
  status: SellerOrderStatus;
  international: boolean;
  fulfillment?: 'delivery' | 'pickup' | 'digital';
  shipping?: OrderShipping | null;
  phone?: string | null;
  address?: OrderAddress | null;
  display_currency?: string | null;
  items: { title: string; quantity: number; unit_price: number; options?: { name: string; value: string }[]; note?: string | null }[];
  /** Items after any discount code. */
  total: number;
  discount?: { code: string; amount: number } | null;
  /** Paid directly to the seller: "awaiting" until they mark it paid. */
  direct_pay?: 'awaiting' | 'received' | null;
  /** Food orders: the day and time slot it's for. */
  food_slot?: { date: string; from: string; to: string } | null;
  /** The courier and waybill number, once added. */
  tracking?: OrderTracking | null;
  /** Delivery paid with a live courier price: the seller books the pickup ("to_book"), then it's booked. */
  courier_booking?: CourierBooking | null;
}

export interface CourierBooking { status: 'to_book' | 'booked'; shipment_status: string | null }

/** A parcel's courier and waybill number; url = the courier's own tracking page, when there is one. */
export interface OrderTracking {
  carrier: import('./shipping').TrackingCarrier;
  carrier_name: string;
  number: string;
  url: string | null;
  added_at: string | null;
}

export type Period = '7d' | '30d' | 'all';

export interface Finance {
  currency_code: string;
  period: Period;
  granularity: 'day' | 'month';
  commission_rate: number;
  fee_basis: 'estimate' | 'actual';
  totals: {
    orders: number;
    items_sold: number;
    revenue: number;
    cost_of_goods: number;
    payment_fees: number;
    platform_fees: number;
    profit: number;
    items_missing_cost: number;
  };
  series: { date: string; revenue: number; profit: number }[];
  /** Free plan: charts and profit per product are hidden (Pro feature). */
  locked?: boolean;
  by_product: { product_id: string | null; title: string; quantity: number; revenue: number; cost: number; profit: number }[];
}

export type Audience = 'all' | 'repeat' | 'lapsed';

export interface PlanInfo {
  plan: 'free' | 'pro';
  status: 'free' | 'trial' | 'paid';
  trial_ends_at: string | null;
  pro_paid_until: string | null;
  trial_used: boolean;
  show_badge: boolean;
  commission_percent: number;
  features: { custom_domain: boolean; full_financials: boolean; campaign_interval_days: number };
}

export interface ProBilling {
  card_payments: boolean;
  /** What the card is charged each month (may be converted to AQUENORA's Paystack currency). */
  charge: { amount: number; currency_code: string } | null;
  card: { brand: string | null; last4: string | null; exp_month: string | null; exp_year: string | null } | null;
  auto_renew: boolean;
  next_charge_at: string | null;
  failures: number;
  last_error: string | null;
}

export interface DomainInfo {
  name: string;
  connected: boolean;
  records: { type: string; host: string; value: string; note: string }[];
}

export interface PlanResponse {
  plan: PlanInfo;
  price: { currency_code: string; monthly_price: number } | null;
  settings: { free_commission_percent: number; pro_commission_percent: number; trial_days: number };
  domain: DomainInfo | null;
  buy_domain_url: string;
  /** Pro is paid by card through Paystack and renews monthly. */
  billing: ProBilling;
  /** Only from the verify call. */
  connected?: boolean;
  /** Only from the verify call: HTTPS certificate progress at Cloudflare ("off" = not automated). */
  https?: 'active' | 'pending' | 'error' | 'off';
}

export interface Customer {
  email: string;
  name: string | null;
  orders: number;
  total_spent: number;
  first_order_at: string;
  last_order_at: string;
  subscribed: boolean;
}

export interface Campaign {
  id: string;
  subject: string;
  message: string;
  audience: Audience;
  recipient_count: number;
  sent_count: number;
  failed_count: number;
  sent_at: string | null;
}

/** An error from the backend, with a message that's fine to show the seller. */
export class ApiError extends Error {
  status: number;
  /** e.g. 'device_unverified': this phone or computer must be confirmed with an emailed code. */
  type: string;
  constructor(status: number, message: string, type = '') {
    super(message);
    this.status = status;
    this.type = type;
  }
}

/** This device's random id, so AQUENORA can ask for an emailed code when a seller signs in somewhere new. */
export function deviceId(): string {
  try {
    let id = localStorage.getItem('aq-device');
    if (!id || !/^[A-Za-z0-9-]{16,64}$/.test(id)) {
      id = crypto.randomUUID();
      localStorage.setItem('aq-device', id);
    }
    return id;
  } catch {
    return 'nostorage-' + Math.random().toString(36).slice(2).padEnd(12, '0');
  }
}

/** "iPhone", "Chrome on Mac"... shown in the sign-in code email. */
export function deviceName(): string {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : '';
  const app = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() ? 'AQUENORA app'
    : /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'a browser';
  return os ? `${app} on ${os}` : app;
}

/** Uploads a file for a digital product (privately), with progress from 0 to 1. Up to 200 MB. */
export function uploadDigitalFile(token: string, file: File, onProgress?: (p: number) => void): Promise<DigitalFile> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_URL}/sellers/me/digital-files`);
    xhr.setRequestHeader('authorization', `Bearer ${token}`);
    xhr.setRequestHeader('x-aq-device', deviceId());
    xhr.setRequestHeader('x-file-name', encodeURIComponent(file.name));
    xhr.setRequestHeader('content-type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = e => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    xhr.onload = () => {
      let data: { file?: DigitalFile; message?: string } = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300 && data.file) resolve(data.file);
      else reject(new ApiError(xhr.status, data.message ?? 'Could not upload the file. Please try again.'));
    };
    xhr.onerror = () => reject(new ApiError(0, "Can't reach AQUENORA right now. Check your internet connection and try again."));
    xhr.send(file);
  });
}

async function request<T>(path: string, init: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: init.method ?? (init.body ? 'POST' : 'GET'),
      headers: {
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
        ...(path.startsWith('/sellers') ? { 'x-aq-device': deviceId() } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Can't reach AQUENORA right now. Check your internet connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, friendly(res.status, path, data?.message), typeof data?.type === 'string' ? data.type : '');
  }
  return data as T;
}

function friendly(status: number, path: string, message?: string): string {
  if (path.startsWith('/auth/seller/emailpass/register') && message?.toLowerCase().includes('exists')) {
    return 'There is already a store with this email. Log in instead.';
  }
  if (path.startsWith('/auth/seller/emailpass') && status === 401) {
    return 'That email and password don’t match. Try again.';
  }
  if (status === 401) return 'Please log in again.';
  if (message && status < 500) return message;
  return 'Something went wrong on our side. Please try again.';
}

/** Reads the seller id from a login token, without verifying it (the server does that). */
export function sellerIdFromToken(token: string): string {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.actor_id === 'string' ? payload.actor_id : '';
  } catch {
    return '';
  }
}

/** Medusa's publishable key: required by the public /store routes the store page uses. */
const PUBLISHABLE_KEY: string = import.meta.env.VITE_MEDUSA_PUBLISHABLE_KEY ?? '';

export interface PublicStore {
  store: Pick<ApiSeller, 'id' | 'name' | 'handle' | 'category' | 'country_code' | 'city' | 'size_guide' | 'returns_policy' | 'currency_code' | 'sells_abroad' | 'theme' | 'accent' | 'font' | 'announcement' | 'design' | 'collections'> & { show_badge?: boolean; pickup?: unknown; accepts_payments?: boolean; pay_direct?: boolean; payment_provider?: 'paystack' | 'flutterwave' | 'stripe' | null; service_fee_percent?: number; verified?: boolean; top_seller?: boolean; bookings?: boolean; food_orders?: { enabled: boolean; catering: boolean } | null; rating?: { average: number; count: number }; shipping?: { ships_from: string | null; options: unknown[]; excluded?: string[]; cutoff?: string | null; parcel_kg?: number | null; live?: boolean } };
  products: ApiProduct[];
}

/** The public data for one store page. 404 means there is no store at that address. */
/** Store visits: this week day by day (oldest first), last week's total, and sources. */
export interface VisitStats { days: string[]; by_day: number[]; week: number; previous_week: number; sources: Record<string, number> }

export type VisitSource = 'whatsapp' | 'instagram' | 'facebook' | 'tiktok' | 'google' | 'qr' | 'aquenora' | 'direct' | 'other';

/** Counts one store visit (only a count by source is kept). Never throws. */
export function recordVisit(handle: string, source: VisitSource) {
  fetch(`${storeApi()}/store/sellers/${encodeURIComponent(handle)}/visit`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-publishable-api-key': PUBLISHABLE_KEY },
    body: JSON.stringify({ source }),
    keepalive: true,
  }).catch(() => {});
}

/** An order's progress for the buyer (from their tracking link). */
export interface TrackedOrder {
  order: {
    display_id: number;
    created_at: string;
    status: 'new' | 'shipped' | 'delivered' | 'ready' | 'collected' | 'canceled';
    fulfillment: 'delivery' | 'pickup' | 'digital';
    currency_code: string;
    items: { title: string; quantity: number; unit_price: number; note: string | null }[];
    total: number;
    discount?: { code: string; amount: number } | null;
    service_fee?: number | null;
    shipping: { name: string; price: number; days: string } | null;
    made_to_order_days: number | null;
    tracking?: OrderTracking | null;
    place: string | null;
    pickup_address: string | null;
    /** Paid directly to the shop: its details stay here until the shop confirms the money arrived. */
    pay_direct?: { status: 'awaiting' | 'received'; details: string | null } | null;
  };
  store: { name: string; handle: string; whatsapp: string | null };
  dispute: Dispute | null;
  /** Digital products: files (with downloads left) and links, after paying. */
  downloads?: { files: { id: string; name: string; size: number; mime: string; item: string; left: number; url: string }[]; links: { item: string; url: string }[]; expires_at: string; expired: boolean } | null;
}

/** A buyer's problem with an order. Sellers refund buyers directly; AQUENORA can step in. */
export type DisputeReason = 'not_arrived' | 'wrong_item' | 'damaged' | 'not_as_described' | 'other';
export interface Dispute {
  id: string;
  order_id: string;
  order_display_id: number;
  reason: DisputeReason;
  reason_label: string;
  status: 'open' | 'replied' | 'refunded' | 'escalated' | 'resolved';
  messages: { from: 'buyer' | 'seller' | 'aquenora'; text: string; at: string; files?: string[] }[];
  refund: { amount: number; note?: string; at: string; file?: string } | null;
  decision: { outcome: 'refund_required' | 'seller'; note: string; amount?: number; due?: string } | null;
  reply_by: string;
  can_escalate: boolean;
}
export interface PhotoFile { mime_type: string; data: string }

async function storeSend<T>(path: string, method: 'POST' | 'PATCH', body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${storeApi()}${path}`, { method, headers: { 'content-type': 'application/json', 'x-publishable-api-key': PUBLISHABLE_KEY }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "Can't reach the shop right now. Check your internet connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { message?: string }).message ?? 'Something went wrong. Please try again.');
  return data as T;
}

export const openDispute = (token: string, body: { reason: DisputeReason; message: string; files?: PhotoFile[] }) =>
  storeSend<{ dispute: Dispute }>(`/store/orders/track/${encodeURIComponent(token)}/dispute`, 'POST', body);
export const buyerDisputeAction = (token: string, body: { action: 'message' | 'confirm' | 'escalate'; text?: string; files?: PhotoFile[] }) =>
  storeSend<{ dispute: Dispute }>(`/store/orders/track/${encodeURIComponent(token)}/dispute`, 'PATCH', body);
export const buyerDisputeFileUrl = (token: string, file: string) => `${storeApi()}/store/orders/track/${encodeURIComponent(token)}/dispute/files/${file}`;
/** "Email me when it's back": a shopper waits for a sold-out product (or one choice of it). */
export const notifyWhenBack = (productId: string, body: { email: string; choice?: string }) =>
  storeSend<{ waiting: true }>(`/store/products/${encodeURIComponent(productId)}/notify`, 'POST', body);
export const reportProduct = (productId: string, body: { reason: 'counterfeit' | 'prohibited' | 'misleading' | 'offensive' | 'scam' | 'other'; note?: string }) =>
  storeSend<{ reported: true }>(`/store/products/${encodeURIComponent(productId)}/report`, 'POST', body);

// ---- bookings: the customer side (store page) ----
export type PayChoice = 'deposit' | 'full' | 'later';
export interface BookingPage {
  shop: { name: string; handle: string; address: string; payment_provider?: 'paystack' | 'flutterwave' | 'stripe' | null; where?: 'shop' | 'customer' | 'both'; timezone: string; cancel_hours: number; days_ahead: number; currency_code: string; phone?: string | null; email?: string | null; rate_card?: string[] };
  fee_percent: number;
  /** Deposits and full payments go to the provider directly (bank / mobile money), shown after booking. */
  pay_direct?: boolean;
  staff?: { id: string; name: string; title: string | null; service_ids: string[] | null }[];
  services: (Service & { pay_choices: PayChoice[] })[];
}
export interface CustomerBooking {
  id: string; service_id?: string; service_name: string; staff_id?: string | null; staff_name?: string | null; duration_min: number; starts_at: string; ends_at: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'completed' | 'no_show'; customer_name: string; currency_code: string;
  price: number; paid: number; owed: number; tips: number; refund_due: number; refunded: boolean; can_change: boolean; cancel_hours: number; timezone: string;
  discount?: { code: string; amount: number } | null;
  /** The customer's address when the provider comes to them. */
  address?: string | null;
  direct_pay?: DirectBookingPay | null;
  shop: { name: string; handle: string; address: string };
}
async function storeGet<T>(path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${storeApi()}${path}`, { headers: { 'x-publishable-api-key': PUBLISHABLE_KEY } });
  } catch {
    throw new ApiError(0, "Can't reach the shop right now. Check your internet connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { message?: string }).message ?? 'Something went wrong. Please try again.');
  return data as T;
}
export const bookingApi = {
  page: (handle: string) => storeGet<BookingPage>(`/store/sellers/${encodeURIComponent(handle)}/booking`),
  slots: (handle: string, serviceId: string, date: string, addons: string[] = [], staff?: string | null) =>
    storeGet<{ slots: string[] }>(`/store/sellers/${encodeURIComponent(handle)}/booking/slots?service_id=${encodeURIComponent(serviceId)}&date=${date}${addons.length ? `&addons=${addons.map(encodeURIComponent).join(',')}` : ''}${staff ? `&staff=${encodeURIComponent(staff)}` : ''}`),
  book: (handle: string, body: { service_id: string; starts_at: string; name: string; email: string; phone: string; note?: string; address?: string; pay: PayChoice; return_url: string; marketing_opt_in?: boolean; addon_ids?: string[]; staff_id?: string | null; discount_code?: string }) =>
    storeSend<{ booking: CustomerBooking; token: string; payment_url: string | null }>(`/store/sellers/${encodeURIComponent(handle)}/booking`, 'POST', body),
  verify: (reference: string) => storeSend<{ status: 'paid' | 'pending' | 'failed'; kind: string; booking: CustomerBooking; token: string }>('/store/booking-payments/verify', 'POST', { reference }),
  get: (token: string) => storeGet<{ booking: CustomerBooking; online: boolean; fee_percent: number }>(`/store/bookings/${encodeURIComponent(token)}`),
  act: (token: string, body: { action: 'cancel' } | { action: 'reschedule'; starts_at: string } | { action: 'pay_balance'; return_url: string } | { action: 'tip'; amount: number; return_url: string }) =>
    storeSend<{ booking?: CustomerBooking; payment_url?: string }>(`/store/bookings/${encodeURIComponent(token)}`, 'POST', body),
  /** Free times to move this booking to (its own length and team member). */
  moveSlots: (token: string, date: string) => storeGet<{ slots: string[] }>(`/store/bookings/${encodeURIComponent(token)}/slots?date=${date}`),
  calendarFile: (token: string) => `${storeApi()}/bookings/${encodeURIComponent(token)}/calendar`,
};

// ---- customer reviews ----
export interface RatingSummary { average: number; count: number; /** How many of 5, 4, 3, 2, 1 stars. */ counts: [number, number, number, number, number] }
export interface PublicReview {
  id: string;
  rating: number;
  body: string | null;
  name: string;
  photo: string | null;
  item_title: string;
  source: 'order' | 'booking';
  product_ids: string[];
  service_id: string | null;
  staff_name: string | null;
  posted_at: string | null;
  reply: string | null;
  replied_at: string | null;
}
export interface SellerReview extends PublicReview { status: 'posted' | 'hidden'; report_status: 'none' | 'open' | 'kept'; report_reason: string | null; reported_at: string | null }
export interface ReviewInvite {
  review: { status: 'waiting' | 'asked' | 'posted'; source: 'order' | 'booking'; item_title: string; staff_name: string | null; suggested_name: string | null; posted: PublicReview | null };
  shop: { name: string; handle: string; accent: Accent | null };
}
export const reviewApi = {
  list: (handle: string) => storeGet<{ summary: RatingSummary; reviews: PublicReview[] }>(`/store/sellers/${encodeURIComponent(handle)}/reviews`),
  invite: (token: string) => storeGet<ReviewInvite>(`/store/reviews/${encodeURIComponent(token)}`),
  post: (token: string, body: { rating: number; body?: string; name: string; photo?: { mime_type: string; data: string } | null }) =>
    storeSend<{ review: PublicReview }>(`/store/reviews/${encodeURIComponent(token)}`, 'POST', body),
};

// ---- discount codes ----
export interface DiscountInput {
  code: string;
  kind: 'percent' | 'amount';
  value: number;
  applies_to: 'all' | 'chosen';
  item_ids?: string[] | null;
  ends_at?: string | null;
  min_order?: number | null;
  once_per_customer?: boolean;
  max_uses?: number | null;
  active?: boolean;
}
export interface Discount extends Required<Omit<DiscountInput, 'item_ids' | 'ends_at' | 'min_order' | 'max_uses'>> {
  id: string;
  item_ids: string[];
  ends_at: string | null;
  min_order: number | null;
  max_uses: number | null;
  status: 'active' | 'paused' | 'ended' | 'used_up';
  uses: number;
  sales: number;
  created_at: string | null;
}
/** A code applied at checkout or on the booking page. */
export interface AppliedDiscount { code: string; amount: number; kind?: 'percent' | 'amount'; value?: number }
export const discountApi = {
  /** "Apply": the money off this bag (items) or booking (service_id + addon_ids), or an error saying why not. */
  preview: (handle: string, body: { code: string; email?: string; items?: { product_id: string; quantity: number; choices?: string[] }[]; service_id?: string; addon_ids?: string[] }) =>
    storeSend<{ discount: AppliedDiscount }>(`/store/sellers/${encodeURIComponent(handle)}/discount`, 'POST', body),
};

export async function fetchTracking(token: string): Promise<TrackedOrder> {
  let res: Response;
  try {
    res = await fetch(`${storeApi()}/store/orders/track/${encodeURIComponent(token)}`, { headers: { 'x-publishable-api-key': PUBLISHABLE_KEY } });
  } catch {
    throw new ApiError(0, "Can't reach the shop right now. Check your internet connection and try again.");
  }
  if (res.status === 404) throw new ApiError(404, "We couldn't find that order. Check the link in your email.");
  if (!res.ok) throw new ApiError(res.status, 'Your order could not be loaded. Please try again.');
  return res.json();
}

export async function fetchPublicStore(handle: string): Promise<PublicStore> {
  let res: Response;
  try {
    res = await fetch(`${storeApi()}/store/sellers/${encodeURIComponent(handle)}`, {
      headers: { 'x-publishable-api-key': PUBLISHABLE_KEY },
    });
  } catch {
    throw new ApiError(0, "Can't reach this store right now. Check your internet connection and try again.");
  }
  if (res.status === 404) throw new ApiError(404, 'not found');
  if (!res.ok) throw new ApiError(res.status, 'This store could not be loaded. Please try again.');
  return res.json();
}

export interface CheckoutRequest {
  email: string;
  name: string;
  phone: string;
  fulfillment: 'delivery' | 'pickup' | 'digital';
  address?: string;
  city?: string;
  region?: string;
  postal_code?: string;
  country?: string;
  shipping_option_id?: string;
  /** A live courier price chosen instead (from fetchDeliveryQuotes). */
  shipping_quote?: string;
  display_currency?: string;
  marketing_opt_in: boolean;
  /** A shop discount code (checked again by the server). */
  discount_code?: string;
  return_url: string;
  items: { product_id: string; quantity: number; choices?: string[]; note?: string }[];
  /** Food shops: the day and time slot the order is for. */
  food_slot?: { date: string; from: string };
}

export interface CheckoutLine { product_id: string; title: string; quantity: number; unit_price: number }

export type PaymentResult =
  | { status: 'paid'; order: { id: string; display_id: number }; checkout: { amount: number; currency_code: string; fulfillment: 'delivery' | 'pickup' | 'digital'; items: CheckoutLine[]; shipping?: OrderShipping | null; discount?: AppliedDiscount | null; service_fee?: number | null }; track_token?: string }
  | { status: 'pending' | 'failed'; message: string; checkout: { amount: number; fulfillment: 'delivery' | 'pickup' | 'digital'; items: CheckoutLine[] } | null };

/** POSTs to a public /store route; errors carry the backend's message (e.g. "Only 2 left of Kimono."). */
async function storePost<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${storeApi()}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-publishable-api-key': PUBLISHABLE_KEY },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Can't reach the shop right now. Check your internet connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, res.status < 500 && data?.message ? data.message : 'Something went wrong. Please try again.');
  return data as T;
}

/** Sends a potential seller's interview answers (market research). */
export const submitInterview = (body: {
  version: string;
  answers: { id: string; section: string; question: string; answer: string | string[] }[];
  name?: string; phone?: string; email?: string;
  contact_ok: boolean; wants_early_access: boolean;
  country?: string; source?: string; website?: string;
}) => storePost<{ ok: boolean }>('/store/interviews', body);

/** Starts paying: returns Paystack's payment page to send the buyer to. */
/** Food shops: the days and time slots customers can order for, what's already ordered, and each product's limit. */
export interface FoodSlots {
  slot_minutes: number;
  same_day_cutoff: string | null;
  catering: boolean;
  days: { date: string; slots: { from: string; to: string }[]; closed: string | null }[];
  used: Record<string, Record<string, number>>;
  limits: Record<string, { daily_limit: number | null; notice_days: number }>;
}
export async function fetchFoodSlots(handle: string): Promise<FoodSlots> {
  const res = await fetch(`${storeApi()}/store/sellers/${encodeURIComponent(handle)}/food`, { headers: { 'x-publishable-api-key': PUBLISHABLE_KEY } }).catch(() => null);
  if (!res?.ok) throw new ApiError(res?.status ?? 0, "Couldn't load the times. Please try again.");
  return res.json();
}
export interface CateringBody { name: string; email: string; phone: string; occasion: string; event_date: string; guests: number; menu: string; budget?: string; service: 'delivery' | 'pickup'; address?: string }
export const sendCateringRequest = (handle: string, body: CateringBody) =>
  storePost<{ id: string }>(`/store/sellers/${encodeURIComponent(handle)}/catering`, body);

export const startCheckout = (handle: string, body: CheckoutRequest) =>
  storePost<{ reference: string; authorization_url: string; direct?: undefined } | DirectOrder>(`/store/sellers/${encodeURIComponent(handle)}/checkout`, body);

/** A courier's live price for the buyer's address; quote goes back with the checkout. */
export interface DeliveryQuote { name: string; price: number; days: string; quote: string }

/** "Get delivery prices": couriers' live prices for this address and bag (shops with live courier prices). */
export const fetchDeliveryQuotes = (handle: string, body: { name: string; email: string; phone: string; address: string; city: string; region?: string; country: string; items: { product_id: string; quantity: number; choices?: string[] }[] }) =>
  storePost<{ quotes: DeliveryQuote[]; currency_code: string }>(`/store/sellers/${encodeURIComponent(handle)}/shipping/quotes`, body);

/** Checkout at a shop buyers pay directly: the order is placed, and these are the shop's payment details. */
export interface DirectOrder { reference: string; direct: true; pay_to: string; /** Sellers abroad: Pay with PayPal for the exact amount. */ paypal_url?: string | null; order: { id: string; display_id: number }; track_token: string; amount: number; currency_code: string }

/** After Paystack sends the buyer back: did the payment go through? */
export const verifyPayment = (reference: string) => storePost<PaymentResult>('/store/payments/verify', { reference });

/** Exchange rates (units per USD) for showing prices in buyers' currencies; null if unavailable. */
export async function fetchRates(): Promise<Record<string, number> | null> {
  try {
    const res = await fetch(`${storeApi()}/store/rates`, { headers: { 'x-publishable-api-key': PUBLISHABLE_KEY } });
    if (!res.ok) return null;
    const j = (await res.json()) as { rates?: Record<string, number> };
    return j.rates ?? null;
  } catch {
    return null;
  }
}

/** Which store a seller's own domain opens (null if none is connected). */
export async function fetchHandleForDomain(host: string): Promise<string | null> {
  try {
    const res = await fetch(`${storeApi()}/store/domains/${encodeURIComponent(host)}`, { headers: { 'x-publishable-api-key': PUBLISHABLE_KEY } });
    if (!res.ok) return null;
    return ((await res.json()) as { handle?: string }).handle ?? null;
  } catch {
    return null;
  }
}

export const api = {
  register: (email: string, password: string) =>
    request<{ token: string }>('/auth/seller/emailpass/register', { body: { email, password } }),
  login: (email: string, password: string) =>
    request<{ token: string }>('/auth/seller/emailpass', { body: { email, password } }),
  /** A fresh token; after creating the store it carries the new seller id. */
  refresh: (token: string) => request<{ token: string }>('/auth/token/refresh', { method: 'POST', token }),

  /** Email a 6-digit code to confirm this device. */
  sendDeviceCode: (token: string) => request<{ sent_to: string }>('/sellers/me/device-code', { token, body: { device_name: deviceName() } }),
  verifyDeviceCode: (token: string, code: string) => request<{ trusted: true }>('/sellers/me/device-code/verify', { token, body: { code } }),
  savePushToken: (token: string, push: string) => request<{ saved: boolean }>('/sellers/me/push-token', { token, body: { token: push } }),
  forgetPushToken: (token: string, push: string) => request<{ saved: boolean }>('/sellers/me/push-token', { token, method: 'DELETE', body: { token: push } }),
  /** The seller's invite link and how many friends joined / made a first sale. */
  referrals: (token: string) => request<Referrals>('/sellers/me/referrals', { token }),
  createSeller: (token: string, body: { name: string; category: string; country_code: CountryId; city?: string; sells_abroad: boolean; referral?: string; invite?: string }) =>
    request<{ seller: ApiSeller }>('/sellers', { body, token }),
  me: (token: string) => request<{ seller: ApiSeller; staff?: { id: string; name: string } | null }>('/sellers/me', { token }),
  /** Team logins (owner only): people who can run the shop with their own login. */
  teamLogins: (token: string) => request<{ staff: TeamLogin[] }>('/sellers/me/staff', { token }),
  inviteTeamLogin: (token: string, body: { email: string; name: string }) => request<{ staff: TeamLogin }>('/sellers/me/staff', { token, body }),
  removeTeamLogin: (token: string, id: string) => request<{ removed: true }>(`/sellers/me/staff/${encodeURIComponent(id)}`, { token, method: 'DELETE' }),
  /** The invite behind a ?staff= link: which shop, and the email it was sent to. */
  teamInvite: (invite: string) => request<{ invite: { shop: string; email: string; name: string; accepted: boolean } }>(`/sellers/staff-invites/${encodeURIComponent(invite)}`),
  /** "Claim your shop": the draft shop behind a ?claim= link, and declining it (deletes the draft). */
  claimInvite: (invite: string) => request<{ invite: ClaimInvite }>(`/sellers/shop-invites/${encodeURIComponent(invite)}`),
  declineClaim: (invite: string) => request<{ deleted: true }>(`/sellers/shop-invites/${encodeURIComponent(invite)}/decline`, { method: 'POST' }),
  joinTeam: (token: string, invite: string) => request<{ joined: true }>(`/sellers/staff-invites/${encodeURIComponent(invite)}/accept`, { token, method: 'POST' }),
  deleteAccount: (token: string) => request<{ deleted: true }>('/sellers/me', { method: 'DELETE', token }),
  verification: (token: string) => request<{ verification: VerificationInfo }>('/sellers/me/verification', { token }),
  submitVerification: (token: string, body: VerificationBody) =>
    request<{ verification: VerificationInfo }>('/sellers/me/verification', { body, token }),
  updateMe: (token: string, body: Partial<Omit<ApiSeller, 'id' | 'email' | 'currency_code' | 'paystack_subaccount_code' | 'payout'>>) =>
    request<{ seller: ApiSeller }>('/sellers/me', { body, token }),

  products: (token: string) => request<{ products: ApiProduct[] }>('/sellers/me/products', { token }),
  addProduct: (token: string, body: { title: string; price: number; description?: string; stock?: number; cost_price?: number; images?: string[]; options?: import('./options').ProductOptions | null; made_to_order_days?: number | null; note_prompt?: string | null; collections?: string[]; digital?: Digital | null; category?: string | null; subcategory?: string | null; parcel?: import('./shipping').Parcel | null; warn_at?: number | null }) =>
    request<{ product: ApiProduct }>('/sellers/me/products', { body, token }),
  /** Many products at once, from the seller's spreadsheet. */
  importProducts: (token: string, products: import('./productCsv').ImportRow[]) =>
    request<{ created: number; failed: { row: number; title: string; message: string }[] }>('/sellers/me/product-imports', { body: { products }, token }),
  updateProduct: (token: string, id: string, body: { title?: string; price?: number; stock?: number; cost_price?: number | null; images?: string[]; description?: string; options?: import('./options').ProductOptions | null; made_to_order_days?: number | null; note_prompt?: string | null; collections?: string[]; digital?: Digital | null; category?: string | null; subcategory?: string | null; parcel?: import('./shipping').Parcel | null; warn_at?: number | null; daily_limit?: number | null; notice_days?: number | null }) =>
    request<{ product: ApiProduct }>(`/sellers/me/products/${encodeURIComponent(id)}`, { body, token }),
  deleteProduct: (token: string, id: string) => request<{ id: string; deleted: true }>(`/sellers/me/products/${id}`, { token, method: 'DELETE' }),
  disputes: (token: string) => request<{ disputes: Dispute[] }>('/sellers/me/disputes', { token }),
  /** Shoppers waiting for a sold-out product: { productId: { choice ('' = the product): count } }. */
  stockAlerts: (token: string) => request<{ waiting: Record<string, Record<string, number>> }>('/sellers/me/stock-alerts', { token }),
  disputeAction: (token: string, id: string, body: { action: 'message' | 'refunded'; text?: string; amount?: number; files?: PhotoFile[] }) =>
    request<{ dispute: Dispute }>(`/sellers/me/disputes/${id}`, { token, body }),
  /** A dispute photo as an object URL (the request needs the seller's login). */
  disputeFile: async (token: string, id: string, file: string) => {
    const res = await fetch(`${API_URL}/sellers/me/disputes/${id}/files/${file}`, { headers: { authorization: `Bearer ${token}`, 'x-aq-device': deviceId() } });
    if (!res.ok) throw new ApiError(res.status, 'Could not load the photo.');
    return URL.createObjectURL(await res.blob());
  },

  orders: (token: string) => request<{ orders: ApiOrder[] }>('/sellers/me/orders', { token }),
  updateOrder: (token: string, id: string, status: 'shipped' | 'delivered' | 'ready' | 'collected') =>
    request<{ order: ApiOrder }>(`/sellers/me/orders/${encodeURIComponent(id)}`, { body: { status }, token }),
  setOrderTracking: (token: string, id: string, tracking: { carrier: import('./shipping').TrackingCarrier; number: string; url?: string | null } | null) =>
    request<{ order: ApiOrder }>(`/sellers/me/orders/${encodeURIComponent(id)}/tracking`, { body: { tracking }, token }),
  /** Books the courier the buyer paid for at checkout (live courier prices). */
  bookCourier: (token: string, id: string) =>
    request<{ order: ApiOrder }>(`/sellers/me/orders/${encodeURIComponent(id)}/book-courier`, { body: {}, token }),
  /** Food shops: catering quote requests, and marking one replied or done. */
  catering: (token: string) => request<{ requests: CateringRequest[] }>('/sellers/me/catering', { token }),
  cateringStatus: (token: string, id: string, status: 'new' | 'replied' | 'done') =>
    request<{ request: CateringRequest }>(`/sellers/me/catering/${encodeURIComponent(id)}`, { body: { status }, token }),
  /** A "pay the shop directly" order: the money arrived (paid) or never came (not-paid: cancelled, back in stock). */
  directPayment: (token: string, id: string, outcome: 'paid' | 'not-paid') =>
    request<{ order: ApiOrder }>(`/sellers/me/orders/${encodeURIComponent(id)}/${outcome}`, { body: {}, token }),

  finance: (token: string, period: Period) => request<Finance>(`/sellers/me/finance?period=${period}`, { token }),

  customers: (token: string) =>
    request<{ customers: Customer[]; audiences: Record<Audience, number> }>('/sellers/me/customers', { token }),
  campaigns: (token: string) => request<{ campaigns: Campaign[] }>('/sellers/me/campaigns', { token }),
  plan: (token: string) => request<PlanResponse>('/sellers/me/plan', { token }),
  visits: (token: string) => request<{ visits: VisitStats }>('/sellers/me/visits', { token }),
  startTrial: (token: string) => request<PlanResponse>('/sellers/me/plan/trial', { method: 'POST', token }),
  /** Starts paying for Pro by card: returns Paystack's payment page. */
  upgrade: (token: string, return_url: string) =>
    request<{ reference: string; authorization_url: string; amount: number; currency_code: string }>('/sellers/me/plan/upgrade', { body: { return_url }, token }),
  confirmPro: (token: string, reference: string) =>
    request<PlanResponse & { status: 'paid' | 'pending' | 'failed'; message?: string }>('/sellers/me/plan/confirm', { body: { reference }, token }),
  autoRenew: (token: string, on: boolean) => request<PlanResponse>('/sellers/me/plan/auto-renew', { body: { on }, token }),
  setDomain: (token: string, domain: string) => request<PlanResponse>('/sellers/me/domain', { body: { domain }, token }),
  verifyDomain: (token: string) => request<PlanResponse>('/sellers/me/domain/verify', { method: 'POST', token }),
  removeDomain: (token: string) => request<PlanResponse>('/sellers/me/domain', { method: 'DELETE', token }),

  uploadImage: (token: string, body: { kind: 'logo' | 'banner' | 'product'; mime_type: string; data: string }) =>
    request<{ url: string }>('/sellers/me/uploads', { body, token }),

  /** Diaspora sellers: card payments with Stripe (status, and a link to Stripe's sign-up pages). */
  stripeStatus: (token: string) => request<{ available: boolean; connected: boolean; ready: boolean; details_submitted: boolean; country: string | null; countries: { code: string; name: string }[] }>('/sellers/me/stripe', { token }),
  stripeConnect: (token: string, country?: string) => request<{ url: string }>('/sellers/me/stripe', { body: country ? { country } : {}, token }),
  banks: (token: string) => request<{ banks: Bank[]; provider?: 'paystack' | 'flutterwave' }>('/sellers/me/payouts/banks', { token }),
  setPayout: (token: string, body: { bank_code: string; account_number: string; phone?: string }) =>
    request<{ seller: ApiSeller }>('/sellers/me/payouts', { body, token }),

  // ---- bookings ----
  services: (token: string) => request<{ services: Service[] }>('/sellers/me/services', { token }),
  addService: (token: string, body: ServiceInput) => request<{ service: Service }>('/sellers/me/services', { token, body }),
  updateService: (token: string, id: string, body: ServiceInput) => request<{ service: Service }>(`/sellers/me/services/${encodeURIComponent(id)}`, { token, body }),
  deleteService: (token: string, id: string) => request<{ deleted: boolean }>(`/sellers/me/services/${encodeURIComponent(id)}`, { token, method: 'DELETE' }),
  reviews: (token: string) => request<{ summary: RatingSummary; reviews: SellerReview[] }>('/sellers/me/reviews', { token }),
  discounts: (token: string) => request<{ discounts: Discount[] }>('/sellers/me/discounts', { token }),
  addDiscount: (token: string, body: DiscountInput) => request<{ discount: Discount }>('/sellers/me/discounts', { token, body }),
  updateDiscount: (token: string, id: string, body: Partial<DiscountInput>) => request<{ discount: Discount }>(`/sellers/me/discounts/${encodeURIComponent(id)}`, { token, body }),
  deleteDiscount: (token: string, id: string) => request<{ deleted: boolean }>(`/sellers/me/discounts/${encodeURIComponent(id)}`, { token, method: 'DELETE' }),
  reviewAction: (token: string, id: string, body: { action: 'reply'; reply: string } | { action: 'report'; reason: string }) =>
    request<{ review: SellerReview }>(`/sellers/me/reviews/${encodeURIComponent(id)}`, { token, body }),
  bookings: (token: string, from?: string, to?: string) =>
    request<{ bookings: SellerBooking[]; stats: { today: number; next_7_days: number; paid_online: number; tips: number; refunds_due: number }; timezone: string }>(
      `/sellers/me/bookings${from ? `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to ?? '')}` : ''}`, { token }),
  bookingAction: (token: string, id: string, body: { action: SellerBookingAction; reason?: string }) =>
    request<{ booking: SellerBooking }>(`/sellers/me/bookings/${encodeURIComponent(id)}`, { token, body }),
  addBooking: (token: string, body: { service_id: string; starts_at: string; name: string; phone?: string; email?: string; note?: string; paid?: number; addon_ids?: string[]; price?: number; staff_id?: string | null }) =>
    request<{ booking: SellerBooking }>('/sellers/me/bookings', { token, body }),
  calendarLink: (token: string, renew = false) => request<{ url: string; webcal: string }>('/sellers/me/booking-calendar', { token, body: { renew } }),
  // ---- email blasts ----
  photoAllowance: (token: string) => request<{ allowance: PhotoAllowance }>('/sellers/me/product-suggestions', { token }),
  /** Suggestion is null when the photo doesn't show a product, or when the AI gave no answer (`failed` says why). */
  suggestProduct: (token: string, body: { mime_type: string; data: string }) =>
    request<{ suggestion: ProductSuggestion | null; failed?: 'key' | 'credit' | 'busy' | 'unreadable'; allowance: PhotoAllowance }>('/sellers/me/product-suggestions', { body, token }),
  emailAllowance: (token: string) => request<{ allowance: EmailAllowance }>('/sellers/me/email-allowance', { token }),
  buyEmails: (token: string, count: number, return_url: string) =>
    request<{ payment_url: string; amount: number; currency_code: string }>('/sellers/me/email-credits', { token, body: { count, return_url } }),
  confirmEmails: (token: string, reference: string) => request<{ status: string; count: number; credits: number | null }>('/sellers/me/email-credits/verify', { token, body: { reference } }),
  schedules: (token: string) => request<{ schedules: CampaignSchedule[] }>('/sellers/me/campaign-schedules', { token }),
  addSchedule: (token: string, body: { subject: string; message: string; audience: Audience; every: 'week' | 'month'; first_send_at: string }) =>
    request<{ schedule: CampaignSchedule }>('/sellers/me/campaign-schedules', { token, body }),
  setSchedule: (token: string, id: string, active: boolean) => request<{ schedule: CampaignSchedule }>(`/sellers/me/campaign-schedules/${encodeURIComponent(id)}`, { token, body: { active } }),
  deleteSchedule: (token: string, id: string) => request<{ deleted: boolean }>(`/sellers/me/campaign-schedules/${encodeURIComponent(id)}`, { token, method: 'DELETE' }),
  sendCampaign: (token: string, body: { audience: Audience; subject: string; message: string }) =>
    request<{ campaign: Campaign }>('/sellers/me/campaigns', { body, token }),
};

/** A draft shop AQUENORA started for a business ("Claim your shop"): only what was typed for it. */
export interface ClaimInvite { name: string; handle: string; category: string; country_code: CountryId; city: string | null; expires_at: string }

/** A customer's catering quote request (food shops). */
export interface CateringRequest { id: string; name: string; email: string; phone: string; occasion: string; event_date: string; guests: number; menu: string; budget: string | null; service: 'delivery' | 'pickup'; address: string | null; status: 'new' | 'replied' | 'done'; created_at: string }

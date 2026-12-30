// App state shape and starting values, shared by the seller app (store.tsx) and the store page.
import {
  ORDERS,
  type CountryId, type FontId, type Order, type OrderFilter, type Product, type Tab, type ThemeId,
} from './data';
import type { Settings } from './settings';
import { LIVE, type Accent, type Campaign, type Payout, type PlanResponse } from './api';

export interface State {
  /** 'auth' and 'loading' are only used when connected to the backend (live mode). */
  screen: 'auth' | 'loading' | 'device' | 'onboarding' | 'app';
  tab: Tab;
  step: number;
  category: string;
  shopName: string;
  country: CountryId;
  /** City or town, e.g. "Ibadan" ('' = not set). */
  city: string;
  productName: string;
  productPrice: string;
  /** Signup: how long the first service takes (service providers only). */
  serviceMinutes: number;
  /** Set-up: the first product's photo (already adjusted), kept here until the store is created. */
  productPhoto: string;
  paystack: boolean;
  intl: boolean;
  help: Record<string, boolean>;
  theme: ThemeId;
  accent: number;
  font: FontId;
  announce: string;
  pv: 'phone' | 'desktop';
  shared: boolean;
  designed: boolean;
  /** Demo: null until the seller adds a product from the dashboard; until then the list is derived from onboarding. */
  products: Product[] | null;
  orders: Order[];
  /** Problems buyers reported on orders (live: from the backend; demo: one sample). */
  disputes: import('./api').Dispute[];
  /** Shoppers waiting for sold-out products: { productId: { choice ('' = the product): count } }. */
  waiting: Record<string, Record<string, number>>;
  filter: OrderFilter;
  newName: string;
  newPrice: string;
  newCost: string;

  /** The full store design. null = not customised yet; the simple theme/accent/font above is used. */
  design: unknown;
  /** In-store pickup settings (see pickup.ts). null = never set up. */
  pickup: unknown;
  /** Size guide table (see sizeGuide.ts). null = none. */
  sizeGuide: unknown;
  /** Rate card pictures (price list), shown on the store and booking page. */
  rateCard: string[];
  /** Outside the payout countries: buyers pay the seller directly. */
  directPay: { enabled: boolean; details: string; paypal?: string } | null;
  /** Food shops: order for a day and time. */
  foodOrders: import('./food').FoodSettings | null;
  /** Ship-from address and delivery options (see shipping.ts). null = never set up. */
  shipping: unknown;
  /** Bank account sales are paid into (live: from the backend; demo: pretend). */
  payout: Payout | null;
  /** Live mode: the seller's plan, price and domain (GET /sellers/me/plan). */
  plan: PlanResponse | null;
  /** Demo mode only: a pretend Pro trial and domain. */
  demoTrialEndsAt: string | null;
  demoDomain: string;
  /** Demo mode only: campaigns "sent" in this browser. */
  campaigns: Campaign[];

  // ---- live mode ----
  authMode: 'signup' | 'login';
  email: string;
  /** Live: whether the store shows in AQUENORA's shopping search. */
  listed: boolean;
  /** Live: whether the store's products go to Google Shopping (free listings). */
  google: boolean;
  /** The shop's returns policy ('' = AQUENORA's default text). */
  returnsPolicy: string;
  /** Live: gets the Monday "How your shop did" email. */
  weeklyReport: boolean;
  /** Live: gets the "Running low" email when a product reaches its "Warn me at" number. */
  lowStockEmail: boolean;
  /** A product to open the Add stock sheet for (from a push or an email link); '' = none. */
  restock: string;
  /** Live: AQUENORA's check of the seller (only verified sellers can take payments). Demo: always set up. */
  verification: 'unverified' | 'pending' | 'verified' | 'rejected';
  /** Why AQUENORA couldn't verify the seller last time (shown so they can fix it). */
  verifyReason: string;
  /** Collections inside the store ("Wigs", "Bundles"...), in display order. */
  collections: import('./api').StoreCollection[];
  /** Bookings (service providers only): null = never set up. */
  bookings: import('./api').BookingSettings | null;
  bookingEmail: import('./api').BookingEmail | null;
  /** Paused by AQUENORA: the reason ('' = not paused). */
  suspended: string;
  password: string;
  /** Sign-in on a new device: where the code was emailed (masked), and any error. */
  deviceSentTo: string;
  deviceError: string;
  /** The web address of the seller who invited this one (from an invite link ?ref=), sent when the store is created. */
  referral: string;
  /** A team invite (from a ?staff= link), kept until the person joins or says no. */
  staffInvite: string;
  /** A "Claim your shop" link (?claim=), kept until the shop is created or the person declines. */
  claimInvite: string;
  /** The person tapped "Claim my shop" (then sign-up and the pre-filled steps follow). */
  claimStarted: boolean;
  /** Set when this login is a team member, not the owner: their name. Owner-only screens are hidden. */
  staffName: string;
  token: string;
  /** The store's web address as saved on the server (may differ from the name-derived one). */
  handle: string;
  busy: boolean;
  authError: string;
  /** Shown under the shop name, e.g. when the web address is taken. */
  nameError: string;
  /** Set when the store couldn't be loaded (e.g. offline); the loading screen offers a retry. */
  loadError: string;
}

export const ACCENT_KEYS: Accent[] = ['terracotta', 'leaf', 'indigo', 'hibiscus'];

/** An invite link (?ref=adirehouse) is remembered until the store is created. */
/** A team invite link (?staff=…) is remembered until the person joins the team. */
function teamInvite(): string {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('staff')?.replace(/[^A-Za-z0-9._~-]/g, '').slice(0, 200) ?? '';
    if (fromUrl) localStorage.setItem('aq-staff', fromUrl);
    return fromUrl || localStorage.getItem('aq-staff') || '';
  } catch {
    return '';
  }
}

/** A "Claim your shop" link (?claim=…) is remembered until the shop is created or declined. */
function claimLink(): string {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('claim')?.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 100) ?? '';
    if (fromUrl) localStorage.setItem('aq-claim', fromUrl);
    return fromUrl || localStorage.getItem('aq-claim') || '';
  } catch {
    return '';
  }
}

function inviteRef(): string {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('ref')?.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40) ?? '';
    if (fromUrl) localStorage.setItem('aq-ref', fromUrl);
    return fromUrl || localStorage.getItem('aq-ref') || '';
  } catch {
    return '';
  }
}

export function initialState(settings: Settings): State {
  const base: State = {
    screen: settings.startScreen === 'onboarding' ? 'onboarding' : settings.startScreen === 'device' ? 'device' : 'app',
    tab: settings.startScreen === 'theme-editor' ? 'design' : 'home',
    step: 0,
    category: 'Fashion & clothing',
    shopName: 'Adire House',
    country: 'NG',
    city: '',
    productName: 'Indigo adire kimono',
    productPrice: '28000',
    serviceMinutes: 60,
    productPhoto: '',
    paystack: false,
    intl: true,
    help: {},
    theme: 'harmattan',
    accent: 0,
    font: 'classic',
    announce: 'Free delivery in Lagos this week',
    pv: 'phone',
    shared: false,
    designed: false,
    products: null,
    orders: ORDERS,
    // Demo: one sample problem so the seller can see how it works.
    disputes: [{
      id: 'demo-dispute', order_id: '1042', order_display_id: 1042, reason: 'wrong_item', reason_label: 'Wrong item', status: 'open',
      messages: [{ from: 'buyer', text: 'I ordered the indigo kimono in size L but got size M.', at: new Date().toISOString() }],
      refund: null, decision: null, reply_by: new Date(Date.now() + 2 * 86400000).toISOString(), can_escalate: false,
    }],
    // Demo: shoppers waiting for the sold-out sample product.
    waiting: { 'Silk head wrap': { '': 3 } },
    filter: 'all',
    newName: '',
    newPrice: '',
    newCost: '',
    campaigns: [],
    design: null,
    pickup: null,
    sizeGuide: null,
    rateCard: [],
    directPay: null,
    foodOrders: null,
    shipping: null,
    payout: null,
    plan: null,
    demoTrialEndsAt: null,
    demoDomain: '',
    authMode: 'signup',
    email: '',
    listed: true,
    google: true,
    returnsPolicy: '',
    weeklyReport: true,
    lowStockEmail: true,
    restock: '',
    verification: 'verified',
    verifyReason: '',
    suspended: '',
    bookings: null,
    bookingEmail: null,
    collections: [],
    password: '',
    deviceSentTo: settings.startScreen === 'device' ? 'a******@gmail.com' : '',
    deviceError: '',
    referral: inviteRef(),
    staffInvite: teamInvite(),
    claimInvite: claimLink(),
    claimStarted: false,
    staffName: '',
    token: '',
    handle: '',
    busy: false,
    authError: '',
    nameError: '',
    loadError: '',
  };
  if (!LIVE) return base;
  // A real seller starts with empty fields and no demo orders or products.
  return {
    ...base,
    screen: 'auth',
    tab: 'home',
    shopName: '',
    productName: '',
    productPrice: '',
    serviceMinutes: 60,
    productPhoto: '',
    announce: '',
    products: [],
    orders: [],
    disputes: [],
    waiting: {},
  };
}

/** The demo store's product list: the seller's own products, or sample ones until they add any. */
export function demoProducts(s: State, fromUsd: (usd: number) => number): Product[] {
  return s.products ?? [
    { name: s.productName || 'Your first product', price: Number(s.productPrice) || 0, stock: 6, images: s.productPhoto ? [s.productPhoto] : [] },
    { name: 'Adire tote bag', price: fromUsd(16), stock: 14 },
    { name: 'Silk head wrap', price: fromUsd(6), stock: 0 },
    { name: 'Indigo throw pillow', price: fromUsd(11), stock: 3 },
  ];
}

/** Converts a USD amount to the seller's currency, rounded like the prototype. */
export function usdConverter(rate: number) {
  return (u: number) => {
    const v = u * rate;
    return v > 1000 ? Math.round(v / 500) * 500 : Math.round(v);
  };
}

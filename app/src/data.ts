// Static content for the AQUENORA seller app. Values match the Claude Design prototype.

import type { OrderAddress, OrderShipping } from './api';

export type CountryId = 'NG' | 'GH' | 'ZA' | 'CI' | 'SN' | 'KE' | 'UG' | 'TZ' | 'RW' | 'CM' | 'ZM' | 'MW' | 'DI';

export interface Country {
  id: CountryId;
  name: string;
  sym: string;
  curName: string;
  /** Local currency units per 1 USD (rough, for demo figures only). */
  rate: number;
  /** Paystack fee sentence for this country. */
  local: string;
}

/**
 * Where sellers can be paid out today (AQUENORA's Paystack account is Nigerian).
 * Keep in sync with PAYOUT_COUNTRIES on the backend (lib/paystack.ts).
 */
export const PAYOUT_COUNTRIES = ['NG'];

export const COUNTRIES: Country[] = [
  { id: 'NG', name: 'Nigeria', sym: '₦', curName: 'Naira', rate: 1550, local: 'cards, bank transfer and USSD: 1.5% + ₦100 per sale (max ₦2,000).' },
  { id: 'GH', name: 'Ghana', sym: 'GH₵', curName: 'Cedis', rate: 15, local: 'cards, mobile money and bank transfer: 1.95% per sale.' },
  { id: 'ZA', name: 'South Africa', sym: 'R', curName: 'Rand', rate: 18, local: 'cards: 2.9% + R1 per sale, EFT: 2% (plus VAT).' },
  { id: 'CI', name: "Côte d'Ivoire", sym: 'CFA ', curName: 'CFA francs', rate: 600, local: 'local rates shown when you connect.' },
  { id: 'SN', name: 'Senegal', sym: 'CFA ', curName: 'CFA francs', rate: 600, local: 'local rates shown when you connect.' },
  { id: 'KE', name: 'Kenya', sym: 'KSh ', curName: 'Kenyan shillings', rate: 129, local: 'cards, M-Pesa and bank transfer: local rates shown when you connect.' },
  { id: 'UG', name: 'Uganda', sym: 'USh ', curName: 'Ugandan shillings', rate: 3700, local: 'cards and mobile money: local rates shown when you connect.' },
  { id: 'TZ', name: 'Tanzania', sym: 'TSh ', curName: 'Tanzanian shillings', rate: 2600, local: 'cards and mobile money: local rates shown when you connect.' },
  { id: 'RW', name: 'Rwanda', sym: 'RF ', curName: 'Rwandan francs', rate: 1400, local: 'cards and mobile money: local rates shown when you connect.' },
  { id: 'CM', name: 'Cameroon', sym: 'FCFA ', curName: 'CFA francs', rate: 600, local: 'cards and mobile money: local rates shown when you connect.' },
  { id: 'ZM', name: 'Zambia', sym: 'K', curName: 'Kwacha', rate: 26, local: 'cards and mobile money: local rates shown when you connect.' },
  { id: 'MW', name: 'Malawi', sym: 'MK', curName: 'Malawian kwacha', rate: 1730, local: 'cards and mobile money: local rates shown when you connect.' },
  { id: 'DI', name: 'Abroad (diaspora seller)', sym: '$', curName: 'US dollars', rate: 1, local: 'rates depend on where your business is registered.' },
];

export const CATEGORIES = [
  'Fashion & clothing',
  'Beauty & hair',
  'Art & crafts',
  'Food & drinks',
  'Home & decor',
  'Digital products',
];

/** Signup only (not a shop search category): service providers get bookings turned on. */
export const SERVICE_CATEGORY = 'Services & bookings';
export const SIGNUP_CATEGORIES = [...CATEGORIES, SERVICE_CATEGORY];

/** Step 4 for service providers. */
export const SERVICE_STEP: [title: string, sub: string] = ['Add your first service', 'Just one is enough. Customers can book it straight away.'];

export const STEPS: [title: string, sub: string][] = [
  ['What do you sell?', "Pick the closest one. We'll set up your store to suit it."],
  ["What's your shop called?", 'You can change this any time.'],
  ['Where is your business based?', 'Your customers will see prices in your local money.'],
  ['Add your first product', 'Just one is enough to open your store.'],
  ['How do you want to get paid?', 'Connect Paystack and money goes straight to your bank account.'],
];

export type ThemeId = 'harmattan' | 'lagos' | 'savanna';

export interface StoreTheme {
  label: string;
  desc: string;
  bg: string;
  ink: string;
  card: string;
  /** Placeholder stripe colours. */
  sa: string;
  sb: string;
}

export const THEMES: Record<ThemeId, StoreTheme> = {
  harmattan: { label: 'Harmattan', desc: 'Warm and calm', bg: '#f7f1e8', ink: '#2a211a', card: '#fffaf3', sa: '#ebe2d4', sb: '#f3ecdf' },
  lagos: { label: 'Lagos Night', desc: 'Dark and bold', bg: '#16130f', ink: '#f6efe4', card: '#221e19', sa: '#2a251f', sb: '#332d26' },
  savanna: { label: 'Savanna', desc: 'Fresh and light', bg: '#eef0e6', ink: '#1f2a1c', card: '#ffffff', sa: '#dfe3d3', sb: '#e8ebde' },
};

export const ACCENTS = [
  { name: 'Terracotta', color: 'oklch(0.6 0.15 40)' },
  { name: 'Leaf', color: 'oklch(0.6 0.15 150)' },
  { name: 'Indigo', color: 'oklch(0.6 0.15 265)' },
  { name: 'Hibiscus', color: 'oklch(0.6 0.15 345)' },
];

export type FontId = 'classic' | 'modern' | 'friendly';

export const FONTS: Record<FontId, { label: string; family: string }> = {
  classic: { label: 'Classic', family: "'Newsreader', serif" },
  modern: { label: 'Modern', family: "'Manrope', sans-serif" },
  friendly: { label: 'Friendly', family: "'Fredoka', sans-serif" },
};

export type OrderStatus = 'new' | 'shipped' | 'delivered' | 'ready' | 'collected' | 'canceled';

export interface Order {
  id: string;
  name: string;
  place: string;
  item: string;
  /** Order value in USD; converted to the seller's currency for display. */
  usd: number;
  intl?: boolean;
  status: OrderStatus;
  /** Live orders: total in the seller's own currency (demo orders use usd). */
  amount?: number;
  created_at?: string;
  /** "pickup" = the customer collects from the seller's shop. */
  fulfillment?: 'delivery' | 'pickup';
  /** Delivery details (live orders and the demo's international order). */
  shipping?: OrderShipping | null;
  /** A discount code the buyer used (amount is already off the total). */
  discount?: { code: string; amount: number } | null;
  phone?: string | null;
  address?: OrderAddress | null;
  email?: string | null;
  /** Currency the buyer saw prices in, e.g. "CAD". */
  displayCurrency?: string | null;
  items?: { title: string; quantity: number; unit_price: number; options?: { name: string; value: string }[]; note?: string | null }[];
  /** Paid directly to the seller: "awaiting" until they mark it paid. */
  directPay?: 'awaiting' | 'received' | null;
  /** Food orders: the day and time slot it's for. */
  foodSlot?: { date: string; from: string; to: string } | null;
  /** The courier and waybill number, once the seller adds them. */
  tracking?: import('./api').OrderTracking | null;
  /** Delivery paid with a live courier price: "Book pickup" until it's booked. */
  courierBooking?: import('./api').CourierBooking | null;
}

export const ORDERS: Order[] = [
  { id: '1043', name: 'Tunde Adeyemi', place: 'Lekki, Lagos', item: 'Silk head wrap', usd: 6, status: 'new', fulfillment: 'pickup' },
  { id: '1042', name: 'Adaeze Okafor', place: 'Lagos', item: 'Indigo adire kimono', usd: 18, status: 'new' },
  {
    id: '1041', name: 'Kwame Mensah', place: 'London, UK', item: 'Adire tote bag', usd: 24, intl: true, status: 'new',
    email: 'kwame@example.co.uk', phone: '+44 7700 900123', displayCurrency: 'GBP',
    address: { address: '14 Brixton Hill, Flat 3', city: 'London', region: '', postal_code: 'SW2 1QA', country: 'GB' },
    shipping: { carrier: 'dhl', name: 'DHL Express Worldwide', price: 45000, days: '3-5 working days' },
    items: [{ title: 'Adire tote bag', quantity: 1, unit_price: 37200 }],
  },
  { id: '1040', name: 'Ifeoma Bello', place: 'Abuja', item: 'Silk head wrap ×2', usd: 12, status: 'shipped' },
  { id: '1039', name: 'Amara Diallo', place: 'Paris, France', item: 'Indigo adire kimono', usd: 36, intl: true, status: 'delivered' },
];

export const STATUS: Record<OrderStatus, { label: string; bg: string; color: string; action?: string; next?: OrderStatus }> = {
  new: { label: 'Paid, ready to pack', bg: 'oklch(0.93 0.05 40)', color: 'oklch(0.42 0.13 40)', action: 'Mark as shipped', next: 'shipped' },
  shipped: { label: 'On the way', bg: 'oklch(0.93 0.05 265)', color: 'oklch(0.42 0.13 265)', action: 'Mark as delivered', next: 'delivered' },
  delivered: { label: 'Delivered', bg: 'oklch(0.93 0.05 150)', color: 'oklch(0.4 0.12 150)' },
  ready: { label: 'Ready for pickup', bg: 'oklch(0.93 0.05 265)', color: 'oklch(0.42 0.13 265)', action: 'Mark as picked up', next: 'collected' },
  collected: { label: 'Picked up', bg: 'oklch(0.93 0.05 150)', color: 'oklch(0.4 0.12 150)' },
  canceled: { label: 'Cancelled', bg: '#efe8dc', color: '#6b645a' },
};

export type OrderFilter = 'all' | OrderStatus;

export const ORDER_FILTERS: [OrderFilter, string][] = [
  ['all', 'All'],
  ['new', 'To pack'],
  ['shipped', 'On the way'],
  ['ready', 'For pickup'],
  ['delivered', 'Done'],
];

/** "Done" covers delivered and picked-up orders. */
export function matchesFilter(o: Order, f: OrderFilter): boolean {
  if (f === 'all') return true;
  if (f === 'delivered') return o.status === 'delivered' || o.status === 'collected';
  return o.status === f;
}

export type Tab = 'home' | 'orders' | 'products' | 'money' | 'customers' | 'business' | 'design' | 'plan' | 'settings';

/** Sidebar items; `phone: false` keeps an item out of the phone tab bar (reached from Home instead). */
export const NAV: { key: Tab; label: string; short: string; phone?: boolean }[] = [
  { key: 'home', label: 'Home', short: 'Home' },
  { key: 'orders', label: 'Orders', short: 'Orders' },
  { key: 'products', label: 'Products', short: 'Products' },
  { key: 'money', label: 'Financials', short: 'Financials' },
  { key: 'customers', label: 'Customers', short: 'Buyers' },
  { key: 'business', label: 'Business', short: 'Business' },
  { key: 'plan', label: 'Plan & domain', short: 'Plan', phone: false },
  { key: 'settings', label: 'Settings', short: 'Settings', phone: false },
];

export interface Product {
  /** Set for products saved in the backend. */
  id?: string;
  /** Its page on the store: <shop>.aquenora.com/p/<handle>. */
  handle?: string;
  name: string;
  price: number;
  stock: number;
  /** What one item costs the seller. undefined = not set yet (demo samples get a made-up one). */
  cost?: number | null;
  /** Photos (first = main photo). */
  images?: string[];
  /** Shown to buyers on the product's page. */
  description?: string | null;
  /** Sizes, lengths, colours... (see options.ts). */
  options?: import('./options').ProductOptions | null;
  /** Made to order: days to make it. */
  madeToOrderDays?: number | null;
  /** Question for the buyer's notes box. */
  notePrompt?: string | null;
  /** Weight and box size for couriers; null = the shop's usual parcel. */
  parcel?: import('./shipping').Parcel | null;
  /** "Warn me at": a low stock alert when stock reaches this number (0 = off; 3 when never set). */
  warnAt?: number;
  /** Food orders: how many can be made a day (null = no limit) and days' notice. */
  dailyLimit?: number | null;
  noticeDays?: number;
  /** Hidden by AQUENORA (moderation): the reason the seller was given. */
  hiddenReason?: string | null;
  /** Ids of the store's collections this product is in. */
  collections?: string[];
  /** A digital download (files and/or a link buyers get after paying). */
  digital?: import('./api').Digital | null;
  /** Its own category (null = the store's) and type, e.g. Home & decor → Bedding. */
  category?: string | null;
  subcategory?: string | null;
}

export const HELP = {
  url: 'This is the link customers type or tap to visit your shop. You can send it on WhatsApp or put it in your Instagram bio. You can switch to your own address (like adirehouse.com) later on the Pro plan.',
  pay: "Paystack moves money from your customer's card or bank into your bank account, usually the next working day. Setup is free; Paystack keeps a small fee from each sale. AQUENORA never holds your money.",
  checklistPay: "Paystack moves money from your customer's card or bank into your bank account. Setup is free. It keeps a small fee from each sale.",
  checklistShare: 'Most first sales come from people who already know you. Post your link on your WhatsApp status and Instagram bio.',
};

/** The next step for an order and its button label: delivery and pickup orders differ after "paid". */
export function nextStep(o: Order): { status: OrderStatus; action: string } | null {
  if (o.status === 'new') {
    return o.fulfillment === 'pickup' ? { status: 'ready', action: 'Mark as ready for pickup' } : { status: 'shipped', action: 'Mark as shipped' };
  }
  const st = STATUS[o.status];
  return st.next && st.action ? { status: st.next, action: st.action } : null;
}

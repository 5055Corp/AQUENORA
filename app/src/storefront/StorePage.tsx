import { Packages } from './Packages';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IOS_APP } from '../native';
import { DEMO_REVIEWS, ReviewInvitePage, ShopReviews, Stars, summarize } from './Reviews';
import { ApiError, reviewApi, type PublicReview, isOwnDomain, fetchHandleForDomain, fetchPublicStore, LIVE, RESERVED_SUBDOMAINS, startCheckout, STORE_DOMAIN, verifyPayment, fetchDeliveryQuotes, type DeliveryQuote, type PaymentResult, type AppliedDiscount } from '../api';
import { checkCode, DiscountBox, forgetCode } from './Discount';
import { COUNTRIES, PAYOUT_COUNTRIES } from '../data';
import * as persist from '../persist';
import { ACCENT_KEYS, demoProducts, initialState, usdConverter } from '../state';
import { cardTextOf, designFromLegacy, normalizeDesign, STORE_FONTS, type StoreDesign } from '../design';
import type { CountryId } from '../data';
import { StoreView, type StoreItem } from './StoreView';
import { TrackOrder } from './TrackOrder';
import { BookingFlow, ManageBooking, useColours } from './Booking';
import { CateringForm, FoodSlotPicker, type FoodPick } from './FoodSlots';
import { demoFoodSlots, FOOD_CATEGORY, FOOD_DEMO_LIMITS } from '../food';
import type { FoodSlots } from '../api';
import { notifyWhenBack, recordVisit, reportProduct, type VisitSource } from '../api';

/** Where a visitor came from: ?from=..., or the website that sent them. */
function visitSource(embedded: boolean): VisitSource {
  if (embedded) return 'aquenora';
  const from = new URLSearchParams(window.location.search).get('from')?.toLowerCase() ?? '';
  const ref = (() => {
    try {
      return document.referrer ? new URL(document.referrer).hostname.toLowerCase() : '';
    } catch {
      return '';
    }
  })();
  const hit = (s: string) => from === s || ref.includes(s);
  if (hit('whatsapp') || ref === 'wa.me') return 'whatsapp';
  if (hit('instagram')) return 'instagram';
  if (hit('facebook') || ref.endsWith('fb.com') || ref === 'fb.me') return 'facebook';
  if (hit('tiktok')) return 'tiktok';
  if (hit('google')) return 'google';
  if (from === 'qr') return 'qr';
  if (ref.includes('aquenora')) return 'aquenora';
  return ref ? 'other' : 'direct';
}

/** Counts one visit per store per day in this browser. */
function countVisit(handle: string, embedded: boolean) {
  if (!LIVE || !handle) return;
  const key = `aqenora-visit-${handle}`;
  const today = new Date().toISOString().slice(0, 10);
  try {
    if (localStorage.getItem(key) === today) return;
    localStorage.setItem(key, today);
  } catch {
    /* storage blocked: still count */
  }
  recordVisit(handle, visitSource(embedded));
}
import { fromPrice, photosFor, pickedFromLabels, priceFor, stockFor, variesInPrice } from '../options';
import { TAGLINE } from '../brand';
import { Logo, Mark } from '../components/Logo';
import { DAY_NAMES, DAYS, hoursText, is24h, isOpenNow, normalizePickup, shopNow, type Pickup } from '../pickup';
import { bagWeight, cutoffText, homeCountry, normalizeShipping, optionsFor, pricedOptionsFor, type Shipping } from '../shipping';
import { WORLD, WORLD_BY_CODE } from '../countries';
import { placeText } from '../cities';
import { isSizeOption, normalizeSizeGuide, type SizeGuide } from '../sizeGuide';
import { SellLine, type Sell } from './SellLine';
import { convert, currencyChoices, formatMoney, guessBuyerCountry, loadCurrency, saveCurrency, sellerCurrency, useRates } from './currency';

export interface StoreData {
  handle: string;
  name: string;
  country: CountryId;
  design: StoreDesign;
  items: StoreItem[];
  sellsAbroad: boolean;
  /** "Powered by AQUENORA" shows unless the seller pays for Pro. */
  showBadge: boolean;
  /** In-store pickup, when the seller offers it. */
  pickup: Pickup | null;
  /** The Checkout button works: Paystack is on and the seller has connected a bank account. */
  acceptsPayments: boolean;
  /** AQUENORA's service fee (%), added on top of the items at checkout. */
  serviceFeePercent: number;
  /** Outside the payout countries: the buyer places the order, then pays the shop directly. */
  payDirect?: boolean;
  /** Which payment page buyers go to. */
  paymentProvider?: 'paystack' | 'flutterwave' | 'stripe' | null;
  /** Demo store: the seller's payment details (live stores send them once the order is placed). */
  demoPayTo?: string;
  /** AQUENORA has verified the seller. */
  verified: boolean;
  /** Collections inside the store, shown as tabs. */
  collections: { id: string; name: string }[];
  /** Delivery options (DHL, local courier...) and the country the shop ships from. */
  shipping: Shipping;
  shipsFrom: string | null;
  /** The shop's usual parcel weight, for products without their own (prices by weight). */
  usualKg?: number | null;
  /** Live courier prices (Nigerian shops): checkout offers "Get delivery prices" for the buyer's address. */
  liveShipping?: boolean;
  /** Service provider taking bookings: the store shows "Book an appointment". */
  bookings: boolean;
  /** Food shop taking orders for a day and time (and maybe catering quotes); demo stores carry their slots. */
  food?: { catering: boolean; demo: FoodSlots | null } | null;
  /** Star rating from customer reviews (count 0 = none yet). */
  rating: { average: number; count: number };
  /** "Ibadan, Nigeria" ('' when the seller hasn't added a city). */
  location: string;
  /** Top Seller badge. */
  topSeller: boolean;
  /** The store's size guide (shown next to Size), or null. */
  sizeGuide: SizeGuide | null;
  /** The shop's returns policy in the seller's words, or null (AQUENORA's default text is shown). */
  returnsPolicy: string | null;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; data: StoreData }
  | { kind: 'missing'; handle: string }
  | { kind: 'error'; message: string };

/**
 * Which store to show: ?shop=<handle>, or the subdomain on <handle>.<VITE_STORE_DOMAIN>.
 */
function shopHandle(loc: Location = window.location): string {
  const fromQuery = new URLSearchParams(loc.search).get('shop');
  if (fromQuery) return fromQuery.toLowerCase().replace(/[^a-z0-9-]/g, '');
  const host = loc.hostname.toLowerCase();
  if (!STORE_DOMAIN || !host.endsWith('.' + STORE_DOMAIN)) return '';
  const sub = host.slice(0, -(STORE_DOMAIN.length + 1));
  return /^[a-z0-9-]+$/.test(sub) && !RESERVED_SUBDOMAINS.includes(sub) ? sub : '';
}

/** Demo mode: the store from the demo seller app saved in this same browser. */
function demoStore(): StoreData {
  const s = persist.load(
    initialState({ startScreen: 'onboarding', screenFromUrl: false, device: 'auto', showHelpHints: true, reset: false }),
  );
  const country = COUNTRIES.find(c => c.id === s.country) ?? COUNTRIES[0];
  const name = s.shopName.trim() || 'Your shop';
  return {
    handle: name.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'yourshop',
    name,
    country: s.country,
    design: normalizeDesign(s.design, designFromLegacy({ theme: s.theme, accent: s.accent, font: s.font, announce: s.announce, country: country.id === 'DI' ? 'Africa' : country.name })),
    items: demoProducts(s, usdConverter(country.rate)).map((p, i) => ({ key: `demo-${i}`, name: p.name, price: p.price, stock: p.digital ? 9999 : p.stock, digital: p.digital ? { files: p.digital.files.map(f => ({ name: f.name, size: f.size, mime: f.mime })), has_link: !!p.digital.link } : null, images: p.images ?? [], description: p.description ?? null, options: p.options ?? null, madeToOrderDays: p.madeToOrderDays ?? null, notePrompt: p.notePrompt ?? null, collections: p.collections ?? [], weightKg: p.parcel?.weight_kg ?? null })),
    sellsAbroad: s.intl,
    showBadge: true,
    pickup: offered(s.pickup),
    acceptsPayments: true,
    ...(!PAYOUT_COUNTRIES.includes(country.id) && s.directPay?.enabled && s.directPay.details.trim()
      ? { payDirect: true, demoPayTo: s.directPay.details.trim(), serviceFeePercent: 0 }
      : { serviceFeePercent: 3 }),
    verified: true,
    collections: s.collections ?? [],
    shipping: normalizeShipping(s.shipping),
    shipsFrom: homeCountry(s.country, normalizeShipping(s.shipping)),
    usualKg: normalizeShipping(s.shipping).parcel?.weight_kg ?? null,
    liveShipping: country.id === 'NG' && !!normalizeShipping(s.shipping).live?.enabled,
    bookings: !!s.bookings?.enabled,
    food: s.category === FOOD_CATEGORY && s.foodOrders?.enabled ? {
      catering: s.foodOrders.catering,
      demo: (() => {
        const slots = demoFoodSlots(s.foodOrders);
        demoProducts(s, usdConverter(country.rate)).forEach((p, i) => {
          const limit = p.dailyLimit ?? FOOD_DEMO_LIMITS[p.name] ?? null;
          if (limit || p.noticeDays) slots.limits[`demo-${i}`] = { daily_limit: limit, notice_days: p.noticeDays ?? 0 };
        });
        return slots;
      })(),
    } : null,
    rating: { average: summarize(DEMO_REVIEWS).average, count: DEMO_REVIEWS.length },
    location: s.city ? placeText(s.city, country.id === 'DI' ? '' : country.name) : '',
    topSeller: true,
    sizeGuide: normalizeSizeGuide(s.sizeGuide),
    returnsPolicy: (s.returnsPolicy ?? '').trim() || null,
  };
}

/** Pickup settings if the seller has switched pickup on, else null. */
function offered(raw: unknown): Pickup | null {
  const p = normalizePickup(raw);
  return p.enabled && p.address && p.area ? p : null;
}

function liveCountryName(id: CountryId) {
  const c = COUNTRIES.find(x => x.id === id);
  return !c || c.id === 'DI' ? 'Africa' : c.name;
}

export async function liveStore(handle: string): Promise<StoreData> {
  const { store, products } = await fetchPublicStore(handle);
  return {
    handle: store.handle,
    name: store.name,
    country: store.country_code,
    design: normalizeDesign(
      store.design,
      designFromLegacy({
        theme: store.theme,
        accent: Math.max(0, ACCENT_KEYS.indexOf(store.accent)),
        font: store.font,
        announce: store.announcement ?? '',
        country: liveCountryName(store.country_code),
      }),
    ),
    // Digital downloads never run out.
    // In the iPhone app, digital downloads aren't shown (Apple's in-app purchase rules); the web shop sells them.
    items: products.filter(p => !(IOS_APP && p.digital)).map(p => ({ key: p.id, handle: p.handle, name: p.title, price: p.price, stock: p.digital ? 9999 : p.stock, digital: p.digital && 'has_link' in p.digital ? p.digital : null, images: p.images ?? [], description: p.description ?? null, options: p.options ?? null, madeToOrderDays: p.made_to_order_days ?? null, notePrompt: p.note_prompt ?? null, collections: p.collections ?? [], weightKg: p.parcel?.weight_kg ?? null })),
    sellsAbroad: store.sells_abroad,
    showBadge: store.show_badge !== false,
    pickup: offered(store.pickup),
    acceptsPayments: store.accepts_payments === true,
    serviceFeePercent: store.pay_direct ? 0 : store.service_fee_percent ?? 3,
    payDirect: store.pay_direct === true,
    paymentProvider: store.payment_provider ?? null,
    verified: store.verified === true,
    bookings: store.bookings === true,
    food: store.food_orders?.enabled ? { catering: store.food_orders.catering === true, demo: null } : null,
    rating: store.rating ?? { average: 0, count: 0 },
    topSeller: store.top_seller === true,
    sizeGuide: normalizeSizeGuide(store.size_guide),
    returnsPolicy: typeof store.returns_policy === 'string' && store.returns_policy.trim() ? store.returns_policy.trim() : null,
    location: store.city ? placeText(store.city, store.country_code === 'DI' ? '' : liveCountryName(store.country_code)) : '',
    collections: store.collections ?? [],
    shipping: normalizeShipping({ from: null, options: store.shipping?.options ?? [], excluded: store.shipping?.excluded ?? [], cutoff: store.shipping?.cutoff ?? null }),
    shipsFrom: store.shipping?.ships_from ?? (store.country_code === 'DI' ? null : store.country_code),
    usualKg: typeof store.shipping?.parcel_kg === 'number' ? store.shipping.parcel_kg : null,
    liveShipping: store.shipping?.live === true,
  };
}

/** A store's design from its saved look (or its older theme/accent/font). Used for store cards in search. */
export function designOf(store: { design: unknown; theme: string; accent: string; font: string; country_code: string }): StoreDesign {
  return normalizeDesign(
    store.design,
    designFromLegacy({
      theme: store.theme as never,
      accent: Math.max(0, ACCENT_KEYS.indexOf(store.accent as never)),
      font: store.font as never,
      announce: '',
      country: liveCountryName(store.country_code as CountryId),
    }),
  );
}

const COUNTRY_LIST = [...WORLD].sort((a, b) => a.name.localeCompare(b.name));

// ---- bag, kept per store in this browser ----

/** Bag lines by key: the product alone, or the product with the buyer's choices and note. */
type Bag = Record<string, number>;
const bagKey = (handle: string) => `aqenora-bag-${handle}`;

/** A bag line: product, choices (labels, in option order) and the buyer's note. */
export interface BagLine { product: string; choices: string[]; note: string }
export const lineKey = (l: BagLine) => (l.choices.length || l.note ? JSON.stringify([l.product, l.choices, l.note]) : l.product);
export function parseLineKey(key: string): BagLine {
  if (key.startsWith('[')) {
    try {
      const [product, choices, note] = JSON.parse(key);
      if (typeof product === 'string' && Array.isArray(choices)) return { product, choices: choices.map(String), note: typeof note === 'string' ? note : '' };
    } catch {
      /* fall through */
    }
  }
  return { product: key, choices: [], note: '' };
}

/** The bag in a reminder email's link (?bag=<base64url JSON>), or null. */
function bagFromLink(): Bag | null {
  try {
    const raw = new URLSearchParams(window.location.search).get('bag');
    if (!raw) return null;
    const bytes = Uint8Array.from(atob(raw.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    const v = JSON.parse(new TextDecoder().decode(bytes));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

function loadBag(handle: string): Bag {
  try {
    const v = JSON.parse(localStorage.getItem(bagKey(handle)) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export type Fulfillment = 'delivery' | 'pickup';
const fulfillmentKey = (handle: string) => `aqenora-fulfillment-${handle}`;

function loadFulfillment(handle: string): Fulfillment {
  try {
    return localStorage.getItem(fulfillmentKey(handle)) === 'pickup' ? 'pickup' : 'delivery';
  } catch {
    return 'delivery';
  }
}

function saveFulfillment(handle: string, f: Fulfillment) {
  try {
    localStorage.setItem(fulfillmentKey(handle), f);
  } catch {
    /* storage unavailable */
  }
}

function saveBag(handle: string, bag: Bag) {
  try {
    localStorage.setItem(bagKey(handle), JSON.stringify(bag));
  } catch {
    /* storage unavailable */
  }
}

// ---- buyer's details, remembered in this browser for next time ----

export interface Buyer {
  name: string; email: string; phone: string; address: string; city: string; region: string; postalCode: string;
  /** ISO country code, e.g. "CA". */
  country: string;
  optIn: boolean;
}
const BUYER_KEY = 'aqenora-buyer';
const emptyBuyer: Buyer = { name: '', email: '', phone: '', address: '', city: '', region: '', postalCode: '', country: '', optIn: false };

function loadBuyer(): Buyer {
  try {
    const v = JSON.parse(localStorage.getItem(BUYER_KEY) ?? '{}');
    return { ...emptyBuyer, ...Object.fromEntries(Object.entries(v ?? {}).filter(([k, x]) => k in emptyBuyer && typeof x === typeof emptyBuyer[k as keyof Buyer])) };
  } catch {
    return emptyBuyer;
  }
}

function saveBuyer(b: Buyer) {
  try {
    localStorage.setItem(BUYER_KEY, JSON.stringify(b));
  } catch {
    /* storage unavailable */
  }
}

/** Problems with the buyer's details, by field. */
/** Demo store: made-up courier prices (live stores get real ones from the couriers). */
function demoQuotes(kg: number, abroad: boolean): DeliveryQuote[] {
  const k = Math.max(0.5, kg);
  return abroad
    ? [{ name: 'DHL Express', price: Math.round((38000 + 14000 * k) / 100) * 100, days: '3-5 working days', quote: 'demo' }]
    : [
        { name: 'GIG Logistics', price: Math.round((3200 + 900 * k) / 100) * 100, days: 'Within 2 days', quote: 'demo' },
        { name: 'DHL Express', price: Math.round((6500 + 1500 * k) / 100) * 100, days: 'Within 1 day', quote: 'demo' },
      ];
}

function checkBuyer(b: Buyer, pickup: boolean): Partial<Record<keyof Buyer, string>> {
  const e: Partial<Record<keyof Buyer, string>> = {};
  if (!b.name.trim()) e.name = 'Enter your name';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email.trim())) e.email = 'Enter a valid email address';
  if (!/^\+?[0-9 ()-]{7,20}$/.test(b.phone.trim())) e.phone = 'Enter a valid phone number';
  if (!pickup && !b.address.trim()) e.address = 'Enter your delivery address';
  if (!pickup && !b.city.trim()) e.city = 'Enter your city or town';
  if (!pickup && !WORLD_BY_CODE.has(b.country)) e.country = 'Choose your country';
  return e;
}

/** What happened to a payment, after Paystack sent the buyer back (?reference=...). */
type Paid =
  | { kind: 'checking' }
  | { kind: 'paid'; orderNo: number | string; total: number; pickup: boolean; digital?: boolean; downloads?: boolean; items: { title: string; quantity: number }[]; shipping?: { name: string; price: number } | null; discount?: AppliedDiscount | null; serviceFee?: number | null; trackToken?: string; payTo?: string; paypalUrl?: string | null }
  | { kind: 'pending' | 'failed' | 'error'; message: string; reference: string };

function useWidth() {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

/** What to show before any network request: the demo store, "which store?", or a spinner. */
function initialLoad(handle: string): Load {
  if (!LIVE) return { kind: 'ready', data: demoStore() };
  if (!handle) return { kind: 'missing', handle: '' };
  return { kind: 'loading' };
}

export function StorePage() {
  const [handle, setHandle] = useState(() => shopHandle());
  // A seller's own domain (e.g. adirehouse.com): ask the backend which store it opens.
  const [resolving, setResolving] = useState(() => LIVE && !handle && isOwnDomain(window.location.hostname));
  const [load, setLoad] = useState<Load>(() => (resolving ? { kind: 'loading' } : initialLoad(handle)));
  useEffect(() => {
    if (!resolving) return;
    fetchHandleForDomain(window.location.hostname).then(h => {
      if (h) setHandle(h);
      else setLoad({ kind: 'missing', handle: window.location.hostname });
      setResolving(false);
    });
  }, [resolving]);

  const fetchStore = useCallback(() => {
    liveStore(handle)
      .then(data => setLoad({ kind: 'ready', data }))
      .catch(e =>
        setLoad(
          e instanceof ApiError && e.status === 404
            ? { kind: 'missing', handle }
            : { kind: 'error', message: e instanceof Error ? e.message : 'This store could not be loaded.' },
        ),
      );
  }, [handle]);

  // Live mode with a store address: load it once on open.
  useEffect(() => {
    if (LIVE && handle) fetchStore();
  }, [fetchStore, handle]);

  const retry = () => {
    setLoad({ kind: 'loading' });
    fetchStore();
  };

  if (load.kind === 'ready') return <Store data={load.data} />;
  return (
    <div className="sp-msg">
      <Logo />
      {load.kind === 'loading' && <p role="status">Opening the store…</p>}
      {load.kind === 'missing' && (
        <>
          <h1>{load.handle ? `There's no store at ${load.handle}.${STORE_DOMAIN || 'aquenora.com'}` : 'Which store are you looking for?'}</h1>
          <p>Check the link the seller sent you. Store links look like adirehouse.aquenora.com.</p>
        </>
      )}
      {load.kind === 'error' && (
        <>
          <p>{load.message}</p>
          <button type="button" className="btn-dark sp-retry" onClick={retry}>Try again</button>
        </>
      )}
    </div>
  );
}

/** Lower-case words of a search, for showing matching products first. */
const words = (q: string) => q.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');

/** Opened from AQUENORA's shopping side (not the store's own address). */
export interface Embedded {
  onBack: () => void;
  backLabel: string;
  /** What the shopper searched for: matching products are shown first. */
  query?: string;
  /** Paystack sends the buyer here after paying: the store's own website. */
  returnUrl: string;
}

export function Store({ data, embedded }: { data: StoreData; embedded?: Embedded }) {
  const width = useWidth();
  const country = COUNTRIES.find(c => c.id === data.country) ?? COUNTRIES[0];
  /** In the seller's currency: what Paystack charges. */
  const fmt = (n: number) => country.sym + Math.round(Number(n) || 0).toLocaleString();
  // Buyers can see prices in their own currency (display only).
  const rates = useRates();
  const homeCur = sellerCurrency(data.country);
  // Prices start in the shop's own currency (Naira for Nigerian shops): that's what the buyer is charged.
  // A phone set to "English (US)" doesn't mean the buyer is in the US, so we never switch on our own.
  const [cur, setCur] = useState<string>(() => loadCurrency() ?? homeCur);
  const showCur = cur === homeCur || convert(1, homeCur, cur, rates) != null ? cur : homeCur;
  const foreign = showCur !== homeCur;
  /** Prices as the buyer sees them. */
  const show = (n: number) => (foreign ? formatMoney(convert(Number(n) || 0, homeCur, showCur, rates)!, showCur) : fmt(n));
  const pickCurrency = (code: string) => { setCur(code); saveCurrency(code); };
  const d = data.design;
  const ink = d.colors.text;
  // Words on card-coloured panels (receipt, bag, checkout, shop visit): the "Text on products" colour.
  const cardInk = cardTextOf(d);
  // "Sell like this on AQUENORA": the same rule as the "Powered by" badge (gone once Pro is paid), and
  // never inside the AQUENORA app, where the buyer is already one step from selling.
  const sell: Sell | null = data.showBadge && !embedded ? { handle: data.handle, services: data.bookings } : null;
  // ?track=... (from the buyer's confirmation email): the order's progress instead of the shop.
  const [tracking, setTracking] = useState(() => (embedded ? '' : new URLSearchParams(window.location.search).get('track') ?? ''));
  const openTracking = (token: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set('track', token);
    window.history.pushState(null, '', url.toString());
    setTracking(token);
    window.scrollTo(0, 0);
  };
  const closeTracking = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('track');
    window.history.replaceState(null, '', url.toString());
    setTracking('');
  };

  const byKey = useMemo(() => new Map(data.items.map(i => [i.key, i])), [data.items]);
  /** One bag line with its product, the price for its choices, and how many can be bought. */
  const lineOf = useCallback((key: string) => {
    const l = parseLineKey(key);
    const item = byKey.get(l.product);
    if (!item) return null;
    const picked = pickedFromLabels(item.options, l.choices);
    // Choices must still exist (the seller may have changed them).
    if (item.options?.groups.length && picked.some(i => i < 0)) return null;
    return {
      key,
      item,
      choices: l.choices,
      note: l.note,
      price: priceFor(item.price, item.options, picked),
      stock: stockFor(item.stock, item.options, picked, item.madeToOrderDays),
      label: l.choices.length ? `${item.name} (${l.choices.join(', ')})` : item.name,
      digital: !!item.digital,
    };
  }, [byKey]);
  const [bag, setBag] = useState<Bag>(() => {
    // Drop anything no longer for sale, and cap quantities at what's in stock.
    // A "you left something in your bag" email link (?bag=...) puts those items back.
    const saved = (!embedded && bagFromLink()) || loadBag(data.handle);
    const clean: Bag = {};
    for (const [k, q] of Object.entries(saved)) {
      const line = lineOf(k);
      if (line && line.stock > 0 && Number(q) > 0) clean[k] = Math.min(Number(q), line.stock);
    }
    return clean;
  });
  const [open, setOpen] = useState(() => !embedded && !!bagFromLink());
  useEffect(() => {
    // Once refilled, take the bag out of the address so a refresh doesn't undo later changes.
    if (embedded || !bagFromLink()) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('bag');
    window.history.replaceState(null, '', url.toString());
  }, [embedded]);
  const [note, setNote] = useState('');
  // Delivery or pickup, remembered for checkout. Pickup only while the seller offers it.
  const [choice, setChoice] = useState<Fulfillment>(() => (data.pickup ? loadFulfillment(data.handle) : 'delivery'));
  const fulfillment: Fulfillment = data.pickup ? choice : 'delivery';
  useEffect(() => saveFulfillment(data.handle, fulfillment), [data.handle, fulfillment]);

  // Checkout: the bag, then the buyer's details, then Paystack's payment page.
  const [stage, setStage] = useState<'bag' | 'details'>('bag');
  const [buyer, setBuyer] = useState<Buyer>(() => {
    const b = loadBuyer();
    return b.country ? b : { ...b, country: data.shipsFrom ?? guessBuyerCountry() ?? '' };
  });
  const [shipId, setShipId] = useState('');
  // Food shops: the day and time slot the order is for; "Request a catering quote" page.
  const [foodPick, setFoodPick] = useState<FoodPick>(null);
  const [cateringOpen, setCateringOpen] = useState(false);
  const colours = useColours(d);
  // Live courier prices: fetched for one address and bag (key), cleared when either changes.
  const [quotes, setQuotes] = useState<{ key: string; list: DeliveryQuote[] } | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');
  // Order payments come back with ?reference=aq_...; booking payments (aqb_) go to the booking page instead.
  const orderReference = () => { const r = new URLSearchParams(window.location.search).get('reference'); return r && !r.startsWith('aqb_') ? r : null; };
  const [paid, setPaid] = useState<Paid | null>(() => (!embedded && orderReference() ? { kind: 'checking' } : null));
  // Bookings: /book (or ?book=1) opens the booking page; ?booking=<token> is a customer's own booking.
  const [bookService, setBookService] = useState<string | undefined>(undefined);
  const [bookOpen, setBookOpen] = useState(() => !embedded && (/^\/book\/?$/.test(window.location.pathname) || new URLSearchParams(window.location.search).has('book')));
  const [bookingToken, setBookingToken] = useState(() => (embedded ? '' : new URLSearchParams(window.location.search).get('booking') ?? ''));
  // ?review=<token>: the customer's "How was it?" page (from their email).
  const [reviewToken, setReviewToken] = useState(() => (embedded ? '' : new URLSearchParams(window.location.search).get('review') ?? ''));
  const closeReview = () => {
    setReviewToken('');
    const url = new URL(window.location.href);
    ['review', 'stars'].forEach(k => url.searchParams.delete(k));
    window.history.replaceState(null, '', url.toString());
  };
  // Customer reviews: the shop's rating, and stars on each product.
  const [reviews, setReviews] = useState<PublicReview[]>(() => (LIVE ? [] : DEMO_REVIEWS));
  useEffect(() => {
    if (LIVE && data.rating.count > 0) reviewApi.list(data.handle).then(r => setReviews(r.reviews)).catch(() => {});
  }, [data.handle, data.rating.count]);
  const productRating = (key: string) => {
    const mine = reviews.filter(r => r.product_ids.includes(key));
    return mine.length ? summarize(mine) : null;
  };
  const closeBooking = () => {
    setBookOpen(false);
    setBookService(undefined);
    setBookingToken('');
    const url = new URL(window.location.href);
    ['book', 'booking', 'reference', 'trxref'].forEach(k => url.searchParams.delete(k));
    if (/^\/book\/?$/.test(url.pathname)) url.pathname = '/';
    window.history.replaceState(null, '', url.toString());
  };
  const [query, setQuery] = useState(embedded?.query ?? '');
  const found = useMemo(() => {
    const w = words(query);
    if (!w.length) return null;
    return new Set(data.items.filter(i => w.every(x => plain(`${i.name} ${i.description ?? ''}`).includes(x))).map(i => i.key));
  }, [query, data.items]);
  const [collection, setCollection] = useState('all');
  const [sort, setSort] = useState<'newest' | 'low' | 'high'>('newest');
  const shown = useMemo(() => {
    const searched = found ? [...data.items.filter(i => found.has(i.key)), ...data.items.filter(i => !found.has(i.key))] : data.items;
    const inCollection = collection === 'all' ? searched : searched.filter(i => i.collections?.includes(collection));
    if (sort === 'newest') return inCollection;
    const price = (i: StoreItem) => fromPrice(i.price, i.options);
    return [...inCollection].sort((a, b) => (sort === 'low' ? price(a) - price(b) : price(b) - price(a)));
  }, [found, data.items, collection, sort]);
  const usedCollections = data.collections.filter(c => data.items.some(i => i.collections?.includes(c.id)));

  // Back from Paystack: ask the shop whether the payment went through.
  const checkPayment = useCallback((reference: string) => {
    verifyPayment(reference)
      .then((r: PaymentResult) => {
        if (r.status === 'paid') {
          setPaid({ kind: 'paid', orderNo: r.order.display_id, total: r.checkout.amount, pickup: r.checkout.fulfillment === 'pickup', digital: r.checkout.fulfillment === 'digital', downloads: r.checkout.fulfillment === 'digital' || r.checkout.items.some(i => (i as { digital?: boolean }).digital), items: r.checkout.items, shipping: r.checkout.shipping ?? null, discount: r.checkout.discount ?? null, serviceFee: r.checkout.service_fee ?? null, trackToken: r.track_token });
          setBag({});
          forgetCode(data.handle);
          const url = new URL(window.location.href);
          url.searchParams.delete('reference');
          url.searchParams.delete('trxref');
          window.history.replaceState(null, '', url.toString());
        } else {
          setPaid({ kind: r.status, message: r.message, reference });
        }
      })
      .catch(e => setPaid({ kind: 'error', message: e instanceof Error ? e.message : 'Could not check your payment.', reference }));
  }, []);
  useEffect(() => {
    const reference = orderReference();
    if (reference && LIVE) checkPayment(reference);
  }, [checkPayment]);

  useEffect(() => saveBag(data.handle, bag), [data.handle, bag]);
  useEffect(() => { if (!tracking) countVisit(data.handle, !!embedded); }, [data.handle, embedded, tracking]);
  useEffect(() => {
    document.title = data.name;
    document.body.style.background = d.colors.background;
  }, [data.name, d.colors.background]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeBag();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const setQty = (key: string, qty: number) => {
    const line = lineOf(key);
    if (!line) return;
    setBag(b => {
      const next = { ...b };
      const q = Math.max(0, Math.min(qty, line.stock));
      if (q === 0) delete next[key];
      else next[key] = q;
      return next;
    });
  };

  // A product's own address (/p/<handle>, from Google or a shared link) opens that product.
  const [viewing, setViewingState] = useState<StoreItem | null>(() => {
    const slug = embedded ? null : window.location.pathname.match(/^\/p\/([a-z0-9-]+)\/?$/i)?.[1];
    return slug ? data.items.find(i => i.handle === slug || i.key === slug) ?? null : null;
  });
  // While a product is open, the address is its own page, so it can be copied and shared.
  const setViewing = (item: StoreItem | null) => {
    setViewingState(item);
    if (embedded) return;
    const url = new URL(window.location.href);
    // store.html?shop=... (before the domain is live) has no product addresses.
    if (/\.html$/.test(url.pathname)) return;
    const onProduct = /^\/p\//.test(url.pathname);
    if (item) url.pathname = `/p/${item.handle ?? item.key}`;
    else if (onProduct) url.pathname = '/';
    else return;
    window.history.replaceState(null, '', url.toString());
  };

  const add = (item: StoreItem, choices: string[] = [], buyerNote = '') => {
    const key = lineKey({ product: item.key, choices, note: buyerNote.trim() });
    const line = lineOf(key);
    if (!line) return;
    // Lines of the same product share its stock unless each choice has its own.
    const sameStock = Object.entries(bag)
      .filter(([k]) => {
        const o = lineOf(k);
        return o && o.item.key === item.key && (!item.options?.stock_per_choice || o.choices[0] === choices[0]);
      })
      .reduce((a, [, q]) => a + q, 0);
    if (sameStock >= line.stock) {
      setNote(`Only ${line.stock} left of ${line.label}`);
    } else {
      setQty(key, (bag[key] ?? 0) + 1);
      setNote(`${line.label} added to your bag`);
    }
    window.setTimeout(() => setNote(''), 2200);
  };

  const lines = Object.entries(bag).flatMap(([k, q]) => {
    const line = lineOf(k);
    return line ? [{ ...line, qty: q }] : [];
  });
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const subtotal = lines.reduce((a, l) => a + l.qty * l.price, 0);
  // A discount code: checked when applied, again whenever the bag changes, and by the server when paying.
  const [discount, setDiscount] = useState<AppliedDiscount | null>(null);
  const bagItems = lines.map(l => ({ product_id: l.item.key, quantity: l.qty, ...(l.choices.length ? { choices: l.choices } : {}) }));
  const bagSig = JSON.stringify(bagItems);
  const checkBag = (code: string) => checkCode(data.handle, code, { items: bagItems }, subtotal, fmt);
  useEffect(() => {
    if (!discount) return;
    if (!lines.length) { setDiscount(null); return; }
    checkBag(discount.code).then(setDiscount).catch(e => { setDiscount(null); setNote(e instanceof Error ? e.message : 'Your code was removed.'); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bagSig]);
  const off = discount ? Math.min(discount.amount, subtotal) : 0;
  function closeBag() {
    setOpen(false);
    setStage('bag');
  }
  // A bag of downloads only needs no delivery or address ('digital'); anything physical does.
  const allDigital = lines.length > 0 && lines.every(l => l.digital);
  const how: 'delivery' | 'pickup' | 'digital' = allDigital ? 'digital' : fulfillment;
  // Delivery options for the buyer's country. No options at all: the shop arranges delivery at home.
  const delivering = how === 'delivery';
  const abroad = !!buyer.country && buyer.country !== data.shipsFrom;
  // Same-day cut-off (food shops): how long is left today, by the shop's clock.
  const cutoff = data.shipping.cutoff ? cutoffText(data.shipping.cutoff, shopNow(data.country).time) : null;
  // Prices by weight (the shop's own agent's rates) use the bag's weight; the server checks it the same way.
  const bagKg = bagWeight(lines.map(l => ({ qty: l.qty, weightKg: l.item.weightKg ?? null, digital: !!l.digital })), data.usualKg ?? null);
  const ownOptions = delivering && buyer.country ? pricedOptionsFor(data.shipping, data.shipsFrom, buyer.country, bagKg) : [];
  // Couriers' live prices for this address and bag (only while neither has changed).
  const liveOn = delivering && !!data.liveShipping && !!buyer.country && !data.shipping.excluded?.includes(buyer.country);
  const quoteKey = JSON.stringify([buyer.name.trim(), buyer.email.trim(), buyer.phone.trim(), buyer.address.trim(), buyer.city.trim(), buyer.region.trim(), buyer.country, lines.filter(l => !l.digital).map(l => [l.item.key, l.qty, l.choices])]);
  const liveQuotes = liveOn && quotes?.key === quoteKey ? quotes.list : [];
  const shipOptions: { id: string; name: string; price: number; days: string; quote?: string }[] = [
    ...liveQuotes.map((q, i) => ({ id: `live-${i}`, name: q.name, price: q.price, days: q.days, quote: q.quote })),
    ...ownOptions,
  ];
  const arranged = delivering && !abroad && data.shipping.options.length === 0;
  const blocked = delivering && !!buyer.country && (abroad && !data.sellsAbroad ? 'abroad-off' : !arranged && shipOptions.length === 0 && !liveOn ? 'no-option' : '');
  const chosen = shipOptions.find(o => o.id === shipId) ?? (shipOptions.length === 1 && !liveOn ? shipOptions[0] : undefined);
  const getQuotes = async () => {
    const missing = checkBuyer(buyer, false);
    if (Object.keys(missing).length) { setShowErrors(true); setQuoteError('Fill in your details and address first.'); return; }
    setQuoting(true);
    setQuoteError('');
    try {
      const list = LIVE
        ? (await fetchDeliveryQuotes(data.handle, {
            name: buyer.name.trim(), email: buyer.email.trim(), phone: buyer.phone.trim(), address: buyer.address.trim(), city: buyer.city.trim(),
            region: buyer.region.trim() || undefined, country: buyer.country,
            items: lines.filter(l => !l.digital).map(l => ({ product_id: l.item.key, quantity: l.qty, ...(l.choices.length ? { choices: l.choices } : {}) })),
          })).quotes
        : demoQuotes(bagKg || 1, abroad);
      setQuotes({ key: quoteKey, list });
      if (!list.length) setQuoteError(`No courier can take this order to ${countryLabel} right now.${ownOptions.length ? " Choose one of the shop's options." : ''}`);
      else setShipId('live-0');
    } catch (e) {
      setQuoteError(e instanceof Error ? e.message : "Couldn't get delivery prices. Please try again.");
    } finally {
      setQuoting(false);
    }
  };
  const shippingPrice = delivering ? chosen?.price ?? 0 : 0;
  // AQUENORA's service fee: on top, on the items after any discount (never on delivery). The server works it out the same way.
  const serviceFee = Math.round((subtotal - off) * data.serviceFeePercent) / 100;
  const total = subtotal - off + shippingPrice + serviceFee;
  const countryLabel = WORLD_BY_CODE.get(buyer.country)?.name ?? 'your country';
  const errors = checkBuyer(buyer, how !== 'delivery');
  const editBuyer = (patch: Partial<Buyer>) => {
    setBuyer(b => ({ ...b, ...patch }));
    setPayError('');
  };

  const pay = async () => {
    if (Object.keys(errors).length) {
      setShowErrors(true);
      return;
    }
    if (blocked) return;
    if (data.food && how !== 'digital' && !foodPick) {
      setShowErrors(true);
      setPayError('Choose the day and time you want your order.');
      return;
    }
    if (delivering && !arranged && !chosen) {
      setShowErrors(true);
      setPayError(liveOn && !shipOptions.length ? 'Tap "Get courier prices", then choose a courier.' : 'Choose a delivery option.');
      return;
    }
    saveBuyer(buyer);
    setPaying(true);
    setPayError('');
    if (!LIVE) {
      // Demo: no real payment. Show what the buyer would see afterwards.
      window.setTimeout(() => {
        setPaid({ kind: 'paid', orderNo: 1044, total, pickup: how === 'pickup', digital: how === 'digital', downloads: lines.some(l => l.digital), items: lines.map(l => ({ title: l.label, quantity: l.qty })), shipping: chosen ? { name: chosen.name, price: chosen.price } : null, discount, serviceFee, trackToken: lines.some(l => l.digital) ? 'demo-digital' : 'demo', ...(data.payDirect ? { payTo: data.demoPayTo } : {}) });
        setBag({});
        setDiscount(null);
        forgetCode(data.handle);
        setOpen(false);
        setPaying(false);
      }, 600);
      return;
    }
    try {
      const back = new URL(embedded ? embedded.returnUrl : window.location.href);
      back.search = '';
      back.hash = '';
      const shop = embedded ? (STORE_DOMAIN ? null : data.handle) : new URLSearchParams(window.location.search).get('shop');
      if (shop) back.searchParams.set('shop', shop);
      const started = await startCheckout(data.handle, {
        email: buyer.email.trim(),
        name: buyer.name.trim(),
        phone: buyer.phone.trim(),
        fulfillment: how,
        ...(how === 'delivery'
          ? {
              address: buyer.address.trim(),
              city: buyer.city.trim(),
              region: buyer.region.trim() || undefined,
              postal_code: buyer.postalCode.trim() || undefined,
              country: buyer.country,
              ...(chosen?.quote ? { shipping_quote: chosen.quote } : { shipping_option_id: chosen?.id }),
            }
          : {}),
        ...(foreign ? { display_currency: showCur } : {}),
        marketing_opt_in: buyer.optIn,
        ...(discount ? { discount_code: discount.code } : {}),
        return_url: back.toString(),
        items: lines.map(l => ({
          product_id: l.item.key,
          quantity: l.qty,
          ...(l.choices.length ? { choices: l.choices } : {}),
          ...(l.note ? { note: l.note } : {}),
        })),
        ...(data.food && how !== 'digital' && foodPick ? { food_slot: { date: foodPick.date, from: foodPick.from } } : {}),
      });
      if (started.direct) {
        // Pay the shop directly: the order is placed; show how to pay.
        setPaid({ kind: 'paid', orderNo: started.order.display_id, total: started.amount, pickup: how === 'pickup', items: lines.map(l => ({ title: l.label, quantity: l.qty })), shipping: chosen ? { name: chosen.name, price: chosen.price } : null, discount, serviceFee: null, trackToken: started.track_token, payTo: started.pay_to, paypalUrl: started.paypal_url ?? null });
        setBag({});
        setDiscount(null);
        forgetCode(data.handle);
        setOpen(false);
        setPaying(false);
        return;
      }
      window.location.assign(started.authorization_url);
    } catch (e) {
      setPaying(false);
      setPayError(e instanceof Error ? e.message : 'Could not start the payment. Please try again.');
    }
  };
  const fieldError = (k: keyof Buyer) => (showErrors && errors[k] ? errors[k] : '');

  if (reviewToken) {
    return <ReviewInvitePage token={reviewToken} design={d} shopName={data.name} onBack={closeReview} sell={sell} />;
  }
  if (bookingToken) {
    const ref = new URLSearchParams(window.location.search).get('reference');
    return <ManageBooking token={bookingToken} reference={ref?.startsWith('aqb_') ? ref : null} design={d} fmt={fmt} onBack={closeBooking} sell={sell} />;
  }
  if (cateringOpen && data.food?.catering) {
    return <CateringForm handle={data.handle} shopName={data.name} c={colours} currencySymbol={country.sym} onBack={() => setCateringOpen(false)} />;
  }
  if (bookOpen) {
    return <BookingFlow handle={data.handle} shopName={data.name} design={d} fmt={fmt} onBack={closeBooking} startService={bookService} sell={sell} />;
  }
  if (tracking) {
    return <TrackOrder token={tracking} design={d} shopName={data.name} verified={data.verified} fmt={fmt} onBack={closeTracking} sell={sell} />;
  }

  return (
    <div className="sp" style={{ color: ink, fontFamily: STORE_FONTS[d.fonts.body].family }}>
      {embedded && (
        <div className="sp-embed" style={{ background: d.colors.background }}>
          <button type="button" className="sp-embed-back" style={{ color: d.colors.text }} onClick={embedded.onBack}>‹ {embedded.backLabel}</button>
          {found && query && (
            <div className="sp-found" style={{ background: d.colors.accent, color: d.colors.accent_text }}>
              <span>{found.size ? `${found.size} ${found.size === 1 ? 'match' : 'matches'} for “${query}” shown first` : `No matches for “${query}” here. Showing everything.`}</span>
              <button type="button" onClick={() => setQuery('')} style={{ color: d.colors.accent_text }}>✕ Clear</button>
            </div>
          )}
        </div>
      )}
      <StoreView
        variant="page"
        name={data.name}
        verified={data.verified}
        rating={data.rating}
        location={data.location}
        topSeller={data.topSeller}
        ratingFor={productRating}
        onRating={() => document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth' })}
        toolbar={data.items.length > 1 || data.bookings || data.food?.catering ? (
          <div className="sp-tools">
            {data.food?.catering && (
              <button type="button" className="sp-book" style={{ background: d.colors.accent, color: d.colors.accent_text }} onClick={() => setCateringOpen(true)}>
                <span>Request a catering quote</span><span aria-hidden="true">›</span>
              </button>
            )}
            {data.bookings && (
              <button type="button" className="sp-book" style={{ background: d.colors.accent, color: d.colors.accent_text }} onClick={() => setBookOpen(true)}>
                <span>Book an appointment</span><span aria-hidden="true">›</span>
              </button>
            )}
            {data.bookings && <Packages handle={data.handle} shopName={data.name} design={d} fmt={fmt} onBook={id => { setBookService(id); setBookOpen(true); window.scrollTo(0, 0); }} />}
            {usedCollections.length > 0 && (
              <div className="sp-tabs" role="tablist" aria-label="Collections">
                {[{ id: 'all', name: 'All' }, ...usedCollections].map(c => (
                  <button key={c.id} type="button" role="tab" aria-selected={collection === c.id} className="sp-tab"
                    style={collection === c.id ? { background: d.colors.text, color: d.colors.background, borderColor: d.colors.text } : { color: d.colors.text, borderColor: d.colors.text + '33' }}
                    onClick={() => setCollection(c.id)}>{c.name}</button>
                ))}
              </div>
            )}
            {data.items.length > 0 && <div className="sp-sortbar">
              <span>{shown.length} {shown.length === 1 ? 'product' : 'products'}</span>
              <label className="sp-sort" style={{ color: d.colors.text, borderColor: d.colors.text + '33' }}>
                <span className="sr-only">Sort</span>
                <select value={sort} onChange={e => setSort(e.target.value as typeof sort)} style={{ color: d.colors.text }}>
                  <option value="newest">Newest</option>
                  <option value="low">Price: low to high</option>
                  <option value="high">Price: high to low</option>
                </select>
              </label>
            </div>}
          </div>
        ) : null}
        design={d}
        narrow={width < 600}
        items={shown}
        fmt={show}
        bagCount={count}
        onAdd={add}
        onOpenBag={() => setOpen(true)}
        onOpen={setViewing}
      />
      <ShopReviews summary={reviews.length ? summarize(reviews) : { average: data.rating.average, count: 0, counts: [0, 0, 0, 0, 0] }} reviews={reviews} design={d} />
      {viewing && (
        <ProductPhotos
          item={viewing}
          rating={productRating(viewing.key)}
          show={show}
          design={d}
          sizeGuide={data.sizeGuide}
          onClose={() => setViewing(null)}
          onAdd={(choices, buyerNote) => { add(viewing, choices, buyerNote); setViewing(null); }}
        />
      )}

      {data.pickup && <ShopVisit pickup={data.pickup} country={data.country} ink={cardInk} card={d.colors.card} />}

      <Returns policy={data.returnsPolicy} shop={data.name} ink={cardInk} card={d.colors.card} />

      <footer className="sp-foot">
        <label className="sp-cur">
          <span>Prices in</span>
          <select value={showCur} onChange={e => pickCurrency(e.target.value)} style={{ color: cardInk, borderColor: cardInk + '40', background: d.colors.card }}>
            {currencyChoices(rates, homeCur).map(c => <option key={c.code} value={c.code}>{c.label}</option>)}
          </select>
        </label>
        {foreign && <span>About; you pay in {country.curName}</span>}
        {data.sellsAbroad && <span>Ships worldwide</span>}
        {data.pickup && <span>Pickup available in {data.pickup.area}</span>}
        {data.showBadge && (
          <a className="sp-badge" href="https://aquenora.com" target="_blank" rel="noopener noreferrer" title={`AQUENORA: ${TAGLINE}`} style={{ color: ink }}>
            Powered by <Mark size="1.5em" /> <b>AQUENORA</b>
          </a>
        )}
        <SellLine sell={sell} from="store" color={ink} services={data.bookings && !data.items.length} />
      </footer>

      {note && <div className="toast" role="status">{note}</div>}

      {paid && (
        <div className="sp-overlay sp-center">
          <div className="sp-receipt" role="dialog" aria-modal="true" aria-labelledby="sp-receipt-title" style={{ background: d.colors.card, color: cardInk }}>
            {paid.kind === 'checking' && <p role="status" id="sp-receipt-title">Checking your payment…</p>}
            {paid.kind === 'paid' && paid.payTo && (
              <>
                <div className="sp-tick" style={{ background: d.colors.accent, color: d.colors.accent_text }} aria-hidden="true">✓</div>
                <h2 id="sp-receipt-title">Order #{paid.orderNo} placed. One step left</h2>
                <p className="sp-pick-note">Send <b>{fmt(paid.total)}</b> to {data.name}:</p>
                <div className="sp-payto">{paid.payTo}</div>
                {paid.paypalUrl && <a className="sp-paypal" href={paid.paypalUrl} target="_blank" rel="noopener noreferrer">Pay with PayPal</a>}
                <button type="button" className="sp-copy" style={{ color: cardInk }} onClick={() => navigator.clipboard?.writeText(paid.payTo!).catch(() => {})}>Copy details</button>
                <p className="sp-pick-note">Use <b>Order {paid.orderNo}</b> as the reference. {data.name} will confirm when the money arrives, then get your order ready. We've emailed you these details too.</p>
                <ul className="sp-receipt-items">
                  {paid.items.map((i, n) => <li key={n}>{i.title}{i.quantity > 1 ? ` ×${i.quantity}` : ''}</li>)}
                </ul>
                {paid.shipping && <div className="sp-total sp-total-sub"><span>{paid.shipping.name}</span><span>{fmt(paid.shipping.price)}</span></div>}
                <div className="sp-total"><span>To pay</span><span>{fmt(paid.total)}</span></div>
                {data.design.social.whatsapp && (
                  <a className="sp-wa" href={`https://wa.me/${data.design.social.whatsapp}?text=${encodeURIComponent(`Hi ${data.name}, I placed order #${paid.orderNo} and I'm sending the payment now`)}`} target="_blank" rel="noreferrer">
                    Tell {data.name} on WhatsApp
                  </a>
                )}
                {paid.trackToken && !embedded && (
                  <button type="button" className="sp-checkout" style={{ background: d.colors.accent, color: d.colors.accent_text, opacity: 1 }} onClick={() => { openTracking(paid.trackToken!); setPaid(null); }}>
                    Track my order
                  </button>
                )}
                <button type="button" className={paid.trackToken && !embedded ? 'sp-back' : 'sp-checkout'} style={paid.trackToken && !embedded ? { color: cardInk } : { background: d.colors.accent, color: d.colors.accent_text, opacity: 1 }} onClick={() => setPaid(null)}>
                  Keep shopping
                </button>
                <SellLine sell={sell} from="receipt" color={cardInk} services={false} />
              </>
            )}
            {paid.kind === 'paid' && !paid.payTo && (
              <>
                <div className="sp-tick" style={{ background: d.colors.accent, color: d.colors.accent_text }} aria-hidden="true">✓</div>
                <h2 id="sp-receipt-title">Thank you! Order #{paid.orderNo} is paid</h2>
                <ul className="sp-receipt-items">
                  {paid.items.map((i, n) => <li key={n}>{i.title}{i.quantity > 1 ? ` ×${i.quantity}` : ''}</li>)}
                </ul>
                {paid.discount && <div className="sp-total sp-total-sub sp-total-off"><span>Discount ({paid.discount.code})</span><span>−{fmt(paid.discount.amount)}</span></div>}
                {paid.shipping && <div className="sp-total sp-total-sub"><span>{paid.shipping.name}</span><span>{fmt(paid.shipping.price)}</span></div>}
                {!!paid.serviceFee && <div className="sp-total sp-total-sub"><span>Service fee</span><span>{fmt(paid.serviceFee)}</span></div>}
                <div className="sp-total"><span>Paid</span><span>{fmt(paid.total)}</span></div>
                {paid.digital ? (
                  <p className="sp-pick-note"><b>Your downloads are ready.</b> We've also emailed you the link. A receipt from Paystack is in your email.</p>
                ) : paid.pickup && data.pickup ? (
                  <div className="sp-pick">
                    <p className="sp-pick-note"><b>Pick up in store.</b> A receipt from Paystack is in your email.</p>
                    <PickupDetails pickup={data.pickup} country={data.country} />
                  </div>
                ) : (
                  <p className="sp-pick-note">
                    {paid.shipping ? `${data.name} will send your order with ${paid.shipping.name} and share the tracking number.` : `${data.name} will contact you about delivery.`} A receipt from Paystack is in your email.
                  </p>
                )}
                {data.design.social.whatsapp && (
                  <a className="sp-wa" href={`https://wa.me/${data.design.social.whatsapp}?text=${encodeURIComponent(`Hi ${data.name}, I just paid for order #${paid.orderNo}`)}`} target="_blank" rel="noreferrer">
                    Contact {data.name} on WhatsApp
                  </a>
                )}
                {paid.trackToken && !embedded && (
                  <button type="button" className="sp-checkout" style={{ background: d.colors.accent, color: d.colors.accent_text, opacity: 1 }} onClick={() => { openTracking(paid.trackToken!); setPaid(null); }}>
                    {paid.downloads ? 'Download my files' : 'Track my order'}
                  </button>
                )}
                <button type="button" className={paid.trackToken && !embedded ? 'sp-back' : 'sp-checkout'} style={paid.trackToken && !embedded ? { color: cardInk } : { background: d.colors.accent, color: d.colors.accent_text, opacity: 1 }} onClick={() => setPaid(null)}>
                  Keep shopping
                </button>
                <SellLine sell={sell} from="receipt" color={cardInk} services={false} />
              </>
            )}
            {(paid.kind === 'pending' || paid.kind === 'failed' || paid.kind === 'error') && (
              <>
                <h2 id="sp-receipt-title">{paid.kind === 'failed' ? 'Payment not completed' : 'We couldn’t confirm your payment yet'}</h2>
                <p className="sp-pick-note">{paid.message} {paid.kind !== 'failed' ? 'If money left your account, your order will still come through. Check again in a minute.' : 'Your bag is still saved.'}</p>
                {paid.kind !== 'failed' && (
                  <button type="button" className="sp-checkout" style={{ background: d.colors.accent, color: d.colors.accent_text, opacity: 1 }} onClick={() => { setPaid({ kind: 'checking' }); checkPayment(paid.reference); }}>
                    Check again
                  </button>
                )}
                <button type="button" className="sp-back" style={{ color: cardInk }} onClick={() => setPaid(null)}>Back to the shop</button>
              </>
            )}
          </div>
        </div>
      )}

      {open && (
        <div className="sp-overlay" onClick={closeBag}>
          <aside
            className="sp-bag"
            role="dialog"
            aria-modal="true"
            aria-label="Your bag"
            style={{ background: d.colors.card, color: cardInk }}
            onClick={e => e.stopPropagation()}
          >
            <div className="sp-bag-head">
              <h2>Your bag</h2>
              <button type="button" className="sp-close" style={{ color: cardInk }} onClick={closeBag} aria-label="Close bag">×</button>
            </div>
            {cutoff && <p className={'sp-cutoff' + (cutoff.sameDay ? ' on' : '')} role="status">🕑 {cutoff.text}</p>}
            {lines.length === 0 ? (
              <p className="sp-bag-empty">Your bag is empty.</p>
            ) : (
              <ul className="sp-lines">
                {lines.map(({ key, label, note: lineNote, price, stock, qty }) => (
                  <li key={key}>
                    <div className="sp-line-name">
                      <span>{label}</span>
                      <span>{show(price * qty)}</span>
                    </div>
                    {lineNote && <div className="sp-line-note">Your note: {lineNote}</div>}
                    <div className="sp-qty" style={{ borderColor: cardInk + '33' }}>
                      <button type="button" style={{ color: cardInk }} onClick={() => setQty(key, qty - 1)} aria-label={`One less ${label}`}>−</button>
                      <span aria-live="polite">{qty}</span>
                      <button
                        type="button"
                        style={{ color: cardInk }}
                        disabled={qty >= stock}
                        onClick={() => setQty(key, qty + 1)}
                        aria-label={`One more ${label}`}
                      >
                        +
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {data.pickup && lines.length > 0 && !allDigital && (
              <fieldset className="sp-ful">
                <legend>How do you want to get it?</legend>
                {(['delivery', 'pickup'] as const).map(f => {
                  const on = fulfillment === f;
                  return (
                    <label key={f} className="sp-ful-opt" style={{ borderColor: on ? d.colors.accent : cardInk + '33' }}>
                      <input type="radio" name="fulfillment" value={f} checked={on} onChange={() => setChoice(f)} style={{ accentColor: d.colors.accent }} />
                      <span>
                        <b>{f === 'delivery' ? 'Delivery' : 'Pick up in store'}</b>
                        <small>{f === 'delivery' ? 'Delivered to your address. Cost added at checkout.' : `Free · ${data.pickup!.area}`}</small>
                      </span>
                    </label>
                  );
                })}
                {fulfillment === 'pickup' && <PickupDetails pickup={data.pickup} country={data.country} />}
              </fieldset>
            )}
            {data.food && lines.length > 0 && !allDigital && (
              <FoodSlotPicker handle={data.handle} demo={data.food.demo} lines={lines.filter(l => !l.digital).map(l => ({ key: l.item.key, name: l.item.name, qty: l.qty }))}
                value={foodPick} onChange={p => { setFoodPick(p); setPayError(''); }} ink={cardInk} accent={d.colors.accent} onAccent={d.colors.accent_text} />
            )}
            <div className="sp-total">
              <span>Subtotal</span>
              <span>{show(subtotal)}</span>
            </div>
            {lines.length > 0 && data.acceptsPayments && (
              <DiscountBox handle={data.handle} applied={discount} onApplied={setDiscount} check={checkBag} ink={cardInk} accent={d.colors.accent} accentText={d.colors.accent_text} fmt={show} />
            )}
            {off > 0 && (
              <div className="sp-total sp-total-sub sp-total-off">
                <span>Discount ({discount!.code})</span>
                <span>−{show(off)}</span>
              </div>
            )}
            {stage === 'details' && delivering && chosen && (
              <div className="sp-total sp-total-sub">
                <span>Delivery: {chosen.name}</span>
                <span>{chosen.price ? show(chosen.price) : 'Free'}</span>
              </div>
            )}
            {how === 'pickup' && lines.length > 0 && (
              <div className="sp-total sp-total-sub">
                <span>Pickup</span>
                <span>Free</span>
              </div>
            )}
            {stage === 'details' && lines.length > 0 && serviceFee > 0 && (
              <div className="sp-total sp-total-sub">
                <span>Service fee ({data.serviceFeePercent}%)</span>
                <span>{show(serviceFee)}</span>
              </div>
            )}
            {stage === 'details' && lines.length > 0 && (
              <form className="sp-form" noValidate onSubmit={e => { e.preventDefault(); pay(); }}>
                <h3>Your details</h3>
                <BuyerField label="Full name" value={buyer.name} error={fieldError('name')} autoComplete="name" ink={cardInk}
                  onChange={v => editBuyer({ name: v })} />
                <BuyerField label="Email" type="email" value={buyer.email} error={fieldError('email')} autoComplete="email" ink={cardInk}
                  hint="Your receipt is sent here." onChange={v => editBuyer({ email: v })} />
                <BuyerField label="Phone (WhatsApp if you have it)" type="tel" value={buyer.phone} error={fieldError('phone')} autoComplete="tel" ink={cardInk}
                  onChange={v => editBuyer({ phone: v })} />
                {how === 'digital' && <p className="sp-soon">⚡ Downloads only: nothing to deliver. You get your files straight after paying, and by email.</p>}
                {how === 'delivery' && (
                  <>
                    <label className="sp-field">
                      <span>Country</span>
                      <select value={buyer.country} autoComplete="country" aria-invalid={!!fieldError('country')}
                        style={{ color: cardInk, borderColor: fieldError('country') ? 'oklch(0.55 0.18 30)' : cardInk + '33', background: d.colors.card }}
                        onChange={e => { editBuyer({ country: e.target.value }); setShipId(''); }}>
                        <option value="">Choose…</option>
                        {COUNTRY_LIST.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
                      </select>
                      {fieldError('country') && <small className="sp-field-error">{fieldError('country')}</small>}
                    </label>
                    <BuyerField label="Delivery address" value={buyer.address} error={fieldError('address')} autoComplete="street-address" ink={cardInk}
                      onChange={v => editBuyer({ address: v })} />
                    <BuyerField label="City or town" value={buyer.city} error={fieldError('city')} autoComplete="address-level2" ink={cardInk}
                      onChange={v => editBuyer({ city: v })} />
                    <div className="sp-two">
                      <BuyerField label="State / province" value={buyer.region} error="" autoComplete="address-level1" ink={cardInk}
                        onChange={v => editBuyer({ region: v })} />
                      <BuyerField label="Postcode" value={buyer.postalCode} error="" autoComplete="postal-code" ink={cardInk}
                        onChange={v => editBuyer({ postalCode: v })} />
                    </div>
                    {blocked === 'abroad-off' && <div className="sp-pay-error" role="alert">This shop only delivers within {WORLD_BY_CODE.get(data.shipsFrom ?? '')?.name ?? 'its own country'}.</div>}
                    {blocked === 'no-option' && <div className="sp-pay-error" role="alert">{optionsFor(data.shipping, data.shipsFrom, buyer.country).length ? `This order is too heavy for the shop's delivery to ${countryLabel}. Message the shop to ask.` : `This shop doesn't deliver to ${countryLabel} yet. Message the shop to ask.`}</div>}
                    {shipOptions.length > 0 && (
                      <fieldset className="sp-ful">
                        <legend>Delivery to {countryLabel}</legend>
                        {shipOptions.map(o => {
                          const on = chosen?.id === o.id;
                          return (
                            <label key={o.id} className="sp-ful-opt" style={{ borderColor: on ? d.colors.accent : cardInk + '33' }}>
                              <input type="radio" name="ship" checked={on} onChange={() => { setShipId(o.id); setPayError(''); }} style={{ accentColor: d.colors.accent }} />
                              <span>
                                <b>{o.name} · {o.price ? show(o.price) : 'Free'}</b>
                                {o.days && <small>{o.days}</small>}
                              </span>
                            </label>
                          );
                        })}
                      </fieldset>
                    )}
                    {liveOn && (
                      <div className="sp-live">
                        <button type="button" className="sp-live-btn" disabled={quoting} onClick={getQuotes} style={{ color: cardInk, borderColor: cardInk + '55' }}>
                          {quoting ? 'Getting prices…' : liveQuotes.length ? '↻ Refresh courier prices' : '🚚 Get courier prices for my address'}
                        </button>
                        {!liveQuotes.length && !quoteError && <small>Real prices from couriers like GIG and DHL, picked up from the shop and tracked to your door.</small>}
                        {quoteError && <div className="sp-pay-error" role="alert">{quoteError}</div>}
                      </div>
                    )}
                    {arranged && !liveQuotes.length && <p className="sp-soon">{liveOn ? 'Or leave it, and the shop will contact you to arrange delivery.' : 'The shop will contact you to arrange delivery.'}</p>}
                  </>
                )}
                <label className="sp-optin">
                  <input type="checkbox" checked={buyer.optIn} onChange={e => editBuyer({ optIn: e.target.checked })} style={{ accentColor: d.colors.accent }} />
                  <span>Send me news and offers from {data.name}</span>
                </label>
                {payError && <div className="sp-pay-error" role="alert">{payError}</div>}
                <button type="submit" className="sp-checkout sp-pay" disabled={paying || !!blocked} style={{ background: d.colors.accent, color: d.colors.accent_text }}>
                  {data.payDirect ? (paying ? 'Placing your order…' : `Place order · ${fmt(total)}`) : paying ? (data.paymentProvider === 'stripe' ? 'Opening secure checkout…' : data.paymentProvider === 'flutterwave' ? 'Opening Flutterwave…' : 'Opening Paystack…') : `Pay ${fmt(total)}`}
                </button>
                <p className="sp-soon">
                  {data.payDirect ? `Next, you'll see ${data.name}'s bank or mobile money details and pay them directly.` : LIVE ? (data.paymentProvider === 'stripe' ? 'You pay securely by card, Apple Pay or Google Pay on Stripe.' : data.paymentProvider === 'flutterwave' ? 'You pay securely on Flutterwave: card, mobile money or bank transfer.' : 'You pay securely on Paystack: card, bank transfer or USSD.') : 'Demo store: no real payment is taken.'}{serviceFee > 0 ? ` The service fee keeps AQUENORA running; ${data.name} gets its full price.` : ''}
                  {foreign ? (data.payDirect ? ` You'll send ${fmt(total)} in ${country.curName} (about ${show(total)}).` : ` You're charged in ${country.curName} (${fmt(total)}, about ${show(total)}); your bank converts it.`) : ''}
                </p>
                <button type="button" className="sp-back" style={{ color: cardInk }} onClick={() => setStage('bag')}>← Back to bag</button>
              </form>
            )}
            {stage === 'bag' && (
              <>
                <button
                  type="button"
                  className="sp-checkout"
                  disabled={!data.acceptsPayments || lines.length === 0}
                  style={{ background: d.colors.accent, color: d.colors.accent_text, opacity: !data.acceptsPayments || lines.length === 0 ? 0.5 : 1 }}
                  onClick={() => { setShowErrors(false); setStage('details'); }}
                >
                  Checkout
                </button>
                <p className="sp-soon">
                  {!data.acceptsPayments
                    ? "This shop isn't taking online payments yet. Message the shop to order."
                    : how === 'digital'
                      ? 'Instant download: you get your files straight after paying.'
                      : how === 'pickup'
                      ? 'Pay now, then collect your order from the shop during opening hours.'
                      : 'The shop arranges delivery with you after you pay.'}
                </p>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

/** Today's hours and whether the shop is open right now (shop's own time zone). */
function todayLine(pickup: Pickup, country: CountryId) {
  const { day } = shopNow(country);
  const open = isOpenNow(pickup, country);
  const h = pickup.hours[day];
  return { day, open, text: h ? (is24h(h) ? 'Open 24 hours today' : `Today ${hoursText(h)}`) : 'Closed today' };
}

/** Address, today's hours and instructions, shown in the bag when the buyer picks "Pick up in store". */
function PickupDetails({ pickup, country }: { pickup: Pickup; country: CountryId }) {
  const today = todayLine(pickup, country);
  return (
    <div className="sp-pick">
      <div className="sp-pick-addr">{pickup.address}</div>
      <div className="sp-pick-today">
        <span className={today.open ? 'sp-open' : 'sp-shut'}>{today.open ? 'Open now' : 'Closed now'}</span>
        <span>{today.text}</span>
      </div>
      {pickup.instructions && <p className="sp-pick-note">{pickup.instructions}</p>}
      <p className="sp-pick-note">We'll let you know when your order is ready to collect.</p>
    </div>
  );
}

/** "Visit our shop": address and the week's opening hours, with today highlighted. */
function ShopVisit({ pickup, country, ink, card }: { pickup: Pickup; country: CountryId; ink: string; card: string }) {
  const today = todayLine(pickup, country);
  return (
    <section className="sp-visit" style={{ background: card, borderColor: ink + '1f' }} aria-labelledby="sp-visit-title">
      <div className="sp-visit-main">
        <h2 id="sp-visit-title">Pick up from our shop</h2>
        <p>Order online and collect for free in {pickup.area}.</p>
        <div className="sp-pick-addr">{pickup.address}</div>
        <div className="sp-pick-today">
          <span className={today.open ? 'sp-open' : 'sp-shut'}>{today.open ? 'Open now' : 'Closed now'}</span>
        </div>
      </div>
      <dl className="sp-hours">
        {DAYS.map(day => (
          <div key={day} className={day === today.day ? 'sp-today' : undefined}>
            <dt>{DAY_NAMES[day]}</dt>
            <dd>{hoursText(pickup.hours[day])}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function BuyerField(props: { label: string; value: string; onChange: (v: string) => void; error: string; ink: string; type?: string; autoComplete?: string; hint?: string }) {
  return (
    <label className="sp-field">
      <span>{props.label}</span>
      <input
        type={props.type ?? 'text'}
        value={props.value}
        autoComplete={props.autoComplete}
        aria-invalid={!!props.error}
        maxLength={props.type === 'tel' ? 20 : 200}
        style={{ color: props.ink, borderColor: props.error ? 'oklch(0.55 0.18 30)' : props.ink + '33' }}
        onChange={e => props.onChange(e.target.value)}
      />
      {props.error ? <small className="sp-field-error">{props.error}</small> : props.hint ? <small>{props.hint}</small> : null}
    </label>
  );
}

const REPORT_REASONS = [
  ['counterfeit', 'Fake or counterfeit'],
  ['prohibited', 'Not allowed to be sold'],
  ['scam', 'Looks like a scam'],
  ['misleading', 'Misleading photos or description'],
  ['offensive', 'Offensive'],
  ['other', 'Something else'],
] as const;

/** "Report this product": a shopper tells AQUENORA about a product that breaks the rules. */
function ReportLink({ productId, ink }: { productId: string; ink: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<(typeof REPORT_REASONS)[number][0] | null>(null);
  const [note, setNote] = useState('');
  const [state, setState] = useState<'' | 'sending' | 'sent'>('');
  const [error, setError] = useState('');
  if (state === 'sent') return <p className="pp-report-done">Thank you. AQUENORA will look at this product.</p>;
  if (!open) return <button type="button" className="pp-report" style={{ color: ink }} onClick={() => setOpen(true)}>Report this product</button>;
  const send = async () => {
    if (!reason) return setError('Choose a reason.');
    setState('sending');
    setError('');
    try {
      if (LIVE) await reportProduct(productId, { reason, ...(note.trim() ? { note: note.trim() } : {}) });
      setState('sent');
    } catch (e) {
      setState('');
      setError(e instanceof Error ? e.message : 'Could not send. Please try again.');
    }
  };
  return (
    <div className="pp-report-box" style={{ borderColor: ink + '33' }}>
      <b>What's wrong with this product?</b>
      <div className="pp-chips">
        {REPORT_REASONS.map(([k, l]) => (
          <button key={k} type="button" className={'pp-chip' + (reason === k ? ' on' : '')} aria-pressed={reason === k}
            style={reason === k ? { background: ink, color: '#fff', borderColor: ink } : { borderColor: ink + '33', color: ink }} onClick={() => setReason(k)}>{l}</button>
        ))}
      </div>
      <textarea rows={2} maxLength={500} placeholder="Anything else? (optional)" value={note} onChange={e => setNote(e.target.value)} style={{ color: ink, borderColor: ink + '33' }} />
      {error && <small className="pp-opt-need" role="alert">{error}</small>}
      <div className="pp-report-actions">
        <button type="button" className="pp-report" style={{ color: ink }} onClick={() => setOpen(false)}>Cancel</button>
        <button type="button" className="pp-chip on" style={{ background: ink, color: '#fff', borderColor: ink }} disabled={state === 'sending'} onClick={send}>{state === 'sending' ? 'Sending…' : 'Send report'}</button>
      </div>
    </div>
  );
}

/** Sold out: "Email me when it's back" (for the chosen choice of the first option, if stock is per choice). */
function NotifyBox({ productId, choice, ink, accent, accentText }: { productId: string; choice: string; ink: string; accent: string; accentText: string }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'' | 'sending' | 'sent'>('');
  const [error, setError] = useState('');
  if (state === 'sent') return <p className="pp-notify-done">✓ We'll email {email.trim()} when {choice || 'it'}'s back. Just once.</p>;
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter your email address.');
    setState('sending');
    setError('');
    try {
      if (LIVE) await notifyWhenBack(productId, { email: email.trim(), ...(choice ? { choice } : {}) });
      setState('sent');
    } catch (err) {
      setState('');
      setError(err instanceof Error ? err.message : 'Could not save. Please try again.');
    }
  };
  return (
    <form className="pp-notify" onSubmit={send} style={{ borderColor: ink + '33' }}>
      <b>{choice ? `${choice} is sold out.` : 'Sold out.'} Want it when it's back?</b>
      <div className="pp-notify-row">
        <input type="email" inputMode="email" autoComplete="email" placeholder="Your email" aria-label="Your email" value={email}
          onChange={e => setEmail(e.target.value)} style={{ color: ink, borderColor: ink + '33' }} />
        <button type="submit" disabled={state === 'sending'} style={{ background: accent, color: accentText }}>{state === 'sending' ? 'Saving…' : 'Email me'}</button>
      </div>
      {error && <small className="pp-opt-need" role="alert">{error}</small>}
    </form>
  );
}

/** A product's photos, swipeable, with its name, price and description; buyers pick options here. */
function ProductPhotos({ item, rating, show, design: d, sizeGuide, onClose, onAdd }: {
  item: StoreItem;
  sizeGuide?: SizeGuide | null;
  rating: { average: number; count: number } | null;
  show: (n: number) => string;
  design: StoreDesign;
  onClose: () => void;
  onAdd: (choices: string[], note: string) => void;
}) {
  const [at, setAt] = useState(0);
  const [guideOpen, setGuideOpen] = useState(false);
  const groups = item.options?.groups ?? [];
  const [picked, setPicked] = useState<number[]>(() => groups.map(() => -1));
  const [buyerNote, setBuyerNote] = useState('');
  const [tried, setTried] = useState(false);
  const images = photosFor(item.images ?? [], item.options, picked);
  // Picking a colour with its own photo jumps back to the first photo.
  const gallery = useRef<HTMLDivElement>(null);
  const lead = images[0];
  useEffect(() => {
    gallery.current?.scrollTo({ left: 0, behavior: 'smooth' });
    setAt(0);
  }, [lead]);
  const perChoice = !!item.options?.stock_per_choice && !item.madeToOrderDays;
  const allPicked = picked.every(i => i >= 0);
  const price = allPicked ? priceFor(item.price, item.options, picked) : fromPrice(item.price, item.options);
  const left = stockFor(item.stock, item.options, picked, item.madeToOrderDays);
  // A sold-out choice of the first option can still be picked, to ask to be told when it's back.
  const choiceOut = perChoice && picked[0] >= 0 && (groups[0].choices[picked[0]].stock ?? 0) <= 0;
  const soldOut = item.madeToOrderDays ? false : choiceOut || (groups.length && perChoice ? (allPicked ? left <= 0 : item.stock <= 0) : item.stock <= 0);
  const accent = d.colors.accent;
  const cardText = cardTextOf(d);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  const add = () => {
    if (!allPicked) return setTried(true);
    onAdd(groups.map((g, gi) => g.choices[picked[gi]].label), buyerNote);
  };
  return (
    <div className="sheet-overlay pp-overlay" role="dialog" aria-modal="true" aria-label={item.name} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="pp-card" style={{ background: d.colors.card, color: cardText }}>
        <button type="button" className="pp-close" aria-label="Close" onClick={onClose}>×</button>
        {images.length > 0 && (
          <div className="pp-gallery" ref={gallery} onScroll={e => { const el = e.currentTarget; setAt(Math.round(el.scrollLeft / el.clientWidth)); }}>
            {images.map((url, i) => <img key={url} src={url} alt={`${item.name}, photo ${i + 1} of ${images.length}`} />)}
          </div>
        )}
        {images.length > 1 && (
          <div className="pp-dots" aria-hidden="true">
            {images.map((url, i) => <span key={url} style={{ background: cardText, opacity: i === at ? 0.9 : 0.25 }} />)}
          </div>
        )}
        <div className="pp-body">
          <div className="pp-name" style={{ fontFamily: STORE_FONTS[d.fonts.heading].family }}>{item.name}</div>
          {rating && <div className="sp-prod-rating"><Stars value={rating.average} /> <b>{rating.average.toFixed(1)}</b> <span>({rating.count})</span></div>}
          {item.digital && (
            <div className="pp-digital">
              <span>⚡ Instant download</span>
              {item.digital.files.length > 0 && <span>{[...new Set(item.digital.files.map(f => (f.name.split('.').pop() ?? '').toUpperCase()).filter(Boolean))].join(' + ')} · {(item.digital.files.reduce((a, f) => a + f.size, 0) / 1048576).toFixed(1)} MB</span>}
              {item.digital.has_link && <span>+ link</span>}
            </div>
          )}
          <div className="pp-price">{!allPicked && variesInPrice(item.price, item.options) ? 'From ' : ''}{show(price)}</div>
          {allPicked && groups.length > 0 && <div className="pp-picked">{groups.map((g, gi) => g.choices[picked[gi]].label).join(' · ')}</div>}
          {!!item.madeToOrderDays && (
            <div className="pp-mto" style={{ borderColor: accent, color: cardText }}>Made to order · ready in {item.madeToOrderDays} {item.madeToOrderDays === 1 ? 'day' : 'days'}</div>
          )}
          {groups.map((g, gi) => (
            <div key={g.name} className="pp-opt" role="radiogroup" aria-label={g.name}>
              <div className="pp-opt-name">{g.name}{tried && picked[gi] < 0 && <span className="pp-opt-need"> · choose one</span>}
                {sizeGuide && isSizeOption(g.name) && <button type="button" className="pp-guide-btn" style={{ color: cardText }} onClick={() => setGuideOpen(true)}>📏 Size guide</button>}
              </div>
              {guideOpen && sizeGuide && isSizeOption(g.name) && gi === groups.findIndex(x => isSizeOption(x.name)) && (
                <div className="pp-guide" role="dialog" aria-label="Size guide">
                  <div className="pp-guide-head"><b>Size guide <small>({sizeGuide.unit === 'cm' ? 'centimetres' : 'inches'})</small></b><button type="button" aria-label="Close size guide" onClick={() => setGuideOpen(false)}>×</button></div>
                  <div className="pp-guide-wrap">
                    <table>
                      <thead><tr>{sizeGuide.columns.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
                      <tbody>{sizeGuide.rows.map((r, ri) => <tr key={ri}>{r.map((v, i) => <td key={i}>{v}</td>)}</tr>)}</tbody>
                    </table>
                  </div>
                  {sizeGuide.note && <p>{sizeGuide.note}</p>}
                </div>
              )}
              <div className="pp-chips">
                {g.choices.map((c, ci) => {
                  const out = gi === 0 && perChoice && (c.stock ?? 0) <= 0;
                  const on = picked[gi] === ci;
                  const extra = gi > 0 && c.extra ? ` +${show(c.extra)}` : '';
                  return (
                    <button
                      key={c.label}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      className={'pp-chip' + (on ? ' on' : '') + (out ? ' out' : '')}
                      style={on ? { background: cardText, color: d.colors.card, borderColor: cardText } : { borderColor: cardText + '33', color: cardText }}
                      onClick={() => setPicked(p => p.map((x, i) => (i === gi ? ci : x)))}
                    >
                      {c.image && <img className="pp-chip-img" src={c.image} alt="" />}
                      {c.label}{extra}{out ? ' · sold out' : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {item.notePrompt && (
            <label className="pp-note">
              <span>{item.notePrompt}</span>
              <textarea rows={3} maxLength={500} value={buyerNote} onChange={e => setBuyerNote(e.target.value)}
                style={{ color: cardText, borderColor: cardText + '33' }} />
            </label>
          )}
          {item.description && <p className="pp-desc">{item.description}</p>}
          {soldOut && (
            <NotifyBox key={groups[0]?.choices[picked[0]]?.label ?? ''} productId={item.key} choice={choiceOut && item.stock > 0 ? groups[0].choices[picked[0]].label : ''}
              ink={cardText} accent={accent} accentText={d.colors.accent_text} />
          )}
          <ReportLink productId={item.key} ink={cardText} />
          <button type="button" className="pp-add" disabled={!!soldOut} onClick={add}
            style={{ background: soldOut ? 'transparent' : accent, color: soldOut ? cardText : d.colors.accent_text, border: soldOut ? '1px solid currentColor' : 'none' }}>
            {soldOut ? 'Sold out' : allPicked ? `Add to bag · ${show(price)}` : groups.length ? 'Add to bag' : 'Add to bag'}
          </button>
          {tried && !allPicked && <div className="pp-opt-need" role="alert">Choose {groups.filter((_, gi) => picked[gi] < 0).map(g => g.name.toLowerCase()).join(' and ')} first.</div>}
        </div>
      </div>
    </div>
  );
}

/** Returns and refunds: the shop's own rules, or how problems with orders are handled on AQUENORA. Google Shopping asks for this. */
function Returns({ policy, shop, ink, card }: { policy: string | null; shop: string; ink: string; card: string }) {
  return (
    <details className="sp-returns" id="returns" style={{ color: ink, background: card, borderColor: ink + '22' }}>
      <summary>Returns and refunds</summary>
      {policy
        ? <p className="sp-returns-text">{policy}</p>
        : <p className="sp-returns-text">If your order hasn't arrived, is the wrong item, is damaged or isn't as described, tap <b>Problem with your order?</b> on your order tracking page. {shop} replies within 2 working days.</p>}
      <a href="https://app.aquenora.com/returns" target="_blank" rel="noopener" style={{ color: ink }}>How returns work on AQUENORA</a>
    </details>
  );
}

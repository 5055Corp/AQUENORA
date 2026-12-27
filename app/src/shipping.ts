// Shipping: the seller's ship-from address and delivery options. Same shape as the backend's
// ShippingSchema (backend/apps/backend/src/modules/seller/shipping.ts).

import { WORLD_BY_CODE, type Continent } from './countries';

export const CARRIERS = {
  dhl: 'DHL',
  fedex: 'FedEx',
  ups: 'UPS',
  aramex: 'Aramex',
  post: 'Post office',
  local: 'Local courier / dispatch rider',
  other: 'Other',
} as const;
export type Carrier = keyof typeof CARRIERS;

export const CONTINENT_LIST: Continent[] = ['AF', 'EU', 'NA', 'SA', 'AS', 'OC'];

export interface ShippingOption {
  id: string;
  carrier: Carrier;
  name: string;
  /** Flat price in the seller's currency. */
  price: number;
  days: string;
  zone: 'domestic' | 'international';
  continents: Continent[];
  /** Priced by weight (the seller's own courier or agent's rates): price for bags up to each weight. */
  rates?: RateBand[];
  /** Heavier than the last weight: this much more per extra kg. null = not offered for heavier bags. */
  extra_per_kg?: number | null;
}

/** One line of an agent's rate card. */
export interface RateBand { up_to_kg: number; price: number }

export interface ShipFrom {
  name: string;
  address: string;
  city: string;
  region: string;
  postal_code: string;
  /** ISO code, e.g. "NG". */
  country: string;
  phone: string;
}

export interface Shipping {
  from: ShipFrom | null;
  options: ShippingOption[];
  /** Countries the seller doesn't deliver to, even though an option covers their continent. */
  excluded?: string[];
  /** How the printable shipping form looks (Business → Shipping forms). */
  form?: ShippingForm;
  /** Same-day cut-off ("14:00", shop's clock): later orders are prepared the next day. */
  cutoff?: string | null;
  /** The usual parcel for products without their own weight and box size. */
  parcel?: Parcel | null;
  /** Live courier prices (Nigeria): buyers see couriers' prices for their address, the seller books the pickup. */
  live?: { enabled: boolean } | null;
}

/** Weight and box size, which couriers need to quote a live delivery price. */
export interface Parcel {
  weight_kg: number;
  length_cm: number;
  width_cm: number;
  height_cm: number;
}

/** Common box sizes, so most sellers just pick one. */
export const PARCEL_PRESETS: { id: string; name: string; hint: string; parcel: Parcel }[] = [
  { id: 'envelope', name: 'Envelope', hint: 'Jewellery, documents', parcel: { weight_kg: 0.2, length_cm: 30, width_cm: 22, height_cm: 2 } },
  { id: 'small', name: 'Small box', hint: 'A wig, a top, shoes', parcel: { weight_kg: 0.5, length_cm: 25, width_cm: 20, height_cm: 10 } },
  { id: 'medium', name: 'Medium box', hint: 'A few outfits, bags', parcel: { weight_kg: 2, length_cm: 40, width_cm: 30, height_cm: 20 } },
  { id: 'large', name: 'Large box', hint: 'Fabric rolls, home goods', parcel: { weight_kg: 5, length_cm: 60, width_cm: 40, height_cm: 30 } },
];

/** The preset with this box size, if any (weight can differ). */
export function presetFor(p: Parcel | null | undefined): string | null {
  if (!p) return null;
  return PARCEL_PRESETS.find(x => x.parcel.length_cm === p.length_cm && x.parcel.width_cm === p.width_cm && x.parcel.height_cm === p.height_cm)?.id ?? null;
}

/** "0.5 kg · 25 × 20 × 10 cm" */
export function parcelText(p: Parcel): string {
  return `${p.weight_kg} kg · ${p.length_cm} × ${p.width_cm} × ${p.height_cm} cm`;
}

/** Checks a parcel from the server or a form; null if anything is missing or out of range. */
export function normalizeParcel(raw: unknown): Parcel | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Parcel, unknown>>;
  const n = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN);
  const w = n(r.weight_kg), l = n(r.length_cm), wd = n(r.width_cm), h = n(r.height_cm);
  const side = (x: number) => Number.isFinite(x) && x >= 1 && x <= 300;
  if (!(Number.isFinite(w) && w >= 0.01 && w <= 300) || !side(l) || !side(wd) || !side(h)) return null;
  return { weight_kg: Math.round(w * 100) / 100, length_cm: Math.round(l), width_cm: Math.round(wd), height_cm: Math.round(h) };
}

/** Couriers a seller can name on a waybill (same list as the backend's lib/parcel.ts). */
export const TRACKING_CARRIERS = {
  dhl: 'DHL',
  fedex: 'FedEx',
  ups: 'UPS',
  aramex: 'Aramex',
  gig: 'GIG Logistics',
  post: 'Post office',
  other: 'Other courier',
} as const;
export type TrackingCarrier = keyof typeof TRACKING_CARRIERS;

/** Couriers whose tracking page AQUENORA links to by itself; others need the seller's link. */
export const LINKED_CARRIERS: TrackingCarrier[] = ['dhl', 'fedex', 'ups'];

/** The courier's tracking page (same links as the backend's trackingLink), or the seller's own link. */
export function trackingUrl(carrier: TrackingCarrier, number: string, url?: string | null): string | null {
  const n = encodeURIComponent(number.replace(/\s+/g, ''));
  if (carrier === 'dhl') return `https://www.dhl.com/global-en/home/tracking/tracking-express.html?submit=1&tracking-id=${n}`;
  if (carrier === 'fedex') return `https://www.fedex.com/fedextrack/?trknbr=${n}`;
  if (carrier === 'ups') return `https://www.ups.com/track?tracknum=${n}`;
  return url ?? null;
}

export type FormLayout = 'dhl' | 'fedex' | 'ups' | 'gig' | 'plain';
export interface ShippingForm {
  layout: FormLayout;
  /** A4 page, or a 4×6 inch label. */
  paper: 'a4' | 'label';
  fields: { values: boolean; phone: boolean; email: boolean; dropoff: boolean; signature: boolean };
  /** Your store logo at the top. */
  logo: boolean;
  /** A line printed at the bottom (e.g. "Handle with care"). */
  note: string;
  /** "Shipping form PDF" straight from each new order. */
  ready: boolean;
}

export const FORM_LAYOUTS: Record<FormLayout, { name: string; band: string; ink: string }> = {
  dhl: { name: 'DHL', band: '#FFCC00', ink: '#D40511' },
  fedex: { name: 'FedEx', band: '#4D148C', ink: '#FFFFFF' },
  ups: { name: 'UPS', band: '#351C15', ink: '#FFB500' },
  gig: { name: 'GIG Logistics', band: '#E30613', ink: '#FFFFFF' },
  plain: { name: 'Plain', band: '#111111', ink: '#FFFFFF' },
};

export const DEFAULT_FORM: ShippingForm = {
  layout: 'plain',
  paper: 'a4',
  fields: { values: true, phone: true, email: true, dropoff: true, signature: true },
  logo: true,
  note: '',
  ready: false,
};

export function normalizeForm(raw: unknown): ShippingForm {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<ShippingForm>;
  const f = (r.fields && typeof r.fields === 'object' ? r.fields : {}) as Partial<ShippingForm['fields']>;
  const b = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
  return {
    layout: r.layout && r.layout in FORM_LAYOUTS ? r.layout : DEFAULT_FORM.layout,
    paper: r.paper === 'label' ? 'label' : 'a4',
    fields: { values: b(f.values, true), phone: b(f.phone, true), email: b(f.email, true), dropoff: b(f.dropoff, true), signature: b(f.signature, true) },
    logo: b(r.logo, true),
    note: typeof r.note === 'string' ? r.note.slice(0, 200) : '',
    ready: b(r.ready, false),
  };
}

/** Ready-made names for common services; the seller can change them. */
export const SUGGESTED_NAME: Record<Carrier, string> = {
  dhl: 'DHL Express Worldwide',
  fedex: 'FedEx International Priority',
  ups: 'UPS Worldwide Saver',
  aramex: 'Aramex Priority Express',
  post: 'Post office (registered mail)',
  local: 'Delivery by courier',
  other: '',
};

export function newOptionId(): string {
  return Math.random().toString(36).slice(2, 10);
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Checks shipping settings from the server or this browser; anything malformed is dropped. */
export function normalizeShipping(raw: unknown): Shipping {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Shipping>;
  const f = r.from as Partial<ShipFrom> | null | undefined;
  const from: ShipFrom | null =
    f && typeof f === 'object' && typeof f.country === 'string' && WORLD_BY_CODE.has(f.country)
      ? { name: str(f.name, 100), address: str(f.address, 200), city: str(f.city, 80), region: str(f.region, 80), postal_code: str(f.postal_code, 20), country: f.country, phone: str(f.phone, 30) }
      : null;
  const options = (Array.isArray(r.options) ? r.options : []).flatMap((o): ShippingOption[] => {
    if (!o || typeof o !== 'object' || typeof o.id !== 'string' || !(o.carrier in CARRIERS)) return [];
    const continents = (Array.isArray(o.continents) ? o.continents : []).filter((c): c is Continent => CONTINENT_LIST.includes(c));
    return [{
      id: o.id,
      carrier: o.carrier,
      name: str(o.name, 60),
      price: Math.max(0, Number(o.price) || 0),
      days: str(o.days, 40),
      zone: o.zone === 'domestic' ? 'domestic' : 'international',
      continents,
      ...normalizeRates(o.rates, o.extra_per_kg),
    }];
  });
  const excluded = (Array.isArray(r.excluded) ? r.excluded : []).filter((c): c is string => typeof c === 'string' && WORLD_BY_CODE.has(c));
  return { from, options, ...(excluded.length ? { excluded } : {}), ...(r.form ? { form: normalizeForm(r.form) } : {}), ...(typeof r.cutoff === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.cutoff) ? { cutoff: r.cutoff } : {}), ...(normalizeParcel(r.parcel) ? { parcel: normalizeParcel(r.parcel) } : {}), ...(r.live && typeof r.live === 'object' && r.live.enabled === true ? { live: { enabled: true } } : {}) };
}

/** Country the seller ships from: their business country, or (sellers abroad) their ship-from address. */
export function homeCountry(sellerCountry: string, shipping: Shipping): string | null {
  return sellerCountry === 'DI' ? shipping.from?.country ?? null : sellerCountry;
}

/** Delivery options a buyer in `country` can choose. */
export function optionsFor(shipping: Shipping, home: string | null, country: string): ShippingOption[] {
  if (shipping.excluded?.includes(country)) return [];
  const continent = WORLD_BY_CODE.get(country)?.continent;
  return shipping.options.filter(o =>
    o.zone === 'domestic' ? country === home : country !== home && !!continent && o.continents.includes(continent),
  );
}

/** "Order in the next 1h 20m for same-day" / "Orders now are prepared tomorrow", from the shop's clock. */
export function cutoffText(cutoff: string, now: string): { sameDay: boolean; text: string } {
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const left = mins(cutoff) - mins(now);
  const at = (() => { const [h, m] = cutoff.split(':').map(Number); const hr = h % 12 === 0 ? 12 : h % 12; return `${hr}${m ? ':' + String(m).padStart(2, '0') : ''}${h >= 12 ? 'pm' : 'am'}`; })();
  if (left > 0) {
    const h = Math.floor(left / 60), m = left % 60;
    return { sameDay: true, text: `Order by ${at} for same-day (${h ? `${h}h ` : ''}${m}m left)` };
  }
  return { sameDay: false, text: `Same-day orders close at ${at}. Orders now are prepared tomorrow.` };
}

function normalizeRates(raw: unknown, extra: unknown): Pick<ShippingOption, 'rates' | 'extra_per_kg'> {
  const rates = (Array.isArray(raw) ? raw : [])
    .map(b => ({ up_to_kg: Number(b?.up_to_kg), price: Number(b?.price) }))
    .filter(b => b.up_to_kg > 0 && b.up_to_kg <= 300 && b.price >= 0)
    .sort((a, b) => a.up_to_kg - b.up_to_kg)
    .filter((b, i, all) => i === 0 || b.up_to_kg > all[i - 1].up_to_kg);
  if (!rates.length) return {};
  const e = Number(extra);
  return { rates, extra_per_kg: extra != null && Number.isFinite(e) && e >= 0 ? e : null };
}

/** What an option costs for a bag weighing `kg` (same rule as the backend). null = too heavy for it. */
export function optionPrice(o: ShippingOption, kg: number): number | null {
  if (!o.rates?.length) return o.price;
  const band = o.rates.find(b => kg <= b.up_to_kg + 1e-9);
  if (band) return band.price;
  if (o.extra_per_kg == null) return null;
  const last = o.rates[o.rates.length - 1];
  return last.price + Math.ceil(kg - last.up_to_kg - 1e-9) * o.extra_per_kg;
}

/** Total weight of a bag: each item's own parcel weight, or the shop's usual one. Downloads weigh nothing. */
export function bagWeight(items: { qty: number; weightKg: number | null; digital?: boolean }[], usual: number | null): number {
  const kg = items.reduce((a, i) => a + (i.digital ? 0 : i.qty * (i.weightKg ?? usual ?? 0)), 0);
  return Math.round(kg * 1000) / 1000;
}

/** Delivery options for a buyer in `country`, priced for a bag weighing `kg`. */
export function pricedOptionsFor(shipping: Shipping, home: string | null, country: string, kg: number): ShippingOption[] {
  return optionsFor(shipping, home, country).flatMap(o => {
    const price = optionPrice(o, kg);
    return price == null ? [] : [{ ...o, price }];
  });
}

/** "Up to 1 kg ₦25,000 · up to 2 kg ₦38,000 · then ₦12,000 per kg" */
export function ratesText(o: ShippingOption, fmt: (n: number) => string): string {
  if (!o.rates?.length) return fmt(o.price);
  const parts = o.rates.map(b => `up to ${b.up_to_kg} kg ${fmt(b.price)}`);
  if (o.extra_per_kg != null) parts.push(`then ${fmt(o.extra_per_kg)} per extra kg`);
  return parts.join(' · ');
}

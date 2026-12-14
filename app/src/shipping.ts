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
}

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
    }];
  });
  const excluded = (Array.isArray(r.excluded) ? r.excluded : []).filter((c): c is string => typeof c === 'string' && WORLD_BY_CODE.has(c));
  return { from, options, ...(excluded.length ? { excluded } : {}), ...(r.form ? { form: normalizeForm(r.form) } : {}), ...(typeof r.cutoff === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.cutoff) ? { cutoff: r.cutoff } : {}) };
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

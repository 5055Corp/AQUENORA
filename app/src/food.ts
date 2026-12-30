import type { Order } from './data';
import type { CateringRequest } from './api';

// Food orders (food shops): customers order for a day and time slot. Same rules as the backend
// (lib/food-orders.ts): opening hours per day, slot length, same-day cut-off, days ahead, catering.

export const FOOD_CATEGORY = 'Food & drinks';
export const FOOD_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type FoodDay = (typeof FOOD_DAYS)[number];
export const FOOD_DAY_NAMES: Record<FoodDay, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

export interface FoodSettings {
  enabled: boolean;
  hours: Record<FoodDay, { from: string; to: string } | null>;
  slot_minutes: number;
  same_day_cutoff: string | null;
  days_ahead: number;
  catering: boolean;
}

const open = { from: '10:00', to: '18:00' };
export const DEFAULT_FOOD: FoodSettings = {
  enabled: false,
  hours: { mon: open, tue: open, wed: open, thu: open, fri: open, sat: open, sun: null },
  slot_minutes: 120,
  same_day_cutoff: '11:00',
  days_ahead: 14,
  catering: true,
};

export const SLOT_LENGTHS = [30, 60, 90, 120, 180, 240];

export const slotLabel = (m: number) => (m < 60 ? `${m} minutes` : m % 60 ? `${Math.floor(m / 60)}½ hours` : `${m / 60} ${m === 60 ? 'hour' : 'hours'}`);

/** "Thu 31 Dec" for "2026-12-31". */
export const dayLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

// ---- Demo (no backend): a food shop's week, so "What to cook" and catering have something to show.

export const FOOD_DEMO_LIMITS: Record<string, number> = { 'Party jollof tray': 12, 'Small chops pack': 60, 'Birthday cake (8 inch)': 4 };

const plus = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function foodDemoOrders(): Order[] {
  const rows: [number, string, string, string, [string, number, number][], 'delivery' | 'pickup', string | null, boolean][] = [
    [0, '10:00', '12:00', 'Chidi E.', [['Party jollof tray', 1, 45000]], 'delivery', 'Surulere', false],
    [0, '14:00', '16:00', 'Funmi A.', [['Small chops pack', 10, 3500]], 'pickup', null, false],
    [1, '10:00', '12:00', 'Bisi A.', [['Party jollof tray', 2, 45000]], 'delivery', 'Yaba', false],
    [1, '12:00', '14:00', 'Tunde O.', [['Birthday cake (8 inch)', 1, 38000]], 'pickup', null, true],
    [1, '12:00', '14:00', 'Kemi L.', [['Small chops pack', 20, 3500], ['Zobo (1 litre)', 4, 2000]], 'delivery', 'Lekki', false],
    [1, '14:00', '16:00', 'Ada N.', [['Party jollof tray', 3, 45000], ['Small chops pack', 10, 3500]], 'delivery', 'Ikeja', false],
    [1, '16:00', '18:00', 'Segun B.', [['Party jollof tray', 4, 45000], ['Birthday cake (8 inch)', 2, 38000]], 'delivery', 'Ikoyi', false],
    [1, '16:00', '18:00', 'Ngozi K.', [['Small chops pack', 10, 3500], ['Zobo (1 litre)', 2, 2000]], 'pickup', null, false],
    [2, '12:00', '14:00', 'Yemi D.', [['Party jollof tray', 2, 45000]], 'delivery', 'Yaba', false],
    [3, '10:00', '12:00', 'Amaka O.', [['Small chops pack', 30, 3500]], 'delivery', 'Gbagada', false],
    [3, '14:00', '16:00', 'Dayo F.', [['Party jollof tray', 5, 45000]], 'delivery', 'Lekki', false],
  ];
  return rows.map(([day, from, to, name, items, how, city, awaiting], n) => ({
    id: `food${n}`, name, place: city ?? 'Pickup', item: items[0][0], usd: 0, status: 'new' as const,
    amount: items.reduce((t, [, q, p]) => t + q * p, 0),
    items: items.map(([title, quantity, unit_price]) => ({ title, quantity, unit_price })),
    fulfillment: how, address: city ? { address: '', city, region: 'Lagos', postal_code: '', country: 'NG' } : null,
    directPay: awaiting ? 'awaiting' as const : null,
    foodSlot: { date: plus(day), from, to },
  }));
}

export const FOOD_DEMO_CATERING: CateringRequest[] = [
  { id: 'cat1', name: 'Mrs Adeyemi', email: 'adeyemi@example.com', phone: '+2348031234567', occasion: 'Wedding reception', event_date: plus(24), guests: 150, menu: 'Jollof and fried rice, chicken, small chops, zobo and chapman.', budget: '₦1,500,000', service: 'delivery', address: 'Eko Hotel, Victoria Island', status: 'new', created_at: new Date().toISOString() },
  { id: 'cat2', name: 'Tolu (Office)', email: 'tolu@example.com', phone: '+2348021234567', occasion: 'Office end-of-year lunch', event_date: plus(9), guests: 40, menu: 'Jollof rice, plantain, grilled fish, drinks.', budget: null, service: 'delivery', address: 'Ikoyi', status: 'replied', created_at: new Date().toISOString() },
];

/** Demo stores (no backend): the same days and slots the server works out (lib/food-orders.ts orderDays). */
export function demoFoodSlots(f: FoodSettings): import('./api').FoodSlots {
  const JS_DAYS: FoodDay[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const now = new Date();
  const time = hhmm(now.getHours() * 60 + now.getMinutes());
  const days = Array.from({ length: f.days_ahead + 1 }, (_, i) => {
    const d = new Date(now); d.setDate(d.getDate() + i);
    const h = f.hours[JS_DAYS[d.getDay()]];
    let slots: { from: string; to: string }[] = [];
    if (h) for (let m = mins(h.from); m + f.slot_minutes <= mins(h.to); m += f.slot_minutes) slots.push({ from: hhmm(m), to: hhmm(m + f.slot_minutes) });
    let closed: string | null = slots.length ? null : 'Closed';
    if (i === 0) {
      if (f.same_day_cutoff && time >= f.same_day_cutoff) { slots = []; closed = `Same-day orders close at ${f.same_day_cutoff}`; }
      else slots = slots.filter(s => s.from > time);
      if (!slots.length && !closed) closed = 'No more slots today';
    }
    return { date: plus(i), slots, closed };
  });
  return { slot_minutes: f.slot_minutes, same_day_cutoff: f.same_day_cutoff, catering: f.catering, days, used: {}, limits: {} };
}

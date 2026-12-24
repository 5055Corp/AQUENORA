// Bookings → 3 days / Week: a calendar grid (times down the side, a column per day, bookings as blocks).
import type { BookingSettings, SellerBooking, TimeBlock } from '../api';
import { blocksOnDay } from './BusinessTeam';

const DAY_OF = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
const toMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0); };
const minOfDay = (iso: string) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };
const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Colour of a booking: paid in full (green), deposit paid (violet), to pay at the shop (orange), cancelled/done (grey). */
export function bookingColour(b: SellerBooking): { bar: string; bg: string } {
  if (b.status === 'cancelled' || b.status === 'no_show') return { bar: '#b9b0a2', bg: '#f1eee9' };
  if (b.status === 'completed') return { bar: '#8a8378', bg: '#f1eee9' };
  if (b.owed === 0) return { bar: '#1e6b34', bg: '#e4f2e8' };
  if (b.paid > 0) return { bar: '#5B21B6', bg: '#efe8fb' };
  return { bar: '#c45a37', bg: '#fbece5' };
}

/** Side-by-side lanes for bookings that overlap (a team): each booking gets a lane and how many lanes its group has. */
function lanes(items: SellerBooking[]): Map<string, { lane: number; of: number }> {
  const sorted = [...items].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const out = new Map<string, { lane: number; of: number }>();
  let group: SellerBooking[] = [];
  let groupEnd = 0;
  const ends: number[] = [];
  const flush = () => { const of = Math.max(1, ends.length); for (const g of group) out.get(g.id)!.of = of; group = []; ends.length = 0; };
  for (const b of sorted) {
    const start = new Date(b.starts_at).getTime();
    const end = new Date(b.ends_at).getTime();
    if (group.length && start >= groupEnd) flush();
    let lane = ends.findIndex(e => e <= start);
    if (lane === -1) { lane = ends.length; ends.push(end); } else ends[lane] = end;
    out.set(b.id, { lane, of: 1 });
    group.push(b);
    groupEnd = Math.max(groupEnd, end);
  }
  flush();
  return out;
}

export function BookingCalendar({ start, days, bookings, settings, who, onOpen, onOpenBlock, onPickDay, look = 'bold' }: {
  look?: 'soft' | 'bold';
  /** First day shown (YYYY-MM-DD). */
  start: string;
  days: 3 | 7;
  bookings: SellerBooking[];
  settings: BookingSettings | null | undefined;
  /** Team member filter ('' = everyone). */
  who: string;
  onOpen: (b: SellerBooking) => void;
  onOpenBlock: (b: TimeBlock) => void;
  /** Tapping a day's heading opens that day on its own. */
  onPickDay: (day: string) => void;
}) {
  const first = new Date(`${start}T12:00:00`);
  const cols = Array.from({ length: days }, (_, i) => { const d = new Date(first); d.setDate(first.getDate() + i); return d; });
  const shown = (b: SellerBooking) => (!who || b.staff_id === who);
  const byDay = cols.map(d => bookings.filter(b => keyOf(new Date(b.starts_at)) === keyOf(d) && shown(b)));

  // The hours shown: the shop's opening hours on these days, widened to fit every booking (default 8:00 to 20:00).
  let from = 24 * 60, to = 0;
  for (const d of cols) for (const iv of settings?.hours?.[DAY_OF[d.getDay()]] ?? []) { from = Math.min(from, toMin(iv.from)); to = Math.max(to, toMin(iv.to)); }
  for (const list of byDay) for (const b of list) { from = Math.min(from, minOfDay(b.starts_at)); to = Math.max(to, minOfDay(b.starts_at) + b.duration_min); }
  if (from >= to) { from = 8 * 60; to = 20 * 60; }
  from = Math.floor(from / 60) * 60;
  to = Math.min(24 * 60, Math.ceil(to / 60) * 60);
  const hourPx = days === 3 ? 56 : 48;
  const height = ((to - from) / 60) * hourPx;
  const y = (m: number) => ((m - from) / 60) * hourPx;
  const hours = Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60);
  const today = keyOf(new Date());
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();

  return (
    <div className={'cal cal-' + days + (look === 'bold' ? ' cal-bold' : '')} role="grid" aria-label={days === 3 ? '3 days of bookings' : 'A week of bookings'}>
      <div className="cal-head" role="row">
        <span className="cal-corner" />
        {cols.map(d => {
          const k = keyOf(d);
          return (
            <button type="button" key={k} role="columnheader" className={'cal-day' + (k === today ? ' today' : '')} onClick={() => onPickDay(k)} aria-label={`Open ${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`}>
              <span>{d.toLocaleDateString('en-GB', { weekday: 'short' })}</span><b>{d.getDate()}</b>
            </button>
          );
        })}
      </div>
      <div className="cal-body" style={{ height }}>
        <div className="cal-times" aria-hidden="true">
          {hours.slice(0, -1).map(h => <span key={h} style={{ top: y(h) }}>{hhmm(h)}</span>)}
        </div>
        {cols.map((d, i) => {
          const k = keyOf(d);
          const lane = lanes(byDay[i]);
          const blocks = blocksOnDay(settings ?? null, k, who || null);
          return (
            <div key={k} className="cal-col" role="gridcell">
              {hours.map(h => <i key={h} className="cal-line" style={{ top: y(h) }} />)}
              {blocks.map(bl => {
                const top = bl.all_day ? 0 : y(Math.max(from, toMin(bl.from)));
                const bottom = bl.all_day ? height : y(Math.min(to, toMin(bl.to)));
                return bottom > top && (
                  <button type="button" key={bl.id} className="cal-blocked" style={{ top, height: bottom - top }} onClick={() => onOpenBlock(bl)} aria-label={`${bl.label}, ${bl.all_day ? 'all day' : `${bl.from} to ${bl.to}`}`}>
                    <span>{bl.label}</span>
                  </button>
                );
              })}
              {byDay[i].map(b => {
                const c = bookingColour(b);
                const l = lane.get(b.id) ?? { lane: 0, of: 1 };
                const top = y(minOfDay(b.starts_at));
                const h = Math.max(22, (b.duration_min / 60) * hourPx - 2);
                return (
                  <button type="button" key={b.id} className={'cal-appt' + (b.status === 'cancelled' ? ' gone' : '')}
                    style={{ top, height: h, left: `calc(${(l.lane / l.of) * 100}% + 2px)`, width: `calc(${100 / l.of}% - 4px)`, background: look === 'bold' ? c.bar : c.bg, borderLeftColor: c.bar }}
                    onClick={() => onOpen(b)} aria-label={`${new Date(b.starts_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}, ${b.customer_name}, ${b.service_name}`}>
                    <b>{days === 7 ? b.customer_name.split(' ')[0] : b.customer_name}</b>
                    {h >= 36 && <span>{days === 7 ? new Date(b.starts_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : `${new Date(b.starts_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} · ${b.service_name}`}</span>}
                  </button>
                );
              })}
              {k === today && nowMin >= from && nowMin <= to && <i className="cal-now" style={{ top: y(nowMin) }} aria-hidden="true" />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

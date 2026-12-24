// Bookings → Month: a wall-calendar grid with each day's bookings inside.
import type { SellerBooking } from '../api';
import { bookingColour } from './BookingCalendar';

const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function MonthCalendar({ day, bookings, who, onPickDay }: { day: string; bookings: SellerBooking[]; who: string; onPickDay: (day: string) => void }) {
  const ref = new Date(`${day}T12:00:00`);
  const first = new Date(ref.getFullYear(), ref.getMonth(), 1, 12);
  const offset = (first.getDay() + 6) % 7; // weeks start on Monday
  const cells = Array.from({ length: 42 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), 1 - offset + i, 12));
  const weeks = cells[35].getMonth() !== first.getMonth() ? cells.slice(0, 35) : cells;
  const today = keyOf(new Date());
  const on = (k: string) => bookings.filter(b => b.status !== 'cancelled' && keyOf(new Date(b.starts_at)) === k && (!who || b.staff_id === who)).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return (
    <div className="mcal">
      <div className="mcal-title">{first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</div>
      <div className="mcal-grid">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <span key={d} className="mcal-wd">{d}</span>)}
        {weeks.map(d => {
          const k = keyOf(d);
          const list = on(k);
          return (
            <button type="button" key={k} className={'mcal-cell' + (d.getMonth() !== first.getMonth() ? ' out' : '') + (k === today ? ' today' : '')} onClick={() => onPickDay(k)}>
              <b>{d.getDate()}</b>
              {list.slice(0, 2).map(b => <i key={b.id} style={{ background: bookingColour(b).bg, borderLeftColor: bookingColour(b).bar }}>{new Date(b.starts_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} {b.customer_name.split(' ')[0]}</i>)}
              {list.length > 2 && <small>+{list.length - 2} more</small>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

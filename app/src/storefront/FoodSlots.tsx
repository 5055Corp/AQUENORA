import { useEffect, useState } from 'react';
import { fetchFoodSlots, sendCateringRequest, LIVE, type FoodSlots } from '../api';
import { dayLabel } from '../food';
import { Shell, type Colours } from './Booking';

const tint = (hex: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? hex + '14' : 'rgba(0,0,0,.04)');
const addDays = (date: string, n: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export type FoodPick = { date: string; from: string; to: string } | null;
type BagLine = { key: string; name: string; qty: number };

/**
 * Checkout for food shops: "When do you want it?" Days (closed, too soon or fully booked ones greyed
 * out) and time slots. The server checks the same rules again when the order is placed.
 */
export function FoodSlotPicker({ handle, demo, lines, value, onChange, ink, accent, onAccent }: {
  handle: string; demo: FoodSlots | null; lines: BagLine[]; value: FoodPick; onChange: (p: FoodPick) => void; ink: string; accent: string; onAccent: string;
}) {
  const [info, setInfo] = useState<FoodSlots | null>(LIVE ? null : demo);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!LIVE) return;
    let gone = false;
    fetchFoodSlots(handle).then(r => { if (!gone) setInfo(r); }).catch(e => { if (!gone) setError(e instanceof Error ? e.message : "Couldn't load the times."); });
    return () => { gone = true; };
  }, [handle]);

  if (error) return <p className="fs-note" role="alert">{error}</p>;
  if (!info) return <p className="fs-note">Loading times…</p>;
  const today = info.days[0]?.date ?? '';
  // Why a day can't take this bag (notice or the daily limit), or null.
  const blocked = (date: string): string | null => {
    for (const l of lines) {
      const lim = info.limits[l.key];
      if (!lim) continue;
      if (lim.notice_days > 0 && date < addDays(today, lim.notice_days)) return `${l.name} needs ${lim.notice_days} ${lim.notice_days === 1 ? "day's" : "days'"} notice`;
      if (lim.daily_limit != null && (info.used[date]?.[l.key] ?? 0) + l.qty > lim.daily_limit) {
        const left = lim.daily_limit - (info.used[date]?.[l.key] ?? 0);
        return left > 0 ? `Only ${left} more ${l.name} that day` : `${l.name} is fully booked`;
      }
    }
    return null;
  };
  const days = info.days.map(d => ({ ...d, why: d.closed ?? (d.slots.length ? blocked(d.date) : 'Closed') }));
  const day = days.find(d => d.date === value?.date) ?? null;
  const notices = lines.map(l => ({ l, n: info.limits[l.key]?.notice_days ?? 0 })).filter(x => x.n > 0);

  return (
    <fieldset className="fs">
      <legend>When do you want it?</legend>
      <div className="fs-days">
        {days.map(d => {
          const dt = new Date(`${d.date}T12:00:00Z`);
          const on = d.date === value?.date;
          return (
            <button key={d.date} type="button" disabled={!!d.why} title={d.why ?? undefined} className={'fs-day' + (on ? ' on' : '')}
              style={on ? { background: accent, borderColor: accent, color: onAccent } : { borderColor: ink + '26', color: ink }}
              onClick={() => onChange(d.slots[0] && !d.why ? { date: d.date, ...d.slots[0] } : null)}>
              <span>{d.date === today ? 'Today' : dt.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })}</span>
              <b>{dt.getUTCDate()}</b>
              <span>{d.why ? (d.why === 'Closed' ? 'Closed' : 'Full') : dt.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}</span>
            </button>
          );
        })}
      </div>
      {day && (
        <div className="fs-slots">
          {day.slots.map(sl => {
            const on = value?.from === sl.from;
            return (
              <button key={sl.from} type="button" className={'fs-slot' + (on ? ' on' : '')}
                style={on ? { borderColor: accent, background: tint(accent), color: ink } : { borderColor: ink + '26', color: ink }}
                onClick={() => onChange({ date: day.date, ...sl })}>{sl.from} – {sl.to}</button>
            );
          })}
        </div>
      )}
      {(notices.length > 0 || info.same_day_cutoff) && (
        <p className="fs-tip">
          ⏰ {notices.map(({ l, n }) => `${l.name} needs ${n} ${n === 1 ? "day's" : "days'"} notice. `).join('')}
          {info.same_day_cutoff ? `Same-day orders close at ${info.same_day_cutoff}.` : ''}
        </p>
      )}
      {value && <p className="fs-chosen" style={{ color: ink }}>For <b>{dayLabel(value.date)}, {value.from} – {value.to}</b></p>}
    </fieldset>
  );
}

/** "Request a catering quote": a customer tells a food shop about their event; the shop replies with a price. */
export function CateringForm({ handle, shopName, c, currencySymbol, onBack }: { handle: string; shopName: string; c: Colours; currencySymbol: string; onBack: () => void }) {
  const [f, setF] = useState({ occasion: '', event_date: '', time: '', guests: '', menu: '', budget: '', service: 'delivery' as 'delivery' | 'pickup', address: '', name: '', email: '', phone: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const edit = (patch: Partial<typeof f>) => { setF(x => ({ ...x, ...patch })); setError(''); };

  const send = async () => {
    const guests = Number(f.guests);
    if (f.occasion.trim().length < 2) return setError("What's the occasion?");
    if (!f.event_date) return setError('When is it?');
    if (!Number.isInteger(guests) || guests < 1) return setError('How many guests?');
    if (f.menu.trim().length < 2) return setError('What would you like?');
    if (f.service === 'delivery' && f.address.trim().length < 4) return setError('Enter the venue address.');
    if (f.name.trim().length < 2) return setError('Enter your name.');
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) return setError('Enter a valid email address.');
    if (!/^\+?[0-9 ()-]{7,20}$/.test(f.phone.trim())) return setError('Enter a valid phone number.');
    setBusy(true);
    try {
      if (LIVE) {
        await sendCateringRequest(handle, {
          name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim(), occasion: f.occasion.trim(),
          event_date: f.time ? `${f.event_date} ${f.time}` : f.event_date, guests, menu: f.menu.trim(),
          ...(f.budget.trim() ? { budget: f.budget.trim() } : {}), service: f.service,
          ...(f.service === 'delivery' ? { address: f.address.trim() } : {}),
        });
      }
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell c={c} title={shopName} onBack={onBack}>
      {sent ? (
        <div className="fs-done">
          <div aria-hidden="true">🍲</div>
          <h2 style={{ fontFamily: c.heading }}>Request sent</h2>
          <p>{shopName} will reply to {f.email.trim()} or call you with a price.</p>
          <button type="button" className="bf-go" style={{ background: c.accent, color: c.onAccent }} onClick={onBack}>Back to the shop</button>
        </div>
      ) : (
        <>
          <h2 className="fs-h" style={{ fontFamily: c.heading }}>Request a catering quote</h2>
          <p className="fs-sub">Tell {shopName} about your event. They'll reply with a price.</p>
          <label className="fs-label">What's the occasion?<input className="bf-field" placeholder="Wedding reception, office lunch…" value={f.occasion} onChange={e => edit({ occasion: e.target.value })} /></label>
          <div className="fs-two">
            <label className="fs-label">Date<input className="bf-field" type="date" value={f.event_date} onChange={e => edit({ event_date: e.target.value })} /></label>
            <label className="fs-label">Time<input className="bf-field" type="time" value={f.time} onChange={e => edit({ time: e.target.value })} /></label>
          </div>
          <label className="fs-label">Number of guests<input className="bf-field" inputMode="numeric" value={f.guests} onChange={e => edit({ guests: e.target.value.replace(/[^0-9]/g, '') })} /></label>
          <label className="fs-label">What would you like?<textarea className="bf-field" rows={3} placeholder="Jollof, fried rice, small chops, drinks…" value={f.menu} onChange={e => edit({ menu: e.target.value })} /></label>
          <label className="fs-label">Budget (optional)<input className="bf-field" placeholder={`e.g. ${currencySymbol}1,500,000`} value={f.budget} onChange={e => edit({ budget: e.target.value })} /></label>
          <div className="fs-seg" role="radiogroup" aria-label="Delivery or collect" style={{ background: c.cardInk + '10' }}>
            {(['delivery', 'pickup'] as const).map(k => (
              <button key={k} type="button" role="radio" aria-checked={f.service === k} className={f.service === k ? 'on' : ''} style={{ color: c.cardInk, background: f.service === k ? c.card : 'transparent' }} onClick={() => edit({ service: k })}>
                {k === 'delivery' ? '🚚 Deliver & set up' : "🏪 We'll collect"}
              </button>
            ))}
          </div>
          {f.service === 'delivery' && <label className="fs-label">Venue address<input className="bf-field" value={f.address} onChange={e => edit({ address: e.target.value })} /></label>}
          <div className="bf-step">Your details</div>
          <input className="bf-field" placeholder="Full name" autoComplete="name" value={f.name} onChange={e => edit({ name: e.target.value })} />
          <input className="bf-field" placeholder="Email" type="email" autoComplete="email" value={f.email} onChange={e => edit({ email: e.target.value })} />
          <input className="bf-field" placeholder="Phone (WhatsApp if you have it)" type="tel" autoComplete="tel" value={f.phone} onChange={e => edit({ phone: e.target.value })} />
          {error && <p className="sp-pay-error" role="alert">{error}</p>}
          <button type="button" className="bf-go" disabled={busy} style={{ background: c.accent, color: c.onAccent }} onClick={send}>{busy ? 'Sending…' : 'Send request'}</button>
        </>
      )}
    </Shell>
  );
}

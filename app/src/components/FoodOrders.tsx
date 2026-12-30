import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store';
import { api, type CateringRequest } from '../api';
import type { Order } from '../data';
import {
  DEFAULT_FOOD, FOOD_DAYS, FOOD_DAY_NAMES, SLOT_LENGTHS, dayLabel, slotLabel,
  FOOD_DEMO_CATERING, FOOD_DEMO_LIMITS, foodDemoOrders, type FoodDay, type FoodSettings,
} from '../food';

const DAY_SHORT: Record<FoodDay, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
const OPEN = { from: '10:00', to: '18:00' };
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** "Mon – Sat 10:00 – 18:00 · Sun closed" */
function hoursSummary(f: FoodSettings): string {
  const groups: { days: FoodDay[]; text: string }[] = [];
  for (const d of FOOD_DAYS) {
    const h = f.hours[d];
    const text = h ? `${h.from} – ${h.to}` : 'closed';
    const last = groups[groups.length - 1];
    if (last && last.text === text) last.days.push(d);
    else groups.push({ days: [d], text });
  }
  return groups.map(g => `${DAY_SHORT[g.days[0]]}${g.days.length > 1 ? ' – ' + DAY_SHORT[g.days[g.days.length - 1]] : ''} ${g.text}`).join(' · ');
}

/** Business → food orders: order for a day and time, opening hours, slot length, notice, catering. */
export function FoodOrdersSettings() {
  const { s, saveFoodOrders } = useStore();
  const current = s.foodOrders ?? DEFAULT_FOOD;
  const saved = JSON.stringify(current);
  const [draft, setDraft] = useState<FoodSettings>(current);
  const [shown, setShown] = useState(saved);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  if (shown !== saved) { setShown(saved); setDraft(current); }

  const change = (patch: Partial<FoodSettings>) => { setDraft(d => ({ ...d, ...patch })); setError(''); };
  const setDay = (day: FoodDay, h: FoodSettings['hours'][FoodDay]) => change({ hours: { ...draft.hours, [day]: h } });
  const dirty = JSON.stringify(draft) !== saved;
  const save = async () => {
    if (FOOD_DAYS.some(d => { const h = draft.hours[d]; return h && h.from >= h.to; })) { setError('Each day must close after it opens.'); return; }
    const msg = await saveFoodOrders(draft);
    setError(msg);
    if (!msg) setOpen(false);
  };

  return (
    <section className="card pickup-card" aria-labelledby="food-title">
      <div className="pickup-head">
        <div>
          <h2 id="food-title" className="card-title">Food orders</h2>
          <p className="pickup-sub">
            {current.enabled
              ? `On. ${hoursSummary(current)}. ${slotLabel(current.slot_minutes)} slots.`
              : 'Let customers order for a day and time: pre-orders, party trays, cakes, meal prep.'}
          </p>
        </div>
        <button type="button" className="btn-sm pickup-edit" aria-expanded={open} onClick={() => setOpen(o => !o)}>
          {open ? 'Close' : current.enabled ? 'Edit' : 'Set up'}
        </button>
      </div>

      {open && (
        <div className="pickup-form">
          <button type="button" className="ob-intl" role="switch" aria-checked={draft.enabled} onClick={() => change({ enabled: !draft.enabled })}>
            <div className="ob-pay-title">
              <div>Let customers order for a day and time</div>
              <div>They pick a day and time slot at checkout</div>
            </div>
            <div className="switch" style={{ background: draft.enabled ? 'var(--go)' : 'var(--dash)' }}>
              <div style={{ left: draft.enabled ? 23 : 3 }} />
            </div>
          </button>

          <fieldset className="pickup-hours">
            <legend className="ob-label">Hours you cook or deliver</legend>
            {FOOD_DAYS.map(day => {
              const h = draft.hours[day];
              return (
                <div key={day} className="pickup-day">
                  <label className="pickup-day-name">
                    <input type="checkbox" checked={!!h} onChange={e => setDay(day, e.target.checked ? OPEN : null)} />
                    {FOOD_DAY_NAMES[day]}
                  </label>
                  {h ? (
                    <span className="pickup-times">
                      <input type="time" className="field" aria-label={`${FOOD_DAY_NAMES[day]} from`} value={h.from}
                        onChange={e => e.target.value && setDay(day, { ...h, from: e.target.value })} />
                      <span aria-hidden="true">to</span>
                      <input type="time" className="field" aria-label={`${FOOD_DAY_NAMES[day]} to`} value={h.to}
                        onChange={e => e.target.value && setDay(day, { ...h, to: e.target.value })} />
                    </span>
                  ) : <span className="pickup-closed">Closed</span>}
                </div>
              );
            })}
          </fieldset>

          <div className="food-row">
            <label className="ob-label">Each time slot
              <select className="field" value={draft.slot_minutes} onChange={e => change({ slot_minutes: Number(e.target.value) })}>
                {SLOT_LENGTHS.map(m => <option key={m} value={m}>{slotLabel(m)}</option>)}
              </select>
            </label>
            <label className="ob-label">Take orders up to
              <select className="field" value={draft.days_ahead} onChange={e => change({ days_ahead: Number(e.target.value) })}>
                {[3, 7, 14, 30, 60].map(n => <option key={n} value={n}>{n} days ahead</option>)}
              </select>
            </label>
          </div>

          <label className="food-check">
            <input type="checkbox" checked={draft.same_day_cutoff != null} onChange={e => change({ same_day_cutoff: e.target.checked ? '11:00' : null })} />
            Stop same-day orders after a set time
          </label>
          {draft.same_day_cutoff != null && (
            <label className="ob-label">Same-day orders close at
              <input type="time" className="field food-time-in" value={draft.same_day_cutoff} onChange={e => e.target.value && change({ same_day_cutoff: e.target.value })} />
            </label>
          )}

          <label className="food-check">
            <input type="checkbox" checked={draft.catering} onChange={e => change({ catering: e.target.checked })} />
            Show "Request a catering quote" on my store
          </label>

          <p className="pickup-sub">Set "Most you can make a day" and "Notice needed" on each product in Products. Slots close by themselves when you reach your limit.</p>

          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="pickup-actions">
            <button type="button" className="btn-dark btn-sm" disabled={s.busy || !dirty} onClick={save}>
              {s.busy ? 'Saving…' : 'Save food orders'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

const lineItems = (o: Order) => (o.items?.length ? o.items.map(i => ({ title: i.title, qty: i.quantity })) : [{ title: o.item, qty: 1 }]);

/** Orders → What to cook: day by day, how many of each item and against the daily limit, then orders by time. */
export function WhatToCook() {
  const { s, live, fmt, fromUsd, flash } = useStore();
  const demo = !live;
  const orders = useMemo(() => (demo ? foodDemoOrders() : s.orders).filter(o => o.foodSlot && o.status !== 'canceled'), [demo, s.orders]);
  const today = isoDay(new Date());
  const days = useMemo(() => {
    const out: string[] = [];
    const d = new Date();
    for (let i = 0; i < 7; i++) { out.push(isoDay(d)); d.setDate(d.getDate() + 1); }
    for (const o of orders) if (o.foodSlot!.date >= today && !out.includes(o.foodSlot!.date)) out.push(o.foodSlot!.date);
    return out.sort();
  }, [orders, today]);
  const count = (day: string) => orders.filter(o => o.foodSlot!.date === day).length;
  const [day, setDay] = useState(() => days.find(d => count(d) > 0) ?? today);
  const onDay = orders.filter(o => o.foodSlot!.date === day).sort((a, b) => a.foodSlot!.from.localeCompare(b.foodSlot!.from));

  const limitOf = (title: string) => {
    const p = s.products?.find(x => x.name === title);
    if (p) return p.dailyLimit ?? null;
    return demo ? FOOD_DEMO_LIMITS[title] ?? null : null;
  };
  const totals = new Map<string, number>();
  for (const o of onDay) for (const i of lineItems(o)) totals.set(i.title, (totals.get(i.title) ?? 0) + i.qty);
  const rows = [...totals].sort((a, b) => b[1] - a[1]);
  const money = onDay.reduce((t, o) => t + (o.amount ?? fromUsd(o.usd)), 0);

  const printList = async () => {
    try {
      const [{ jsPDF }, { deliverPdf }] = await Promise.all([import('jspdf'), import('../shipmentPdf')]);
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      let y = 56;
      const line = (text: string, size = 11, bold = false) => {
        if (y > 790) { doc.addPage(); y = 56; }
        doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.text(text, 48, y); y += size + 8;
      };
      line(`${s.shopName}: prep list for ${dayLabel(day)}`, 16, true);
      line(`${onDay.length} ${onDay.length === 1 ? 'order' : 'orders'}`, 10);
      y += 6; line('To make', 13, true);
      for (const [title, qty] of rows) { const lim = limitOf(title); line(`${qty} × ${title}${lim ? `   (limit ${lim})` : ''}`); }
      y += 6; line('By time', 13, true);
      for (const o of onDay) {
        line(`${o.foodSlot!.from}–${o.foodSlot!.to}  ${o.name}  ·  ${o.fulfillment === 'pickup' ? 'Pickup' : 'Delivery' + (o.address ? ', ' + o.address.city : '')}`, 11, true);
        for (const i of lineItems(o)) line(`    ${i.qty} × ${i.title}`, 10);
        for (const i of o.items ?? []) if (i.note) line(`    Note: ${i.note}`, 10);
      }
      await deliverPdf(doc, `Prep list ${day}.pdf`);
    } catch {
      flash('Could not make the prep list. Please try again.');
    }
  };

  return (
    <>
      <div className="food-days" role="tablist" aria-label="Day">
        {days.slice(0, 14).map(d => {
          const dt = new Date(`${d}T12:00:00Z`);
          return (
            <button key={d} type="button" role="tab" aria-selected={d === day} className={d === day ? 'on' : ''} onClick={() => setDay(d)}>
              <span>{dt.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })}</span>
              <b>{dt.getUTCDate()}</b>
              <span>{count(d)}</span>
            </button>
          );
        })}
      </div>

      <section className="card food-card" aria-labelledby="cook-day">
        <div className="food-card-head">
          <h2 id="cook-day" className="card-title">{dayLabel(day)}</h2>
          <span>{onDay.length} {onDay.length === 1 ? 'order' : 'orders'}{onDay.length > 0 && ` · ${fmt(money)}`}</span>
        </div>
        {rows.length === 0 && <p className="pickup-sub">Nothing to cook for this day yet.</p>}
        {rows.map(([title, qty]) => {
          const lim = limitOf(title);
          return (
            <div key={title} className="food-item">
              <div className="food-qty">{qty}</div>
              <div className="food-item-text">
                <div>{title}</div>
                <span>{lim ? `of ${lim} you can make · ${Math.max(0, lim - qty)} left` : 'no limit'}</span>
                {lim ? <div className="food-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (qty / lim) * 100)}%` }} /></div> : null}
              </div>
            </div>
          );
        })}
        {rows.length > 0 && <button type="button" className="food-print" onClick={printList}>🖨 Print prep list</button>}
      </section>

      {onDay.length > 0 && (
        <section className="card food-card" aria-labelledby="cook-time">
          <h2 id="cook-time" className="card-title">By time</h2>
          {onDay.map(o => (
            <div key={o.id} className="food-time">
              <div className="food-time-top">
                <b>{o.foodSlot!.from} · {o.name}</b>
                {o.directPay === 'awaiting'
                  ? <span className="pill pill-await">Waiting for payment</span>
                  : <span className="pill pill-direct">Paid</span>}
              </div>
              <div className="food-time-sub">
                {lineItems(o).map(i => `${i.qty} × ${i.title}`).join(', ')} · {o.fulfillment === 'pickup' ? '🏪 Pickup' : `🚗 Delivery${o.address ? ', ' + o.address.city : ''}`}
              </div>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

const waLink = (phone: string, name: string) => `https://wa.me/${phone.replace(/[^\d]/g, '')}?text=${encodeURIComponent(`Hi ${name}, thanks for your catering request.`)}`;

/** Orders → Catering: quote requests from the store, with email / WhatsApp and replied / done. */
export function CateringRequests() {
  const { s, live, flash } = useStore();
  const [list, setList] = useState<CateringRequest[] | null>(live ? null : FOOD_DEMO_CATERING);
  useEffect(() => {
    if (!live || !s.token) return;
    let gone = false;
    api.catering(s.token).then(r => { if (!gone) setList(r.requests); }).catch(() => { if (!gone) setList([]); });
    return () => { gone = true; };
  }, [live, s.token]);

  const mark = async (r: CateringRequest, status: CateringRequest['status']) => {
    setList(l => l?.map(x => (x.id === r.id ? { ...x, status } : x)) ?? l);
    if (!live) return;
    try { await api.cateringStatus(s.token, r.id, status); } catch { flash('Could not save. Please try again.'); setList(l => l?.map(x => (x.id === r.id ? r : x)) ?? l); }
  };

  if (list === null) return <div className="empty">Loading…</div>;
  if (list.length === 0) return <div className="empty">No catering requests yet. Customers ask for a quote from your store page.</div>;
  return (
    <div className="list">
      {list.map(r => (
        <article key={r.id} className="card food-quote">
          <div className="food-time-top">
            <b>{r.occasion} · {r.guests} guests</b>
            <span className={'pill ' + (r.status === 'new' ? 'pill-await' : 'pill-direct')}>{r.status === 'new' ? 'New' : r.status === 'replied' ? 'Replied' : 'Done'}</span>
          </div>
          <div className="food-time-sub">{r.name} · {dayLabel(r.event_date)} · {r.service === 'pickup' ? 'Pickup' : `Delivery${r.address ? ', ' + r.address : ''}`}{r.budget ? ` · Budget ${r.budget}` : ''}</div>
          <p className="food-menu">{r.menu}</p>
          <div className="order-pills">
            <a className="btn-sm ship-form-btn" href={`mailto:${r.email}?subject=${encodeURIComponent(`Your catering quote from ${s.shopName}`)}`} onClick={() => r.status === 'new' && mark(r, 'replied')}>Email</a>
            {r.phone && <a className="btn-sm ship-form-btn" href={waLink(r.phone, r.name)} target="_blank" rel="noreferrer" onClick={() => r.status === 'new' && mark(r, 'replied')}>WhatsApp</a>}
            {r.status !== 'done'
              ? <button type="button" className="btn-dark btn-sm" onClick={() => mark(r, 'done')}>Mark done</button>
              : <button type="button" className="btn-sm ship-form-btn" onClick={() => mark(r, 'new')}>Reopen</button>}
          </div>
        </article>
      ))}
    </div>
  );
}

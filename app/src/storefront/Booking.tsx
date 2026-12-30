// The customer side of bookings: book (service → day → time → details → pay), and their own booking page
// (from the email link): pay the rest, tip, change, cancel, add to calendar.
import { PhotoViewer } from './PhotoViewer';
import { useEffect, useMemo, useState, Fragment } from 'react';
import { bookingApi, LIVE, reviewApi, type BookingPage, type CustomerBooking, type PayChoice, type AppliedDiscount, type PublicReview } from '../api';
import { ReviewItem, Stars, summarize } from './Reviews';
import { checkCode, DiscountBox, forgetCode } from './Discount';
import { cardTextOf, STORE_FONTS, type StoreDesign } from '../design';
import { SellLine, type Sell } from './SellLine';

type Props = { handle: string; shopName: string; design: StoreDesign; fmt: (n: number) => string; onBack: () => void; /** Open with this service chosen (from the store page). */ startService?: string; /** "Take bookings like this on AQUENORA" (Free shops only). */ sell?: Sell | null };
const DAY = 86400000;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hm = (iso: string, tz?: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz });
const longDate = (iso: string, tz?: string) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz });
const mins = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m / 60} ${m === 60 ? 'hour' : 'hours'}`);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Demo: "where you work" from the seller's saved demo settings. */
const demoWhere = (): 'shop' | 'customer' | 'both' => {
  try {
    const w = JSON.parse(localStorage.getItem('aqenora-demo-v1') ?? '{}')?.bookings?.where;
    return w === 'customer' || w === 'both' ? w : 'shop';
  } catch {
    return 'shop';
  }
};

export const DEMO_PAGE = (name: string, handle: string): BookingPage => ({
  shop: { name, handle, address: '14 Admiralty Way, Lekki, Lagos', where: demoWhere(), timezone: 'Africa/Lagos', cancel_hours: 24, days_ahead: 60, currency_code: 'ngn', phone: '+234 801 234 5678', email: 'hello@example.com' },
  fee_percent: 3,
  staff: [{ id: 'st1', name: 'Tolu', title: 'Senior stylist', service_ids: null }, { id: 'st2', name: 'Ada', title: 'Braids & locs', service_ids: ['d1', 'd2'] }],
  services: [
    { id: 'd1', name: 'Silk press', description: 'Wash, blow-dry and silk press. Bring your hair clean.', duration_min: 75, price: 20000, payment: 'deposit', deposit_type: 'fixed', deposit_value: 5000, deposit: 5000, active: true, sort: 0, pay_choices: ['deposit', 'full'],
      addons: [{ id: 'a1', name: 'Hollywood waves', price: 10000, duration_min: 45 }, { id: 'a2', name: 'Trim', price: 3000, duration_min: 15 }, { id: 'a3', name: 'Deep conditioning', price: 5000, duration_min: 20 }] },
    { id: 'd2', name: 'Knotless braids', description: 'Mid-back length, hair included', duration_min: 180, price: 30000, payment: 'deposit', deposit_type: 'percent', deposit_value: 30, deposit: 9000, active: true, sort: 1, pay_choices: ['deposit', 'full'], addons: [{ id: 'a4', name: 'Waist length', price: 8000, duration_min: 60 }] },
    { id: 'd3', name: 'Bridal hair & makeup', description: 'Trial, wedding-morning glam and touch-ups for you and your bridal party.', duration_min: 240, price: 250000, payment: 'contact', deposit_type: 'fixed', deposit_value: 0, deposit: 0, active: true, sort: 2, pay_choices: [], addons: [] },
  ],
});
/** A WhatsApp link: local numbers (0…) get the country code from the shop's time zone. */
const CALLING: Record<string, string> = { 'Africa/Lagos': '234', 'Africa/Accra': '233', 'Africa/Johannesburg': '27', 'Africa/Abidjan': '225', 'Africa/Dakar': '221', 'Europe/London': '44' };
const waLink = (phone: string, tz: string, text: string) => {
  let d = phone.replace(/[^0-9]/g, '');
  if (!phone.trim().startsWith('+') && d.startsWith('0')) d = (CALLING[tz] ?? '') + d.slice(1);
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
};

const demoSlots = (date: string) => ['09:00', '10:30', '11:30', '13:00', '14:30', '16:00'].filter((_, i) => (date.charCodeAt(9) + i) % 3 !== 0).map(t => new Date(`${date}T${t}:00`).toISOString());

/** A faint wash of the store's brand colour, for selected cards. */
const tint = (hex: string) => /^#[0-9a-f]{6}$/i.test(hex) ? hex + '14' : 'rgba(0,0,0,.04)';

export function useColours(d: StoreDesign) {
  return { bg: d.colors.background, ink: d.colors.text, card: d.colors.card, cardInk: cardTextOf(d), accent: d.colors.accent, onAccent: d.colors.accent_text, heading: STORE_FONTS[d.fonts.heading].family, body: STORE_FONTS[d.fonts.body].family };
}

const DEMO_BOOKING_REVIEWS: PublicReview[] = [
  { id: 'br1', rating: 5, body: 'Best silk press I have had in Lagos. On time and so gentle.', name: 'Chioma E.', photo: null, item_title: 'Silk press', source: 'booking', product_ids: [], service_id: 'd1', staff_name: 'Tolu', posted_at: new Date(Date.now() - 3 * 86400000).toISOString(), reply: 'Thank you Chioma! See you next time 💛', replied_at: new Date().toISOString() },
  { id: 'br2', rating: 5, body: 'My braids are neat and light. Ada is a star.', name: 'Bisi A.', photo: null, item_title: 'Knotless braids', source: 'booking', product_ids: [], service_id: 'd2', staff_name: 'Ada', posted_at: new Date(Date.now() - 9 * 86400000).toISOString(), reply: null, replied_at: null },
  { id: 'br3', rating: 4, body: 'Lovely result, I waited 15 minutes past my time.', name: 'Funmi O.', photo: null, item_title: 'Silk press', source: 'booking', product_ids: [], service_id: 'd1', staff_name: 'Tolu', posted_at: new Date(Date.now() - 20 * 86400000).toISOString(), reply: null, replied_at: null },
];

export function BookingFlow({ handle, shopName, design, fmt, onBack, startService, sell = null }: Props) {
  const c = useColours(design);
  const [page, setPage] = useState<BookingPage | null>(LIVE ? null : DEMO_PAGE(shopName, handle));
  const [error, setError] = useState('');
  const [svcId, setSvcId] = useState(startService ?? '');
  const [viewing, setViewing] = useState<{ images: string[]; start: number; title: string } | null>(null);
  const days = useMemo(() => Array.from({ length: Math.min(page?.shop.days_ahead ?? 30, 30) }, (_, i) => new Date(Date.now() + i * DAY)), [page]);
  const [date, setDate] = useState(() => ymd(new Date(Date.now() + DAY)));
  const [slots, setSlots] = useState<string[] | null>(null);
  const [slot, setSlot] = useState('');
  const [step, setStep] = useState<'pick' | 'details'>('pick');
  const [pay, setPay] = useState<PayChoice>('deposit');
  const [who, setWho] = useState({ name: '', email: '', phone: '', note: '', news: true, address: '' });
  // Either place: the customer picks (true = at their address).
  const [atHome, setAtHome] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<CustomerBooking | null>(null);
  const [extras, setExtras] = useState<string[]>([]);
  const [person, setPerson] = useState('');
  const [discount, setDiscount] = useState<AppliedDiscount | null>(null);

  useEffect(() => {
    if (LIVE) bookingApi.page(handle).then(setPage).catch(e => setError(e instanceof Error ? e.message : 'Could not load.'));
  }, [handle]);
  // Customer reviews: the shop's stars at the top, each service's under its name.
  const [reviews, setReviews] = useState<PublicReview[]>(LIVE ? [] : DEMO_BOOKING_REVIEWS);
  const [showReviews, setShowReviews] = useState(false);
  useEffect(() => {
    if (LIVE) reviewApi.list(handle).then(r => setReviews(r.reviews)).catch(() => {});
  }, [handle]);
  const rating = summarize(reviews);
  const ratingFor = (id: string) => { const list = reviews.filter(r => r.service_id === id); return list.length ? summarize(list) : null; };
  const svc = page?.services.find(s => s.id === svcId) ?? page?.services[0];
  const contact = svc?.payment === 'contact';
  useEffect(() => { if (svc && svc.pay_choices.length && !svc.pay_choices.includes(pay)) setPay(svc.pay_choices[0]); }, [svc, pay]);
  useEffect(() => { setExtras([]); setPerson(''); setDiscount(null); }, [svc?.id]);
  // Team members who do this service (salons with more than one stylist).
  const team = (page?.staff ?? []).filter(m => svc && (!m.service_ids || m.service_ids.includes(svc.id)));
  const extrasKey = extras.join(',');
  useEffect(() => {
    if (!svc || svc.payment === 'contact') return;
    setSlots(null);
    setSlot('');
    if (!LIVE) { setSlots(demoSlots(date)); return; }
    bookingApi.slots(handle, svc.id, date, extrasKey ? extrasKey.split(',') : [], person || null).then(r => setSlots(r.slots)).catch(() => setSlots([]));
  }, [handle, svc, date, extrasKey, person]);

  if (error) return <Shell c={c} title={shopName} onBack={onBack}><p className="bf-empty">{error}</p></Shell>;
  if (!page || !svc) return <Shell c={c} title={shopName} onBack={onBack}><p className="bf-empty">{page ? 'No services to book yet.' : 'Loading…'}</p></Shell>;
  if (done) return <Shell c={c} title={shopName} onBack={onBack}><Confirmed b={done} fmt={fmt} c={c} /><SellLine sell={sell} from="booking" color={c.cardInk} services /></Shell>;

  // Add-ons: more money and more time.
  const chosen = (svc.addons ?? []).filter(a => extras.includes(a.id));
  const listTotal = round2(svc.price + chosen.reduce((t, a) => t + a.price, 0));
  // A discount code comes off the price; the deposit is never more than the price after it (the server works it out the same way).
  const off = discount ? Math.min(discount.amount, listTotal) : 0;
  const total = round2(listTotal - off);
  const checkBooking = (code: string) => checkCode(handle, code, { service_id: svc.id, ...(extras.length ? { addon_ids: extras } : {}) }, listTotal, fmt);
  const duration = svc.duration_min + chosen.reduce((t, a) => t + a.duration_min, 0);
  const deposit = svc.payment === 'full' ? total : svc.payment === 'deposit' ? round2(Math.min(total, svc.deposit_type === 'percent' ? total * svc.deposit_value / 100 : svc.deposit_value)) : 0;
  const fullName = [svc.name, ...chosen.map(a => a.name)].join(' + ');
  const payNow = pay === 'full' ? total : pay === 'deposit' ? deposit : 0;
  const pickPerson = team.length > 1;
  const n = (k: number) => k + ((svc.addons ?? []).length ? 1 : 0) + (pickPerson ? 1 : 0);
  const personName = team.find(m => m.id === person)?.name;
  // Outside the payout countries: the customer sends the money to the provider directly (no fee).
  const direct = !!page.pay_direct;
  const fee = direct ? 0 : round2(payNow * page.fee_percent / 100);
  const tz = page.shop.timezone;

  const book = async () => {
    if (who.name.trim().length < 2) return setError('Enter your name.');
    if ((page?.shop.where === 'customer' || (page?.shop.where === 'both' && atHome)) && who.address.trim().length < 5) return setError('Enter the address where you’d like the service.');
    if (!/^\S+@\S+\.\S+$/.test(who.email.trim())) return setError('Enter a valid email address.');
    if (who.phone.trim().length < 7) return setError('Enter your phone number.');
    setError('');
    setBusy(true);
    try {
      if (!LIVE) {
        const paid = payNow;
        setDone({ id: 'demo', service_name: fullName, staff_name: personName ?? team[0]?.name ?? null, duration_min: duration, starts_at: slot, ends_at: new Date(new Date(slot).getTime() + duration * 60000).toISOString(), status: 'confirmed', customer_name: who.name, currency_code: 'ngn', price: total, discount, paid, owed: total - paid, tips: 0, refund_due: 0, refunded: false, can_change: true, cancel_hours: page.shop.cancel_hours, timezone: tz, address: page.shop.where === 'customer' || (page.shop.where === 'both' && atHome) ? who.address.trim() : null, shop: { name: shopName, handle, address: page.shop.address } });
        return;
      }
      const r = await bookingApi.book(handle, { service_id: svc.id, starts_at: slot, name: who.name.trim(), email: who.email.trim(), phone: who.phone.trim(), note: who.note.trim() || undefined, ...(page.shop.where === 'customer' || (page.shop.where === 'both' && atHome) ? { address: who.address.trim() } : {}), pay, return_url: window.location.href.split('?')[0], marketing_opt_in: who.news, ...(extras.length ? { addon_ids: extras } : {}), ...(person ? { staff_id: person } : {}), ...(discount ? { discount_code: discount.code } : {}) });
      forgetCode(handle);
      if (r.payment_url) window.location.href = r.payment_url;
      else setDone(r.booking);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not book. Please try again.');
      setBusy(false);
    }
  };

  return (
    <Shell c={c} title={shopName} onBack={step === 'details' ? () => setStep('pick') : onBack} backLabel={step === 'details' ? 'Change time' : undefined}>
      {step === 'pick' ? (
        <>
          {rating.count > 0 && (
            <div className="bf-rating">
              <button type="button" className="bf-rating-btn" aria-expanded={showReviews} onClick={() => setShowReviews(v => !v)}>
                <Stars value={rating.average} /> <b>{rating.average.toFixed(1)}</b> <span>· {rating.count} {rating.count === 1 ? 'review' : 'reviews'}</span>
                <span className="bf-rating-more">{showReviews ? 'Hide' : 'Read'}</span>
              </button>
              {showReviews && (
                <ul className="rv-list bf-reviews">
                  {[...reviews].sort((a, b) => (b.source === 'booking' ? 1 : 0) - (a.source === 'booking' ? 1 : 0)).slice(0, 5).map(r => <ReviewItem key={r.id} r={r} shopInk={c.cardInk} />)}
                </ul>
              )}
            </div>
          )}
          {!!page.shop.rate_card?.length && (
            <button type="button" className="bf-ratecard" onClick={() => setViewing({ images: page.shop.rate_card!, start: 0, title: 'Rate card' })}>
              <img src={page.shop.rate_card[0]} alt="" />
              <span><b>See our rate card</b><small>Prices and packages</small></span>
              <span aria-hidden="true">›</span>
            </button>
          )}
          <div className="bf-step">1 · Choose a service</div>
          {page.services.map(s => (
            <Fragment key={s.id}>
            <button type="button" className={'bf-opt' + (s.id === svc.id ? ' on' : '') + (s.images?.length ? ' has-pic' : '')} style={s.id === svc.id ? { borderColor: c.accent, background: tint(c.accent) } : undefined} onClick={() => setSvcId(s.id)}>
              {!!s.images?.length && <img className="bf-opt-pic" src={s.images[0]} alt="" />}
              <span><b>{s.name}</b>
                {ratingFor(s.id) && <small className="bf-svc-rating">★ {ratingFor(s.id)!.average.toFixed(1)} ({ratingFor(s.id)!.count})</small>}
                {s.description && <small className="bf-desc">{s.description}</small>}
                <small>{s.payment === 'contact' ? 'Contact to book' : mins(s.duration_min)}</small></span>
              <b className="bf-price">{s.payment === 'contact' ? (s.price > 0 ? <><small>from</small>{fmt(s.price)}</> : <small>Ask for a price</small>) : fmt(s.price)}</b>
            </button>
            {s.id === svc.id && !!s.images?.length && (
              <div className="bf-pics" aria-label={`Photos of ${s.name}`}>
                {s.images.map((url, k) => (
                  <button type="button" key={url} onClick={() => setViewing({ images: s.images!, start: k, title: s.name })}><img src={url} alt={`${s.name}, photo ${k + 1}`} /></button>
                ))}
              </div>
            )}
            </Fragment>
          ))}
          {viewing && <PhotoViewer images={viewing.images} start={viewing.start} title={viewing.title} onClose={() => setViewing(null)} />}
          {contact ? (
            <ContactToBook c={c} shop={page.shop} service={svc.name} />
          ) : (<>
          {(svc.addons ?? []).length > 0 && (
            <>
              <div className="bf-step">2 · Add extras <span className="bf-opt-note">(optional)</span></div>
              {(svc.addons ?? []).map(a => {
                const on = extras.includes(a.id);
                return (
                  <button type="button" key={a.id} role="checkbox" aria-checked={on} className={'bf-opt bf-addon' + (on ? ' on' : '')} style={on ? { borderColor: c.accent, background: tint(c.accent) } : undefined}
                    onClick={() => { setExtras(on ? extras.filter(x => x !== a.id) : [...extras, a.id]); setDiscount(null); }}>
                    <span className="bf-box" style={on ? { background: c.accent, borderColor: c.accent, color: c.onAccent } : undefined} aria-hidden="true">{on ? '✓' : ''}</span>
                    <span className="bf-grow"><b>{a.name}</b>{a.duration_min > 0 && <small>+{mins(a.duration_min)}</small>}</span>
                    <b>+{fmt(a.price)}</b>
                  </button>
                );
              })}
              <p className="bf-total">Total <b>{fmt(listTotal)}</b> · {mins(duration)}</p>
            </>
          )}
          {pickPerson && (
            <>
              <div className="bf-step">{n(2) - 1} · Who would you like?</div>
              <div className="bf-people">
                {[{ id: '', name: 'Anyone available', title: 'The most free times' }, ...team].map(m => {
                  const on = person === m.id;
                  return (
                    <button type="button" key={m.id || 'any'} className={'bf-person' + (on ? ' on' : '')} style={on ? { borderColor: c.accent, background: tint(c.accent) } : undefined} onClick={() => setPerson(m.id)}>
                      <span className="bf-avatar" style={{ background: on ? c.accent : undefined, color: on ? c.onAccent : undefined }} aria-hidden="true">{m.id ? m.name.trim().slice(0, 1).toUpperCase() : '★'}</span>
                      <b>{m.name}</b>{m.title && <small>{m.title}</small>}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          <div className="bf-step">{n(2)} · Pick a day</div>
          <div className="bf-days">
            {days.map(d => {
              const k = ymd(d);
              return (
                <button type="button" key={k} className={'bf-day' + (k === date ? ' on' : '')} style={k === date ? { background: c.accent, borderColor: c.accent, color: c.onAccent } : undefined} onClick={() => setDate(k)}>
                  {d.toLocaleDateString('en-GB', { weekday: 'short' })}<b>{d.getDate()}</b>
                </button>
              );
            })}
          </div>
          <div className="bf-step">{n(3)} · Pick a time</div>
          {slots === null ? <p className="bf-empty">Finding free times…</p> : slots.length === 0 ? <p className="bf-empty">No free times on this day. Try another day.</p> : (
            <div className="bf-slots">
              {slots.map(t => (
                <button type="button" key={t} className={'bf-slot' + (t === slot ? ' on' : '')} style={t === slot ? { background: c.accent, borderColor: c.accent, color: c.onAccent } : undefined} onClick={() => setSlot(t)}>{hm(t, tz)}</button>
              ))}
            </div>
          )}
          <button type="button" className="bf-go" disabled={!slot} style={{ background: c.accent, color: c.onAccent }} onClick={() => setStep('details')}>
            {slot ? `Continue · ${longDate(slot, tz)}, ${hm(slot, tz)}` : 'Pick a time'}
          </button>
          </>)}
        </>
      ) : (
        <>
          <div className="bf-sum">
            <div><span>{svc.name}</span><b>{fmt(svc.price)}</b></div>
            {chosen.map(a => <div key={a.id}><span>+ {a.name}</span><span>{fmt(a.price)}</span></div>)}
            {off > 0 && <div className="sp-total-off"><span>Discount ({discount!.code})</span><span>−{fmt(off)}</span></div>}
            {(chosen.length > 0 || off > 0) && <div className="tot"><span>Total</span><b>{fmt(total)}</b></div>}
            <div className="mute"><span>{longDate(slot, tz)}, {hm(slot, tz)} · {mins(duration)}{personName ? ` · with ${personName}` : ''}</span></div>
            {page.shop.address && page.shop.where !== 'customer' && <div className="mute"><span>{page.shop.address}</span></div>}
          </div>
          <DiscountBox handle={handle} applied={discount} onApplied={setDiscount} check={checkBooking} ink={c.cardInk} accent={c.accent} accentText={c.onAccent} fmt={fmt} />
          {svc.pay_choices.length > 1 && (
            <>
              <div className="bf-step">How would you like to pay?</div>
              {svc.pay_choices.map(p => (
                <button type="button" key={p} className={'bf-opt' + (p === pay ? ' on' : '')} style={p === pay ? { borderColor: c.accent, background: tint(c.accent) } : undefined} onClick={() => setPay(p)}>
                  {direct && p !== 'later' ? (
                    <span><b>{p === 'deposit' ? `Pay the ${fmt(deposit)} deposit to ${shopName} directly` : `Pay the full ${fmt(total)} directly`}</b>
                      <small>{p === 'deposit' ? `By bank transfer or mobile money. You'll see their details next. The rest (${fmt(total - deposit)}) is paid at the appointment.` : 'Nothing left to pay on the day.'}</small></span>
                  ) : (
                    <span><b>{p === 'deposit' ? `Pay the deposit now (${fmt(deposit)})` : p === 'full' ? 'Pay in full now' : 'Pay at the appointment'}</b>
                      <small>{p === 'deposit' ? `${fmt(total - deposit)} at the appointment` : p === 'full' ? 'Nothing to pay on the day' : 'Nothing to pay now'}</small></span>
                  )}
                </button>
              ))}
            </>
          )}
          <div className="bf-step">Your details</div>
          <input className="bf-field" placeholder="Full name" autoComplete="name" value={who.name} onChange={e => setWho({ ...who, name: e.target.value })} />
          <input className="bf-field" placeholder="Email" type="email" autoComplete="email" value={who.email} onChange={e => setWho({ ...who, email: e.target.value })} />
          <input className="bf-field" placeholder="Phone (WhatsApp if you have it)" type="tel" autoComplete="tel" value={who.phone} onChange={e => setWho({ ...who, phone: e.target.value })} />
          {page.shop.where === 'both' && (
            <div className="bf-where" role="radiogroup" aria-label="Where">
              <button type="button" role="radio" aria-checked={!atHome} className={!atHome ? 'on' : ''} style={!atHome ? { borderColor: c.accent, background: tint(c.accent) } : undefined} onClick={() => setAtHome(false)}>At {shopName}{page.shop.address ? <small>{page.shop.address}</small> : null}</button>
              <button type="button" role="radio" aria-checked={atHome} className={atHome ? 'on' : ''} style={atHome ? { borderColor: c.accent, background: tint(c.accent) } : undefined} onClick={() => setAtHome(true)}>At my place<small>They come to you</small></button>
            </div>
          )}
          {(page.shop.where === 'customer' || (page.shop.where === 'both' && atHome)) && (
            <textarea className="bf-field" rows={2} placeholder="Your address (street, area, city) and any landmarks" autoComplete="street-address" value={who.address} onChange={e => setWho({ ...who, address: e.target.value })} />
          )}
          <textarea className="bf-field" rows={2} placeholder="Anything they should know? (optional)" value={who.note} onChange={e => setWho({ ...who, note: e.target.value })} />
          <label className="bf-check"><input type="checkbox" checked={who.news} onChange={e => setWho({ ...who, news: e.target.checked })} /> Send me news and offers from {shopName}</label>
          <div className="bf-sum">
            {payNow > 0 && direct ? (
              <>
                {pay === 'deposit' && <div className="mute"><span>At the appointment</span><span>{fmt(total - payNow)}</span></div>}
                <div className="tot"><span>{pay === 'deposit' ? 'Deposit' : 'Price'} to send {shopName}</span><b>{fmt(payNow)}</b></div>
              </>
            ) : payNow > 0 ? (
              <>
                <div><span>{pay === 'deposit' ? 'Deposit' : 'Price'}</span><span>{fmt(payNow)}</span></div>
                <div className="mute"><span>Service fee ({page.fee_percent}%)</span><span>{fmt(fee)}</span></div>
                <div className="tot"><span>Pay now</span><b>{fmt(payNow + fee)}</b></div>
              </>
            ) : <div className="tot"><span>Pay at the appointment</span><b>{fmt(total)}</b></div>}
          </div>
          {error && <p className="bf-err" role="alert">{error}</p>}
          <button type="button" className="bf-go" disabled={busy} style={{ background: c.accent, color: c.onAccent }} onClick={book}>
            {busy ? 'One moment…' : payNow > 0 && direct ? 'Book and see how to pay' : payNow > 0 ? `Book & pay ${fmt(payNow + fee)}` : 'Book now'}
          </button>
          <p className="bf-fine">{payNow > 0 && direct ? `You pay ${shopName} directly by bank transfer or mobile money. Your time is held for up to 24 hours while they wait for it. No AQUENORA fee. ` : payNow > 0 ? (page.shop.payment_provider === 'stripe' ? 'Secure card payment by Stripe: card, Apple Pay or Google Pay. ' : `Secure payment by ${page.shop.payment_provider === 'flutterwave' ? 'Flutterwave' : 'Paystack'}. ${shopName} receives the full price. `) : ''}Free changes up to {page.shop.cancel_hours} hours before.</p>
        </>
      )}
    </Shell>
  );
}

export type Colours = ReturnType<typeof useColours>;

/** "Contact to book" services (e.g. bridal): chat first, then the provider books it in. */
function ContactToBook({ c, shop, service }: { c: Colours; shop: BookingPage['shop']; service: string }) {
  const text = `Hi ${shop.name}, I'd like to ask about ${service}.`;
  const ghost = { color: c.cardInk, borderColor: c.cardInk + '33' };
  return (
    <div className="bf-contact">
      <div className="bf-step">2 · Get in touch to book</div>
      <p>{shop.name} plans {service} with you first: dates, how many people and the price. Send them a message and they'll book you in.</p>
      {shop.phone && <a className="bf-go" style={{ background: c.accent, color: c.onAccent }} href={waLink(shop.phone, shop.timezone, text)} target="_blank" rel="noreferrer">Message on WhatsApp</a>}
      <div className="bf-row">
        {shop.phone && <a className="bf-ghost" style={ghost} href={`tel:${shop.phone.replace(/[^0-9+]/g, '')}`}>Call</a>}
        {shop.email && <a className="bf-ghost" style={ghost} href={`mailto:${shop.email}?subject=${encodeURIComponent(service)}&body=${encodeURIComponent(text)}`}>Email</a>}
      </div>
      {!shop.phone && !shop.email && <p className="bf-empty">Contact details coming soon.</p>}
    </div>
  );
}

export function Shell({ c, title, onBack, backLabel, children }: { c: Colours; title: string; onBack: () => void; backLabel?: string; children: React.ReactNode }) {
  useEffect(() => { window.scrollTo(0, 0); }, []);
  return (
    <div className="bf" style={{ background: c.bg, color: c.ink, fontFamily: c.body }}>
      <div className="bf-head">
        <button type="button" className="bf-back" style={{ color: c.ink }} onClick={onBack}>‹ {backLabel ?? 'Back to the shop'}</button>
        <div className="bf-title" style={{ fontFamily: c.heading }}>{title}</div>
      </div>
      <div className="bf-sheet" style={{ background: c.card, color: c.cardInk }}>{children}</div>
    </div>
  );
}

/** Paying the provider directly: how much, where to, the reference, and by when. */
function DirectPayCard({ b, fmt, c }: { b: CustomerBooking; fmt: (n: number) => string; c: Colours }) {
  const d = b.direct_pay!;
  const [copied, setCopied] = useState(false);
  const by = `${longDate(d.pay_by, b.timezone)}, ${hm(d.pay_by, b.timezone)}`;
  const copy = () => {
    const text = `${fmt(d.amount)}\n${d.details ?? ''}\nReference: ${d.reference}`;
    navigator.clipboard?.writeText(text).then(() => setCopied(true), () => {});
  };
  return (
    <div className="bf-direct">
      <div className="bf-direct-card" style={{ borderColor: c.cardInk + '22' }}>
        <div className="bf-direct-row"><span>Send</span><b className="bf-direct-amt" style={{ fontFamily: c.heading }}>{fmt(d.amount)}</b></div>
        <div className="bf-direct-to"><span>To</span><p>{d.details}</p></div>
        <div className="bf-direct-row"><span>Reference</span><b className="bf-direct-ref">{d.reference}</b></div>
        <div className="bf-direct-row"><span>Pay by</span><b>{by}</b></div>
        <button type="button" className="bf-ghost" style={{ color: c.cardInk, borderColor: c.cardInk + '33' }} onClick={copy}>{copied ? 'Copied ✓' : 'Copy details'}</button>
      </div>
      <ol className="bf-direct-steps">
        <li>Send {fmt(d.amount)} with the reference so they know it's you.</li>
        <li>{b.shop.name} marks it as paid and you get an email.</li>
        {b.owed - d.amount > 0 && <li>Pay the rest, {fmt(b.owed - d.amount)}, at the appointment.</li>}
      </ol>
      <p className="bf-fine">Not paid by then, the booking is cancelled and the time is freed. Pay {b.shop.name} only to the details above.</p>
    </div>
  );
}

function Confirmed({ b, fmt, c }: { b: CustomerBooking; fmt: (n: number) => string; c: Colours }) {
  if (b.direct_pay?.status === 'awaiting') {
    return (
      <div className="bf-done bf-held">
        <div className="bf-tick">⏱</div>
        <h2 style={{ fontFamily: c.heading }}>Your time is held. Now send your {b.direct_pay.amount < b.price ? 'deposit' : 'payment'}.</h2>
        <p>{b.service_name} · {longDate(b.starts_at, b.timezone)}, {hm(b.starts_at, b.timezone)}. {b.shop.name} confirms once they receive it.</p>
        <DirectPayCard b={b} fmt={fmt} c={c} />
        <p className="bf-fine">We've emailed you these details. They stay on your booking link until the payment is confirmed.</p>
      </div>
    );
  }
  return (
    <div className="bf-done">
      <div className="bf-tick">✓</div>
      <h2 style={{ fontFamily: c.heading }}>You're booked!</h2>
      <p>We've emailed your confirmation, with a link to change, cancel or pay the rest.</p>
      <div className="bf-sum">
        <div><span>{b.service_name}</span><b>{longDate(b.starts_at, b.timezone)}</b></div>
        <div className="mute"><span>{hm(b.starts_at, b.timezone)} – {hm(b.ends_at, b.timezone)}</span><span>{b.address || b.shop.address}</span></div>
        <div className="tot"><span>Paid</span><b>{fmt(b.paid)}</b></div>
        {b.owed > 0 && <div><span>To pay at the appointment</span><span>{fmt(b.owed)}</span></div>}
      </div>
    </div>
  );
}

/** The customer's own booking page (from the email link, or back from Paystack). */
export function ManageBooking({ token, reference, design, fmt, onBack, sell = null }: { token: string; reference: string | null; design: StoreDesign; fmt: (n: number) => string; onBack: () => void; sell?: Sell | null }) {
  const c = useColours(design);
  const [b, setB] = useState<CustomerBooking | null>(null);
  const [info, setInfo] = useState<{ online: boolean; fee_percent: number }>({ online: true, fee_percent: 3 });
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [tip, setTip] = useState(2000);
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const load = () => bookingApi.get(token).then(r => { setB(r.booking); setInfo({ online: r.online, fee_percent: r.fee_percent }); }).catch(e => setError(e instanceof Error ? e.message : 'Could not load your booking.'));
    if (!LIVE) {
      // Preview: a deposit booking with the rest still to pay.
      const start = new Date(Date.now() + 3 * 86400000); start.setHours(12, 30, 0, 0);
      setB({ id: 'demo', service_name: 'Bridal trial makeup', duration_min: 60, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 3600000).toISOString(), status: 'confirmed', customer_name: 'Chioma Eze', currency_code: 'ngn', price: 45000, paid: 10000, owed: 35000, tips: 0, refund_due: 0, refunded: false, can_change: true, cancel_hours: 24, timezone: 'Africa/Lagos', shop: { name: 'Adire House', handle: 'adirehouse', address: '14 Admiralty Way, Lekki, Lagos' } });
      return;
    }
    if (!reference) { load(); return; }
    // Back from Paystack: record the payment first.
    bookingApi.verify(reference).then(r => {
      setB(r.booking);
      setMsg(r.status === 'paid' ? (r.kind === 'tip' ? 'Thank you for your tip! 💜' : r.kind === 'balance' ? 'Paid. Nothing more to pay on the day.' : 'Paid. You\'re booked!') : r.status === 'pending' ? "Your payment hasn't gone through yet." : "Your payment didn't go through. You haven't been charged.");
      const url = new URL(window.location.href);
      url.searchParams.delete('reference');
      url.searchParams.delete('trxref');
      window.history.replaceState(null, '', url.toString());
    }).catch(e => { setError(e instanceof Error ? e.message : 'Could not check the payment.'); load(); });
  }, [token, reference]);

  const go = async (body: Parameters<typeof bookingApi.act>[1]) => {
    setBusy(true);
    setError('');
    try {
      const r = await bookingApi.act(token, body);
      if (r.payment_url) { window.location.href = r.payment_url; return; }
      if (r.booking) setB(r.booking);
      setMsg(body.action === 'cancel' ? 'Your booking is cancelled.' : body.action === 'reschedule' ? 'Your booking is changed.' : '');
      setChanging(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
    setBusy(false);
  };
  const back = window.location.href.split('?')[0] + `?booking=${encodeURIComponent(token)}`;

  if (!b) return <Shell c={c} title="Your booking" onBack={onBack}><p className="bf-empty">{error || 'Loading…'}</p></Shell>;
  const fee = round2(b.owed * info.fee_percent / 100);
  // Waiting for the customer to pay the provider directly: nothing to pay online yet.
  const waiting = b.status === 'confirmed' && b.direct_pay?.status === 'awaiting';
  return (
    <Shell c={c} title={b.shop.name} onBack={onBack}>
      {msg && <p className="bf-msg">{msg}</p>}
      {b.direct_pay?.status === 'awaiting' && b.status === 'confirmed'
        ? <span className="bf-status pending">Held · waiting for your payment</span>
        : <span className={'bf-status ' + b.status}>{b.status === 'confirmed' ? '✓ Booked' : b.status === 'cancelled' ? (b.direct_pay?.status === 'expired' ? 'Cancelled · not paid in time' : 'Cancelled') : b.status === 'completed' ? 'Done' : b.status === 'pending' ? 'Waiting for payment' : 'Missed'}</span>}
      <h2 className="bf-h" style={{ fontFamily: c.heading }}>{b.service_name}</h2>
      {b.staff_name && <p className="bf-with">with {b.staff_name}</p>}
      <p className="bf-mute">{longDate(b.starts_at, b.timezone)} · {hm(b.starts_at, b.timezone)} – {hm(b.ends_at, b.timezone)}{(b.address || b.shop.address) ? ` · ${b.address || b.shop.address}` : ''}</p>
      <div className="bf-sum">
        {b.discount && <div className="sp-total-off"><span>Discount ({b.discount.code})</span><span>−{fmt(b.discount.amount)}</span></div>}
        <div><span>Total</span><span>{fmt(b.price)}</span></div>
        <div><span>Paid</span><span>{fmt(b.paid)}</span></div>
        {b.status !== 'cancelled' && <div className="tot"><span>Left to pay</span><b>{fmt(b.owed)}</b></div>}
        {b.refund_due > 0 && <div className="tot"><span>{b.refunded ? 'Refunded' : `Refund from ${b.shop.name}`}</span><b>{fmt(b.refund_due)}</b></div>}
      </div>
      {error && <p className="bf-err" role="alert">{error}</p>}

      {b.status === 'confirmed' && b.direct_pay?.status === 'awaiting' && (
        <>
          <div className="bf-step">Send your {b.direct_pay.amount < b.price ? 'deposit' : 'payment'} to {b.shop.name}</div>
          <DirectPayCard b={b} fmt={fmt} c={c} />
        </>
      )}
      {b.status === 'cancelled' && (b.direct_pay?.status === 'expired' || b.direct_pay?.status === 'not_paid') && (
        <p className="bf-fine">{b.shop.name} didn't receive your payment, so the time was freed. If you did pay, please contact them.</p>
      )}

      {b.status === 'confirmed' && b.owed > 0 && info.online && !waiting && (
        <>
          <button type="button" className="bf-go" disabled={busy} style={{ background: c.cardInk, color: c.card }} onClick={() => go({ action: 'pay_balance', return_url: back })}>
            Pay {fmt(b.owed)} now <span className="bf-light">(+ {fmt(fee)} fee)</span>
          </button>
          <p className="bf-fine">Or pay at the appointment.</p>
        </>
      )}

      {(b.status === 'confirmed' || b.status === 'completed') && info.online && !waiting && (
        <>
          <div className="bf-step">Leave a tip <span className="bf-badge" style={{ background: c.accent, color: c.onAccent }}>100% to {b.shop.name}</span></div>
          <div className="bf-tips">
            {[1000, 2000, 5000].map(n => (
              <button type="button" key={n} className={'bf-slot' + (tip === n ? ' on' : '')} style={tip === n ? { background: c.accent, borderColor: c.accent, color: c.onAccent } : undefined} onClick={() => setTip(n)}>{fmt(n)}</button>
            ))}
            <input className="bf-field bf-tip-other" inputMode="numeric" placeholder="Other" aria-label="Other tip amount" onChange={e => setTip(Number(e.target.value.replace(/[^0-9]/g, '')) || 0)} />
          </div>
          <button type="button" className="bf-go" disabled={busy || tip < 100} style={{ background: c.accent, color: c.onAccent }} onClick={() => go({ action: 'tip', amount: tip, return_url: back })}>Tip {fmt(tip)}</button>
          <p className="bf-fine">AQUENORA takes nothing from tips.</p>
        </>
      )}

      {b.status === 'confirmed' && (
        <div className="bf-row">
          <a className="bf-ghost" href={LIVE ? bookingApi.calendarFile(token) : '#'} style={{ color: c.cardInk, borderColor: c.cardInk + '33' }}>Calendar</a>
          {b.can_change && <button type="button" className="bf-ghost" style={{ color: c.cardInk, borderColor: c.cardInk + '33' }} onClick={() => setChanging(v => !v)}>Change</button>}
          {b.can_change && <button type="button" className="bf-ghost" style={{ color: c.cardInk, borderColor: c.cardInk + '33' }} onClick={() => window.confirm('Cancel this booking?') && go({ action: 'cancel' })}>Cancel</button>}
        </div>
      )}
      {b.status === 'confirmed' && !b.can_change && <p className="bf-fine">Changes online are possible up to {b.cancel_hours} hours before. Please contact {b.shop.name}.</p>}
      {changing && <Reschedule token={token} b={b} c={c} busy={busy} onPick={t => go({ action: 'reschedule', starts_at: t })} />}
      {/* Not on a cancelled or missed booking. */}
      {(b.status === 'confirmed' || b.status === 'completed') && <SellLine sell={sell} from="booking" color={c.cardInk} services />}
    </Shell>
  );
}

function Reschedule({ token, b, c, busy, onPick }: { token: string; b: CustomerBooking; c: Colours; busy: boolean; onPick: (iso: string) => void }) {
  const [date, setDate] = useState(() => ymd(new Date(b.starts_at)));
  const [slots, setSlots] = useState<string[] | null>(null);
  useEffect(() => {
    setSlots(null);
    if (!LIVE) { setSlots(demoSlots(date)); return; }
    // The booking's own length (with add-ons) and the same team member.
    bookingApi.moveSlots(token, date).then(r => setSlots(r.slots)).catch(() => setSlots([]));
  }, [token, date]);
  const days = Array.from({ length: 21 }, (_, i) => new Date(Date.now() + i * DAY));
  return (
    <div className="bf-resched">
      <div className="bf-step">Pick a new time</div>
      <div className="bf-days">
        {days.map(d => { const k = ymd(d); return <button type="button" key={k} className={'bf-day' + (k === date ? ' on' : '')} style={k === date ? { background: c.accent, borderColor: c.accent, color: c.onAccent } : undefined} onClick={() => setDate(k)}>{d.toLocaleDateString('en-GB', { weekday: 'short' })}<b>{d.getDate()}</b></button>; })}
      </div>
      {slots === null ? <p className="bf-empty">Finding free times…</p> : slots.length === 0 ? <p className="bf-empty">No free times on this day.</p> : (
        <div className="bf-slots">{slots.map(t => <button type="button" key={t} disabled={busy} className="bf-slot" onClick={() => onPick(t)}>{hm(t, b.timezone)}</button>)}</div>
      )}
    </div>
  );
}

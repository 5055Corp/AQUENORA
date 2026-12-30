// Business → booking tools: services and opening hours, calendar sync, and the "Appointment booked" email.
import { PhotoStrip } from './PhotoStrip';
import { useEffect, useState } from 'react';
import { api, type BookingEmail, type BookingSettings, type Service, type ServiceInput } from '../api';
import { useStore } from '../store';
import { bookingUrl, defaultBookingSettings } from './Business';
import { canSharePictures } from '../native';
import { MakePost, type PostItem } from './MakePost';


const DEMO_SERVICES: Service[] = [
  { id: 'd1', name: 'Silk press', description: 'Wash, blow-dry and silk press. Bring your hair clean.', duration_min: 75, price: 20000, payment: 'deposit', deposit_type: 'fixed', deposit_value: 5000, deposit: 5000, active: true, sort: 0,
    addons: [{ id: 'a1', name: 'Hollywood waves', price: 10000, duration_min: 45 }, { id: 'a2', name: 'Trim', price: 3000, duration_min: 15 }, { id: 'a3', name: 'Deep conditioning', price: 5000, duration_min: 20 }] },
  { id: 'd2', name: 'Knotless braids', description: 'Mid-back length, hair included', duration_min: 180, price: 30000, payment: 'deposit', deposit_type: 'percent', deposit_value: 30, deposit: 9000, active: true, sort: 1, addons: [{ id: 'a4', name: 'Waist length', price: 8000, duration_min: 60 }] },
  { id: 'd3', name: 'Bridal hair & makeup', description: 'Trial, wedding-morning glam and touch-ups for you and your bridal party.', duration_min: 240, price: 250000, payment: 'contact', deposit_type: 'fixed', deposit_value: 0, deposit: 0, active: true, sort: 2, addons: [] },
];

const minutes = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m / 60} hr`);

/** A service as a post: the booking page, its photos, length and price ("Message to book" for Contact to book). */
function servicePost(svc: Service, bookLink: string, fmt: (n: number) => string): PostItem {
  const contact = svc.payment === 'contact';
  return {
    kind: 'service',
    name: svc.name,
    description: svc.description,
    price: contact ? null : svc.price > 0 ? `${svc.addons?.length ? 'From ' : ''}${fmt(svc.price)}` : null,
    detail: contact ? 'Message to book' : minutes(svc.duration_min),
    photos: svc.images ?? [],
    link: bookLink,
    contact,
    category: 'Services & bookings',
  };
}

export function ServicesAndHours() {
  const { s, live, h1Size, fmt, flash, saveBookings, storeUrl } = useStore();
  const [posting, setPosting] = useState<Service | null>(null);
  const canPost = canSharePictures();
  const [services, setServices] = useState<Service[] | null>(live ? null : DEMO_SERVICES);
  const [editing, setEditing] = useState<Service | 'new' | null>(null);
  const settings = s.bookings ?? defaultBookingSettings(s.country);
  const [draft, setDraft] = useState<BookingSettings>(settings);
  const [calendar, setCalendar] = useState('');

  useEffect(() => {
    if (live) api.services(s.token).then(r => setServices(r.services)).catch(e => flash(e instanceof Error ? e.message : 'Could not load services.'));
  }, [live, s.token, flash]);

  const save = async (patch: Partial<BookingSettings>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    const err = await saveBookings(next);
    if (err) flash(err);
  };
  const getCalendar = async () => {
    if (!live) return setCalendar('webcal://api.aquenora.com/bookings-calendar/demo.ics');
    try { setCalendar((await api.calendarLink(s.token)).webcal); } catch (e) { flash(e instanceof Error ? e.message : 'Could not make the link.'); }
  };

  if (editing) return <ServiceForm service={editing === 'new' ? null : editing} onDone={svc => {
    if (svc) setServices(list => { const l = list ?? []; return l.some(x => x.id === svc.id) ? l.map(x => (x.id === svc.id ? svc : x)) : [...l, svc]; });
    setEditing(null);
  }} onDelete={id => { setServices(l => (l ?? []).filter(x => x.id !== id)); setEditing(null); }} />;

  return (
    <div className="biz">
      <h1 className="h1" style={{ fontSize: h1Size }}>Services</h1>
      <label className="set-switch biz-switch">
        <span><b>Take bookings</b><small>Customers can book from your store and your booking link.</small></span>
        <input type="checkbox" role="switch" checked={draft.enabled} onChange={e => save({ enabled: e.target.checked })} />
        <span className="set-switch-ui" aria-hidden="true" />
      </label>

      <h2 className="biz-sec">Services</h2>
      <div className="biz-list">
        {services === null && <div className="biz-row static"><span className="biz-row-text"><small>Loading…</small></span></div>}
        {services?.length === 0 && <div className="biz-row static"><span className="biz-row-text"><b>No services yet</b><small>Add what customers can book, e.g. "Braids, 3 hours, ₦30,000".</small></span></div>}
        {services?.map(svc => (
          <div key={svc.id} className="biz-row-wrap">
          <button type="button" className="biz-row" onClick={() => setEditing(svc)}>
            <span className="biz-row-text">
              <b>{svc.name}{svc.active ? '' : ' (hidden)'}</b>
              <small>{svc.payment === 'contact' ? 'Contact to book' : <>{minutes(svc.duration_min)} · {svc.payment === 'full' ? 'pay in full online' : svc.payment === 'none' ? 'pay at the appointment' : `deposit ${fmt(svc.deposit)}`}</>}
                {svc.addons?.length ? ` · ${svc.addons.length} add-on${svc.addons.length === 1 ? '' : 's'}` : ''}{svc.images?.length ? ` · ${svc.images.length} photo${svc.images.length === 1 ? '' : 's'}` : ''}</small>
            </span>
            <b className="biz-price">{svc.payment === 'contact' && !svc.price ? 'Ask' : fmt(svc.price)}</b>
          </button>
          {canPost && svc.active && <button type="button" className="btn-sm btn-dark biz-post-btn" aria-label={`Make a post for ${svc.name}`} onClick={() => setPosting(svc)}>Make a post</button>}
          </div>
        ))}
      </div>
      <button type="button" className="btn-dark biz-wide" onClick={() => setEditing('new')}>+ Add a service</button>
      {posting && <MakePost item={servicePost(posting, bookingUrl(storeUrl), fmt)} onClose={() => setPosting(null)} />}

      <h2 className="biz-sec">Where and rules</h2>
      <div className="card biz-card">
        <div className="biz-field"><span>Where you work</span>
          <div className="biz-chips bk-where" role="radiogroup" aria-label="Where you work">
            {([['shop', 'At my place'], ['customer', "At the customer's"], ['both', 'Either']] as const).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={(draft.where ?? 'shop') === k} className={(draft.where ?? 'shop') === k ? 'on' : ''}
                onClick={() => { setDraft({ ...draft, where: k }); save({ where: k }); }}>{l}</button>
            ))}
          </div>
          {(draft.where ?? 'shop') !== 'shop' && <small className="biz-note">Customers enter their address when they book (cleaning, mobile spa, home visits).</small>}
        </div>
        <label className="biz-field"><span>{(draft.where ?? 'shop') === 'customer' ? 'Your business address (optional)' : 'Address (shown to customers who book)'}</span>
          <input className="field" value={draft.address} maxLength={300} placeholder="e.g. 14 Admiralty Way, Lekki, Lagos" onChange={e => setDraft({ ...draft, address: e.target.value })} onBlur={() => save({})} />
        </label>
        <label className="biz-field"><span>Booking phone / WhatsApp (for "Contact to book" services)</span>
          <input className="field" type="tel" value={draft.phone ?? ''} maxLength={30} placeholder="e.g. +234 801 234 5678" onChange={e => setDraft({ ...draft, phone: e.target.value })} onBlur={() => save({})} />
        </label>
        <label className="biz-field"><span>Booking email (optional)</span>
          <input className="field" type="email" value={draft.contact_email ?? ''} maxLength={200} placeholder="e.g. hello@glowbytolu.com" onChange={e => setDraft({ ...draft, contact_email: e.target.value })} onBlur={() => save({})} />
        </label>
        <div className="biz-two">
          <label className="biz-field"><span>Free changes until</span>
            <select className="field" value={draft.cancel_hours} onChange={e => save({ cancel_hours: Number(e.target.value) })}>
              {[2, 6, 12, 24, 48, 72].map(h => <option key={h} value={h}>{h} hours before</option>)}
            </select>
          </label>
          <label className="biz-field"><span>Break between bookings</span>
            <select className="field" value={draft.buffer_min} onChange={e => save({ buffer_min: Number(e.target.value) })}>
              {[0, 10, 15, 30, 45, 60].map(m => <option key={m} value={m}>{m ? `${m} min` : 'None'}</option>)}
            </select>
          </label>
        </div>
        <p className="biz-note">No-show protection: if a customer doesn't come, or cancels after this time, you keep their deposit.</p>
      </div>

      <h2 className="biz-sec">Your calendar</h2>
      <div className="card biz-card">
        <b>See bookings in Google or Apple Calendar</b>
        <p className="biz-note">New bookings appear in your phone's calendar by themselves.</p>
        {calendar ? (
          <>
            <a className="btn-dark biz-wide" href={calendar}>Add to my calendar</a>
            <p className="biz-note">On Google Calendar (computer): Other calendars → + → From URL, and paste: <span className="biz-link small">{calendar.replace(/^webcal:/, 'https:')}</span></p>
          </>
        ) : <button type="button" className="btn-sm pickup-edit" onClick={getCalendar}>Get my calendar link</button>}
      </div>
    </div>
  );
}

function ServiceForm({ service, onDone, onDelete }: { service: Service | null; onDone: (s: Service | null) => void; onDelete: (id: string) => void }) {
  const { s, live, h1Size, flash, country } = useStore();
  const sym = country.sym.trim();
  const [f, setF] = useState<ServiceInput>(service ?? { name: '', duration_min: 60, price: 0, payment: 'deposit', deposit_type: 'fixed', deposit_value: 0, active: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (p: ServiceInput) => { setF({ ...f, ...p }); setError(''); };

  const save = async () => {
    if (!f.name?.trim()) return setError('Name the service.');
    if (f.payment !== 'contact' && (!f.price || f.price <= 0)) return setError('Set the price.');
    if (f.payment === 'deposit' && !f.deposit_value) return setError('Set the deposit.');
    if (!f.duration_min || f.duration_min < 5) return setError('Set how long it takes (at least 5 minutes).');
    if (f.addons?.some(a => !a.name.trim())) return setError('Name each add-on, or remove the empty one.');
    setBusy(true);
    try {
      // Only what can be changed (an edited service also carries its id and worked-out deposit).
      const body: ServiceInput = {
        name: f.name.trim(), description: f.description?.trim() || null, duration_min: f.duration_min, price: f.price || 0,
        payment: f.payment, deposit_type: f.deposit_type, deposit_value: f.deposit_value, active: f.active, images: f.images ?? [],
        addons: (f.addons ?? []).map(a => ({ ...(a.id ? { id: a.id } : {}), name: a.name.trim(), price: a.price, duration_min: a.duration_min })),
      };
      let saved: Service;
      if (!live) {
        const price = f.price ?? 0;
        const deposit = f.payment === 'full' ? price : f.payment === 'none' || f.payment === 'contact' ? 0 : f.deposit_type === 'percent' ? Math.round(price * (f.deposit_value ?? 0) / 100) : (f.deposit_value ?? 0);
        saved = { ...(service ?? { id: 'd' + Date.now(), sort: 99 }), ...body, addons: (body.addons ?? []).map((a, i) => ({ ...a, id: a.id ?? `a${Date.now()}${i}` })), deposit } as Service;
      } else {
        saved = service ? (await api.updateService(s.token, service.id, body)).service : (await api.addService(s.token, body)).service;
      }
      flash(service ? 'Service saved' : 'Service added');
      onDone(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!service || !window.confirm(`Delete "${service.name}"? Bookings already made stay.`)) return;
    if (live) await api.deleteService(s.token, service.id).catch(() => {});
    onDelete(service.id);
  };

  return (
    <div className="biz">
      <button type="button" className="biz-back" onClick={() => onDone(null)}>‹ Services</button>
      <h1 className="h1" style={{ fontSize: h1Size }}>{service ? 'Edit service' : 'New service'}</h1>
      <div className="card biz-card">
        <label className="biz-field"><span>Name</span><input className="field" value={f.name ?? ''} maxLength={80} placeholder="e.g. Knotless braids" onChange={e => set({ name: e.target.value })} /></label>
        <label className="biz-field"><span>Short description</span><textarea className="field" rows={2} maxLength={600} value={f.description ?? ''} placeholder="e.g. Mid-back length, hair included. Come with clean hair." onChange={e => set({ description: e.target.value })} /></label>
        <div className="biz-field svc-photos">
          <PhotoStrip images={f.images ?? []} label="Photos (samples of your work, or this package's rate card)" crop={false} onChange={images => { set({ images }); return ''; }} />
        </div>
        <span className="biz-field"><span>How long it takes</span></span>
        <div className="biz-two">
          <label className="biz-field biz-unit"><input className="field" inputMode="decimal" aria-label="Hours" value={Math.floor((f.duration_min ?? 0) / 60) || ''} placeholder="0"
            onChange={e => {
              // "2.5" or "2,5" means 2 hours 30; a whole number keeps the minutes.
              const v = e.target.value.replace(',', '.').replace(/[^0-9.]/g, '');
              const h = Math.min(12, Number(v) || 0);
              set({ duration_min: v.includes('.') ? Math.round(h * 60) : h * 60 + (f.duration_min ?? 0) % 60 });
            }} /><span>hours</span></label>
          <label className="biz-field biz-unit"><input className="field" inputMode="numeric" aria-label="Minutes" value={(f.duration_min ?? 0) % 60 || ''} placeholder="0"
            onChange={e => set({ duration_min: Math.floor((f.duration_min ?? 0) / 60) * 60 + Math.min(59, Number(e.target.value.replace(/[^0-9]/g, '')) || 0) })} /><span>min</span></label>
        </div>
        <label className="biz-field"><span>{f.payment === 'contact' ? 'Price from (optional)' : 'Price'}{sym ? ` (${sym})` : ''}</span><input className="field" inputMode="numeric" value={f.price || ''} placeholder={f.payment === 'contact' ? 'Leave empty for "Ask for a price"' : ''} onChange={e => set({ price: Number(e.target.value.replace(/[^0-9]/g, '')) })} /></label>
        <span className="biz-field"><span>How customers book</span></span>
        <div className="biz-chips" role="group" aria-label="How customers book and pay">
          {([['deposit', 'Deposit online'], ['full', 'Full price online'], ['none', 'Pay at the appointment'], ['contact', 'Contact to book']] as const).map(([k, l]) => (
            <button type="button" key={k} aria-pressed={f.payment === k} className={'biz-chip' + (f.payment === k ? ' on' : '')} onClick={() => set({ payment: k })}>{l}</button>
          ))}
        </div>
        {f.payment === 'deposit' && (
          <div className="biz-two">
            <label className="biz-field"><span>Deposit</span><input className="field" inputMode="numeric" value={f.deposit_value || ''} onChange={e => set({ deposit_value: Number(e.target.value.replace(/[^0-9.]/g, '')) })} /></label>
            <label className="biz-field"><span>&nbsp;</span>
              <select className="field" value={f.deposit_type} onChange={e => set({ deposit_type: e.target.value as 'fixed' | 'percent' })}>
                <option value="fixed">amount</option><option value="percent">% of the price</option>
              </select>
            </label>
          </div>
        )}
        {f.payment === 'contact' ? (
          <p className="biz-note">For services you plan with the customer first, like bridal hair & makeup or events. Customers see it on your booking page with buttons to WhatsApp, call or email you{s.bookings?.phone || s.bookings?.contact_email ? '' : ' (add your booking contact at the bottom of Services)'}. When you've agreed, add it to your diary from Bookings → Add booking.</p>
        ) : (
          <p className="biz-note">{f.payment === 'none' ? 'Customers can still choose to pay in full online.' : f.payment === 'deposit' ? 'Customers can pay the rest online before the visit, or at the appointment.' : 'Customers pay everything when they book.'} AQUENORA's 3% fee is added on top for the customer; {country.id === 'DI' ? "Stripe's card fee comes out of your share." : 'you get your full price.'}</p>
        )}
        {f.payment !== 'contact' && <AddonsEditor addons={f.addons ?? []} sym={sym} onChange={addons => set({ addons })} />}
        <label className="set-switch biz-switch">
          <span><b>Show on my booking page</b></span>
          <input type="checkbox" role="switch" checked={f.active !== false} onChange={e => set({ active: e.target.checked })} />
          <span className="set-switch-ui" aria-hidden="true" />
        </label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button type="button" className="btn-dark biz-wide" disabled={busy} onClick={save}>{busy ? 'Saving…' : service ? 'Save' : 'Add service'}</button>
        {service && <button type="button" className="link-btn biz-more" onClick={remove}>Delete this service</button>}
      </div>
    </div>
  );
}

type AddonDraft = NonNullable<ServiceInput['addons']>[number];

/** Extras customers can tick: each adds to the price and the time (e.g. Hollywood waves, +₦10,000, +45 min). */
function AddonsEditor({ addons, sym, onChange }: { addons: AddonDraft[]; sym: string; onChange: (a: AddonDraft[]) => void }) {
  const edit = (i: number, p: Partial<AddonDraft>) => onChange(addons.map((a, j) => (j === i ? { ...a, ...p } : a)));
  return (
    <div className="biz-addons">
      <span className="biz-field"><span>Add-ons (optional)</span></span>
      <p className="biz-note biz-note-top">Extras customers can add when they book. The price and the time are added on.</p>
      {addons.map((a, i) => (
        <div className="biz-addon" key={a.id ?? i}>
          <input className="field" aria-label="Add-on name" placeholder="e.g. Hollywood waves" maxLength={60} value={a.name} onChange={e => edit(i, { name: e.target.value })} />
          <div className="biz-addon-row">
            <label className="biz-unit"><span>+{sym}</span><input className="field" inputMode="numeric" aria-label="Extra price" placeholder="0" value={a.price || ''} onChange={e => edit(i, { price: Number(e.target.value.replace(/[^0-9]/g, '')) })} /></label>
            <label className="biz-unit"><span>+</span><input className="field" inputMode="numeric" aria-label="Extra minutes" placeholder="0" value={a.duration_min || ''} onChange={e => edit(i, { duration_min: Math.min(480, Number(e.target.value.replace(/[^0-9]/g, '')) || 0) })} /><span>min</span></label>
            <button type="button" className="biz-addon-x" aria-label={`Remove ${a.name || 'add-on'}`} onClick={() => onChange(addons.filter((_, j) => j !== i))}>×</button>
          </div>
        </div>
      ))}
      {addons.length < 15 && <button type="button" className="biz-add-addon" onClick={() => onChange([...addons, { name: '', price: 0, duration_min: 0 }])}>+ Add an add-on</button>}
    </div>
  );
}

const DEFAULT_EMAIL: BookingEmail = {
  subject: 'Your appointment with {shop} is booked',
  message: "Hi {customer},\n\nThank you for booking {service} with {shop}. We're looking forward to seeing you on {date} at {time}.\n\nIf anything changes, you can change or cancel your booking with the link below.",
};
const WORDS = ['customer', 'service', 'date', 'time', 'location', 'total', 'paid', 'owed', 'shop'];

export function BookingEmailEditor() {
  const { s, h1Size, flash, saveBookingEmail, shopNameShown } = useStore();
  const [e, setE] = useState<BookingEmail>(s.bookingEmail ?? DEFAULT_EMAIL);
  const [focus, setFocus] = useState<'subject' | 'message'>('message');
  const [preview, setPreview] = useState(false);
  const add = (w: string) => setE(x => ({ ...x, [focus]: `${x[focus]}${x[focus].endsWith(' ') || !x[focus] ? '' : ' '}{${w}}` }));
  const sample: Record<string, string> = { customer: 'Chioma', service: 'Bridal trial makeup', date: 'Sat, 28 Nov', time: '11:30', location: s.bookings?.address || '14 Admiralty Way, Lekki', total: '₦45,000', paid: '₦10,000', owed: '₦35,000', shop: shopNameShown };
  const fill = (t: string) => t.replace(/\{(\w+)\}/g, (a, k: string) => sample[k] ?? a);
  const save = async (value: BookingEmail | null) => {
    const err = await saveBookingEmail(value);
    flash(err || (value ? 'Saved. New bookings get this email.' : 'Back to AQUENORA\'s email'));
    if (!value) setE(DEFAULT_EMAIL);
  };
  return (
    <div className="biz">
      <h1 className="h1" style={{ fontSize: h1Size }}>Booking emails</h1>
      <div className="card biz-card">
        <b>"Appointment booked" email</b>
        <p className="biz-note">Sent the moment someone books. Write it your way. Tap a word to add it.</p>
        <label className="biz-field"><span>Subject</span><input className="field" value={e.subject} maxLength={150} onFocus={() => setFocus('subject')} onChange={ev => setE({ ...e, subject: ev.target.value })} /></label>
        <label className="biz-field"><span>Message</span><textarea className="field" rows={7} maxLength={3000} value={e.message} onFocus={() => setFocus('message')} onChange={ev => setE({ ...e, message: ev.target.value })} /></label>
        <div className="biz-chips">{WORDS.map(w => <button type="button" key={w} className="biz-chip word" onClick={() => add(w)}>+ {w}</button>)}</div>
        <p className="biz-note">Always added underneath: where, when, the total, what's paid and what's left to pay, plus buttons to change the booking and add it to their calendar.</p>
        {preview && (
          <div className="biz-preview">
            <b>{fill(e.subject)}</b>
            <p>{fill(e.message)}</p>
          </div>
        )}
        <div className="biz-btns">
          <button type="button" className="btn-sm pickup-edit" onClick={() => setPreview(v => !v)}>{preview ? 'Hide preview' : 'Preview'}</button>
          <button type="button" className="btn-dark" onClick={() => save(e)}>Save</button>
        </div>
        {s.bookingEmail && <button type="button" className="link-btn biz-more" onClick={() => save(null)}>Use AQUENORA's email instead</button>}
      </div>
      <div className="card biz-card">
        <b>Also sent by themselves</b>
        <p className="biz-note">Reminders the day before and 2 hours before · a message when a booking is changed or cancelled · receipts for payments and tips.</p>
      </div>
    </div>
  );
}

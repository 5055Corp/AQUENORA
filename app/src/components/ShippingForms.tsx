// Business → Shipping forms: how the printable shipping form looks (carrier layout, paper size,
// which details to include, logo, a note) and whether each new order has its PDF one tap away.
import { useState } from 'react';
import type { Order } from '../data';
import { DEFAULT_FORM, FORM_LAYOUTS, homeCountry, type FormLayout, type ShippingForm } from '../shipping';
import { buildShipmentPdf, deliverPdf } from '../shipmentPdf';
import { WORLD_BY_CODE } from '../countries';
import { useStore } from '../store';

const FIELDS: [keyof ShippingForm['fields'], string, string][] = [
  ['values', 'Prices and declared value', 'Needed for customs when shipping abroad'],
  ['phone', 'Phone numbers', 'Yours and the buyer’s'],
  ['email', 'Email addresses', ''],
  ['dropoff', 'Drop-off blanks', 'Weight, size and tracking number to fill in'],
  ['signature', 'Signature line', ''],
];

const SAMPLE: Order = {
  id: '1044', name: 'Amara Diallo', place: 'Toronto, Canada', item: 'Indigo adire kimono', usd: 0, status: 'new',
  phone: '+1 416 555 0199', email: 'amara@example.ca',
  address: { address: '200 Bay Street, Apt 1203', city: 'Toronto', region: 'Ontario', postal_code: 'M5J 2J2', country: 'CA' },
  shipping: { carrier: 'dhl', name: 'DHL Express Worldwide', price: 45000, days: '3-5 working days' },
  items: [{ title: 'Indigo adire kimono', quantity: 1, unit_price: 28000 }, { title: 'Adire tote bag', quantity: 2, unit_price: 12500 }],
} as Order;

export function ShippingForms() {
  const { shipping, saveShipping, s, country, design, h1Size, flash } = useStore();
  const [form, setForm] = useState<ShippingForm>(shipping.form ?? DEFAULT_FORM);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(form) !== JSON.stringify(shipping.form ?? DEFAULT_FORM);
  const set = (patch: Partial<ShippingForm>) => setForm(f => ({ ...f, ...patch }));
  const look = FORM_LAYOUTS[form.layout];
  const home = homeCountry(s.country, shipping) ?? 'NG';

  const save = async () => {
    setBusy(true);
    const err = await saveShipping({ ...shipping, form });
    setBusy(false);
    flash(err || 'Shipping form saved');
  };
  const sample = async () => {
    const doc = await buildShipmentPdf({
      order: SAMPLE, form, from: shipping.from, homeCode: home,
      currency: country.id === 'DI' ? 'USD' : WORLD_BY_CODE.get(country.id)?.currency ?? 'NGN',
      shop: { name: s.shopName, email: s.email, logo: design.logo ?? null }, fallbackAmount: 0,
    });
    await deliverPdf(doc, `${s.shopName || 'shop'} sample shipping form.pdf`);
  };

  return (
    <>
      <h1 className="h1" style={{ fontSize: h1Size }}>Shipping forms</h1>
      <p className="biz-note">The form you print or send to your courier with each order. Open it from any order: Orders → Shipping form.</p>

      <div className={'sf-prev ' + form.paper} aria-hidden="true">
        <div className="sf-prev-band" style={{ background: look.band, color: look.ink }}>{form.layout === 'plain' ? 'Shipment' : look.name}<small>Order #1044</small></div>
        <div className="sf-prev-body">
          {form.logo && design.logo ? <img src={design.logo} alt="" /> : <b>{s.shopName}</b>}
          <i /><i /><i className="short" />
          {form.note && <em>{form.note}</em>}
        </div>
      </div>

      <h2 className="biz-sec">Layout</h2>
      <div className="biz-chips sf-chips" role="radiogroup" aria-label="Layout">
        {(Object.keys(FORM_LAYOUTS) as FormLayout[]).map(k => (
          <button key={k} type="button" role="radio" aria-checked={form.layout === k} className={form.layout === k ? 'on' : ''} onClick={() => set({ layout: k })}>
            <span className="sf-dot" style={{ background: FORM_LAYOUTS[k].band }} />{FORM_LAYOUTS[k].name}
          </button>
        ))}
      </div>

      <h2 className="biz-sec">Paper</h2>
      <div className="biz-chips sf-chips" role="radiogroup" aria-label="Paper">
        {([['a4', 'A4 page'], ['label', '4×6 label']] as const).map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={form.paper === k} className={form.paper === k ? 'on' : ''} onClick={() => set({ paper: k })}>{l}</button>
        ))}
      </div>

      <h2 className="biz-sec">Include</h2>
      <div className="card biz-card sf-fields">
        {FIELDS.map(([k, t, sub]) => (
          <label key={k} className="sf-field">
            <span><b>{t}</b>{sub && <small>{sub}</small>}</span>
            <input type="checkbox" role="switch" className="biz-mini" checked={form.fields[k]} onChange={e => set({ fields: { ...form.fields, [k]: e.target.checked } })} />
          </label>
        ))}
        <label className="sf-field">
          <span><b>Your logo</b><small>{design.logo ? 'From Store design' : 'Add one in Business → Store design'}</small></span>
          <input type="checkbox" role="switch" className="biz-mini" checked={form.logo} onChange={e => set({ logo: e.target.checked })} />
        </label>
      </div>

      <label className="ob-label sf-note">Note at the bottom <span className="pe-opt">(optional)</span>
        <input className="field sf-note-input" maxLength={200} value={form.note} placeholder="e.g. Fragile, handle with care" onChange={e => set({ note: e.target.value })} />
      </label>

      <div className="card biz-card sf-fields">
        <label className="sf-field">
          <span><b>PDF ready on new orders</b><small>Each new order gets a “Shipping form PDF” button: one tap to save, share or print it.</small></span>
          <input type="checkbox" role="switch" className="biz-mini" checked={form.ready} onChange={e => set({ ready: e.target.checked })} />
        </label>
      </div>

      <div className="sf-actions">
        <button type="button" className="btn-sm pickup-edit" onClick={sample}>See a sample PDF</button>
        <button type="button" className="btn-dark" disabled={busy || !dirty} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </>
  );
}

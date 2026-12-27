import { useState } from 'react';
import { CONTINENTS, WORLD, WORLD_BY_CODE } from '../countries';
import { CARRIERS, CONTINENT_LIST, newOptionId, ratesText, SUGGESTED_NAME, type Carrier, type RateBand, type ShipFrom, type Shipping, type ShippingOption } from '../shipping';
import { useStore } from '../store';
import { ParcelPicker } from './ParcelPicker';

const COUNTRY_OPTIONS = [...WORLD].sort((a, b) => a.name.localeCompare(b.name));

/** Seller settings: ship-from address (printed on shipment forms) and delivery options with flat rates. */
export function ShippingSettings() {
  const { shipping, saveShipping, s, country, fmt } = useStore();
  const [draft, setDraft] = useState<Shipping>(shipping);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const saved = JSON.stringify(shipping);
  const [shown, setShown] = useState(saved);
  if (shown !== saved) {
    setShown(saved);
    setDraft(shipping);
  }
  const dirty = JSON.stringify(draft) !== saved;
  const homeId = country.id === 'DI' ? draft.from?.country ?? '' : country.id;
  const homeName = WORLD_BY_CODE.get(homeId)?.name ?? 'your country';

  const from: ShipFrom = draft.from ?? { name: s.shopName, address: '', city: '', region: '', postal_code: '', country: country.id === 'DI' ? '' : country.id, phone: '' };
  const setFrom = (patch: Partial<ShipFrom>) => { setDraft(d => ({ ...d, from: { ...from, ...patch } })); setError(''); };
  const setOption = (id: string, patch: Partial<ShippingOption>) => {
    setDraft(d => ({ ...d, options: d.options.map(o => (o.id === id ? { ...o, ...patch } : o)) }));
    setError('');
  };
  const addOption = (carrier: Carrier, agent = false) => {
    const international = carrier !== 'local';
    setDraft(d => ({
      ...d,
      options: [...d.options, {
        id: newOptionId(), carrier, name: agent ? 'DHL Express (through my agent)' : SUGGESTED_NAME[carrier], price: 0,
        days: international ? '3-5 working days' : '1-3 days',
        zone: international ? 'international' : 'domestic',
        continents: international ? ['EU', 'NA'] : [],
        // Your agent's rate card: a price for each weight.
        ...(agent ? { rates: [{ up_to_kg: 0.5, price: 0 }, { up_to_kg: 1, price: 0 }, { up_to_kg: 2, price: 0 }], extra_per_kg: null } : {}),
      }],
    }));
  };
  const removeOption = (id: string) => setDraft(d => ({ ...d, options: d.options.filter(o => o.id !== id) }));

  const save = async () => {
    const byWeight = draft.options.filter(o => o.rates?.length);
    if (byWeight.length && !draft.parcel) { setError('Set your usual parcel first, so prices by weight work for every product.'); return; }
    if (byWeight.some(o => o.rates!.some(b => !(b.up_to_kg > 0) || !(b.price > 0)))) { setError("Enter a weight and your agent's price on every line."); return; }
    if (byWeight.some(o => o.rates!.some((b, i, all) => i > 0 && b.up_to_kg <= all[i - 1].up_to_kg))) { setError('List the weights from lightest to heaviest, each one only once.'); return; }
    const fromFilled = from.address.trim() || from.city.trim() || from.phone.trim();
    if (fromFilled && !from.country) { setError('Choose the country you ship from.'); return; }
    if (draft.live?.enabled && (!from.address.trim() || !from.city.trim() || !from.phone.trim())) { setError('Add your ship-from address, city and phone, so couriers know where to pick up.'); return; }
    if (draft.live?.enabled && !draft.parcel) { setError('Set your usual parcel first, so couriers can price your orders.'); return; }
    const msg = await saveShipping({ ...draft, from: fromFilled && from.country ? from : draft.from });
    setError(msg);
    if (!msg) setOpen(false);
  };

  const intl = shipping.options.filter(o => o.zone === 'international').length;
  const summary = shipping.options.length || shipping.live?.enabled
    ? [shipping.live?.enabled ? 'Live courier prices on' : '', shipping.options.length ? `${shipping.options.length} delivery option${shipping.options.length > 1 ? 's' : ''}${intl ? `, ${intl} international` : ''}` : ''].filter(Boolean).join(', ') + '.'
    : 'Add DHL, FedEx, UPS or your own courier with your flat rates. Buyers abroad choose one at checkout.';

  return (
    <section className="card pickup-card" aria-labelledby="ship-title">
      <div className="pickup-head">
        <div>
          <h2 id="ship-title" className="card-title">Delivery & shipping</h2>
          <p className="pickup-sub">{summary}</p>
        </div>
        <button type="button" className="btn-sm pickup-edit" aria-expanded={open} onClick={() => setOpen(o => !o)}>
          {open ? 'Close' : shipping.options.length ? 'Edit' : 'Set up'}
        </button>
      </div>

      {open && (
        <div className="pickup-form">
          <fieldset className="ship-set">
            <legend className="ob-label">Ship from</legend>
            <p className="pickup-sub">Printed on shipment forms as the sender. Buyers don't see it.</p>
            <div className="ship-grid">
              <label className="ob-label">Sender name
                <input className="field pickup-input" value={from.name} maxLength={100} onChange={e => setFrom({ name: e.target.value })} />
              </label>
              <label className="ob-label">Phone
                <input className="field pickup-input" type="tel" value={from.phone} maxLength={30} placeholder="+234 801 234 5678" onChange={e => setFrom({ phone: e.target.value })} />
              </label>
              <label className="ob-label ship-wide">Address
                <input className="field pickup-input" value={from.address} maxLength={200} placeholder="12 Admiralty Way, Lekki Phase 1" onChange={e => setFrom({ address: e.target.value })} />
              </label>
              <label className="ob-label">City
                <input className="field pickup-input" value={from.city} maxLength={80} onChange={e => setFrom({ city: e.target.value })} />
              </label>
              <label className="ob-label">State / region
                <input className="field pickup-input" value={from.region} maxLength={80} onChange={e => setFrom({ region: e.target.value })} />
              </label>
              <label className="ob-label">Postcode
                <input className="field pickup-input" value={from.postal_code} maxLength={20} onChange={e => setFrom({ postal_code: e.target.value })} />
              </label>
              <label className="ob-label">Country
                <select className="field pickup-input" value={from.country} onChange={e => setFrom({ country: e.target.value })}>
                  <option value="">Choose…</option>
                  {COUNTRY_OPTIONS.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
                </select>
              </label>
            </div>
          </fieldset>

          <div className="ship-set ship-cutoff">
            <label className="ship-cutoff-row">
              <input type="checkbox" checked={!!draft.cutoff} onChange={e => setDraft(d => ({ ...d, cutoff: e.target.checked ? '14:00' : null }))} />
              <span><b>Same-day cut-off</b><small>For food and fresh items: orders after this time are prepared the next day. Buyers see how long is left.</small></span>
            </label>
            {draft.cutoff && (
              <label className="ship-cutoff-time">Same-day orders until
                <input type="time" className="field" value={draft.cutoff} onChange={e => e.target.value && setDraft(d => ({ ...d, cutoff: e.target.value }))} />
              </label>
            )}
          </div>

          <div className="ship-set">
            <ParcelPicker
              label="Your usual parcel"
              value={draft.parcel ?? null}
              onChange={parcel => { setDraft(d => ({ ...d, parcel })); setError(''); }}
            />
            <p className="pickup-sub">The box most of your orders go out in, with its weight once packed. Couriers need this to quote live delivery prices. Products can have their own.</p>
          </div>

          {homeId === 'NG' && (
            <div className="ship-set ship-cutoff">
              <label className="ship-cutoff-row">
                <input type="checkbox" checked={!!draft.live?.enabled} onChange={e => { setDraft(d => ({ ...d, live: e.target.checked ? { enabled: true } : null })); setError(''); }} />
                <span>
                  <b>Live courier prices</b>
                  <small>Buyers see real prices from couriers like GIG and DHL for their address, next to your own options below. They pay delivery with the order, and you tap "Book pickup" to have the courier collect from your ship-from address. Tracking updates by itself.</small>
                </span>
              </label>
            </div>
          )}

          <div className="ship-set">
            <div className="ob-label">Delivery options</div>
            {draft.options.length === 0 && (
              <p className="pickup-sub">
                No options yet: buyers in {homeName} can still order, and you arrange delivery with them. Add an international option to sell abroad.
              </p>
            )}
            {draft.options.map(o => (
              <div key={o.id} className="ship-opt">
                <div className="ship-grid">
                  <label className="ob-label">Carrier
                    <select className="field pickup-input" value={o.carrier}
                      onChange={e => {
                        const carrier = e.target.value as Carrier;
                        setOption(o.id, { carrier, name: !o.name || o.name === SUGGESTED_NAME[o.carrier] ? SUGGESTED_NAME[carrier] : o.name });
                      }}>
                      {(Object.keys(CARRIERS) as Carrier[]).map(c => <option key={c} value={c}>{CARRIERS[c]}</option>)}
                    </select>
                  </label>
                  <label className="ob-label">Name buyers see
                    <input className="field pickup-input" value={o.name} maxLength={60} onChange={e => setOption(o.id, { name: e.target.value })} />
                  </label>
                  {!o.rates?.length && (
                    <label className="ob-label">Your flat rate ({country.sym.trim()})
                      <input className="field pickup-input" inputMode="decimal" value={o.price ? String(o.price) : ''} placeholder="0 = free"
                        onChange={e => setOption(o.id, { price: Math.max(0, Number(e.target.value.replace(/[^0-9.]/g, '')) || 0) })} />
                    </label>
                  )}
                  <label className="ob-label">Delivery time
                    <input className="field pickup-input" value={o.days} maxLength={40} placeholder="3-5 working days" onChange={e => setOption(o.id, { days: e.target.value })} />
                  </label>
                </div>
                <div className="ship-zone" role="radiogroup" aria-label={`How ${o.name || 'this option'} is priced`}>
                  <label><input type="radio" checked={!o.rates?.length} onChange={() => setOption(o.id, { rates: undefined, extra_per_kg: undefined })} /> One price</label>
                  <label><input type="radio" checked={!!o.rates?.length} onChange={() => setOption(o.id, { rates: o.rates?.length ? o.rates : [{ up_to_kg: 1, price: o.price }], extra_per_kg: null })} /> By weight (my agent's rates)</label>
                </div>
                {!!o.rates?.length && <WeightRates option={o} sym={country.sym.trim()} onChange={patch => setOption(o.id, patch)} />}
                <div className="ship-zone" role="radiogroup" aria-label={`Where ${o.name || 'this option'} delivers`}>
                  <label><input type="radio" checked={o.zone === 'domestic'} onChange={() => setOption(o.id, { zone: 'domestic', continents: [] })} /> Within {homeName}</label>
                  <label><input type="radio" checked={o.zone === 'international'} onChange={() => setOption(o.id, { zone: 'international', continents: o.continents.length ? o.continents : ['EU', 'NA'] })} /> Abroad</label>
                </div>
                {o.zone === 'international' && (
                  <div className="ship-conts" role="group" aria-label="Ships to">
                    {CONTINENT_LIST.map(c => (
                      <label key={c} className="ship-chip" data-on={o.continents.includes(c)}>
                        <input type="checkbox" checked={o.continents.includes(c)}
                          onChange={e => setOption(o.id, { continents: e.target.checked ? [...o.continents, c] : o.continents.filter(x => x !== c) })} />
                        {CONTINENTS[c]}
                      </label>
                    ))}
                  </div>
                )}
                <div className="ship-opt-foot">
                  <span>{o.rates?.length ? `Buyers pay by the weight of their order: ${ratesText(o, fmt)}` : `Buyers pay ${o.price ? fmt(o.price) : 'nothing'} for delivery`}</span>
                  <button type="button" className="ship-remove" onClick={() => removeOption(o.id)}>Remove</button>
                </div>
              </div>
            ))}
            <div className="ship-add" role="group" aria-label="Add a delivery option">
              <span>Add:</span>
              <button type="button" className="ship-chip ship-add-btn" disabled={draft.options.length >= 20} onClick={() => addOption('dhl', true)}>
                + My shipping agent's rates
              </button>
              {(['dhl', 'fedex', 'ups', 'aramex', 'local', 'other'] as Carrier[]).map(c => (
                <button key={c} type="button" className="ship-chip ship-add-btn" disabled={draft.options.length >= 20} onClick={() => addOption(c)}>
                  + {c === 'local' ? 'Local courier' : CARRIERS[c]}
                </button>
              ))}
            </div>
          </div>

          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="pickup-actions">
            <button type="button" className="btn-dark btn-sm" disabled={s.busy || !dirty} onClick={save}>
              {s.busy ? 'Saving…' : 'Save delivery options'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** An agent's rate card: the price for orders up to each weight, then an optional price per extra kg. */
function WeightRates({ option, sym, onChange }: { option: ShippingOption; sym: string; onChange: (p: Partial<ShippingOption>) => void }) {
  const rates = option.rates ?? [];
  const num = (v: string) => Math.max(0, Number(v.replace(/[^0-9.]/g, '')) || 0);
  const setBand = (i: number, patch: Partial<RateBand>) => onChange({ rates: rates.map((b, j) => (j === i ? { ...b, ...patch } : b)) });
  const last = rates[rates.length - 1];
  return (
    <div className="ship-rates" role="group" aria-label="Prices by weight">
      <p className="pickup-sub">Copy your agent's prices. We add up the weight of each order (from your products' parcels) and charge the matching price.</p>
      {rates.map((b, i) => (
        <div key={i} className="ship-rate">
          <label className="ob-label">Up to (kg)
            <input className="field pickup-input" inputMode="decimal" value={b.up_to_kg || ''} onChange={e => setBand(i, { up_to_kg: num(e.target.value) })} />
          </label>
          <label className="ob-label">Price ({sym})
            <input className="field pickup-input" inputMode="decimal" value={b.price || ''} onChange={e => setBand(i, { price: num(e.target.value) })} />
          </label>
          <button type="button" className="ship-remove" disabled={rates.length <= 1} aria-label={`Remove up to ${b.up_to_kg} kg`} onClick={() => onChange({ rates: rates.filter((_, j) => j !== i) })}>Remove</button>
        </div>
      ))}
      <button type="button" className="link-btn" disabled={rates.length >= 20}
        onClick={() => onChange({ rates: [...rates, { up_to_kg: last ? Math.round((last.up_to_kg + (last.up_to_kg < 1 ? 0.5 : 1)) * 10) / 10 : 1, price: 0 }] })}>
        + Add a weight
      </button>
      <label className="ob-label ship-rate-extra">Heavier than {last?.up_to_kg || '…'} kg: extra per kg ({sym}) <span className="pe-opt">(empty = I don't take heavier orders)</span>
        <input className="field pickup-input" inputMode="decimal" value={option.extra_per_kg != null ? String(option.extra_per_kg) : ''}
          onChange={e => onChange({ extra_per_kg: e.target.value.trim() === '' ? null : num(e.target.value) })} />
      </label>
    </div>
  );
}

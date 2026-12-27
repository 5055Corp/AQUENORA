import { useState } from 'react';
import { useStore } from '../store';
import { DeleteAccount } from './DeleteAccount';
import { VerifyStatus } from './Verify';
import { goToSide } from '../side';
import { CityPicker } from './CityPicker';
import { placeText } from '../cities';

const SITE = 'https://app.aquenora.com';

/** Account settings: who's logged in, help links, and (at the very bottom) deleting the account. */
export function Settings() {
  const { s, h1Size, shopNameShown, storeUrl, live, logOut, deleteAccount, setListed, setWeeklyReport, setLowStockEmail, setGoogle } = useStore();
  const [deleting, setDeleting] = useState(false);

  return (
    <>
      <div className="home-head">
        <h1 className="h1" style={{ fontSize: h1Size }}>Settings</h1>
      </div>

      <section className="card money-card" aria-labelledby="set-account">
        <h2 id="set-account" className="card-title">Account</h2>
        <dl className="set-list">
          <div className="set-row"><dt>Shop</dt><dd>{shopNameShown}</dd></div>
          <LocationRow />
          <div className="set-row"><dt>Store link</dt><dd>{storeUrl.replace(/^https?:\/\//, '')}</dd></div>
          {s.email && <div className="set-row"><dt>Email</dt><dd>{s.email}</dd></div>}
          {s.staffName && <div className="set-row"><dt>You</dt><dd>{s.staffName} · team login</dd></div>}
        </dl>
        {live && (
          <div className="ob-actions">
            <button type="button" className="btn-sm pickup-edit" onClick={() => logOut()}>Log out</button>
          </div>
        )}
      </section>

      {!s.staffName && (live || s.verification !== 'verified') && (
        <section className="card money-card" aria-labelledby="set-verify">
          <h2 id="set-verify" className="card-title">Verification</h2>
          <VerifyStatus />
        </section>
      )}

      <section className="card money-card" aria-labelledby="set-shop">
        <h2 id="set-shop" className="card-title">AQUENORA shopping</h2>
        <label className="set-switch">
          <span>
            <b>Show my store in AQUENORA search</b>
            <small>Shoppers can find your products when they search the AQUENORA app. Only products with a photo and in stock are shown.</small>
          </span>
          <input type="checkbox" role="switch" checked={s.listed} onChange={e => setListed(e.target.checked)} />
          <span className="set-switch-ui" aria-hidden="true" />
        </label>
        <label className="set-switch">
          <span>
            <b>Show my products on Google Shopping</b>
            <small>{s.listed
              ? 'Free listings on Google: shoppers searching Google can find your products and open them in your store. Only products with a photo and in stock are sent. Changes can take a day to show.'
              : 'Turn on "Show my store in AQUENORA search" first. Google gets the same products shoppers see on AQUENORA.'}</small>
          </span>
          <input type="checkbox" role="switch" checked={s.google && s.listed} disabled={!s.listed} onChange={e => setGoogle(e.target.checked)} />
          <span className="set-switch-ui" aria-hidden="true" />
        </label>
        <nav className="set-links">
          <button type="button" className="set-link-btn" onClick={() => goToSide('shop')}>Switch to shopping<span>›</span></button>
        </nav>
      </section>

      {!s.staffName && (
        <section className="card money-card" aria-labelledby="set-emails">
          <h2 id="set-emails" className="card-title">Emails from AQUENORA</h2>
          <label className="set-switch">
            <span>
              <b>Weekly shop report</b>
              <small>Every Monday morning: last week's visits, orders, best sellers and one tip for your shop.</small>
            </span>
            <input type="checkbox" role="switch" checked={s.weeklyReport} onChange={e => setWeeklyReport(e.target.checked)} />
            <span className="set-switch-ui" aria-hidden="true" />
          </label>
          <label className="set-switch">
            <span>
              <b>Running low emails</b>
              <small>When a product gets down to its "Warn me at" number (3 unless you change it on the product). iPhone notifications still come.</small>
            </span>
            <input type="checkbox" role="switch" checked={s.lowStockEmail} onChange={e => setLowStockEmail(e.target.checked)} />
            <span className="set-switch-ui" aria-hidden="true" />
          </label>
        </section>
      )}

      <ReturnsPolicy />

      <section className="card money-card" aria-labelledby="set-help">
        <h2 id="set-help" className="card-title">Help</h2>
        <nav className="set-links">
          <a href={`${SITE}/help`} target="_blank" rel="noopener">Help centre<span>›</span></a>
          <a href={`${SITE}/support`} target="_blank" rel="noopener">Support and contact<span>›</span></a>
          <a href={`${SITE}/seller-agreement`} target="_blank" rel="noopener">Seller agreement<span>›</span></a>
          <a href={`${SITE}/privacy`} target="_blank" rel="noopener">Privacy policy<span>›</span></a>
        </nav>
      </section>

      {live && !s.staffName && (
        <section className="card money-card danger-card" aria-labelledby="set-danger">
          <h2 id="set-danger" className="card-title">Delete account</h2>
          <p>Permanently delete your AQUENORA account and take your store offline. This can't be undone.</p>
          <div className="ob-actions">
            <button type="button" className="btn-sm del-open" onClick={() => setDeleting(true)}>Delete account…</button>
          </div>
        </section>
      )}

      {deleting && <DeleteAccount storeUrl={storeUrl} onDelete={deleteAccount} onClose={() => setDeleting(false)} />}
    </>
  );
}

/** Settings → Location: "Ibadan, Nigeria", with Change to pick another city. */
function LocationRow() {
  const { s, country, saveCity, flash } = useStore();
  const [editing, setEditing] = useState(false);
  const [city, setCity] = useState(s.city);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const err = await saveCity(city.trim());
    setBusy(false);
    if (err) return flash(err);
    flash(city.trim() ? `Location saved: ${placeText(city.trim(), country.id === 'DI' ? '' : country.name)}` : 'Location removed');
    setEditing(false);
  };
  return (
    <div className="set-row set-loc">
      <dt>Location</dt>
      <dd>
        {!editing ? (
          <span className="set-loc-line">
            <span>{s.city ? `📍 ${placeText(s.city, country.id === 'DI' ? '' : country.name)}` : <i className="set-loc-none">Add your city</i>}</span>
            <button type="button" className="btn-sm pickup-edit" onClick={() => { setCity(s.city); setEditing(true); }}>{s.city ? 'Change' : 'Add'}</button>
          </span>
        ) : (
          <div className="set-loc-edit">
            <CityPicker country={s.country} value={city} onChange={setCity} label={`City or town in ${country.id === 'DI' ? 'your country' : country.name}`} />
            <div className="ob-actions">
              <button type="button" className="btn-sm pickup-edit" onClick={() => setEditing(false)}>Cancel</button>
              <button type="button" className="btn-dark btn-sm" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        )}
      </dd>
    </div>
  );
}

/** Settings → Returns and refunds: the shop's own rules, shown on its store (Google Shopping asks for one). */
function ReturnsPolicy() {
  const { s, saveReturnsPolicy, flash } = useStore();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(s.returnsPolicy);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    setBusy(true);
    const err = await saveReturnsPolicy(text);
    setBusy(false);
    if (err) return setError(err);
    flash(text.trim() ? 'Returns policy saved' : 'Using AQUENORA\'s standard returns text');
    setEditing(false);
  };
  return (
    <section className="card money-card" aria-labelledby="set-returns">
      <h2 id="set-returns" className="card-title">Returns and refunds</h2>
      {!editing ? (
        <>
          <p className="set-returns-text">{s.returnsPolicy || 'Not set yet. Your store shows AQUENORA\'s standard text: buyers report a problem from their tracking page and you reply within 2 working days.'}</p>
          <div className="ob-actions">
            <button type="button" className="btn-sm pickup-edit" onClick={() => { setText(s.returnsPolicy); setError(''); setEditing(true); }}>{s.returnsPolicy ? 'Edit' : 'Write your policy'}</button>
          </div>
        </>
      ) : (
        <>
          <label className="set-returns-edit">
            <span>Say which items buyers can return, how many days they have, who pays for return delivery and how you refund. Shown on your store under Returns.</span>
            <textarea rows={6} maxLength={1500} value={text} onChange={e => setText(e.target.value)}
              placeholder="e.g. Unworn items can be returned within 7 days of delivery. Buyers pay return delivery. Custom-made and sale items can't be returned. Refunds are sent within 3 working days of getting the item back." />
          </label>
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="ob-actions">
            <button type="button" className="btn-sm pickup-edit" onClick={() => setEditing(false)}>Cancel</button>
            <button type="button" className="btn-dark btn-sm" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
          </div>
        </>
      )}
    </section>
  );
}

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
  const { s, h1Size, shopNameShown, storeUrl, live, logOut, deleteAccount, setListed, setWeeklyReport } = useStore();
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
        </section>
      )}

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

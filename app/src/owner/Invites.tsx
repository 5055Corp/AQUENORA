// "Claim your shop" invites in the owner area: start a private draft shop for a business (name, category,
// country and city only), copy its link to send from your own DM or email, and follow what happened.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LIVE } from '../api';
import { COUNTRIES, SIGNUP_CATEGORIES, type CountryId } from '../data';
import { CityPicker } from '../components/CityPicker';
import { ownerApi, OwnerError, type NewInvite, type ShopInvite } from './ownerApi';

const DAY = 86400000;
const short = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const toHandle = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'yourshop';
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

const LABEL: Record<ShopInvite['status'], string> = { open: 'Waiting', opened: 'Opened', claimed: 'Claimed', declined: 'Declined', cancelled: 'Cancelled', expired: 'Expired' };

const demoInvites = (): ShopInvite[] => {
  const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();
  const base = { category: 'Fashion & clothing', country_code: 'NG', opened_at: null, ended_at: null, seller_id: null };
  return [
    { ...base, id: 'd1', status: 'opened', name: 'Glow by Tolu', handle: 'glowbytolu', city: 'Lagos', created_at: ago(5), expires_at: ago(-25), opened_at: ago(3) },
    { ...base, id: 'd2', status: 'claimed', name: 'Kente Corner', handle: 'kentecorner', country_code: 'GH', city: 'Accra', created_at: ago(9), expires_at: ago(-21), ended_at: ago(5), seller_id: 'sel_demo' },
    { ...base, id: 'd3', status: 'declined', name: null, handle: null, category: null, country_code: null, city: null, created_at: ago(12), expires_at: ago(-18), ended_at: ago(7) },
    { ...base, id: 'd4', status: 'expired', name: "Mama's Kitchen", handle: 'mamaskitchen', category: 'Food & drinks', city: 'Abuja', created_at: ago(40), expires_at: ago(10), ended_at: ago(10) },
  ];
};

export function InvitesTab({ say }: { say: (m: string) => void }) {
  const [list, setList] = useState<ShopInvite[] | null>(LIVE ? null : demoInvites());
  const [error, setError] = useState('');
  const [made, setMade] = useState<NewInvite | null>(null);
  const load = useCallback(() => {
    if (!LIVE) return;
    ownerApi.shopInvites().then(r => setList(r.invites)).catch(e => setError(errText(e)));
  }, []);
  useEffect(load, [load]);

  const open = list?.filter(i => i.status === 'open' || i.status === 'opened').length ?? 0;
  const onMade = (n: NewInvite) => { setMade(n); setList(l => [n.invite, ...(l ?? []).filter(i => i.id !== n.invite.id)]); };

  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); say(`${what} copied`); } catch { say("Couldn't copy. Press and hold to copy instead."); }
  };

  const act = async (i: ShopInvite, action: 'cancel' | 'renew') => {
    try {
      const r = LIVE ? await ownerApi.shopInviteAction(i.id, action) : { invite: { ...i, status: action === 'cancel' ? 'cancelled' as const : 'open' as const, expires_at: new Date(Date.now() + 30 * DAY).toISOString() }, link: 'https://app.aquenora.com/?claim=demo', message: 'Demo message' };
      if (r.link && r.message) onMade({ invite: r.invite, link: r.link, message: r.message });
      else setList(l => (l ?? []).map(x => (x.id === i.id ? r.invite : x)));
      say(action === 'cancel' ? 'Invite cancelled. The link no longer works.' : 'New link ready. The old one no longer works.');
    } catch (e) { say(errText(e)); }
  };

  return (
    <div className="iv">
      {made ? (
        <section className="iv-ready" aria-live="polite">
          <div className="iv-eye iv-lav">Link created</div>
          <h2 className="iv-name">{made.invite.name}</h2>
          <code className="iv-link">{made.link}</code>
          <p className="iv-note">Works once and ends {short(made.invite.expires_at)}. Send it from your own DM or email. This is the only time the link is shown.</p>
          <div className="iv-row">
            <button type="button" className="iv-btn" onClick={() => copy(made.link, 'Link')}>Copy link</button>
            <button type="button" className="iv-btn iv-btn-ghost" onClick={() => copy(made.message, 'Message')}>Copy message</button>
          </div>
          <button type="button" className="iv-text" onClick={() => setMade(null)}>Start another shop</button>
        </section>
      ) : (
        <NewInviteForm onMade={onMade} full={!!list && open >= 50} />
      )}

      <div className="iv-head">
        <span className="iv-eye">Your invites</span>
        <span className="ow-muted">{open} of 50 open</span>
      </div>
      {error && <div className="form-error">{error}</div>}
      {list?.length === 0 && <p className="ow-muted">No invites yet. Start a shop above and send the link to the business.</p>}
      {!!list?.length && (
        <ul className="iv-list">
          {list.map(i => <InviteRow key={i.id} i={i} onAct={act} />)}
        </ul>
      )}
      <p className="ow-muted">Drafts aren't shops: they never show in search, on Google or at their web address until the business claims them. Declined drafts are deleted at once; others end after 30 days and are deleted 14 days later.</p>
    </div>
  );
}

function InviteRow({ i, onAct }: { i: ShopInvite; onAct: (i: ShopInvite, a: 'cancel' | 'renew') => void }) {
  const left = Math.max(0, Math.ceil((new Date(i.expires_at).getTime() - Date.now()) / DAY));
  const sub = i.status === 'declined' ? `Details deleted ${short(i.ended_at ?? i.created_at)}`
    : i.status === 'claimed' ? `${i.city ?? i.handle ?? ''} · claimed ${short(i.ended_at ?? i.created_at)}`
    : i.status === 'opened' ? `${i.city ?? i.handle} · opened ${short(i.opened_at!)} · ${left} ${left === 1 ? 'day' : 'days'} left`
    : i.status === 'open' ? `${i.city ?? i.handle} · ${left} ${left === 1 ? 'day' : 'days'} left`
    : `${i.city ?? i.handle ?? ''} · ended ${short(i.ended_at ?? i.expires_at)}`;
  const live = i.status === 'open' || i.status === 'opened';
  return (
    <li className="iv-item">
      <div className="iv-item-main">
        <b className={i.status === 'declined' ? 'iv-gone' : ''}>{i.name ?? 'Declined invite'}</b>
        <small>{sub.replace(/^ · /, '')}</small>
        {(live || i.status === 'expired' || i.status === 'cancelled') && (
          <div className="iv-actions">
            <button type="button" className="link-btn" onClick={() => onAct(i, 'renew')}>{live ? 'New link' : 'Renew'}</button>
            {live && <button type="button" className="link-btn" onClick={() => onAct(i, 'cancel')}>Cancel</button>}
          </div>
        )}
      </div>
      <span className={`iv-st iv-st-${i.status}`}>{LABEL[i.status]}</span>
    </li>
  );
}

function NewInviteForm({ onMade, full }: { onMade: (n: NewInvite) => void; full: boolean }) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState(SIGNUP_CATEGORIES[0]);
  const [country, setCountry] = useState<CountryId>('NG');
  const [city, setCity] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [declined, setDeclined] = useState('');

  const submit = async (e: FormEvent | null, confirm = false) => {
    e?.preventDefault();
    if (!name.trim()) return setError('Type the shop name.');
    setBusy(true); setError('');
    try {
      const body = { name: name.trim(), category, country_code: country, ...(city.trim() ? { city: city.trim() } : {}), ...(confirm ? { confirm_declined: true } : {}) };
      const n = LIVE ? await ownerApi.createShopInvite(body)
        : { invite: { id: `d${Date.now()}`, status: 'open' as const, name: body.name, handle: toHandle(body.name), category, country_code: country, city: city || null, created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 30 * DAY).toISOString(), opened_at: null, ended_at: null, seller_id: null }, link: 'https://app.aquenora.com/?claim=demo', message: 'Demo message' };
      onMade(n);
      setName(''); setCity(''); setDeclined('');
    } catch (err) {
      if (err instanceof OwnerError && err.status === 409) setDeclined(err.message);
      else setError(errText(err));
    }
    setBusy(false);
  };

  return (
    <form className="iv-form" onSubmit={e => submit(e)}>
      <div className="iv-eye iv-violet">New invite</div>
      <h2 className="iv-title">Start a shop for a seller</h2>
      <label className="iv-label" htmlFor="iv-name">Shop name</label>
      <input id="iv-name" className="field" value={name} maxLength={80} placeholder="e.g. Adire House" onChange={e => { setName(e.target.value); setDeclined(''); }} />
      <p className="iv-hint">Web address <b>{toHandle(name)}.aquenora.com</b>, held for 30 days</p>
      <label className="iv-label" htmlFor="iv-cat">Category</label>
      <select id="iv-cat" className="field" value={category} onChange={e => setCategory(e.target.value)}>
        {SIGNUP_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
      </select>
      <label className="iv-label" htmlFor="iv-country">Country</label>
      <select id="iv-country" className="field" value={country} onChange={e => { setCountry(e.target.value as CountryId); setCity(''); }}>
        {COUNTRIES.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <CityPicker key={country} country={country} value={city} onChange={setCity} label="City or town" hint="" />
      <p className="iv-stored">Only the name, category and city go in. No photos, logo or contact details. Nothing shows anywhere until the seller claims it.</p>
      {error && <div className="form-error">{error}</div>}
      {declined ? (
        <div className="iv-declined">
          <p>{declined}</p>
          <div className="iv-row">
            <button type="button" className="iv-btn iv-btn-ghost" onClick={() => setDeclined('')}>Don't invite</button>
            <button type="button" className="iv-btn" disabled={busy} onClick={() => submit(null, true)}>Invite again</button>
          </div>
        </div>
      ) : (
        <button type="submit" className="iv-btn" disabled={busy || full}>{full ? '50 open invites: cancel some first' : busy ? 'Creating…' : 'Create private link'}</button>
      )}
    </form>
  );
}

import { IOS_APP } from '../native';
import { PAYOUT_COUNTRIES } from '../data';
import { useEffect, useState } from 'react';
import { api, type Bank } from '../api';
import { estimatePaymentFee } from '../finance';
import { useStore } from '../store';

/** Demo mode: a few real Nigerian banks so the form can be tried without Paystack. */
const DEMO_BANKS: Bank[] = [
  { name: 'Access Bank', code: '044' },
  { name: 'First Bank of Nigeria', code: '011' },
  { name: 'Guaranty Trust Bank', code: '058' },
  { name: 'Kuda Bank', code: '50211' },
  { name: 'Moniepoint MFB', code: '50515' },
  { name: 'OPay', code: '999992' },
  { name: 'United Bank For Africa', code: '033' },
  { name: 'Zenith Bank', code: '057' },
];

/** Sample sale used to show how a payment is split. */
const EXAMPLE_USD = 20;

/**
 * "Get paid": the seller's bank account. Paystack pays each sale straight into it, after taking
 * its own fee. AQUENORA's service fee is paid by the buyer on top, so it isn't taken from the sale.
 */
export function PayoutSettings({ id }: { id?: string }) {
  const { s, live, savePayout, planInfo, country, fmt, fromUsd } = useStore();
  const [editing, setEditing] = useState(false);
  const [banks, setBanks] = useState<Bank[] | null>(live ? null : DEMO_BANKS);
  const [loadError, setLoadError] = useState('');
  const [code, setCode] = useState('');
  const [account, setAccount] = useState('');
  const [error, setError] = useState('');
  const open = editing || !s.payout;

  useEffect(() => {
    if (!live || !open || banks) return;
    let stale = false;
    api.banks(s.token)
      .then(r => !stale && setBanks(r.banks))
      .catch(e => !stale && setLoadError(e instanceof Error ? e.message : 'Could not load banks.'));
    return () => { stale = true; };
  }, [live, open, banks, s.token]);

  // Sellers outside Nigeria: Flutterwave (bank or mobile money) where it's on; else buyers pay them directly.
  if (!PAYOUT_COUNTRIES.includes(country.id)) return <OutsideNigeria id={id} />;

  const save = async () => {
    const bank = banks?.find(b => b.code === code);
    const msg = await savePayout({ code, name: bank?.name ?? '' }, account);
    setError(msg);
    if (!msg) { setEditing(false); setAccount(''); }
  };

  // How one sale works: the buyer pays AQUENORA's service fee on top; the seller gets the price minus Paystack's fee.
  const pct = planInfo?.plan.commission_percent ?? 3;
  const sale = Math.round(fromUsd(EXAMPLE_USD) / 100) * 100 || EXAMPLE_USD;
  const ours = Math.round(sale * pct) / 100;
  const paystackFee = estimatePaymentFee(country.id, sale);
  const yours = sale - paystackFee;

  return (
    <section id={id} className="card payout-card" aria-labelledby="payout-title">
      <div className="pickup-head">
        <div>
          <h2 id="payout-title" className="card-title">Get paid</h2>
          {s.payout && !editing ? (
            <p className="pickup-sub">
              Sales are paid into <b>{s.payout.bank_name} ••••{s.payout.account_last4}</b>
              {s.payout.account_name ? ` (${s.payout.account_name})` : ''}, usually the next working day.
            </p>
          ) : (
            <p className="pickup-sub">Connect the bank account your sales should go into. Paystack pays you directly. AQUENORA never holds your money.</p>
          )}
        </div>
        {s.payout && (
          <button type="button" className="btn-sm pickup-edit" onClick={() => { setEditing(e => !e); setError(''); }}>
            {editing ? 'Cancel' : 'Change'}
          </button>
        )}
      </div>

      {open && (
        <div className="pickup-form">
          {loadError ? (
            <div className="form-error" role="alert">{loadError}</div>
          ) : (
            <>
              <label className="ob-label">Bank
                <select className="field pickup-input" value={code} disabled={!banks} onChange={e => { setCode(e.target.value); setError(''); }}>
                  <option value="">{banks ? 'Choose your bank' : 'Loading banks…'}</option>
                  {banks?.map(b => <option key={b.code} value={b.code}>{b.name}</option>)}
                </select>
              </label>
              <label className="ob-label">Account number
                <input className="field pickup-input" inputMode="numeric" autoComplete="off" maxLength={20} value={account}
                  placeholder={country.id === 'NG' ? '10-digit NUBAN, e.g. 0123456789' : 'Your account number'}
                  onChange={e => { setAccount(e.target.value.replace(/\s+/g, '')); setError(''); }} />
              </label>
              {error && <div className="form-error" role="alert">{error}</div>}
              <div className="pickup-actions">
                <button type="button" className="btn-dark btn-sm" disabled={s.busy || !code || !account} onClick={save}>
                  {s.busy ? 'Checking with Paystack…' : 'Connect bank account'}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <dl className="split" aria-label={`How a ${fmt(sale)} sale is split`}>
        <div className="split-head">On a {fmt(sale)} sale</div>
        <div><dt>Service fee ({pct}%), paid by your customer on top</dt><dd>{fmt(ours)}</dd></div>
        <div><dt>Paystack fee (about)</dt><dd>{fmt(paystackFee)}</dd></div>
        <div className="split-you"><dt>Paid to you</dt><dd>{fmt(yours)}</dd></div>
      </dl>
    </section>
  );
}

/**
 * Outside the payout countries: the seller's bank or mobile money details. Buyers place the order,
 * see these details, and pay the seller directly; the seller marks the order paid when the money arrives.
 */
function DirectPaySettings({ id, backup }: { id?: string; backup?: boolean }) {
  const { s, saveDirectPay, country } = useStore();
  const saved = s.directPay;
  const [editing, setEditing] = useState(!(saved?.details || saved?.paypal));
  const [details, setDetails] = useState(saved?.details ?? '');
  const [paypal, setPaypal] = useState(saved?.paypal ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const where = country.id === 'DI' ? 'the diaspora' : country.name;
  // PayPal can't receive money in Nigeria; sellers abroad can use it.
  const offerPaypal = country.id === 'DI';
  const save = async (enabled: boolean, text = details) => {
    setBusy(true);
    const msg = await saveDirectPay({ enabled, details: text.trim(), ...(offerPaypal ? { paypal: paypal.trim() } : {}) });
    setBusy(false);
    setError(msg);
    if (!msg) setEditing(false);
  };
  const on = !!saved?.enabled && !!saved.details;
  return (
    <section id={id} className="card payout-card" aria-labelledby="payout-title">
      <div className="pickup-head">
        <div>
          <h2 id={backup ? undefined : 'payout-title'} className="card-title">{backup ? 'Until you connect: buyers pay you directly' : 'Get paid'}</h2>
          <p className="pickup-sub">
            {backup ? 'Optional. ' : `Online card payments for sellers in ${where} are coming soon. `}Until then, buyers place their order and pay you directly by bank transfer{country.id === 'GH' || country.id === 'CI' || country.id === 'SN' ? ' or mobile money' : ''}{offerPaypal ? ' or PayPal' : ''}. AQUENORA takes no fee on these orders.
          </p>
        </div>
        {!editing && saved?.details && (
          <button type="button" className="btn-sm pickup-edit" onClick={() => { setDetails(saved.details); setEditing(true); }}>Edit</button>
        )}
      </div>
      {editing ? (
        <div className="dp-form">
          <label className="ob-label" htmlFor="dp-details">Where buyers send the money</label>
          <textarea
            id="dp-details"
            className="field dp-text"
            value={details}
            maxLength={600}
            placeholder={'Bank: GCB Bank\nAccount name: Ama Mensah\nAccount number: 1234567890\n\nor MTN Mobile Money: 024 123 4567 (Ama Mensah)'}
            onChange={e => setDetails(e.target.value)}
          />
          {offerPaypal && (
            <label className="ob-label">PayPal.me link (optional)
              <input className="field pickup-input" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={paypal} placeholder="paypal.me/yourname"
                onChange={e => { setPaypal(e.target.value); setError(''); }} />
              <small className="pickup-sub">Buyers get a "Pay with PayPal" button for the exact amount, in your currency.</small>
            </label>
          )}
          <p className="pickup-sub">Buyers see this only after they place an order. Never share PINs, passwords or card numbers.</p>
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="dp-actions">
            {saved?.details && <button type="button" className="btn-sm ship-form-btn" onClick={() => { setEditing(false); setError(''); }}>Cancel</button>}
            <button type="button" className="btn-dark btn-sm" disabled={busy || (details.trim().length < 8 && !(offerPaypal && paypal.trim()))} onClick={() => save(true)}>
              {busy ? 'Saving…' : 'Save and turn on'}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="sp-payto dp-saved">{saved?.details}{saved?.paypal ? `${saved.details ? '\n' : ''}PayPal: paypal.me/${saved.paypal}` : ''}</div>
          <label className="dp-toggle">
            <input type="checkbox" checked={on} disabled={busy} onChange={e => save(e.target.checked, saved?.details ?? '')} />
            <span>{on ? 'Buyers can order and pay you directly' : 'Turned off: buyers can\'t check out yet'}</span>
          </label>
          {error && <p className="field-error" role="alert">{error}</p>}
          <ul className="soon-list">
            <li>New orders show <b>Waiting for payment</b>. Tap <b>Mark as paid</b> once the money arrives, then pack the order.</li>
            <li>Money never came? Tap <b>Not paid</b>: the order is cancelled and the items go back into stock.</li>
            {s.verification !== 'verified' && <li>Checkout opens once AQUENORA has verified your business (Business → Verification).</li>}
          </ul>
        </>
      )}
    </section>
  );
}

const FLW_DEMO_COUNTRIES = ['GH', 'KE', 'UG', 'TZ', 'RW', 'ZA', 'CI', 'SN', 'CM', 'ZM', 'MW'];

/** Demo: a few Ghanaian banks and mobile money wallets, so the Flutterwave form can be tried. */
const DEMO_FLW_BANKS: Bank[] = [
  { code: 'MTN', name: 'MTN Mobile Money', mobile_money: true },
  { code: 'VODAFONE', name: 'Telecel Cash (Vodafone)', mobile_money: true },
  { code: 'TIGO', name: 'AirtelTigo Money', mobile_money: true },
  { code: 'GH130100', name: 'Ecobank Ghana' },
  { code: 'GH040100', name: 'GCB Bank' },
  { code: 'GH230100', name: 'Stanbic Bank Ghana' },
];

/**
 * Outside Nigeria: if Flutterwave is switched on for the seller's country, they connect their bank or
 * mobile money and buyers pay by card or mobile money; otherwise (and until then) buyers pay them directly.
 */
function OutsideNigeria({ id }: { id?: string }) {
  const { s, live, country } = useStore();
  // Demo: Flutterwave countries only (diaspora sellers abroad use direct pay and PayPal).
  const [banks, setBanks] = useState<Bank[] | null | 'off'>(live ? null : FLW_DEMO_COUNTRIES.includes(country.id) ? DEMO_FLW_BANKS : 'off');
  useEffect(() => {
    if (!live) return;
    let stale = false;
    api.banks(s.token)
      .then(r => !stale && setBanks(r.provider === 'flutterwave' ? r.banks : 'off'))
      .catch(() => !stale && setBanks('off'));
    return () => { stale = true; };
  }, [live, s.token]);
  // Diaspora shops: cards on Stripe (once switched on), with paying directly as the fallback.
  if (country.id === 'DI') return <StripeOrDirect id={id} />;
  if (banks === 'off') return <DirectPaySettings id={id} />;
  return (
    <>
      <FlutterwavePayout id={id} banks={banks} />
      {!s.payout && <DirectPaySettings backup />}
    </>
  );
}

function FlutterwavePayout({ id, banks }: { id?: string; banks: Bank[] | null }) {
  const { s, savePayout, country } = useStore();
  const [editing, setEditing] = useState(false);
  const [code, setCode] = useState('');
  const [account, setAccount] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const open = editing || !s.payout;
  const chosen = banks?.find(b => b.code === code);
  const momo = !!chosen?.mobile_money;
  const hasMomo = !!banks?.some(b => b.mobile_money);
  const save = async () => {
    if (!phone.trim()) return setError('Enter your phone number.');
    const msg = await savePayout({ code, name: chosen?.name ?? '', mobile_money: momo }, momo ? account.replace(/[^\d]/g, '') : account, phone.trim());
    setError(msg);
    if (!msg) { setEditing(false); setAccount(''); }
  };
  return (
    <section id={id} className="card payout-card" aria-labelledby="payout-title">
      <div className="pickup-head">
        <div>
          <h2 id="payout-title" className="card-title">Get paid</h2>
          {s.payout && !editing ? (
            <p className="pickup-sub">Sales are paid into <b>{s.payout.bank_name} ••••{s.payout.account_last4}</b>{s.payout.account_name ? ` (${s.payout.account_name})` : ''}. Buyers pay by card{hasMomo ? ', mobile money' : ''} or bank transfer.</p>
          ) : (
            <p className="pickup-sub">Connect the {hasMomo ? 'bank account or mobile money wallet' : 'bank account'} your sales in {country.name} should go into. Buyers pay by card{hasMomo ? ', mobile money' : ''} or bank transfer, and Flutterwave pays you directly. AQUENORA never holds your money.</p>
          )}
        </div>
        {s.payout && <button type="button" className="btn-sm pickup-edit" onClick={() => { setEditing(e => !e); setError(''); }}>{editing ? 'Cancel' : 'Change'}</button>}
      </div>
      {open && (
        <div className="pickup-form">
          <label className="ob-label">{hasMomo ? 'Bank or mobile money' : 'Bank'}
            <select className="field pickup-input" value={code} disabled={!banks} onChange={e => { setCode(e.target.value); setError(''); }}>
              <option value="">{banks ? (hasMomo ? 'Choose your bank or wallet' : 'Choose your bank') : 'Loading…'}</option>
              {hasMomo && <optgroup label="Mobile money">{banks!.filter(b => b.mobile_money).map(b => <option key={b.code} value={b.code}>{b.name}</option>)}</optgroup>}
              <optgroup label="Banks">{banks?.filter(b => !b.mobile_money).map(b => <option key={b.code} value={b.code}>{b.name}</option>)}</optgroup>
            </select>
          </label>
          <label className="ob-label">{momo ? 'Mobile money number' : 'Account number'}
            <input className="field pickup-input" inputMode="numeric" autoComplete="off" maxLength={20} value={account}
              placeholder={momo ? 'e.g. 024 123 4567' : 'Your account number'}
              onChange={e => { setAccount(momo ? e.target.value : e.target.value.replace(/\s+/g, '')); setError(''); }} />
          </label>
          <label className="ob-label">Your phone number
            <input className="field pickup-input" type="tel" inputMode="tel" autoComplete="tel" value={phone} placeholder="+233 24 123 4567"
              onChange={e => { setPhone(e.target.value); setError(''); }} />
          </label>
          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="pickup-actions">
            <button type="button" className="btn-dark btn-sm" disabled={s.busy || !code || !account} onClick={save}>
              {s.busy ? 'Connecting with Flutterwave…' : momo ? 'Connect mobile money' : 'Connect bank account'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

type StripeState = { available: boolean; connected: boolean; ready: boolean; details_submitted: boolean; country?: string | null; countries?: { code: string; name: string }[] };
const DEMO_STRIPE_COUNTRIES = [{ code: 'GB', name: 'United Kingdom' }, { code: 'US', name: 'United States' }, { code: 'CA', name: 'Canada' }, { code: 'IE', name: 'Ireland' }];

/** Diaspora sellers: card payments with Stripe if it's switched on; paying directly stays as a backup until it's ready. */
function StripeOrDirect({ id }: { id?: string }) {
  const { s, live, flash } = useStore();
  const [st, setSt] = useState<StripeState | null>(live ? null : { available: true, connected: false, ready: false, details_submitted: false, country: null, countries: DEMO_STRIPE_COUNTRIES });
  const [busy, setBusy] = useState(false);
  // Stripe fixes an account's country when it's made, so the seller picks where they live first.
  const [country, setCountry] = useState('');
  const chosen = country || st?.country || '';
  useEffect(() => {
    if (!live) return;
    let stale = false;
    const load = () => api.stripeStatus(s.token).then(r => !stale && setSt(r)).catch(() => !stale && setSt(x => x ?? { available: false, connected: false, ready: false, details_submitted: false }));
    load();
    // Back from Stripe's sign-up pages (another tab or Safari): check again.
    const onShow = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onShow);
    return () => { stale = true; document.removeEventListener('visibilitychange', onShow); };
  }, [live, s.token]);

  if (!st) return null;
  if (!st.available) return <DirectPaySettings id={id} />;

  const connect = async () => {
    if (!st.connected && !chosen) { flash('Choose the country you live in.'); return; }
    if (!live) { setSt({ ...st, connected: true, ready: true, details_submitted: true }); return; }
    setBusy(true);
    try {
      const { url } = await api.stripeConnect(s.token, st.connected ? undefined : chosen);
      // In the iPhone app Stripe opens in Safari; on the web it opens here and comes back to Financials.
      if (IOS_APP) window.open(url, '_blank');
      else window.location.assign(url);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not open Stripe. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section id={id} className="card payout-card" aria-labelledby="stripe-title">
        <div className="pickup-head">
          <div>
            <h2 id="stripe-title" className="card-title">Card payments</h2>
            <p className="pickup-sub">
              {st.ready
                ? <>On. Buyers pay by card, Apple Pay or Google Pay, and Stripe pays your bank. <b>✓ Stripe connected</b></>
                : st.connected
                  ? 'Almost there. Finish your details on Stripe so buyers can pay you by card.'
                  : 'Let buyers pay by card, Apple Pay or Google Pay. Connect a free Stripe account and the money goes straight to your bank. AQUENORA never holds your money.'}
            </p>
          </div>
        </div>
        {!st.connected && (
          <label className="ob-label">Country you live in
            <select className="field stripe-country" value={chosen} onChange={e => setCountry(e.target.value)}>
              <option value="">Choose…</option>
              {(st.countries ?? []).map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
            <span className="pickup-sub">Your Stripe account and bank must be in this country. It can't be changed later.</span>
          </label>
        )}
        {!st.ready && (
          <div className="pickup-actions">
            <button type="button" className="btn-dark btn-sm stripe-btn" disabled={busy} onClick={connect}>
              {busy ? 'Opening Stripe…' : st.connected ? 'Finish on Stripe' : 'Connect with Stripe'}
            </button>
          </div>
        )}
        <p className="pickup-sub stripe-fine">Stripe's card fees come out of each sale. AQUENORA's service fee is paid by the buyer on top, so you get your full price.</p>
      </section>
      {!st.ready && <DirectPaySettings backup />}
    </>
  );
}

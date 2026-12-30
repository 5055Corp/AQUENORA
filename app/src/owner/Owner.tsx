// The AQUENORA owner area inside the app: numbers, things waiting for you, and finding a store.
// Opens when AQUENORA's admin email and password are used on the normal login screen.
import { useCallback, useEffect, useState } from 'react';
import { LIVE } from '../api';
import { COUNTRIES } from '../data';
import { IOS_APP, startPush, stopPush } from '../native';
import {
  FULL_ADMIN_URL, ownerApi, ownerSignOut,
  type Money, type OwnerNews, type Overview, type Visits, type OwnerDispute, type OwnerReport, type OwnerReviewReport, type OwnerSeller, type SellerFilter,
} from './ownerApi';
import { DEMO_DISPUTES, DEMO_OVERVIEW, DEMO_REPORTS, DEMO_REVIEW_REPORTS, DEMO_SELLERS } from './demo';
import { InvitesTab } from './Invites';
import './owner.css';

const money = (m: Money) => {
  const parts = Object.entries(m).filter(([, v]) => v);
  if (!parts.length) return '₦0';
  return parts.map(([c, v]) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: c.toUpperCase(), maximumFractionDigits: 0 }).format(v)).join(' + ');
};
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

type OwnerTab = 'overview' | 'todo' | 'sellers' | 'invites';

/** Full-screen owner area with four tabs and a link to the full admin website. */
export function OwnerArea({ onSignedOut, onShopperView }: { onSignedOut: () => void; onShopperView?: () => void }) {
  const [tab, setTab] = useState<OwnerTab>('overview');
  const [flash, setFlash] = useState('');
  const say = useCallback((m: string) => { setFlash(m); setTimeout(() => setFlash(''), 2600); }, []);
  const waiting = useWaitingVerifications(tab === 'todo', say);
  // On the iPhone app, this phone gets a push when a business sends in verification; tapping it opens To do.
  useEffect(() => { if (IOS_APP && LIVE) startPush(t => ownerApi.savePushToken(t), t => { if (t === 'todo') setTab('todo'); }); }, []);
  const signOut = async () => {
    await stopPush(t => ownerApi.forgetPushToken(t));
    ownerSignOut();
    onSignedOut();
  };
  return (
    <div className="ow" role="dialog" aria-modal="true" aria-label="AQUENORA owner">
      <header className="ow-top">
        <div className="ow-title"><span className="ow-crown" aria-hidden="true">♛</span> Owner</div>
        {onShopperView && <button type="button" className="ow-full ow-peek" onClick={onShopperView}>Shoppers' view</button>}
        <a className="ow-full" href={FULL_ADMIN_URL} target="_blank" rel="noopener">Full admin ↗</a>
      </header>
      <nav className="ow-tabs" role="tablist">
        {([['overview', 'Overview'], ['todo', 'To do'], ['sellers', 'Sellers'], ['invites', 'Invites']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {l}{k === 'todo' && waiting.count > 0 && <span className="ow-badge" aria-label={`${waiting.count} to verify`}>{waiting.count}</span>}
          </button>
        ))}
      </nav>
      {waiting.fresh.length > 0 && tab !== 'todo' && (
        <button type="button" className="ow-new" onClick={() => setTab('todo')}>
          <span aria-hidden="true">🔔</span>
          <span><b>{waiting.fresh.length === 1 ? `${waiting.fresh[0].name} sent in verification` : `${waiting.fresh.length} businesses sent in verification`}</b><small>Tap to check their documents</small></span>
          <i aria-hidden="true">›</i>
        </button>
      )}
      <main className="ow-body">
        {tab === 'overview' && <OverviewTab onTodo={() => setTab('todo')} say={say} />}
        {tab === 'todo' && <TodoTab say={say} />}
        {tab === 'sellers' && <SellersTab say={say} />}
        {tab === 'invites' && <InvitesTab say={say} />}
        <AdminEmail say={say} />
        <button type="button" className="ow-signout" onClick={signOut}>Sign out</button>
      </main>
      {flash && <div className="toast" role="status">{flash}</div>}
    </div>
  );
}

const SEEN_KEY = 'aq-owner-verify-seen';
const seenAt = () => { try { return localStorage.getItem(SEEN_KEY) ?? ''; } catch { return ''; } };

/**
 * Businesses waiting for verification, checked every minute while the owner area is open.
 * "fresh" = sent in since the owner last opened To do; a new one arriving also pops a message.
 */
function useWaitingVerifications(viewing: boolean, say: (m: string) => void) {
  const [list, setList] = useState<OwnerSeller[]>(LIVE ? [] : DEMO_SELLERS.filter(s => s.verification_status === 'pending'));
  const [seen, setSeen] = useState(seenAt);
  useEffect(() => {
    if (!LIVE) return;
    let known: Set<string> | null = null;
    const check = () => ownerApi.verifications().then(({ sellers }) => {
      const arrived = known ? sellers.filter(s => !known!.has(s.id)) : [];
      if (arrived.length) say(arrived.length === 1 ? `🔔 ${arrived[0].name} sent in verification` : `🔔 ${arrived.length} businesses sent in verification`);
      known = new Set(sellers.map(s => s.id));
      setList(sellers);
    }).catch(() => {});
    check();
    const t = setInterval(check, 60000);
    return () => clearInterval(t);
  }, [say]);
  useEffect(() => {
    if (!viewing) return;
    const now = new Date().toISOString();
    try { localStorage.setItem(SEEN_KEY, now); } catch { /* storage unavailable */ }
    setSeen(now);
  }, [viewing]);
  const fresh = list.filter(s => (s.verification?.submitted_at ?? s.created_at) > seen);
  return { count: list.length, fresh };
}

function useLoad<T>(load: () => Promise<T>, demo: T, deps: unknown[]) {
  const [data, setData] = useState<T | null>(LIVE ? null : demo);
  const [error, setError] = useState('');
  const reload = useCallback(() => {
    if (!LIVE) return;
    setError('');
    load().then(setData).catch(e => setError(errText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, reload, setData };
}

function OverviewTab({ onTodo, say }: { onTodo: () => void; say: (m: string) => void }) {
  const [period, setPeriod] = useState<Overview['period']>('month');
  const { data: o, error } = useLoad(() => ownerApi.overview(period), DEMO_OVERVIEW, [period]);
  const waiting = o ? o.needs_you.verifications + o.needs_you.escalated + o.needs_you.reported_products : 0;
  return (
    <>
      <div className="ow-chips">
        {([['month', 'This month'], ['last', 'Last month'], ['all', 'All time']] as const).map(([k, l]) => (
          <button key={k} type="button" className={period === k ? 'on' : ''} onClick={() => setPeriod(k)}>{l}</button>
        ))}
      </div>
      {error && <div className="form-error">{error}</div>}
      {!o ? <p className="ow-muted">Loading…</p> : (
        <>
          {waiting > 0 && (
            <button type="button" className="ow-alert" onClick={onTodo}>
              <b>{waiting} {waiting === 1 ? 'thing needs' : 'things need'} you</b>
              <span>{[o.needs_you.verifications && `${o.needs_you.verifications} to verify`, o.needs_you.escalated && `${o.needs_you.escalated} disputes`, o.needs_you.reported_products && `${o.needs_you.reported_products} reported`].filter(Boolean).join(' · ')}</span>
              <i aria-hidden="true">›</i>
            </button>
          )}
          <div className="ow-grid">
            <Stat label="Sales on AQUENORA" value={money(o.sales)} />
            <Stat label="Your commission" value={money(o.commission)} accent />
            <Stat label="Orders" value={String(o.orders)} sub={o.previous ? `${o.previous.orders} the period before` : undefined} />
            <Stat label="New sellers" value={String(o.sellers.new)} sub={o.sellers.new_previous != null ? `${o.sellers.new_previous} the period before` : undefined} />
            {o.bookings != null && <Stat label="Bookings" value={String(o.bookings)} sub="Appointments booked" />}
            {o.sellers.verified != null && <Stat label="Verified sellers" value={String(o.sellers.verified)} sub={`of ${o.sellers.total}`} />}
          </div>
          <section className="ow-card">
            <h3>Sellers</h3>
            <div className="ow-row-stats">
              <span><b>{o.sellers.total}</b>total</span>
              <span><b>{o.sellers.pro}</b>Pro</span>
              <span><b>{o.sellers.trial}</b>on trial</span>
              <span><b>{o.sellers.suspended}</b>paused</span>
            </div>
          </section>
          <VisitsCard />
          <RemindCard say={say} />
          <WeeklyReportCard say={say} />
          <NewsCard say={say} />
          <HelpCard say={say} />
          <OffersCard say={say} />
          {!!o.signups?.length && <Signups days={o.signups} />}
          {!!o.recent_orders?.length && (
            <section className="ow-card">
              <h3>Latest orders</h3>
              <ul className="ow-feed">
                {o.recent_orders.map(r => (
                  <li key={r.id}>
                    <span><b>{r.shop?.name ?? 'A shop'}</b><small>#{r.display_id ?? '—'} · {ago(r.created_at)}</small></span>
                    <b>{money({ [r.currency]: r.total })}</b>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!!o.by_category?.length && (
            <section className="ow-card">
              <h3>Sales by category</h3>
              <ul className="ow-feed">
                {o.by_category.map(c => (
                  <li key={c.name}><span>{c.name}<small>{c.orders} orders</small></span><b>{money(c.sales)}</b></li>
                ))}
              </ul>
            </section>
          )}
          <section className="ow-card">
            <h3>Top stores</h3>
            {o.top_stores.length === 0 && <p className="ow-muted">No sales in this period yet.</p>}
            <ol className="ow-top-list">
              {o.top_stores.map(s => (
                <li key={s.id}><span>{s.name}<small>{s.orders} orders</small></span><b>{money(s.sales)}</b></li>
              ))}
            </ol>
          </section>
        </>
      )}
    </>
  );
}

/** Shops with no products and service providers with no services: reminded on day 1, 3 and 7; this reminds them all now. */
function RemindCard({ say }: { say: (m: string) => void }) {
  const { data, error, setData } = useLoad(() => ownerApi.nudges(), { empty: 9, products: 4, services: 2, verify: 3, last_sent_at: null }, []);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  // Reminded in the last 20 hours: offer "Send again" (a second email in a different look), for sellers who missed it.
  const today = !!data?.last_sent_at && Date.now() - new Date(data.last_sent_at).getTime() < 20 * 3600000;
  const send = async () => {
    setBusy(true);
    try {
      const r = LIVE ? await ownerApi.remindAll(today) : { sent: data?.empty ?? 0, empty: data?.empty ?? 0 };
      setData(d => d && { ...d, last_sent_at: new Date().toISOString() });
      const skipped = r.empty - r.sent;
      say(r.sent ? `${today ? 'Second reminder' : 'Reminder'} sent to ${r.sent} ${r.sent === 1 ? 'seller' : 'sellers'}${skipped ? ` (${skipped} reminded in the last hour)` : ''}` : today ? 'They were all reminded in the last hour. Try again later.' : 'Everyone was already reminded today');
    } catch (e) { say(errText(e)); }
    setBusy(false);
    setSure(false);
  };
  const last = data?.last_sent_at ? new Date(data.last_sent_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
  return (
    <section className="ow-card">
      <h3>Sellers to nudge</h3>
      {error && <div className="form-error">{error}</div>}
      {data && (
        <>
          <div className="ow-row-stats ow-3">
            <span><b>{data.products}</b>{data.products === 1 ? 'shop' : 'shops'} with no products</span>
            <span><b>{data.services}</b>service {data.services === 1 ? 'provider' : 'providers'} with no services</span>
            <span><b>{data.verify}</b>not verified yet</span>
          </div>
          <p className="ow-muted">They're emailed (and notified on their phone) on day 1, 3 and 7 after signing up: "Add your first product", "Add your first service" or "Verify your business". Sellers waiting for your check aren't reminded.{last ? ` Last reminder: ${last}.` : ''}</p>
          {today && data.empty > 0 && <p className="ow-muted ow-again-note">Already reminded today. Some may have missed it (asleep, busy), so you can send it again: it arrives as <b>“Reminder: …”</b> in a different look so it stands out.</p>}
          {data.empty > 0 && (sure ? (
            <div className="ow-actions">
              <button type="button" className="btn-dark btn-sm" disabled={busy} onClick={send}>{busy ? 'Sending…' : `Yes, ${today ? 'send again to' : 'email'} ${data.empty} ${data.empty === 1 ? 'seller' : 'sellers'}`}</button>
              <button type="button" className="btn-sm" onClick={() => setSure(false)}>Cancel</button>
            </div>
          ) : (
            <button type="button" className="btn-dark btn-sm" onClick={() => setSure(true)}>{today ? '🔁 Send reminder again' : 'Remind all now'}</button>
          ))}
        </>
      )}
    </section>
  );
}

/** The Monday "How your shop did" email to every shop: last run, a preview for any shop and a test to yourself. */
function WeeklyReportCard({ say }: { say: (m: string) => void }) {
  const { data, error } = useLoad(() => ownerApi.weeklyReport(), { week: '', sent: 42, paused: 3, turned_off: 2, last_sent_at: null }, []);
  const [shop, setShop] = useState('');
  const [preview, setPreview] = useState<{ name: string; subject: string; html: string } | null>(null);
  const [busy, setBusy] = useState<'' | 'preview' | 'test'>('');
  const [problem, setProblem] = useState('');
  const run = async (what: 'preview' | 'test') => {
    if (!LIVE) { say('Previews work in the live app'); return; }
    setBusy(what);
    setProblem('');
    try {
      if (what === 'preview') {
        const r = await ownerApi.weeklyPreview(shop);
        setPreview({ name: r.shop.name, subject: r.subject, html: r.html });
      } else {
        const r = await ownerApi.weeklyTest(shop);
        say(`Test sent to ${r.sent_to}`);
      }
    } catch (e) { setProblem(errText(e)); }
    setBusy('');
  };
  const last = data?.last_sent_at ? new Date(data.last_sent_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
  return (
    <section className="ow-card">
      <h3>Weekly shop reports</h3>
      {error && <div className="form-error">{error}</div>}
      {data && (
        <div className="ow-row-stats ow-3">
          <span><b>{data.sent}</b>sent last Monday</span>
          <span><b>{data.paused}</b>paused (quiet shops)</span>
          <span><b>{data.turned_off}</b>turned off</span>
        </div>
      )}
      <p className="ow-muted">Every Monday at 8am Lagos time, each shop with products or services gets last week's visits, orders, best sellers and one tip, plus a phone notification. Shops with 4 quiet weeks in a row are paused until they get a visit or an order.{last ? ` Last sent: ${last}.` : ''}</p>
      <input className="field ow-text" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="Shop web address (empty: last week's most visited shop)" value={shop} onChange={e => { setShop(e.target.value); setProblem(''); }} />
      {problem && <div className="form-error">{problem}</div>}
      <div className="ow-actions">
        <button type="button" className="btn-dark btn-sm" disabled={!!busy} onClick={() => run('preview')}>{busy === 'preview' ? 'Loading…' : 'Preview'}</button>
        <button type="button" className="btn-sm" disabled={!!busy} onClick={() => run('test')}>{busy === 'test' ? 'Sending…' : 'Send me a test'}</button>
      </div>
      {preview && (
        <>
          <p className="ow-muted"><b>{preview.name}</b>: “{preview.subject}”</p>
          <iframe title={`Weekly report for ${preview.name}`} srcDoc={preview.html} sandbox="" style={{ width: '100%', height: 640, border: '1px solid #e5e0d8', borderRadius: 12, background: '#f6f3ee' }} />
        </>
      )}
    </section>
  );
}

const SOURCE_NAMES: Record<string, string> = { whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', google: 'Google', aquenora: 'AQUENORA shopping', direct: 'Typed or saved link', other: 'Other sites' };
const DEMO_VISITS: Visits = {
  days: Array.from({ length: 14 }, (_, i) => new Date(Date.now() - (13 - i) * 86400000).toISOString().slice(0, 10)),
  stores: { by_day: [120, 98, 143, 160, 151, 132, 170, 188, 176, 205, 230, 214, 248, 262], total: 2497 },
  shop_home: { by_day: [40, 35, 52, 61, 58, 49, 66, 72, 70, 81, 95, 88, 102, 110], total: 979 },
  sources: [{ name: 'whatsapp', count: 1104 }, { name: 'instagram', count: 642 }, { name: 'aquenora', count: 391 }, { name: 'direct', count: 230 }, { name: 'tiktok', count: 130 }],
  top_stores: [{ name: 'Adire House', handle: 'adirehouse', visits: 612 }, { name: "Grocery's & foods stores", handle: 'grocery', visits: 431 }, { name: 'Crown & Strands', handle: 'crownstrands', visits: 388 }],
};

/** Visits to store pages and to the shopping home (counts only), the last 14 days. */
function VisitsCard() {
  const { data: v, error } = useLoad(() => ownerApi.visits(14), DEMO_VISITS, []);
  if (error) return <section className="ow-card"><h3>Visits</h3><div className="form-error">{error}</div></section>;
  if (!v) return null;
  const max = Math.max(1, ...v.stores.by_day.map((n, i) => n + v.shop_home.by_day[i]));
  const totalSources = v.sources.reduce((a, s) => a + s.count, 0) || 1;
  return (
    <section className="ow-card">
      <h3>Visits, last 14 days</h3>
      <div className="ow-row-stats ow-3">
        <span><b>{(v.stores.total + v.shop_home.total).toLocaleString()}</b>total</span>
        <span><b>{v.stores.total.toLocaleString()}</b>store pages</span>
        <span><b>{v.shop_home.total.toLocaleString()}</b>shopping home</span>
      </div>
      <div className="ow-stacks" role="img" aria-label={`${v.stores.total} store visits and ${v.shop_home.total} shopping home visits in 14 days`}>
        {v.days.map((d, i) => (
          <span key={d} className="ow-stack" title={`${d}: ${v.stores.by_day[i]} store pages, ${v.shop_home.by_day[i]} shopping home`}>
            <em className="ow-k-store" style={{ height: `${(v.stores.by_day[i] / max) * 100}%` }} />
            <em className="ow-k-shop" style={{ height: `${(v.shop_home.by_day[i] / max) * 100}%` }} />
          </span>
        ))}
      </div>
      <div className="ow-bars-x"><span>{new Date(v.days[0]).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span><span>Today</span></div>
      <div className="ow-legend"><b className="ow-k-store" /> Store pages <b className="ow-k-shop" /> Shopping home</div>
      {v.sources.length > 0 && (
        <>
          <h4 className="ow-sub">Where store visitors come from</h4>
          <ul className="ow-feed">
            {v.sources.slice(0, 5).map(s => <li key={s.name}><span>{SOURCE_NAMES[s.name] ?? s.name}</span><b>{Math.round((s.count / totalSources) * 100)}%</b></li>)}
          </ul>
        </>
      )}
      {v.top_stores.length > 0 && (
        <>
          <h4 className="ow-sub">Most visited stores</h4>
          <ul className="ow-feed">
            {v.top_stores.map(s => <li key={s.handle}><span>{s.name}<small>{s.handle}.aquenora.com</small></span><b>{s.visits.toLocaleString()}</b></li>)}
          </ul>
        </>
      )}
    </section>
  );
}

/** Email offers to sellers. The iPhone app can't say "Pro" (App Store rule), so it says "paid plan" there. */
function OffersCard({ say }: { say: (m: string) => void }) {
  const [sure, setSure] = useState<'referral' | 'pro' | null>(null);
  const [busy, setBusy] = useState(false);
  const plan = IOS_APP ? 'the paid plan' : 'Pro';
  const send = async (offer: 'referral' | 'pro') => {
    setBusy(true);
    try {
      const r = LIVE ? await ownerApi.sendOffer(offer) : { sent: offer === 'pro' ? 12 : 58, skipped: 0, matched: 0 };
      say(r.sent ? `Emailed ${r.sent} ${r.sent === 1 ? 'seller' : 'sellers'}${r.skipped ? ` (${r.skipped} got it in the last 14 days)` : ''}` : r.matched ? 'They all got it in the last 14 days' : 'No sellers to send it to yet');
    } catch (e) { say(errText(e)); }
    setBusy(false);
    setSure(null);
  };
  const offers: { k: 'referral' | 'pro'; title: string; who: string }[] = [
    { k: 'referral', title: `“Invite 3 friends, everyone gets a free month of ${plan}”`, who: 'Every seller, with their own invite link. Friends get their month when their shop goes live; the inviter at every 3 live friends.' },
    { k: 'pro', title: `“Try ${plan} free”`, who: `Live, verified shops that aren't on ${plan} and haven't tried it.` },
  ];
  return (
    <section className="ow-card">
      <h3>Offers to sellers</h3>
      <p className="ow-muted">Sent by email only. Each seller gets each offer at most once every 14 days.</p>
      {offers.map(o => (
        <div key={o.k} className="ow-offer">
          <b>{o.title}</b>
          <small>{o.who}</small>
          {sure === o.k ? (
            <div className="ow-actions">
              <button type="button" className="btn-dark btn-sm" disabled={busy} onClick={() => send(o.k)}>{busy ? 'Sending…' : 'Yes, email them'}</button>
              <button type="button" className="btn-sm" onClick={() => setSure(null)}>Cancel</button>
            </div>
          ) : (
            <button type="button" className="btn-dark btn-sm" onClick={() => setSure(o.k)}>Send offer</button>
          )}
        </div>
      ))}
    </section>
  );
}

/** News for sellers: send a feature announcement (email + push) to the sellers it's for, once each. */
function NewsCard({ say }: { say: (m: string) => void }) {
  const demo: OwnerNews[] = [{ id: 'rate-card', title: 'Rate card and package photos', summary: 'Service providers can show their rate card and photos on each package, and clients book straight from them.', audience: 'service providers', subject: 'New: show your rate card and let clients book from it 📸', eligible: 12, sent: 0, waiting: 12 }];
  const { data, setData } = useLoad(() => ownerApi.news().then(r => r.news), demo, []);
  const [sure, setSure] = useState('');
  const [busy, setBusy] = useState('');
  const send = async (n: OwnerNews, test: boolean) => {
    setBusy(n.id + (test ? ':test' : ''));
    try {
      const r = LIVE ? await ownerApi.sendNews(n.id, test) : { sent: test ? 1 : n.waiting, skipped: 0, matched: n.eligible, test };
      if (test) say('Test sent to the AQUENORA inbox');
      else {
        say(r.sent ? `Sent to ${r.sent} ${n.audience}` : 'They all have it already');
        setData(list => list?.map(x => (x.id === n.id ? { ...x, sent: x.sent + r.sent, waiting: Math.max(0, x.waiting - r.sent) } : x)) ?? null);
      }
    } catch (e) { say(errText(e)); }
    setBusy('');
    setSure('');
  };
  if (!data?.length) return null;
  return (
    <section className="ow-card">
      <h3>News for sellers</h3>
      <p className="ow-muted">Tell sellers about new features: an email and a phone notification. Each seller gets each one once.</p>
      {data.map(n => (
        <div key={n.id} className="ow-news">
          <b>{n.title}</b>
          <small>{n.summary}</small>
          <small className="ow-news-subj">Email: “{n.subject}”</small>
          <small>{n.waiting > 0 ? `${n.waiting} ${n.audience} will get it` : `All ${n.eligible} ${n.audience} have it`}{n.sent > 0 && n.waiting > 0 ? ` (${n.sent} already have it)` : ''}</small>
          {n.waiting > 0 && (sure === n.id ? (
            <div className="ow-actions">
              <button type="button" className="btn-dark btn-sm" disabled={!!busy} onClick={() => send(n, false)}>{busy === n.id ? 'Sending…' : `Yes, send to ${n.waiting} ${n.audience}`}</button>
              <button type="button" className="btn-sm" onClick={() => setSure('')}>Cancel</button>
            </div>
          ) : (
            <div className="ow-actions">
              <button type="button" className="btn-dark btn-sm" onClick={() => setSure(n.id)}>Send to {n.audience}</button>
              <button type="button" className="btn-sm" disabled={!!busy} onClick={() => send(n, true)}>{busy === n.id + ':test' ? 'Sending…' : 'Send me a test'}</button>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}

/** "We're here to help": tell sellers to contact support, or offer to build their store / booking page. */
function HelpCard({ say }: { say: (m: string) => void }) {
  const [audience, setAudience] = useState<'all' | 'empty' | 'unverified' | 'new'>('empty');
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const r = LIVE ? await ownerApi.helpMessage(audience) : { sent: 4, skipped: 0, matched: 4 };
      say(r.sent ? `Sent to ${r.sent} ${r.sent === 1 ? 'seller' : 'sellers'}${r.skipped ? ` (${r.skipped} got it in the last 3 days)` : ''}` : r.matched ? 'They all got it in the last 3 days' : 'No sellers in that group');
    } catch (e) { say(errText(e)); }
    setBusy(false);
    setSure(false);
  };
  const groups: [typeof audience, string][] = [['empty', 'Nothing to sell yet'], ['unverified', 'Not verified'], ['new', 'New this week'], ['all', 'Everyone']];
  return (
    <section className="ow-card">
      <h3>Offer help to sellers</h3>
      <p className="ow-muted">Email and notify sellers: “Having trouble with the app? Reply and we'll sort it out. Want us to build your store or booking page? Send us your photos and prices.” Each seller gets it at most once every 3 days.</p>
      <div className="ow-chips ow-filters" role="radiogroup" aria-label="Who gets it">
        {groups.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={audience === k} className={audience === k ? 'on' : ''} onClick={() => { setAudience(k); setSure(false); }}>{l}</button>)}
      </div>
      {sure ? (
        <div className="ow-actions">
          <button type="button" className="btn-dark btn-sm" disabled={busy} onClick={send}>{busy ? 'Sending…' : `Yes, send to ${groups.find(g => g[0] === audience)![1].toLowerCase()}`}</button>
          <button type="button" className="btn-sm" onClick={() => setSure(false)}>Cancel</button>
        </div>
      ) : (
        <button type="button" className="btn-dark btn-sm" onClick={() => setSure(true)}>Send “We're here to help”</button>
      )}
    </section>
  );
}

/** "12 min ago", "3 h ago", "2 days ago". */
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

/** New sellers per day, last 14 days, as bars. */
function Signups({ days }: { days: { date: string; count: number }[] }) {
  const max = Math.max(1, ...days.map(d => d.count));
  const total = days.reduce((a, d) => a + d.count, 0);
  return (
    <section className="ow-card">
      <h3>New sellers, last 14 days <small className="ow-muted">· {total}</small></h3>
      <div className="ow-bars" role="img" aria-label={`${total} new sellers in the last 14 days`}>
        {days.map(d => (
          <span key={d.date} title={`${d.date}: ${d.count}`}>
            <i style={{ height: `${(d.count / max) * 100}%` }} />
          </span>
        ))}
      </div>
      <div className="ow-bars-x"><span>{new Date(days[0].date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span><span>Today</span></div>
    </section>
  );
}

function Stat({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className={'ow-stat' + (accent ? ' accent' : '')}>
      <span>{label}</span>
      <b>{value}</b>
      {sub && <small>{sub}</small>}
    </div>
  );
}

function TodoTab({ say }: { say: (m: string) => void }) {
  const v = useLoad(() => ownerApi.verifications().then(r => r.sellers), DEMO_SELLERS.filter(s => s.verification_status === 'pending'), []);
  const d = useLoad(() => ownerApi.disputes().then(r => r.disputes), DEMO_DISPUTES, []);
  const r = useLoad(() => ownerApi.reports().then(x => x.reports), DEMO_REPORTS, []);
  const rv = useLoad(() => ownerApi.reviewReports().then(x => x.reports), DEMO_REVIEW_REPORTS, []);
  const none = v.data?.length === 0 && d.data?.length === 0 && r.data?.length === 0 && rv.data?.length === 0;
  return (
    <>
      {none && <div className="ow-empty">✓ Nothing waiting for you. Nice.</div>}
      {!!v.data?.length && <h2 className="ow-h">Sellers to verify</h2>}
      {v.data?.map(s => (
        <VerifyItem key={s.id} s={s} done={msg => { say(msg); v.setData(list => list?.filter(x => x.id !== s.id) ?? null); }} />
      ))}
      {!!d.data?.length && <h2 className="ow-h">Disputes waiting for your decision</h2>}
      {d.data?.map(x => (
        <DisputeItem key={x.id} d={x} done={msg => { say(msg); d.setData(list => list?.filter(y => y.id !== x.id) ?? null); }} />
      ))}
      {!!r.data?.length && <h2 className="ow-h">Reported products</h2>}
      {r.data?.map(x => (
        <ReportItem key={x.report_id} r={x} done={msg => { say(msg); r.setData(list => list?.filter(y => y.report_id !== x.report_id) ?? null); }} />
      ))}
      {!!rv.data?.length && <h2 className="ow-h">Reported reviews</h2>}
      {rv.data?.map(x => (
        <ReviewReportItem key={x.id} r={x} done={msg => { say(msg); rv.setData(list => list?.filter(y => y.id !== x.id) ?? null); }} />
      ))}
      {[v.error, d.error, r.error, rv.error].filter(Boolean).map(e => <div key={e} className="form-error">{e}</div>)}
    </>
  );
}

const ID_LABEL: Record<string, string> = { nin: 'NIN', drivers_licence: "Driver's licence", passport: 'Passport', voters_card: "Voter's card", national_id: 'National ID' };

function VerifyItem({ s, done }: { s: OwnerSeller; done: (m: string) => void }) {
  const [docs, setDocs] = useState<{ id: string; kind: string }[] | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const v = s.verification ?? {};
  const act = async (decision: 'approve' | 'reject') => {
    if (decision === 'reject' && !reason.trim()) return setError('Say why, so the seller can fix it.');
    setBusy(true);
    try {
      if (LIVE) await ownerApi.reviewVerification(s.id, decision, reason.trim() || undefined);
      done(decision === 'approve' ? `${s.name} is verified` : `${s.name} was asked to fix it`);
    } catch (e) { setError(errText(e)); setBusy(false); }
  };
  const showDocs = async () => {
    if (!LIVE) return setDocs([{ id: 'a', kind: 'id' }, { id: 'b', kind: 'selfie' }]);
    try { setDocs((await ownerApi.documents(s.id)).documents); } catch (e) { setError(errText(e)); }
  };
  return (
    <article className="ow-card ow-item">
      <div className="ow-item-head"><b>{s.name}</b><span className="ow-tag">{v.type === 'registered' ? 'Business' : 'Individual'}</span></div>
      <div className="ow-muted">{s.handle}.aquenora.com · {s.email}</div>
      <dl className="ow-dl">
        {v.business_name && <><dt>Business</dt><dd>{v.business_name}{v.cac_number ? ` · ${v.cac_number}` : ''}</dd></>}
        {v.id_type && <><dt>ID</dt><dd>{ID_LABEL[v.id_type] ?? v.id_type}</dd></>}
        {v.socials && Object.keys(v.socials).length > 0 && <><dt>Socials</dt><dd>{Object.entries(v.socials).map(([k, h]) => `${k}: @${h}`).join(' · ')}</dd></>}
      </dl>
      {docs ? (
        <div className="ow-docs">{docs.map(x => <button key={x.id} type="button" className="btn-sm pickup-edit" onClick={() => LIVE && ownerApi.openDocument(s.id, x.id).catch(e => setError(errText(e)))}>Open {x.kind === 'cac' ? 'CAC' : x.kind === 'id' ? 'ID' : 'selfie'}</button>)}</div>
      ) : <button type="button" className="link-btn" onClick={showDocs}>See documents</button>}
      {rejecting && <textarea className="field ow-text" rows={2} placeholder="What should they fix? (they're emailed this)" value={reason} onChange={e => { setReason(e.target.value); setError(''); }} />}
      {error && <div className="form-error">{error}</div>}
      <div className="ow-actions">
        {rejecting ? (
          <>
            <button type="button" className="btn-sm pickup-edit" onClick={() => setRejecting(false)} disabled={busy}>Cancel</button>
            <button type="button" className="btn-dark btn-sm ow-danger" onClick={() => act('reject')} disabled={busy}>Send back</button>
          </>
        ) : (
          <>
            <button type="button" className="btn-sm pickup-edit" onClick={() => setRejecting(true)} disabled={busy}>Send back</button>
            <button type="button" className="btn-dark btn-sm ow-go" onClick={() => act('approve')} disabled={busy}>Approve</button>
          </>
        )}
      </div>
    </article>
  );
}

function DisputeItem({ d, done }: { d: OwnerDispute; done: (m: string) => void }) {
  const [text, setText] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const decide = async (outcome: 'refund_required' | 'seller') => {
    if (!text.trim()) return setError('Write your decision. Both the buyer and the shop are emailed it.');
    setBusy(true);
    try {
      if (LIVE) await ownerApi.decide(d.id, outcome, text.trim(), outcome === 'refund_required' && amount ? Number(amount) : undefined);
      done(outcome === 'seller' ? 'Decided for the shop' : 'Shop told to refund');
    } catch (e) { setError(errText(e)); setBusy(false); }
  };
  return (
    <article className="ow-card ow-item">
      <div className="ow-item-head"><b>Order #{d.order_display_id} · {d.reason_label}</b><span className="ow-tag warn">Escalated</span></div>
      <div className="ow-muted">{d.buyer_name} vs {d.seller?.name ?? 'shop'}</div>
      <div className="ow-thread">
        {d.messages.map((m, i) => <p key={i} className={'ow-msg ' + m.from}><b>{m.from === 'buyer' ? 'Buyer' : m.from === 'seller' ? 'Shop' : 'AQUENORA'}:</b> {m.text}</p>)}
      </div>
      <textarea className="field ow-text" rows={2} placeholder="Your decision and why" value={text} onChange={e => { setText(e.target.value); setError(''); }} />
      <input className="field ow-amount" inputMode="numeric" placeholder="Refund amount (if refunding)" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9]/g, ''))} />
      {error && <div className="form-error">{error}</div>}
      <div className="ow-actions">
        <button type="button" className="btn-sm pickup-edit" onClick={() => decide('seller')} disabled={busy}>Shop is right</button>
        <button type="button" className="btn-dark btn-sm ow-danger" onClick={() => decide('refund_required')} disabled={busy}>Shop must refund</button>
      </div>
    </article>
  );
}

const REASON_LABEL: Record<string, string> = { counterfeit: 'Fake', prohibited: 'Not allowed', misleading: 'Misleading', offensive: 'Offensive', scam: 'Scam', other: 'Other' };

function ReportItem({ r, done }: { r: OwnerReport; done: (m: string) => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const act = async (action: 'hide' | 'dismiss') => {
    if (action === 'hide' && !reason.trim()) return setError('Write why (the shop is emailed it).');
    setBusy(true);
    try {
      if (LIVE) await ownerApi.reviewReport(r.report_id, action, reason.trim() || undefined);
      done(action === 'hide' ? 'Product hidden' : 'Report dismissed');
    } catch (e) { setError(errText(e)); setBusy(false); }
  };
  return (
    <article className="ow-card ow-item">
      <div className="ow-report">
        {r.product?.thumbnail ? <img src={r.product.thumbnail} alt="" /> : <div className="ow-thumb" aria-hidden="true" />}
        <div>
          <b>{r.product?.title ?? 'Deleted product'}</b>
          <div className="ow-muted">{r.seller?.name} · reported {r.count}×</div>
          <div className="ow-reasons">{Object.entries(r.reasons).map(([k, n]) => <span key={k} className="ow-tag warn">{REASON_LABEL[k] ?? k}{n > 1 ? ` ×${n}` : ''}</span>)}</div>
        </div>
      </div>
      {r.notes.length > 0 && <div className="ow-thread">{r.notes.slice(0, 3).map((n, i) => <p key={i} className="ow-msg">“{n}”</p>)}</div>}
      <input className="field ow-text" placeholder="Why hide it? (sent to the shop)" value={reason} onChange={e => { setReason(e.target.value); setError(''); }} />
      {error && <div className="form-error">{error}</div>}
      <div className="ow-actions">
        <button type="button" className="btn-sm pickup-edit" onClick={() => act('dismiss')} disabled={busy}>It's fine</button>
        <button type="button" className="btn-dark btn-sm ow-danger" onClick={() => act('hide')} disabled={busy}>Hide product</button>
      </div>
    </article>
  );
}

function ReviewReportItem({ r, done }: { r: OwnerReviewReport; done: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const act = async (action: 'hide' | 'keep') => {
    setBusy(true);
    try {
      if (LIVE) await ownerApi.moderateReview(r.id, action);
      done(action === 'hide' ? 'Review hidden' : 'Review kept');
    } catch (e) { setError(errText(e)); setBusy(false); }
  };
  return (
    <article className="ow-card ow-item">
      <div className="ow-item-head"><b>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)} · {r.name}</b><span className="ow-tag">{r.seller?.name ?? 'Shop'}</span></div>
      <div className="ow-muted">{r.item_title}{r.seller ? ` · ${r.seller.handle}.aquenora.com` : ''}</div>
      {r.body && <p className="ow-msg">“{r.body}”</p>}
      {r.report_reason && <div className="ow-thread"><p className="ow-msg"><b>Shop says:</b> {r.report_reason}</p></div>}
      {error && <div className="form-error">{error}</div>}
      <div className="ow-actions">
        <button type="button" className="btn-sm pickup-edit" onClick={() => act('keep')} disabled={busy}>Keep it</button>
        <button type="button" className="btn-dark btn-sm ow-danger" onClick={() => act('hide')} disabled={busy}>Hide review</button>
      </div>
    </article>
  );
}

const FILTERS: [SellerFilter, string][] = [['all', 'All'], ['new', 'New this week'], ['unverified', 'Not verified'], ['pending', 'Waiting for check'], ['empty', 'Nothing to sell'], ['pro', 'Pro'], ['paused', 'Paused']];

function SellersTab({ say }: { say: (m: string) => void }) {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SellerFilter>('all');
  const demoMatch = (s: OwnerSeller) => {
    const now = Date.now();
    switch (filter) {
      case 'new': return now - new Date(s.created_at).getTime() < 7 * 86400000;
      case 'unverified': return s.verification_status === 'unverified' || s.verification_status === 'rejected';
      case 'pending': return s.verification_status === 'pending';
      case 'empty': return !!s.empty && !s.suspended_at;
      case 'pro': return !!s.pro_paid_until && new Date(s.pro_paid_until).getTime() > now;
      case 'paused': return !!s.suspended_at;
      default: return true;
    }
  };
  const { data, error, setData } = useLoad(() => ownerApi.sellers(query, filter).then(r => ({ list: r.sellers, total: r.total ?? r.sellers.length })), { list: DEMO_SELLERS, total: DEMO_SELLERS.length }, [query, filter]);
  const shown = LIVE ? data?.list : data?.list.filter(s => (!query || `${s.name} ${s.handle} ${s.email} ${s.city ?? ''}`.toLowerCase().includes(query.toLowerCase())) && demoMatch(s));
  const total = LIVE ? data?.total : shown?.length;
  const exportCsv = async () => {
    try {
      const blob = LIVE ? await ownerApi.exportSellers(filter) : new Blob(['Shop,Web address\n' + DEMO_SELLERS.map(s => `${s.name},${s.handle}.aquenora.com`).join('\n')], { type: 'text/csv' });
      const name = `aquenora-sellers-${new Date().toISOString().slice(0, 10)}.csv`;
      const file = new File([blob], name, { type: 'text/csv' });
      const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
      if (window.matchMedia?.('(pointer: coarse)').matches && nav.canShare?.({ files: [file] })) { await nav.share({ files: [file] }).catch(() => {}); return; }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) { say(errText(e)); }
  };
  return (
    <>
      <form className="ow-search" onSubmit={e => { e.preventDefault(); setQuery(q.trim()); }}>
        <input className="field" type="search" placeholder="Shop, web address, email or city" value={q} onChange={e => setQ(e.target.value)} />
        <button type="submit" className="btn-dark btn-sm">Find</button>
      </form>
      <div className="ow-chips ow-filters" role="group" aria-label="Show">
        {FILTERS.map(([k, l]) => <button key={k} type="button" className={filter === k ? 'on' : ''} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}
      </div>
      <div className="ow-listhead">
        <span className="ow-muted">{total ?? '…'} {total === 1 ? 'store' : 'stores'}</span>
        <button type="button" className="link-btn" onClick={exportCsv}>⬇ Spreadsheet</button>
      </div>
      {error && <div className="form-error">{error}</div>}
      {shown?.length === 0 && <p className="ow-muted">No stores found.</p>}
      {shown?.map(s => <SellerItem key={s.id} s={s} say={say} onChange={n => setData(d => d && { ...d, list: d.list.map(x => (x.id === s.id ? n : x)) })} />)}
    </>
  );
}

function SellerItem({ s, say, onChange }: { s: OwnerSeller; say: (m: string) => void; onChange: (s: OwnerSeller) => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const paused = !!s.suspended_at;
  const pro = !!s.pro_paid_until && new Date(s.pro_paid_until).getTime() > Date.now();
  const unverified = s.verification_status === 'unverified' || s.verification_status === 'rejected';
  const toggle = async () => {
    if (!paused && !reason.trim()) return setError('Write the reason (the seller is emailed it).');
    setBusy(true);
    try {
      if (LIVE) await ownerApi.suspend(s.id, !paused, paused ? undefined : reason.trim());
      onChange({ ...s, suspended_at: paused ? null : new Date().toISOString(), suspend_reason: paused ? null : reason.trim() });
      say(paused ? `${s.name} is open again` : `${s.name} is paused`);
      setOpen(false);
      setReason('');
    } catch (e) { setError(errText(e)); }
    setBusy(false);
  };
  const [remindedToday, setRemindedToday] = useState(false);
  const remind = async (again = false) => {
    try {
      const r = LIVE ? await ownerApi.remindOne(s.id, again) : { sent: again ? 1 : 0, due: true };
      if (r.sent) { say(again ? `Second reminder sent to ${s.name}` : `Reminder sent to ${s.name}`); setRemindedToday(false); }
      else if (r.due) { say(again ? `${s.name} was reminded in the last hour` : `${s.name} was already reminded today`); setRemindedToday(!again); }
      else say(`${s.name} has nothing to be reminded about`);
    } catch (e) { say(errText(e)); }
  };
  const place = [s.city, s.country_code].filter(Boolean).join(', ');
  const [country, setCountry] = useState(s.country_code);
  const moveCountry = async () => {
    if (country === s.country_code) return;
    if (!window.confirm(`Move ${s.name} to ${COUNTRIES.find(c => c.id === country)?.name ?? country}? Its currency changes too; prices aren't converted. Best for test stores.`)) return;
    try {
      if (LIVE) await ownerApi.changeCountry(s.id, country);
      onChange({ ...s, country_code: country });
      say(`${s.name} is now in ${COUNTRIES.find(c => c.id === country)?.name ?? country}`);
    } catch (e) { say(errText(e)); }
  };
  const what = s.bookings ? (s.services ? 'takes bookings' : 'no services yet') : `${s.products ?? 0} ${s.products === 1 ? 'product' : 'products'}`;
  return (
    <article className="ow-card ow-item">
      <button type="button" className="ow-seller" onClick={() => setOpen(v => !v)} aria-expanded={open}>
        <span>
          <b>{s.name}</b>
          <small>{place ? `📍 ${place} · ` : ''}{s.category ?? ''}</small>
          {s.products != null && <small>{what} · {s.orders ?? 0} {s.orders === 1 ? 'order' : 'orders'}{s.last_order_at ? ` · last ${new Date(s.last_order_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''}</small>}
        </span>
        <span className="ow-tags">
          {paused && <span className="ow-tag warn">Paused</span>}
          {s.verification_status === 'verified' ? <span className="ow-tag ok">Verified</span> : <span className="ow-tag">{s.verification_status}</span>}
          {pro && <span className="ow-tag pro">Pro</span>}
          {s.empty && !paused && <span className="ow-tag warn">Empty</span>}
        </span>
      </button>
      {open && (
        <div className="ow-seller-more">
          <div className="ow-muted">{s.handle}.aquenora.com · {s.email} · joined {new Date(s.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
          {paused && s.suspend_reason && <div className="ow-paused">Paused: {s.suspend_reason}</div>}
          <div className="ow-actions-row">
            <a className="btn-sm ow-act" href={`mailto:${s.email}`}>✉ Email</a>
            {s.whatsapp && <a className="btn-sm ow-act" href={`https://wa.me/${s.whatsapp}`} target="_blank" rel="noopener">WhatsApp</a>}
            <a className="btn-sm ow-act" href={`https://${s.handle}.aquenora.com`} target="_blank" rel="noopener">Open store ↗</a>
            {(s.empty || unverified) && !paused && (remindedToday
              ? <button type="button" className="btn-sm ow-act" onClick={() => remind(true)}>🔁 Send again</button>
              : <button type="button" className="btn-sm ow-act" onClick={() => remind()}>🔔 Remind</button>)}
          </div>
          <div className="ow-actions-row ow-country">
            <select className="field ow-text" aria-label="Country" value={country} onChange={e => setCountry(e.target.value)}>
              {COUNTRIES.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button type="button" className="btn-sm ow-act" disabled={country === s.country_code} onClick={moveCountry}>Change country</button>
          </div>
          {!paused && <input className="field ow-text" placeholder="Reason for pausing (emailed to the seller)" value={reason} onChange={e => { setReason(e.target.value); setError(''); }} />}
          {error && <div className="form-error">{error}</div>}
          <button type="button" className={'btn-dark btn-sm ' + (paused ? 'ow-go' : 'ow-danger')} onClick={toggle} disabled={busy}>{paused ? 'Open the store again' : 'Pause this store'}</button>
        </div>
      )}
    </article>
  );
}

/** "Admin login email": change the email this admin signs in with (no invites needed). */
function AdminEmail({ say }: { say: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address.');
    if (!password) return setError('Enter your current password.');
    if (!LIVE) { setOpen(false); say('Demo: admin email changed'); return; }
    setBusy(true);
    try {
      const r = await ownerApi.changeEmail(email.trim(), password);
      setOpen(false); setEmail(''); setPassword(''); setError('');
      say(`Admin login email is now ${r.email}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change it. Please try again.');
    }
    setBusy(false);
  };
  if (!open) return <button type="button" className="ow-act ow-email-open" onClick={() => setOpen(true)}>Change admin login email</button>;
  return (
    <section className="ow-card ow-email" aria-label="Admin login email">
      <h2 className="ow-h">Admin login email</h2>
      <p className="ow-muted">The new email is saved in small letters. Use it with the same password, here, in the app and on the full admin.</p>
      <input className="field ow-text" type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="New email" value={email} onChange={e => { setEmail(e.target.value); setError(''); }} />
      <input className="field ow-text" type="password" autoComplete="current-password" placeholder="Current password" value={password} onChange={e => { setPassword(e.target.value); setError(''); }} />
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="ow-actions-row">
        <button type="button" className="ow-act" onClick={() => { setOpen(false); setError(''); }}>Cancel</button>
        <button type="button" className="ow-act ow-go" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Change email'}</button>
      </div>
    </section>
  );
}

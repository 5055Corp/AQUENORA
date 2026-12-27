import { HELP, PAYOUT_COUNTRIES, SERVICE_CATEGORY } from '../data';
import { IOS_APP, SELL_PRO_HERE, shareLink, shareStore } from '../native';
import { bookingUrl } from './Business';
import { useEffect, useState } from 'react';
import { api, type VisitStats } from '../api';
import { useStore } from '../store';
import { demoVisits, visitChange, VisitsCards } from './Visits';
import { VerifyStatus } from './Verify';
import { InviteCard } from './InviteCard';
import { PrintPoster } from './PrintPoster';
import { daysLeft, formatPrice } from '../plan';

type Key = 'store' | 'product' | 'pay' | 'design' | 'share' | 'order';

export function Home() {
  const { s, set, flash, products, showHints, toggleHelp, fmt, fromUsd, shopNameShown, storeUrl, isMobile, h1Size, copyLink, shareWhatsApp, startOver, live, logOut, planInfo, startTrial } = useStore();

  const canPayOut = PAYOUT_COUNTRIES.includes(s.country);
  // Service providers get a booking checklist: services and bookings instead of products and orders.
  const svc = s.category === SERVICE_CATEGORY;
  const [svcCounts, setSvcCounts] = useState<{ services: number; bookings: number } | null>(() => (svc && !live ? { services: 1, bookings: 0 } : null));
  useEffect(() => {
    if (!svc || !live || !s.token) return;
    const day = (d: number) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
    Promise.all([api.services(s.token), api.bookings(s.token, day(-360), day(30))])
      .then(([a, b]) => setSvcCounts({ services: a.services.length, bookings: b.bookings.length }))
      .catch(() => {});
  }, [svc, live, s.token]);
  const checklist: { k: Key; label: string; done: boolean; action?: string; help?: string }[] = [
    { k: 'store', label: 'Create your store', done: true },
    svc
      ? { k: 'product', label: 'Add your first service', done: (svcCounts?.services ?? 0) > 0 || products.length > 0 }
      : { k: 'product', label: 'Add your first product', done: products.length > 0 },
    // Outside Nigeria, payouts are coming soon (see Financials → Get paid).
    ...(canPayOut ? [{ k: 'pay' as Key, label: 'Add your bank account so you can get paid', done: s.paystack, action: 'Add', help: HELP.checklistPay }] : []),
    { k: 'design', label: 'Choose how your store looks', done: s.designed, action: 'Choose' },
    { k: 'share', label: svc ? 'Share your booking link on WhatsApp or Instagram' : 'Share your store link on WhatsApp or Instagram', done: s.shared, action: 'Share', help: HELP.checklistShare },
    svc
      ? { k: 'order', label: 'Get your first booking', done: (svcCounts?.bookings ?? 0) > 0 || s.orders.length > 0 }
      : { k: 'order', label: 'Get your first order', done: s.orders.length > 0 },
  ];
  const [printing, setPrinting] = useState(false);
  const doneCount = checklist.filter(x => x.done).length;
  const total = checklist.length;

  const doItem = (k: Key) => {
    if (k === 'pay') {
      // The "Get paid" card on Financials: choose a bank and enter the account number.
      set({ tab: 'money' });
      window.setTimeout(() => document.getElementById('get-paid')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    }
    if (k === 'design') set({ tab: 'design' });
    if (k === 'share') { set({ shared: true }); copyMine(); flash('Link copied. Paste it in your WhatsApp status'); }
  };

  // Service providers share their booking link (the shop link is still shown under it).
  const bookingsOn = !!s.bookings?.enabled;
  const myLink = bookingsOn ? bookingUrl(storeUrl) : storeUrl;
  const copyMine = () => (bookingsOn ? navigator.clipboard?.writeText(myLink).catch(() => {}) : copyLink());
  const waMine = () => {
    if (!bookingsOn) return shareWhatsApp();
    const text = `Book an appointment with ${shopNameShown}: ${myLink}${myLink.includes('?') ? '&' : '?'}from=whatsapp`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };

  const salesUsd = s.orders.reduce((a, o) => a + o.usd, 0);
  // Live: real sales in the last 7 days, in the seller's own currency (cancelled orders don't count).
  const weekAgo = Date.now() - 7 * 86400000;
  const liveSales = s.orders
    .filter(o => o.status !== 'canceled' && o.created_at && new Date(o.created_at).getTime() >= weekAgo)
    .reduce((a, o) => a + (o.amount ?? 0), 0);
  // Store visits: counted on the store page (live), or sample numbers in the demo.
  const [visits, setVisits] = useState<VisitStats | null>(() => (live ? null : demoVisits()));
  useEffect(() => {
    if (!live || !s.token) return;
    api.visits(s.token).then(r => setVisits(r.visits)).catch(() => {});
  }, [live, s.token]);
  const ordersThisWeek = live
    ? s.orders.filter(o => o.status !== 'canceled' && o.created_at && new Date(o.created_at).getTime() >= weekAgo).length
    : Math.min(s.orders.length, 14);
  const change = visits ? visitChange(visits) : null;
  const stats = [
    { label: 'Sales this week', value: fmt(live ? liveSales : fromUsd(salesUsd)) },
    { label: 'Orders', value: String(s.orders.filter(o => o.status !== 'canceled').length) },
    { label: 'Store visits', value: visits ? String(visits.week) : '—', change },
  ];

  return (
    <>
      <div className="home-head">
        <h1 className="h1" style={{ fontSize: h1Size }}>{doneCount === total ? 'Welcome back' : 'Welcome'}, {shopNameShown}</h1>
        <p>Here's what to do next. {doneCount === total ? "You're all set." : `${total - doneCount} steps left.`}</p>
      </div>

      {s.suspended && (
        <section className="vf-status vf-todo suspended" role="alert">
          <b>Your store is paused by AQUENORA</b>
          <span>It's hidden from buyers and can't take payments. Reason: {s.suspended}</span>
          <a className="btn-dark btn-sm" href="mailto:support@aquenora.com?subject=My%20store%20is%20paused">Contact support</a>
        </section>
      )}

      {!s.staffName && <VerifyStatus compact />}

      {SELL_PRO_HERE && !s.staffName && planInfo && planInfo.plan.status !== 'paid' && (
        <section className="plan-banner">
          <div>
            <strong>
              {planInfo.plan.status === 'trial'
                ? `Pro trial: ${daysLeft(planInfo.plan.trial_ends_at)} days left`
                : "You're on the Free plan"}
            </strong>
            <span>
              {planInfo.plan.status === 'trial'
                ? `Upgrade for ${formatPrice(planInfo.price)} a month to keep your charts and own domain, and remove "Powered by AQUENORA".`
                : `Get full financial charts, your own domain and a lower ${planInfo.settings.pro_commission_percent}% service fee for your customers with Pro.`}
            </span>
          </div>
          <div className="share-btns">
            {!planInfo.plan.trial_used && (
              <button type="button" className="btn-dark btn-sm" onClick={() => startTrial()}>Try Pro free</button>
            )}
            <button type="button" className="ob-back btn-sm" onClick={() => set({ tab: 'plan' })}>See plans</button>
          </div>
        </section>
      )}

      <section className="card checklist">
        <div className="cl-head">
          <div>{svc ? 'Get to your first booking' : 'Get to your first sale'}</div>
          <div>{doneCount} of {total} done</div>
        </div>
        <div className="progress"><div style={{ width: Math.round((doneCount / total) * 100) + '%' }} /></div>
        <div className="cl-items">
          {checklist.map(x => {
            const hasHelp = showHints && !x.done && !!x.help;
            const helpOpen = hasHelp && !!s.help['c' + x.k];
            return (
              <div key={x.k} className="cl-item">
                <div className="cl-row">
                  <div
                    className="cl-dot"
                    aria-hidden
                    style={{ background: x.done ? 'var(--go)' : 'transparent', borderColor: x.done ? 'var(--go)' : 'var(--dash)' }}
                  >
                    {x.done ? '✓' : ''}
                  </div>
                  <div className="cl-text">
                    <span style={{ color: x.done ? 'var(--done)' : 'var(--ink)' }}>
                      {x.label}<span className="sr-only">{x.done ? ' (done)' : ''}</span>
                    </span>
                    {hasHelp && (
                      <button type="button" className="link-btn" aria-expanded={helpOpen} onClick={() => toggleHelp('c' + x.k)}>
                        {helpOpen ? 'Hide explanation' : 'Why this matters'}
                      </button>
                    )}
                  </div>
                  {!x.done && x.action && (
                    <button type="button" className="btn-dark btn-sm" onClick={() => doItem(x.k)}>{x.action}</button>
                  )}
                </div>
                {helpOpen && <div className="help-box cl-help">{x.help}</div>}
              </div>
            );
          })}
        </div>
      </section>

      {/* Set up: bring friends (3 live shops = a free month for everyone, see InviteCard). */}
      {!s.staffName && checklist.find(x => x.k === 'product')?.done && <InviteCard compact />}

      {/* Still setting up: AQUENORA can help, or build the store / booking page for them. */}
      {doneCount < total && (
        <section className="card help-card">
          <div className="help-card-text">
            <b>Need a hand? 💜</b>
            <span>{svc
              ? 'Send us your services, prices and a few photos and we’ll set up your booking page for you. Stuck on anything in the app? We’re here to help.'
              : 'Send us your product photos and prices and we’ll set up your store for you. Stuck on anything in the app? We’re here to help.'}</span>
          </div>
          <div className="share-btns">
            <a className="btn-dark btn-sm" href={`mailto:support@aquenora.com?subject=${encodeURIComponent(`Please set up my ${svc ? 'booking page' : 'store'}: ${s.shopName}`)}&body=${encodeURIComponent(`Hi AQUENORA,\n\nPlease help me set up my ${svc ? 'booking page' : 'store'}. I'll send my ${svc ? 'services, prices and photos' : 'product photos, prices and logo'}.\n\nMy shop: ${s.shopName}\nPhone/WhatsApp: \n`)}`}>{svc ? 'Build my booking page' : 'Build my store for me'}</a>
            <a className="ob-back btn-sm" href={`mailto:support@aquenora.com?subject=${encodeURIComponent(`Help with ${s.shopName}`)}`}>Get help</a>
          </div>
        </section>
      )}

      <div className="stats">
        {stats.map(st => (
          <div key={st.label} className="card stat">
            <div>{st.label}</div>
            <div style={{ fontSize: isMobile ? 19 : 26 }}>{st.value}</div>
            {'change' in st && st.change && <div className={'vs-change' + (st.change.up ? '' : ' down')}>{st.change.text}</div>}
          </div>
        ))}
      </div>
      {visits && <VisitsCards visits={visits} ordersThisWeek={ordersThisWeek} />}

      <section className="share">
        <div className="share-title">{bookingsOn ? 'Your booking link' : 'Your store link'}</div>
        <div className="share-url">{bookingsOn ? myLink.replace(/^https?:\/\//, '') : myLink}</div>
        {bookingsOn && <div className="share-sub">Customers pick a service and time, and pay. Your shop: {storeUrl.replace(/^https?:\/\//, '')}</div>}
        <div className="share-btns">
          <button
            type="button"
            className="share-wa"
            onClick={() => { set({ shared: true }); waMine(); flash('Opening WhatsApp with your link…'); }}
          >
            Share on WhatsApp
          </button>
          {IOS_APP ? (
            <button type="button" className="share-copy" onClick={() => { set({ shared: true }); (bookingsOn ? shareLink(myLink, `Book an appointment with ${shopNameShown}`) : shareStore(storeUrl, shopNameShown)).catch(() => {}); }}>
              Share…
            </button>
          ) : (
            <button type="button" className="share-copy" onClick={() => { set({ shared: true }); copyMine(); flash('Link copied'); }}>
              Copy link
            </button>
          )}
          <a className="share-copy share-view" href={myLink} target="_blank" rel="noopener">
            {bookingsOn ? 'View booking page' : 'View my store'}
          </a>
          <button type="button" className="share-copy" onClick={() => setPrinting(true)}>
            {bookingsOn && svc ? 'Print my booking poster' : 'Print my poster'}
          </button>
        </div>
      </section>
      {printing && <PrintPoster onClose={() => setPrinting(false)} />}

      {live ? (
        <button type="button" className="ob-skip" onClick={() => logOut()}>
          Log out{s.email ? ` (${s.email})` : ''}
        </button>
      ) : (
        <button
          type="button"
          className="ob-skip"
          onClick={() => { if (window.confirm('Clear this store and start setup again?')) startOver(); }}
        >
          Start over
        </button>
      )}
    </>
  );
}

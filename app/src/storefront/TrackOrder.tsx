import { useEffect, useState } from 'react';
import { fetchTracking, LIVE, type TrackedOrder } from '../api';
import { STORE_FONTS, type StoreDesign } from '../design';
import { ProblemPanel } from './ProblemPanel';
import { SellLine, type Sell } from './SellLine';

type Step = { label: string; detail: string };

/** The steps an order goes through, and which one it's on. */
function stepsOf(o: TrackedOrder['order'], shop: string): { steps: Step[]; at: number; headline: string } {
  if (o.fulfillment === 'digital') {
    return { steps: [{ label: 'Paid', detail: new Date(o.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }) }, { label: 'Ready to download', detail: 'Your files are below' }], at: 1, headline: 'Your downloads are ready' };
  }
  const made = !!o.made_to_order_days;
  const paidOn = new Date(o.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
  const ready = made ? new Date(new Date(o.created_at).getTime() + o.made_to_order_days! * 86400000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
  const first: Step = { label: 'Paid', detail: paidOn };
  const making: Step = made ? { label: 'Being made', detail: `Made to order · ready by about ${ready}` } : { label: o.fulfillment === 'pickup' ? 'Being prepared' : 'Being packed', detail: `${shop} has your order` };
  if (o.fulfillment === 'pickup') {
    const steps = [first, making, { label: 'Ready to pick up', detail: o.pickup_address ?? 'At the shop' }, { label: 'Collected', detail: 'Enjoy!' }];
    const at = o.status === 'collected' ? 3 : o.status === 'ready' ? 2 : 1;
    const headline = ['', made ? 'Your order is being made' : 'Your order is being prepared', 'Ready to pick up', 'Collected. Enjoy!'][at];
    return { steps, at, headline };
  }
  const steps = [first, making, { label: 'On the way', detail: o.shipping ? `${o.shipping.name}${o.shipping.days ? ` · ${o.shipping.days}` : ''}` : `${shop} is arranging delivery` }, { label: 'Delivered', detail: o.place ?? '' }];
  const at = o.status === 'delivered' ? 3 : o.status === 'shipped' ? 2 : 1;
  const headline = ['', made ? 'Your order is being made' : 'Your order is being packed', 'Your order is on the way', 'Delivered. Enjoy!'][at];
  return { steps, at, headline };
}

/** Demo mode: a sample order, so the page can be previewed without a backend. */
const DEMO: TrackedOrder = {
  order: {
    display_id: 1051, created_at: new Date(Date.now() - 86400000).toISOString(), status: 'new', fulfillment: 'delivery', currency_code: 'ngn',
    items: [{ title: 'Bone straight wig (20 inch, Honey blonde)', quantity: 1, unit_price: 65000, note: 'Medium cap, please add baby hairs' }],
    total: 65000, shipping: { name: 'Lagos delivery', price: 0, days: '1-2 days' }, made_to_order_days: 5, place: 'Lekki, Lagos', pickup_address: null,
  },
  store: { name: '', handle: '', whatsapp: '2348012345678' },
  dispute: null,
};

const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Digital products: the buyer's files (a few downloads each) and links. */
function Downloads({ d, c }: { d: NonNullable<TrackedOrder['downloads']>; c: StoreDesign['colors'] }) {
  const until = new Date(d.expires_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return (
    <section className="tr-items tr-dl" style={{ background: c.card }} aria-labelledby="tr-dl-h">
      <h2 id="tr-dl-h" className="tr-dl-h">Your downloads</h2>
      {d.files.map(f => (
        <div key={f.id} className="tr-dl-row">
          <span className="tr-dl-ic" aria-hidden="true">{(f.name.split('.').pop() ?? 'file').slice(0, 4).toUpperCase()}</span>
          <span className="tr-dl-name"><b>{f.name}</b><small>{kb(f.size)} · {f.left} {f.left === 1 ? 'download' : 'downloads'} left</small></span>
          {d.expired || f.left <= 0
            ? <span className="tr-dl-off">{d.expired ? 'Expired' : 'Used up'}</span>
            : <a className="tr-dl-go" href={f.url} style={{ background: c.accent, color: c.accent_text }} download>Download</a>}
        </div>
      ))}
      {d.links.map((l, i) => (
        <div key={i} className="tr-dl-row">
          <span className="tr-dl-ic" aria-hidden="true">🔗</span>
          <span className="tr-dl-name"><b>{l.item}</b><small>Your link from the shop</small></span>
          <a className="tr-dl-go" href={l.url} target="_blank" rel="noopener noreferrer" style={{ background: c.accent, color: c.accent_text }}>Open</a>
        </div>
      ))}
      {d.files.length > 0 && <p className="tr-dl-note">{d.expired ? 'These downloads have expired. Reply to your order email and the shop can help.' : `Each file can be downloaded 5 times, until ${until}. Save them on your phone or computer.`}</p>}
    </section>
  );
}

const DEMO_DIGITAL: TrackedOrder = {
  order: { display_id: 1052, created_at: new Date().toISOString(), status: 'delivered', fulfillment: 'digital', currency_code: 'ngn', items: [{ title: 'Ankara Sewing Patterns – Volume 1', quantity: 1, unit_price: 7500, note: null }], total: 7500, shipping: null, made_to_order_days: null, place: null, pickup_address: null },
  store: { name: '', handle: '', whatsapp: null },
  dispute: null,
  downloads: {
    files: [
      { id: 'a', name: 'Sewing-patterns-vol1.pdf', size: 18 * 1048576, mime: 'application/pdf', item: 'Ankara Sewing Patterns – Volume 1', left: 5, url: '#' },
      { id: 'b', name: 'Printable-sizes-A4.zip', size: 42 * 1048576, mime: 'application/zip', item: 'Ankara Sewing Patterns – Volume 1', left: 5, url: '#' },
    ],
    links: [], expires_at: new Date(Date.now() + 30 * 86400000).toISOString(), expired: false,
  },
};

/** "Track my order": opened from the link in the buyer's confirmation email (?track=...). */
export function TrackOrder({ token, design: d, shopName, verified, fmt, onBack, sell = null }: {
  token: string;
  design: StoreDesign;
  shopName: string;
  verified: boolean;
  fmt: (n: number) => string;
  onBack: () => void;
  /** "Sell like this on AQUENORA" (Free shops only). */
  sell?: Sell | null;
}) {
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'ready'; data: TrackedOrder } | { kind: 'error'; message: string }>(() =>
    LIVE ? { kind: 'loading' } : { kind: 'ready', data: token === 'demo-digital' ? DEMO_DIGITAL : DEMO },
  );
  useEffect(() => {
    if (!LIVE) return;
    fetchTracking(token)
      .then(data => setState({ kind: 'ready', data }))
      .catch(e => setState({ kind: 'error', message: e instanceof Error ? e.message : 'Your order could not be loaded.' }));
  }, [token]);
  const c = d.colors;
  const heading = STORE_FONTS[d.fonts.heading].family;

  return (
    <div className="tr" style={{ background: c.background, color: c.text }}>
      <header className="tr-head" style={{ background: c.accent, color: c.accent_text }}>
        <div className="tr-shop" style={{ fontFamily: heading }}>{shopName}</div>
        {verified && <div className="tr-verified">✓ Verified seller</div>}
      </header>
      <main className="tr-main">
        {state.kind === 'loading' && <p role="status">Finding your order…</p>}
        {state.kind === 'error' && <p role="alert">{state.message}</p>}
        {state.kind === 'ready' && (() => {
          const o = state.data.order;
          if (o.status === 'canceled') {
            return (
              <>
                <div className="tr-no">ORDER #{o.display_id}</div>
                <h1 className="tr-h">This order was cancelled</h1>
                <p>If you didn't expect this, contact {shopName}.</p>
              </>
            );
          }
          const { steps, at, headline } = stepsOf(o, shopName);
          const wa = state.data.store.whatsapp;
          const unpaid = o.pay_direct?.status === 'awaiting';
          return (
            <>
              <div className="tr-no">ORDER #{o.display_id}</div>
              <h1 className="tr-h">{unpaid ? `Waiting for your payment to ${shopName}` : headline}</h1>
              {unpaid && (
                <section className="tr-items" style={{ background: c.card }}>
                  <p>Send <b>{o.total.toLocaleString()} {o.currency_code.toUpperCase()}</b> to {shopName}, with <b>Order {o.display_id}</b> as the reference:</p>
                  {o.pay_direct?.details && <div className="sp-payto">{o.pay_direct.details}</div>}
                  <p>{shopName} will confirm here once the money arrives, then get your order ready.</p>
                </section>
              )}
              <ol className="tr-steps" style={{ background: c.card }}>
                {steps.map((s, i) => (
                  <li key={s.label} className={i < at || (i === at && at === steps.length - 1) ? 'done' : i === at ? 'now' : 'todo'} aria-current={i === at ? 'step' : undefined}>
                    <span className="tr-dot" style={i === at && at < steps.length - 1 ? { background: c.accent, boxShadow: `0 0 0 6px ${c.accent}33` } : undefined}>{i < at || (i === at && at === steps.length - 1) ? '✓' : ''}</span>
                    <span><b>{s.label}</b><small>{s.detail}</small></span>
                  </li>
                ))}
              </ol>
              {o.tracking && (
                <section className="tr-items tr-dl" style={{ background: c.card }} aria-label="Courier tracking">
                  <div className="tr-dl-row">
                    <span className="tr-dl-ic" aria-hidden="true">📦</span>
                    <span className="tr-dl-name"><b>{o.tracking.carrier_name}</b><small>Tracking number {o.tracking.number}</small></span>
                    {o.tracking.url && (
                      <a className="tr-dl-go" href={o.tracking.url} target="_blank" rel="noopener noreferrer" style={{ background: c.accent, color: c.accent_text }}>Track parcel</a>
                    )}
                  </div>
                </section>
              )}
              <section className="tr-items" style={{ background: c.card }}>
                {o.items.map((it, n) => (
                  <div key={n} className="tr-item">
                    <div><b>{it.title}</b>{it.quantity > 1 ? ` ×${it.quantity}` : ''}</div>
                    {it.note && <small>Your note: {it.note}</small>}
                  </div>
                ))}
                {o.discount && <div className="tr-item"><div>Discount ({o.discount.code})</div><small>−{fmt(o.discount.amount)}</small></div>}
                {!!o.service_fee && <div className="tr-item"><div>Service fee</div><small>{fmt(o.service_fee)}</small></div>}
                <div className="tr-total"><span>Paid</span><span>{fmt(o.total)}</span></div>
              </section>
              {state.data.downloads && <Downloads d={state.data.downloads} c={c} />}
              <ProblemPanel token={token} initial={state.data.dispute} shop={shopName} accent={c.accent} accentText={c.accent_text} ink={c.text} card={c.card} money={fmt} />
              {wa && (
                <a className="tr-wa" href={`https://wa.me/${wa}?text=${encodeURIComponent(`Hi ${shopName}, about my order #${o.display_id}`)}`} target="_blank" rel="noreferrer" style={{ color: c.text, borderColor: c.text + '33' }}>
                  Contact {shopName} on WhatsApp
                </a>
              )}
            </>
          );
        })()}
        <button type="button" className="tr-back" style={{ color: c.text }} onClick={onBack}>← Back to {shopName}</button>
        <div className="tr-brand">AQUENORA</div>
        {/* Not while the buyer has a problem open with the order. */}
        <SellLine sell={state.kind === 'ready' && state.data.dispute ? null : sell} from="track" color={c.text} services={false} />
      </main>
    </div>
  );
}

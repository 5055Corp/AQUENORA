// Business → Discount codes: codes customers type at checkout (or on the booking page), with uses and sales.
import { useEffect, useState } from 'react';
import { api, type Discount, type DiscountInput, type Service } from '../api';
import { useStore } from '../store';

const DEMO: Discount[] = [
  { id: 'dd1', code: 'DETTY10', kind: 'percent', value: 10, applies_to: 'all', item_ids: [], ends_at: '2026-12-31T22:59:00.000Z', min_order: null, once_per_customer: false, max_uses: null, active: true, status: 'active', uses: 14, sales: 62000, created_at: null },
  { id: 'dd2', code: 'WELCOME2K', kind: 'amount', value: 2000, applies_to: 'all', item_ids: [], ends_at: null, min_order: 20000, once_per_customer: true, max_uses: null, active: true, status: 'active', uses: 6, sales: 148000, created_at: null },
  { id: 'dd3', code: 'EASTER15', kind: 'percent', value: 15, applies_to: 'chosen', item_ids: [], ends_at: '2026-04-21T22:59:00.000Z', min_order: null, once_per_customer: false, max_uses: null, active: true, status: 'ended', uses: 31, sales: 410000, created_at: null },
];

const STATUS: Record<Discount['status'], string> = { active: 'Active', paused: 'Paused', ended: 'Ended', used_up: 'Used up' };
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export function Discounts({ onBack }: { onBack: () => void }) {
  const { s, live, h1Size, fmt, flash } = useStore();
  const [list, setList] = useState<Discount[] | null>(live ? null : DEMO);
  const [editing, setEditing] = useState<Discount | 'new' | null>(null);

  useEffect(() => {
    if (live && s.token) api.discounts(s.token).then(r => setList(r.discounts)).catch(e => flash(e instanceof Error ? e.message : 'Could not load your codes.'));
  }, [live, s.token, flash]);
  useEffect(() => { window.scrollTo(0, 0); }, [editing]);

  if (editing) {
    return (
      <DiscountForm
        discount={editing === 'new' ? null : editing}
        onDone={saved => {
          if (saved) setList(l => (l?.some(d => d.id === saved.id) ? l.map(d => (d.id === saved.id ? saved : d)) : [saved, ...(l ?? [])]));
          setEditing(null);
        }}
        onDelete={id => { setList(l => l?.filter(d => d.id !== id) ?? null); setEditing(null); }}
      />
    );
  }

  const describe = (d: Discount) => {
    const off = d.kind === 'percent' ? `${d.value}% off` : `${fmt(d.value)} off`;
    const what = d.applies_to === 'chosen' ? 'chosen items' : 'everything';
    return d.min_order ? `${off} orders over ${fmt(d.min_order)}` : `${off} ${what}`;
  };
  const meta = (d: Discount) => [
    d.status === 'ended' && d.ends_at ? `Ended ${day(d.ends_at)}` : d.ends_at ? `Ends ${day(d.ends_at)}` : 'No end date',
    `Used ${d.uses} ${d.uses === 1 ? 'time' : 'times'}`,
    d.sales > 0 ? `${fmt(d.sales)} in sales` : d.once_per_customer ? 'Once per customer' : '',
  ].filter(Boolean).join(' · ');

  return (
    <div className="biz">
      <button type="button" className="biz-back" onClick={onBack}>‹ Business</button>
      <h1 className="h1" style={{ fontSize: h1Size }}>Discount codes</h1>
      <p className="biz-sub">Give customers a code to share on WhatsApp or Instagram. They type it at checkout.</p>
      <button type="button" className="btn-dark biz-wide dsc-new" onClick={() => setEditing('new')}>+ New discount code</button>
      {list === null && <p className="bk-empty">Loading…</p>}
      {list?.length === 0 && (
        <div className="card rvs-empty"><b>No codes yet</b><p>Make one for a sale, a festive season or your first customers. Codes show on orders, so you can see which posts brought sales.</p></div>
      )}
      {list?.map(d => (
        <button type="button" key={d.id} className={'card dsc-card' + (d.status === 'active' ? '' : ' dsc-off')} onClick={() => setEditing(d)}>
          <span className="dsc-top"><span className="dsc-code">{d.code}</span><span className={'dsc-badge dsc-' + d.status}>{STATUS[d.status]}</span></span>
          <b className="dsc-what">{describe(d)}</b>
          <small className="dsc-meta">{meta(d)}</small>
        </button>
      ))}
    </div>
  );
}

type Item = { id: string; name: string };

function DiscountForm({ discount, onDone, onDelete }: { discount: Discount | null; onDone: (d: Discount | null) => void; onDelete: (id: string) => void }) {
  const { s, live, h1Size, flash, country, storeUrl, fmt, products } = useStore();
  const sym = country.sym.trim();
  const [f, setF] = useState<DiscountInput>(discount ?? { code: '', kind: 'percent', value: 10, applies_to: 'all', item_ids: [], ends_at: null, min_order: null, once_per_customer: false, max_uses: null, active: true });
  const [services, setServices] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (p: Partial<DiscountInput>) => { setF({ ...f, ...p }); setError(''); };
  const bookingsOn = !!s.bookings?.enabled;

  useEffect(() => {
    if (live && bookingsOn && s.token) api.services(s.token).then(r => setServices(r.services.map((x: Service) => ({ id: x.id, name: x.name })))).catch(() => {});
  }, [live, bookingsOn, s.token]);
  const items: Item[] = [
    // Demo products have no id yet: their name stands in.
    ...products.filter(p => p.id || !live).map(p => ({ id: p.id ?? `demo-${p.name}`, name: p.name })),
    ...services,
  ];
  const chosen = new Set(f.item_ids ?? []);
  const toggle = (id: string) => set({ item_ids: chosen.has(id) ? [...chosen].filter(x => x !== id) : [...chosen, id] });

  const endDate = f.ends_at ? new Date(f.ends_at).toISOString().slice(0, 10) : '';
  const shareLink = `${storeUrl}${storeUrl.includes('?') ? '&' : '?'}code=${encodeURIComponent(f.code || 'CODE')}`;

  const save = async (patch: Partial<DiscountInput> = {}) => {
    const body: DiscountInput = { ...f, ...patch, code: f.code.trim().toUpperCase().replace(/\s+/g, '') };
    if (!/^[A-Z0-9_-]{3,20}$/.test(body.code)) return setError('Use 3 to 20 letters or numbers for the code, no spaces.');
    if (!body.value || body.value <= 0) return setError('Enter how much off.');
    if (body.kind === 'percent' && body.value > 100) return setError("A discount can't be more than 100%.");
    if (body.applies_to === 'chosen' && !body.item_ids?.length) return setError('Choose at least one product or service.');
    setBusy(true);
    try {
      let saved: Discount;
      if (!live) {
        saved = { ...(discount ?? { id: 'dd' + Date.now(), uses: 0, sales: 0, created_at: null }), ...body, item_ids: body.item_ids ?? [], ends_at: body.ends_at ?? null, min_order: body.min_order ?? null, max_uses: body.max_uses ?? null, once_per_customer: !!body.once_per_customer, active: body.active !== false, status: body.active === false ? 'paused' : 'active' } as Discount;
      } else {
        saved = discount ? (await api.updateDiscount(s.token, discount.id, body)).discount : (await api.addDiscount(s.token, body)).discount;
      }
      flash(discount ? 'Code saved' : `${saved.code} is ready to share`);
      onDone(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!discount || !window.confirm(`Delete ${discount.code}? Customers won't be able to use it. Past orders keep their discount.`)) return;
    if (live) await api.deleteDiscount(s.token, discount.id).catch(() => {});
    flash('Code deleted');
    onDelete(discount.id);
  };
  const copy = () => { navigator.clipboard?.writeText(shareLink).catch(() => {}); flash('Link copied'); };

  return (
    <div className="biz">
      <button type="button" className="biz-back" onClick={() => onDone(null)}>‹ Discount codes</button>
      <h1 className="h1" style={{ fontSize: h1Size }}>{discount ? discount.code : 'New discount code'}</h1>
      {discount && <p className="biz-sub">Used {discount.uses} {discount.uses === 1 ? 'time' : 'times'}{discount.sales > 0 ? ` · ${fmt(discount.sales)} in sales` : ''}</p>}
      <div className="card biz-card">
        <label className="biz-field"><span>Code</span><input className="field dsc-input" value={f.code} maxLength={20} placeholder="e.g. DETTY10" autoCapitalize="characters" autoCorrect="off" spellCheck={false} onChange={e => set({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') })} /></label>
        <span className="biz-field"><span>Discount</span></span>
        <div className="dsc-seg" role="group" aria-label="Discount type">
          <button type="button" aria-pressed={f.kind === 'percent'} className={f.kind === 'percent' ? 'on' : ''} onClick={() => set({ kind: 'percent' })}>% off</button>
          <button type="button" aria-pressed={f.kind === 'amount'} className={f.kind === 'amount' ? 'on' : ''} onClick={() => set({ kind: 'amount' })}>{sym} off</button>
        </div>
        <label className="biz-field biz-unit">
          {f.kind === 'amount' && <span>{sym}</span>}
          <input className="field" inputMode="numeric" aria-label={f.kind === 'percent' ? 'Percent off' : 'Amount off'} value={f.value || ''} placeholder="0" onChange={e => set({ value: Number(e.target.value.replace(/[^0-9]/g, '')) })} />
          {f.kind === 'percent' && <span>%</span>}
        </label>
        <span className="biz-field"><span>Applies to</span></span>
        <div className="dsc-seg" role="group" aria-label="Applies to">
          <button type="button" aria-pressed={f.applies_to === 'all'} className={f.applies_to === 'all' ? 'on' : ''} onClick={() => set({ applies_to: 'all' })}>Everything</button>
          <button type="button" aria-pressed={f.applies_to === 'chosen'} className={f.applies_to === 'chosen' ? 'on' : ''} onClick={() => set({ applies_to: 'chosen' })}>{bookingsOn ? 'Chosen items' : 'Chosen products'}</button>
        </div>
        {f.applies_to === 'chosen' && (
          <div className="dsc-items">
            {items.length === 0 && <p className="biz-note">Add products{bookingsOn ? ' or services' : ''} first, then choose them here.</p>}
            {items.map(i => (
              <label key={i.id} className="dsc-item"><input type="checkbox" checked={chosen.has(i.id)} onChange={() => toggle(i.id)} /><span>{i.name}</span></label>
            ))}
          </div>
        )}
        <div className="biz-two">
          <label className="biz-field"><span>Ends (optional)</span><input className="field" type="date" value={endDate} onChange={e => set({ ends_at: e.target.value ? new Date(`${e.target.value}T23:59:00`).toISOString() : null })} /></label>
          <label className="biz-field"><span>Min. order{sym ? ` (${sym})` : ''}</span><input className="field" inputMode="numeric" placeholder="None" value={f.min_order || ''} onChange={e => set({ min_order: Number(e.target.value.replace(/[^0-9]/g, '')) || null })} /></label>
        </div>
        <label className="set-switch biz-switch">
          <span><b>Once per customer</b></span>
          <input type="checkbox" role="switch" checked={!!f.once_per_customer} onChange={e => set({ once_per_customer: e.target.checked })} />
          <span className="set-switch-ui" aria-hidden="true" />
        </label>
        <label className="set-switch biz-switch">
          <span><b>Limit total uses</b></span>
          <input type="checkbox" role="switch" checked={f.max_uses != null} onChange={e => set({ max_uses: e.target.checked ? 50 : null })} />
          <span className="set-switch-ui" aria-hidden="true" />
        </label>
        {f.max_uses != null && (
          <label className="biz-field biz-unit"><input className="field" inputMode="numeric" aria-label="Total uses" value={f.max_uses || ''} onChange={e => set({ max_uses: Math.max(1, Number(e.target.value.replace(/[^0-9]/g, '')) || 1) })} /><span>uses in total</span></label>
        )}
        {discount && (
          <label className="set-switch biz-switch">
            <span><b>Code is on</b><small>Turn off to pause it without deleting</small></span>
            <input type="checkbox" role="switch" checked={f.active !== false} onChange={e => set({ active: e.target.checked })} />
            <span className="set-switch-ui" aria-hidden="true" />
          </label>
        )}
        {error && <div className="form-error" role="alert">{error}</div>}
        <button type="button" className="btn-dark biz-wide" disabled={busy} onClick={() => save()}>{busy ? 'Saving…' : discount ? 'Save' : 'Save code'}</button>
        {f.code.length >= 3 && (
          <div className="dsc-share">
            <span>Share link (fills the code in for customers)</span>
            <span className="biz-link small">{shareLink.replace(/^https?:\/\//, '')}</span>
            <button type="button" className="btn-sm pickup-edit" onClick={copy}>Copy link</button>
          </div>
        )}
        {discount && <button type="button" className="link-btn biz-more" onClick={remove}>Delete this code</button>}
      </div>
    </div>
  );
}

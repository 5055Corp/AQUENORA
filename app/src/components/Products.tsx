import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SERVICE_CATEGORY, type Product } from '../data';
import { PRODUCT_CATEGORIES, SUBCATEGORIES } from '../categories';
import { demoCost } from '../demo';
import { useStore } from '../store';
import { PhotoStrip } from './PhotoStrip';
import { ParcelPicker } from './ParcelPicker';
import type { Parcel } from '../shipping';
import { cleanSettings, OptionsEditor, optionsProblem, type OptionSettings } from './OptionsEditor';
import { fromPrice, variesInPrice } from '../options';
import { CollectionPicker, CollectionsCard } from './Collections';
import { ImportProducts } from './ImportProducts';
import { DigitalEditor, digitalProblem, sizeText } from './DigitalEditor';
import { ApiError, type Digital, type PhotoAllowance } from '../api';
// The iPhone app never mentions Pro (App Store rule 3.1.1).
import { canSharePictures, SELL_PRO_HERE } from '../native';
import { MakePost, type PostItem } from './MakePost';
import { DEFAULT_WARN_AT, lowItems, lowText } from '../lowStock';

export function Products() {
  const { s, set, addProduct, setProductCost, setProductImages, products, fmt, country, h1Size, live, uploadPhoto, suggestProduct, photoAllowance, storeUrl } = useStore();
  const [editing, setEditing] = useState<number | null>(null);
  const [posting, setPosting] = useState<Product | null>(null);
  const [restocking, setRestocking] = useState<number | null>(null);
  const [lowOnly, setLowOnly] = useState(false);
  const lowCount = products.filter(p => lowItems(p).length > 0).length;
  // A "Running low" push or email link: open Add stock for that product once the list is in.
  useEffect(() => {
    if (!s.restock) return;
    const i = products.findIndex(p => p.id === s.restock);
    if (i >= 0) { setRestocking(i); setLowOnly(false); }
    set({ restock: '' });
  }, [s.restock, products.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (lowOnly && lowCount === 0) setLowOnly(false); }, [lowOnly, lowCount]);
  const sym = country.sym.trim();
  const [newImages, setNewImages] = useState<string[]>([]);
  const emptyExtras: OptionSettings = { options: null, madeToOrderDays: null, notePrompt: '' };
  const [more, setMore] = useState(false);
  const [importing, setImporting] = useState(false);
  const [extras, setExtras] = useState<OptionSettings>(emptyExtras);
  const [addError, setAddError] = useState('');
  // Physical item or digital download (files / a link the buyer gets after paying).
  const [digital, setDigital] = useState<Digital | null>(null);
  const [kind, setKind] = useState<{ category: string | null; subcategory: string | null }>({ category: null, subcategory: null });
  const [description, setDescription] = useState('');
  // Start from a photo: which fields still hold the AI's suggestion (cleared when the seller edits one).
  const [suggested, setSuggested] = useState<Set<'name' | 'description' | 'category'>>(new Set());
  const [reading, setReading] = useState(false);
  const [aiNote, setAiNote] = useState('');
  const [aiPhoto, setAiPhoto] = useState<File | null>(null);
  // undefined: still loading or not available; null: the demo (no limit shown).
  const [allowance, setAllowance] = useState<PhotoAllowance | null | undefined>(undefined);
  const photoInput = useRef<HTMLInputElement>(null);
  const edited = (field: 'name' | 'description' | 'category') => setSuggested(cur => { const next = new Set(cur); next.delete(field); return next; });

  useEffect(() => {
    let on = true;
    photoAllowance().then(a => { if (on) setAllowance(a); }).catch(() => {});
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const photoOn = allowance === null || !!allowance?.enabled;

  /** Asks the AI to read the photo and fills the form with its suggestion. Saves nothing. */
  const suggest = async (file: File) => {
    setReading(true);
    setAiNote('');
    try {
      const r = await suggestProduct(file);
      if (r.allowance) setAllowance(r.allowance);
      if (r.failed) {
        setAiNote(FAILED[r.failed] ?? FAILED.unreadable);
      } else if (!r.suggestion) {
        setAiNote("This photo doesn't look like a product we can describe. Fill in the details yourself.");
      } else {
        set({ newName: r.suggestion.name });
        setDescription(r.suggestion.description);
        setKind({ category: r.suggestion.category, subcategory: r.suggestion.subcategory });
        setSuggested(new Set(['name', 'description', 'category']));
      }
    } catch (e) {
      // A message from the server (limits, bad file) or the connection; a problem opening the photo here;
      // otherwise a server error, with its number so it can be traced.
      setAiNote(
        e instanceof ApiError
          ? e.status > 0 && e.status < 500 && e.status !== 401 || e.status === 0
            ? e.message
            : `Photo suggestions aren't working right now (error ${e.status}). Fill in the details yourself.`
          : e instanceof Error && e.message
            ? e.message
            : "We couldn't open this photo. Fill in the details yourself.",
      );
    }
    setReading(false);
  };

  /** Start from a photo: it becomes the main product photo, and the AI suggests the details. */
  const startFromPhoto = (file: File) => {
    setAiPhoto(file);
    if (newImages.length < 5) {
      uploadPhoto('product', file)
        .then(url => setNewImages(imgs => [url, ...imgs].slice(0, 5)))
        .catch(e => setAiNote(e instanceof Error ? e.message : 'Could not upload the photo. Please try again.'));
    }
    suggest(file);
  };

  const add = async (e?: FormEvent) => {
    e?.preventDefault();
    if (s.busy) return;
    const problem = digital ? digitalProblem(digital) : optionsProblem(cleanSettings(extras));
    if (problem) return setAddError(problem);
    setAddError('');
    const clean = cleanSettings(extras);
    const ok = digital
      ? await addProduct(newImages, { ...kind, description, digital: { files: digital.files, link: digital.link?.trim() || null } })
      : await addProduct(newImages, { ...kind, description, options: clean.options, madeToOrderDays: clean.madeToOrderDays, notePrompt: clean.notePrompt });
    if (ok) {
      setNewImages([]);
      setKind({ category: null, subcategory: null });
      setExtras(emptyExtras);
      setMore(false);
      setDigital(null);
      setDescription('');
      setSuggested(new Set());
      setAiNote('');
      setAiPhoto(null);
    }
  };

  // Demo samples show a made-up cost until the seller sets one.
  const costOf = (p: Product, i: number) => (live ? p.cost ?? null : demoCost(p, i));

  return (
    <>
      <h1 className="h1" style={{ fontSize: h1Size }}>Products</h1>
      <form className="card add" onSubmit={add}>
        <div className="add-title">Add a product</div>
        <div className="dg-seg" role="group" aria-label="Kind of product">
          <button type="button" aria-pressed={!digital} onClick={() => setDigital(null)}>Physical item</button>
          <button type="button" aria-pressed={!!digital} onClick={() => setDigital(d => d ?? { files: [], link: null })}>Digital download</button>
        </div>
        {!digital && photoOn && (
          <div className="ai-photo">
            <div className="ai-photo-row">
              <button type="button" className="ai-photo-btn" aria-describedby="ai-photo-what" disabled={reading || s.busy || allowance?.left === 0} onClick={() => photoInput.current?.click()}>
                {reading ? 'Reading your photo…' : 'Start from a photo'}
              </button>
              <div className="ai-photo-what" id="ai-photo-what">
                <span className="ai-new">New</span> Take a photo of your product and we'll write the <b>name, description and category</b> for you. You check and change anything before it's added.
              </div>
            </div>
            {allowance && (
              <div className="ctl-note">
                {allowance.left === 0 ? (allowance.month_left === 0 ? `You've used this month's ${allowance.per_month} photo suggestions; they come back on the 1st.${allowance.plan === 'free' && SELL_PRO_HERE ? ' Pro gives you more.' : ''}` : "You've used today's photo suggestions; try again tomorrow.") : `${allowance.left} photo suggestions left${allowance.left === allowance.month_left ? ' this month' : ' today'}.`}
              </div>
            )}
            <input ref={photoInput} type="file" accept="image/*" hidden aria-label="Choose a product photo for suggestions"
              onChange={e => { const f = e.target.files?.[0]; if (photoInput.current) photoInput.current.value = ''; if (f) startFromPhoto(f); }} />
            {aiNote && <div className="form-error" role="alert">{aiNote}</div>}
            {suggested.size > 0 && (
              <div className="ai-check" role="status">
                Suggested from your photo: {[...suggested].join(', ')}. Check them before adding. You know your product best.
                {aiPhoto && (allowance === null || (allowance?.left ?? 0) > 0) && <> <button type="button" className="link-btn" disabled={reading} onClick={() => suggest(aiPhoto)}>Try again</button></>}
              </div>
            )}
          </div>
        )}
        <div className="add-row">
          <input
            className={'field' + (suggested.has('name') ? ' ai-suggested' : '')}
            style={{ flex: '2 1 180px' }}
            aria-label="Product name"
            placeholder="Product name"
            value={s.newName}
            onChange={e => { set({ newName: e.target.value }); edited('name'); }}
          />
          <input
            className="field"
            style={{ flex: '1 1 100px' }}
            aria-label="Price"
            placeholder={'Price (' + sym + ')'}
            inputMode="numeric"
            value={s.newPrice}
            onChange={e => set({ newPrice: e.target.value.replace(/[^0-9]/g, '') })}
          />
          <input
            className="field"
            style={{ flex: '1 1 100px' }}
            aria-label="Cost price (optional)"
            placeholder={'Cost (' + sym + ')'}
            inputMode="numeric"
            value={s.newCost}
            onChange={e => set({ newCost: e.target.value.replace(/[^0-9]/g, '') })}
          />
          <button type="submit" className="btn-dark" disabled={s.busy}>{s.busy ? 'Adding…' : 'Add'}</button>
        </div>
        <div className="ctl-note">Cost = what one costs you to make or buy. It's only for your Financials page; customers never see it.</div>
        <label className="ob-label"><span>Description <span className="pe-opt">(optional)</span></span>
          <textarea className={'field ob-input pe-desc' + (suggested.has('description') ? ' ai-suggested' : '')} rows={3} maxLength={2000} value={description}
            placeholder="What it is, what it's made of, what it's good for"
            onChange={e => { setDescription(e.target.value); edited('description'); }} />
        </label>
        <CategoryPicker value={kind} onChange={v => { setKind(v); edited('category'); }} />
        <PhotoStrip images={newImages} onChange={imgs => { setNewImages(imgs); return ''; }} busy={s.busy} />
        {digital ? (
          <DigitalEditor value={digital} onChange={setDigital} />
        ) : (
          <>
            <button type="button" className="link-btn add-more" aria-expanded={more} onClick={() => setMore(v => !v)}>
              {more ? 'Hide sizes, colours and made to order' : '+ Sizes, lengths, colours, or made to order'}
            </button>
            {more && <OptionsEditor value={extras} onChange={setExtras} sym={sym} basePrice={Number(s.newPrice) || 0} />}
          </>
        )}
        {addError && <div className="form-error" role="alert">{addError}</div>}
      </form>
      <button type="button" className="link-btn add-many" onClick={() => setImporting(true)}>+ Add many at once (spreadsheet)</button>
      {importing && <ImportProducts onClose={() => setImporting(false)} />}
      <CollectionsCard />
      {products.length === 0 && <div className="empty">No products yet. Add your first one above.</div>}
      {lowCount > 0 && (
        <div className="low-filter" role="group" aria-label="Show products">
          <button type="button" aria-pressed={!lowOnly} onClick={() => setLowOnly(false)}>All ({products.length})</button>
          <button type="button" aria-pressed={lowOnly} onClick={() => setLowOnly(true)}>Running low ({lowCount})</button>
        </div>
      )}
      <div className="list">
        {products.map((p, i) => (lowOnly && !lowItems(p).length ? null : (
          <ProductRow key={p.id ?? i + p.name} product={p} cost={costOf(p, i)} fmt={fmt} sym={sym} onSaveCost={c => setProductCost(i, c)} onSaveImages={imgs => setProductImages(i, imgs)} onEdit={() => setEditing(i)} onRestock={() => setRestocking(i)} onPost={canSharePictures() ? () => setPosting(p) : undefined} waiting={s.waiting[p.id ?? p.name]} />
        )))}
      </div>
      {restocking !== null && products[restocking] && (
        <AddStockSheet index={restocking} product={products[restocking]} onClose={() => setRestocking(null)} />
      )}
      {editing !== null && products[editing] && (
        <EditProductSheet index={editing} product={products[editing]} cost={costOf(products[editing], editing)} sym={sym} onClose={() => setEditing(null)} />
      )}
      {posting && <MakePost item={productPost(posting, storeUrl, fmt)} onClose={() => setPosting(null)} />}
    </>
  );
}

/** A product as a post: its page, main photos, price and a line about it. */
function productPost(p: Product, storeUrl: string, fmt: (n: number) => string): PostItem {
  const page = storeUrl.includes('?') || !(p.handle || p.id) ? storeUrl : `${storeUrl.replace(/\/$/, '')}/p/${p.handle ?? p.id}`;
  const soldOut = !p.digital && p.stock === 0 && !p.madeToOrderDays;
  return {
    kind: 'product',
    name: p.name,
    description: p.description,
    price: p.price > 0 ? `${variesInPrice(p.price, p.options) ? 'From ' : ''}${fmt(fromPrice(p.price, p.options))}` : null,
    detail: p.madeToOrderDays ? `Made to order · ${p.madeToOrderDays} days` : p.digital ? 'Instant download' : null,
    photos: p.images ?? [],
    link: page,
    soldOut,
    category: p.category,
  };
}

/** "3 people waiting" / "2 waiting for 20 inch, 1 for 12 inch". */
function waitingText(w: Record<string, number> | undefined): string {
  if (!w) return '';
  const parts = Object.entries(w).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (!parts.length) return '';
  const total = parts.reduce((n, [, c]) => n + c, 0);
  const people = `${total} ${total === 1 ? 'person' : 'people'} waiting`;
  if (parts.length === 1 && !parts[0][0]) return `${people} for it to be back`;
  return `${people}: ${parts.map(([c, n]) => `${n} for ${c || 'any'}`).join(', ')}`;
}

function ProductRow({ product: p, cost, fmt, sym, onSaveCost, onSaveImages, onEdit, onRestock, onPost, waiting }: {
  waiting?: Record<string, number>;
  /** Opens the Add stock sheet. */
  onRestock: () => void;
  /** Make a post (absent where the device can't share pictures). */
  onPost?: () => void;
  product: Product;
  cost: number | null;
  fmt: (n: number) => string;
  sym: string;
  onSaveCost: (cost: number | null) => Promise<void>;
  onSaveImages: (images: string[]) => Promise<string>;
  onEdit: () => void;
}) {
  const [photos, setPhotos] = useState(false);
  const images = p.images ?? [];
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const margin = cost != null ? p.price - cost : null;
  const low = lowItems(p);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    await onSaveCost(value.trim() === '' ? null : Number(value));
    setSaving(false);
    setEditing(false);
  };

  return (
    <div className="card prod prod-wrap">
      <button type="button" className="prod-thumb prod-thumb-btn" aria-label={images.length ? `Photos of ${p.name}` : `Add photos of ${p.name}`} onClick={() => setPhotos(v => !v)}>
        {images[0] ? <img src={images[0]} alt="" /> : <span>+ Photo</span>}
      </button>
      <div className="prod-info">
        <div>{p.name}</div>
        {p.digital ? (
          <div className="prod-digital">⚡ Digital download · {[p.digital.files.length ? `${p.digital.files.length} ${p.digital.files.length === 1 ? 'file' : 'files'} (${sizeText(p.digital.files.reduce((a, f) => a + f.size, 0))})` : '', p.digital.link ? 'link' : ''].filter(Boolean).join(' + ')}</div>
        ) : (
          <div style={{ color: p.stock === 0 && !p.madeToOrderDays ? 'var(--alert)' : 'var(--muted)' }}>
            {p.madeToOrderDays ? `Made to order · ${p.madeToOrderDays} days` : p.stock === 0 ? 'Sold out' : p.stock + ' in stock'}
          </div>
        )}
        {low.length > 0 && (
          <div className="prod-low">
            {/* A sold-out product already says so on its stock line. */}
            {!(low.length === 1 && !low[0].choice && low[0].left === 0) && <span className={'prod-low-tag' + (low.every(l => l.left === 0) ? ' out' : '')}>{lowText(low)}</span>}
            <button type="button" className="btn-sm btn-dark prod-low-btn" onClick={onRestock} aria-label={`Add stock for ${p.name}`}>Add stock</button>
          </div>
        )}
        {waitingText(waiting) && <div className="prod-waiting">🔔 {waitingText(waiting)}. We'll email them when you restock.</div>}
        {p.hiddenReason && <div className="prod-hidden">Hidden by AQUENORA: {p.hiddenReason}</div>}
        {!!p.options?.groups.length && (
          <div className="prod-opts">{p.options.groups.map(g => `${g.name} (${g.choices.length})`).join(' · ')}</div>
        )}
        {!editing && (
          <div className="prod-cost">
            {cost != null ? (
              <>
                Cost {fmt(cost)} · <span style={{ color: margin! < 0 ? 'var(--alert)' : 'var(--go-ink)' }}>{margin! < 0 ? 'loses' : 'makes'} {fmt(Math.abs(margin!))} each</span>
                <button type="button" className="link-btn" onClick={() => { setValue(String(cost)); setEditing(true); }}>Change</button>
              </>
            ) : (
              <button type="button" className="link-btn" onClick={() => { setValue(''); setEditing(true); }}>Add cost price</button>
            )}
          </div>
        )}
        {editing && (
          <form className="cost-edit" onSubmit={save}>
            <input
              className="field"
              aria-label={`Cost price of ${p.name}`}
              placeholder={`Cost (${sym})`}
              inputMode="numeric"
              autoFocus
              value={value}
              onChange={e => setValue(e.target.value.replace(/[^0-9]/g, ''))}
            />
            <button type="submit" className="btn-dark btn-sm" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
            <button type="button" className="link-btn" onClick={() => setEditing(false)}>Cancel</button>
          </form>
        )}
      </div>
      <div className="amount">{variesInPrice(p.price, p.options) ? 'From ' : ''}{fmt(fromPrice(p.price, p.options))}</div>
      <div className="prod-photos-link">
        <button type="button" className="link-btn" onClick={() => setPhotos(v => !v)}>
          {photos ? 'Done' : images.length ? `Photos (${images.length})` : 'Add photos'}
        </button>
        <button type="button" className="btn-sm pickup-edit prod-edit-btn" onClick={onEdit} aria-label={`Edit ${p.name}`}>Edit</button>
        {onPost && !p.hiddenReason && <button type="button" className="btn-sm btn-dark prod-post-btn" onClick={onPost} aria-label={`Make a post for ${p.name}`}>Make a post</button>}
      </div>
      {photos && <div className="prod-photos"><PhotoStrip images={images} onChange={onSaveImages} /></div>}
    </div>
  );
}

/** Edit a product: name, price, stock, description, cost and photos. Also "sold out" and delete. */
function EditProductSheet({ index, product: p, cost, sym, onClose }: {
  index: number;
  product: Product;
  cost: number | null;
  sym: string;
  onClose: () => void;
}) {
  const { editProduct, deleteProduct, setProductImages, shipping, s } = useStore();
  // Food shops taking orders for a set time: how many a day, and days' notice.
  const foodShop = s.category === 'Food & drinks' && !!s.foodOrders?.enabled;
  const [dailyLimit, setDailyLimit] = useState(p.dailyLimit ? String(p.dailyLimit) : '');
  const [noticeDays, setNoticeDays] = useState(p.noticeDays ? String(p.noticeDays) : '');
  const [name, setName] = useState(p.name);
  const [price, setPrice] = useState(String(p.price));
  const [stock, setStock] = useState(String(p.stock));
  const [warnAt, setWarnAt] = useState(p.warnAt === 0 ? '' : String(p.warnAt ?? DEFAULT_WARN_AT));
  const [description, setDescription] = useState(p.description ?? '');
  const [costValue, setCostValue] = useState(cost == null ? '' : String(cost));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [extras, setExtras] = useState<OptionSettings>({ options: p.options ?? null, madeToOrderDays: p.madeToOrderDays ?? null, notePrompt: p.notePrompt ?? '' });
  const [collections, setCollections] = useState<string[]>(p.collections ?? []);
  const [digital, setDigital] = useState<Digital | null>(p.digital ?? null);
  const [kind, setKind] = useState({ category: p.category ?? null, subcategory: p.subcategory ?? null });
  const [parcel, setParcel] = useState<Parcel | null>(p.parcel ?? null);
  const perChoice = !!extras.options?.stock_per_choice;
  const digits = (v: string) => v.replace(/[^0-9]/g, '');

  const save = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!name.trim()) return setError('Add a product name.');
    const clean = cleanSettings(extras);
    const problem = digital ? digitalProblem(digital) : optionsProblem(clean);
    if (problem) return setError(problem);
    setBusy(true);
    setError('');
    const msg = digital ? await editProduct(index, {
      name,
      price: Number(price) || 0,
      description,
      cost: costValue.trim() === '' ? null : Number(costValue),
      collections,
      ...kind,
      digital: { files: digital.files, link: digital.link?.trim() || null },
    }) : await editProduct(index, {
      ...(p.digital ? { digital: null } : {}),
      name,
      price: Number(price) || 0,
      // With stock per choice, the server adds the choices up.
      ...(clean.options?.stock_per_choice ? {} : { stock: Number(stock) || 0 }),
      description,
      cost: costValue.trim() === '' ? null : Number(costValue),
      options: clean.options,
      madeToOrderDays: clean.madeToOrderDays,
      notePrompt: clean.notePrompt,
      collections,
      ...kind,
      parcel,
      warnAt: clean.madeToOrderDays ? (p.warnAt ?? DEFAULT_WARN_AT) : Number(warnAt) || 0,
      ...(foodShop ? { dailyLimit: Number(dailyLimit) || null, noticeDays: Number(noticeDays) || 0 } : {}),
    });
    setBusy(false);
    if (msg) setError(msg);
    else onClose();
  };

  const remove = async () => {
    setBusy(true);
    const msg = await deleteProduct(index);
    setBusy(false);
    if (msg) setError(msg);
    else onClose();
  };

  return (
    <div className="sheet-overlay vf-overlay" role="dialog" aria-modal="true" aria-labelledby="pe-title">
      <form className="vf-card" onSubmit={save}>
        <div className="vf-head">
          <h2 id="pe-title">Edit product</h2>
          <button type="button" className="vf-x" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {confirmDelete ? (
          <>
            <p className="vf-why">Delete <b>{p.name}</b>? It disappears from your store and AQUENORA search straight away. Orders you've already had for it stay in Orders and Financials.</p>
            {error && <div className="form-error" role="alert">{error}</div>}
            <div className="vf-actions">
              <button type="button" className="btn-sm pickup-edit" onClick={() => setConfirmDelete(false)} disabled={busy}>Keep it</button>
              <button type="button" className="btn-dark pe-danger" onClick={remove} disabled={busy}>{busy ? 'Deleting…' : 'Yes, delete'}</button>
            </div>
          </>
        ) : (
          <>
            <label className="ob-label">Product name
              <input className="field ob-input" value={name} maxLength={120} onChange={e => setName(e.target.value)} />
            </label>
            <div className="dg-seg" role="group" aria-label="Kind of product">
              <button type="button" aria-pressed={!digital} onClick={() => setDigital(null)}>Physical item</button>
              <button type="button" aria-pressed={!!digital} onClick={() => setDigital(d => d ?? { files: [], link: null })}>Digital download</button>
            </div>
            <div className="vf-two">
              <label className="ob-label">Price ({sym})
                <input className="field ob-input" inputMode="numeric" value={price} onChange={e => setPrice(digits(e.target.value))} />
              </label>
              <label className="ob-label">In stock
                {digital || perChoice || extras.madeToOrderDays
                  ? <input className="field ob-input" disabled value={digital ? 'no limit' : perChoice ? 'per choice ↓' : 'made to order'} />
                  : <input className="field ob-input" inputMode="numeric" value={stock} onChange={e => setStock(digits(e.target.value))} />}
              </label>
            </div>
            {!digital && Number(stock) > 0 && !perChoice && !extras.madeToOrderDays && (
              <button type="button" className="link-btn pe-soldout" onClick={() => setStock('0')}>Mark as sold out</button>
            )}
            {!digital && !extras.madeToOrderDays && (
              <label className="ob-label"><span>Warn me at <span className="pe-opt">(leave empty for no alerts)</span></span>
                <input className="field ob-input pe-warn" inputMode="numeric" value={warnAt} placeholder="No alerts" onChange={e => setWarnAt(digits(e.target.value).slice(0, 5))} />
                <small className="ctl-note">{Number(warnAt) > 0
                  ? `We'll send you a notification and an email when ${perChoice ? 'any choice' : 'it'} gets down to ${warnAt} left.`
                  : "You won't get running low alerts for this product."}</small>
              </label>
            )}
            {foodShop && (
              <div className="vf-two">
                <label className="ob-label"><span>Most you can make a day <span className="pe-opt">(empty = no limit)</span></span>
                  <input className="field ob-input" inputMode="numeric" value={dailyLimit} placeholder="No limit" onChange={e => setDailyLimit(digits(e.target.value).slice(0, 5))} />
                </label>
                <label className="ob-label"><span>Notice needed <span className="pe-opt">(days)</span></span>
                  <input className="field ob-input" inputMode="numeric" value={noticeDays} placeholder="Same day" onChange={e => setNoticeDays(digits(e.target.value).slice(0, 2))} />
                </label>
              </div>
            )}
            <label className="ob-label"><span>Description <span className="pe-opt">(optional)</span></span>
              <textarea className="field ob-input pe-desc" rows={4} maxLength={2000} value={description}
                placeholder="Size, material, how it fits, delivery time…" onChange={e => setDescription(e.target.value)} />
            </label>
            <label className="ob-label"><span>Cost price ({sym}) <span className="pe-opt">(optional, only you see it)</span></span>
              <input className="field ob-input" inputMode="numeric" value={costValue} placeholder="What one costs you" onChange={e => setCostValue(digits(e.target.value))} />
            </label>
            <CategoryPicker value={kind} onChange={setKind} />
            <CollectionPicker value={collections} onChange={setCollections} />
            {digital ? <DigitalEditor value={digital} onChange={setDigital} /> : <OptionsEditor value={extras} onChange={setExtras} sym={sym} basePrice={Number(price) || 0} />}
            {!digital && (
              <ParcelPicker
                label="Parcel for delivery"
                value={parcel}
                onChange={setParcel}
                fallback={{ label: 'My usual parcel', parcel: shipping.parcel ?? null }}
              />
            )}
            <PhotoStrip images={p.images ?? []} onChange={imgs => setProductImages(index, imgs)} />
            {error && <div className="form-error" role="alert">{error}</div>}
            <div className="vf-actions pe-actions">
              <button type="button" className="link-btn pe-delete" onClick={() => setConfirmDelete(true)} disabled={busy}>Delete product</button>
              <span className="pe-spacer" />
              <button type="button" className="btn-sm pickup-edit" onClick={onClose} disabled={busy}>Cancel</button>
              <button type="submit" className="btn-dark" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}

/** What the seller sees when the AI gave no answer, by the server's reason. The code in brackets helps trace it. */
const FAILED: Record<string, string> = {
  unreadable: "We couldn't read this photo. Try a clearer one, or fill in the details yourself.",
  busy: "Photo suggestions are busy right now. Try again in a minute, or fill in the details yourself.",
  key: "Photo suggestions aren't working right now (code: key). Fill in the details yourself.",
  credit: "Photo suggestions aren't working right now (code: credit). Fill in the details yourself.",
};

/** "Category" and "Type": where the product shows in AQUENORA shopping (default: the store's category). */
function CategoryPicker({ value, onChange }: { value: { category: string | null; subcategory: string | null }; onChange: (v: { category: string | null; subcategory: string | null }) => void }) {
  const { s } = useStore();
  const own = s.category === SERVICE_CATEGORY ? '' : s.category;
  const category = value.category ?? own;
  const types = SUBCATEGORIES[category] ?? [];
  return (
    <div className="vf-two pe-kind">
      <label className="ob-label">Category
        <select className="field ob-input" value={category} onChange={e => onChange({ category: e.target.value === own ? null : e.target.value || null, subcategory: null })}>
          {!own && <option value="">Choose…</option>}
          {PRODUCT_CATEGORIES.map(c => <option key={c} value={c}>{c}{c === own ? ' (your store)' : ''}</option>)}
        </select>
      </label>
      <label className="ob-label"><span>Type <span className="pe-opt">(optional)</span></span>
        <select className="field ob-input" value={value.subcategory ?? ''} disabled={!types.length}
          onChange={e => onChange({ category: value.category ?? (category || null), subcategory: e.target.value || null })}>
          <option value="">{types.length ? 'Choose…' : '—'}</option>
          {types.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
    </div>
  );
}

/** One tap to restock: +5, +10, +20 or any amount, saved straight away. Per-choice stock picks a choice first. */
function AddStockSheet({ index, product: p, onClose }: { index: number; product: Product; onClose: () => void }) {
  const { editProduct } = useStore();
  const perChoice = !!p.options?.stock_per_choice;
  const choices = perChoice ? p.options!.groups[0].choices : [];
  const low = lowItems(p);
  // Start on the choice with the fewest left.
  const [choice, setChoice] = useState(() => (perChoice ? Math.max(0, choices.findIndex(c => c.label === low[0]?.choice)) : 0));
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = perChoice ? choices[choice]?.stock ?? 0 : p.stock;

  const add = async (n: number) => {
    if (!(n > 0)) return setError('Type how many you are adding.');
    setBusy(true);
    setError('');
    const msg = perChoice
      ? await editProduct(index, {
        options: { ...p.options!, groups: [{ ...p.options!.groups[0], choices: choices.map((c, i) => (i === choice ? { ...c, stock: (c.stock ?? 0) + n } : c)) }, ...p.options!.groups.slice(1)] },
      })
      : await editProduct(index, { stock: p.stock + n });
    setBusy(false);
    if (msg) setError(msg);
    else onClose();
  };

  return (
    <div className="sheet-overlay vf-overlay" role="dialog" aria-modal="true" aria-labelledby="as-title">
      <form className="vf-card as-card" onSubmit={e => { e.preventDefault(); add(Number(custom)); }}>
        <div className="vf-head">
          <h2 id="as-title">Add stock</h2>
          <button type="button" className="vf-x" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="as-product">
          {p.images?.[0] && <img src={p.images[0]} alt="" />}
          <div><b>{p.name}</b><span>{current === 0 ? 'Sold out' : `${current} in stock`}{perChoice ? ` · ${choices[choice]?.label}` : ''}</span></div>
        </div>
        {perChoice && (
          <label className="ob-label">Which {p.options!.groups[0].name.toLowerCase()}?
            <select className="field ob-input" value={choice} onChange={e => setChoice(Number(e.target.value))}>
              {choices.map((c, i) => <option key={c.label} value={i}>{c.label} ({(c.stock ?? 0) === 0 ? 'sold out' : `${c.stock} left`})</option>)}
            </select>
          </label>
        )}
        <div className="as-quick">
          {[5, 10, 20].map(n => <button key={n} type="button" className="btn-dark" disabled={busy} onClick={() => add(n)}>+{n}</button>)}
        </div>
        <div className="as-custom">
          <input className="field ob-input" inputMode="numeric" aria-label="How many you are adding" placeholder="Other amount" value={custom} onChange={e => setCustom(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))} />
          <button type="submit" className="btn-sm pickup-edit" disabled={busy || !custom}>{busy ? 'Saving…' : 'Add'}</button>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
      </form>
    </div>
  );
}

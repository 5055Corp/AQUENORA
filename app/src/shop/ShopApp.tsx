import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiError, LIVE, STORE_DOMAIN } from '../api';
import { CATEGORIES, COUNTRIES, SERVICE_CATEGORY } from '../data';
import { placeText } from '../cities';
import { useSaved, type SavedItem } from './saved';
import * as persist from '../persist';
import { goToSide } from '../side';
import { Mark } from '../components/Logo';
import { AccountLogin } from '../account/AccountLogin';
import {
  countShopVisit, loadShopper, myOrders, saveShopper, shopHome, shopSearch,
  type MarketProduct, type MarketStore, type SearchResult, type Shopper, type ShopHome, type ShopperOrder,
} from '../account/accountApi';
import { designOf, liveStore, Store, type StoreData } from '../storefront/StorePage';
import { formatMoney } from '../storefront/currency';
import '../storefront/storefront.css';
import './shop.css';
import { useShopCountry } from './shopCountry';

type Tab = 'home' | 'search' | 'basket' | 'orders' | 'account';

/** Short names for the category pills on Home. */
const CATEGORY_LOOK: Record<string, { short: string }> = {
  'Fashion & clothing': { short: 'Fashion' },
  'Beauty & hair': { short: 'Beauty' },
  'Food & drinks': { short: 'Food' },
  'Home & decor': { short: 'Home' },
  'Art & crafts': { short: 'Art' },
  'Digital products': { short: 'Digital' },
  [SERVICE_CATEGORY]: { short: 'Services' },
};

/** The category pills, in order: Services after Beauty, Art at the end. */
const SHOP_CATEGORIES = [
  ...CATEGORIES.filter(c => c === 'Fashion & clothing' || c === 'Beauty & hair'),
  SERVICE_CATEGORY,
  ...CATEGORIES.filter(c => !['Fashion & clothing', 'Beauty & hair', 'Art & crafts'].includes(c)),
  'Art & crafts',
];

/** Prices in the store's own money (₦45,000; GH₵300). */
function money(amount: number, country: string, currency: string) {
  const c = COUNTRIES.find(x => x.id === country);
  if (c && country !== 'DI') return c.sym + Math.round(amount).toLocaleString();
  return formatMoney(amount, currency.toUpperCase());
}
/** "Ibadan, Nigeria", or just the country. */
const place = (country: string, city?: string | null) => placeText(city, country === 'DI' ? (city ? '' : 'Diaspora') : COUNTRIES.find(c => c.id === country)?.name ?? '');

// Store names, remembered for the Basket tab (bags are kept per store by the store page).
const NAMES_KEY = 'aquenora-store-names';
function rememberName(handle: string, name: string) {
  try {
    const all = JSON.parse(localStorage.getItem(NAMES_KEY) ?? '{}');
    localStorage.setItem(NAMES_KEY, JSON.stringify({ ...all, [handle]: name }));
  } catch {
    /* storage unavailable */
  }
}
function bags(): { handle: string; name: string; count: number }[] {
  try {
    const names = JSON.parse(localStorage.getItem(NAMES_KEY) ?? '{}') as Record<string, string>;
    const out: { handle: string; name: string; count: number }[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) ?? '';
      if (!key.startsWith('aqenora-bag-')) continue;
      const handle = key.slice('aqenora-bag-'.length);
      const bag = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, number>;
      const count = Object.values(bag).reduce((a, n) => a + (Number(n) || 0), 0);
      if (count > 0) out.push({ handle, name: names[handle] ?? handle, count });
    }
    return out;
  } catch {
    return [];
  }
}

/** AQUENORA's shopping side: search across stores, step into each store's own design. */
export function ShopApp() {
  const [tab, setTab] = useState<Tab>('home');
  const [shopper, setShopper] = useState<Shopper | null>(loadShopper);
  const [store, setStore] = useState<{ handle: string; query?: string; back: string } | null>(null);
  const [login, setLogin] = useState<{ seller: boolean; mode: 'login' | 'signup' } | null>(null);
  const [search, setSearch] = useState<{ q: string; category: string }>({ q: '', category: '' });
  const [focusSearch, setFocusSearch] = useState(0);
  const sellerLoggedIn = !!persist.loadLive();

  useEffect(() => { window.scrollTo(0, 0); }, [tab, store, login]);

  const logOut = () => { saveShopper(null); setShopper(null); };
  const openStore = (handle: string, query?: string) =>
    setStore({ handle, query, back: tab === 'search' ? 'Search results' : tab === 'basket' ? 'Basket' : 'Back' });

  if (login) {
    return (
      <AccountLogin
        startSeller={login.seller}
        initialMode={login.mode}
        onBack={() => setLogin(null)}
        onShopper={s => { setShopper(s); setLogin(null); }}
        onSeller={() => goToSide('sell')}
      />
    );
  }
  if (store) return <StoreScreen key={store.handle} handle={store.handle} query={store.query} backLabel={store.back} onBack={() => setStore(null)} />;

  return (
    <div className="shop">
      <main className="shop-main">
        {tab === 'home' && (
          <Home
            onSearch={() => { setTab('search'); setFocusSearch(n => n + 1); }}
            onCategory={c => { setSearch({ q: '', category: c }); setTab('search'); }}
            onStore={h => openStore(h)}
            onSell={() => (sellerLoggedIn ? goToSide('sell') : setLogin({ seller: true, mode: 'signup' }))}
          />
        )}
        {tab === 'search' && <Search value={search} onChange={setSearch} focus={focusSearch} onStore={openStore} />}
        {tab === 'basket' && <Basket onStore={h => openStore(h)} onShop={() => setTab('home')} />}
        {tab === 'orders' && <Orders shopper={shopper} onLogin={() => setLogin({ seller: false, mode: 'login' })} onExpired={logOut} />}
        {tab === 'account' && (
          <Account
            shopper={shopper}
            sellerLoggedIn={sellerLoggedIn}
            onLogin={mode => setLogin({ seller: false, mode })}
            onSell={() => (sellerLoggedIn ? goToSide('sell') : setLogin({ seller: true, mode: 'signup' }))}
            onSellerLogin={() => (sellerLoggedIn ? goToSide('sell') : setLogin({ seller: true, mode: 'login' }))}
            onOrders={() => setTab('orders')}
            onLogOut={logOut}
            onStore={h => openStore(h)}
          />
        )}
      </main>
      <TabBar tab={tab} onTab={setTab} />
    </div>
  );
}

// ---------------- pieces ----------------

function Brand() {
  return (
    <div className="sh-brand">
      <Mark size={26} ringColor="#CFC8DA" style={{ color: '#fff' }} />
      <span>AQUENORA</span>
    </div>
  );
}

function SearchBox({ value, onChange, onSubmit, autoFocus, focusKey, readOnly, onClick }: {
  value?: string; onChange?: (v: string) => void; onSubmit?: () => void; autoFocus?: boolean; focusKey?: number; readOnly?: boolean; onClick?: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focusKey) ref.current?.focus(); }, [focusKey]);
  return (
    <form className="sh-search" role="search" onSubmit={e => { e.preventDefault(); ref.current?.blur(); onSubmit?.(); }} onClick={onClick}>
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><circle cx="8.5" cy="8.5" r="6" /><path d="M13 13l5 5" /></svg>
      <input ref={ref} type="search" enterKeyHint="search" placeholder="Search AQUENORA" aria-label="Search AQUENORA" autoFocus={autoFocus}
        value={value ?? ''} readOnly={readOnly} onChange={e => onChange?.(e.target.value)} />
    </form>
  );
}

function StoreLogo({ store, size = 46 }: { store: MarketStore; size?: number }) {
  const d = useMemo(() => designOf(store), [store]);
  const initials = store.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  return d.logo ? (
    <span className="sh-logo" style={{ width: size, height: size, background: d.colors.card }}><img src={d.logo} alt="" /></span>
  ) : (
    <span className="sh-logo" style={{ width: size, height: size, background: d.colors.accent, color: d.colors.accent_text }}>{initials}</span>
  );
}

function StoreBanner({ store, height }: { store: MarketStore; height: number }) {
  const d = useMemo(() => designOf(store), [store]);
  const image = d.banner.image;
  return (
    <div className="sh-banner" style={{
      height,
      background: image ? `center / cover no-repeat url("${image}")` : `linear-gradient(120deg, ${d.colors.accent}, ${d.colors.background})`,
    }} />
  );
}

function ProductPhoto({ p, className }: { p: MarketProduct; className: string }) {
  return (
    <div className={className}>
      <img src={p.image} alt={p.title} loading="lazy" />
    </div>
  );
}

/** ♡ on a product card: save it for later (kept on this phone). */
function Heart({ item }: { item: Omit<SavedItem, 'saved_at'> }) {
  const { has, toggle } = useSaved();
  const on = has(item.id);
  return (
    <button type="button" className={'sh-heart' + (on ? ' on' : '')} aria-pressed={on} aria-label={on ? `Remove ${item.title} from saved` : `Save ${item.title} for later`} onClick={() => toggle(item)}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 20s-7-4.4-9.2-8.6C1.2 8.2 3 5 6.2 5c2 0 3.3 1.1 3.8 2.2.5-1.1 1.8-2.2 3.8-2.2C17 5 18.8 8.2 17.2 11.4 15 15.6 12 20 12 20z" transform="translate(2 0)" /></svg>
    </button>
  );
}

const saveOf = (p: MarketProduct, store: { handle: string; name: string; country_code?: string }) => ({
  id: p.id, title: p.title, price: p.price, currency_code: p.currency_code, image: p.image,
  store: { handle: store.handle, name: store.name, country_code: store.country_code ?? '' },
});

// ---------------- Home ----------------

function Home({ onSearch, onCategory, onStore, onSell }: {
  onSearch: () => void; onCategory: (c: string) => void; onStore: (handle: string) => void; onSell: () => void;
}) {
  const [data, setData] = useState<ShopHome | null>(null);
  const [error, setError] = useState('');
  const saved = useSaved();
  const [country, setCountry, chosen] = useShopCountry();
  // A first guess with no shops yet: show every country instead (without saving it).
  const [fallback, setFallback] = useState(false);
  const shown = fallback ? 'ALL' : country;
  const load = useCallback(() => {
    setError('');
    countShopVisit();
    shopHome(shown).then(h => {
      if (h.countries) knownCountries = h.countries;
      if (!chosen && shown !== 'ALL' && h.countries && !h.countries.some(c => c.code === shown)) { setFallback(true); return; }
      setData(h);
    }, e => setError(e instanceof Error ? e.message : 'Could not load AQUENORA.'));
  }, [shown, chosen]);
  useEffect(() => { load(); }, [load]);
  const storeOf = (handle: string) => data?.featured.find(s => s.handle === handle);

  return (
    <>
      <header className="sh-top">
        <Brand />
        <h1 className="sh-hello">Discover African brands,<br /><span>delivered anywhere.</span></h1>
        <SearchBox readOnly onClick={onSearch} />
        <CountryPicker country={shown} onPick={c => { setFallback(false); setCountry(c); }} />
      </header>
      <div className="sh-body">
        <nav className="sh-cats" aria-label="Shop by category">
          <button type="button" className="sh-cat on" aria-current="true">All</button>
          {SHOP_CATEGORIES.map(c => (
            <button type="button" key={c} className="sh-cat" onClick={() => onCategory(c)}>
              {CATEGORY_LOOK[c]?.short ?? c}
            </button>
          ))}
        </nav>

        {error && <Problem message={error} onRetry={load} />}
        {!data && !error && <p className="sh-loading" role="status">Loading…</p>}

        {data && data.featured.length > 0 && (
          <>
            <h2 className="sh-h">Featured stores</h2>
            <div className="sh-stores">
              {data.featured.map(s => (
                <button type="button" key={s.handle} className="sh-scard" onClick={() => onStore(s.handle)}>
                  <StoreBanner store={s} height={84} />
                  <span className="sh-scard-meta">
                    <StoreLogo store={s} />
                    <span className="sh-t"><b>{s.name} <span className="sh-tick" title="Verified seller" aria-label="Verified seller">✓</span></b><small>{s.top_seller && <span className="sh-topseller">🏆 Top Seller</span>}{CATEGORY_LOOK[s.category]?.short ?? s.category} · {place(s.country_code, s.city)}</small></span>
                  </span>
                </button>
              ))}
            </div>
          </>
        )}

        {saved.list.length > 0 && (
          <section className="sh-rowsec">
            <div className="sh-rowhead"><h2 className="sh-h">♡ Saved for later</h2></div>
            <div className="sh-row">
              {saved.list.slice(0, 12).map(p => (
                <div key={p.id} className="sh-cardwrap sh-mini-wrap">
                  <button type="button" className="sh-mini" onClick={() => onStore(p.store.handle)}>
                    <div className="sh-mini-img"><img src={p.image} alt={p.title} loading="lazy" /></div>
                    <b>{p.title}</b>
                    <span>{money(p.price, p.store.country_code, p.currency_code)}</span>
                    <small>{p.store.name}</small>
                  </button>
                  <Heart item={p} />
                </div>
              ))}
            </div>
          </section>
        )}

        {data && data.trending.length > 0 && (
          <>
            <h2 className="sh-h">New on AQUENORA</h2>
            <div className="sh-grid">
              {data.trending.slice(0, 4).map(p => {
                const s = storeOf(p.store.handle);
                return (
                  <div key={p.id} className="sh-cardwrap">
                    <button type="button" className="sh-p" onClick={() => onStore(p.store.handle)}>
                      <ProductPhoto p={p} className="sh-p-img" />
                      <span className="sh-p-t">
                        <b>{p.title}</b>
                        <span>{money(p.price, s?.country_code ?? '', p.currency_code)}</span>
                        <small>{p.store.name}</small>
                      </span>
                    </button>
                    <Heart item={saveOf(p, { ...p.store, country_code: s?.country_code })} />
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* A row per category, in the same order as the pills. */}
        {data && SHOP_CATEGORIES.map(c => {
          const short = CATEGORY_LOOK[c]?.short ?? c;
          if (c === SERVICE_CATEGORY) {
            const list = data.services ?? [];
            return list.length > 0 && (
              <section key={c} className="sh-rowsec">
                <div className="sh-rowhead"><h2 className="sh-h">{short}</h2><button type="button" className="sh-seeall" onClick={() => onCategory(c)}>See all ›</button></div>
                <div className="sh-stores">
                  {list.map(st => (
                    <button type="button" key={st.handle} className="sh-scard" onClick={() => onStore(st.handle)}>
                      <StoreBanner store={st} height={84} />
                      <span className="sh-scard-meta">
                        <StoreLogo store={st} />
                        <span className="sh-t"><b>{st.name}</b><small>Book online · {place(st.country_code, st.city)}</small></span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            );
          }
          const row = data.rows?.find(r => r.category === c);
          return row && (
            <section key={c} className="sh-rowsec">
              <div className="sh-rowhead"><h2 className="sh-h">{short}</h2><button type="button" className="sh-seeall" onClick={() => onCategory(c)}>See all ›</button></div>
              <div className="sh-row">
                {row.products.map(p => (
                  <div key={p.id} className="sh-cardwrap sh-mini-wrap">
                    <button type="button" className="sh-mini" onClick={() => onStore(p.store.handle)}>
                      <ProductPhoto p={p} className="sh-mini-img" />
                      <b>{p.title}</b>
                      <span>{money(p.price, p.store.country_code, p.currency_code)}</span>
                      <small>{p.store.name}</small>
                    </button>
                    <Heart item={saveOf(p, p.store)} />
                  </div>
                ))}
              </div>
            </section>
          );
        })}

        {data && data.featured.length === 0 && (
          <div className="sh-empty">
            <b>Stores are joining AQUENORA</b>
            <p>Soon you’ll find African brands here to shop from, with delivery at home and abroad.</p>
          </div>
        )}

        <SellCard onSell={onSell} />
      </div>
    </>
  );
}

function SellCard({ onSell, cta = 'Start selling →' }: { onSell: () => void; cta?: string }) {
  return (
    <div className="sh-sell">
      <svg className="sh-sell-ring" viewBox="0 0 512 512" aria-hidden="true"><g transform="rotate(-12 256 320)"><ellipse cx="256" cy="320" rx="196" ry="50" fill="none" stroke="#CFC8DA" strokeWidth="14" /></g></svg>
      <div className="sh-eyebrow">SELL ON AQUENORA</div>
      <h3>Open your own store</h3>
      <p>Free to start. Get paid straight to your bank, and sell to buyers across Africa and abroad.</p>
      <button type="button" onClick={onSell}>{cta}</button>
    </div>
  );
}

function Problem({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="sh-problem" role="alert">
      <p>{message}</p>
      <button type="button" onClick={onRetry}>Try again</button>
    </div>
  );
}

// ---------------- Search ----------------

function Search({ value, onChange, focus, onStore }: {
  value: { q: string; category: string };
  onChange: (v: { q: string; category: string }) => void;
  focus: number;
  onStore: (handle: string, query?: string) => void;
}) {
  const [typed, setTyped] = useState(value.q);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A type inside the category ("Bedding"); cleared when the category changes.
  const [sub, setSub] = useState('');
  const [subs, setSubs] = useState<string[]>([]);
  useEffect(() => { setSub(''); setSubs([]); }, [value.category]);

  const [country, setCountry] = useShopCountry();
  const run = useCallback((q: string, category: string, type = '') => {
    if (!q.trim() && !category) { setResult(null); return; }
    setBusy(true);
    setError('');
    shopSearch(q.trim(), category || undefined, type || undefined, country)
      .then(r => { setResult(r); if (!type) setSubs((r.subcategories ?? []).map(x => x.name)); setBusy(false); })
      .catch(e => { setError(e instanceof Error ? e.message : 'Search failed.'); setBusy(false); });
  }, [country]);

  // Search as the shopper types (after a short pause), and when the category changes.
  useEffect(() => {
    const t = window.setTimeout(() => run(value.q, value.category, sub), value.q ? 350 : 0);
    return () => window.clearTimeout(t);
  }, [value.q, value.category, sub, run]);

  return (
    <>
      <header className="sh-top sh-top-search">
        <SearchBox value={typed} autoFocus={!value.category && !value.q} focusKey={focus}
          onChange={v => { setTyped(v); onChange({ ...value, q: v }); }}
          onSubmit={() => run(typed, value.category)} />
        <CountryPicker country={country} onPick={setCountry} />
        <div className="sh-chips" role="group" aria-label="Category">
          <button type="button" aria-pressed={!value.category} className={!value.category ? 'on' : ''} onClick={() => onChange({ ...value, category: '' })}>All</button>
          {SHOP_CATEGORIES.map(c => (
            <button type="button" key={c} aria-pressed={value.category === c} className={value.category === c ? 'on' : ''} onClick={() => onChange({ ...value, category: value.category === c ? '' : c })}>
              {CATEGORY_LOOK[c]?.short ?? c}
            </button>
          ))}
        </div>
        {value.category && subs.length > 0 && (
          <div className="sh-chips sh-subs" role="group" aria-label={`Types of ${CATEGORY_LOOK[value.category]?.short ?? value.category}`}>
            {subs.map(t => (
              <button type="button" key={t} aria-pressed={sub === t} className={sub === t ? 'on' : ''} onClick={() => setSub(sub === t ? '' : t)}>{t}</button>
            ))}
          </div>
        )}
      </header>
      <div className="sh-body">
        {error && <Problem message={error} onRetry={() => run(value.q, value.category)} />}
        {!result && !busy && !error && <p className="sh-hint">Search for anything: “adire”, “shea butter”, “kente”…</p>}
        {busy && !result && <p className="sh-loading" role="status">Searching…</p>}
        {result && (
          <>
            <p className="sh-count" role="status">
              {result.total_products
                ? `${result.total_products} ${result.total_products === 1 ? 'result' : 'results'} in ${result.stores.length} ${result.stores.length === 1 ? 'store' : 'stores'}`
                : result.stores.length
                  ? `${result.stores.length} ${result.stores.length === 1 ? 'store' : 'stores'}`
                  : `No results${result.query ? ` for “${result.query}”` : ''} yet. Try another word.`}
            </p>
            {result.stores.map(s => (
              <section key={s.handle} className="sh-res">
                <button type="button" className="sh-res-head" onClick={() => onStore(s.handle, result.query)}>
                  <StoreBanner store={s} height={62} />
                  <span className="sh-res-meta">
                    <StoreLogo store={s} />
                    <span className="sh-t"><b>{s.name} <span className="sh-tick" title="Verified seller" aria-label="Verified seller">✓</span></b><small>{s.top_seller && <span className="sh-topseller">🏆 Top Seller</span>}{place(s.country_code, s.city)}{s.sells_abroad ? ' · Ships abroad' : ''}</small></span>
                    <span className="sh-visit">Visit store ›</span>
                  </span>
                </button>
                <div className="sh-row">
                  {s.matches.map(p => (
                    <div key={p.id} className="sh-cardwrap sh-mini-wrap">
                      <button type="button" className="sh-mini" onClick={() => onStore(s.handle, result.query)}>
                        <ProductPhoto p={p} className="sh-mini-img" />
                        <b>{p.title}</b>
                        <span>{money(p.price, s.country_code, p.currency_code)}</span>
                      </button>
                      <Heart item={saveOf(p, s)} />
                    </div>
                  ))}
                </div>
                {s.match_count > s.matches.length && (
                  <button type="button" className="sh-more" onClick={() => onStore(s.handle, result.query)}>
                    + {s.match_count - s.matches.length} more {result.query ? `“${result.query}” items` : 'items'} in this store
                  </button>
                )}
              </section>
            ))}
          </>
        )}
      </div>
    </>
  );
}

// ---------------- A store, opened from the shop ----------------

function StoreScreen({ handle, query, backLabel, onBack }: { handle: string; query?: string; backLabel: string; onBack: () => void }) {
  const [data, setData] = useState<StoreData | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    liveStore(handle).then(d => { setData(d); rememberName(d.handle, d.name); }, e =>
      setError(e instanceof ApiError && e.status === 404 ? 'This store isn’t on AQUENORA any more.' : e instanceof Error ? e.message : 'Could not open the store.'));
  }, [handle]);
  useEffect(() => { load(); }, [load]);
  // Paystack returns the buyer to the store's own website, which confirms the order.
  const returnUrl = STORE_DOMAIN ? `https://${handle}.${STORE_DOMAIN}/` : new URL('store.html', window.location.href).href;

  if (!data) {
    return (
      <div className="shop sh-store-wait">
        <button type="button" className="sh-backlink" onClick={onBack}>‹ {backLabel}</button>
        {error ? <Problem message={error} onRetry={load} /> : <p className="sh-loading" role="status">Opening the store…</p>}
      </div>
    );
  }
  return <Store data={data} embedded={{ onBack, backLabel, query, returnUrl }} />;
}

// ---------------- Basket ----------------

function Basket({ onStore, onShop }: { onStore: (handle: string) => void; onShop: () => void }) {
  const list = useMemo(() => bags(), []);
  return (
    <>
      <PageTitle>Basket</PageTitle>
      <div className="sh-body">
        {list.length === 0 ? (
          <div className="sh-empty">
            <b>Your basket is empty</b>
            <p>Add things from any store and they’ll wait for you here.</p>
            <button type="button" className="sh-btn" onClick={onShop}>Start shopping</button>
          </div>
        ) : (
          <>
            <p className="sh-hint">Each store has its own basket and checkout, so you pay each seller directly.</p>
            <div className="sh-list">
              {list.map(b => (
                <button type="button" key={b.handle} className="sh-li" onClick={() => onStore(b.handle)}>
                  <span><b>{b.name}</b><small>{b.count} {b.count === 1 ? 'item' : 'items'} in your bag</small></span>
                  <span className="sh-li-go">Check out ›</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}

// ---------------- Orders ----------------

const STATUS: Record<string, string> = {
  new: 'Paid · being prepared', shipped: 'Shipped', delivered: 'Delivered', ready: 'Ready for pickup', collected: 'Collected', canceled: 'Cancelled',
};

function Orders({ shopper, onLogin, onExpired }: { shopper: Shopper | null; onLogin: () => void; onExpired: () => void }) {
  const [orders, setOrders] = useState<ShopperOrder[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    if (!shopper) return;
    setError('');
    myOrders(shopper.token).then(r => setOrders(r.orders), e => {
      if (e instanceof ApiError && e.status === 401) onExpired();
      else setError(e instanceof Error ? e.message : 'Could not load your orders.');
    });
  }, [shopper, onExpired]);
  useEffect(() => { load(); }, [load]);

  return (
    <>
      <PageTitle>Orders</PageTitle>
      <div className="sh-body">
        {!shopper ? (
          <div className="sh-empty">
            <b>See all your orders in one place</b>
            <p>Log in with the email you use at checkout to see orders from every AQUENORA store.</p>
            <button type="button" className="sh-btn" onClick={onLogin}>Log in</button>
          </div>
        ) : error ? (
          <Problem message={error} onRetry={load} />
        ) : !orders ? (
          <p className="sh-loading" role="status">Loading your orders…</p>
        ) : orders.length === 0 ? (
          <div className="sh-empty"><b>No orders yet</b><p>Orders you pay for with {shopper.email} will show here.</p></div>
        ) : (
          <div className="sh-orders">
            {orders.map(o => (
              <article key={o.id} className="sh-order">
                <header>
                  <b>{o.store?.name ?? 'AQUENORA store'}</b>
                  <span className={'sh-status sh-status-' + o.status}>{STATUS[o.status] ?? o.status}</span>
                </header>
                <small>Order #{o.display_id} · {new Date(o.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · {o.fulfillment === 'pickup' ? 'Pickup' : 'Delivery'}</small>
                <ul>{o.items.map((i, n) => <li key={n}>{i.title}{i.quantity > 1 ? ` ×${i.quantity}` : ''}</li>)}</ul>
                <div className="sh-order-total">{formatMoney(o.total, o.currency_code.toUpperCase())}</div>
              </article>
            ))}
          </div>
        )}
        <p className="sh-help">Questions about an order? Email <a href="mailto:orders@aquenora.com?subject=Question%20about%20my%20order">orders@aquenora.com</a> with your order number.</p>
      </div>
    </>
  );
}

// ---------------- Account ----------------

function Account({ shopper, sellerLoggedIn, onLogin, onSell, onSellerLogin, onOrders, onLogOut, onStore }: {
  shopper: Shopper | null; sellerLoggedIn: boolean;
  onLogin: (mode: 'login' | 'signup') => void; onSell: () => void; onSellerLogin: () => void; onOrders: () => void; onLogOut: () => void;
  onStore: (handle: string) => void;
}) {
  const site = STORE_DOMAIN ? `https://app.${STORE_DOMAIN}` : '';
  const { list } = useSaved();
  const [savedOpen, setSavedOpen] = useState(false);
  if (savedOpen) {
    return (
      <>
        <PageTitle>Saved for later</PageTitle>
        <div className="sh-body">
          <button type="button" className="sh-seeall sh-backlink" onClick={() => setSavedOpen(false)}>‹ Account</button>
          {list.length === 0 && <p className="sh-hint">Tap ♡ on anything you like and it shows up here.</p>}
          <div className="sh-grid">
            {list.map(p => (
              <div key={p.id} className="sh-cardwrap">
                <button type="button" className="sh-p" onClick={() => onStore(p.store.handle)}>
                  <div className="sh-p-img"><img src={p.image} alt={p.title} loading="lazy" /></div>
                  <span className="sh-p-t">
                    <b>{p.title}</b>
                    <span>{money(p.price, p.store.country_code, p.currency_code)}</span>
                    <small>{p.store.name}</small>
                  </span>
                </button>
                <Heart item={p} />
              </div>
            ))}
          </div>
        </div>
      </>
    );
  }
  return (
    <>
      <div className="sh-acct">
        {shopper ? (
          <div className="sh-who">
            <span className="sh-av" aria-hidden="true">{(shopper.name || shopper.email)[0]?.toUpperCase()}</span>
            <span><b>{shopper.name || 'Your account'}</b><small>{shopper.email}</small></span>
          </div>
        ) : (
          <div className="sh-guest">
            <b>Your AQUENORA account</b>
            <p>Log in to see your orders from every store.</p>
            <div className="sh-guest-btns">
              <button type="button" className="sh-btn" onClick={() => onLogin('login')}>Log in</button>
              <button type="button" className="sh-btn sh-btn-light" onClick={() => onLogin('signup')}>Create account</button>
            </div>
          </div>
        )}
        <SellCard onSell={onSell} cta={sellerLoggedIn ? 'Go to my store →' : 'Start selling →'} />
        <div className="sh-list">
          <button type="button" className="sh-li" onClick={() => setSavedOpen(true)}>♡ Saved for later{list.length ? ` (${list.length})` : ''} <span>›</span></button>
          <button type="button" className="sh-li" onClick={onOrders}>My orders <span>›</span></button>
          <a className="sh-li" href={`${site}/support`} target="_blank" rel="noopener">Help &amp; support <span>›</span></a>
          <a className="sh-li" href={`${site}/help`} target="_blank" rel="noopener">Help centre <span>›</span></a>
          <a className="sh-li" href={`${site}/privacy`} target="_blank" rel="noopener">Privacy policy <span>›</span></a>
        </div>
        <div className="sh-list">
          <button type="button" className="sh-li" onClick={onSellerLogin}>Already a seller? Go to my store dashboard <span>›</span></button>
        </div>
        {shopper && <button type="button" className="sh-logout" onClick={onLogOut}>Log out</button>}
      </div>
    </>
  );
}

function PageTitle({ children }: { children: ReactNode }) {
  return <header className="sh-top sh-top-plain"><h1 className="sh-title">{children}</h1></header>;
}

// ---------------- tab bar ----------------

const TABS: { key: Tab; label: string; icon: ReactNode }[] = [
  { key: 'home', label: 'Home', icon: <path d="M3 11l9-7 9 7v9H3z" /> },
  { key: 'search', label: 'Search', icon: <><circle cx="11" cy="11" r="7" /><path d="M16 16l5 5" /></> },
  { key: 'basket', label: 'Basket', icon: <><path d="M3 5h2l2 11h11l2-8H6" /><circle cx="9" cy="20" r="1.2" /><circle cx="17" cy="20" r="1.2" /></> },
  { key: 'orders', label: 'Orders', icon: <><rect x="4" y="4" width="16" height="17" rx="2" /><path d="M8 9h8M8 13h8" /></> },
  { key: 'account', label: 'Account', icon: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 5-6 8-6s7 2 8 6" /></> },
];

function TabBar({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  return (
    <nav className="sh-tabbar" aria-label="Shop">
      {TABS.map(t => (
        <button type="button" key={t.key} aria-current={tab === t.key ? 'page' : undefined} className={tab === t.key ? 'on' : ''} onClick={() => onTab(t.key)}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">{t.icon}</svg>
          {t.label}
        </button>
      ))}
    </nav>
  );
}


/** Countries with stores, from the last shopping home load (demo: a sample). */
let knownCountries: { code: string; stores: number }[] = LIVE ? [] : [{ code: 'NG', stores: 12 }, { code: 'GH', stores: 4 }, { code: 'ZA', stores: 3 }, { code: 'KE', stores: 2 }, { code: 'MW', stores: 1 }];

const countryName = (code: string) => (code === 'ALL' ? 'All countries' : code === 'DI' ? 'Diaspora' : COUNTRIES.find(c => c.id === code)?.name ?? code);
const flag = (code: string) => (code === 'ALL' ? '🌍' : code === 'DI' ? '✈️' : String.fromCodePoint(...[...code].map(ch => 0x1f1a5 + ch.charCodeAt(0))));

/** "Shops in Ghana ▾": the buyer's country, with a list to switch to any other (or all of Africa). */
function CountryPicker({ country, onPick }: { country: string; onPick: (c: string) => void }) {
  const [open, setOpen] = useState(false);
  const list = knownCountries;
  return (
    <>
      <button type="button" className="sh-country" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span aria-hidden="true">{flag(country)}</span> {country === 'ALL' ? 'Shops in all countries' : `Shops in ${countryName(country)}`} <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="sh-sheet-back" role="dialog" aria-modal="true" aria-label="Choose a country" onClick={e => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="sh-sheet">
            <div className="sh-sheet-head"><b>Shop from</b><button type="button" aria-label="Close" onClick={() => setOpen(false)}>×</button></div>
            <p className="sh-sheet-sub">See shops and service providers from one country, or all of them. Most shops deliver abroad.</p>
            {[{ code: 'ALL', stores: list.reduce((n, c) => n + c.stores, 0) }, ...list].map(c => (
              <button type="button" key={c.code} className={'sh-country-row' + (c.code === country ? ' on' : '')} onClick={() => { onPick(c.code); setOpen(false); }}>
                <span aria-hidden="true">{flag(c.code)}</span>
                <span>{countryName(c.code)}</span>
                <small>{c.stores ? `${c.stores} ${c.stores === 1 ? 'shop' : 'shops'}` : ''}</small>
                {c.code === country && <i aria-hidden="true">✓</i>}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

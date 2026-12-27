// Production web server for the AQUENORA seller app and store pages. No dependencies.
//
//   <ROOT_DOMAIN>/ and www.<ROOT_DOMAIN>/                 -> AQUENORA's public home page (home.html)
//   app.<ROOT_DOMAIN>                                     -> seller app (index.html)
//   <shop>.<ROOT_DOMAIN>                                  -> that shop's store page (store.html)
//   a seller's own domain (e.g. adirehouse.com)           -> store page; it asks the backend which shop
//   localhost, IPs, *.up.railway.app                      -> seller app; stores via /store.html?shop=<shop>
//
// Env: PORT (default 8080), ROOT_DOMAIN (e.g. aquenora.com; leave unset until the domain is live).
//      VITE_API_URL and VITE_MEDUSA_PUBLISHABLE_KEY (the same public values the app is built with)
//      let store pages carry link previews (photo, name, price) for WhatsApp, Instagram and others,
//      and Google details (structured data, robots.txt, sitemap.xml) so shops show up in search.
//      APP_STORE_URL (optional): a different App Store address for the home page's download button.

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const DIST = join(fileURLToPath(new URL('.', import.meta.url)), 'dist');
const PORT = Number(process.env.PORT) || 8080;
const ROOT_DOMAIN = (process.env.ROOT_DOMAIN ?? '').toLowerCase().replace(/^\.+|\.+$/g, '');
/** Subdomains that are never shop addresses. Shops can't take these names. */
const RESERVED = new Set(['app', 'www', 'api', 'admin', 'mail', 'static', 'cdn', 'stores', 'store', 'shop', 'help', 'support', 'status', 'blog', 'docs', 'billing', 'pay', 'checkout', 'account', 'login', 'signup', 'aquenora', 'aqenora']);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.zip': 'application/zip',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg', '.json', '.txt']);

/** Which page a host shows: the seller app or the store page. */
export function pageForHost(hostHeader, rootDomain = ROOT_DOMAIN) {
  const host = (hostHeader || '').toLowerCase().split(':')[0];
  if (!host || host === 'localhost' || /^[\d.]+$/.test(host) || host.endsWith('.up.railway.app') || host.endsWith('.railway.internal')) return 'app';
  if (!rootDomain) return 'app';
  if (host === rootDomain) return 'app';
  if (host.endsWith('.' + rootDomain)) {
    const sub = host.slice(0, -(rootDomain.length + 1));
    if (sub === 'stores') return 'store'; // the address sellers point their own domains at
    return RESERVED.has(sub) || !/^[a-z0-9-]+$/.test(sub) ? 'app' : 'store';
  }
  return 'store'; // a seller's own domain
}

// ---- link previews (Open Graph) for store and product links ----

const API_URL = (process.env.VITE_API_URL ?? process.env.API_URL ?? '').replace(/\/+$/, '');
const PUBLISHABLE_KEY = process.env.VITE_MEDUSA_PUBLISHABLE_KEY ?? '';
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const SYMBOLS = { ngn: '₦', ghs: 'GH₵', zar: 'R', kes: 'KSh ', usd: '$', gbp: '£', eur: '€', cad: 'CA$', xof: 'CFA ' };
export const money = (n, cur) => `${SYMBOLS[cur] ?? (cur ?? '').toUpperCase() + ' '}${Math.round(Number(n) || 0).toLocaleString('en')}`;

/** Lowest and highest price of a product with options (the first option sets the price). */
function priceRange(p) {
  const choices = p.options?.groups?.[0]?.choices;
  if (!choices?.length) return [p.price, p.price];
  const prices = choices.map((c) => (c.price == null ? p.price : c.price));
  return [Math.min(...prices), Math.max(...prices)];
}

/** The <head> tags for a store or one of its products. Exported for tests. */
export function previewTags(data, productSlug, pageUrl, canonical) {
  const store = data.store;
  const verified = store.verified ? ' ✓ Verified seller on AQUENORA.' : ' On AQUENORA.';
  const product = productSlug ? data.products.find((p) => p.handle === productSlug || p.id === productSlug) : null;
  let title, description, image;
  if (product) {
    const [lo, hi] = priceRange(product);
    const cur = product.currency_code ?? store.currency_code;
    title = `${product.title} · ${lo === hi ? money(lo, cur) : `${money(lo, cur)} – ${money(hi, cur)}`}`;
    description = `${store.name}${verified}${product.description ? ' ' + product.description : ''}`;
    image = product.images?.[0] ?? product.thumbnail;
  } else {
    title = store.name;
    description = `${store.design?.banner?.headline || 'Shop online'} · ${store.name}${verified}`;
    image = store.design?.banner?.image || data.products.find((p) => p.images?.[0])?.images[0] || store.design?.logo;
  }
  description = description.replace(/\s+/g, ' ').trim().slice(0, 200);
  return [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
    canonical ? `<link rel="canonical" href="${esc(canonical)}" />` : '',
    `<meta property="og:type" content="${product ? 'product' : 'website'}" />`,
    `<meta property="og:site_name" content="AQUENORA" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    pageUrl || canonical ? `<meta property="og:url" content="${esc(canonical || pageUrl)}" />` : '',
    image ? `<meta property="og:image" content="${esc(image)}" />` : '',
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}" />`,
  ].filter(Boolean).join('\n    ');
}

// ---- Google: structured data, robots.txt and sitemaps ----
// Google reads these to list shops and products with their price, stock and star rating.
// See https://developers.google.com/search/docs/appearance/structured-data/product

const COUNTRY_NAMES = { NG: 'Nigeria', GH: 'Ghana', KE: 'Kenya', ZA: 'South Africa' };
const absolute = (u, origin) => { try { return new URL(u, origin + '/').href; } catch { return null; } };
/** JSON for inside a <script> tag: "</script>" in a product name can't end it early. */
const ldJson = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** The shop as Google sees it: an online shop, or a local business when it takes bookings. */
function storeLd(store, origin, products) {
  const country = store.country_code && store.country_code !== 'DI' ? store.country_code : null;
  const logo = store.design?.logo ? absolute(store.design.logo, origin) : null;
  const image = store.design?.banner?.image || products.find((p) => p.images?.[0])?.images[0] || store.design?.logo;
  const address = store.city || country
    ? { '@type': 'PostalAddress', ...(store.city ? { addressLocality: store.city } : {}), ...(country ? { addressCountry: country } : {}) }
    : null;
  return {
    '@context': 'https://schema.org',
    '@type': store.bookings ? 'LocalBusiness' : 'OnlineStore',
    '@id': `${origin}/#shop`,
    name: store.name,
    url: `${origin}/`,
    ...(store.design?.banner?.headline ? { description: clip(store.design.banner.headline, 300) } : {}),
    ...(logo ? { logo } : {}),
    ...(image ? { image: absolute(image, origin) } : {}),
    ...(address ? { address } : {}),
    ...(store.category ? { knowsAbout: store.category } : {}),
    ...(country ? { areaServed: store.sells_abroad ? 'Worldwide' : COUNTRY_NAMES[country] ?? country } : {}),
  };
}

/** Whether a product can be bought now, in Google's words. */
function availability(p) {
  if (p.digital) return 'https://schema.org/InStock';
  if (Number(p.stock) > 0) return 'https://schema.org/InStock';
  if (p.made_to_order_days) return 'https://schema.org/MadeToOrder';
  return 'https://schema.org/OutOfStock';
}

/** One product with its price, stock, and the shop's reviews of it. */
function productLd(store, p, origin, reviews = []) {
  const cur = String(p.currency_code ?? store.currency_code ?? '').toUpperCase();
  const [lo, hi] = priceRange(p);
  const url = `${origin}/p/${p.handle ?? p.id}`;
  const images = (p.images?.length ? p.images : p.thumbnail ? [p.thumbnail] : []).map((i) => absolute(i, origin)).filter(Boolean);
  const mine = reviews.filter((r) => r.product_ids?.includes(p.id) && r.rating >= 1 && r.rating <= 5);
  const seller = { '@type': 'Organization', name: store.name, url: `${origin}/` };
  const offers = lo === hi
    ? { '@type': 'Offer', url, price: String(lo), priceCurrency: cur, availability: availability(p), itemCondition: 'https://schema.org/NewCondition', seller }
    : { '@type': 'AggregateOffer', url, lowPrice: String(lo), highPrice: String(hi), offerCount: p.options.groups[0].choices.length, priceCurrency: cur, availability: availability(p), seller };
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${url}#product`,
    name: p.title,
    url,
    sku: p.id,
    ...(p.description ? { description: clip(p.description, 5000) } : {}),
    ...(images.length ? { image: images } : {}),
    ...(p.category ? { category: p.subcategory ? `${p.category} > ${p.subcategory}` : p.category } : {}),
    brand: { '@type': 'Brand', name: store.name },
    offers,
    ...(mine.length
      ? {
          aggregateRating: { '@type': 'AggregateRating', ratingValue: String(Math.round((mine.reduce((a, r) => a + r.rating, 0) / mine.length) * 10) / 10), reviewCount: mine.length, bestRating: '5', worstRating: '1' },
          review: mine.slice(0, 5).map((r) => ({
            '@type': 'Review',
            reviewRating: { '@type': 'Rating', ratingValue: String(r.rating), bestRating: '5', worstRating: '1' },
            author: { '@type': 'Person', name: clip(r.name || 'A customer', 60) },
            ...(r.posted_at ? { datePublished: String(r.posted_at).slice(0, 10) } : {}),
            ...(r.body ? { reviewBody: clip(r.body, 1000) } : {}),
          })),
        }
      : {}),
  };
}

/** The <script type="application/ld+json"> tags for a store page or one of its products. Exported for tests. */
export function structuredData(data, productSlug, origin, reviews = []) {
  const store = data.store;
  const products = data.products ?? [];
  const product = productSlug ? products.find((p) => p.handle === productSlug || p.id === productSlug) : null;
  const items = product
    ? [productLd(store, product, origin, reviews), storeLd(store, origin, products)]
    : [
        storeLd(store, origin, products),
        // The shop's products as a list, each linking to its own page (which carries the full details).
        ...(products.length
          ? [{ '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: products.slice(0, 100).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${origin}/p/${p.handle ?? p.id}` })) }]
          : []),
      ];
  return items.map((o) => `<script type="application/ld+json">${ldJson(o)}</script>`).join('\n    ');
}

const xmlEsc = (s) => esc(s).replace(/'/g, '&apos;');
const day = (d) => { const t = d ? new Date(d) : null; return t && !Number.isNaN(t.getTime()) ? t.toISOString().slice(0, 10) : null; };

/** A shop's sitemap: its home page, booking page and every product page (with photos). Exported for tests. */
export function shopSitemap(data, origin) {
  const products = data.products ?? [];
  const newest = day(products[0]?.created_at);
  const urls = [
    `<url><loc>${xmlEsc(origin + '/')}</loc>${newest ? `<lastmod>${newest}</lastmod>` : ''}</url>`,
    ...(data.store.bookings ? [`<url><loc>${xmlEsc(origin + '/book')}</loc></url>`] : []),
    ...products.map((p) => {
      const photos = (p.images ?? []).slice(0, 10).map((i) => absolute(i, origin)).filter(Boolean);
      const mod = day(p.created_at);
      return `<url><loc>${xmlEsc(`${origin}/p/${p.handle ?? p.id}`)}</loc>${mod ? `<lastmod>${mod}</lastmod>` : ''}${photos.map((i) => `<image:image><image:loc>${xmlEsc(i)}</image:loc></image:image>`).join('')}</url>`;
    }),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join('\n')}\n</urlset>\n`;
}

/** AQUENORA's own public pages (the seller app's address). */
export const APP_PAGES = ['/', '/help', '/support', '/privacy', '/seller-agreement', '/returns'];

export function appPagesSitemap(origin, rootDomain = ROOT_DOMAIN) {
  // The home page at aquenora.com first (it lives on the root domain, the rest on the app's address).
  const urls = [...(rootDomain ? [`https://${rootDomain}/`] : []), ...APP_PAGES.map((p) => origin + p)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${xmlEsc(u)}</loc></url>`).join('\n')}\n</urlset>\n`;
}

// ---- AQUENORA's home page (aquenora.com) ----

/** Whether a request is for the home page's address: aquenora.com itself (through the Cloudflare
 * Worker, which says so, or straight to this server). Exported for tests. */
export function isHomeRequest(req, rootDomain = ROOT_DOMAIN) {
  if (req.headers['x-aquenora-shop-domain']) return false;
  if (req.headers['x-aquenora-site'] === 'home') return true;
  const host = String(req.headers.host || '').toLowerCase().split(':')[0];
  return !!rootDomain && (host === rootDomain || host === `www.${rootDomain}`);
}

/** AQUENORA: Buy, Sell & Schedule on the App Store (without a country, so each visitor gets their own store). */
const APP_STORE_URL = 'https://apps.apple.com/app/id6835020894';

/** home.html with its addresses filled in. Exported for tests. */
export function homePage(html, rootDomain = ROOT_DOMAIN, appStoreUrl = process.env.APP_STORE_URL || APP_STORE_URL) {
  const home = rootDomain ? `https://${rootDomain}` : '';
  const app = rootDomain ? `https://app.${rootDomain}` : '';
  const store = /^https:\/\//.test(appStoreUrl) ? appStoreUrl : '';
  return html
    .replace(/<!--APPSTORE-->([\s\S]*?)<!--\/APPSTORE-->/g, (_, b) => (store ? b : ''))
    .replaceAll('{{APP_STORE_URL}}', esc(store))
    .replaceAll('{{HOME_URL}}', home)
    .replaceAll('{{APP_URL}}', app);
}

/** robots.txt for aquenora.com: everything, and the sitemap on the app's address (it lists every page). */
export function homeRobotsTxt(rootDomain = ROOT_DOMAIN) {
  return ['User-agent: *', 'Allow: /', '', ...(rootDomain ? [`Sitemap: https://app.${rootDomain}/sitemap.xml`, ''] : [])].join('\n');
}

/** The sitemap index on the app's address: AQUENORA's pages, then every shop's own sitemap. Exported for tests. */
export function appSitemapIndex(origin, shops, rootDomain = ROOT_DOMAIN) {
  const entries = [`<sitemap><loc>${xmlEsc(origin + '/sitemap-pages.xml')}</loc></sitemap>`];
  if (rootDomain) {
    for (const s of shops ?? []) {
      if (!/^[a-z0-9-]+$/.test(s.handle ?? '') || RESERVED.has(s.handle)) continue;
      const mod = day(s.updated_at);
      entries.push(`<sitemap><loc>${xmlEsc(`https://${s.handle}.${rootDomain}/sitemap.xml`)}</loc>${mod ? `<lastmod>${mod}</lastmod>` : ''}</sitemap>`);
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.slice(0, 50000).join('\n')}\n</sitemapindex>\n`;
}

/** robots.txt. Shops: everything except private links (order tracking, bookings, reviews, bag). */
export function robotsTxt(origin, shop) {
  const lines = ['User-agent: *', 'Allow: /'];
  if (shop) {
    for (const q of ['track', 'booking', 'review', 'bag', 'reference', 'trxref']) lines.push(`Disallow: /*?${q}=`, `Disallow: /*&${q}=`);
  } else {
    lines.push('Disallow: /interview', 'Disallow: /reset-password', 'Disallow: /live/');
  }
  lines.push('', `Sitemap: ${origin}/sitemap.xml`, '');
  return lines.join('\n');
}

/** The address this request was made on, as https://host (http only for local testing). */
function originOf(req) {
  const host = String(req.headers['x-aquenora-shop-domain'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
  const proto = req.headers['x-forwarded-proto'] === 'https' || (ROOT_DOMAIN && (host === ROOT_DOMAIN || host.endsWith('.' + ROOT_DOMAIN))) ? 'https' : 'http';
  return `${proto}://${host}`;
}

/** The build uses relative paths (./assets/...), which break below the top level (/p/bone-wig). */
export const rootedAssets = (html) => html.replace(/(\s(?:src|href))="\.\//g, '$1="/');

/** The shop a store request is for: its subdomain, its own domain, or ?shop= on the plain address. */
async function shopHandleFor(req, url) {
  const host = (req.headers['x-aquenora-shop-domain'] || req.headers.host || '').toLowerCase().split(':')[0];
  const q = url.searchParams.get('shop');
  if (q) return q.toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (ROOT_DOMAIN && host.endsWith('.' + ROOT_DOMAIN)) {
    const sub = host.slice(0, -(ROOT_DOMAIN.length + 1));
    return RESERVED.has(sub) || sub === 'stores' ? '' : sub;
  }
  if (ROOT_DOMAIN && host && host !== ROOT_DOMAIN && !host.endsWith('.' + ROOT_DOMAIN)) {
    const r = await backend(`/store/domains/${encodeURIComponent(host)}`);
    return r?.handle ?? '';
  }
  return '';
}

const previewCache = new Map();
async function backend(path) {
  if (!API_URL) return null;
  const hit = previewCache.get(path);
  if (hit && hit.until > Date.now()) return hit.data;
  try {
    const res = await fetch(API_URL + path, { headers: { 'x-publishable-api-key': PUBLISHABLE_KEY }, signal: AbortSignal.timeout(2500) });
    const data = res.ok ? await res.json() : null;
    previewCache.set(path, { data, until: Date.now() + 5 * 60_000 });
    if (previewCache.size > 2000) previewCache.delete(previewCache.keys().next().value);
    return data;
  } catch {
    return null;
  }
}

/** store.html with link-preview tags for this store or product, or null to send the plain page. */
async function storePageWithPreview(req, url, file) {
  const handle = await shopHandleFor(req, url);
  if (!handle) return null;
  const data = await backend(`/store/sellers/${encodeURIComponent(handle)}`);
  if (!data?.store) return null;
  const slug = url.pathname.match(/^\/p\/([a-z0-9-]+)\/?$/i)?.[1] ?? null;
  const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  const pageUrl = `${proto}://${(req.headers['x-aquenora-shop-domain'] || req.headers.host || '').split(',')[0]}${url.pathname}${url.search}`;
  // The shop's main address: its own domain when connected (so Google lists one address, not two).
  const origin = data.store.domain ? `https://${data.store.domain}` : originOf(req);
  const product = slug ? data.products.find((p) => p.handle === slug || p.id === slug) : null;
  const path = product ? `/p/${product.handle ?? product.id}` : data.store.bookings && /^\/book\/?$/.test(url.pathname) ? '/book' : '/';
  // Star ratings on a product: the shop's posted reviews that name it.
  const reviews = product && data.store.rating?.count > 0 ? (await backend(`/store/sellers/${encodeURIComponent(handle)}/reviews`))?.reviews ?? [] : [];
  const html = (await load(file)).body.toString('utf8');
  const head = `${previewTags(data, product ? slug : null, pageUrl, origin + path)}\n    ${structuredData(data, product ? slug : null, origin, reviews)}`;
  return html.replace(/<title>[^<]*<\/title>/, () => head).replace(/<meta name="description"[^>]*>\s*/, '');
}

const cache = new Map();
async function load(file) {
  if (cache.has(file)) return cache.get(file);
  const body = await readFile(file);
  const ext = extname(file);
  const entry = { body, gz: COMPRESSIBLE.has(ext) && body.length > 1024 ? gzipSync(body) : null, type: TYPES[ext] ?? 'application/octet-stream' };
  cache.set(file, entry);
  return entry;
}

async function fileFor(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const full = normalize(join(DIST, decoded));
  if (full !== DIST && !full.startsWith(DIST + sep)) return null; // no ../ escapes
  try {
    return (await stat(full)).isFile() ? full : null;
  } catch {
    return null;
  }
}

function securityHeaders(req) {
  const h = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  };
  if (req.headers['x-forwarded-proto'] === 'https') h['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  return h;
}

async function send(req, res, file, status = 200) {
  const { body, gz, type } = await load(file);
  const isAsset = file.includes(`${sep}assets${sep}`);
  const headers = {
    ...securityHeaders(req),
    'Content-Type': type,
    // Hashed files in assets/ (and live-update bundles) never change; pages must always be fresh so new deploys show up.
    'Cache-Control': isAsset || /bundle-\d+\.zip$/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache',
    // The iPhone app reads the live-update manifest from capacitor://localhost.
    ...(file.includes(`${sep}live${sep}`) ? { 'Access-Control-Allow-Origin': '*' } : {}),
    Vary: 'Accept-Encoding',
  };
  const useGz = gz && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
  if (useGz) headers['Content-Encoding'] = 'gzip';
  const out = useGz ? gz : body;
  headers['Content-Length'] = out.length;
  res.writeHead(status, headers);
  res.end(req.method === 'HEAD' ? undefined : out);
}

// ---- Make a post: product photos and logos for the seller app's post pictures ----
// The app draws posts on a canvas, which can only be saved if its photos come with permission
// (CORS). Photos live in the file bucket, so they're passed through here with that permission.
// Only AQUENORA's own addresses are fetched, never any other site.

const POST_PHOTO_MAX = 10 * 1024 * 1024;

/** Whether /post-photo may fetch this address. Exported for tests. */
export function postPhotoAllowed(address, rootDomain = ROOT_DOMAIN, apiUrl = API_URL, extra = process.env.POST_PHOTO_HOSTS ?? '') {
  let u;
  try {
    u = new URL(address);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
  const host = u.hostname.toLowerCase();
  const allowed = [rootDomain, ...extra.split(',')].map((h) => h.trim().toLowerCase()).filter(Boolean);
  try {
    if (apiUrl) allowed.push(new URL(apiUrl).hostname.toLowerCase());
  } catch {
    // no API address
  }
  if (allowed.some((h) => host === h || host.endsWith(`.${h}`))) return true;
  // Cloudflare R2's public bucket addresses.
  return host.endsWith('.r2.dev');
}

async function postPhoto(req, res, url) {
  const address = url.searchParams.get('u') ?? '';
  const fail = (status) => {
    res.writeHead(status, { ...securityHeaders(req), 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
    res.end(status === 404 ? 'Not found' : 'Not allowed');
  };
  if (!postPhotoAllowed(address)) return fail(403);
  try {
    const r = await fetch(address, { redirect: 'error', signal: AbortSignal.timeout(10_000) });
    const type = r.headers.get('content-type') ?? '';
    if (!r.ok || !/^image\/(jpeg|png|webp|gif)/i.test(type)) return fail(404);
    const body = Buffer.from(await r.arrayBuffer());
    if (body.length > POST_PHOTO_MAX) return fail(404);
    res.writeHead(200, {
      ...securityHeaders(req),
      'Content-Type': type,
      'Content-Length': body.length,
      'Cache-Control': 'public, max-age=86400',
      'Access-Control-Allow-Origin': '*',
    });
    return res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    return fail(404);
  }
}

// ---- Google Shopping free listings: the product feeds Google Merchant Center fetches ----
// One feed per country shops ship from (app.aquenora.com/google-shopping/ng.xml); the backend picks
// the products (lib/google-shopping.ts) and this turns them into Google's RSS format.

const G_SINGLE = ['id', 'title', 'description', 'link', 'image_link', 'availability', 'price', 'condition', 'brand', 'identifier_exists', 'product_type', 'google_product_category', 'external_seller_id', 'max_handling_time'];

/** Google's product feed (RSS 2.0 with the g: namespace) for these items. Exported for tests. */
export function googleShoppingXml(items, origin, country) {
  const tag = (name, value) => `<g:${name}>${xmlEsc(String(value))}</g:${name}>`;
  const entries = items.map((it) => {
    const parts = G_SINGLE.filter((k) => it[k] != null && it[k] !== '').map((k) => tag(k, it[k]));
    for (const img of it.additional_image_link ?? []) parts.push(tag('additional_image_link', img));
    for (const s of it.shipping ?? []) parts.push(`<g:shipping>${tag('country', s.country)}${tag('service', s.service)}${tag('price', s.price)}</g:shipping>`);
    return `<item>${parts.join('')}</item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n<channel>\n<title>AQUENORA shops${country ? ` (${xmlEsc(country)})` : ''}</title>\n<link>${xmlEsc(origin + '/')}</link>\n<description>Products from shops on AQUENORA</description>\n${entries.join('\n')}\n</channel>\n</rss>\n`;
}

/** The feed for /google-shopping/<country>.xml, or null (a 404 follows). */
async function googleShoppingFeed(req, url) {
  const country = url.pathname.match(/^\/google-shopping\/([a-z]{2})\.xml$/i)?.[1]?.toUpperCase();
  if (!country || !API_URL) return null;
  try {
    // Its own request: a whole country's products take longer than the 2.5 s page lookups allow.
    const res = await fetch(`${API_URL}/store/google-shopping?country=${country}`, { headers: { 'x-publishable-api-key': PUBLISHABLE_KEY }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return null;
    const data = await res.json();
    return googleShoppingXml(data.items ?? [], originOf(req), country);
  } catch {
    return null;
  }
}

/** robots.txt and sitemaps; null when there's nothing to send (a 404 follows). */
async function seoFile(req, url, shop) {
  const origin = originOf(req);
  const xml = 'application/xml; charset=utf-8';
  if (url.pathname === '/robots.txt') return { body: robotsTxt(origin, shop), type: 'text/plain; charset=utf-8' };
  if (shop) {
    if (url.pathname !== '/sitemap.xml') return null;
    const handle = await shopHandleFor(req, url);
    const data = handle ? await backend(`/store/sellers/${encodeURIComponent(handle)}`) : null;
    if (!data?.store) return null;
    return { body: shopSitemap(data, origin), type: xml };
  }
  if (url.pathname === '/sitemap-pages.xml') return { body: appPagesSitemap(origin), type: xml };
  const list = await backend('/store/sitemap');
  return { body: appSitemapIndex(origin, list?.shops ?? []), type: xml };
}

function sendText(req, res, text, type, cacheControl = 'public, max-age=3600') {
  const body = Buffer.from(text);
  const useGz = body.length > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
  const out = useGz ? gzipSync(body) : body;
  res.writeHead(200, {
    ...securityHeaders(req),
    'Content-Type': type,
    'Cache-Control': cacheControl,
    Vary: 'Accept-Encoding',
    ...(useGz ? { 'Content-Encoding': 'gzip' } : {}),
    'Content-Length': out.length,
  });
  res.end(req.method === 'HEAD' ? undefined : out);
}

export const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      return res.end('OK');
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      return res.end();
    }

    // Sellers' own domains arrive through the Cloudflare Worker (cloudflare/store-worker.js),
    // which says which domain was visited. It only ever chooses the store page over the app.
    const shop = pageForHost(req.headers.host) === 'store' || !!req.headers['x-aquenora-shop-domain'];

    // aquenora.com: the home page; its pictures and icons are ordinary files; anything else is the seller app's.
    if (!shop && isHomeRequest(req)) {
      if (url.pathname === '/') {
        const html = homePage((await load(join(DIST, 'home.html'))).body.toString('utf8'));
        return sendText(req, res, html, 'text/html; charset=utf-8', 'no-cache');
      }
      if (url.pathname === '/robots.txt') return sendText(req, res, homeRobotsTxt(), 'text/plain; charset=utf-8');
      const asset = await fileFor(url.pathname);
      if (asset && !asset.endsWith('.html')) return send(req, res, asset);
      if (ROOT_DOMAIN) {
        res.writeHead(302, { ...securityHeaders(req), Location: `https://app.${ROOT_DOMAIN}${url.pathname}${url.search}` });
        return res.end();
      }
    }

    // Google: robots.txt and sitemaps, for each shop's address and for AQUENORA's own pages.
    if (/^\/(robots\.txt|sitemap\.xml|sitemap-pages\.xml)$/.test(url.pathname)) {
      const seo = await seoFile(req, url, shop);
      if (seo) return sendText(req, res, seo.body, seo.type);
    }
    // app.aquenora.com/google-shopping/ng.xml: the product feeds for Google Shopping's free listings.
    if (!shop && url.pathname.startsWith('/google-shopping/')) {
      const feed = await googleShoppingFeed(req, url);
      if (feed) return sendText(req, res, feed, 'application/xml; charset=utf-8');
    }
    // app.aquenora.com/post-photo?u=<photo>: photos for "Make a post" pictures.
    if (!shop && url.pathname === '/post-photo') return postPhoto(req, res, url);
    // app.aquenora.com/interview: the seller interview (market research).
    const interview = !shop && /^\/interview\/?$/.test(url.pathname);
    // app.aquenora.com/privacy, /support and /seller-agreement: public pages (linked from the App Store listing and Settings).
    const info = !shop && url.pathname.match(/^\/(privacy|support|seller-agreement|help|returns)\/?$/)?.[1];
    const page = join(DIST, shop ? 'store.html' : interview ? 'interview.html' : info ? `${info}.html` : 'index.html');

    // On a shop subdomain every page path shows the store; real files (assets) are still served.
    const file = await fileFor(url.pathname === '/' ? '/__none__' : url.pathname);
    // home.html is a template (filled in above for aquenora.com), never sent as it is.
    if (file && !(shop && file.endsWith('.html')) && !file.endsWith(`${sep}home.html`)) return send(req, res, file);

    // Paths that look like files but don't exist are real 404s; anything else is a page
    // (on a shop's address, .html requests always get the store page).
    if (extname(url.pathname) && !(shop && extname(url.pathname) === '.html')) {
      res.writeHead(404, { ...securityHeaders(req), 'Content-Type': 'text/plain' });
      return res.end('Not found');
    }
    if (shop) {
      // Asset paths are made absolute: the page is also served at deeper addresses (/p/<product>).
      const html = rootedAssets((await storePageWithPreview(req, url, page).catch(() => null)) ?? (await load(page)).body.toString('utf8'));
      const body = Buffer.from(html);
      const useGz = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
      const out = useGz ? gzipSync(body) : body;
      res.writeHead(200, {
        ...securityHeaders(req),
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache',
        Vary: 'Accept-Encoding',
        ...(useGz ? { 'Content-Encoding': 'gzip' } : {}),
        'Content-Length': out.length,
      });
      return res.end(req.method === 'HEAD' ? undefined : out);
    }
    return send(req, res, page);
  } catch (err) {
    console.error(err);
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Server error');
  }
});

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  server.listen(PORT, () => console.log(`AQUENORA web on :${PORT}${ROOT_DOMAIN ? ` (stores at *.${ROOT_DOMAIN})` : ''}`));
}

// Cloudflare Worker for shop addresses: sellers' own domains (Cloudflare for SaaS, "Worker as
// fallback origin") and the shop subdomains of aquenora.com.
//
// Visitors to www.adirehouse.com reach this Worker (route */* on aquenora.com). It sends:
//   /store/*        -> the backend (BACKEND_ORIGIN), so the store page's data requests stay on
//                      the seller's own address (no cross-site permission needed)
//   everything else -> the web service (WEB_ORIGIN), telling it which domain was visited so it
//                      serves the store page.
//
// Variables (Worker -> Settings -> Variables):
//   BACKEND_ORIGIN  e.g. https://api.aquenora.com
//   WEB_ORIGIN      the seller app's address, https://app.aquenora.com

// Addresses on aquenora.com itself (when its DNS records are proxied, orange cloud):
//   <shop>.aquenora.com  -> that shop's store page (Cloudflare's free certificate covers
//                           *.aquenora.com, so no Railway wildcard domain is needed)
//   aquenora.com/        -> AQUENORA's home page (from the web service), with its robots.txt,
//                           pictures and icons
//   aquenora.com/<shop>  -> redirected to <shop>.aquenora.com (the short link in ads)
//   aquenora.com/...     -> redirected to the seller app (app.aquenora.com/...)
//
// Optional variable: ROOT_DOMAIN (default aquenora.com).

// Subdomains that are never shops (keep in sync with RESERVED in app/server.mjs).
const RESERVED = new Set(['app', 'www', 'api', 'admin', 'mail', 'static', 'cdn', 'stores', 'store', 'shop', 'help', 'support', 'status', 'blog', 'docs', 'billing', 'pay', 'checkout', 'account', 'login', 'signup', 'aquenora', 'aqenora']);
// Pages of the seller app that live at aquenora.com/<name> rather than being shops.
const APP_PAGES = new Set(['privacy', 'support', 'seller-agreement', 'help', 'interview', 'reset-password', 'health']);

/** Paths of the home page at aquenora.com, served by the web service rather than redirected. */
function isHomePath(path) {
  return path === '/' || path === '/robots.txt' || path === '/favicon.svg' || path === '/apple-touch-icon.png' || /^\/brand\/[\w.-]+\.(png|svg|jpg|webp)$/.test(path);
}

/** Where a request to the root domain should go, or null when it isn't on the root domain. */
function rootRedirect(url, root, webOrigin) {
  const host = url.hostname.toLowerCase();
  if (host !== root && host !== `www.${root}`) return null;
  const seg = url.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(seg) && !RESERVED.has(seg) && !APP_PAGES.has(seg)) {
    return `https://${seg}.${root}/${url.search}`;
  }
  return new URL(url.pathname + url.search, webOrigin || `https://app.${root}`).href;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const root = (env.ROOT_DOMAIN || 'aquenora.com').toLowerCase();
    // The home page: fetched from the web service, which serves it for x-aquenora-site: home.
    const onRoot = url.hostname.toLowerCase() === root || url.hostname.toLowerCase() === `www.${root}`;
    if (onRoot && isHomePath(url.pathname)) {
      if (!env.WEB_ORIGIN) return new Response('Home page routing is not configured yet.', { status: 503 });
      const headers = new Headers(request.headers);
      headers.set('x-forwarded-host', url.hostname);
      headers.set('x-aquenora-site', 'home');
      headers.delete('x-aquenora-shop-domain');
      headers.delete('host');
      return fetch(new URL(url.pathname + url.search, env.WEB_ORIGIN), { method: request.method === 'HEAD' ? 'HEAD' : 'GET', headers, redirect: 'manual' });
    }
    const redirect = rootRedirect(url, root, env.WEB_ORIGIN);
    if (redirect) return Response.redirect(redirect, 302);
    // A reserved name on our own domain (e.g. stores.aquenora.com opened directly) is not a shop.
    const host = url.hostname.toLowerCase();
    if (host.endsWith(`.${root}`) && RESERVED.has(host.slice(0, -(root.length + 1)))) {
      return Response.redirect(`https://app.${root}/`, 302);
    }
    const toBackend = url.pathname.startsWith('/store/');
    const origin = toBackend ? env.BACKEND_ORIGIN : env.WEB_ORIGIN;
    if (!origin) return new Response('Store routing is not configured yet.', { status: 503 });

    const upstream = new URL(url.pathname + url.search, origin);
    const headers = new Headers(request.headers);
    headers.set('x-forwarded-host', url.hostname);
    headers.set('x-aquenora-shop-domain', url.hostname);
    headers.delete('host');

    return fetch(upstream, {
      method: request.method,
      headers,
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
      redirect: 'manual',
    });
  },
};

// Tests for server.mjs. Run: npm run build && npm run test:server
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';

process.env.ROOT_DOMAIN = 'aquenora.com';
const { server, pageForHost, googleShoppingXml, postPhotoAllowed } = await import('./server.mjs');
let port;

before(() => new Promise(r => server.listen(0, () => { port = server.address().port; r(); })));
after(() => new Promise(r => server.close(r)));

function get(path, host, headers = {}, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = request({ port, path, method, headers: { host, ...headers } }, res => {
      let body = '';
      res.on('data', c => (body += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('which page each address shows', () => {
  assert.equal(pageForHost('aquenora.com'), 'app');
  assert.equal(pageForHost('app.aquenora.com'), 'app');
  assert.equal(pageForHost('www.aquenora.com'), 'app');
  assert.equal(pageForHost('api.aquenora.com'), 'app');
  assert.equal(pageForHost('adirehouse.aquenora.com'), 'store');
  assert.equal(pageForHost('ADIREHOUSE.aquenora.com:443'), 'store');
  assert.equal(pageForHost('stores.aquenora.com'), 'store');
  assert.equal(pageForHost('www.adirehouse.com'), 'store');
  assert.equal(pageForHost('aquenora-web.up.railway.app'), 'app');
  assert.equal(pageForHost('localhost:8080'), 'app');
  assert.equal(pageForHost('10.0.0.5'), 'app');
  assert.equal(pageForHost('adirehouse.com', ''), 'app'); // no ROOT_DOMAIN set: everything is the seller app
});

test('serves the seller app and store pages by address', async () => {
  const app = await get('/', 'app.aquenora.com');
  assert.equal(app.status, 200);
  assert.match(app.body, /<title>AQUENORA: Sell online in Africa and worldwide<\/title>/);
  assert.equal(app.headers['cache-control'], 'no-cache');
  assert.equal(app.headers['x-frame-options'], 'DENY');

  const shop = await get('/', 'adirehouse.aquenora.com');
  assert.match(shop.body, /<title>AQUENORA store<\/title>/);
  const deep = await get('/some/page', 'www.adirehouse.com');
  assert.match(deep.body, /<title>AQUENORA store<\/title>/);
  // A shop address never serves the seller app, even when asked for index.html directly.
  // A product's own address is two levels deep: its scripts and styles must still load.
  const productPage = await get('/p/bone-wig', 'adirehouse.aquenora.com');
  assert.match(productPage.body, /<title>AQUENORA store<\/title>/);
  assert.doesNotMatch(productPage.body, /(src|href)="\.\//);
  const script = productPage.body.match(/src="(\/assets\/[^"]+\.js)"/)[1];
  assert.equal((await get(script, 'adirehouse.aquenora.com')).status, 200);
  const sneaky = await get('/index.html', 'adirehouse.aquenora.com');
  assert.match(sneaky.body, /<title>AQUENORA store<\/title>/);
  // Through the Cloudflare Worker: Railway's own address, but a seller's domain was visited.
  const viaWorker = await get('/', 'web-production-1234.up.railway.app', { 'x-aquenora-shop-domain': 'www.adirehouse.com' });
  assert.match(viaWorker.body, /<title>AQUENORA store<\/title>/);
  assert.match((await get('/', 'web-production-1234.up.railway.app')).body, /<title>AQUENORA: Sell online in Africa and worldwide<\/title>/);
  // The seller interview lives on the app's address, never on a shop.
  assert.match((await get('/interview', 'app.aquenora.com')).body, /<title>AQUENORA seller interview<\/title>/);
  assert.match((await get('/interview', 'adirehouse.aquenora.com')).body, /<title>AQUENORA store<\/title>/);
  // Privacy policy and support pages (App Store listing, Settings).
  assert.match((await get('/privacy', 'app.aquenora.com')).body, /<title>Privacy policy · AQUENORA<\/title>/);
  assert.match((await get('/seller-agreement', 'app.aquenora.com')).body, /<title>Seller agreement · AQUENORA<\/title>/);
  assert.match((await get('/help', 'app.aquenora.com')).body, /<title>Help centre · AQUENORA<\/title>/);
  assert.match((await get('/support', 'app.aquenora.com')).body, /<title>Support · AQUENORA<\/title>/);
  assert.match((await get('/privacy', 'adirehouse.aquenora.com')).body, /<title>AQUENORA store<\/title>/);
});

test('assets, 404s, health, compression, HTTPS header and path tricks', async () => {
  const health = await get('/health', 'x');
  assert.equal(health.status, 200);
  assert.equal((await get('/assets/nope.js', 'app.aquenora.com')).status, 404);
  assert.equal((await get('/../server.mjs', 'app.aquenora.com')).status, 404);
  assert.equal((await get('/%2e%2e/server.mjs', 'app.aquenora.com')).status, 404);
  assert.equal((await get('/', 'app.aquenora.com', {}, 'POST')).status, 405);

  const html = await get('/', 'app.aquenora.com');
  const asset = html.body.match(/assets\/[^"]+\.js/)[0];
  const js = await get('/' + asset, 'app.aquenora.com', { 'accept-encoding': 'gzip' });
  assert.equal(js.status, 200);
  assert.equal(js.headers['content-encoding'], 'gzip');
  assert.equal(js.headers['cache-control'], 'public, max-age=31536000, immutable');

  const https = await get('/', 'app.aquenora.com', { 'x-forwarded-proto': 'https' });
  assert.match(https.headers['strict-transport-security'], /max-age=/);
  const head = await get('/', 'app.aquenora.com', {}, 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(head.body, '');
});

test('link previews: store and product tags, escaped', async () => {
  const { previewTags } = await import('./server.mjs');
  const data = {
    store: { name: 'Adire <House>', currency_code: 'ngn', verified: true, design: { banner: { headline: 'New season', image: 'https://cdn.test/b.jpg' } } },
    products: [{ id: 'prod_1', handle: 'bone-wig', title: 'Bone wig', price: 45000, currency_code: 'ngn', images: ['https://cdn.test/w.jpg'], description: 'Human hair', options: { groups: [{ name: 'Length', choices: [{ label: '12', price: 45000 }, { label: '20', price: 60000 }] }] } }],
  };
  const store = previewTags(data, null, 'https://adirehouse.aquenora.com/');
  assert.match(store, /<title>Adire &lt;House&gt;<\/title>/);
  assert.match(store, /og:image" content="https:\/\/cdn.test\/b.jpg"/);
  assert.match(store, /Verified seller/);
  const product = previewTags(data, 'bone-wig', 'https://adirehouse.aquenora.com/p/bone-wig');
  assert.match(product, /og:title" content="Bone wig · ₦45,000 – ₦60,000"/);
  assert.match(product, /og:image" content="https:\/\/cdn.test\/w.jpg"/);
  assert.match(product, /og:type" content="product"/);
});

test('Google: structured data for shops and products', async () => {
  const { structuredData, previewTags } = await import('./server.mjs');
  const data = {
    store: { name: 'Adire House', handle: 'adirehouse', city: 'Lagos', country_code: 'NG', currency_code: 'ngn', sells_abroad: true, category: 'Fashion & clothing', design: { logo: '/static/logo.png', banner: { headline: 'Hand-dyed adire' } }, rating: { average: 5, count: 1 } },
    products: [
      { id: 'prod_1', handle: 'bone-wig', title: 'Bone wig </script><b>', price: 45000, currency_code: 'ngn', stock: 3, images: ['https://cdn.test/w.jpg'], description: 'Human hair', category: 'Beauty', options: { groups: [{ name: 'Length', choices: [{ label: '12', price: 45000 }, { label: '20', price: 60000 }] }] } },
      { id: 'prod_2', handle: 'kaftan', title: 'Kaftan', price: 30000, currency_code: 'ngn', stock: 0, made_to_order_days: 7, images: [] },
      { id: 'prod_3', handle: 'ebook', title: 'Ebook', price: 2000, currency_code: 'ngn', stock: 0, images: [] , digital: { files: [] } },
    ],
  };
  const parse = (html) => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const reviews = [{ rating: 5, name: 'Ada', body: 'Lovely', product_ids: ['prod_1'], posted_at: '2026-12-01T10:00:00Z' }, { rating: 4, name: 'Tobi', product_ids: ['prod_2'] }];

  const home = structuredData(data, null, 'https://adirehouse.aquenora.com', reviews);
  assert.doesNotMatch(home, /<\/script><b>/); // a product name can't break out of the tag
  const [shop, list] = parse(home);
  assert.equal(shop['@type'], 'OnlineStore');
  assert.equal(shop.logo, 'https://adirehouse.aquenora.com/static/logo.png');
  assert.deepEqual(shop.address, { '@type': 'PostalAddress', addressLocality: 'Lagos', addressCountry: 'NG' });
  assert.equal(list.itemListElement[0].url, 'https://adirehouse.aquenora.com/p/bone-wig');

  const [wig] = parse(structuredData(data, 'bone-wig', 'https://www.adirehouse.com', reviews));
  assert.equal(wig['@type'], 'Product');
  assert.equal(wig.name, 'Bone wig </script><b>');
  assert.equal(wig.offers['@type'], 'AggregateOffer');
  assert.equal(wig.offers.lowPrice, '45000');
  assert.equal(wig.offers.highPrice, '60000');
  assert.equal(wig.offers.priceCurrency, 'NGN');
  assert.equal(wig.offers.availability, 'https://schema.org/InStock');
  assert.equal(wig.aggregateRating.ratingValue, '5');
  assert.equal(wig.aggregateRating.reviewCount, 1);
  assert.equal(wig.review[0].author.name, 'Ada');
  assert.equal(wig.brand.name, 'Adire House');

  const [kaftan] = parse(structuredData(data, 'kaftan', 'https://adirehouse.aquenora.com'));
  assert.equal(kaftan.offers['@type'], 'Offer');
  assert.equal(kaftan.offers.price, '30000');
  assert.equal(kaftan.offers.availability, 'https://schema.org/MadeToOrder');
  assert.equal(kaftan.aggregateRating, undefined);
  assert.equal(parse(structuredData(data, 'ebook', 'https://x.test'))[0].offers.availability, 'https://schema.org/InStock');
  assert.equal(parse(structuredData({ ...data, store: { ...data.store, bookings: true } }, null, 'https://x.test'))[0]['@type'], 'LocalBusiness');

  assert.match(previewTags(data, 'kaftan', 'https://adirehouse.aquenora.com/p/kaftan?x=1', 'https://www.adirehouse.com/p/kaftan'), /<link rel="canonical" href="https:\/\/www.adirehouse.com\/p\/kaftan" \/>/);
});

test('Google: robots.txt and sitemaps', async () => {
  const { shopSitemap, appSitemapIndex, robotsTxt } = await import('./server.mjs');
  const data = { store: { name: 'A', bookings: true }, products: [{ id: 'prod_1', handle: 'bone-wig', title: 'W', images: ['https://cdn.test/w.jpg?a=1&b=2'], created_at: '2026-12-20T09:00:00Z' }] };
  const map = shopSitemap(data, 'https://adirehouse.aquenora.com');
  assert.match(map, /<loc>https:\/\/adirehouse.aquenora.com\/<\/loc><lastmod>2026-12-20<\/lastmod>/);
  assert.match(map, /<loc>https:\/\/adirehouse.aquenora.com\/book<\/loc>/);
  assert.match(map, /<loc>https:\/\/adirehouse.aquenora.com\/p\/bone-wig<\/loc>/);
  assert.match(map, /<image:loc>https:\/\/cdn.test\/w.jpg\?a=1&amp;b=2<\/image:loc>/);

  const index = appSitemapIndex('https://app.aquenora.com', [{ handle: 'adirehouse', updated_at: '2026-12-20T09:00:00Z' }, { handle: 'app' }, { handle: 'bad/../x' }], 'aquenora.com');
  assert.match(index, /<loc>https:\/\/app.aquenora.com\/sitemap-pages.xml<\/loc>/);
  assert.match(index, /<loc>https:\/\/adirehouse.aquenora.com\/sitemap.xml<\/loc><lastmod>2026-12-20<\/lastmod>/);
  assert.doesNotMatch(index, /app.aquenora.com\/sitemap.xml|bad/);

  assert.match(robotsTxt('https://adirehouse.aquenora.com', true), /Disallow: \/\*\?track=\n[\s\S]*Sitemap: https:\/\/adirehouse.aquenora.com\/sitemap.xml/);
  assert.match(robotsTxt('https://app.aquenora.com', false), /Disallow: \/interview/);

  // Served on each address (no backend in tests: the app's index lists only its own pages).
  const shopRobots = await get('/robots.txt', 'adirehouse.aquenora.com');
  assert.equal(shopRobots.status, 200);
  assert.match(shopRobots.headers['content-type'], /text\/plain/);
  assert.match(shopRobots.body, /Sitemap: https:\/\/adirehouse.aquenora.com\/sitemap.xml/);
  const viaWorker = await get('/robots.txt', 'web-production-1234.up.railway.app', { 'x-aquenora-shop-domain': 'www.adirehouse.com', 'x-forwarded-proto': 'https' });
  assert.match(viaWorker.body, /Sitemap: https:\/\/www.adirehouse.com\/sitemap.xml/);
  assert.match((await get('/robots.txt', 'app.aquenora.com')).body, /Disallow: \/interview/);
  const appIndex = await get('/sitemap.xml', 'app.aquenora.com');
  assert.equal(appIndex.status, 200);
  assert.match(appIndex.headers['content-type'], /application\/xml/);
  assert.match(appIndex.body, /<sitemapindex/);
  const pages = await get('/sitemap-pages.xml', 'app.aquenora.com');
  assert.match(pages.body, /<loc>https:\/\/app.aquenora.com\/help<\/loc>/);
  assert.equal((await get('/sitemap.xml', 'adirehouse.aquenora.com')).status, 404); // no store data without a backend
});

test('home page at aquenora.com: filled in, its own robots.txt, the rest goes to the app', async () => {
  const { homePage, isHomeRequest } = await import('./server.mjs');
  const home = await get('/', 'aquenora.com');
  assert.equal(home.status, 200);
  assert.match(home.body, /<title>AQUENORA: Sell online, get booked and get paid/);
  assert.match(home.body, /<link rel="canonical" href="https:\/\/aquenora.com\/">/);
  assert.match(home.body, /href="https:\/\/app.aquenora.com\/" data-signup>Start your free store/);
  // A shop's "Sell like this on AQUENORA" link (?ref=) is passed on to the sign-up buttons.
  assert.match(home.body, /querySelectorAll\('a\[data-signup\]'\)/);
  assert.doesNotMatch(home.body, /\{\{/); // no blanks left
  assert.match(home.body, /href="https:\/\/apps.apple.com\/app\/id6835020894">Download on the App Store/);
  JSON.parse(home.body.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
  assert.match((await get('/', 'www.aquenora.com')).body, /Sell online, get booked/);
  // Through the Cloudflare Worker (Railway's address, home page asked for).
  assert.match((await get('/', 'web-production-1234.up.railway.app', { 'x-aquenora-site': 'home' })).body, /Sell online, get booked/);
  assert.equal((await get('/brand/aquenora-logo-bold.png', 'aquenora.com')).status, 200);
  const robots = await get('/robots.txt', 'aquenora.com');
  assert.match(robots.body, /Sitemap: https:\/\/app.aquenora.com\/sitemap.xml/);
  const other = await get('/orders?x=1', 'aquenora.com');
  assert.equal(other.status, 302);
  assert.equal(other.headers.location, 'https://app.aquenora.com/orders?x=1');
  // The app's own address still opens the seller app, and the template is never sent raw.
  assert.match((await get('/', 'app.aquenora.com')).body, /<title>AQUENORA: Sell online in Africa and worldwide<\/title>/);
  assert.equal((await get('/home.html', 'app.aquenora.com')).status, 404);
  assert.equal(isHomeRequest({ headers: { host: 'aquenora.com', 'x-aquenora-shop-domain': 'www.adirehouse.com' } }), false);
  // Another App Store address can be set (https only).
  const tpl = '<!--APPSTORE--><a href="{{APP_STORE_URL}}">App Store</a><!--/APPSTORE-->';
  assert.equal(homePage(tpl, 'aquenora.com', 'https://apps.apple.com/app/id1'), '<a href="https://apps.apple.com/app/id1">App Store</a>');
  assert.equal(homePage(tpl, 'aquenora.com', 'javascript:alert(1)'), '');
  // The app's sitemap lists the home page first.
  assert.match((await get('/sitemap-pages.xml', 'app.aquenora.com')).body, /<url><loc>https:\/\/aquenora.com\/<\/loc><\/url>\n<url><loc>https:\/\/app.aquenora.com\/<\/loc>/);
});

test('live updates: the manifest is fresh and readable by the iPhone app; bundles are cached', async () => {
  const m = await get('/live/manifest.json', 'app.aquenora.com');
  if (m.status === 404) return; // only after scripts/live-bundle.mjs has run
  assert.equal(m.status, 200);
  assert.equal(m.headers['cache-control'], 'no-cache');
  assert.equal(m.headers['access-control-allow-origin'], '*');
  const { url } = JSON.parse(m.body);
  const z = await get(url, 'app.aquenora.com', {}, 'HEAD');
  assert.equal(z.status, 200);
  assert.equal(z.headers['content-type'], 'application/zip');
  assert.match(z.headers['cache-control'], /immutable/);
});

test('Google Shopping: product feed XML and the returns page', async () => {
  const xml = googleShoppingXml([{
    id: 'prod_1', title: 'Wig & "bundle" <22in>', description: 'Soft', link: 'https://adirehouse.aquenora.com/p/wig',
    image_link: 'https://files.aquenora.com/a.jpg', additional_image_link: ['https://files.aquenora.com/b.jpg'],
    availability: 'in_stock', price: '85000.00 NGN', condition: 'new', brand: 'Adire House', identifier_exists: 'no',
    product_type: 'Beauty & hair > Wigs & hair', external_seller_id: 'sel_1', max_handling_time: 5,
    shipping: [{ country: 'NG', service: 'GIG', price: '3500.00 NGN' }],
  }], 'https://app.aquenora.com', 'NG');
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<rss version="2.0" xmlns:g="http:\/\/base.google.com\/ns\/1.0">/);
  assert.match(xml, /<g:title>Wig &amp; &quot;bundle&quot; &lt;22in&gt;<\/g:title>/);
  assert.match(xml, /<g:price>85000.00 NGN<\/g:price>/);
  assert.match(xml, /<g:additional_image_link>https:\/\/files.aquenora.com\/b.jpg<\/g:additional_image_link>/);
  assert.match(xml, /<g:shipping><g:country>NG<\/g:country><g:service>GIG<\/g:service><g:price>3500.00 NGN<\/g:price><\/g:shipping>/);
  assert.match(xml, /<g:max_handling_time>5<\/g:max_handling_time>/);
  assert.doesNotMatch(xml, /google_product_category/); // left out when unknown
  // No backend in tests: feeds are a 404, never an empty feed that would take every product off Google.
  assert.equal((await get('/google-shopping/ng.xml', 'app.aquenora.com')).status, 404);
  assert.equal((await get('/google-shopping/ng.xml', 'adirehouse.aquenora.com')).status, 404); // only on the app's address
  const returns = await get('/returns', 'app.aquenora.com');
  assert.equal(returns.status, 200);
  assert.match(returns.body, /Returns and refunds/);
});

test('Make a post: photos are passed through only from AQUENORA addresses', async () => {
  const ok = (u) => postPhotoAllowed(u, 'aquenora.com', 'https://api.aquenora.com', 'cdn.example.org');
  assert.equal(ok('https://files.aquenora.com/uploads/a.jpg'), true);
  assert.equal(ok('https://api.aquenora.com/static/a.png'), true);
  assert.equal(ok('https://pub-123.r2.dev/uploads/a.webp'), true);
  assert.equal(ok('https://cdn.example.org/a.jpg'), true);
  assert.equal(ok('https://evil.com/a.jpg'), false);
  assert.equal(ok('https://aquenora.com.evil.com/a.jpg'), false);
  assert.equal(ok('http://files.aquenora.com/a.jpg'), false);
  assert.equal(ok('https://files.aquenora.com:8443/a.jpg'), false);
  assert.equal(ok('https://user:pw@files.aquenora.com/a.jpg'), false);
  assert.equal(ok('not a url'), false);

  const refused = await get('/post-photo?u=' + encodeURIComponent('https://evil.com/a.jpg'), 'app.aquenora.com');
  assert.equal(refused.status, 403);
  assert.equal(refused.headers['access-control-allow-origin'], '*');
  // Not on shop addresses: there it's just a store page.
  assert.notEqual((await get('/post-photo?u=x', 'adirehouse.aquenora.com')).status, 403);
});

// "Make a post": turns a product or service into a picture for Instagram or WhatsApp Status, in the
// shop's own colours, fonts and logo, plus a ready caption. Drawn on the seller's phone (canvas):
// nothing is uploaded or stored, so it costs nothing to run.

import { STORE_DOMAIN } from './api';
import { contrast, loadFonts, STORE_FONTS, type StoreDesign } from './design';
import { IOS_APP } from './native';

export type PostSize = 'feed' | 'status';
export type PostLook = 'band' | 'full' | 'card';

/** Instagram's tall feed post (4:5) and the full-screen Status / Story (9:16). */
export const POST_SIZES: Record<PostSize, { w: number; h: number; label: string }> = {
  feed: { w: 1080, h: 1350, label: 'Feed post' },
  status: { w: 1080, h: 1920, label: 'Status / Story' },
};
export const POST_LOOKS: { key: PostLook; label: string }[] = [
  { key: 'band', label: 'Photo + band' },
  { key: 'full', label: 'Full photo' },
  { key: 'card', label: 'Clean card' },
];

/** What goes on the picture. */
export interface PostContent {
  title: string;
  /** "₦28,500", "From ₦12,000"; null hides the price. */
  price: string | null;
  /** A small line under the name: "2 hr 30 min", "Made to order". */
  detail: string | null;
  /** A corner label such as "Sold out". */
  ribbon: string | null;
  photo: string | null;
  /** Printed at the bottom: "adirehouse.aquenora.com" or "Shop: link in bio". */
  linkText: string;
}

export interface PostBrand {
  name: string;
  design: StoreDesign;
  /** The small "Shop on AQUENORA" line in the corner. */
  mark: boolean;
}

// ---------------- photos ----------------

/**
 * Product photos and logos live on another address (the file bucket), and a canvas that draws a
 * photo from another address without permission can't be saved. The app server passes them
 * through with that permission (/post-photo in server.mjs).
 */
function photoAddress(src: string): string {
  if (/^(data|blob):/.test(src)) return src;
  let u: URL;
  try {
    u = new URL(src, window.location.href);
  } catch {
    return src;
  }
  if (!IOS_APP && u.origin === window.location.origin) return u.href;
  const app = IOS_APP ? (STORE_DOMAIN ? `https://app.${STORE_DOMAIN}` : '') : '';
  return `${app}/post-photo?u=${encodeURIComponent(u.href)}`;
}

function loadImg(src: string, crossOrigin: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('photo'));
    img.src = src;
  });
}

const photoCache = new Map<string, Promise<HTMLImageElement | null>>();

/** A photo the canvas may draw, or null when it can't be had (the post is drawn without it). */
export function loadPostPhoto(src: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  let p = photoCache.get(src);
  if (!p) {
    const address = photoAddress(src);
    p = loadImg(address, !/^(data|blob):/.test(address))
      // Some buckets already allow it: try the photo's own address before giving up.
      .catch(() => (address !== src ? loadImg(src, true) : Promise.reject(new Error('photo'))))
      .catch(() => null);
    photoCache.set(src, p);
  }
  return p;
}

/** Waits for the shop's fonts so the canvas doesn't fall back to a system font. */
export async function loadPostFonts(design: StoreDesign): Promise<void> {
  loadFonts([design.fonts.heading, design.fonts.body]);
  const fams = [design.fonts.heading, design.fonts.body].map(k => STORE_FONTS[k].family);
  try {
    await Promise.race([
      Promise.all(fams.flatMap(f => [document.fonts.load(`600 80px ${f}`), document.fonts.load(`700 40px ${f}`)])),
      new Promise(r => setTimeout(r, 2500)),
    ]);
  } catch {
    // Drawn with the fallback font.
  }
}

// ---------------- drawing ----------------

function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / s, sh = h / s;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Splits text into at most `max` lines that fit `width`, ending with "…" if it had to cut. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(next).width <= width || !line) {
      line = next;
      continue;
    }
    lines.push(line);
    line = words[i];
    if (lines.length === max) {
      line = '';
      let last = lines[max - 1];
      while (last.length > 1 && ctx.measureText(`${last}…`).width > width) last = last.slice(0, -1).trimEnd();
      lines[max - 1] = `${last}…`;
      break;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Draws the post onto the canvas (sized to the post). */
export function drawPost(canvas: HTMLCanvasElement, c: PostContent, brand: PostBrand, size: PostSize, look: PostLook, photo: HTMLImageElement | null, logo: HTMLImageElement | null) {
  const { w: W, h: H } = POST_SIZES[size];
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const col = brand.design.colors;
  const head = STORE_FONTS[brand.design.fonts.heading].family;
  const body = STORE_FONTS[brand.design.fonts.body].family;
  // Status and Stories put the app's own buttons over the top and bottom: keep words out of them.
  const safeTop = size === 'status' ? 250 : 64;
  const safeBottom = size === 'status' ? 250 : 64;
  const pad = 72;

  ctx.fillStyle = col.background;
  ctx.fillRect(0, 0, W, H);

  // Words go at the bottom; measure them first so the photo can fill the space above.
  const pillH = 76;
  let fs = 92;
  let lines: string[] = [];
  for (; fs >= 60; fs -= 8) {
    ctx.font = `600 ${fs}px ${head}`;
    lines = wrap(ctx, c.title, W - pad * 2, 2);
    if (lines.length < 2 || !lines[1].endsWith('…')) break;
  }
  const lh = Math.round(fs * 1.08);
  const textH = pillH + 36 + (c.price ? 82 : 0) + (c.detail ? 56 : 0) + (lines.length - 1) * lh + Math.round(fs * 0.85);
  const textTop = H - safeBottom - textH;

  // The photo area.
  const area = look === 'full'
    ? { x: 0, y: 0, w: W, h: H, r: 0 }
    : look === 'band'
      ? { x: 0, y: 0, w: W, h: textTop - (size === 'status' ? 90 : 56), r: 0 }
      : { x: pad, y: safeTop + 120, w: W - pad * 2, h: textTop - 48 - (safeTop + 120), r: 36 };
  ctx.save();
  roundRect(ctx, area.x, area.y, area.w, area.h, area.r);
  ctx.clip();
  if (photo) cover(ctx, photo, area.x, area.y, area.w, area.h);
  else {
    // No photo: the shop's accent with its first letter, so the post still looks finished.
    ctx.fillStyle = col.accent;
    ctx.fillRect(area.x, area.y, area.w, area.h);
    ctx.fillStyle = col.accent_text;
    ctx.globalAlpha = 0.18;
    ctx.font = `600 ${Math.round(area.h * 0.6)}px ${head}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((c.title.trim()[0] ?? '').toUpperCase(), area.x + area.w / 2, area.y + area.h * 0.45);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }
  ctx.restore();

  const onPhoto = look === 'full';
  if (onPhoto) {
    const g = ctx.createLinearGradient(0, textTop - 260, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.45, 'rgba(0,0,0,0.6)');
    g.addColorStop(1, 'rgba(0,0,0,0.85)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // Logo (or shop name). Over a photo it sits on a pill of the shop's background so it always reads.
  ctx.textBaseline = 'middle';
  const logoH = 84;
  const nameFont = `600 40px ${head}`;
  ctx.font = nameFont;
  const logoW = logo ? Math.min(300, (logo.naturalWidth / logo.naturalHeight) * logoH) : ctx.measureText(brand.name).width;
  const lx = look === 'card' ? pad : pad - 8;
  const ly = look === 'card' ? safeTop + 18 : safeTop;
  if (look !== 'card') {
    ctx.fillStyle = col.background;
    ctx.globalAlpha = 0.92;
    roundRect(ctx, lx - 20, ly - 14, logoW + 40, logoH + 28, 999);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (logo) ctx.drawImage(logo, lx, ly, logoW, logoH);
  else {
    ctx.fillStyle = col.text;
    ctx.fillText(brand.name, lx, ly + logoH / 2);
  }

  // Corner label (Sold out).
  if (c.ribbon) {
    ctx.font = `700 34px ${body}`;
    const rw = ctx.measureText(c.ribbon).width + 56;
    const rx = (look === 'card' ? area.x + area.w - 24 : W - pad) - rw;
    const ry = look === 'card' ? area.y + 24 : safeTop + 12;
    ctx.fillStyle = col.text;
    roundRect(ctx, rx, ry, rw, 68, 999);
    ctx.fill();
    ctx.fillStyle = col.background;
    ctx.fillText(c.ribbon, rx + 28, ry + 35);
  }

  // Words, from the bottom up.
  const ink = onPhoto ? '#ffffff' : col.text;
  const priceInk = onPhoto ? '#ffffff' : contrast(col.accent, col.background) >= 3 ? col.accent : col.text;
  let y = H - safeBottom;

  // Bottom row: the link pill, and the AQUENORA line on the right.
  ctx.font = `700 34px ${body}`;
  const pillW = Math.min(W - pad * 2 - (brand.mark ? 280 : 0), ctx.measureText(c.linkText).width + 64);
  let linkText = c.linkText;
  while (linkText.length > 4 && ctx.measureText(linkText).width > pillW - 64) linkText = linkText.slice(0, -2);
  if (linkText !== c.linkText) linkText = `${linkText.trimEnd()}…`;
  y -= pillH;
  ctx.fillStyle = col.accent;
  roundRect(ctx, pad, y, pillW, pillH, 999);
  ctx.fill();
  ctx.fillStyle = col.accent_text;
  ctx.fillText(linkText, pad + 32, y + pillH / 2 + 1);
  if (brand.mark) {
    ctx.font = `600 26px ${body}`;
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.7;
    ctx.textAlign = 'right';
    ctx.fillText('Shop on AQUENORA', W - pad, y + pillH / 2 + 1);
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  }
  y -= 36;

  ctx.textBaseline = 'alphabetic';
  if (c.price) {
    ctx.font = `800 60px ${body}`;
    ctx.fillStyle = priceInk;
    ctx.fillText(c.price, pad, y);
    y -= 60 + 22;
  }
  if (c.detail) {
    ctx.font = `600 34px ${body}`;
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.8;
    ctx.fillText(c.detail, pad, y);
    ctx.globalAlpha = 1;
    y -= 34 + 22;
  }
  // Name: as big as fits in two lines (measured above).
  ctx.font = `600 ${fs}px ${head}`;
  ctx.fillStyle = ink;
  for (let i = lines.length - 1; i >= 0; i--) {
    ctx.fillText(lines[i], pad, y);
    y -= lh;
  }
}

/** The post as a JPEG file. */
export function postBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not make the picture.'))), 'image/jpeg', 0.9));
}

// ---------------- caption ----------------

const CATEGORY_TAG: Record<string, string> = {
  'Fashion & clothing': 'Fashion',
  'Beauty & hair': 'Beauty',
  'Food & drinks': 'Food',
  'Home & decor': 'HomeDecor',
  'Art & crafts': 'Art',
  'Digital products': 'Digital',
  'Services & bookings': 'Business',
};

const tag = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)/g, '').replace(/[^A-Za-z0-9]+(.)?/g, (_, ch: string | undefined) => (ch ? ch.toUpperCase() : '')).replace(/^./, ch => ch.toUpperCase());

/** First sentence of a description, at most 120 characters. */
function firstSentence(text: string | null | undefined): string {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const m = t.match(/^.+?[.!?](\s|$)/);
  const s = (m ? m[0] : t).trim();
  return s.length <= 120 ? s : `${s.slice(0, 117).replace(/\s+\S*$/, '')}…`;
}

const PRODUCT_OPENERS = [
  (n: string, shop: string) => `New in at ${shop}: ${n}`,
  (n: string) => `Just in: ${n}`,
  (n: string, shop: string) => `Fresh from ${shop}: ${n}`,
  (n: string) => `Have you seen this? ${n}`,
  (n: string) => `This week's pick: ${n}`,
  (n: string) => `Order yours: ${n}`,
  (n: string, shop: string) => `Made for you at ${shop}: ${n}`,
];
const SERVICE_OPENERS = [
  (n: string) => `Now taking bookings: ${n}`,
  (n: string, shop: string) => `Book your ${n} with ${shop}`,
  (n: string) => `Slots are open for ${n}`,
  (n: string) => `Treat yourself: ${n}`,
  (n: string, shop: string) => `${shop} is booking ${n} this week`,
];

export interface CaptionInput {
  kind: 'product' | 'service';
  name: string;
  description?: string | null;
  price: string | null;
  shop: string;
  link: string;
  category?: string | null;
  city?: string | null;
  soldOut?: boolean;
  /** "Contact to book" services. */
  contact?: boolean;
  /** Which opening line (rotates when the seller asks for another). */
  variant: number;
}

/** The ready caption: opening line, a line from the description, price, link and a few hashtags. */
export function postCaption(c: CaptionInput): string {
  const openers = c.kind === 'service' ? SERVICE_OPENERS : PRODUCT_OPENERS;
  const n = ((c.variant % openers.length) + openers.length) % openers.length;
  const first = c.soldOut
    ? `Sold out for now: ${c.name}. Tap the link to be told when it's back.`
    : c.contact
      ? `Taking enquiries for ${c.name}. Message us to book.`
      : openers[n](c.name, c.shop);
  const lines = [first];
  const desc = firstSentence(c.description);
  if (desc) lines.push(desc);
  if (c.price && !c.soldOut) lines.push(c.price);
  lines.push('', `${c.kind === 'service' ? 'Book here' : c.soldOut ? 'See it here' : 'Order here'}: ${c.link}`);
  const cat = CATEGORY_TAG[c.category ?? ''];
  const city = c.city ? tag(c.city) : '';
  const tags = [`#${tag(c.shop)}`, cat ? `#${city}${cat}` : city ? `#${city}` : '', '#ShopAfrican'].filter(t => t.length > 1);
  lines.push([...new Set(tags)].join(' '));
  return lines.join('\n');
}

/** Adds ?from=instagram / whatsapp so the seller's visit stats show where people came from. */
export function trackedLink(link: string, from: 'instagram' | 'whatsapp'): string {
  return `${link}${link.includes('?') ? '&' : '?'}from=${from}`;
}

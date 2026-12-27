// "Print my poster": an A4 poster, a counter card that folds to stand, and a sheet of 12 stickers,
// each with the shop's QR code, link and the AQUENORA logo, in the shop's own colours and fonts.
// Each page is drawn on a canvas on the seller's phone and put in one PDF (nothing is uploaded).

import { jsPDF } from 'jspdf';
import qrcode from 'qrcode-generator';
import { contrast, readableOn, STORE_FONTS, type StoreDesign } from './design';
import { loadPostFonts, loadPostPhoto } from './postImage';

export type PosterPage = 'poster' | 'card' | 'stickers';
export type PosterAction = 'shop' | 'book';

export const POSTER_PAGES: { key: PosterPage; label: string }[] = [
  { key: 'poster', label: 'A4 poster' },
  { key: 'card', label: 'Counter card' },
  { key: 'stickers', label: 'Stickers' },
];

export interface PosterInfo {
  shop: string;
  /** A small line under the name, such as "Fashion · Lagos". */
  tagline: string | null;
  /** The address the QR code opens (already tagged ?from=qr). */
  url: string;
  action: PosterAction;
  design: StoreDesign;
}

/** Pictures the pages need, loaded once. */
export interface PosterAssets {
  logo: HTMLImageElement | null;
  /** AQUENORA logo for light backgrounds (dark words) and its white mark for dark ones. */
  aqDark: HTMLImageElement | null;
  aqMarkWhite: HTMLImageElement | null;
}

/** A4, in millimetres. */
const A4 = { w: 210, h: 297 };
/** Pixels per millimetre in the PDF (about 200 dots per inch, sharp enough for QR codes). */
const PRINT_SCALE = 7.875;

/** Adds ?from=qr so the seller's visit stats show people who scanned a poster. */
export function qrLink(link: string): string {
  return `${link}${link.includes('?') ? '&' : '?'}from=qr`;
}

const shortLink = (url: string) => url.replace(/^https?:\/\//, '').replace(/[?&]from=qr$/, '').replace(/\/$/, '');

export async function loadPosterAssets(design: StoreDesign): Promise<PosterAssets> {
  const [logo, aqDark, aqMarkWhite] = await Promise.all([
    loadPostPhoto(design.logo),
    loadPostPhoto('brand/aquenora-logo-bold.png'),
    loadPostPhoto('brand/aquenora-mark-white.png'),
    loadPostFonts(design),
  ]);
  return { logo, aqDark, aqMarkWhite };
}

// ---------------- drawing helpers (all sizes in mm) ----------------

type Ctx = CanvasRenderingContext2D;

interface Look {
  bg: string;
  ink: string;
  accent: string;
  accentInk: string;
  /** QR squares: dark enough to scan on white. */
  qrInk: string;
  /** Border round the QR box: the accent if it shows on the background. */
  frame: string;
  head: string;
  body: string;
  dark: boolean;
}

function lookOf(d: StoreDesign): Look {
  const c = d.colors;
  const font = (k: keyof typeof STORE_FONTS) => STORE_FONTS[k].family;
  return {
    bg: c.background,
    ink: c.text,
    accent: c.accent,
    accentInk: c.accent_text || readableOn(c.accent),
    qrInk: contrast(c.text, '#ffffff') >= 7 ? c.text : '#111111',
    frame: contrast(c.accent, c.background) >= 1.6 ? c.accent : c.text,
    head: font(d.fonts.heading),
    body: font(d.fonts.body),
    dark: readableOn(c.background) === '#ffffff',
  };
}

/** Sets a font no bigger than fits `maxW`, starting from `size`. */
function fit(ctx: Ctx, text: string, maxW: number, size: number, weight: number, family: string, min = size * 0.45): number {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (s > min && ctx.measureText(text).width > maxW) {
    s *= 0.94;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  return s;
}

/** Greedy word wrap; null if it needs more than `max` lines or a word is wider than `maxW`. */
function wrapLines(ctx: Ctx, text: string, maxW: number, max: number): string[] | null {
  const lines: string[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxW) { line = next; continue; }
    if (!line || ctx.measureText(word).width > maxW) return null;
    lines.push(line);
    line = word;
  }
  if (line) lines.push(line);
  return lines.length <= max ? lines : null;
}

/** The name on up to `maxLines` lines, as big as fits. Returns the height used. */
function drawName(ctx: Ctx, name: string, x: number, top: number, maxW: number, size: number, family: string, align: CanvasTextAlign = 'center', maxLines = 2): number {
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  let s = size;
  let lines: string[] | null = null;
  for (; s > size * 0.4; s *= 0.94) {
    ctx.font = `600 ${s}px ${family}`;
    lines = wrapLines(ctx, name, maxW, maxLines);
    if (lines) break;
  }
  if (!lines) {
    // Still too long at the smallest size: one line, cut with "…".
    let cut = name;
    while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxW) cut = cut.slice(0, -1).trimEnd();
    lines = [`${cut}…`];
  }
  const lh = s * 1.12;
  lines.forEach((l, i) => ctx.fillText(l, x, top + i * lh));
  return lines.length * lh;
}

/** The QR code in a white rounded box (with the 4-square quiet zone scanners want). */
function drawQr(ctx: Ctx, url: string, x: number, y: number, size: number, look: Look, frame: number) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  const r = size * 0.07;
  if (frame > 0) {
    ctx.fillStyle = look.frame;
    ctx.beginPath();
    ctx.roundRect(x - frame, y - frame, size + frame * 2, size + frame * 2, r + frame);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, r);
  ctx.fill();
  const m = size / (n + 8);
  ctx.fillStyle = look.qrInk;
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      // A hair wider than a square, so neighbours join without white seams.
      if (qr.isDark(row, col)) ctx.fillRect(x + (col + 4) * m, y + (row + 4) * m, m + 0.02, m + 0.02);
    }
  }
}

/** The shop's logo, or a round initial in the accent colour. Returns the height used. */
function drawLogo(ctx: Ctx, info: PosterInfo, a: PosterAssets, look: Look, cx: number, top: number, boxW: number, boxH: number): number {
  if (a.logo) {
    const s = Math.min(boxW / a.logo.naturalWidth, boxH / a.logo.naturalHeight);
    const w = a.logo.naturalWidth * s, h = a.logo.naturalHeight * s;
    ctx.drawImage(a.logo, cx - w / 2, top, w, h);
    return h;
  }
  const d = boxH * 0.78;
  ctx.fillStyle = look.accent;
  ctx.beginPath();
  ctx.arc(cx, top + d / 2, d / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = look.accentInk;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${d * 0.5}px ${look.head}`;
  ctx.fillText((info.shop.trim()[0] ?? 'A').toUpperCase(), cx, top + d / 2 + d * 0.03);
  return d;
}

/** "AQUENORA logo · Shop on AQUENORA" centred on a line. */
function drawFooter(ctx: Ctx, a: PosterAssets, look: Look, cx: number, midY: number, h: number, words: string | null) {
  const logo = look.dark ? a.aqMarkWhite : a.aqDark;
  const gap = h * 0.6;
  ctx.font = `600 ${h * 0.72}px ${look.body}`;
  // The white mark has no name next to it, so dark backgrounds spell it out.
  const label = words ?? (look.dark ? 'AQUENORA' : '');
  const textW = label ? ctx.measureText(label).width : 0;
  const lw = logo ? (logo.naturalWidth / logo.naturalHeight) * h : 0;
  const total = lw + (label && logo ? gap : 0) + textW;
  let x = cx - total / 2;
  ctx.globalAlpha = 0.85;
  if (logo) {
    ctx.drawImage(logo, x, midY - h / 2, lw, h);
    x += lw + gap;
  }
  if (label) {
    ctx.fillStyle = look.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, midY);
  }
  ctx.globalAlpha = 1;
}

function pill(ctx: Ctx, text: string, cx: number, top: number, h: number, look: Look, align: 'center' | 'left' = 'center') {
  ctx.font = `800 ${h * 0.5}px ${look.body}`;
  const w = ctx.measureText(text).width + h * 1.1;
  const x = align === 'center' ? cx - w / 2 : cx;
  ctx.fillStyle = look.accent;
  ctx.beginPath();
  ctx.roundRect(x, top, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = look.accentInk;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, top + h / 2 + h * 0.02);
}

const callToAction = (action: PosterAction) => (action === 'book' ? 'Scan to book' : 'Scan to shop');

// ---------------- pages ----------------

function drawPoster(ctx: Ctx, info: PosterInfo, a: PosterAssets) {
  const look = lookOf(info.design);
  const { w: W, h: H } = A4;
  ctx.fillStyle = look.bg;
  ctx.fillRect(0, 0, W, H);
  const cx = W / 2;
  let y = 18;
  y += drawLogo(ctx, info, a, look, cx, y, 90, 34) + 6;
  ctx.fillStyle = look.ink;
  y += drawName(ctx, info.shop, cx, y, W - 36, 17, look.head) + 2;
  if (info.tagline) {
    ctx.globalAlpha = 0.75;
    fit(ctx, info.tagline, W - 40, 6.2, 500, look.body);
    ctx.textBaseline = 'top';
    ctx.fillText(info.tagline, cx, y);
    ctx.globalAlpha = 1;
    y += 8;
  }
  // The QR code fills what's left above the button, link and footer.
  const qr = Math.min(122, H - y - 82);
  y += 6;
  drawQr(ctx, info.url, cx - qr / 2, y, qr, look, 1.6);
  y += qr + 10;
  pill(ctx, callToAction(info.action), cx, y, 21, look);
  y += 21 + 7;
  ctx.fillStyle = look.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  fit(ctx, shortLink(info.url), W - 30, 8.5, 700, look.body);
  ctx.fillText(shortLink(info.url), cx, y);
  drawFooter(ctx, a, look, cx, H - 13, 6, 'Shop on AQUENORA');
}

/** One half of the counter card (148 × 105 mm). */
function cardPanel(ctx: Ctx, info: PosterInfo, a: PosterAssets, look: Look, x: number, y: number, w: number, h: number) {
  const pad = 9;
  const qr = h - pad * 2 - 10;
  drawQr(ctx, info.url, x + pad + 1, y + pad, qr, look, 1);
  const tx = x + pad + qr + 9;
  const tw = w - (tx - x) - pad;
  let ty = y + pad + 4;
  ctx.fillStyle = look.ink;
  ty += drawName(ctx, info.shop, tx, ty, tw, 11, look.head, 'left', 3) + 4;
  pill(ctx, callToAction(info.action), tx, ty, 10, look, 'left');
  ty += 10 + 5;
  ctx.fillStyle = look.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  fit(ctx, shortLink(info.url), tw, 5, 700, look.body, 2.6);
  ctx.fillText(shortLink(info.url), tx, ty);
  drawFooter(ctx, a, look, x + w / 2, y + h - 7, 4, null);
}

function drawCard(ctx: Ctx, info: PosterInfo, a: PosterAssets) {
  const look = lookOf(info.design);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, A4.w, A4.h);
  // A5 (148 × 210): cut out, then fold in the middle so both A6 halves face out.
  const w = 148, h = 210;
  const x = (A4.w - w) / 2, y = 30;
  ctx.fillStyle = look.bg;
  ctx.fillRect(x, y, w, h);
  // Top half upside down, so it reads the right way once folded into a tent.
  ctx.save();
  ctx.translate(x + w, y + h / 2);
  ctx.rotate(Math.PI);
  cardPanel(ctx, info, a, look, 0, 0, w, h / 2);
  ctx.restore();
  cardPanel(ctx, info, a, look, x, y + h / 2, w, h / 2);
  // Cut line round the card, fold line across it.
  ctx.setLineDash([2, 1.5]);
  ctx.lineWidth = 0.3;
  ctx.strokeStyle = '#9a9a9a';
  ctx.strokeRect(x, y, w, h);
  ctx.strokeStyle = look.dark ? 'rgba(255,255,255,.5)' : 'rgba(0,0,0,.35)';
  ctx.beginPath();
  ctx.moveTo(x, y + h / 2);
  ctx.lineTo(x + w, y + h / 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#555555';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = `600 4.2px system-ui, sans-serif`;
  ctx.fillText('Cut along the grey line, then fold on the dotted line so the card stands up.', A4.w / 2, y + h + 8);
}

function drawStickers(ctx: Ctx, info: PosterInfo, a: PosterAssets) {
  const look = lookOf(info.design);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, A4.w, A4.h);
  const size = 60, gap = 8;
  const x0 = (A4.w - (size * 3 + gap * 2)) / 2;
  const y0 = (A4.h - (size * 4 + gap * 3)) / 2;
  const cta = callToAction(info.action).toUpperCase();
  const link = shortLink(info.url);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      const x = x0 + c * (size + gap), y = y0 + r * (size + gap);
      ctx.fillStyle = look.bg;
      ctx.beginPath();
      ctx.roundRect(x, y, size, size, 5);
      ctx.fill();
      ctx.setLineDash([1.5, 1.2]);
      ctx.lineWidth = 0.25;
      ctx.strokeStyle = '#b0b0b0';
      ctx.beginPath();
      ctx.roundRect(x - 1.5, y - 1.5, size + 3, size + 3, 6);
      ctx.stroke();
      ctx.setLineDash([]);
      const qr = 36;
      drawQr(ctx, info.url, x + (size - qr) / 2, y + 5, qr, look, 0.7);
      ctx.fillStyle = look.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      fit(ctx, cta, size - 8, 5, 800, look.body);
      ctx.fillText(cta, x + size / 2, y + 44);
      ctx.globalAlpha = 0.85;
      fit(ctx, link, size - 8, 3.3, 600, look.body, 2);
      ctx.fillText(link, x + size / 2, y + 50.5);
      ctx.globalAlpha = 1;
      drawFooter(ctx, a, look, x + size / 2, y + size - 3.6, 2.4, null);
    }
  }
}

const DRAW: Record<PosterPage, (ctx: Ctx, info: PosterInfo, a: PosterAssets) => void> = {
  poster: drawPoster,
  card: drawCard,
  stickers: drawStickers,
};

/** Draws one A4 page onto the canvas, `scale` pixels per millimetre. */
export function drawPosterPage(canvas: HTMLCanvasElement, page: PosterPage, info: PosterInfo, a: PosterAssets, scale: number) {
  canvas.width = Math.round(A4.w * scale);
  canvas.height = Math.round(A4.h * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  DRAW[page](ctx, info, a);
}

/** All three pages in one A4 PDF. */
export function buildPosterPdf(info: PosterInfo, a: PosterAssets): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const canvas = document.createElement('canvas');
  POSTER_PAGES.forEach((p, i) => {
    if (i > 0) doc.addPage('a4');
    drawPosterPage(canvas, p.key, info, a, PRINT_SCALE);
    doc.addImage(canvas.toDataURL('image/jpeg', 0.93), 'JPEG', 0, 0, A4.w, A4.h, undefined, 'FAST');
  });
  canvas.width = canvas.height = 0;
  return doc;
}

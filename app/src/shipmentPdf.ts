// The shipping form as a real PDF (A4 page or 4×6 inch label), built in the app so it works in the
// iPhone app too: it's shared to the share sheet (Save to Files, WhatsApp, Print) or downloaded.
import { jsPDF } from 'jspdf';
import { WORLD_BY_CODE } from './countries';
import type { Order } from './data';
import { CARRIERS, FORM_LAYOUTS, type Carrier, type ShipFrom, type ShippingForm } from './shipping';

export interface PdfInput {
  order: Order;
  form: ShippingForm;
  shop: { name: string; email: string; logo: string | null };
  from: ShipFrom | null;
  /** The seller's country (ISO), for "country of origin". */
  homeCode: string;
  /** e.g. "NGN". */
  currency: string;
  /** Item price in the seller's money for orders without items (demo). */
  fallbackAmount: number;
}

const countryName = (code?: string | null) => (code ? WORLD_BY_CODE.get(code.toUpperCase())?.name ?? code : '');
// The PDF's built-in fonts only have Western European letters: drop anything else (emoji, ₦).
const clean = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '').trim();
const money = (n: number, cur: string) => `${cur} ${Math.round(n).toLocaleString('en-GB')}`;

function hex(c: string): [number, number, number] {
  const h = c.replace('#', '');
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

/** A logo URL as a data URL jsPDF can draw (null if it can't be loaded). */
async function loadImage(url: string): Promise<{ data: string; w: number; h: number } | null> {
  try {
    const blob = await (await fetch(url, { mode: 'cors' })).blob();
    const data = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(blob); });
    const size = await new Promise<{ w: number; h: number }>((ok, no) => { const i = new Image(); i.onload = () => ok({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = no; i.src = data; });
    // jsPDF draws PNG and JPEG; turn anything else (WebP) into PNG.
    if (/^data:image\/(png|jpe?g)/.test(data)) return { data, ...size };
    const canvas = document.createElement('canvas');
    canvas.width = size.w; canvas.height = size.h;
    const img = new Image(); img.src = data; await img.decode();
    canvas.getContext('2d')!.drawImage(img, 0, 0);
    return { data: canvas.toDataURL('image/png'), ...size };
  } catch {
    return null;
  }
}

export async function buildShipmentPdf(input: PdfInput): Promise<jsPDF> {
  const { order, form, shop, from, homeCode, currency } = input;
  const label = form.paper === 'label';
  const doc = new jsPDF({ unit: 'mm', format: label ? [101.6, 152.4] : 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const m = label ? 5 : 14;
  const look = FORM_LAYOUTS[form.layout];
  const fs = (n: number) => doc.setFontSize(label ? n * 0.78 : n);
  const ship = order.shipping;
  const a = order.address;
  const items = order.items?.length ? order.items : [{ title: order.item, quantity: 1, unit_price: input.fallbackAmount }];
  const declared = items.reduce((s, i) => s + i.quantity * i.unit_price, 0);
  const orderNo = order.id.length > 8 ? order.id.slice(-6).toUpperCase() : order.id;
  const date = (order.created_at ? new Date(order.created_at) : new Date()).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const abroad = !!a?.country && !!homeCode && a.country.toUpperCase() !== homeCode;
  let y = 0;

  // Header band in the carrier's colours.
  const bandH = label ? 14 : 22;
  doc.setFillColor(...hex(look.band));
  doc.rect(0, 0, W, bandH, 'F');
  doc.setTextColor(...hex(look.ink));
  doc.setFont('helvetica', 'bold');
  fs(20);
  const carrier = form.layout === 'plain' ? (ship ? CARRIERS[ship.carrier as Carrier] ?? 'Shipment' : 'Shipment') : look.name;
  doc.text(clean(carrier), m, bandH / 2 + (label ? 2 : 3));
  fs(10);
  doc.setFont('helvetica', 'normal');
  doc.text(clean(`Order #${orderNo}  ·  ${date}`), W - m, bandH / 2 + 1.5, { align: 'right' });
  y = bandH + (label ? 4 : 8);

  // Shop name and logo.
  doc.setTextColor(17, 17, 17);
  const logo = form.logo && shop.logo ? await loadImage(shop.logo) : null;
  if (logo) {
    const h = label ? 9 : 14;
    const w = Math.min((logo.w / logo.h) * h, label ? 30 : 50);
    doc.addImage(logo.data, m, y - 1, w, (w / ((logo.w / logo.h) * h)) * h);
  }
  doc.setFont('helvetica', 'bold');
  fs(14);
  doc.text(clean(shop.name || 'Shop'), logo ? W - m : m, y + 4, logo ? { align: 'right' } : undefined);
  doc.setFont('helvetica', 'normal');
  fs(9);
  doc.setTextColor(90, 90, 90);
  doc.text(clean(`Shipment details${abroad ? ' · International' : ''}${ship ? ` · ${ship.name}` : ''}`), logo ? W - m : m, y + 9, logo ? { align: 'right' } : undefined);
  y += label ? 14 : 20;

  // A titled box with lines of text; returns its height.
  const box = (title: string, lines: string[], x: number, top: number, w: number, big = false) => {
    const pad = label ? 2 : 4;
    const lh = (big ? 5.6 : 4.6) * (label ? 0.72 : 1);
    const wrapped = lines.filter(Boolean).flatMap(l => doc.splitTextToSize(clean(l), w - pad * 2) as string[]);
    const h = pad * 2 + (label ? 3.5 : 5) + wrapped.length * lh;
    doc.setDrawColor(40, 40, 40);
    doc.setLineWidth(0.3);
    doc.rect(x, top, w, h);
    doc.setTextColor(100, 100, 100);
    doc.setFont('helvetica', 'bold');
    fs(7.5);
    doc.text(title.toUpperCase(), x + pad, top + pad + 2);
    doc.setTextColor(17, 17, 17);
    doc.setFont('helvetica', big ? 'bold' : 'normal');
    fs(big ? 11.5 : 10);
    wrapped.forEach((l, i) => doc.text(l, x + pad, top + pad + (label ? 5.5 : 7) + i * lh));
    return h;
  };

  const fromLines = from
    ? [from.name || shop.name, from.address, [from.city, from.region, from.postal_code].filter(Boolean).join(', '), countryName(from.country), form.fields.phone && from.phone ? `Tel: ${from.phone}` : '', form.fields.email && shop.email && !label ? shop.email : '']
    : [shop.name, countryName(homeCode)];
  const toLines = a
    ? [order.name, a.address, [a.city, a.region, a.postal_code].filter(Boolean).join(', '), countryName(a.country), form.fields.phone && order.phone ? `Tel: ${order.phone}` : '', form.fields.email && order.email && !label ? order.email : '']
    : [order.name, order.place ?? '', form.fields.phone && order.phone ? `Tel: ${order.phone}` : ''];

  if (label) {
    // Label: recipient big on top, sender under it.
    y += box('Ship to', toLines, m, y, W - m * 2, true) + 3;
    y += box('From', fromLines, m, y, W - m * 2) + 3;
  } else {
    const half = (W - m * 2 - 6) / 2;
    const h = Math.max(box('From (shipper)', fromLines, m, y, half), box('To (recipient)', toLines, m + half + 6, y, half, true));
    y += h + 6;
  }

  // Service.
  if (ship) {
    const service = label
      ? [`${ship.name}${ship.days ? ` · ${ship.days}` : ''}`]
      : [`${CARRIERS[ship.carrier as Carrier] ?? ship.carrier}: ${ship.name}`, ship.days ? `Delivery time: ${ship.days}` : '', form.fields.values ? `Shipping paid by buyer: ${money(ship.price, currency)}` : ''];
    y += box('Service', service, m, y, W - m * 2) + (label ? 3 : 6);
  }

  // Contents (with values for customs when switched on).
  const rows = items.map(i => `${i.quantity} x ${i.title}${form.fields.values ? `   ${money(i.quantity * i.unit_price, currency)}` : ''}`);
  if (form.fields.values) rows.push(`Total declared value: ${money(declared, currency)}`);
  if (abroad) rows.push(label ? `Origin: ${countryName(homeCode)} · Sale of goods` : `Reason for export: Sale of goods · Country of origin: ${countryName(homeCode)}`);
  y += box('Contents', rows, m, y, W - m * 2) + (label ? 3 : 6);

  // Blanks to fill at drop-off.
  if (form.fields.dropoff && y < H - (label ? 30 : 60)) {
    const blanks = label ? ['Weight (kg)', 'Tracking number'] : ['Number of packages', 'Total weight (kg)', 'Size (L x W x H, cm)', ...(abroad ? ['HS code(s)'] : []), 'Waybill / tracking number'];
    doc.setTextColor(100, 100, 100);
    doc.setFont('helvetica', 'bold');
    fs(7.5);
    doc.text('TO FILL IN AT DROP-OFF', m, y + 2);
    y += label ? 5 : 7;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(17, 17, 17);
    fs(9.5);
    for (const b of blanks) {
      if (y + 6 > H - (label ? 12 : 20)) break;
      doc.text(b, m, y + 3);
      doc.setDrawColor(150, 150, 150);
      doc.line(m + (label ? 30 : 60), y + 3.5, W - m, y + 3.5);
      y += label ? 6 : 8;
    }
    y += 2;
  }

  // Signature.
  if (form.fields.signature && y < H - (label ? 22 : 40)) {
    fs(9);
    doc.text('I declare that the information above is true and correct.', m, y + 3);
    y += label ? 9 : 14;
    const third = (W - m * 2 - 8) / 3;
    ['Signature', 'Name', 'Date'].forEach((t, i) => {
      const x = m + i * (third + 4);
      doc.setDrawColor(60, 60, 60);
      doc.line(x, y, x + third, y);
      fs(8);
      doc.setTextColor(100, 100, 100);
      doc.text(t, x, y + 4);
    });
    y += 8;
  }

  // The seller's note and a footer.
  doc.setTextColor(17, 17, 17);
  // The note goes under everything; on a full label it takes the place of the footer.
  const noteY = y + (label ? 4 : 6);
  const footerY = H - (label ? 3 : 8);
  if (form.note.trim() && noteY < footerY - (label ? 1 : 6)) {
    doc.setFont('helvetica', 'bold');
    fs(11);
    doc.text((doc.splitTextToSize(clean(form.note), W - m * 2) as string[]).slice(0, 2), m, noteY);
    if (label && noteY > footerY - 6) return doc;
  }
  doc.setFont('helvetica', 'normal');
  fs(7.5);
  doc.setTextColor(120, 120, 120);
  doc.text(clean(`Prepared with AQUENORA for ${shop.name}.`), W / 2, H - (label ? 3 : 8), { align: 'center' });
  return doc;
}

/** Shares the PDF (iPhone: Save to Files, WhatsApp, Print…) or downloads it. */
export async function deliverPdf(doc: jsPDF, filename: string): Promise<void> {
  const blob = doc.output('blob');
  const file = new File([blob], filename, { type: 'application/pdf' });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  if (touch && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: filename });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Opens the PDF to print (web); on phones the share sheet has Print. */
export function printPdf(doc: jsPDF): void {
  doc.autoPrint();
  const url = URL.createObjectURL(doc.output('blob'));
  const w = window.open(url, '_blank');
  if (!w) window.location.href = url;
}

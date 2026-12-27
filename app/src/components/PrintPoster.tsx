// "Print my poster": preview the A4 poster, counter card and sticker sheet, then share or print the
// PDF (all three pages). See posterPdf.ts for the drawing.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../store';
import { SERVICE_CATEGORY } from '../data';
import { IOS_APP } from '../native';
import { deliverPdf, printPdf } from '../shipmentPdf';
import { bookingUrl } from './Business';
import { buildPosterPdf, drawPosterPage, loadPosterAssets, POSTER_PAGES, qrLink, type PosterAction, type PosterAssets, type PosterInfo, type PosterPage } from '../posterPdf';

// Phones get the share sheet (Save to Files, WhatsApp, Print); computers download the file.
const TOUCH = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

const fileName = (shop: string) => `${shop.replace(/[\\/:*?"<>|]+/g, '').trim().slice(0, 40) || 'My shop'} poster.pdf`;

export function PrintPoster({ onClose }: { onClose: () => void }) {
  const { s, design, shopNameShown, storeUrl, flash } = useStore();
  const svc = s.category === SERVICE_CATEGORY;
  const canBook = !!s.bookings?.enabled;
  const [action, setAction] = useState<PosterAction>(canBook && svc ? 'book' : 'shop');
  const [page, setPage] = useState<PosterPage>('poster');
  const [assets, setAssets] = useState<PosterAssets | null>(null);
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  const info: PosterInfo = useMemo(() => ({
    shop: shopNameShown,
    tagline: [svc ? '' : s.category, s.city].filter(Boolean).join(' · ') || null,
    url: qrLink(action === 'book' ? bookingUrl(storeUrl) : storeUrl),
    action,
    design,
  }), [shopNameShown, svc, s.category, s.city, action, storeUrl, design]);

  useEffect(() => {
    let on = true;
    loadPosterAssets(design).then(a => { if (on) setAssets(a); });
    return () => { on = false; };
  }, [design]);

  useEffect(() => {
    if (assets && canvas.current) drawPosterPage(canvas.current, page, info, assets, 3);
  }, [assets, page, info]);

  const make = async (how: 'share' | 'print') => {
    if (!assets) return;
    setBusy(true);
    // Let the button show "Getting it ready…" before the pages are drawn.
    await new Promise(r => setTimeout(r, 30));
    try {
      const doc = buildPosterPdf(info, assets);
      if (how === 'print') printPdf(doc);
      else await deliverPdf(doc, fileName(shopNameShown));
    } catch {
      flash("Couldn't make the PDF. Try again.");
    }
    setBusy(false);
  };

  return (
    <div className="sheet-overlay vf-overlay" role="dialog" aria-modal="true" aria-labelledby="pp-title">
      <div className="vf-card mp-card">
        <div className="vf-head">
          <h2 id="pp-title">Print my poster</h2>
          <button type="button" className="vf-x" aria-label="Close" onClick={onClose}>×</button>
        </div>

        {canBook && (
          <div className="mp-seg" role="group" aria-label="What the QR code opens">
            <button type="button" aria-pressed={action === 'shop'} onClick={() => setAction('shop')}>Scan to shop</button>
            <button type="button" aria-pressed={action === 'book'} onClick={() => setAction('book')}>Scan to book</button>
          </div>
        )}

        <div className="mp-seg" role="group" aria-label="Page">
          {POSTER_PAGES.map(p => (
            <button key={p.key} type="button" aria-pressed={page === p.key} onClick={() => setPage(p.key)}>{p.label}</button>
          ))}
        </div>

        <div className="mp-preview pp-preview">
          <canvas ref={canvas} role="img" aria-label={`Preview of the ${POSTER_PAGES.find(p => p.key === page)?.label}`} className={assets ? '' : 'mp-loading'} />
        </div>

        <button type="button" className="btn-dark mp-share" disabled={busy || !assets} onClick={() => make('share')}>
          {busy ? 'Getting it ready…' : IOS_APP || TOUCH ? 'Share or print PDF' : 'Download PDF'}
        </button>
        {!IOS_APP && !TOUCH && (
          <button type="button" className="ob-back mp-share" disabled={busy || !assets} onClick={() => make('print')}>Print</button>
        )}
        <p className="mp-note">One PDF with all three pages, on A4 paper. Print the stickers on A4 sticker paper. The QR code opens your {action === 'book' ? 'booking page' : 'shop'}, and scans show as "Poster / QR" in your visits.</p>
      </div>
    </div>
  );
}

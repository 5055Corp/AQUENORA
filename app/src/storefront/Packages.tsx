// On a service provider's store page: the rate card and the bookable packages with their photos,
// each with a Book button (opens the booking page with that package chosen).
import { useEffect, useState } from 'react';
import { bookingApi, LIVE, type BookingPage } from '../api';
import type { StoreDesign } from '../design';
import { DEMO_PAGE } from './Booking';
import { PhotoViewer } from './PhotoViewer';

const mins = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);

export function Packages({ handle, shopName, design: d, fmt, onBook }: { handle: string; shopName: string; design: StoreDesign; fmt: (n: number) => string; onBook: (serviceId?: string) => void }) {
  const [page, setPage] = useState<BookingPage | null>(LIVE ? null : DEMO_PAGE(shopName, handle));
  const [viewing, setViewing] = useState<{ images: string[]; start: number; title: string; book?: string } | null>(null);
  useEffect(() => { if (LIVE) bookingApi.page(handle).then(setPage).catch(() => {}); }, [handle]);
  if (!page) return null;
  const card = page.shop.rate_card ?? [];
  const pics = page.services.filter(s => s.images?.length);
  if (!card.length && !pics.length) return null;
  const c = d.colors;
  return (
    <section className="pk" aria-label="Packages">
      {card.length > 0 && (
        <button type="button" className="pk-card" style={{ borderColor: c.text + '22' }} onClick={() => setViewing({ images: card, start: 0, title: 'Rate card' })}>
          <img src={card[0]} alt="" />
          <span><b>Rate card</b><small>See prices and packages</small></span>
          <span className="pk-go" aria-hidden="true">›</span>
        </button>
      )}
      {pics.length > 0 && (
        <div className="pk-row">
          {pics.map(s => (
            <div key={s.id} className="pk-item" style={{ borderColor: c.text + '22' }}>
              <button type="button" className="pk-pic" aria-label={`Photos of ${s.name}`} onClick={() => setViewing({ images: s.images!, start: 0, title: s.name, book: s.id })}>
                <img src={s.images![0]} alt="" />
                {s.images!.length > 1 && <span className="pk-count">{s.images!.length} photos</span>}
              </button>
              <b className="pk-name">{s.name}</b>
              <small className="pk-meta">{s.payment === 'contact' ? (s.price > 0 ? `from ${fmt(s.price)}` : 'Ask for a price') : `${fmt(s.price)} · ${mins(s.duration_min)}`}</small>
              <button type="button" className="pk-book" style={{ background: c.accent, color: c.accent_text }} onClick={() => onBook(s.id)}>{s.payment === 'contact' ? 'Ask to book' : 'Book'}</button>
            </div>
          ))}
        </div>
      )}
      {viewing && (
        <PhotoViewer images={viewing.images} start={viewing.start} title={viewing.title} onClose={() => setViewing(null)}
          action={{ label: viewing.book ? 'Book this' : 'Book an appointment', color: c.accent, ink: c.accent_text, onClick: () => { const id = viewing.book; setViewing(null); onBook(id); } }} />
      )}
    </section>
  );
}

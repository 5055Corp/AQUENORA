import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { fromPrice, variesInPrice, type ProductOptions } from '../options';
import { BUTTON_RADIUS, cardTextOf, loadFonts, RADIUS, STORE_FONTS, type StoreDesign } from '../design';

export interface StoreItem {
  key: string;
  /** Its own page's address on the store: /p/<handle> (Google lists each product there). */
  handle?: string;
  name: string;
  price: number;
  stock: number;
  /** Photos; the first is shown on the card. */
  images?: string[];
  description?: string | null;
  /** Sizes, lengths, colours... the buyer picks before adding to the bag. */
  options?: ProductOptions | null;
  /** Made to order: days to make it (never sold out). */
  madeToOrderDays?: number | null;
  /** Question for the buyer's notes box. */
  notePrompt?: string | null;
  /** Ids of the store's collections this product is in. */
  collections?: string[];
  /** Packed weight, for delivery prices by weight (null = the shop's usual parcel). */
  weightKg?: number | null;
  /** A digital download: file names and sizes (the files come after paying). */
  digital?: { files: { name: string; size: number; mime: string }[]; has_link: boolean } | null;
}

/** Buyers choose options or write a note on the product's own view before adding it. */
export const needsChoosing = (p: StoreItem) => !!p.options?.groups.length || !!p.notePrompt;

interface Props {
  name: string;
  design: StoreDesign;
  items: StoreItem[];
  fmt: (n: number) => string;
  /** 'preview' = the copy in the theme editor; 'page' = the real store buyers use. */
  variant: 'preview' | 'page';
  /** Phone-sized layout (preview "Phone", or a narrow screen). */
  narrow: boolean;
  bagCount?: number;
  onAdd?: (item: StoreItem) => void;
  onOpenBag?: () => void;
  /** Opens a product's photos (store page only). */
  onOpen?: (item: StoreItem) => void;
  maxWidth?: number | string;
  /** AQUENORA has checked this seller's ID or CAC documents. */
  verified?: boolean;
  /** Shown above the products (collection tabs and sort). */
  toolbar?: ReactNode;
  /** Customer reviews' star rating (hidden until there's at least one). */
  rating?: { average: number; count: number };
  onRating?: () => void;
  /** "Ibadan, Nigeria": where the seller is. */
  location?: string;
  /** Top Seller badge. */
  topSeller?: boolean;
  /** Each product's star rating from reviews (by item key). */
  ratingFor?: (key: string) => { average: number; count: number } | null;
}

/** Mixes a colour with the background (for subtle stripes and borders). */
function mix(a: string, b: string, t: number) {
  const p = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
  const c = [1, 3, 5].map(i => Math.round(p(a, i) * (1 - t) + p(b, i) * t).toString(16).padStart(2, '0'));
  return '#' + c.join('');
}

/**
 * The store as buyers see it. The theme editor's preview and the public store page both draw
 * with this, so the preview always matches the real thing.
 */
export function StoreView({ name, design: d, items, fmt, variant, narrow, bagCount = 0, onAdd, onOpenBag, onOpen, maxWidth, verified, toolbar, rating, onRating, ratingFor, location, topSeller }: Props) {
  const page = variant === 'page';
  const { background: bg, text, accent, accent_text: onAccent, card } = d.colors;
  const cardText = cardTextOf(d);
  const heading = STORE_FONTS[d.fonts.heading].family;
  const body = STORE_FONTS[d.fonts.body].family;
  const radius = RADIUS[d.shape.corners];
  const btnRadius = BUTTON_RADIUS[d.shape.buttons];
  const sa = mix(bg, text, 0.08);
  const sb = mix(bg, text, 0.04);
  const stripes = (n: number) => `repeating-linear-gradient(135deg,${sa} 0 ${n}px,${sb} ${n}px ${n * 2}px)`;
  const columns = narrow ? 2 : d.products.columns;
  const center = d.header.align === 'center';

  useEffect(() => loadFonts([d.fonts.heading, d.fonts.body]), [d.fonts.heading, d.fonts.body]);

  const button = (extra: CSSProperties = {}): CSSProperties => ({ background: accent, color: onAccent, borderRadius: btnRadius, ...extra });
  const ig = d.social.instagram;
  const wa = d.social.whatsapp;

  return (
    <div
      className={'sf' + (page ? ' sf-page' : '')}
      style={{ maxWidth, background: bg, color: text, fontFamily: body, borderRadius: page ? 0 : radius }}
      aria-label={page ? undefined : 'Store preview'}
    >
      {d.announcement.trim() && <div className="sf-announce" style={{ background: accent, color: onAccent }}>{d.announcement}</div>}

      <div className={'sf-head' + (center ? ' sf-head-center' : '')}>
        <div className="sf-brand">
          {d.logo ? (
            <img className="sf-logo" src={d.logo} alt={name} />
          ) : (
            <div className="sf-name" style={{ fontFamily: heading }}>{name}</div>
          )}
          {verified && (
            <span className="sf-verified" title="AQUENORA checked this seller's ID or business registration">
              ✓ Verified seller
            </span>
          )}
          {topSeller && (
            <span className="sf-top" title="Verified, lots of happy customers in the last 90 days">🏆 Top Seller</span>
          )}
          {!!rating?.count && (
            <button type="button" className="sf-rating" onClick={onRating}>
              <span className="rv-stars" aria-hidden="true">{'★'.repeat(Math.round(rating.average))}<span className="rv-stars-off">{'★'.repeat(5 - Math.round(rating.average))}</span></span>
              <b>{rating.average.toFixed(1)}</b> <span>· {rating.count} {rating.count === 1 ? 'review' : 'reviews'}</span>
            </button>
          )}
          {location && <span className="sf-loc">📍 {location}</span>}
        </div>
        {page ? (
          <button type="button" className="sf-bag" style={{ color: text, borderRadius: btnRadius }} onClick={onOpenBag}>
            Bag ({bagCount})
          </button>
        ) : (
          <div className="sf-bag-label">Bag (0)</div>
        )}
      </div>

      {d.banner.style !== 'none' && (
        <div
          className={'sf-hero' + (d.banner.style === 'slim' ? ' sf-hero-slim' : '') + (center ? ' sf-hero-center' : '') + (d.banner.image ? ' sf-hero-photo' : '')}
          style={{
            // A photo gets a dark fade so the headline stays readable on any picture.
            background: d.banner.image
              ? `linear-gradient(to top, rgba(0,0,0,0.62), rgba(0,0,0,0.18) 70%), center / cover no-repeat url("${d.banner.image}")`
              : stripes(10),
            borderRadius: radius,
          }}
          role={d.banner.image ? 'img' : undefined}
          aria-label={d.banner.image ? (d.banner.headline.trim() || `${name} banner`) : undefined}
        >
          <div>
            {d.banner.headline.trim() && <div className="sf-hero-title" style={{ fontFamily: heading }}>{d.banner.headline}</div>}
            {d.banner.subtext.trim() && <div className="sf-hero-sub">{d.banner.subtext}</div>}
          </div>
        </div>
      )}

      {toolbar}
      {page && items.length === 0 && <div className="sf-empty">New products are coming soon. Check back shortly.</div>}

      <div className="sf-grid" style={{ gridTemplateColumns: `repeat(${columns},minmax(0,1fr))` }}>
        {items.map(p => {
          const soldOut = p.stock <= 0 && !p.madeToOrderDays;
          const choose = needsChoosing(p) && !!onOpen;
          return (
            <div key={p.key} className="sf-card" style={{ background: card, color: cardText, borderRadius: radius }}>
              {p.images?.[0] && page && onOpen ? (
                <button type="button" className="sf-img sf-img-btn" style={{ background: stripes(8), borderRadius: Math.max(0, radius - 4) }} aria-label={`See photos of ${p.name}`} onClick={() => onOpen(p)}>
                  <img src={p.images[0]} alt={p.name} loading="lazy" />
                  {p.images.length > 1 && <span className="sf-img-count">1/{p.images.length}</span>}
                </button>
              ) : (
                <div className="sf-img" style={{ background: stripes(8), borderRadius: Math.max(0, radius - 4) }}>
                  {p.images?.[0] && <img src={p.images[0]} alt={p.name} loading="lazy" />}
                </div>
              )}
              <div className="sf-card-name">{p.name}</div>
              {(() => { const r = ratingFor?.(p.key); return r ? <div className="sf-card-rating"><span className="rv-stars" aria-hidden="true">★</span> {r.average.toFixed(1)} <span>({r.count})</span></div> : null; })()}
              <div className="sf-card-price">{variesInPrice(p.price, p.options) ? 'From ' : ''}{fmt(fromPrice(p.price, p.options))}</div>
              {p.digital ? (
                <div className="sf-card-stock sf-card-digital">⚡ Instant download</div>
              ) : p.madeToOrderDays ? (
                <div className="sf-card-stock">Made to order · {p.madeToOrderDays} {p.madeToOrderDays === 1 ? 'day' : 'days'}</div>
              ) : d.products.show_stock && !soldOut && <div className="sf-card-stock">{p.stock} left</div>}
              {!page ? (
                <div className="sf-add" style={button(soldOut ? { background: 'transparent', color: cardText, border: `1px solid ${cardText}33`, opacity: 0.7 } : {})}>
                  {soldOut ? 'Sold out' : needsChoosing(p) ? 'Choose options' : 'Add to bag'}
                </div>
              ) : soldOut ? (
                <button type="button" className="sf-add" disabled={!onOpen} onClick={() => onOpen?.(p)} style={button({ background: 'transparent', color: cardText, border: `1px solid ${cardText}33` })}>
                  {onOpen ? 'Sold out · Notify me' : 'Sold out'}
                </button>
              ) : (
                <button type="button" className="sf-add" style={button()} onClick={() => (choose ? onOpen!(p) : onAdd?.(p))}>
                  {choose ? (p.options?.groups.length ? 'Choose options' : 'Add to bag') : 'Add to bag'}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {(d.about.trim() || ig || wa) && (
        <div className={'sf-about' + (center ? ' sf-about-center' : '')} style={{ borderColor: sa }}>
          {d.about.trim() && (
            <>
              <div className="sf-about-title" style={{ fontFamily: heading }}>About us</div>
              <p>{d.about}</p>
            </>
          )}
          {(ig || wa) && (
            <div className="sf-social">
              {ig && (page
                ? <a href={`https://instagram.com/${ig}`} target="_blank" rel="noopener noreferrer" style={{ color: text }}>Instagram @{ig}</a>
                : <span>Instagram @{ig}</span>)}
              {wa && (page
                ? <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" style={{ color: text }}>Chat on WhatsApp</a>
                : <span>Chat on WhatsApp</span>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

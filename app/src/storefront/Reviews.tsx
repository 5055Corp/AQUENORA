import { useEffect, useState } from 'react';
import { LIVE, reviewApi, type PublicReview, type RatingSummary, type ReviewInvite } from '../api';
import { prepareImage } from '../images';
import { type StoreDesign } from '../design';
import { Shell, useColours } from './Booking';
import { SellLine, type Sell } from './SellLine';

/** ★★★★☆ for a rating (rounded to the nearest whole star). */
export function Stars({ value, size }: { value: number; size?: number }) {
  const full = Math.round(value);
  return (
    <span className="rv-stars" style={size ? { fontSize: size } : undefined} aria-label={`${value} out of 5 stars`}>
      {'★'.repeat(full)}<span className="rv-stars-off">{'★'.repeat(5 - full)}</span>
    </span>
  );
}

const ago = (iso: string | null) => {
  if (!iso) return '';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days < 1) return 'today';
  if (days < 2) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
};

export const DEMO_REVIEWS: PublicReview[] = [
  { id: 'r1', rating: 5, body: 'Perfect fit and it came in 2 days. The fabric is even nicer in person!', name: 'Ngozi A.', photo: null, item_title: 'Indigo adire kimono', source: 'order', product_ids: ['demo-0'], service_id: null, staff_name: null, posted_at: new Date(Date.now() - 2 * 86400000).toISOString(), reply: 'Thank you Ngozi! Enjoy it 💛', replied_at: new Date().toISOString() },
  { id: 'r2', rating: 5, body: 'Lovely packaging and very polite seller.', name: 'Kwame M.', photo: null, item_title: 'Adire tote bag', source: 'order', product_ids: ['demo-1'], service_id: null, staff_name: null, posted_at: new Date(Date.now() - 6 * 86400000).toISOString(), reply: null, replied_at: null },
  { id: 'r3', rating: 4, body: 'Beautiful, but delivery to Abuja took a week.', name: 'Ifeoma B.', photo: null, item_title: 'Silk head wrap', source: 'order', product_ids: ['demo-2'], service_id: null, staff_name: null, posted_at: new Date(Date.now() - 12 * 86400000).toISOString(), reply: null, replied_at: null },
];
export const summarize = (list: PublicReview[]): RatingSummary => {
  const counts: RatingSummary['counts'] = [0, 0, 0, 0, 0];
  list.forEach(r => { if (r.rating >= 1 && r.rating <= 5) counts[5 - r.rating]++; });
  const n = list.length;
  return { average: n ? Math.round((list.reduce((a, r) => a + r.rating, 0) / n) * 10) / 10 : 0, count: n, counts };
};

/** The shop's reviews (on the store page, under the products). */
export function ShopReviews({ summary, reviews, design: d }: { summary: RatingSummary; reviews: PublicReview[]; design: StoreDesign }) {
  const [all, setAll] = useState(false);
  const c = useColours(d);
  if (!summary.count) return null;
  const shown = all ? reviews : reviews.slice(0, 4);
  return (
    <section id="reviews" className="rv-section" style={{ background: c.card, color: c.cardInk }} aria-labelledby="rv-title">
      <h2 id="rv-title" className="rv-title" style={{ fontFamily: c.heading }}>Reviews</h2>
      <div className="rv-summary">
        <div className="rv-big">
          <b>{summary.average.toFixed(1)}</b>
          <Stars value={summary.average} />
          <span>{summary.count} {summary.count === 1 ? 'review' : 'reviews'}</span>
        </div>
        <div className="rv-bars" aria-hidden="true">
          {summary.counts.map((n, i) => (
            <div key={i} className="rv-bar"><span>{5 - i}</span><i><em style={{ width: `${summary.count ? Math.round((n / summary.count) * 100) : 0}%` }} /></i></div>
          ))}
        </div>
      </div>
      <ul className="rv-list">
        {shown.map(r => <ReviewItem key={r.id} r={r} shopInk={c.cardInk} />)}
      </ul>
      {reviews.length > shown.length && (
        <button type="button" className="rv-more" style={{ color: c.cardInk, borderColor: c.cardInk + '33' }} onClick={() => setAll(true)}>
          See all {reviews.length} reviews
        </button>
      )}
    </section>
  );
}

export function ReviewItem({ r, shopInk, replyLabel = 'Reply from the shop' }: { r: PublicReview; shopInk: string; replyLabel?: string }) {
  return (
    <li className="rv-item">
      <div className="rv-top">
        <b>{r.name}</b>
        <span className="rv-badge" title="Only customers who really bought or booked here can leave a review">✓ {r.source === 'booking' ? 'Verified booking' : 'Verified purchase'}</span>
        <Stars value={r.rating} />
      </div>
      <div className="rv-meta">{r.item_title}{r.staff_name ? ` with ${r.staff_name}` : ''} · {ago(r.posted_at)}</div>
      {r.body && <p className="rv-body">{r.body}</p>}
      {r.photo && <img className="rv-photo" src={r.photo} alt={`Photo from ${r.name}`} loading="lazy" />}
      {r.reply && (
        <div className="rv-reply" style={{ background: shopInk + '0d' }}>
          <b>{replyLabel}</b>
          <span>{r.reply}</span>
        </div>
      )}
    </li>
  );
}

const WORDS = ['', 'Not good', 'Could be better', 'OK', 'Good', 'Loved it'];

/** "How was it?": the page a customer's review email opens (?review=<token>). */
export function ReviewInvitePage({ token, design: d, shopName, onBack, sell = null }: { token: string; design: StoreDesign; shopName: string; onBack: () => void; sell?: Sell | null }) {
  const c = useColours(d);
  const [invite, setInvite] = useState<ReviewInvite | null>(
    LIVE ? null : { review: { status: 'asked', source: 'order', item_title: 'Indigo adire kimono', staff_name: null, suggested_name: 'Ngozi A.', posted: null }, shop: { name: shopName, handle: '', accent: null } },
  );
  const [error, setError] = useState('');
  const [stars, setStars] = useState(() => Math.min(5, Math.max(0, Number(new URLSearchParams(window.location.search).get('stars')) || 0)));
  const [body, setBody] = useState('');
  const [name, setName] = useState('');
  const [photo, setPhoto] = useState<{ mime_type: string; data: string; preview: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (!LIVE) return;
    reviewApi.invite(token).then(setInvite).catch(e => setError(e instanceof Error ? e.message : 'We couldn’t open this review link.'));
  }, [token]);
  const shownName = name || invite?.review.suggested_name || '';

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const img = await prepareImage(file, 'product');
      setPhoto({ mime_type: img.mimeType, data: img.base64, preview: `data:${img.mimeType};base64,${img.base64}` });
    } catch (e) { setError(e instanceof Error ? e.message : 'Choose a photo (JPG, PNG or WebP).'); }
  };
  const post = async () => {
    setTried(true);
    if (!stars || !shownName.trim()) return;
    setBusy(true);
    setError('');
    try {
      if (LIVE) await reviewApi.post(token, { rating: stars, ...(body.trim() ? { body: body.trim() } : {}), name: shownName.trim(), photo: photo ? { mime_type: photo.mime_type, data: photo.data } : null });
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not post your review. Please try again.');
    } finally { setBusy(false); }
  };

  const title = invite ? (invite.review.source === 'booking' ? `How was your ${invite.review.item_title}?` : `How was your ${invite.review.item_title}?`) : 'Leave a review';
  if (error && !invite) return <Shell c={c} title="Leave a review" onBack={onBack}><p className="bf-fine" role="alert">{error}</p></Shell>;
  if (!invite) return <Shell c={c} title="Leave a review" onBack={onBack}><p className="bf-fine" role="status">Loading…</p></Shell>;
  if (done || invite.review.status === 'posted') {
    return (
      <Shell c={c} title="Thank you!" onBack={onBack}>
        <div className="rv-done">
          <div className="sp-tick" style={{ background: c.accent, color: c.onAccent }} aria-hidden="true">✓</div>
          <p>{done ? 'Your review is posted. It really helps a small business.' : 'You’ve already left a review for this. Thank you!'}</p>
          <button type="button" className="bf-go" style={{ background: c.accent, color: c.onAccent }} onClick={onBack}>Visit the shop</button>
          <SellLine sell={sell} from="review" color={c.cardInk} services={invite.review.source === 'booking'} />
        </div>
      </Shell>
    );
  }
  return (
    <Shell c={c} title={title} onBack={onBack}>
      {invite.review.staff_name && <p className="bf-fine">With {invite.review.staff_name}</p>}
      <div className="rv-pick" role="radiogroup" aria-label="Your rating">
        {[1, 2, 3, 4, 5].map(n => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} className={'rv-pick-star' + (n <= stars ? ' on' : '')} onClick={() => setStars(n)}>★</button>
        ))}
      </div>
      <div className="rv-word">{stars ? WORDS[stars] : 'Tap a star'}</div>
      {tried && !stars && <p className="form-error" role="alert">Choose 1 to 5 stars.</p>}
      <label className="bf-step" htmlFor="rv-body">Tell others about it <span className="bf-light">(optional)</span></label>
      <textarea id="rv-body" className="bf-field rv-text" rows={4} maxLength={1500} value={body} onChange={e => setBody(e.target.value)} placeholder="What did you like? Anything they could do better?" />
      <div className="bf-step">Add a photo <span className="bf-light">(optional)</span></div>
      <div className="rv-photo-row">
        {photo && <img src={photo.preview} alt="Your photo" className="rv-photo-prev" />}
        <label className="rv-photo-add" style={{ borderColor: c.cardInk + '40' }}>
          <span>{photo ? 'Change' : '+'}</span>
          <input type="file" accept="image/*" className="sr-only" onChange={e => pickPhoto(e.target.files?.[0])} />
        </label>
        {photo && <button type="button" className="link-btn" onClick={() => setPhoto(null)}>Remove</button>}
      </div>
      <label className="bf-step" htmlFor="rv-name">Name shown</label>
      <input id="rv-name" className="bf-field" maxLength={40} value={shownName} onChange={e => setName(e.target.value)} />
      {tried && !shownName.trim() && <p className="form-error" role="alert">Add the name to show.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button type="button" className="bf-go" disabled={busy} style={{ background: c.accent, color: c.onAccent }} onClick={post}>{busy ? 'Posting…' : 'Post review'}</button>
      <p className="bf-fine">Reviews are public. {invite.shop.name} can reply, but can’t edit or delete them.</p>
    </Shell>
  );
}

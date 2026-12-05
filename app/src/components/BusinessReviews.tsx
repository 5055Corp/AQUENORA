// Business → Reviews: what customers said, the shop's rating, replies and reports.
import { useEffect, useState } from 'react';
import { api, type RatingSummary, type SellerReview } from '../api';
import { useStore } from '../store';
import { DEMO_REVIEWS, summarize } from '../storefront/Reviews';

type Filter = 'all' | 'reply' | 'low';

const DEMO: SellerReview[] = DEMO_REVIEWS.map(r => ({ ...r, status: 'posted', report_status: 'none', report_reason: null, reported_at: null }));

const ago = (iso: string | null) => {
  if (!iso) return '';
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return d < 1 ? 'today' : d < 2 ? 'yesterday' : d < 30 ? `${d} days ago` : new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);

export function Reviews() {
  const { s, live, h1Size, flash } = useStore();
  const [list, setList] = useState<SellerReview[] | null>(live ? null : DEMO);
  const [summary, setSummary] = useState<RatingSummary | null>(live ? null : summarize(DEMO));
  const [filter, setFilter] = useState<Filter>('all');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!live || !s.token) return;
    api.reviews(s.token).then(r => { setList(r.reviews); setSummary(r.summary); }).catch(e => setError(e instanceof Error ? e.message : 'Could not load reviews.'));
  }, [live, s.token]);

  const update = (r: SellerReview) => setList(l => l?.map(x => (x.id === r.id ? r : x)) ?? null);
  const all = list ?? [];
  const needReply = all.filter(r => r.status === 'posted' && !r.reply);
  const low = all.filter(r => r.rating <= 3);
  const shown = filter === 'reply' ? needReply : filter === 'low' ? low : all;

  return (
    <div className="rvs">
      <h1 className="h1" style={{ fontSize: h1Size }}>Reviews</h1>
      {summary && summary.count > 0 ? (
        <p className="biz-sub"><span className="rvs-stars">{stars(Math.round(summary.average))}</span> {summary.average.toFixed(1)} from {summary.count} {summary.count === 1 ? 'review' : 'reviews'}</p>
      ) : (
        <p className="biz-sub">What your customers say, shown on your shop with stars.</p>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      {list === null && !error && <p className="bk-empty">Loading…</p>}
      {list && list.length === 0 && (
        <div className="card rvs-empty">
          <b>No reviews yet</b>
          <p>A day after an order is delivered, or a few hours after an appointment, AQUENORA emails your customer to ask how it was. Their reviews show up here and on your shop.</p>
        </div>
      )}
      {list && list.length > 0 && (
        <>
          <div className="biz-chips rvs-chips" role="group" aria-label="Show">
            <button type="button" aria-pressed={filter === 'all'} className={'biz-chip' + (filter === 'all' ? ' on' : '')} onClick={() => setFilter('all')}>All {all.length}</button>
            <button type="button" aria-pressed={filter === 'reply'} className={'biz-chip' + (filter === 'reply' ? ' on' : '')} onClick={() => setFilter('reply')}>Needs a reply {needReply.length}</button>
            <button type="button" aria-pressed={filter === 'low'} className={'biz-chip' + (filter === 'low' ? ' on' : '')} onClick={() => setFilter('low')}>1–3 stars {low.length}</button>
          </div>
          {shown.length === 0 && <p className="bk-empty">Nothing here. 🎉</p>}
          {shown.map(r => <ReviewCard key={r.id} r={r} onSaved={update} flash={flash} />)}
          <p className="rvs-fine">Reviews can't be edited or deleted, which is why customers trust them. If one is fake or abusive, report it and AQUENORA will check it.</p>
        </>
      )}
    </div>
  );
}

function ReviewCard({ r, onSaved, flash }: { r: SellerReview; onSaved: (r: SellerReview) => void; flash: (m: string) => void }) {
  const { s, live } = useStore();
  const [replying, setReplying] = useState(!r.reply);
  const [reply, setReply] = useState(r.reply ?? '');
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const act = async (body: { action: 'reply'; reply: string } | { action: 'report'; reason: string }) => {
    setBusy(true);
    setError('');
    try {
      const saved = live
        ? (await api.reviewAction(s.token, r.id, body)).review
        : body.action === 'reply'
          ? { ...r, reply: body.reply || null, replied_at: new Date().toISOString() }
          : { ...r, report_status: 'open' as const, report_reason: body.reason, reported_at: new Date().toISOString() };
      onSaved(saved);
      if (body.action === 'reply') { setReplying(false); flash(body.reply ? 'Reply posted on your shop' : 'Reply removed'); }
      else { setReporting(false); flash('Reported. AQUENORA will look at it.'); }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    } finally { setBusy(false); }
  };

  return (
    <article className="card rvs-card">
      <div className="rvs-top"><b>{r.name}</b><span className="rvs-stars" aria-label={`${r.rating} stars`}>{stars(r.rating)}</span></div>
      <div className="rvs-meta">{r.item_title}{r.staff_name ? ` with ${r.staff_name}` : ''} · {ago(r.posted_at)}</div>
      {r.status === 'hidden' && <div className="rvs-flag">Hidden by AQUENORA after your report</div>}
      {r.status === 'posted' && r.report_status === 'open' && <div className="rvs-flag">Reported. AQUENORA is checking it.</div>}
      {r.status === 'posted' && r.report_status === 'kept' && <div className="rvs-flag">AQUENORA checked this review and kept it.</div>}
      {r.body && <p className="rvs-body">{r.body}</p>}
      {r.photo && <img className="rvs-photo" src={r.photo} alt={`Photo from ${r.name}`} />}

      {r.reply && !replying && (
        <div className="rvs-reply">
          <b>Your reply</b>
          <span>{r.reply}</span>
          <button type="button" className="link-btn" onClick={() => setReplying(true)}>Edit reply</button>
        </div>
      )}
      {replying && r.status === 'posted' && (
        <>
          <label className="sr-only" htmlFor={`reply-${r.id}`}>Public reply</label>
          <textarea id={`reply-${r.id}`} className="field rvs-input" rows={2} maxLength={800} placeholder="Write a public reply…" value={reply} onChange={e => setReply(e.target.value)} />
        </>
      )}
      {reporting && (
        <>
          <label className="sr-only" htmlFor={`report-${r.id}`}>Why report it?</label>
          <textarea id={`report-${r.id}`} className="field rvs-input" rows={2} maxLength={500} placeholder="Why is it fake or abusive? AQUENORA will check." value={reason} onChange={e => setReason(e.target.value)} />
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      {r.status === 'posted' && (
        <div className="rvs-actions">
          {replying && <button type="button" className="btn-dark btn-sm" disabled={busy || (!reply.trim() && !r.reply)} onClick={() => act({ action: 'reply', reply: reply.trim() })}>{r.reply ? 'Save reply' : 'Reply'}</button>}
          {reporting ? (
            <>
              <button type="button" className="btn-dark btn-sm" disabled={busy || reason.trim().length < 3} onClick={() => act({ action: 'report', reason: reason.trim() })}>Send report</button>
              <button type="button" className="ob-back btn-sm" onClick={() => setReporting(false)}>Cancel</button>
            </>
          ) : r.report_status === 'none' && (
            <button type="button" className="ob-back btn-sm" onClick={() => setReporting(true)}>Report</button>
          )}
        </div>
      )}
    </article>
  );
}

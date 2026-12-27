import { useEffect, useState } from 'react';
import { api, type ClaimInvite } from '../api';
import { COUNTRIES } from '../data';
import { useStore } from '../store';
import { Logo } from './Logo';
import './claim.css';

const DEMO: ClaimInvite = { name: 'Adire House', handle: 'adirehouse', category: 'Fashion & clothing', country_code: 'NG', city: 'Ibadan', expires_at: new Date(Date.now() + 30 * 86400000).toISOString() };
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/**
 * "Claim your shop": opened from a private ?claim= link. Shows the draft shop AQUENORA started for the
 * business (name, web address, category, place: nothing else), with Claim (sign up, then the pre-filled
 * set-up steps) or "Not mine / not interested", which deletes the draft at once.
 */
export function ClaimShop() {
  const { s, set, live, dropClaim } = useStore();
  const [invite, setInvite] = useState<ClaimInvite | null>(live ? null : DEMO);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [busy, setBusy] = useState(false);

  // Never indexed: the link is private (its preview is the plain AQUENORA app page, with no business name).
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  useEffect(() => {
    if (!live) return;
    api.claimInvite(s.claimInvite).then(r => setInvite(r.invite)).catch(e => setError(e instanceof Error ? e.message : 'This link has ended.'));
  }, [live, s.claimInvite]);

  const claim = () => {
    if (!invite) return;
    const country = COUNTRIES.some(c => c.id === invite.country_code) ? invite.country_code : s.country;
    set({
      claimStarted: true,
      shopName: invite.name,
      handle: invite.handle,
      category: invite.category,
      country,
      city: invite.city ?? '',
      nameError: '',
      authMode: 'signup',
      // Already signed in without a shop: straight to the first product or service.
      ...(s.screen === 'onboarding' ? { step: 3 } : {}),
    });
  };

  const decline = async () => {
    setBusy(true);
    try {
      if (live) await api.declineClaim(s.claimInvite);
      setDeleted(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    }
    setBusy(false);
  };

  const place = invite ? [invite.city, COUNTRIES.find(c => c.id === invite.country_code)?.name].filter(Boolean).join(', ') : '';

  return (
    <div className="cl">
      <div className="cl-top">
        <Logo className="cl-logo" ringColor="#CFC8DA" />
        <span className="cl-eye cl-dim">Private invite</span>
      </div>

      <div className="cl-body">
        {deleted ? (
          <>
            <div className="cl-eye">Deleted</div>
            <h1 className="cl-h1">The shop draft is gone.</h1>
            <p className="cl-p">We've deleted the name, web address, category and place we'd saved. Nothing about your business is kept, and the link no longer works.</p>
            <div className="cl-grow" />
            <button type="button" className="cl-btn" onClick={dropClaim}>Start my own shop anyway</button>
          </>
        ) : error && !invite ? (
          <>
            <div className="cl-eye">Link ended</div>
            <h1 className="cl-h1">This invite isn't available.</h1>
            <p className="cl-p">{error}</p>
            <div className="cl-grow" />
            <button type="button" className="cl-btn" onClick={dropClaim}>Start my own shop</button>
          </>
        ) : !invite ? (
          <p className="cl-p" role="status">Opening your invite…</p>
        ) : (
          <>
            <div className="cl-eye"><span className="cl-dot" aria-hidden="true" />Reserved for you · ends {shortDate(invite.expires_at)}</div>
            <h1 className="cl-h1">{invite.name}, your shop is ready to claim.</h1>
            <p className="cl-p">We set it up from your public business name. Nothing is live yet. Claim it and open in about 2 minutes.</p>

            <dl className="cl-card">
              <div><dt>Web address</dt><dd>{invite.handle}.aquenora.com</dd></div>
              <div><dt>Category</dt><dd>{invite.category}</dd></div>
              {place && <div><dt>Based in</dt><dd>{place}</dd></div>}
              <div><dt>Status</dt><dd className="cl-muted">Draft, not public</dd></div>
            </dl>
            <ul className="cl-chips">
              <li>Single-use link</li>
              <li>Edit it all later</li>
              <li>Verified before payouts</li>
            </ul>

            <div className="cl-grow" />
            {error && <p className="cl-error" role="alert">{error}</p>}
            {confirmDelete ? (
              <div className="cl-confirm">
                <p>Delete this shop draft? We'll remove everything we saved about {invite.name}.</p>
                <div className="cl-row">
                  <button type="button" className="cl-btn cl-btn-line" onClick={() => setConfirmDelete(false)}>Keep it</button>
                  <button type="button" className="cl-btn cl-btn-danger" disabled={busy} onClick={decline}>{busy ? 'Deleting…' : 'Yes, delete it'}</button>
                </div>
              </div>
            ) : (
              <>
                <button type="button" className="cl-btn" onClick={claim}>Claim my shop</button>
                <p className="cl-foot">Not yours, or not interested? <button type="button" className="cl-link" onClick={() => setConfirmDelete(true)}>Delete it</button></p>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

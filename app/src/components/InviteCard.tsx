import { useEffect, useState } from 'react';
import { api, type Referrals } from '../api';
import { useStore } from '../store';
import { IOS_APP, shareLink } from '../native';

/**
 * "Invite a seller": the seller's invite link and progress. When 3 invited shops go live (verified,
 * with something to sell or book), the seller gets a free month of Pro, and every friend gets one too.
 * (The iPhone app doesn't mention Pro: App Store rule 3.1.1.)
 */
export function InviteCard({ compact = false }: { compact?: boolean }) {
  const { s, live, flash } = useStore();
  const [info, setInfo] = useState<Referrals | null>(
    live ? null : { link: `https://app.aquenora.com/?ref=${s.handle || 'adirehouse'}`, joined: 4, rewarded: 2, live: 2, next_in: 1, per_month: 3, months: 0 }
  );
  useEffect(() => {
    if (!live || !s.token) return;
    api.referrals(s.token).then(setInfo).catch(() => {});
  }, [live, s.token]);
  if (!info) return null;
  const per = info.per_month ?? 3;
  const liveCount = info.live ?? info.rewarded;
  const towards = per - (info.next_in ?? per - (liveCount % per));
  const share = async () => {
    const text = 'I sell online with AQUENORA: your own shop or booking page, Paystack payments and delivery. Join with my link:';
    try {
      await shareLink(info.link, text);
    } catch {
      try {
        await navigator.clipboard.writeText(info.link);
        flash('Invite link copied');
      } catch {
        /* nothing to do */
      }
    }
  };
  return (
    <section className={'card money-card invite' + (compact ? ' invite-compact' : '')} aria-labelledby="set-invite">
      <h2 id="set-invite" className="card-title">{compact ? 'Invite 3 seller friends 🎁' : 'Invite a seller'}</h2>
      {IOS_APP ? (
        <p className="invite-why">Know someone who sells on WhatsApp or Instagram, or offers a service? Send them your link to open their own AQUENORA shop.</p>
      ) : (
        <p className="invite-why">Invite sellers and service providers. When <b>3 of them open a live shop</b>, you get a <b>free month of Pro</b>, and <b>every friend gets a free month too</b> as soon as their shop is live.</p>
      )}
      <div className="invite-progress" aria-label={`${towards} of ${per} friends with a live shop`}>
        {Array.from({ length: per }, (_, i) => <span key={i} className={i < towards ? 'on' : ''}>{i < towards ? '✓' : i + 1}</span>)}
        <small>{towards} of {per} friends live{IOS_APP ? '' : ' for your next free month'}</small>
      </div>
      {!compact && <div className="invite-link">{info.link.replace(/^https?:\/\//, '')}</div>}
      <button type="button" className="btn-dark invite-go" onClick={share}>Share my invite link</button>
      {!compact && (
        <div className="invite-stats">
          <div><b>{info.joined}</b><span>joined</span></div>
          <div><b>{liveCount}</b><span>live shops</span></div>
          {!IOS_APP && <div><b>{info.months ?? 0}</b><span>{info.months === 1 ? 'free month' : 'free months'} earned</span></div>}
        </div>
      )}
    </section>
  );
}

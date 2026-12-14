// Team logins: the owner invites people to help run the shop, each with their own login.
// Team members see Orders, Products and Bookings; money, payouts, the plan and buyers stay with the owner.
import { useEffect, useState, type FormEvent } from 'react';
import { api, type TeamLogin } from '../api';
import { useStore } from '../store';
import { Logo } from './Logo';

const DEMO_TEAM: TeamLogin[] = [
  { id: 'd1', name: 'Tolu', email: 'tolu@example.com', status: 'active', joined_at: '2026-12-10T09:00:00Z', created_at: '2026-12-09T09:00:00Z' },
  { id: 'd2', name: 'Chidi', email: 'chidi@example.com', status: 'invited', joined_at: null, created_at: '2026-12-13T09:00:00Z' },
];
const MAX = 10;

/** Business → Team logins (owner only). */
export function TeamLogins() {
  const { s, live, h1Size, flash } = useStore();
  const [team, setTeam] = useState<TeamLogin[] | null>(live ? null : DEMO_TEAM);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (live) api.teamLogins(s.token).then(r => setTeam(r.staff)).catch(e => setError(e instanceof Error ? e.message : 'Could not load your team.'));
  }, [live, s.token]);

  const invite = async (e: FormEvent) => {
    e.preventDefault();
    const em = email.trim().toLowerCase();
    if (!name.trim()) return setError('Add their name.');
    if (!/^\S+@\S+\.\S+$/.test(em)) return setError('Enter a valid email address.');
    setError('');
    setBusy(true);
    try {
      const member = live
        ? (await api.inviteTeamLogin(s.token, { email: em, name: name.trim() })).staff
        : { id: `d${Date.now()}`, name: name.trim(), email: em, status: 'invited' as const, joined_at: null, created_at: new Date().toISOString() };
      setTeam(t => [...(t ?? []).filter(m => m.id !== member.id), member]);
      setName('');
      setEmail('');
      flash(`Invite sent to ${em}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the invite.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (m: TeamLogin) => {
    if (!window.confirm(`Remove ${m.name}? Their login stops working for your shop straight away.`)) return;
    try {
      if (live) await api.removeTeamLogin(s.token, m.id);
      setTeam(t => (t ?? []).filter(x => x.id !== m.id));
      flash(`${m.name} was removed.`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Could not remove them.');
    }
  };

  const resend = async (m: TeamLogin) => {
    try {
      if (live) await api.inviteTeamLogin(s.token, { email: m.email, name: m.name });
      flash(`Invite sent again to ${m.email}.`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Could not send the invite.');
    }
  };

  const full = (team?.length ?? 0) >= MAX;
  return (
    <div className="tl">
      <h1 className="h1" style={{ fontSize: h1Size }}>Team logins</h1>
      <p className="biz-sub">Give staff their own login. They can handle orders, products and bookings. Money, payouts, your plan and buyers stay with you.</p>

      <section className="card tl-card" aria-labelledby="tl-list">
        <h2 id="tl-list" className="card-title">Your team</h2>
        {team === null ? <p className="tl-empty">Loading…</p> : team.length === 0 ? (
          <p className="tl-empty">No one yet. Invite someone below.</p>
        ) : (
          <ul className="tl-people">
            {team.map(m => (
              <li key={m.id} className="tl-person">
                <span className="tl-avatar" aria-hidden="true">{m.name.slice(0, 1).toUpperCase()}</span>
                <span className="tl-who">
                  <b>{m.name}</b>
                  <small>{m.email}</small>
                  <span className={`tl-status tl-${m.status}`}>{m.status === 'active' ? 'Active' : 'Invite sent'}</span>
                </span>
                <span className="tl-actions">
                  {m.status === 'invited' && <button type="button" className="btn-sm" onClick={() => resend(m)}>Resend</button>}
                  <button type="button" className="btn-sm tl-remove" onClick={() => remove(m)}>Remove</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form className="card tl-card" onSubmit={invite} aria-labelledby="tl-add">
        <h2 id="tl-add" className="card-title">Invite someone</h2>
        {full ? <p className="tl-empty">You have {MAX} team logins, the most a shop can have. Remove someone to invite another.</p> : (
          <>
            <label className="tl-field">Their name
              <input className="field" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Tolu" autoComplete="off" maxLength={60} />
            </label>
            <label className="tl-field">Their email
              <input className="field" type="email" inputMode="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="tolu@example.com" autoComplete="off" autoCapitalize="none" />
            </label>
            {error && <p className="tl-error" role="alert">{error}</p>}
            <button type="submit" className="btn-dark tl-send" disabled={busy}>{busy ? 'Sending…' : 'Send invite'}</button>
            <p className="tl-note">We email them a link. They sign up with that email and your shop opens on their phone.</p>
          </>
        )}
      </form>
    </div>
  );
}

/** After signing up from a team invite: join the shop (or set up an own shop instead). */
export function JoinTeam() {
  const { s, live, joinTeam, skipTeamInvite, logOut } = useStore();
  const [info, setInfo] = useState<{ shop: string; email: string } | null>(live ? null : { shop: 'Adire House', email: s.email || 'tolu@example.com' });
  const [error, setError] = useState('');

  useEffect(() => {
    if (live) api.teamInvite(s.staffInvite).then(r => setInfo(r.invite)).catch(e => setError(e instanceof Error ? e.message : 'This invite has ended.'));
  }, [live, s.staffInvite]);

  const join = async () => setError(await joinTeam());
  return (
    <>
      <div className="ob-top"><Logo style={{ fontSize: 20 }} /></div>
      <div className="tl-join">
        <span className="tl-join-ic" aria-hidden="true">👋</span>
        <h1 className="tl-join-title">{info ? `Join ${info.shop}` : error ? 'Invite' : 'Opening your invite…'}</h1>
        {info && <p>You've been invited to help run <b>{info.shop}</b> on AQUENORA: orders, products and bookings. The invite is for <b>{info.email}</b>.</p>}
        {error && <p className="tl-error" role="alert">{error}</p>}
        <div className="ob-actions">
          {info && <button type="button" className="btn-dark ob-next" disabled={s.busy} onClick={join}>{s.busy ? 'Joining…' : `Join ${info.shop}`}</button>}
        </div>
        <button type="button" className="ob-skip" onClick={skipTeamInvite}>Not now, set up my own shop</button>
        {error && <button type="button" className="ob-skip" onClick={() => logOut()}>Log out and use a different email</button>}
      </div>
    </>
  );
}

/** Shown to team members instead of the owner's money and buyer screens. */
export function OwnerOnly({ title }: { title: string }) {
  const { s, h1Size, shopNameShown } = useStore();
  return (
    <>
      <h1 className="h1" style={{ fontSize: h1Size }}>{title}</h1>
      <section className="card tl-owner-only">
        <span className="tl-lock" aria-hidden="true">🔒</span>
        <p><b>Only the shop owner can see this.</b></p>
        <p>You're on the {shopNameShown} team as {s.staffName}. You can look after orders, products and bookings.</p>
      </section>
    </>
  );
}

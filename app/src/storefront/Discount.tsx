// The "Discount code" box at checkout and on the booking page. The server checks the code again when paying.
import { useState } from 'react';
import { discountApi, LIVE, type AppliedDiscount } from '../api';

/** Demo shop codes (no backend). */
const DEMO_CODES: Record<string, { kind: 'percent' | 'amount'; value: number; min?: number }> = {
  DETTY10: { kind: 'percent', value: 10 },
  WELCOME2K: { kind: 'amount', value: 2000, min: 20000 },
};

const key = (handle: string) => `aq-code:${handle}`;

/** A code from a shared link (?code=DETTY10), remembered for this visit. */
export function startingCode(handle: string): string {
  try {
    const fromLink = new URLSearchParams(window.location.search).get('code');
    if (fromLink) sessionStorage.setItem(key(handle), fromLink.toUpperCase());
    return (fromLink ?? sessionStorage.getItem(key(handle)) ?? '').toUpperCase();
  } catch {
    return '';
  }
}
export function forgetCode(handle: string) {
  try { sessionStorage.removeItem(key(handle)); } catch { /* private mode */ }
}

type Target = { items: { product_id: string; quantity: number; choices?: string[] }[] } | { service_id: string; addon_ids?: string[] };

/** Asks the shop for the money off (demo: works it out here). */
export async function checkCode(handle: string, code: string, target: Target, subtotal: number, fmt: (n: number) => string): Promise<AppliedDiscount> {
  const clean = code.trim().toUpperCase().replace(/\s+/g, '');
  if (!LIVE) {
    const d = DEMO_CODES[clean];
    if (!d) throw new Error(`${clean} isn't a code for this shop.`);
    if (d.min && subtotal < d.min) throw new Error(`Spend ${fmt(d.min)} to use this code.`);
    return { code: clean, amount: d.kind === 'percent' ? Math.round((subtotal * d.value) / 100) : Math.min(d.value, subtotal), kind: d.kind, value: d.value };
  }
  return (await discountApi.preview(handle, { code: clean, ...target })).discount;
}

export function DiscountBox({ handle, applied, onApplied, check, ink, accent, accentText, fmt }: {
  handle: string;
  applied: AppliedDiscount | null;
  onApplied: (d: AppliedDiscount | null) => void;
  check: (code: string) => Promise<AppliedDiscount>;
  ink: string;
  accent: string;
  accentText: string;
  fmt: (n: number) => string;
}) {
  const [code, setCode] = useState(() => applied?.code ?? startingCode(handle));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const apply = async () => {
    if (!code.trim()) return;
    setBusy(true);
    setError('');
    try {
      onApplied(await check(code));
    } catch (e) {
      onApplied(null);
      setError(e instanceof Error ? e.message : "That code didn't work.");
    } finally {
      setBusy(false);
    }
  };

  if (applied) {
    return (
      <div className="sp-dc">
        <div className="sp-dc-ok" role="status">
          <span>✓ <b>{applied.code}</b> applied{applied.kind === 'percent' && applied.value ? `: ${applied.value}% off` : ''}. You save {fmt(applied.amount)}.</span>
          <button type="button" style={{ color: ink }} onClick={() => { onApplied(null); setCode(''); forgetCode(handle); }}>Remove</button>
        </div>
      </div>
    );
  }
  return (
    <div className="sp-dc">
      <label className="sp-dc-label" htmlFor="sp-dc-input">Discount code</label>
      <div className="sp-dc-row">
        <input id="sp-dc-input" className="sp-dc-input" value={code} placeholder="Enter code" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
          style={{ color: ink, borderColor: error ? 'oklch(0.55 0.18 30)' : ink + '33' }}
          onChange={e => { setCode(e.target.value.toUpperCase()); setError(''); }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); apply(); } }} />
        <button type="button" className="sp-dc-apply" disabled={busy || !code.trim()} style={{ background: accent, color: accentText }} onClick={apply}>{busy ? '…' : 'Apply'}</button>
      </div>
      {error && <small className="sp-field-error" role="alert">{error}</small>}
    </div>
  );
}

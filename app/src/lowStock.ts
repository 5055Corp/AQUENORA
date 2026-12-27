// Low stock in the seller app: the same rule as the backend's lib/low-stock.ts. A product (or each
// choice with its own stock) is running low at or below its "Warn me at" number (3 unless changed,
// 0 = off). Digital and made-to-order products have no stock to run out of.

import type { Product } from './data';

export const DEFAULT_WARN_AT = 3;

export type LowItem = { /** '' for the product, or the choice's label. */ choice: string; left: number };

export function warnAtOf(p: Product): number {
  if (p.digital || p.madeToOrderDays) return 0;
  return p.warnAt ?? DEFAULT_WARN_AT;
}

/** What is running low right now, fewest left first. */
export function lowItems(p: Product): LowItem[] {
  const at = warnAtOf(p);
  if (!at) return [];
  const o = p.options;
  const items = o?.stock_per_choice
    ? o.groups[0].choices.filter(c => (c.stock ?? 0) <= at).map(c => ({ choice: c.label, left: c.stock ?? 0 }))
    : p.stock <= at ? [{ choice: '', left: p.stock }] : [];
  return items.sort((a, b) => a.left - b.left);
}

/** "Running low" (the stock line already says how many), or "20 inch: 2 left · 22 inch: sold out". */
export function lowText(items: LowItem[]): string {
  const one = (n: number) => (n === 0 ? 'sold out' : `${n} left`);
  if (items.length === 1 && !items[0].choice) return 'Running low';
  return items.map(i => `${i.choice}: ${one(i.left)}`).join(' · ');
}

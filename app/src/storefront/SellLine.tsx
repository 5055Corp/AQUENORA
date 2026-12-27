import { STORE_DOMAIN } from '../api';

/** AQUENORA's home page, where sellers start a shop. */
export const HOME_URL = STORE_DOMAIN ? `https://${STORE_DOMAIN}` : 'https://aquenora.com';

/** Who the line credits, and which wording it uses. null = don't show it (paid Pro, or inside the app). */
export interface Sell {
  handle: string;
  /** Service provider: "Take bookings like this" instead of "Sell like this". */
  services: boolean;
}

/** Where a click came from, so we can see which spot brings new shops. */
export type SellFrom = 'store' | 'receipt' | 'track' | 'booking' | 'review';

/** The home page link with the shop's invite (?ref=), so a shop that signs up from it counts as that shop's invite. */
export function sellUrl(handle: string, from: SellFrom): string {
  const u = new URL(HOME_URL + '/');
  u.searchParams.set('ref', handle);
  u.searchParams.set('from', from);
  return u.href;
}

export const sellWords = (services: boolean) => `${services ? 'Take bookings' : 'Sell'} like this on AQUENORA`;

/**
 * "Sell like this on AQUENORA →": a small, quiet line on buyer pages of Free shops (and during the Pro
 * trial), following the same rule as "Powered by AQUENORA". Opens in a new tab so the buyer loses nothing.
 */
export function SellLine({ sell, from, color, services }: { sell: Sell | null; from: SellFrom; color: string; services?: boolean }) {
  if (!sell) return null;
  return (
    <a className="sp-sell" href={sellUrl(sell.handle, from)} target="_blank" rel="noopener" style={{ color }}>
      {sellWords(services ?? sell.services)} →
    </a>
  );
}

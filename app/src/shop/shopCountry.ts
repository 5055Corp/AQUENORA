// The buyer's country on the shopping side: shops from there first, with a switcher for any other.
// Saved on this device; the first time, guessed from the device's time zone (then its language).
import { useEffect, useState } from 'react';

const KEY = 'aq-shop-country';
const EVENT = 'aq-shop-country';
/** "ALL" = every country. */
export type ShopCountry = string;

/** African time zones -> country, for a first guess. */
const ZONE: Record<string, string> = {
  'Africa/Lagos': 'NG', 'Africa/Accra': 'GH', 'Africa/Johannesburg': 'ZA', 'Africa/Abidjan': 'CI', 'Africa/Dakar': 'SN',
  'Africa/Nairobi': 'KE', 'Africa/Kampala': 'UG', 'Africa/Dar_es_Salaam': 'TZ', 'Africa/Kigali': 'RW', 'Africa/Douala': 'CM',
  'Africa/Lusaka': 'ZM', 'Africa/Blantyre': 'MW',
};

export function guessCountry(): string {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (ZONE[z]) return ZONE[z];
  } catch { /* no time zone */ }
  const langs = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const l of langs) {
    const region = l?.split('-')[1]?.toUpperCase();
    if (region && Object.values(ZONE).includes(region)) return region;
  }
  return 'ALL';
}

/** The saved choice, or null if the buyer never chose. */
export function savedCountry(): ShopCountry | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

export function useShopCountry(): [ShopCountry, (c: ShopCountry) => void, boolean] {
  const [country, setCountryState] = useState<ShopCountry>(() => savedCountry() ?? guessCountry());
  const chosen = savedCountry() !== null;
  useEffect(() => {
    const on = () => setCountryState(savedCountry() ?? guessCountry());
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  const setCountry = (c: ShopCountry) => {
    try { localStorage.setItem(KEY, c); } catch { /* storage off: this visit only */ }
    setCountryState(c);
    window.dispatchEvent(new Event(EVENT));
  };
  return [country, setCountry, chosen];
}

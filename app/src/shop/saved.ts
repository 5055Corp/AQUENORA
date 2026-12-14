// "Saved for later" (♡): products a shopper saves, kept on this phone or browser.
import { useEffect, useState } from 'react';
import type { MarketProduct } from '../account/accountApi';

export type SavedItem = Pick<MarketProduct, 'id' | 'title' | 'price' | 'currency_code' | 'image'> & {
  store: { handle: string; name: string; country_code: string };
  saved_at: string;
};

const KEY = 'aquenora-saved';
const EVENT = 'aquenora-saved-changed';

function read(): SavedItem[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter(x => x && typeof x.id === 'string' && x.store?.handle) : [];
  } catch {
    return [];
  }
}

function write(list: SavedItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 200)));
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** The saved list, kept in step across screens. */
export function useSaved() {
  const [list, setList] = useState<SavedItem[]>(read);
  useEffect(() => {
    const update = () => setList(read());
    window.addEventListener(EVENT, update);
    window.addEventListener('storage', update);
    return () => { window.removeEventListener(EVENT, update); window.removeEventListener('storage', update); };
  }, []);
  const has = (id: string) => list.some(x => x.id === id);
  const toggle = (p: Omit<SavedItem, 'saved_at'>) => write(has(p.id) ? list.filter(x => x.id !== p.id) : [{ ...p, saved_at: new Date().toISOString() }, ...list]);
  return { list, has, toggle };
}

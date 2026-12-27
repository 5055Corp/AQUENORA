// "Your city": type to search the country's cities, tap one, or keep what you typed.
import { useId, useState } from 'react';
import { suggestCities, tidyCity } from '../cities';
import type { CountryId } from '../data';

export function CityPicker({ country, value, onChange, label = 'Your city or town', hint = 'Customers see this on your store, and it helps people nearby find you.' }: { country: CountryId; value: string; onChange: (city: string) => void; label?: string; hint?: string }) {
  const [typed, setTyped] = useState(value);
  const [open, setOpen] = useState(false);
  const id = useId();
  const list = suggestCities(country, typed);
  const pick = (c: string) => { setTyped(c); onChange(c); setOpen(false); };
  return (
    <div className="city">
      <label className="ob-label" htmlFor={id}>{label}</label>
      <input id={id} className="field city-input" value={typed} placeholder="Search, e.g. Ibadan" autoComplete="address-level2" maxLength={60}
        role="combobox" aria-expanded={open && list.length > 0} aria-controls={`${id}-list`} aria-autocomplete="list"
        onFocus={() => setOpen(true)}
        onChange={e => { setTyped(e.target.value); setOpen(true); onChange(tidyCity(country, e.target.value)); }}
        onBlur={() => { setTimeout(() => setOpen(false), 150); if (typed.trim()) { const t = tidyCity(country, typed); setTyped(t); onChange(t); } }} />
      {open && list.length > 0 && (
        <ul id={`${id}-list`} className="city-list" role="listbox">
          {list.map(c => (
            <li key={c} role="option" aria-selected={c === value}>
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => pick(c)}>📍 {c}</button>
            </li>
          ))}
        </ul>
      )}
      {hint && <p className="city-hint">{hint}</p>}
    </div>
  );
}

// Orders → "Where you ship": every country your delivery options reach, a quick "do I ship to…?"
// check, and a tick per country so you can leave out places you don't want to send to.
import { useMemo, useState } from 'react';
import { CONTINENTS, WORLD, WORLD_BY_CODE, type Continent } from '../countries';
import { CONTINENT_LIST, homeCountry, optionsFor } from '../shipping';
import { useStore } from '../store';

export function WhereYouShip() {
  const { shipping, saveShipping, s, fmt } = useStore();
  const home = homeCountry(s.country, shipping);
  const savedExcluded = useMemo(() => shipping.excluded ?? [], [shipping.excluded]);
  const [excluded, setExcluded] = useState<string[]>(savedExcluded);
  // Saved elsewhere (or loaded): start again from what's saved.
  const [shown, setShown] = useState(savedExcluded.join());
  if (shown !== savedExcluded.join()) {
    setShown(savedExcluded.join());
    setExcluded(savedExcluded);
  }
  const [open, setOpen] = useState(false);
  const [check, setCheck] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dirty = [...excluded].sort().join() !== [...savedExcluded].sort().join();

  // Continents an international option reaches (only when selling abroad is on).
  const reached = new Set<Continent>(s.intl ? shipping.options.filter(o => o.zone === 'international').flatMap(o => o.continents) : []);
  const domestic = shipping.options.some(o => o.zone === 'domestic') || !shipping.options.length;
  const countriesIn = (c: Continent) => WORLD.filter(w => w.continent === c && w.code !== home).sort((a, b) => a.name.localeCompare(b.name));
  const count = (home && domestic ? 1 : 0) + [...reached].reduce((n, c) => n + countriesIn(c).filter(w => !excluded.includes(w.code)).length, 0);

  const toggle = (code: string, on: boolean) => setExcluded(x => (on ? x.filter(c => c !== code) : [...x, code]));
  const toggleAll = (c: Continent, on: boolean) => {
    const codes = countriesIn(c).map(w => w.code);
    setExcluded(x => (on ? x.filter(code => !codes.includes(code)) : [...new Set([...x, ...codes])]));
  };
  const save = async () => {
    setBusy(true);
    const msg = await saveShipping({ ...shipping, excluded });
    setBusy(false);
    setError(msg);
  };

  // "Do I ship to Canada?"
  const picked = WORLD.find(w => w.name.toLowerCase() === check.trim().toLowerCase());
  const answer = (() => {
    if (!picked) return null;
    if (picked.code === home) return domestic ? { ok: true, text: `Yes, ${picked.name} is your home country.` } : { ok: false, text: `You have no delivery option within ${picked.name}.` };
    if (!s.intl) return { ok: false, text: `No. Selling abroad is off, so you only deliver within ${WORLD_BY_CODE.get(home ?? '')?.name ?? 'your country'}.` };
    if (excluded.includes(picked.code)) return { ok: false, text: `No. You've unticked ${picked.name}.` };
    const opts = optionsFor({ ...shipping, excluded }, home, picked.code);
    return opts.length
      ? { ok: true, text: `Yes: ${opts.map(o => `${o.name} ${fmt(o.price)}${o.days ? `, ${o.days}` : ''}`).join(' · ')}` }
      : { ok: false, text: `No. None of your delivery options go to ${CONTINENTS[picked.continent]}.` };
  })();

  return (
    <section className="card pickup-card" aria-labelledby="wys-title">
      <div className="pickup-head">
        <div>
          <h2 id="wys-title" className="card-title">Where you ship</h2>
          <p className="pickup-sub">
            {count ? `You deliver to ${count} ${count === 1 ? 'country' : 'countries'}.` : 'Add a delivery option to start shipping.'}
            {excluded.length ? ` ${excluded.length} unticked.` : ''}
          </p>
        </div>
        <button type="button" className="btn-sm pickup-edit" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Close' : 'See list'}</button>
      </div>

      <label className="ob-label wys-check">Check a country
        <input className="field wys-input" list="wys-countries" value={check} placeholder="e.g. Canada" onChange={e => setCheck(e.target.value)} />
        <datalist id="wys-countries">{[...WORLD].sort((a, b) => a.name.localeCompare(b.name)).map(w => <option key={w.code} value={w.name} />)}</datalist>
      </label>
      {answer && <p className={'wys-answer ' + (answer.ok ? 'yes' : 'no')} role="status">{answer.ok ? '✓ ' : '✕ '}{answer.text}</p>}

      {open && (
        <div className="wys-list">
          {home && domestic && <div className="wys-home">✓ {WORLD_BY_CODE.get(home)?.name} <small>(home)</small></div>}
          {!reached.size && <p className="pickup-sub">{s.intl ? 'Add an international option (DHL, FedEx, UPS…) above to deliver abroad.' : 'Selling abroad is off, so you only deliver at home.'}</p>}
          {CONTINENT_LIST.filter(c => reached.has(c)).map(c => {
            const list = countriesIn(c);
            const on = list.filter(w => !excluded.includes(w.code)).length;
            return (
              <details key={c} className="wys-cont">
                <summary><b>{CONTINENTS[c]}</b> <small>{on} of {list.length}</small></summary>
                <button type="button" className="link-btn wys-all" onClick={() => toggleAll(c, on < list.length)}>{on < list.length ? 'Tick all' : 'Untick all'}</button>
                <ul>
                  {list.map(w => (
                    <li key={w.code}>
                      <label><input type="checkbox" checked={!excluded.includes(w.code)} onChange={e => toggle(w.code, e.target.checked)} /> {w.name}</label>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
      )}
      {error && <div className="form-error" role="alert">{error}</div>}
      {dirty && (
        <div className="ob-actions wys-actions">
          <button type="button" className="btn-sm pickup-edit" onClick={() => setExcluded(savedExcluded)}>Undo</button>
          <button type="button" className="btn-dark btn-sm" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      )}
    </section>
  );
}

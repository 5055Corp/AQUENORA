// Business → Size guide: one table for the store (Size | Bust | Waist…), shown next to Size on products.
import { useState } from 'react';
import { normalizeSizeGuide, SIZE_TEMPLATES, type SizeGuide } from '../sizeGuide';
import { useStore } from '../store';

export function SizeGuideEditor() {
  const { s, saveSizeGuide, flash, h1Size } = useStore();
  const saved = normalizeSizeGuide(s.sizeGuide);
  const [g, setG] = useState<SizeGuide | null>(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dirty = JSON.stringify(g) !== JSON.stringify(saved);
  const set = (patch: Partial<SizeGuide>) => { setG(x => (x ? { ...x, ...patch } : x)); setError(''); };
  const cell = (r: number, c: number, v: string) => g && set({ rows: g.rows.map((row, ri) => (ri === r ? row.map((x, ci) => (ci === c ? v : x)) : row)) });

  const save = async () => {
    if (g && g.columns.some(c => !c.trim())) return setError('Give every column a name.');
    setBusy(true);
    const err = await saveSizeGuide(g ? { ...g, rows: g.rows.filter(r => r.some(x => x.trim())) } : null);
    setBusy(false);
    if (err) return setError(err);
    flash(g ? 'Size guide saved. Buyers see it next to Size.' : 'Size guide removed');
  };

  return (
    <>
      <h1 className="h1" style={{ fontSize: h1Size }}>Size guide</h1>
      <p className="biz-note">Buyers see “📏 Size guide” next to Size or Length when they pick an option on your products.</p>

      <h2 className="biz-sec">{g ? 'Start again from' : 'Start from'}</h2>
      <div className="sf-chips sg-templates">
        {Object.keys(SIZE_TEMPLATES).map(k => (
          <button key={k} type="button" onClick={() => { setG(structuredClone(SIZE_TEMPLATES[k])); setError(''); }}>{k}</button>
        ))}
        <button type="button" onClick={() => setG({ unit: 'cm', columns: ['Size', 'Measurement'], rows: [['', '']], note: '' })}>Blank</button>
      </div>

      {g && (
        <>
          <div className="sf-chips sg-unit" role="radiogroup" aria-label="Unit">
            {(['cm', 'in'] as const).map(u => <button key={u} type="button" role="radio" aria-checked={g.unit === u} className={g.unit === u ? 'on' : ''} onClick={() => set({ unit: u })}>{u === 'cm' ? 'Centimetres' : 'Inches'}</button>)}
          </div>
          <div className="sg-wrap">
            <table className="sg-table">
              <thead>
                <tr>
                  {g.columns.map((c, ci) => (
                    <th key={ci}><input className="field" aria-label={`Column ${ci + 1} name`} value={c} maxLength={24} onChange={e => set({ columns: g.columns.map((x, i) => (i === ci ? e.target.value : x)) })} /></th>
                  ))}
                  <th aria-hidden="true" />
                </tr>
              </thead>
              <tbody>
                {g.rows.map((row, ri) => (
                  <tr key={ri}>
                    {row.map((v, ci) => <td key={ci}><input className="field" aria-label={`${g.columns[ci] || 'Column'} for row ${ri + 1}`} value={v} maxLength={24} onChange={e => cell(ri, ci, e.target.value)} /></td>)}
                    <td><button type="button" className="sg-x" aria-label={`Remove row ${ri + 1}`} onClick={() => set({ rows: g.rows.filter((_, i) => i !== ri) })}>×</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="sg-adds">
            <button type="button" className="link-btn" disabled={g.rows.length >= 24} onClick={() => set({ rows: [...g.rows, g.columns.map(() => '')] })}>+ Row</button>
            <button type="button" className="link-btn" disabled={g.columns.length >= 8} onClick={() => set({ columns: [...g.columns, ''], rows: g.rows.map(r => [...r, '']) })}>+ Column</button>
            {g.columns.length > 2 && <button type="button" className="link-btn" onClick={() => set({ columns: g.columns.slice(0, -1), rows: g.rows.map(r => r.slice(0, -1)) })}>− Last column</button>}
          </div>
          <label className="ob-label sf-note">How to measure <span className="pe-opt">(optional)</span>
            <textarea className="field sf-note-input" rows={2} maxLength={300} value={g.note} onChange={e => set({ note: e.target.value })} />
          </label>
        </>
      )}
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="sf-actions">
        {saved ? <button type="button" className="btn-sm pickup-edit" onClick={() => setG(null)}>Remove guide</button> : <span />}
        <button type="button" className="btn-dark" disabled={busy || !dirty} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </>
  );
}

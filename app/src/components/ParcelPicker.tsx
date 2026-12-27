import { useState } from 'react';
import { normalizeParcel, PARCEL_PRESETS, parcelText, presetFor, type Parcel } from '../shipping';

type Props = {
  value: Parcel | null;
  onChange: (p: Parcel | null) => void;
  /** Products: offer "Use my usual box" (null), showing what that is. */
  fallback?: { label: string; parcel: Parcel | null };
  label: string;
};

/**
 * Weight and box size, which couriers need to quote a live delivery price. Most sellers pick a
 * ready-made box and type the weight; "Custom" opens length, width and height.
 */
export function ParcelPicker({ value, onChange, fallback, label }: Props) {
  const preset = presetFor(value);
  const [custom, setCustom] = useState(!!value && !preset);
  // Typed text, so a half-typed "0." isn't thrown away.
  const [text, setText] = useState(() => toText(value));
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    const next = toText(value);
    if (JSON.stringify(normalizeParcel(text)) !== JSON.stringify(value)) setText(next);
  }
  const mode = value ? (custom ? 'custom' : preset ?? 'custom') : 'none';

  const pick = (id: string) => {
    if (id === 'none') { setCustom(false); onChange(null); return; }
    if (id === 'custom') {
      setCustom(true);
      const base = value ?? fallback?.parcel ?? PARCEL_PRESETS[1].parcel;
      setText(toText(base));
      onChange(base);
      return;
    }
    const p = PARCEL_PRESETS.find(x => x.id === id)!;
    setCustom(false);
    // Keep a weight the seller already typed.
    const next = { ...p.parcel, ...(value ? { weight_kg: value.weight_kg } : {}) };
    setText(toText(next));
    onChange(next);
  };
  const type = (key: keyof Parcel, v: string) => {
    const t = { ...text, [key]: v.replace(/[^0-9.]/g, '') };
    setText(t);
    const p = normalizeParcel(t);
    if (p) onChange(p);
  };
  const invalid = !!value && !normalizeParcel(text);

  return (
    <fieldset className="parcel">
      <legend className="ob-label">{label}</legend>
      <div className="parcel-presets" role="radiogroup" aria-label={label}>
        {fallback && (
          <label className="ship-chip" data-on={mode === 'none'}>
            <input type="radio" checked={mode === 'none'} onChange={() => pick('none')} />
            {fallback.label}
          </label>
        )}
        {PARCEL_PRESETS.map(p => (
          <label key={p.id} className="ship-chip" data-on={mode === p.id} title={p.hint}>
            <input type="radio" checked={mode === p.id} onChange={() => pick(p.id)} />
            {p.name}
          </label>
        ))}
        <label className="ship-chip" data-on={mode === 'custom'}>
          <input type="radio" checked={mode === 'custom'} onChange={() => pick('custom')} />
          Custom
        </label>
      </div>
      {value ? (
        <div className="parcel-fields">
          <label className="ob-label">Weight (kg)
            <input className="field pickup-input" inputMode="decimal" value={text.weight_kg} onChange={e => type('weight_kg', e.target.value)} />
          </label>
          {mode === 'custom' && (
            <>
              <label className="ob-label">Length (cm)
                <input className="field pickup-input" inputMode="numeric" value={text.length_cm} onChange={e => type('length_cm', e.target.value)} />
              </label>
              <label className="ob-label">Width (cm)
                <input className="field pickup-input" inputMode="numeric" value={text.width_cm} onChange={e => type('width_cm', e.target.value)} />
              </label>
              <label className="ob-label">Height (cm)
                <input className="field pickup-input" inputMode="numeric" value={text.height_cm} onChange={e => type('height_cm', e.target.value)} />
              </label>
            </>
          )}
        </div>
      ) : (
        fallback && <p className="pickup-sub">{fallback.parcel ? parcelText(fallback.parcel) : 'Set your usual box in Business → Delivery & shipping.'}</p>
      )}
      {value && !invalid && <p className="pickup-sub">{parcelText(value)}</p>}
      {invalid && <p className="form-error" role="alert">Weight from 0.01 kg, and each side from 1 to 300 cm.</p>}
    </fieldset>
  );
}

function toText(p: Parcel | null): Record<keyof Parcel, string> {
  return {
    weight_kg: p ? String(p.weight_kg) : '',
    length_cm: p ? String(p.length_cm) : '',
    width_cm: p ? String(p.width_cm) : '',
    height_cm: p ? String(p.height_cm) : '',
  };
}

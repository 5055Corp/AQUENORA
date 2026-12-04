// A digital product's downloads: files the buyer gets after paying (uploaded privately) and/or a link.
import { useState } from 'react';
import { uploadDigitalFile, type Digital } from '../api';
import { useStore } from '../store';

const MAX = 200 * 1024 * 1024;
export const sizeText = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(n >= 10 * 1024 * 1024 ? 0 : 1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const typeOf = (name: string) => (name.split('.').pop() ?? 'file').slice(0, 4).toUpperCase();

/** Problem with the downloads, or '' when buyers will get something. */
export const digitalProblem = (d: Digital | null) => (d && !d.files.length && !d.link?.trim() ? 'Add a file or a link customers get after paying.' : '');

export function DigitalEditor({ value, onChange }: { value: Digital; onChange: (d: Digital) => void }) {
  const { s, live } = useStore();
  const [progress, setProgress] = useState<{ name: string; p: number } | null>(null);
  const [error, setError] = useState('');
  const [showLink, setShowLink] = useState(!!value.link);

  const add = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    if (file.size > MAX) return setError('That file is too big. The largest is 200 MB.');
    if (value.files.length >= 5) return setError('Add up to 5 files.');
    try {
      setProgress({ name: file.name, p: 0 });
      const saved = live
        ? await uploadDigitalFile(s.token, file, p => setProgress({ name: file.name, p }))
        : { id: `demo-${Date.now()}`, name: file.name, size: file.size, mime: file.type || 'application/octet-stream' };
      onChange({ ...value, files: [...value.files, saved] });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not upload the file.');
    } finally { setProgress(null); }
  };

  return (
    <div className="dg">
      <div className="dg-label">Files customers get</div>
      {value.files.map(f => (
        <div key={f.id} className="dg-file">
          <span className="dg-ic" aria-hidden="true">{typeOf(f.name)}</span>
          <span className="dg-name"><b>{f.name}</b><small>{sizeText(f.size)}</small></span>
          <button type="button" className="dg-x" aria-label={`Remove ${f.name}`} onClick={() => onChange({ ...value, files: value.files.filter(x => x.id !== f.id) })}>✕</button>
        </div>
      ))}
      {progress && (
        <div className="dg-file" role="status">
          <span className="dg-ic" aria-hidden="true">…</span>
          <span className="dg-name"><b>{progress.name}</b><small>Uploading {Math.round(progress.p * 100)}%</small><i className="dg-bar"><em style={{ width: `${Math.round(progress.p * 100)}%` }} /></i></span>
        </div>
      )}
      {value.files.length < 5 && !progress && (
        <label className="dg-add">
          + Add a file <span>(PDF, ebook, audio, video, ZIP · up to 200 MB)</span>
          <input type="file" className="sr-only" onChange={e => { add(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      )}
      {showLink ? (
        <label className="ob-label dg-link">Link customers get <span className="pe-opt">(e.g. a course or Google Drive)</span>
          <input className="field ob-input" type="url" inputMode="url" placeholder="https://…" value={value.link ?? ''} onChange={e => onChange({ ...value, link: e.target.value })} />
        </label>
      ) : (
        <button type="button" className="link-btn dg-linkbtn" onClick={() => setShowLink(true)}>or give a link instead (e.g. a course or Google Drive)</button>
      )}
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="dg-note">No stock or delivery needed. After payment, customers get the files straight away by email and on their order page. Files stay private: only buyers can download them.</div>
    </div>
  );
}

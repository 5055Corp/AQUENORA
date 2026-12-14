// Full-screen photos (a package's sample shots, a rate card): swipe-free prev/next, tap outside to close.
import { useEffect, useState } from 'react';

export function PhotoViewer({ images, start = 0, title, onClose, action }: {
  images: string[];
  start?: number;
  title?: string;
  onClose: () => void;
  /** e.g. a "Book this" button under the photo. */
  action?: { label: string; onClick: () => void; color?: string; ink?: string };
}) {
  const [i, setI] = useState(start);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setI(n => Math.min(images.length - 1, n + 1));
      if (e.key === 'ArrowLeft') setI(n => Math.max(0, n - 1));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [images.length, onClose]);
  return (
    <div className="pv" role="dialog" aria-modal="true" aria-label={title ?? 'Photos'} onClick={onClose}>
      <div className="pv-top" onClick={e => e.stopPropagation()}>
        <span>{title}{images.length > 1 ? ` · ${i + 1}/${images.length}` : ''}</span>
        <button type="button" className="pv-x" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <img className="pv-img" src={images[i]} alt={title ? `${title}, picture ${i + 1}` : `Picture ${i + 1}`} onClick={e => e.stopPropagation()} />
      {images.length > 1 && (
        <div className="pv-nav" onClick={e => e.stopPropagation()}>
          <button type="button" aria-label="Previous picture" disabled={i === 0} onClick={() => setI(i - 1)}>‹</button>
          <button type="button" aria-label="Next picture" disabled={i === images.length - 1} onClick={() => setI(i + 1)}>›</button>
        </div>
      )}
      {action && (
        <button type="button" className="pv-action" style={{ background: action.color, color: action.ink }} onClick={e => { e.stopPropagation(); action.onClick(); }}>{action.label}</button>
      )}
    </div>
  );
}

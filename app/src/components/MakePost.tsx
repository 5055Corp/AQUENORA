// "Make a post": a picture of a product or service for Instagram or WhatsApp Status, with a ready
// caption and the shop link. See postImage.ts for the drawing and the caption.
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { sharePicture } from '../native';
import { drawPost, loadPostFonts, loadPostPhoto, POST_LOOKS, POST_SIZES, postBlob, postCaption, trackedLink, type PostLook, type PostSize } from '../postImage';

/** A product or service, ready for a post. */
export interface PostItem {
  kind: 'product' | 'service';
  name: string;
  description?: string | null;
  /** "₦28,500" or "From ₦12,000"; null when there's no price to show (Contact to book). */
  price: string | null;
  /** "2 hr 30 min", "Made to order · 7 days". */
  detail?: string | null;
  photos: string[];
  /** The product's page or the booking page. */
  link: string;
  soldOut?: boolean;
  contact?: boolean;
  category?: string | null;
}

function remembered<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}
function remember(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* private mode */ }
}

const fileName = (name: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'post'}.jpg`;

export function MakePost({ item, onClose }: { item: PostItem; onClose: () => void }) {
  const { s, design, shopNameShown, storeUrl, flash } = useStore();
  const [size, setSize] = useState<PostSize>(() => remembered('aq-post-size', ['feed', 'status'] as const, 'feed'));
  const [look, setLook] = useState<PostLook>(() => remembered('aq-post-look', ['band', 'full', 'card'] as const, 'band'));
  const [mark, setMark] = useState(() => remembered('aq-post-mark', ['on', 'off'] as const, 'on') === 'on');
  const [showPrice, setShowPrice] = useState(!!item.price);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [variant, setVariant] = useState(() => Math.floor(Math.random() * 7));
  const [own, setOwn] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  const link = trackedLink(item.link, size === 'feed' ? 'instagram' : 'whatsapp');
  const shortShop = storeUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const price = showPrice ? item.price : null;

  // The caption follows the choices until the seller types in it.
  const caption = own ?? postCaption({
    kind: item.kind, name: item.name, description: item.description, price, shop: shopNameShown, link,
    category: item.category ?? s.category, city: s.city, soldOut: item.soldOut, contact: item.contact, variant,
  });

  useEffect(() => {
    let on = true;
    (async () => {
      const [photo, logo] = await Promise.all([loadPostPhoto(item.photos[photoIndex] ?? null), loadPostPhoto(design.logo), loadPostFonts(design)]);
      if (!on || !canvas.current) return;
      drawPost(canvas.current, {
        title: item.name,
        price,
        detail: item.detail ?? null,
        ribbon: item.soldOut ? 'Sold out' : null,
        photo: item.photos[photoIndex] ?? null,
        linkText: size === 'status' ? shortShop : item.kind === 'service' ? 'Book: link in bio' : 'Shop: link in bio',
      }, { name: shopNameShown, design, mark }, size, look, photo, logo);
      setReady(true);
    })();
    return () => { on = false; };
  }, [item, photoIndex, price, size, look, mark, design, shopNameShown, shortShop]);

  const copyCaption = async (): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(caption);
      return true;
    } catch {
      return false;
    }
  };

  const share = async () => {
    if (!canvas.current) return;
    setBusy(true);
    const copied = await copyCaption();
    try {
      const r = await sharePicture(await postBlob(canvas.current), fileName(item.name));
      if (r === 'downloaded') flash(copied ? 'Picture saved to your downloads. Caption copied, ready to paste.' : 'Picture saved to your downloads.');
      else if (r === 'shared') flash(copied ? 'Caption copied. Paste it under your post.' : 'Shared.');
    } catch {
      flash("Couldn't share the picture. Try again.");
    }
    setBusy(false);
  };

  const pick = <T extends string>(key: string, set: (v: T) => void) => (v: T) => { set(v); remember(key, v); };
  const chooseSize = pick<PostSize>('aq-post-size', setSize);
  const chooseLook = pick<PostLook>('aq-post-look', setLook);

  return (
    <div className="sheet-overlay vf-overlay" role="dialog" aria-modal="true" aria-labelledby="mp-title">
      <div className="vf-card mp-card">
        <div className="vf-head">
          <h2 id="mp-title">Make a post</h2>
          <button type="button" className="vf-x" aria-label="Close" onClick={onClose}>×</button>
        </div>

        <div className="mp-seg" role="group" aria-label="Size">
          {(Object.keys(POST_SIZES) as PostSize[]).map(k => (
            <button key={k} type="button" aria-pressed={size === k} onClick={() => chooseSize(k)}>{POST_SIZES[k].label}</button>
          ))}
        </div>

        <div className={'mp-preview' + (size === 'status' ? ' tall' : '')}>
          <canvas ref={canvas} aria-label={`Preview of the post for ${item.name}`} role="img" className={ready ? '' : 'mp-loading'} />
        </div>

        {item.photos.length > 1 && (
          <div className="mp-photos" role="group" aria-label="Photo">
            {item.photos.slice(0, 8).map((p, i) => (
              <button key={p + i} type="button" aria-pressed={photoIndex === i} aria-label={`Photo ${i + 1}`} onClick={() => setPhotoIndex(i)}><img src={p} alt="" /></button>
            ))}
          </div>
        )}

        <div className="mp-looks" role="group" aria-label="Look">
          {POST_LOOKS.map(l => (
            <button key={l.key} type="button" aria-pressed={look === l.key} onClick={() => chooseLook(l.key)}>
              <span className={`mp-sw mp-sw-${l.key}`} style={{ background: l.key === 'card' ? design.colors.background : design.colors.accent, borderColor: design.colors.accent }} />
              {l.label}
            </button>
          ))}
        </div>

        {item.price && (
          <label className="mp-toggle">Show price <input type="checkbox" checked={showPrice} onChange={e => setShowPrice(e.target.checked)} /></label>
        )}
        <label className="mp-toggle">Show "Shop on AQUENORA" <input type="checkbox" checked={mark} onChange={e => { setMark(e.target.checked); remember('aq-post-mark', e.target.checked ? 'on' : 'off'); }} /></label>

        <label className="mp-caption">
          <span>Caption</span>
          <textarea className="field" rows={6} value={caption} onChange={e => setOwn(e.target.value)} />
        </label>
        <div className="mp-caption-acts">
          <button type="button" className="link-btn" onClick={() => { setOwn(null); setVariant(v => v + 1); }}>Try another caption</button>
          <button type="button" className="link-btn" onClick={async () => flash((await copyCaption()) ? 'Caption copied.' : "Couldn't copy. Press and hold the caption to copy it.")}>Copy caption</button>
        </div>

        <button type="button" className="btn-dark mp-share" disabled={busy || !ready} onClick={share}>{busy ? 'Getting it ready…' : 'Share picture'}</button>
        <p className="mp-note">We copy the caption for you. Paste it under your post on Instagram or WhatsApp.</p>
      </div>
    </div>
  );
}

import { useState, type FormEvent } from 'react';
import type { Order } from '../data';
import { LINKED_CARRIERS, TRACKING_CARRIERS, type Carrier, type TrackingCarrier } from '../shipping';
import { useStore } from '../store';

/** The courier the buyer chose at checkout, as a waybill courier (local dispatch → other). */
function carrierFor(o: Order): TrackingCarrier {
  const c = o.shipping?.carrier as Carrier | undefined;
  return c && c in TRACKING_CARRIERS ? (c as TrackingCarrier) : 'dhl';
}

/** Shipbubble's shipment statuses in plain words. */
function shipmentLabel(status: string): string {
  const words: Record<string, string> = { pending: 'Booked', confirmed: 'Booked', picked_up: 'Picked up', in_transit: 'On the way', completed: 'Delivered', cancelled: 'Cancelled' };
  return words[status] ?? status.replace(/_/g, ' ');
}

/**
 * The waybill on a delivery order: the courier and tracking number. Buyers see it on their tracking
 * page with a link to the courier's own tracking.
 */
export function OrderTracking({ order }: { order: Order }) {
  const { setOrderTracking, bookCourier } = useStore();
  const t = order.tracking;
  const [editing, setEditing] = useState(false);
  const [carrier, setCarrier] = useState<TrackingCarrier>(t?.carrier ?? carrierFor(order));
  const [number, setNumber] = useState(t?.number ?? '');
  const [url, setUrl] = useState(t && !LINKED_CARRIERS.includes(t.carrier) ? t.url ?? '' : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (order.fulfillment === 'pickup' || order.status === 'canceled') return null;
  const needsLink = !LINKED_CARRIERS.includes(carrier);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (number.trim().length < 3) return setError('Enter the waybill or tracking number.');
    setBusy(true);
    const msg = await setOrderTracking(order.id, { carrier, number: number.trim(), ...(needsLink && url.trim() ? { url: url.trim() } : {}) });
    setBusy(false);
    setError(msg);
    if (!msg) setEditing(false);
  };
  const remove = async () => {
    setBusy(true);
    const msg = await setOrderTracking(order.id, null);
    setBusy(false);
    setError(msg);
    if (!msg) { setNumber(''); setEditing(false); }
  };

  const book = async () => {
    setBusy(true);
    const msg = await bookCourier(order.id);
    setBusy(false);
    setError(msg);
  };
  const booking = order.courierBooking;

  if (!editing) {
    // The buyer paid a live courier price: one tap books that courier to pick up from the shop.
    if (booking?.status === 'to_book') {
      return (
        <div className="order-track">
          <button type="button" className="btn-dark btn-sm" onClick={book} disabled={busy}>{busy ? 'Booking…' : `Book pickup · ${order.shipping?.name ?? 'courier'}`}</button>
          <span className="order-track-hint">Delivery is already paid. The courier picks up from your ship-from address.</span>
          {error && <div className="form-error order-track-wide" role="alert">{error}</div>}
        </div>
      );
    }
    if (t && booking?.status === 'booked') {
      return (
        <div className="order-track">
          <span>📦 {t.carrier_name} · <b>{t.number}</b>{booking.shipment_status ? ` · ${shipmentLabel(booking.shipment_status)}` : ''}</span>
          {t.url && <a href={t.url} target="_blank" rel="noopener noreferrer">Track</a>}
        </div>
      );
    }
    if (t) {
      return (
        <div className="order-track">
          <span>📦 {t.carrier_name} · <b>{t.number}</b></span>
          {t.url && <a href={t.url} target="_blank" rel="noopener noreferrer">Track</a>}
          <button type="button" className="link-btn" onClick={() => setEditing(true)}>Change</button>
        </div>
      );
    }
    // Only worth asking once the order is paid and going out.
    if (order.directPay === 'awaiting' || order.status === 'delivered') return null;
    return (
      <div className="order-track">
        <button type="button" className="link-btn" onClick={() => setEditing(true)}>+ Add tracking number</button>
        <span className="order-track-hint">Your buyer can then follow the parcel.</span>
      </div>
    );
  }

  return (
    <form className="order-track-form" onSubmit={save}>
      <label className="ob-label">Courier
        <select className="field pickup-input" value={carrier} onChange={e => setCarrier(e.target.value as TrackingCarrier)}>
          {(Object.keys(TRACKING_CARRIERS) as TrackingCarrier[]).map(c => <option key={c} value={c}>{TRACKING_CARRIERS[c]}</option>)}
        </select>
      </label>
      <label className="ob-label">Waybill / tracking number
        <input className="field pickup-input" value={number} maxLength={40} autoCapitalize="characters" placeholder="e.g. 1234567890" onChange={e => { setNumber(e.target.value); setError(''); }} />
      </label>
      {needsLink && (
        <label className="ob-label order-track-wide"><span>Tracking link <span className="pe-opt">(optional)</span></span>
          <input className="field pickup-input" type="url" value={url} maxLength={500} placeholder="https://…" onChange={e => setUrl(e.target.value)} />
        </label>
      )}
      {error && <div className="form-error order-track-wide" role="alert">{error}</div>}
      <div className="order-track-actions order-track-wide">
        {t && <button type="button" className="link-btn" onClick={remove} disabled={busy}>Remove</button>}
        <span className="pe-spacer" />
        <button type="button" className="btn-sm pickup-edit" onClick={() => { setEditing(false); setError(''); }} disabled={busy}>Cancel</button>
        <button type="submit" className="btn-dark btn-sm" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  );
}

import { useCallback, useState } from 'react';
import { matchesFilter, nextStep, ORDER_FILTERS, STATUS, type Order } from '../data';
import { WORLD_BY_CODE } from '../countries';
import { ShipmentForm, useOrderPdf } from './ShipmentForm';
import { useStore } from '../store';
import { PickupSettings } from './PickupSettings';
import { WhereYouShip } from './WhereYouShip';
import { ShippingSettings } from './ShippingSettings';
import { OrderProblem } from './OrderProblem';
import { OrderTracking } from './OrderTracking';
import { Bookings } from './Bookings';
import { CateringRequests, FoodOrdersSettings, WhatToCook } from './FoodOrders';
import { FOOD_CATEGORY } from '../food';

export function Orders() {
  const { s, h1Size } = useStore();
  // Service providers: Orders | Bookings. Everyone else just sees their orders, as before.
  const bookingsOn = !!s.bookings?.enabled;
  // Food shops: What to cook | Orders | Catering.
  const isFood = s.category === FOOD_CATEGORY;
  const foodOn = isFood && !!s.foodOrders?.enabled;
  const [view, setView] = useState<'orders' | 'bookings' | 'cook' | 'catering'>(() => (bookingsOn ? 'bookings' : foodOn ? 'cook' : 'orders'));
  const newOrders = s.orders.filter(o => o.status === 'new').length;

  if (foodOn && (view === 'cook' || view === 'catering' || view === 'orders')) {
    const tabs = (
      <div className="bk-switch" role="tablist" aria-label="Food orders">
        <button type="button" role="tab" aria-selected={view === 'cook'} className={view === 'cook' ? 'on' : ''} onClick={() => setView('cook')}>What to cook</button>
        <button type="button" role="tab" aria-selected={view === 'orders'} className={view === 'orders' ? 'on' : ''} onClick={() => setView('orders')}>Orders{newOrders > 0 && <i>{newOrders}</i>}</button>
        {s.foodOrders?.catering && <button type="button" role="tab" aria-selected={view === 'catering'} className={view === 'catering' ? 'on' : ''} onClick={() => setView('catering')}>Catering</button>}
      </div>
    );
    if (view !== 'orders') {
      return (
        <>
          <div className="home-head"><h1 className="h1" style={{ fontSize: h1Size }}>Manage business</h1><p>{view === 'cook' ? 'What to make, day by day.' : 'Catering quote requests from your store.'}</p></div>
          {tabs}
          {view === 'cook' ? <><WhatToCook /><FoodOrdersSettings /></> : <CateringRequests />}
        </>
      );
    }
    return <OrdersList tabs={tabs} />;
  }
  return <OrdersList tabs={null} />;
}

function OrdersList({ tabs }: { tabs: React.ReactNode }) {
  const { s, set, fmt, fromUsd, advanceOrder, directPayment, h1Size, shipping } = useStore();
  const shown = s.orders.filter(o => matchesFilter(o, s.filter));
  const [sheet, setSheet] = useState<Order | null>(null);
  const orderPdf = useOrderPdf();
  const closeSheet = useCallback(() => setSheet(null), []);
  const bookingsOn = !!s.bookings?.enabled;
  const isFood = s.category === FOOD_CATEGORY;
  const [view, setView] = useState<'orders' | 'bookings'>(() => (bookingsOn ? 'bookings' : 'orders'));
  const newOrders = s.orders.filter(o => o.status === 'new').length;

  const switcher = bookingsOn && (
    <div className="bk-switch" role="tablist" aria-label="Orders or bookings">
      <button type="button" role="tab" aria-selected={view === 'bookings'} className={view === 'bookings' ? 'on' : ''} onClick={() => setView('bookings')}>Bookings</button>
      <button type="button" role="tab" aria-selected={view === 'orders'} className={view === 'orders' ? 'on' : ''} onClick={() => setView('orders')}>Orders{newOrders > 0 && <i>{newOrders}</i>}</button>
    </div>
  );
  if (bookingsOn && view === 'bookings') {
    return (
      <>
        <div className="home-head"><h1 className="h1" style={{ fontSize: h1Size }}>Manage business</h1><p>Your bookings and orders in one place.</p></div>
        {switcher}
        <Bookings />
      </>
    );
  }

  return (
    <>
      <div className="home-head"><h1 className="h1" style={{ fontSize: h1Size }}>Manage business</h1><p>{bookingsOn ? 'Your bookings and orders in one place.' : 'Your orders, delivery and pickup in one place.'}</p></div>
      {switcher}{tabs}
      {isFood && !tabs && <FoodOrdersSettings />}
      <ShippingSettings />
      <WhereYouShip />
      <PickupSettings />
      <div className="filters" role="group" aria-label="Filter orders">
        {ORDER_FILTERS.map(([k, label]) => {
          const on = s.filter === k;
          return (
            <button
              type="button"
              key={k}
              aria-pressed={on}
              style={{ background: on ? 'var(--ink)' : '#fff', color: on ? '#fff' : 'var(--ink)', borderColor: on ? 'var(--ink)' : 'var(--field)' }}
              onClick={() => set({ filter: k })}
            >
              {label}
            </button>
          );
        })}
      </div>
      {shown.length === 0 && (
        <div className="empty">
          {s.orders.length === 0
            ? 'No orders yet. When a customer pays, their order shows up here.'
            : 'No orders here right now.'}
        </div>
      )}
      <div className="list">
        {shown.map(o => {
          const st = STATUS[o.status];
          const step = nextStep(o);
          const problem = s.disputes.find(d => d.order_id === o.id);
          const urgent = problem && problem.status !== 'resolved';
          const awaiting = o.directPay === 'awaiting' && o.status !== 'canceled';
          return (
            <article key={o.id} className={'card order' + (urgent ? ' order-problem' : '')}>
              <div className="order-top">
                <div className="order-who">
                  <div>{o.name} <span>· #{o.id.length > 8 ? o.id.slice(-6).toUpperCase() : o.id}</span></div>
                  <div>{o.item}{o.address ? ` · ${o.address.city}, ${WORLD_BY_CODE.get(o.address.country)?.name ?? o.address.country}` : o.place ? ' · ' + o.place : ''}{o.intl ? ' · abroad' : ''}</div>
                  {o.discount && <div className="order-ship order-code">Code {o.discount.code} · −{fmt(o.discount.amount)}</div>}
                  {o.shipping && <div className="order-ship">{o.shipping.name} · {fmt(o.shipping.price)} shipping{o.shipping.weight_kg ? ` · about ${o.shipping.weight_kg} kg` : ''}</div>}
                  {(o.items ?? []).filter(i => i.note).map((i, n) => (
                    <div key={n} className="order-note"><b>Buyer's note{(o.items?.length ?? 0) > 1 ? ` (${i.title})` : ''}:</b> {i.note}</div>
                  ))}
                </div>
                <div className="amount">{o.amount != null ? fmt(o.amount) : o.intl ? '$' + o.usd : fmt(fromUsd(o.usd))}</div>
              </div>
              <div className="order-bottom">
                <span className="order-pills">
                  {!awaiting && <span className="pill" style={{ background: st.bg, color: st.color }}>{st.label}</span>}
                  {o.fulfillment === 'pickup' && <span className="pill pill-pickup">Pickup</span>}
                  {awaiting && <span className="pill pill-await">Waiting for payment</span>}
                  {o.directPay === 'received' && <span className="pill pill-direct">Paid to you directly</span>}
                </span>
                {awaiting ? (
                <span className="order-pills">
                  <button type="button" className="btn-sm ship-form-btn" onClick={() => { if (window.confirm(`Cancel order from ${o.name}? Use this only if the money never came. The items go back into stock.`)) directPayment(o.id, 'not-paid'); }}>Not paid</button>
                  <button type="button" className="btn-dark btn-sm" onClick={() => directPayment(o.id, 'paid')}>Mark as paid</button>
                </span>
                ) : (
                <span className="order-pills">
                  {o.fulfillment !== 'pickup' && o.status !== 'canceled' && (shipping.form?.ready && o.status === 'new' ? (
                    <button type="button" className="btn-sm ship-form-btn" onClick={() => orderPdf(o)}>📄 Shipping form PDF</button>
                  ) : (
                    <button type="button" className="btn-sm ship-form-btn" onClick={() => setSheet(o)}>Shipping form</button>
                  ))}
                  {step && (
                    <button type="button" className="btn-dark btn-sm" onClick={() => advanceOrder(o.id)}>{step.action}</button>
                  )}
                </span>
                )}
              </div>
              <OrderTracking order={o} />
              {problem && <OrderProblem d={problem} total={o.amount ?? fromUsd(o.usd)} />}
            </article>
          );
        })}
      </div>
      {sheet && <ShipmentForm order={sheet} onClose={closeSheet} />}
    </>
  );
}

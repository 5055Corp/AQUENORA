// Sample owner data for the demo app (previews only; the live app loads real data).
import type { Overview, OwnerDispute, OwnerReport, OwnerReviewReport, OwnerSeller } from './ownerApi';

const day = (n: number) => new Date(Date.now() - n * 86400000).toISOString();

export const DEMO_OVERVIEW: Overview = {
  period: 'month',
  sales: { ngn: 4_860_000 }, commission: { ngn: 243_000 }, orders: 182,
  previous: { sales: { ngn: 3_920_000 }, commission: { ngn: 196_000 }, orders: 149 },
  sellers: { total: 64, new: 11, new_previous: 7, pro: 9, trial: 5, suspended: 1, verified: 41 },
  bookings: 37,
  signups: [1, 0, 2, 1, 3, 0, 1, 2, 4, 1, 0, 2, 3, 1].map((count, i) => ({ date: new Date(Date.now() - (13 - i) * 86400000).toISOString().slice(0, 10), count })),
  recent_orders: [
    { id: 'o1', display_id: 1044, created_at: new Date(Date.now() - 12 * 60000).toISOString(), currency: 'ngn', total: 28000, shop: { name: 'Adire House', handle: 'adirehouse' } },
    { id: 'o2', display_id: 312, created_at: new Date(Date.now() - 95 * 60000).toISOString(), currency: 'ngn', total: 65000, shop: { name: "Grocery's & foods stores", handle: 'grocery' } },
    { id: 'o3', display_id: 88, created_at: new Date(Date.now() - 5 * 3600000).toISOString(), currency: 'ngn', total: 120000, shop: { name: 'Crown & Strands', handle: 'crownstrands' } },
  ],
  by_category: [
    { name: 'Fashion & clothing', sales: { ngn: 2_150_000 }, orders: 74 },
    { name: 'Beauty & hair', sales: { ngn: 1_420_000 }, orders: 51 },
    { name: 'Food & drinks', sales: { ngn: 690_000 }, orders: 38 },
    { name: 'Home & decor', sales: { ngn: 600_000 }, orders: 19 },
  ],
  top_stores: [
    { id: '1', name: 'Adire House', handle: 'adirehouse', sales: { ngn: 1_240_000 }, orders: 41 },
    { id: '2', name: 'Crown & Strands', handle: 'crownstrands', sales: { ngn: 980_000 }, orders: 22 },
    { id: '3', name: 'Kente Corner', handle: 'kentecorner', sales: { ngn: 610_000 }, orders: 30 },
  ],
  needs_you: { verifications: 1, disputes: 3, escalated: 1, reported_products: 1 },
};

export const DEMO_SELLERS: OwnerSeller[] = [
  { id: 's1', name: 'Zuri Naturals', handle: 'zurinaturals', email: 'hello@zurinaturals.ng', country_code: 'NG', verification_status: 'pending', suspended_at: null, created_at: day(2), city: 'Lagos', category: 'Beauty & hair', products: 0, orders: 0, empty: true, whatsapp: '2348031234567',
    verification: { submitted_at: new Date(Date.now() - 20 * 60000).toISOString(), type: 'registered', business_name: 'Zuri Naturals Ltd', cac_number: 'RC 1876543', id_type: 'nin', socials: { instagram: 'zurinaturals' } } },
  { id: 's2', name: 'Adire House', handle: 'adirehouse', email: 'shop@adirehouse.ng', country_code: 'NG', verification_status: 'verified', suspended_at: null, pro_paid_until: day(-20), created_at: day(120), city: 'Ibadan', category: 'Fashion & clothing', products: 14, orders: 41, last_order_at: day(0), whatsapp: '2348012345678' },
  { id: 's3', name: 'Crown & Strands', handle: 'crownstrands', email: 'crown@strands.com', country_code: 'GH', verification_status: 'verified', suspended_at: null, created_at: day(60), city: 'Accra', category: 'Beauty & hair', products: 9, orders: 22, last_order_at: day(1) },
  { id: 's4', name: 'Quick Gadgets', handle: 'quickgadgets', email: 'qg@mail.com', country_code: 'NG', verification_status: 'verified', suspended_at: day(3), suspend_reason: 'Refund not paid after AQUENORA decided', created_at: day(40), city: 'Kano', category: 'Home & decor', products: 6, orders: 3, last_order_at: day(20) },
  { id: 's5', name: "Grocery's & foods stores", handle: 'grocery', email: 'anita@example.com', country_code: 'NG', verification_status: 'unverified', suspended_at: null, created_at: day(4), city: 'Lagos', category: 'Food & drinks', products: 10, orders: 2, last_order_at: day(1) },
];

export const DEMO_DISPUTES: OwnerDispute[] = [{
  id: 'd1', order_display_id: 1088, reason_label: 'Never arrived', status: 'escalated', refund: null, buyer_name: 'Kwame Mensah', created_at: day(6),
  seller: { name: 'Quick Gadgets', handle: 'quickgadgets', email: 'qg@mail.com' },
  messages: [
    { from: 'buyer', text: 'Paid 9 days ago. Tracking shows nothing.', at: day(6) },
    { from: 'seller', text: 'We sent it with GIG last week.', at: day(4) },
    { from: 'buyer', text: 'GIG says there is no parcel with that number.', at: day(2) },
  ],
}];

export const DEMO_REVIEW_REPORTS: OwnerReviewReport[] = [{
  id: 'rv1', rating: 1, body: 'Worst shop ever!!! Scammers', name: 'Anon', item_title: 'Silk press', posted_at: new Date().toISOString(),
  report_reason: 'This person never booked with us. They run a salon down the road.', seller: { id: 's2', name: 'Glam by Temi', handle: 'glambytemi' },
}];

export const DEMO_REPORTS: OwnerReport[] = [{
  report_id: 'r1', count: 3, reasons: { counterfeit: 2, misleading: 1 }, notes: ['The logo is fake', 'Not original'],
  product: { id: 'p1', title: '"Designer" handbag', thumbnail: null, hidden: false },
  seller: { id: 's4', name: 'Quick Gadgets', handle: 'quickgadgets' },
}];

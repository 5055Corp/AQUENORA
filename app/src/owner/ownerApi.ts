// AQUENORA owner (admin) screens in the app: signs in with the Medusa admin login and calls /admin.
import { API_URL, LIVE } from '../api';

const KEY = 'aq-owner-token';
export const ownerToken = (): string => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
const saveToken = (t: string) => { try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch { /* storage unavailable */ } };
export const ownerSignOut = () => saveToken('');

/** The full admin website (Medusa admin). */
export const FULL_ADMIN_URL = `${API_URL || 'https://api.aquenora.com'}/app`;

export class OwnerError extends Error { status: number; constructor(status: number, m: string) { super(m); this.status = status; } }

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: init.method ?? (init.body ? 'POST' : 'GET'),
      headers: { ...(init.body ? { 'content-type': 'application/json' } : {}), authorization: `Bearer ${ownerToken()}` },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new OwnerError(0, "Can't reach AQUENORA. Check your connection.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { saveToken(''); throw new OwnerError(401, 'Please sign in to the owner area again.'); }
  if (!res.ok) throw new OwnerError(res.status, data?.message || 'Something went wrong. Please try again.');
  return data as T;
}

export async function ownerSignIn(email: string, password: string): Promise<void> {
  // Demo app: owner@aquenora.demo opens the sample owner area (previews only).
  if (!LIVE) { if (email !== 'owner@aquenora.demo') throw new OwnerError(401, 'Not an admin'); saveToken('demo'); return; }
  // The admin login keeps the email's capital letters, so try it as typed, then in lower case.
  const attempt = (em: string) => fetch(`${API_URL}/auth/user/emailpass`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: em, password }) })
    .catch(() => { throw new OwnerError(0, "Can't reach AQUENORA. Check your connection."); });
  let res = await attempt(email);
  if (res.status === 401 && email !== email.toLowerCase()) res = await attempt(email.toLowerCase());
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.token) throw new OwnerError(res.status, res.status === 401 ? "That email and password don't match an AQUENORA admin." : 'Could not sign in. Please try again.');
  saveToken(data.token);
}

export type Money = Record<string, number>;
export interface Overview {
  period: 'month' | 'last' | 'all';
  sales: Money; commission: Money; orders: number;
  previous: { sales: Money; commission: Money; orders: number } | null;
  sellers: { total: number; new: number; new_previous: number | null; pro: number; trial: number; suspended: number; verified?: number };
  /** The latest orders across AQUENORA (items total). */
  recent_orders?: { id: string; display_id: number | null; created_at: string; currency: string; total: number; shop: { name: string; handle: string } | null }[];
  /** Sales by the store's category. */
  by_category?: { name: string; sales: Money; orders: number }[];
  bookings?: number;
  /** New sellers per day, the last 14 days. */
  signups?: { date: string; count: number }[];
  top_stores: { id: string; name: string; handle: string; sales: Money; orders: number }[];
  needs_you: { verifications: number; disputes: number; escalated: number; reported_products: number };
}
/** Visits across AQUENORA (only counts). */
export interface Visits {
  days: string[];
  stores: { by_day: number[]; total: number };
  shop_home: { by_day: number[]; total: number };
  sources: { name: string; count: number }[];
  top_stores: { name: string; handle: string; visits: number }[];
}
export type SellerFilter = 'all' | 'new' | 'unverified' | 'pending' | 'empty' | 'pro' | 'paused';
export interface OwnerSeller { id: string; name: string; handle: string; email: string; country_code: string; verification_status: string; suspended_at: string | null; suspend_reason?: string | null; pro_paid_until?: string | null; created_at: string; category?: string;
  city?: string | null; whatsapp?: string | null; products?: number; services?: boolean; bookings?: boolean; orders?: number; last_order_at?: string | null; empty?: boolean; verification?: { submitted_at?: string; type?: string; business_name?: string; cac_number?: string; id_type?: string; socials?: Record<string, string> } | null }
/** A customer review a seller has reported (fake or abusive?). */
export interface OwnerReviewReport { id: string; rating: number; body: string | null; name: string; item_title: string; posted_at: string | null; report_reason: string | null; seller: { id: string; name: string; handle: string } | null }
export interface OwnerDispute { id: string; order_display_id: number; reason_label: string; status: string; messages: { from: string; text: string; at: string }[]; refund: { amount: number } | null; buyer_name: string; seller: { name: string; handle: string; email: string } | null; created_at: string }
export interface OwnerReport { report_id: string; count: number; reasons: Record<string, number>; notes: string[]; product: { id: string; title: string; thumbnail: string | null; hidden: boolean } | null; seller: { id: string; name: string; handle: string } | null }

export interface OwnerNews { id: string; title: string; summary: string; audience: string; subject: string; eligible: number; sent: number; waiting: number }

export const ownerApi = {
  overview: (period: Overview['period']) => call<Overview>(`/admin/overview?period=${period}`),
  verifications: () => call<{ sellers: OwnerSeller[] }>('/admin/verifications?status=pending'),
  /** This iPhone gets owner alerts, e.g. "a business sent in verification". */
  savePushToken: (token: string) => call<{ saved: boolean }>('/admin/push-token', { body: { token } }),
  forgetPushToken: (token: string) => call<{ saved: boolean }>('/admin/push-token', { method: 'DELETE', body: { token } }),
  documents: (id: string) => call<{ documents: { id: string; kind: string; mime_type: string }[] }>(`/admin/verifications/${id}`),
  reviewVerification: (id: string, decision: 'approve' | 'reject', reason?: string) => call(`/admin/verifications/${id}`, { body: { decision, ...(reason ? { reason } : {}) } }),
  disputes: () => call<{ disputes: OwnerDispute[] }>('/admin/disputes?status=escalated'),
  decide: (id: string, outcome: 'refund_required' | 'seller', text: string, amount?: number) => call(`/admin/disputes/${id}`, { body: { action: 'decide', outcome, text, ...(amount ? { amount } : {}) } }),
  reports: () => call<{ reports: OwnerReport[] }>('/admin/reports'),
  reviewReports: () => call<{ reports: OwnerReviewReport[] }>('/admin/review-reports'),
  moderateReview: (id: string, action: 'hide' | 'keep') => call(`/admin/review-reports/${id}`, { body: { action } }),
  reviewReport: (id: string, action: 'hide' | 'dismiss', reason?: string) => call(`/admin/reports/${id}`, { body: { action, ...(reason ? { reason } : {}) } }),
  sellers: (q: string, filter: SellerFilter = 'all') => call<{ total?: number; sellers: OwnerSeller[] }>(`/admin/sellers?q=${encodeURIComponent(q)}&filter=${filter}`),
  /** "We're here to help" email + notification to a group of sellers. */
  /** Feature announcements ("News for sellers"). */
  news: () => call<{ news: OwnerNews[] }>('/admin/news'),
  sendNews: (id: string, test = false) => call<{ sent: number; skipped: number; matched: number; test: boolean }>('/admin/news', { body: { id, ...(test ? { test: true } : {}) } }),
  helpMessage: (audience: 'all' | 'empty' | 'unverified' | 'new') => call<{ sent: number; skipped: number; matched: number }>('/admin/help-message', { body: { audience } }),
  visits: (days = 14) => call<Visits>(`/admin/visits?days=${days}`),
  /** Email offers (never a phone notification): invite 3 friends, or try Pro free. */
  sendOffer: (offer: 'referral' | 'pro') => call<{ sent: number; skipped: number; matched: number }>('/admin/offers', { body: { offer } }),
  remindOne: (id: string, again = false) => call<{ sent: number; due: boolean }>(`/admin/nudges/${encodeURIComponent(id)}`, { body: again ? { again: true } : {} }),
  /** The seller list as a spreadsheet (CSV file). */
  async exportSellers(filter: SellerFilter): Promise<Blob> {
    const res = await fetch(`${API_URL}/admin/sellers/export?filter=${filter}`, { headers: { authorization: `Bearer ${ownerToken()}` } });
    if (!res.ok) throw new OwnerError(res.status, 'Could not make the spreadsheet.');
    return res.blob();
  },
  nudges: () => call<{ empty: number; products: number; services: number; verify: number; last_sent_at: string | null }>('/admin/nudges'),
  /** again: a second reminder the same day, in a different look ("Reminder: …"). */
  remindAll: (again = false) => call<{ sent: number; empty: number }>('/admin/nudges', { body: again ? { again: true } : {} }),
  suspend: (id: string, suspend: boolean, reason?: string) => call(`/admin/sellers/${id}/suspend`, { body: { suspend, ...(reason ? { reason } : {}) } }),
  /** Opens a verification document (private) in a new tab. */
  async openDocument(sellerId: string, docId: string) {
    const res = await fetch(`${API_URL}/admin/verifications/${sellerId}/documents/${docId}`, { headers: { authorization: `Bearer ${ownerToken()}` } });
    if (!res.ok) throw new OwnerError(res.status, 'Could not open the document.');
    window.open(URL.createObjectURL(await res.blob()), '_blank');
  },
};

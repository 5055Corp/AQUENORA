// The owner area's seller list: every store with what it sells, its orders, and where it is,
// filtered (new, not verified, nothing to sell...) and as a spreadsheet.
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../modules/seller"
import type SellerModuleService from "../modules/seller/service"

export const SELLER_FILTERS = ["all", "new", "unverified", "pending", "empty", "pro", "paused"] as const
export type SellerFilter = (typeof SELLER_FILTERS)[number]

type Raw = {
  id: string; name: string; handle: string; email: string; country_code: string; city?: string | null; category: string
  verification_status: string; suspended_at: string | Date | null; suspend_reason?: string | null; pro_paid_until?: string | Date | null
  created_at: string | Date; verification?: unknown; booking_settings?: { enabled?: boolean } | null
  design?: { social?: { whatsapp?: string } } | null
  products?: ({ id: string } | null)[] | null
  orders?: ({ id: string; created_at: string | Date; status: string } | null)[] | null
}

export type OwnerSellerRow = ReturnType<typeof toRow>

function toRow(s: Raw, services: Set<string>) {
  const orders = (s.orders ?? []).filter((o): o is NonNullable<typeof o> => !!o && o.status !== "canceled")
  const products = (s.products ?? []).filter(Boolean).length
  const bookings = !!s.booking_settings?.enabled
  const last = orders.reduce((a, o) => Math.max(a, new Date(o.created_at).getTime()), 0)
  return {
    id: s.id, name: s.name, handle: s.handle, email: s.email, country_code: s.country_code, city: s.city ?? null, category: s.category,
    verification_status: s.verification_status, suspended_at: s.suspended_at, suspend_reason: s.suspend_reason ?? null,
    pro_paid_until: s.pro_paid_until ?? null, created_at: s.created_at, verification: s.verification ?? null,
    whatsapp: s.design?.social?.whatsapp || null,
    products, services: services.has(s.id), bookings,
    orders: orders.length, last_order_at: last ? new Date(last).toISOString() : null,
    // Nothing customers can buy or book yet.
    empty: bookings ? !services.has(s.id) : products === 0,
  }
}

export async function ownerSellers(container: MedusaContainer, q: string, filter: SellerFilter, limit = 100) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "seller",
    fields: ["id", "name", "handle", "email", "country_code", "city", "category", "verification_status", "suspended_at", "suspend_reason", "pro_paid_until", "created_at", "verification", "booking_settings", "design", "products.id", "orders.id", "orders.created_at", "orders.status"],
  })
  const svc = await container.resolve<SellerModuleService>(SELLER_MODULE).listBookingServices({ active: true }, { select: ["seller_id"] })
  const services = new Set((svc as unknown as { seller_id: string }[]).map((x) => x.seller_id))
  const now = Date.now()
  const needle = q.trim().toLowerCase()
  const rows = (data as unknown as Raw[])
    .map((s) => toRow(s, services))
    .filter((s) => !needle || `${s.name} ${s.handle} ${s.email} ${s.city ?? ""}`.toLowerCase().includes(needle))
    .filter((s) => {
      switch (filter) {
        case "new": return now - new Date(s.created_at).getTime() < 7 * 86400000
        case "unverified": return s.verification_status === "unverified" || s.verification_status === "rejected"
        case "pending": return s.verification_status === "pending"
        case "empty": return s.empty && !s.suspended_at
        case "pro": return !!s.pro_paid_until && new Date(s.pro_paid_until).getTime() > now
        case "paused": return !!s.suspended_at
        default: return true
      }
    })
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  return { total: rows.length, sellers: rows.slice(0, limit) }
}

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v)
  // Cells starting with = + - @ would run as formulas in Excel; prefix them.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function sellersCsv(rows: OwnerSellerRow[]): string {
  const head = ["Shop", "Web address", "Email", "WhatsApp", "Country", "City", "Category", "Verification", "Products", "Takes bookings", "Orders", "Last order", "Joined", "Paused"]
  const lines = rows.map((s) => [
    s.name, `${s.handle}.aquenora.com`, s.email, s.whatsapp, s.country_code, s.city, s.category, s.verification_status, s.products,
    s.bookings ? "yes" : "no", s.orders, s.last_order_at?.slice(0, 10), new Date(s.created_at).toISOString().slice(0, 10), s.suspended_at ? "yes" : "no",
  ].map(csvCell).join(","))
  return [head.join(","), ...lines].join("\n")
}

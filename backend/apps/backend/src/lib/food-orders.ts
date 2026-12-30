// Food orders: customers order for a day and a time slot (pre-orders, party trays, cakes, meal prep).
// The seller sets opening hours, slot length, a same-day cut-off and how far ahead people can order;
// each product can have a daily limit and days' notice. Slots close by themselves when a day is full.

import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { foodLimits } from "./product-options"

export const FOOD_CATEGORY = "Food & drinks"
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Times look like 14:00")

export const FoodSettingsSchema = z
  .object({
    enabled: z.boolean(),
    /** Opening hours per day (null = closed that day). */
    hours: z.object(Object.fromEntries(DAYS.map((d) => [d, z.object({ from: time, to: time }).strict().nullable()])) as Record<(typeof DAYS)[number], z.ZodNullable<z.ZodObject<{ from: typeof time; to: typeof time }>>>).strict(),
    slot_minutes: z.number().int().refine((v) => [30, 60, 90, 120, 180, 240].includes(v), "Choose a slot length from the list"),
    /** Same-day orders close at this time (null = open all day). */
    same_day_cutoff: time.nullable(),
    days_ahead: z.number().int().min(1).max(60),
    /** Show "Request a catering quote" on the shop. */
    catering: z.boolean(),
  })
  .strict()
export type FoodSettings = z.infer<typeof FoodSettingsSchema>

const open = { from: "10:00", to: "18:00" }
export const DEFAULT_FOOD: FoodSettings = {
  enabled: false,
  hours: { sun: null, mon: open, tue: open, wed: open, thu: open, fri: open, sat: open },
  slot_minutes: 120,
  same_day_cutoff: "11:00",
  days_ahead: 14,
  catering: true,
}

export const foodSettingsOf = (raw: unknown): FoodSettings => {
  const parsed = FoodSettingsSchema.safeParse(raw)
  return parsed.success ? parsed.data : DEFAULT_FOOD
}

/** Each seller country's time zone (diaspora: UTC). */
const ZONE: Record<string, string> = {
  NG: "Africa/Lagos", GH: "Africa/Accra", ZA: "Africa/Johannesburg", CI: "Africa/Abidjan", SN: "Africa/Dakar", KE: "Africa/Nairobi",
  UG: "Africa/Kampala", TZ: "Africa/Dar_es_Salaam", RW: "Africa/Kigali", CM: "Africa/Douala", ZM: "Africa/Lusaka", MW: "Africa/Blantyre",
}

/** Today's date ("2026-12-31") and time ("09:30") where the shop is. */
export function shopNow(country: string, now = new Date()): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE[country] ?? "UTC", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00"
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` }
}

export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`

/** The time slots on a day (empty when closed). */
export function slotsOn(s: FoodSettings, date: string): { from: string; to: string }[] {
  const h = s.hours[DAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]]
  if (!h) return []
  const out: { from: string; to: string }[] = []
  for (let m = minutes(h.from); m + s.slot_minutes <= minutes(h.to); m += s.slot_minutes) out.push({ from: hhmm(m), to: hhmm(m + s.slot_minutes) })
  return out
}

/** The days customers can order for, with their slots (a day may say why it's closed). */
export function orderDays(s: FoodSettings, country: string, now = new Date()) {
  const here = shopNow(country, now)
  return Array.from({ length: s.days_ahead + 1 }, (_, i) => {
    const date = addDays(here.date, i)
    let slots = slotsOn(s, date)
    let closed: string | null = slots.length ? null : "Closed"
    if (i === 0) {
      if (s.same_day_cutoff && here.time >= s.same_day_cutoff) { slots = []; closed = `Same-day orders close at ${s.same_day_cutoff}` }
      else slots = slots.filter((sl) => sl.from > here.time)
      if (!slots.length && !closed) closed = "No more slots today"
    }
    return { date, slots, closed }
  })
}

type OrderRow = { status: string; metadata: Record<string, unknown> | null; items?: ({ product_id?: string | null; quantity: unknown } | null)[] | null }

/** How many of each product are already ordered per day (from `from`, for `days` days). */
export async function foodUsage(c: MedusaContainer, sellerId: string, from: string, days: number): Promise<Record<string, Record<string, number>>> {
  const query = c.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "seller",
    fields: ["id", "orders.status", "orders.metadata", "orders.items.product_id", "orders.items.quantity"],
    filters: { id: sellerId },
  })
  const last = addDays(from, days)
  const out: Record<string, Record<string, number>> = {}
  for (const o of ((data[0] as { orders?: (OrderRow | null)[] } | undefined)?.orders ?? [])) {
    const slot = o?.metadata?.food_slot as { date?: string } | undefined
    if (!o || o.status === "canceled" || !slot?.date || slot.date < from || slot.date > last) continue
    const day = (out[slot.date] ??= {})
    for (const i of o.items ?? []) if (i?.product_id) day[i.product_id] = (day[i.product_id] ?? 0) + (Number(i.quantity) || 0)
  }
  return out
}

/**
 * Checks a chosen day and slot for a bag: the slot exists, the notice is met for every item, and no
 * item goes over its daily limit. Returns the slot to save on the order.
 */
export async function checkFoodSlot(
  c: MedusaContainer,
  seller: { id: string; country_code: string; food_orders?: unknown; products?: unknown[] },
  items: { product_id: string; title: string; quantity: number }[],
  chosen: { date: string; from: string } | undefined
): Promise<{ date: string; from: string; to: string }> {
  if (!chosen) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose the day and time you want your order.")
  const s = foodSettingsOf(seller.food_orders)
  const day = orderDays(s, seller.country_code).find((d) => d.date === chosen.date)
  const slot = day?.slots.find((sl) => sl.from === chosen.from)
  if (!day || !slot) throw new MedusaError(MedusaError.Types.INVALID_DATA, day?.closed ?? "That day isn't available. Choose another.")
  const today = shopNow(seller.country_code).date
  const byId = new Map((seller.products ?? []).map((p) => [(p as { id: string }).id, p as { id: string; metadata?: Record<string, unknown> | null }]))
  const used = (await foodUsage(c, seller.id, chosen.date, 0))[chosen.date] ?? {}
  const wanted = new Map<string, number>()
  for (const i of items) wanted.set(i.product_id, (wanted.get(i.product_id) ?? 0) + i.quantity)
  for (const [id, qty] of wanted) {
    const p = byId.get(id)
    const { daily_limit, notice_days } = foodLimits(p?.metadata)
    const title = items.find((i) => i.product_id === id)?.title ?? "This item"
    if (notice_days > 0 && chosen.date < addDays(today, notice_days)) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `${title} needs ${notice_days} ${notice_days === 1 ? "day's" : "days'"} notice. Choose ${addDays(today, notice_days)} or later.`)
    }
    if (daily_limit != null) {
      const left = daily_limit - (used[id] ?? 0)
      if (qty > left) throw new MedusaError(MedusaError.Types.INVALID_DATA, left > 0 ? `Only ${left} more ${title} can be made that day. Choose another day.` : `${title} is fully booked that day. Choose another day.`)
    }
  }
  return { date: chosen.date, from: slot.from, to: slot.to }
}

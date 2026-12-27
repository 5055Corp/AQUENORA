// "Claim your shop": the owner starts a private draft shop for a business (name, category, country,
// city: nothing else) and sends the business a link from their own DM or email. The business signs up
// from the link and the shop is created for them, already filled in. Until then the draft isn't a seller,
// so it's never in AQUENORA search, the sitemap, the Google Shopping feed or at a web address.
import { createHash, randomBytes } from "node:crypto"
import type { MedusaContainer } from "@medusajs/framework/types"
import type { MedusaRequest } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../modules/seller"
import type SellerModuleService from "../modules/seller/service"
import { appUrl, supportEmail } from "./account-email"
import { RESERVED_HANDLES } from "../workflows/steps/seller-steps"

/** How long a link works. */
export const INVITE_DAYS = 30
/** Ended (expired or cancelled) invites stay in the owner's list this long, so they can be renewed, then go. */
export const KEEP_ENDED_DAYS = 14
/** At most this many open invites at once. */
export const MAX_OPEN = 50
/** Shops claimed this soon after the invite was made get a free month of Pro (told by email only). */
export const PERK_DAYS = 7

const DAY = 86400000

export type InviteStatus = "open" | "claimed" | "declined" | "cancelled" | "expired"
export type InviteRow = {
  id: string
  token_hash: string
  status: InviteStatus
  name: string | null
  handle: string | null
  category: string | null
  country_code: string | null
  city: string | null
  fingerprint: string
  expires_at: Date | string
  opened_at: Date | string | null
  ended_at: Date | string | null
  seller_id: string | null
  created_at: Date | string
}

/** A new link secret (192 bits) and its hash. Only the hash is stored. */
export function newToken(): { token: string; hash: string } {
  const token = randomBytes(24).toString("base64url")
  return { token, hash: hashToken(token) }
}
export const hashToken = (token: string) => createHash("sha256").update(`shop-invite:${token}`).digest("hex")

/** One-way fingerprint of a business (name + city, ignoring case, spaces and punctuation). */
export function fingerprint(name: string, city: string | null): string {
  const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "")
  return createHash("sha256").update(`shop-invite-fp:${norm(name)}|${norm(city ?? "")}`).digest("hex")
}

export const claimUrl = (token: string) => `${appUrl()}/?claim=${encodeURIComponent(token)}`

/** Still usable: open and not past its end date. */
export const isUsable = (i: Pick<InviteRow, "status" | "expires_at">, now = new Date()) => i.status === "open" && new Date(i.expires_at) > now

/** The status the owner sees ("open" past its date reads as expired before the daily job runs). */
export function shownStatus(i: InviteRow, now = new Date()): InviteStatus | "opened" {
  if (i.status === "open" && new Date(i.expires_at) <= now) return "expired"
  if (i.status === "open" && i.opened_at) return "opened"
  return i.status
}

/** What the owner's Invites list shows (never the secret). */
export function ownerView(i: InviteRow, now = new Date()) {
  return {
    id: i.id,
    status: shownStatus(i, now),
    name: i.name,
    handle: i.handle,
    category: i.category,
    country_code: i.country_code,
    city: i.city,
    created_at: i.created_at,
    expires_at: i.expires_at,
    opened_at: i.opened_at,
    ended_at: i.ended_at,
    seller_id: i.seller_id,
  }
}

/** What anyone holding the link sees: only what the owner typed, nothing else. */
export function publicView(i: InviteRow) {
  return { name: i.name, handle: i.handle, category: i.category, country_code: i.country_code, city: i.city, expires_at: i.expires_at }
}

/** The ready message the owner pastes into their own DM or email (no plan names: it may be read anywhere). */
export function inviteMessage(i: Pick<InviteRow, "name" | "city">, link: string): string {
  return [
    `Hi ${i.name}! We've started a free AQUENORA shop for you${i.city ? ` in ${i.city}` : ""}, so you can take orders, bookings and payments from one link instead of DMs.`,
    `It's private and nothing is live. Claim it and finish it in about 2 minutes: ${link}`,
    `Not interested? The same link lets you delete it.`,
  ].join("\n\n")
}

/** Finds the invite behind a link, or null (unknown and ended links look the same to callers). */
export async function findByToken(container: MedusaContainer, token: string): Promise<InviteRow | null> {
  if (!token || token.length > 100) return null
  const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)
  const [row] = await sellers.listShopInvites({ token_hash: hashToken(token) }, { take: 1 })
  return (row as unknown as InviteRow) ?? null
}

/** An open invite holding this web address (other than `exceptId`), or null. */
export async function openInviteForHandle(container: MedusaContainer, handle: string, exceptId?: string, now = new Date()) {
  const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)
  const rows = (await sellers.listShopInvites({ handle, status: "open" }, { take: 5 })) as unknown as InviteRow[]
  return rows.find((r) => r.id !== exceptId && new Date(r.expires_at) > now) ?? null
}

/** Fields wiped when an invite ends by decline, or is deleted by the clean-up. */
const WIPE = { name: null, handle: null, category: null, country_code: null, city: null }

/**
 * Daily: open invites past their date become expired (only open invites hold a web address), and invites that
 * ended (expired or cancelled) more than KEEP_ENDED_DAYS ago are deleted. Claimed and declined rows hold
 * no business details beyond what's on the shop or the fingerprint, and are kept for the owner's counts.
 */
export async function cleanUpInvites(container: MedusaContainer, now = new Date()): Promise<{ expired: number; deleted: number }> {
  const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)
  const open = (await sellers.listShopInvites({ status: "open", expires_at: { $lte: now } } as never, { take: 10000 })) as unknown as InviteRow[]
  if (open.length) await sellers.updateShopInvites(open.map((i) => ({ id: i.id, status: "expired" as const, ended_at: now })))
  const old = (await sellers.listShopInvites(
    { status: ["expired", "cancelled"], ended_at: { $lte: new Date(now.getTime() - KEEP_ENDED_DAYS * DAY) } } as never,
    { take: 10000, select: ["id"] }
  )) as unknown as { id: string }[]
  if (old.length) {
    await sellers.updateShopInvites(old.map((i) => ({ id: i.id, ...WIPE })))
    await sellers.deleteShopInvites(old.map((i) => i.id))
  }
  return { expired: open.length, deleted: old.length }
}

export const declineWipe = WIPE

/** After a claim: welcome email, with the free Pro month when it was claimed within PERK_DAYS (email only). */
export async function sendClaimedEmail(container: MedusaContainer, input: { to: string; shopName: string; handle: string; proUntil: Date | null }) {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  const longDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
  const paras = [
    `Welcome to AQUENORA, ${input.shopName}. Your shop is yours now, at ${input.handle}.aquenora.com.`,
    "Add your first product or service, then verify your business so customers can pay you. Your shop shows in AQUENORA search once it has something to buy or book.",
  ]
  const highlight = input.proUntil ? `Because you claimed it within ${PERK_DAYS} days, Pro is on for free until ${longDate(input.proUntil)}: a lower service fee for your customers, your own domain and full sales charts. Nothing to pay and no card needed.` : null
  const subject = input.proUntil ? "Your shop is yours, with a free month of Pro" : "Your AQUENORA shop is yours"
  const html = `<!doctype html><html><body style="margin:0;background:#f6f3ee;font-family:Arial,Helvetica,sans-serif;color:#0A0612;"><div style="max-width:520px;margin:0 auto;padding:28px 16px;">
<div style="background:#0A0612;color:#fff;border-radius:16px 16px 0 0;padding:22px;text-align:center;font-weight:800;letter-spacing:4px;font-size:20px;">AQUENORA</div>
<div style="background:#fff;border-radius:0 0 16px 16px;padding:24px;">
<h1 style="font-size:21px;margin:0 0 10px;">Your shop is yours</h1>
${paras.map((p) => `<p style="font-size:15px;line-height:1.5;margin:0 0 14px;">${esc(p)}</p>`).join("")}
${highlight ? `<p style="font-size:15px;line-height:1.5;margin:0 0 14px;background:#f1ebfd;color:#3b1680;border-radius:12px;padding:12px 14px;"><b>${esc(highlight)}</b></p>` : ""}
<p style="margin:18px 0;"><a href="${esc(appUrl())}" style="background:#5B21B6;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:999px;display:inline-block;">Open my shop</a></p>
<p style="font-size:13px;color:#6B6378;margin:0;">Questions? Write to ${esc(supportEmail())}.</p>
</div></div></body></html>`
  const text = `${paras.join("\n\n")}${highlight ? `\n\n${highlight}` : ""}\n\nOpen your shop: ${appUrl()}\n\nAQUENORA`
  await container.resolve(Modules.NOTIFICATION).createNotifications([
    { to: input.to, channel: "email", template: "aquenora-shop-claimed", data: { subject, text, html, reply_to: supportEmail() } },
  ])
}

// A light limit per visitor address, so links can't be guessed by trying many.
const WINDOW = 10 * 60 * 1000
const MAX_PER_WINDOW = 30
const recent = new Map<string, number[]>()
export function tooManyLookups(req: MedusaRequest, now = Date.now()): boolean {
  const ip = (String(req.headers["x-forwarded-for"] ?? "").split(",")[0] || req.socket.remoteAddress || "?").trim()
  const times = (recent.get(ip) ?? []).filter((t) => now - t < WINDOW)
  times.push(now)
  recent.set(ip, times)
  if (recent.size > 10000) recent.clear()
  return times.length > MAX_PER_WINDOW
}

/** The same answer for unknown, used, cancelled and expired links. */
export const ENDED = "This link has ended. Ask AQUENORA for a new one, or sign up to start your own shop."

/** Checks a web address can be held for an invite: not reserved, not a shop's, not held by another open invite. */
export async function ensureHandleFree(scope: MedusaContainer, handle: string, exceptId?: string) {
  if (RESERVED_HANDLES.has(handle)) {
    throw new MedusaError(MedusaError.Types.DUPLICATE_ERROR, `${handle}.aquenora.com is reserved for AQUENORA. Choose another web address.`)
  }
  const sellers = scope.resolve<SellerModuleService>(SELLER_MODULE)
  const [shop] = await sellers.listSellers({ handle }, { take: 1, select: ["id"] })
  if (shop) throw new MedusaError(MedusaError.Types.DUPLICATE_ERROR, `${handle}.aquenora.com is already a shop. Check Sellers: they may already be on AQUENORA.`)
  if (await openInviteForHandle(scope, handle, exceptId)) {
    throw new MedusaError(MedusaError.Types.DUPLICATE_ERROR, `You already have an open invite for ${handle}.aquenora.com.`)
  }
}

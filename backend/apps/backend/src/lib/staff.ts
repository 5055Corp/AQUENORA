// Team logins: shop owners invite staff, who get their own login to the shop. Staff work on orders,
// products and bookings; money, payouts, the plan, marketing to every customer and the team itself
// stay with the owner. Removing someone stops their access at once (checked on every request).
import { createHmac, timingSafeEqual } from "node:crypto"
import { appUrl, supportEmail } from "./account-email"
import { signingSecret } from "./order-tracking"

const sign = (id: string) => createHmac("sha256", signingSecret()).update(`staff:${id}`).digest("base64url").slice(0, 24)
export const staffToken = (id: string) => `${id}.${sign(id)}`
export function staffIdFromToken(token: string): string | null {
  const dot = token.lastIndexOf(".")
  if (dot <= 0) return null
  const id = token.slice(0, dot)
  const a = Buffer.from(token.slice(dot + 1))
  const b = Buffer.from(sign(id))
  return a.length === b.length && timingSafeEqual(a, b) ? id : null
}
export const inviteUrl = (id: string) => `${appUrl()}/?staff=${encodeURIComponent(staffToken(id))}`

/** Parts of /sellers/me only the owner can use (any method). */
const OWNER_ONLY = /^\/sellers\/me\/(payouts|finance|plan|domain|email-credits|campaigns|campaign-schedules|verification|referrals|customers|staff|bookings\/export)(\/|$)/

/** Shop settings staff may change with POST /sellers/me (everything else is the owner's). */
const STAFF_FIELDS = new Set(["collections", "pickup", "shipping", "booking_settings", "booking_email", "onboarding_completed"])

/** null = allowed; otherwise the reason staff can't do it. */
export function staffBlock(method: string, path: string, body: unknown): string | null {
  const clean = path.split("?")[0].replace(/\/+$/, "")
  if (OWNER_ONLY.test(clean)) return "Only the shop owner can do this."
  if (clean === "/sellers/me") {
    if (method === "DELETE") return "Only the shop owner can delete the shop."
    if (method === "POST") {
      const keys = Object.keys((body as Record<string, unknown>) ?? {})
      if (keys.some((k) => !STAFF_FIELDS.has(k))) return "Only the shop owner can change the shop's name, look and main details."
    }
  }
  return null
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

export function staffInviteEmail(input: { name: string; shopName: string; url: string }) {
  const first = input.name.trim().split(/\s+/)[0] || "there"
  const subject = `${input.shopName} invited you to their AQUENORA shop`
  const text = `Hi ${first},\n\n${input.shopName} added you to their team on AQUENORA. With your own login you can look after orders, products and bookings.\n\nAccept the invite and set your password: ${input.url}\n\nUse this email address to sign up. If you didn't expect this, you can ignore it.\n\nAQUENORA`
  const html = `<!doctype html><html><body style="margin:0;background:#f6f3ee;font-family:Arial,Helvetica,sans-serif;color:#1c1a17;"><div style="max-width:520px;margin:0 auto;padding:28px 16px;">
<div style="background:#0A0612;color:#fff;border-radius:16px 16px 0 0;padding:22px;text-align:center;font-weight:800;letter-spacing:4px;font-size:20px;">AQUENORA</div>
<div style="background:#fff;border-radius:0 0 16px 16px;padding:24px;">
<h1 style="font-size:21px;margin:0 0 10px;">Join ${esc(input.shopName)}'s team</h1>
<p style="font-size:15px;line-height:1.5;margin:0 0 16px;">Hi ${esc(first)}, ${esc(input.shopName)} added you to their team on AQUENORA. With your own login you can look after orders, products and bookings.</p>
<p style="text-align:center;margin:0 0 16px;"><a href="${esc(input.url)}" style="display:inline-block;background:#5B21B6;color:#fff;text-decoration:none;font-weight:700;padding:13px 24px;border-radius:999px;">Accept the invite</a></p>
<p style="font-size:13px;color:#6b645a;margin:0;">Sign up with this email address. Didn't expect this? You can ignore it. Questions: ${esc(supportEmail())}.</p>
</div></div></body></html>`
  return { subject, text, html, reply_to: supportEmail() }
}

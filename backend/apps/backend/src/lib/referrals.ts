// Referrals: a seller invites other sellers and service providers. When an invited shop goes live
// (verified, with at least one product, or one service if it takes bookings), that friend gets a free
// month of Pro, and for every 3 invited shops that go live the inviter gets a free month too.
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../modules/seller"
import type SellerModuleService from "../modules/seller/service"
import { appUrl, supportEmail } from "./account-email"
import { extendFrom } from "./pro-billing"

/** Invited shops that must go live for the inviter's free month. */
export const FRIENDS_PER_MONTH = 3

/** The invite link: the app's sign-up with the inviter's web address. */
export const inviteLink = (handle: string) => `${appUrl()}/?ref=${encodeURIComponent(handle)}`

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
const longDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })

function layout(title: string, paras: string[], highlight?: string) {
  return `<!doctype html><html><body style="margin:0;background:#f6f3ee;font-family:Arial,Helvetica,sans-serif;color:#1c1a17;"><div style="max-width:520px;margin:0 auto;padding:28px 16px;">
<div style="background:#0A0612;color:#fff;border-radius:16px 16px 0 0;padding:22px;text-align:center;font-weight:800;letter-spacing:4px;font-size:20px;">AQUENORA</div>
<div style="background:#fff;border-radius:0 0 16px 16px;padding:24px;">
<h1 style="font-size:21px;margin:0 0 10px;">${esc(title)}</h1>
${paras.map((p) => `<p style="font-size:15px;line-height:1.5;margin:0 0 14px;">${esc(p)}</p>`).join("")}
${highlight ? `<p style="font-size:15px;line-height:1.5;margin:0 0 14px;background:#f1ebfd;color:#3b1680;border-radius:12px;padding:12px 14px;"><b>${esc(highlight)}</b></p>` : ""}
<p style="font-size:13px;color:#6b645a;margin:0;">Invite more sellers from Settings → Invite a seller. Questions? Write to ${esc(supportEmail())}.</p>
</div></div></body></html>`
}

/** The invited friend's shop went live: their free month. */
export function friendRewardEmail(input: { to: string; shopName: string; inviter: string; until: Date }) {
  const subject = "Your shop is live: a free month of AQUENORA Pro 🎉"
  const paras = [`Congratulations, ${input.shopName}! Your shop is live, and because you joined with ${input.inviter}'s invite, you get a free month of Pro: a lower service fee for your customers, your own domain and full sales charts.`]
  const highlight = `Pro is on until ${longDate(input.until)}. Nothing to pay and no card needed.`
  return { to: input.to, subject, text: `${paras.join("\n\n")}\n\n${highlight}\n\nAQUENORA`, html: layout("A free month of Pro 🎉", paras, highlight) }
}

/** One of the inviter's friends went live: progress, or their free month at every 3rd. */
export function inviterEmail(input: { to: string; shopName: string; friend: string; live: number; until: Date | null }) {
  const left = FRIENDS_PER_MONTH - (input.live % FRIENDS_PER_MONTH)
  if (input.until) {
    const subject = "3 friends are live: your free month of Pro 🎉"
    const paras = [`${input.friend} just opened their shop with your invite. That's ${input.live} shops you've brought to AQUENORA, so you get a free month of Pro.`]
    const highlight = `Pro is on until ${longDate(input.until)}. Nothing to pay and no card needed.`
    return { to: input.to, subject, text: `${paras.join("\n\n")}\n\n${highlight}\n\nAQUENORA`, html: layout("Your free month of Pro 🎉", paras, highlight) }
  }
  const subject = `${input.friend} is live on AQUENORA: ${left} more for your free month`
  const paras = [`${input.friend} opened their shop with your invite. ${left === 1 ? "One more friend" : `${left} more friends`} with a live shop and you get a free month of Pro.`]
  return { to: input.to, subject, text: `${paras.join("\n\n")}\n\nAQUENORA`, html: layout(`${input.friend} is live 🙌`, paras) }
}

type Row = {
  id: string; name: string; email: string; referred_by: string | null; referral_rewarded_at: Date | null; referral_bonus_months: number
  pro_paid_until: Date | null; suspended_at: Date | null; verification_status: string; booking_settings: { enabled?: boolean } | null
  products?: ({ id: string; status?: string } | null)[] | null
}

/** Verified, not paused, and something customers can buy or book. */
export function isLive(s: Pick<Row, "verification_status" | "suspended_at" | "booking_settings">, products: number, services: number): boolean {
  if (s.verification_status !== "verified" || s.suspended_at) return false
  return products > 0 || (!!s.booking_settings?.enabled && services > 0)
}

/** Gives every reward that's due (safe to run any time; nothing is given twice). Returns the emails sent. */
export async function settleReferrals(container: MedusaContainer, now = new Date()): Promise<number> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)
  const { data } = await query.graph({
    entity: "seller",
    fields: ["id", "name", "email", "referred_by", "referral_rewarded_at", "referral_bonus_months", "pro_paid_until", "suspended_at", "verification_status", "booking_settings", "products.id", "products.status"],
    filters: { referred_by: { $ne: null } } as never,
  })
  const invited = data as unknown as Row[]
  if (!invited.length) return 0
  const svc = await sellers.listBookingServices({ seller_id: invited.map((s) => s.id), active: true } as never, { select: ["seller_id"], take: 100000 })
  const services = new Map<string, number>()
  for (const x of svc as unknown as { seller_id: string }[]) services.set(x.seller_id, (services.get(x.seller_id) ?? 0) + 1)

  const mails: { to: string; subject: string; text: string; html: string }[] = []
  const newlyLive = new Map<string, string[]>()
  for (const s of invited) {
    if (s.referral_rewarded_at) continue
    const products = (s.products ?? []).filter((p) => p && p.status !== "draft").length
    if (!isLive(s, products, services.get(s.id) ?? 0)) continue
    const inviter = s.referred_by ? ((await sellers.retrieveSeller(s.referred_by).catch(() => null)) as unknown as Row | null) : null
    const until = extendFrom(s.pro_paid_until, now)
    await sellers.updateSellers({ id: s.id, pro_paid_until: until, referral_rewarded_at: now } as never)
    mails.push(friendRewardEmail({ to: s.email, shopName: s.name, inviter: inviter?.name ?? "a friend", until }))
    if (s.referred_by) newlyLive.set(s.referred_by, [...(newlyLive.get(s.referred_by) ?? []), s.name])
  }

  // Inviters: one free month for every 3 invited shops that went live.
  for (const [inviterId, friends] of newlyLive) {
    const inviter = (await sellers.retrieveSeller(inviterId).catch(() => null)) as unknown as Row | null
    if (!inviter || inviter.suspended_at) continue
    const live = (await sellers.listSellers({ referred_by: inviterId, referral_rewarded_at: { $ne: null } } as never, { select: ["id"], take: 10000 })).length
    const earned = Math.floor(live / FRIENDS_PER_MONTH)
    let until: Date | null = null
    if (earned > (inviter.referral_bonus_months ?? 0)) {
      until = new Date(inviter.pro_paid_until ?? now)
      for (let i = inviter.referral_bonus_months ?? 0; i < earned; i++) until = extendFrom(until, now)
      await sellers.updateSellers({ id: inviter.id, pro_paid_until: until, referral_bonus_months: earned } as never)
    }
    mails.push(inviterEmail({ to: inviter.email, shopName: inviter.name, friend: friends[friends.length - 1], live, until }))
  }

  if (mails.length) {
    await container.resolve(Modules.NOTIFICATION).createNotifications(
      mails.map((m) => ({ to: m.to, channel: "email", template: "aquenora-referral-reward", data: { subject: m.subject, text: m.text, html: m.html, reply_to: supportEmail() } }))
    )
  }
  return mails.length
}

/** "Invite 3 friends, get a free month": the offer email the owner can send to sellers (email only). */
export function referralOfferEmail(input: { shopName: string; link: string }) {
  const subject = "Invite 3 friends, get a free month of Pro (and so do they)"
  const paras = [
    `Know other sellers or service providers who sell on WhatsApp or Instagram? Send them your invite link.`,
    `When 3 of them open a live shop on AQUENORA (verified, with something to sell or book), you get a free month of Pro. Every friend gets a free month too, as soon as their shop is live.`,
  ]
  const html = layout("Bring 3 friends, all get Pro free 🎁", paras, `Your invite link: ${input.link}`)
    .replace(esc(`Your invite link: ${input.link}`), `Your invite link: <a href="${esc(input.link)}" style="color:#3b1680;">${esc(input.link.replace(/^https?:\/\//, ""))}</a>`)
  return { subject, text: `Hi ${input.shopName},\n\n${paras.join("\n\n")}\n\nYour invite link: ${input.link}\n\nAQUENORA`, html, reply_to: supportEmail() }
}

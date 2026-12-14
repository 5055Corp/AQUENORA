// Offers AQUENORA sends sellers from the owner area, by email only (the iPhone app can't mention
// Pro: App Store rule 3.1.1): "Invite 3 friends, all get a free month" and "Try Pro free".
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { BILLING_MODULE } from "../modules/billing"
import { SELLER_MODULE } from "../modules/seller"
import type SellerModuleService from "../modules/seller/service"
import { appUrl, supportEmail } from "./account-email"
import { ownerSellers } from "./owner-sellers"
import { inviteLink, referralOfferEmail } from "./referrals"

export const OFFERS = ["referral", "pro"] as const
export type Offer = (typeof OFFERS)[number]
/** Each offer at most once every 14 days per seller. */
const GAP = 14 * 86400000

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

export function proTrialEmail(input: { shopName: string; days: number; feePercent: number }) {
  const link = appUrl()
  const subject = `Try AQUENORA Pro free for ${input.days} days`
  const perks = [
    `A ${input.feePercent}% service fee for your customers instead of 3%, so buying from you costs them less`,
    "Your own web address (like yourshop.com)",
    "Full sales and profit charts",
    "No “Powered by AQUENORA” on your store",
  ]
  const text = `Hi ${input.shopName},\n\nTry Pro free for ${input.days} days. No card needed, and nothing changes if you don't upgrade.\n\n${perks.map((p) => `• ${p}`).join("\n")}\n\nStart your free trial: open AQUENORA on the web (${link}) and tap "Try Pro free" on your Home page.\n\nAQUENORA`
  const html = `<!doctype html><html><body style="margin:0;background:#f6f3ee;font-family:Arial,Helvetica,sans-serif;color:#1c1a17;"><div style="max-width:520px;margin:0 auto;padding:28px 16px;">
<div style="background:#0A0612;color:#fff;border-radius:16px 16px 0 0;padding:22px;text-align:center;font-weight:800;letter-spacing:4px;font-size:20px;">AQUENORA</div>
<div style="background:#fff;border-radius:0 0 16px 16px;padding:24px;">
<h1 style="font-size:21px;margin:0 0 10px;">Try Pro free for ${input.days} days ✨</h1>
<p style="font-size:15px;line-height:1.5;margin:0 0 14px;">Hi ${esc(input.shopName)}, see what Pro does for your shop. No card needed, and nothing changes if you don't upgrade.</p>
<ul style="font-size:15px;line-height:1.6;margin:0 0 18px;padding-left:20px;">${perks.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
<p style="text-align:center;margin:0 0 14px;"><a href="${esc(link)}" style="display:inline-block;background:#5B21B6;color:#fff;text-decoration:none;font-weight:700;padding:13px 24px;border-radius:999px;">Start my free trial</a></p>
<p style="font-size:13px;color:#6b645a;margin:0;">Open AQUENORA on the web and tap “Try Pro free” on your Home page. Questions? Write to ${esc(supportEmail())}.</p>
</div></div></body></html>`
  return { subject, text, html, reply_to: supportEmail() }
}

type Sent = { step: string; at: string }

/** Who gets each offer: referral → every active seller; pro → shops that are live, not on Pro, never tried it. */
export async function sendOffer(container: MedusaContainer, offer: Offer, now = Date.now()) {
  const { sellers: rows } = await ownerSellers(container, "", "all", 100000)
  const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)
  const full = rows.length
    ? await sellers.listSellers({ id: rows.map((r) => r.id) }, { select: ["id", "handle", "nudges", "trial_ends_at", "pro_paid_until"], take: rows.length })
    : []
  const extra = new Map(full.map((x) => [x.id, x as unknown as { handle: string; nudges?: { sent?: Sent[] } | null; trial_ends_at: Date | null; pro_paid_until: Date | null }]))
  const targets = rows.filter((r) => {
    if (r.suspended_at || !r.email) return false
    if (offer === "referral") return true
    const x = extra.get(r.id)
    const pro = !!x?.pro_paid_until && new Date(x.pro_paid_until).getTime() > now
    return !r.empty && r.verification_status === "verified" && !pro && !x?.trial_ends_at
  })
  const settings = offer === "pro" ? await (container.resolve(BILLING_MODULE) as { getSettings: () => Promise<{ trial_days: number; pro_commission_percent: number }> }).getSettings() : null
  const notifications = container.resolve(Modules.NOTIFICATION)
  const step = `offer-${offer}`
  let sent = 0
  let skipped = 0
  for (const s of targets) {
    const x = extra.get(s.id)
    const history = x?.nudges?.sent ?? []
    if (history.some((h) => h.step === step && now - Date.parse(h.at) < GAP)) { skipped++; continue }
    const data = offer === "referral"
      ? referralOfferEmail({ shopName: s.name, link: inviteLink(s.handle) })
      : proTrialEmail({ shopName: s.name, days: settings!.trial_days, feePercent: settings!.pro_commission_percent })
    try {
      await notifications.createNotifications({ to: s.email, channel: "email", template: `aquenora-${step}`, data })
      await sellers.updateSellers({ id: s.id, nudges: { sent: [...history, { step, at: new Date(now).toISOString() }].slice(-20) } } as never)
      sent++
    } catch (e) {
      container.resolve(ContainerRegistrationKeys.LOGGER).warn(`Offer to ${s.id} failed: ${e instanceof Error ? e.message : e}`)
    }
  }
  return { sent, skipped, matched: targets.length }
}

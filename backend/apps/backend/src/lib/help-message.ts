// "We're here to help": AQUENORA tells sellers to reach out with any problem in the app, and offers
// to set up their store or booking page for them. Sent from the owner area.
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../modules/seller"
import type SellerModuleService from "../modules/seller/service"
import { appUrl, supportEmail } from "./account-email"
import { ownerSellers } from "./owner-sellers"
import { pushToSeller } from "./push"

export const HELP_AUDIENCES = ["all", "empty", "unverified", "new"] as const
export type HelpAudience = (typeof HELP_AUDIENCES)[number]
/** Never more than one "we're here to help" message in 3 days. */
const GAP = 3 * 86400000

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")
const mailto = (subject: string, body: string) => `mailto:${supportEmail()}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`

export function renderHelpEmail(input: { shopName: string; services: boolean }) {
  const name = input.shopName.trim() || "your shop"
  const page = input.services ? "booking page" : "store"
  const subject = `We're here to help with ${name}`
  const intro = `We want ${name} to do well on AQUENORA, so we're checking in.`
  const points = [
    ["Having trouble with the app?", "Something not working, a payment question, or not sure how to do something? Reply to this email and our team will sort it out."],
    [`Want us to build your ${page} for you?`, input.services
      ? "Send us your services, prices, opening hours and a few photos, and we'll set up your booking page so customers can book and pay you online."
      : "Send us your product photos, prices and logo, and we'll set up your store so it's ready to share and sell."],
  ]
  const help = mailto(`Help with ${name}`, `Hi AQUENORA,\n\nI need help with:\n\n`)
  const build = mailto(`Please set up my ${page}: ${name}`, `Hi AQUENORA,\n\nPlease help me set up my ${page}. I'll send my ${input.services ? "services, prices and photos" : "product photos, prices and logo"}.\n\nMy shop: ${name}\nPhone/WhatsApp: \n`)
  const text = `Hi there,\n\n${intro}\n\n${points.map(([t, d]) => `${t}\n${d}`).join("\n\n")}\n\nGet help: ${help}\nBuild my ${page} for me: ${build}\n\nOr just reply to this email. Open AQUENORA: ${appUrl()}\n\nAQUENORA. Illuminating possibilities. Connecting the world.`
  const html = `<!doctype html><html><body style="margin:0;background:#f6f3ee;font-family:Arial,Helvetica,sans-serif;color:#1c1a17;">
<div style="max-width:520px;margin:0 auto;padding:28px 16px;">
<div style="background:#0A0612;color:#fff;border-radius:16px 16px 0 0;padding:22px;text-align:center;font-weight:800;letter-spacing:4px;font-size:20px;">AQUENORA</div>
<div style="background:#fff;border-radius:0 0 16px 16px;padding:24px;">
<h1 style="font-size:21px;margin:0 0 12px;">We're here to help 💜</h1>
<p style="font-size:15px;line-height:1.5;margin:0 0 10px;">Hi there,</p>
<p style="font-size:15px;line-height:1.5;margin:0 0 16px;">${escape(intro)}</p>
${points.map(([t, d]) => `<p style="font-size:15px;line-height:1.5;margin:0 0 14px;"><b>${escape(t)}</b><br>${escape(d)}</p>`).join("")}
<p style="text-align:center;margin:18px 0 10px;"><a href="${escape(build)}" style="display:inline-block;background:#5B21B6;color:#fff;text-decoration:none;font-weight:700;padding:13px 24px;border-radius:999px;">Build my ${page} for me</a></p>
<p style="text-align:center;margin:0 0 18px;"><a href="${escape(help)}" style="display:inline-block;color:#5B21B6;text-decoration:none;font-weight:700;padding:11px 22px;border-radius:999px;border:2px solid #5B21B6;">I need help with the app</a></p>
<p style="font-size:13px;line-height:1.5;color:#6b645a;margin:0;">Or just reply to this email, or write to <a href="mailto:${escape(supportEmail())}" style="color:#5B21B6;">${escape(supportEmail())}</a>.</p>
</div></div></body></html>`
  return { subject, text, html, reply_to: supportEmail() }
}

type Sent = { step: string; at: string }

export async function sendHelpMessage(container: MedusaContainer, audience: HelpAudience, now = Date.now()) {
  const filter = audience === "all" ? "all" : audience
  const { sellers: rows } = await ownerSellers(container, "", filter, 100000)
  const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)
  const notifications = container.resolve(Modules.NOTIFICATION)
  const targets = rows.filter((s) => !s.suspended_at && s.email)
  const full = targets.length
    ? await sellers.listSellers({ id: targets.map((t) => t.id) }, { select: ["id", "nudges"], take: targets.length })
    : []
  const nudgesOf = new Map(full.map((x) => [x.id, ((x as { nudges?: { sent?: Sent[] } | null }).nudges?.sent ?? []) as Sent[]]))
  let sent = 0
  let skipped = 0
  for (const s of targets) {
    const history = nudgesOf.get(s.id) ?? []
    if (history.some((h) => h.step === "help" && now - Date.parse(h.at) < GAP)) { skipped++; continue }
    try {
      await notifications.createNotifications({ to: s.email, channel: "email", template: "aquenora-help", data: renderHelpEmail({ shopName: s.name, services: s.bookings }) })
      await sellers.updateSellers({ id: s.id, nudges: { sent: [...history, { step: "help", at: new Date(now).toISOString() }].slice(-20) } })
      await pushToSeller(container, s.id, { title: "We're here to help 💜", body: `Need a hand with ${s.name}? We can help, or set it up for you.`, tab: "home" }).catch(() => undefined)
      sent++
    } catch (e) {
      container.resolve(ContainerRegistrationKeys.LOGGER).warn(`Help message to ${s.id} failed: ${e instanceof Error ? e.message : e}`)
    }
  }
  return { sent, skipped, matched: targets.length }
}

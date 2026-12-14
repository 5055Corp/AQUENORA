// "Add your first product" reminders for sellers who signed up but haven't added anything yet:
// automatic on day 1, 3 and 7 after signing up, plus AQUENORA's "Remind all now" button.
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../modules/seller"
import type SellerModuleService from "../modules/seller/service"
import { appUrl, supportEmail } from "./account-email"
import { pushToSeller } from "./push"

export type NudgeStep = "day1" | "day3" | "day7" | "manual"
type Sent = { step: NudgeStep; at: string }
type Row = { id: string; name: string; email: string; handle: string; created_at: string | Date; suspended_at: string | Date | null; nudges: { sent?: Sent[] } | null; products?: { id: string }[] | null }

const DAY = 86400000
const STEPS: [NudgeStep, number][] = [["day7", 7], ["day3", 3], ["day1", 1]]
/** Never more than one reminder a day, whatever sends it. */
const GAP = 20 * 3600000

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")

export function renderNudgeEmail(input: { shopName: string; step: NudgeStep }) {
  const name = input.shopName.trim() || "your shop"
  const subject =
    input.step === "day7" ? `${name} is still waiting for its first product` : input.step === "day3" ? `Customers can't buy from ${name} yet` : `Add your first product to ${name} 🛍️`
  const intro =
    input.step === "day7"
      ? `It's been a week since you opened ${name} on AQUENORA, and it doesn't have any products yet. It only takes a couple of minutes to add one, and then you can share your link and start selling.`
      : input.step === "day3"
        ? `${name} is ready, but customers can't buy anything until you add your products. Snap a photo, add a price, and you're open for business.`
        : `Welcome to AQUENORA! Your shop ${name} is set up. The next step is adding your first product so customers can start buying.`
  const steps = ["Open the AQUENORA app and tap Products.", "Under \"Add a product\", add a photo, name and price, then tap Add.", "Share your shop link on WhatsApp and Instagram."]
  const link = appUrl()
  const text = `Hi there,\n\n${intro}\n\n${steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}\n\nOpen AQUENORA: ${link}\n\nNeed help? Reply to this email or write to ${supportEmail()}.\n\nAQUENORA. Illuminating possibilities. Connecting the world.`
  const html = `<!doctype html><html><body style="margin:0;background:#f6f3ee;font-family:Arial,Helvetica,sans-serif;color:#1c1a17;">
<div style="max-width:520px;margin:0 auto;padding:28px 16px;">
<div style="background:#0A0612;color:#fff;border-radius:16px 16px 0 0;padding:22px;text-align:center;font-weight:800;letter-spacing:4px;font-size:20px;">AQUENORA</div>
<div style="background:#fff;border-radius:0 0 16px 16px;padding:24px;">
<h1 style="font-size:20px;margin:0 0 12px;">${escape(subject)}</h1>
<p style="font-size:15px;line-height:1.5;margin:0 0 10px;">Hi there,</p>
<p style="font-size:15px;line-height:1.5;margin:0 0 16px;">${escape(intro)}</p>
<ol style="font-size:15px;line-height:1.6;margin:0 0 18px;padding-left:22px;">${steps.map((s) => `<li>${escape(s)}</li>`).join("")}</ol>
<p style="text-align:center;margin:0 0 18px;"><a href="${escape(link)}" style="display:inline-block;background:#5B21B6;color:#fff;text-decoration:none;font-weight:700;padding:13px 24px;border-radius:999px;">Add my first product</a></p>
<p style="font-size:13px;line-height:1.5;color:#6b645a;margin:0;">Need help? Reply to this email or write to <a href="mailto:${escape(supportEmail())}" style="color:#5B21B6;">${escape(supportEmail())}</a>.</p>
</div></div></body></html>`
  return { subject, text, html, reply_to: supportEmail() }
}

/** Shops with no products, not suspended. */
export async function emptyShops(container: MedusaContainer): Promise<Row[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "seller",
    fields: ["id", "name", "email", "handle", "created_at", "suspended_at", "nudges", "products.id"],
  })
  return (data as unknown as Row[]).filter((s) => !s.suspended_at && !(s.products ?? []).length && !!s.email)
}

/** Which reminder a shop is due now, if any. "now": AQUENORA pressed "Remind all now". */
export function dueStep(s: Pick<Row, "created_at" | "nudges">, mode: "schedule" | "now", now = Date.now()): NudgeStep | null {
  const sent = s.nudges?.sent ?? []
  const last = sent.reduce((a, x) => Math.max(a, Date.parse(x.at)), 0)
  if (now - last < GAP) return null
  const age = now - new Date(s.created_at).getTime()
  if (mode === "now") return age >= 3600000 ? "manual" : null
  const step = STEPS.find(([, d]) => age >= d * DAY)
  if (!step) return null
  // Only the latest step that's due, and each step once (a shop that's 8 days old gets day7, not all three).
  return sent.some((x) => x.step === step[0]) ? null : step[0]
}

export async function sendNudges(container: MedusaContainer, mode: "schedule" | "now", now = Date.now()): Promise<{ sent: number; empty: number }> {
  const shops = await emptyShops(container)
  const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)
  const notifications = container.resolve(Modules.NOTIFICATION)
  let sent = 0
  for (const s of shops) {
    const step = dueStep(s, mode, now)
    if (!step) continue
    try {
      await notifications.createNotifications({ to: s.email, channel: "email", template: "aquenora-add-products", data: renderNudgeEmail({ shopName: s.name, step }) })
      await sellers.updateSellers({ id: s.id, nudges: { sent: [...(s.nudges?.sent ?? []), { step, at: new Date(now).toISOString() }].slice(-20) } })
      await pushToSeller(container, s.id, { title: "Add your first product", body: `Customers can't buy from ${s.name} yet. It takes 2 minutes.`, tab: "products" }).catch(() => undefined)
      sent++
    } catch (e) {
      container.resolve(ContainerRegistrationKeys.LOGGER).warn(`Reminder to ${s.id} failed: ${e instanceof Error ? e.message : e}`)
    }
  }
  return { sent, empty: shops.length }
}

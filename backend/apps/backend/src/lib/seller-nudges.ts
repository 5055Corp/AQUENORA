// "Add your first product / service" reminders for sellers who signed up but haven't added anything yet:
// automatic on day 1, 3 and 7 after signing up, plus AQUENORA's "Remind all now" button.
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../modules/seller"
import type SellerModuleService from "../modules/seller/service"
import { appUrl, supportEmail } from "./account-email"
import { pushToSeller } from "./push"

export type NudgeStep = "day1" | "day3" | "day7" | "manual" | "again"
type Sent = { step: NudgeStep; at: string }
/** What an empty shop is missing: products (shops) or services (service providers with bookings on). */
export type NudgeKind = "products" | "services" | "verify"
type Row = { id: string; name: string; email: string; handle: string; created_at: string | Date; suspended_at: string | Date | null; nudges: { sent?: Sent[] } | null; booking_settings?: { enabled?: boolean } | null; verification_status?: string; products?: { id: string }[] | null; kind: NudgeKind; unverified: boolean }

const DAY = 86400000
const STEPS: [NudgeStep, number][] = [["day7", 7], ["day3", 3], ["day1", 1]]
/** Never more than one reminder a day, whatever sends it. */
const GAP = 20 * 3600000
/** "Send again" from the owner area: allowed the same day, but not within an hour of the last one (a double tap). */
const AGAIN_GAP = 3600000

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")

export function renderNudgeEmail(input: { shopName: string; step: NudgeStep; kind?: NudgeKind; unverified?: boolean }) {
  // The second reminder of the day: same message, a "Reminder:" subject and a different look, so it stands out.
  if (input.step === "again") {
    const first = renderNudgeEmail({ ...input, step: "day1" })
    return { ...first, ...restyle(first, `Reminder: ${first.subject}`) }
  }
  const name = input.shopName.trim() || "your shop"
  if (input.kind === "verify") return renderVerifyNudge(name, input.step)
  const services = input.kind === "services"
  const thing = services ? "service" : "product"
  const subject =
    input.step === "day7"
      ? `${name} is still waiting for its first ${thing}`
      : input.step === "day3"
        ? `Customers can't ${services ? "book" : "buy from"} ${name} yet`
        : `Add your first ${thing} to ${name} ${services ? "📅" : "🛍️"}`
  const intro = services
    ? input.step === "day7"
      ? `It's been a week since you opened ${name} on AQUENORA, and it doesn't have any services yet. Add one and customers can book and pay you online, any time.`
      : input.step === "day3"
        ? `${name} is ready, but customers can't book you until you add your services. Add a name, how long it takes and your price, and you're open for bookings.`
        : `Welcome to AQUENORA! ${name} is set up. The next step is adding your first service so customers can start booking you.`
    : input.step === "day7"
      ? `It's been a week since you opened ${name} on AQUENORA, and it doesn't have any products yet. It only takes a couple of minutes to add one, and then you can share your link and start selling.`
      : input.step === "day3"
        ? `${name} is ready, but customers can't buy anything until you add your products. Snap a photo, add a price, and you're open for business.`
        : `Welcome to AQUENORA! Your shop ${name} is set up. The next step is adding your first product so customers can start buying.`
  const steps = services
    ? ["Open the AQUENORA app and tap Business, then Services.", "Tap + Add a service: add its name, how long it takes and your price, then tap Add service.", "Share your booking link on WhatsApp and Instagram."]
    : ["Open the AQUENORA app and tap Products.", "Under \"Add a product\", add a photo, name and price, then tap Add.", "Share your shop link on WhatsApp and Instagram."]
  // Not verified yet: they can't take payments until they are.
  if (input.unverified) steps.splice(2, 0, "On Home, tap Verify now. It takes about 2 minutes, and you need it to take payments.")
  return layout(subject, intro, steps, `Add my first ${thing}`)
}

/** Has products or services but isn't verified, so customers can't pay yet. */
function renderVerifyNudge(name: string, step: NudgeStep) {
  const subject = step === "day7" ? `${name} still can't take payments` : `Verify ${name} to start taking payments ✓`
  const intro =
    step === "day7"
      ? `${name} has things to sell, but customers can't pay you until your business is verified. It's a quick check that keeps AQUENORA safe for buyers, and it takes about 2 minutes.`
      : `${name} is looking good! One last step: verify your business so customers can pay you. It's a quick check that keeps AQUENORA safe for buyers, and it takes about 2 minutes.`
  const steps = [
    "Open the AQUENORA app. On Home, tap Verify now.",
    "Registered business: add your CAC number and certificate. Individual: add a photo of your ID and a selfie.",
    "Send it. We'll email you when you're verified, usually within 1 working day.",
  ]
  return layout(subject, intro, steps, "Verify my business")
}

/** The "again" look: warm amber, a serif font and an "In case you missed it" banner. */
function restyle(m: { subject: string; text: string; html: string }, subject: string) {
  const html = m.html
    .replace(/font-family:Arial,Helvetica,sans-serif;/g, "font-family:Georgia,'Times New Roman',serif;")
    .replace("background:#f6f3ee;", "background:#fff4dc;")
    .replace(/background:#5B21B6;/g, "background:#C2410C;")
    .replace(/color:#5B21B6;/g, "color:#C2410C;")
    .replace(`<h1 style="font-size:20px;margin:0 0 12px;">${escape(m.subject)}</h1>`, `<div style="background:#FDE68A;color:#78350F;border-radius:10px;padding:10px 14px;margin:0 0 16px;font-weight:700;font-size:15px;">⏰ In case you missed it earlier</div><h1 style="font-size:22px;margin:0 0 12px;">${escape(subject)}</h1>`)
  return { subject, html, text: `In case you missed it earlier:\n\n${m.text}` }
}

function layout(subject: string, intro: string, steps: string[], button: string) {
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
<p style="text-align:center;margin:0 0 18px;"><a href="${escape(link)}" style="display:inline-block;background:#5B21B6;color:#fff;text-decoration:none;font-weight:700;padding:13px 24px;border-radius:999px;">${escape(button)}</a></p>
<p style="font-size:13px;line-height:1.5;color:#6b645a;margin:0;">Need help? Reply to this email or write to <a href="mailto:${escape(supportEmail())}" style="color:#5B21B6;">${escape(supportEmail())}</a>.</p>
</div></div></body></html>`
  return { subject, text, html, reply_to: supportEmail() }
}

/** Sellers to remind (not suspended): nothing to sell yet (shops: no products; service providers, bookings on:
 * no services), or something to sell but not verified, so they can't take payments. */
export async function emptyShops(container: MedusaContainer): Promise<Row[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "seller",
    fields: ["id", "name", "email", "handle", "created_at", "suspended_at", "nudges", "booking_settings", "verification_status", "products.id"],
  })
  const services = await container.resolve<SellerModuleService>(SELLER_MODULE).listBookingServices({ active: true }, { select: ["seller_id"] })
  const hasServices = new Set((services as unknown as { seller_id: string }[]).map((s) => s.seller_id))
  const out: Row[] = []
  for (const s of data as unknown as Row[]) {
    if (s.suspended_at || !s.email) continue
    // Waiting for AQUENORA's check (pending) or verified: no "verify" nudge.
    const unverified = s.verification_status === "unverified" || s.verification_status === "rejected"
    const empty = s.booking_settings?.enabled ? !hasServices.has(s.id) : !(s.products ?? []).length
    if (empty) out.push({ ...s, kind: s.booking_settings?.enabled ? "services" : "products", unverified })
    else if (unverified) out.push({ ...s, kind: "verify", unverified })
  }
  return out
}

/** Which reminder a shop is due now, if any. "now": AQUENORA pressed "Remind all now". */
export function dueStep(s: Pick<Row, "created_at" | "nudges">, mode: "schedule" | "now" | "again", now = Date.now()): NudgeStep | null {
  const sent = s.nudges?.sent ?? []
  const last = sent.reduce((a, x) => Math.max(a, Date.parse(x.at)), 0)
  const age = now - new Date(s.created_at).getTime()
  // A second reminder the same day (they may have been asleep): only an hour after the last one.
  if (mode === "again") return now - last >= AGAIN_GAP && age >= 3600000 ? "again" : null
  if (now - last < GAP) return null
  if (mode === "now") return age >= 3600000 ? "manual" : null
  const step = STEPS.find(([, d]) => age >= d * DAY)
  if (!step) return null
  // Only the latest step that's due, and each step once (a shop that's 8 days old gets day7, not all three).
  return sent.some((x) => x.step === step[0]) ? null : step[0]
}

export async function sendNudges(container: MedusaContainer, mode: "schedule" | "now" | "again", now = Date.now(), onlyId?: string): Promise<{ sent: number; empty: number }> {
  const shops = (await emptyShops(container)).filter((x) => !onlyId || x.id === onlyId)
  const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)
  const notifications = container.resolve(Modules.NOTIFICATION)
  let sent = 0
  for (const s of shops) {
    const step = dueStep(s, mode, now)
    if (!step) continue
    try {
      await notifications.createNotifications({ to: s.email, channel: "email", template: "aquenora-add-products", data: renderNudgeEmail({ shopName: s.name, step, kind: s.kind, unverified: s.unverified }) })
      await sellers.updateSellers({ id: s.id, nudges: { sent: [...(s.nudges?.sent ?? []), { step, at: new Date(now).toISOString() }].slice(-20) } })
      const again = step === "again" ? "Reminder: " : ""
      await pushToSeller(container, s.id, s.kind === "verify"
        ? { title: `${again}Verify your business`, body: `Customers can't pay ${s.name} until you're verified. It takes 2 minutes.`, tab: "home" }
        : s.kind === "services"
        ? { title: `${again}Add your first service`, body: `Customers can't book ${s.name} yet. It takes 2 minutes.`, tab: "business" }
        : { title: `${again}Add your first product`, body: `Customers can't buy from ${s.name} yet. It takes 2 minutes.`, tab: "products" }).catch(() => undefined)
      sent++
    } catch (e) {
      container.resolve(ContainerRegistrationKeys.LOGGER).warn(`Reminder to ${s.id} failed: ${e instanceof Error ? e.message : e}`)
    }
  }
  return { sent, empty: shops.length }
}

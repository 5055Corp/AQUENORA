// The buyer's "order confirmed" email, sent from orders@ once a payment is confirmed.
import { sellLine, type Sell } from "./sell-line"

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")

/** Who order emails come from. */
export const ordersFrom = () => process.env.ORDERS_EMAIL_FROM || "AQUENORA Orders <orders@aquenora.com>"

export function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-NG", { style: "currency", currency: currency.toUpperCase(), maximumFractionDigits: 0 }).format(amount)
  } catch {
    return `${currency.toUpperCase()} ${Math.round(amount).toLocaleString("en")}`
  }
}

export function renderOrderConfirmation(input: {
  shopName: string
  buyerName: string
  orderNo: number
  currency: string
  items: { title: string; quantity: number; unit_price: number; note?: string }[]
  shipping?: { name: string; price: number; days?: string } | null
  /** A discount code used. */
  discount?: { code: string; amount: number } | null
  /** AQUENORA's service fee paid on top. */
  serviceFee?: number | null
  pickup: boolean
  madeToOrderDays: number | null
  trackUrl: string | null
  /** Some items are downloads (got from the order page); digitalOnly: nothing to deliver. */
  downloads?: boolean
  digitalOnly?: boolean
  /** The shop's WhatsApp number (digits with country code), for a "Contact shop on WhatsApp" button. */
  whatsapp?: string | null
  /** Food orders: the day and time slot the order is for. */
  foodSlot?: { date: string; from: string; to: string } | null
  /** The buyer pays the shop directly (bank or mobile money): their details and the amount to send. */
  payDirect?: { details: string; amount: number; paypal?: string | null } | null
  /** "Sell like this on AQUENORA" (Free shops only). */
  sell?: Sell
}) {
  const sell = sellLine(input.sell ?? null)
  const total = input.items.reduce((a, i) => a + i.quantity * i.unit_price, 0) - (input.discount?.amount ?? 0) + (input.shipping?.price ?? 0) + (input.serviceFee ?? 0)
  const first = input.buyerName.trim().split(/\s+/)[0] || "there"
  const forWhen = input.foodSlot ? `For ${new Date(`${input.foodSlot.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}, ${input.foodSlot.from}–${input.foodSlot.to}` : ""
  const pay = input.payDirect
  const subject = pay ? `Order #${input.orderNo}: how to pay ${input.shopName}` : `Order #${input.orderNo} confirmed · ${input.shopName}`
  const payText = pay
    ? `To finish your order, send ${money(pay.amount, input.currency)} to ${input.shopName}:\n\n${pay.details}${pay.paypal ? `\n\nOr pay with PayPal: ${pay.paypal}` : ""}\n\nUse "Order ${input.orderNo}" as the reference. ${input.shopName} will confirm once the money arrives, then get your order ready.`
    : ""
  const next = input.digitalOnly
    ? "Your downloads are ready now."
    : input.madeToOrderDays
    ? `${input.shopName} is making your order now. It should be ready in about ${input.madeToOrderDays} ${input.madeToOrderDays === 1 ? "day" : "days"}.`
    : input.pickup
      ? `${input.shopName} will let you know when it's ready to pick up.`
      : `${input.shopName} is packing your order and will send it soon.`
  const wa = input.whatsapp && /^\d{7,15}$/.test(input.whatsapp)
    ? `https://wa.me/${input.whatsapp}?text=${encodeURIComponent(`Hi ${input.shopName}, about my order #${input.orderNo}`)}`
    : null
  const lines = input.items.map((i) => `${i.quantity} × ${i.title}: ${money(i.quantity * i.unit_price, input.currency)}${i.note ? `\n   Your note: ${i.note}` : ""}`)
  const text = `Hi ${first},

${pay ? `Thank you! ${input.shopName} has your order #${input.orderNo}.\n\n${payText}` : `Thank you! ${input.shopName} has your order #${input.orderNo} and your payment went through.`}

${lines.join("\n")}${input.discount ? `\nDiscount (${input.discount.code}): -${money(input.discount.amount, input.currency)}` : ""}${input.shipping ? `\n${input.shipping.name}: ${money(input.shipping.price, input.currency)}` : ""}${input.serviceFee ? `\nService fee: ${money(input.serviceFee, input.currency)}` : ""}
${pay ? "Total to pay" : "Total paid"}: ${money(total, input.currency)}${forWhen ? `\n${forWhen}` : ""}

${pay ? "" : next}
${input.trackUrl ? (input.downloads ? `\nDownload your files: ${input.trackUrl}\n` : `\nTrack your order: ${input.trackUrl}\n`) : ""}
${wa ? `Contact ${input.shopName} on WhatsApp: ${wa}

` : ""}Questions about your order? Reply to this email and the AQUENORA team will help.

AQUENORA. Illuminating possibilities. Connecting the world.${sell.text}`
  const rows = input.items
    .map((i) => `<tr><td style="padding:8px 0;font-size:15px;line-height:1.4;">${i.quantity} × ${escape(i.title)}${i.note ? `<br><span style="color:#6b645a;font-size:13px;">Your note: ${escape(i.note)}</span>` : ""}</td><td style="padding:8px 0;text-align:right;font-size:15px;white-space:nowrap;vertical-align:top;">${money(i.quantity * i.unit_price, input.currency)}</td></tr>`)
    .join("")
  const html = `<!doctype html><html><body style="margin:0;background:#f6f3ee;font-family:Arial,Helvetica,sans-serif;color:#1c1a17;">
<div style="max-width:520px;margin:0 auto;padding:28px 16px;">
<div style="background:#0A0612;color:#fff;border-radius:16px 16px 0 0;padding:20px;text-align:center;"><div style="font-weight:800;font-size:19px;">${escape(input.shopName)}</div><div style="font-size:11px;letter-spacing:3px;color:#cdbcf2;margin-top:4px;">ON AQUENORA</div></div>
<div style="background:#fff;border-radius:0 0 16px 16px;padding:24px;">
<h1 style="font-size:21px;margin:0 0 8px;">${pay ? `Order #${input.orderNo} placed` : `Order #${input.orderNo} confirmed ✓`}</h1>
${pay
  ? `<p style="font-size:15px;line-height:1.5;margin:0 0 12px;">Hi ${escape(first)}, thank you! To finish your order, send <b>${money(pay.amount, input.currency)}</b> to ${escape(input.shopName)}:</p>
<div style="background:#f3eefc;border-radius:12px;padding:14px 16px;margin:0 0 12px;font-size:15px;line-height:1.5;white-space:pre-line;">${escape(pay.details)}</div>
${pay.paypal ? `<p style="text-align:center;margin:0 0 14px;"><a href="${escape(pay.paypal)}" style="display:inline-block;background:#0070ba;color:#fff;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:999px;">Pay with PayPal</a></p>` : ""}
<p style="font-size:14px;line-height:1.5;color:#6b645a;margin:0 0 16px;">Use <b>Order ${input.orderNo}</b> as the reference. ${escape(input.shopName)} will confirm once the money arrives, then get your order ready.</p>`
  : `<p style="font-size:15px;line-height:1.5;margin:0 0 16px;">Hi ${escape(first)}, thank you! Your payment went through. ${escape(next)}</p>`}
<table style="width:100%;border-collapse:collapse;border-top:1px solid #eee;border-bottom:1px solid #eee;">${rows}${input.discount ? `<tr><td style="padding:8px 0;font-size:14px;color:#1d6b3a;">Discount (${escape(input.discount.code)})</td><td style="padding:8px 0;text-align:right;font-size:14px;color:#1d6b3a;">-${money(input.discount.amount, input.currency)}</td></tr>` : ""}${input.shipping ? `<tr><td style="padding:8px 0;font-size:14px;color:#6b645a;">${escape(input.shipping.name)}</td><td style="padding:8px 0;text-align:right;font-size:14px;color:#6b645a;">${money(input.shipping.price, input.currency)}</td></tr>` : ""}${input.serviceFee ? `<tr><td style="padding:8px 0;font-size:14px;color:#6b645a;">Service fee</td><td style="padding:8px 0;text-align:right;font-size:14px;color:#6b645a;">${money(input.serviceFee, input.currency)}</td></tr>` : ""}</table>
<p style="font-size:16px;font-weight:700;text-align:right;margin:12px 0 20px;">${pay ? "Total to pay" : "Total paid"}: ${money(total, input.currency)}</p>
${forWhen ? `<p style="font-size:15px;font-weight:700;text-align:center;background:#f3eefc;border-radius:12px;padding:10px;margin:0 0 18px;">🕑 ${escape(forWhen)}</p>` : ""}
${input.trackUrl ? `<p style="text-align:center;margin:0 0 18px;"><a href="${escape(input.trackUrl)}" style="display:inline-block;background:#5B21B6;color:#fff;text-decoration:none;font-weight:700;padding:13px 26px;border-radius:999px;">${input.downloads ? "Download my files" : "Track my order"}</a></p>` : ""}
${wa ? `<p style="text-align:center;margin:0 0 18px;"><a href="${escape(wa)}" style="display:inline-block;background:#25D366;color:#fff;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:999px;">Contact ${escape(input.shopName)} on WhatsApp</a></p>` : ""}
<p style="font-size:13px;line-height:1.5;color:#6b645a;margin:0;">Questions about your order? Reply to this email and the AQUENORA team will help.</p>
</div>
<p style="text-align:center;font-size:11px;letter-spacing:3px;color:#7a7368;margin:16px 0 0;">AQUENORA</p>${sell.html}
</div></body></html>`
  return { subject, text, html }
}

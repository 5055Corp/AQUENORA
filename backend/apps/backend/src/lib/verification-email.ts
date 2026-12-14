import { appUrl, supportEmail } from "./account-email"

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")

/** The email a seller gets when AQUENORA approves or rejects their verification. */
export function renderVerificationEmail(input: { shopName: string; approved: boolean; reason?: string }) {
  const link = appUrl()
  if (!input.approved) {
    const subject = "Your AQUENORA verification needs another look"
    const body = `We couldn't verify ${input.shopName} yet. Reason: ${input.reason ?? "the details didn't match"}. Open the AQUENORA app, go to Settings → Verify your business, fix it and send it again.`
    const text = `${body}\n\nOpen AQUENORA: ${link}\n\nQuestions? Reply to this email or write to ${supportEmail()}.\n\nAQUENORA. Illuminating possibilities. Connecting the world.`
    return { subject, text, html: wrap("Verification needs another look", `<p style="font-size:15px;line-height:1.5;margin:0 0 18px;">${escape(body)}</p>`, link, "Open AQUENORA"), reply_to: supportEmail() }
  }
  const subject = `Congratulations, ${input.shopName} is verified 🎉`
  const intro = `Congratulations! ${input.shopName} is now a verified AQUENORA seller. Customers will see the ✓ Verified seller badge on your store, you can take payments, and your products can appear in AQUENORA shopping.`
  const steps = [
    ["Connect your bank", "In the app, tap Financials, then Get paid, so sales go straight to your bank account."],
    ["Add more products or services", "Clear photos and fair prices sell best. Stores with 5 or more items get found more."],
    ["Share your link", "Put your store link in your WhatsApp status and Instagram bio, and send it to your customers."],
    ["Make it yours", "Business → Store design: add your logo, a banner photo and your colours."],
  ]
  const text = `Hi there,\n\n${intro}\n\nWhat to do next:\n${steps.map(([t, d], i) => `${i + 1}. ${t}: ${d}`).join("\n")}\n\nOpen AQUENORA: ${link}\n\nWe're cheering for you. Questions? Reply to this email or write to ${supportEmail()}.\n\nAQUENORA. Illuminating possibilities. Connecting the world.`
  const body = `<p style="font-size:15px;line-height:1.5;margin:0 0 10px;">Hi there,</p>
<p style="font-size:15px;line-height:1.5;margin:0 0 18px;">${escape(intro)}</p>
<p style="font-size:13px;letter-spacing:2px;color:#6b645a;font-weight:700;margin:0 0 10px;">WHAT TO DO NEXT</p>
<table style="width:100%;border-collapse:collapse;margin:0 0 20px;">${steps
    .map(([t, d], i) => `<tr><td style="vertical-align:top;padding:0 12px 14px 0;width:30px;"><div style="width:28px;height:28px;border-radius:999px;background:#ede6fb;color:#5B21B6;font-weight:800;text-align:center;line-height:28px;font-size:14px;">${i + 1}</div></td><td style="padding:0 0 14px;font-size:15px;line-height:1.45;"><b>${escape(t)}</b><br><span style="color:#4a4540;">${escape(d)}</span></td></tr>`)
    .join("")}</table>`
  return { subject, text, html: wrap("You're verified 🎉", body, link, "Open my store", true), reply_to: supportEmail() }
}

function wrap(title: string, body: string, link: string, button: string, celebrate = false) {
  return `<!doctype html><html><body style="margin:0;background:#f6f3ee;font-family:Arial,Helvetica,sans-serif;color:#1c1a17;">
<div style="max-width:520px;margin:0 auto;padding:28px 16px;">
<div style="background:#0A0612;color:#fff;border-radius:16px 16px 0 0;padding:22px;text-align:center;"><div style="font-weight:800;letter-spacing:4px;font-size:20px;">AQUENORA</div>${celebrate ? '<div style="margin-top:14px;display:inline-block;background:#cdbcf2;color:#0A0612;border-radius:999px;padding:6px 14px;font-weight:800;font-size:13px;">✓ Verified seller</div>' : ""}</div>
<div style="background:#fff;border-radius:0 0 16px 16px;padding:24px;">
<h1 style="font-size:22px;margin:0 0 12px;">${escape(title)}</h1>
${body}
<p style="text-align:center;margin:0 0 18px;"><a href="${escape(link)}" style="display:inline-block;background:#5B21B6;color:#fff;text-decoration:none;font-weight:700;padding:13px 24px;border-radius:999px;">${escape(button)}</a></p>
<p style="font-size:13px;line-height:1.5;color:#6b645a;margin:0;">${celebrate ? "We're cheering for you. " : ""}Questions? Reply to this email or write to <a href="mailto:${escape(supportEmail())}" style="color:#5B21B6;">${escape(supportEmail())}</a>.</p>
</div></div></body></html>`
}

/** Where "a business sent in verification" alerts go: ADMIN_ALERT_EMAIL, else the support inbox. */
export const adminAlertEmail = () => process.env.ADMIN_ALERT_EMAIL || supportEmail()

/** The email AQUENORA's admin gets when a business sends in (or re-sends) its verification. */
export function renderVerificationAlert(input: { shopName: string; handle: string; email: string; type?: string; businessName?: string; again?: boolean }) {
  const kind = input.type === "registered" ? `Registered business${input.businessName ? ` (${input.businessName})` : ""}` : "Individual seller"
  const subject = `${input.again ? "Sent again" : "New verification"}: ${input.shopName}`
  const link = appUrl()
  const lines = [`${input.shopName} ${input.again ? "fixed and re-sent" : "sent in"} its verification.`, kind, `Store: ${input.handle}.aquenora.com`, `Email: ${input.email}`]
  const text = `${lines.join("\n")}\n\nReview it on the owner page (log in at ${link} with the admin login) → To do.\n\nAQUENORA`
  const body = `<p style="font-size:15px;line-height:1.5;margin:0 0 12px;"><b>${escape(input.shopName)}</b> ${input.again ? "fixed and re-sent" : "sent in"} its verification.</p>
<p style="font-size:14px;line-height:1.6;margin:0 0 18px;color:#4a443c;">${escape(kind)}<br>Store: ${escape(input.handle)}.aquenora.com<br>Email: ${escape(input.email)}</p>
<p style="font-size:13px;color:#6b645a;margin:0 0 18px;">Log in with the admin login, then open <b>To do</b> to check the documents.</p>`
  return { subject, text, html: wrap("A business sent in verification", body, link, "Open the owner page") }
}

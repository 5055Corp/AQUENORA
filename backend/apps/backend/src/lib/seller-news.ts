// "News for sellers": feature announcements AQUENORA sends from the owner area (email + push).
// Each seller gets each announcement once, however many times it's sent.
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../modules/seller"
import type SellerModuleService from "../modules/seller/service"
import { appUrl, supportEmail } from "./account-email"
import { adminAlertEmail } from "./verification-email"
import { ownerSellers, type OwnerSellerRow } from "./owner-sellers"
import { pushToSeller } from "./push"

const SERVICES = "Services & bookings"
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")

type Mail = { subject: string; text: string; html: string; reply_to: string }
type News = {
  id: string
  title: string
  summary: string
  audience: string
  /** Who it's for. */
  for: (s: OwnerSellerRow) => boolean
  email: (shopName: string) => Mail
  push: { title: string; body: string; tab: string }
}

/** An email in AQUENORA's look: sections of [heading, paragraphs or list items]. */
function layout(o: { title: string; intro: string[]; sections: [string, string[]][]; steps: string[]; closing: string[] }) {
  const p = (t: string) => `<p style="font-size:15px;line-height:1.55;margin:0 0 12px;">${t}</p>`
  const html = `<!doctype html><html><body style="margin:0;background:#f6f3ee;font-family:Arial,Helvetica,sans-serif;color:#1c1a17;">
<div style="max-width:540px;margin:0 auto;padding:28px 16px;">
<div style="background:#0A0612;color:#fff;border-radius:16px 16px 0 0;padding:22px;text-align:center;font-weight:800;letter-spacing:4px;font-size:20px;">AQUENORA</div>
<div style="background:#fff;border-radius:0 0 16px 16px;padding:24px;">
<h1 style="font-size:22px;margin:0 0 14px;">${escape(o.title)}</h1>
${o.intro.map((t) => p(t)).join("")}
${o.sections.map(([h, items]) => `<h2 style="font-size:16px;margin:20px 0 8px;">${escape(h)}</h2>${items.length > 1 ? `<ul style="margin:0 0 8px;padding-left:20px;">${items.map((i) => `<li style="font-size:15px;line-height:1.5;margin:0 0 6px;">${i}</li>`).join("")}</ul>` : p(items[0])}`).join("")}
<h2 style="font-size:16px;margin:20px 0 8px;">⏱️ Set it up in 2 minutes</h2>
<ol style="margin:0 0 16px;padding-left:20px;">${o.steps.map((s) => `<li style="font-size:15px;line-height:1.5;margin:0 0 6px;">${s}</li>`).join("")}</ol>
<p style="text-align:center;margin:20px 0;"><a href="${escape(appUrl())}" style="display:inline-block;background:#5B21B6;color:#fff;text-decoration:none;font-weight:700;padding:13px 26px;border-radius:999px;">Open AQUENORA</a></p>
${o.closing.map((t) => p(t)).join("")}
<p style="font-size:13px;line-height:1.5;color:#6b645a;margin:16px 0 0;">Warm regards,<br>The AQUENORA Support Team<br><a href="mailto:${escape(supportEmail())}" style="color:#5B21B6;">${escape(supportEmail())}</a></p>
</div></div></body></html>`
  const strip = (t: string) => t.replace(/<[^>]+>/g, "")
  const text = [o.title, "", ...o.intro.map(strip), "", ...o.sections.flatMap(([h, items]) => [h, ...items.map((i) => (items.length > 1 ? `- ${strip(i)}` : strip(i))), ""]),
    "Set it up in 2 minutes", ...o.steps.map((s, i) => `${i + 1}. ${strip(s)}`), "", `Open AQUENORA: ${appUrl()}`, "", ...o.closing.map(strip), "", "Warm regards,", "The AQUENORA Support Team", supportEmail()].join("\n")
  return { html, text }
}

export const NEWS: News[] = [
  {
    id: "rate-card",
    title: "Rate card and package photos",
    summary: "Service providers can show their rate card and photos on each package, and clients book straight from them.",
    audience: "service providers",
    for: (s) => s.bookings || s.category === SERVICES,
    push: { title: "New: your rate card on your store 📸", body: "Show your price list and photos of your work. Clients can book straight from them.", tab: "home" },
    email: (shopName) => {
      const { html, text } = layout({
        title: "Show your rate card. Let clients book from it 📸",
        intro: [
          "Hi there,",
          `We've just added something many of you asked for: you can now <b>show your rate card and photos of your work</b> on ${escape(shopName)}'s AQUENORA store, and clients can <b>book straight from them</b>.`,
        ],
        sections: [
          ["📋 Your rate card, on your store", ["Upload your price list (a picture or a screenshot of your rate card). It appears at the top of your store and booking page. Clients tap it to see it full screen, then tap <b>Book an appointment</b>."]],
          ["📸 Photos on every package", ["Add up to <b>5 photos to each service or package</b>: samples of your work, before-and-afters, or that package's own price list. Photos aren't cropped, so tall rate cards stay readable."]],
          ["🛍️ Your packages on your store page", ["Your packages now show on your store as cards with a photo, price, how long it takes and a <b>Book</b> button. Clients tap <b>Book</b>, the booking page opens with that package chosen, they pick a time and pay a deposit or in full. Done."]],
          ["Perfect for", [
            "📷 <b>Photographers</b>: studio portraits, birthday shoots, pre-wedding, wedding coverage",
            "💄 <b>Makeup artists</b>: soft glam, bridal, owambe, gele tying, classes",
            "💇🏾‍♀️ <b>Hair stylists and braiders</b>: each style with photos of your finished work",
            "💅🏾 <b>Nail techs, lash artists, spas, cleaners</b>: any business where clients want to see before they book",
          ]],
          ["💡 Tips for photos that get bookings", [
            "Use bright, clear photos taken in daylight.",
            "Put your <b>best</b> photo first: it's the one clients see on your store.",
            "Keep your rate card simple: package name, what's included, price.",
            "Add an <b>Express delivery</b> or <b>Extra photos</b> add-on so clients can upgrade when they book.",
          ]],
        ],
        steps: [
          "Open the AQUENORA app. If you don't see the new options, wait about 20 seconds, then close the app fully and open it again.",
          "Go to <b>Business → Rate card</b> and upload your price list (up to 3 pictures).",
          "Go to <b>Business → Services</b>, open each service and add photos under <b>Photos</b>.",
          "Share your store link (<b>Business → Share my store</b>) on Instagram, WhatsApp and TikTok.",
        ],
        closing: [
          "<b>Not taking payments yet?</b> Verify your business (<b>Settings → Verify your business</b>) so clients can pay a deposit when they book. Fewer no-shows!",
          "<b>Want us to set it up for you? It's free.</b> Reply with your rate card and a few photos for each package, and our team will add everything for you.",
          "Here's to a fully booked season! 🎉",
        ],
      })
      return { subject: "New: show your rate card and let clients book from it 📸", text, html, reply_to: supportEmail() }
    },
  },
  {
    id: "photo-products",
    title: "Add a product from a photo",
    summary: "Sellers snap a photo of a product and AQUENORA suggests its name, description and category for them to check.",
    audience: "sellers",
    // Everyone who sells products (service-only shops have no products to add).
    for: (s) => s.category !== SERVICES,
    push: { title: "New: add a product from a photo 📷", body: "Snap your product and we'll suggest the name, description and category. You check, add a price, done.", tab: "products" },
    email: (shopName) => {
      const { html, text } = layout({
        title: "Add a product from a photo 📷",
        intro: [
          "Hi there,",
          `Adding products to ${escape(shopName)} just got quicker. Take a photo of a product, and AQUENORA <b>writes the name, description and category for you</b>. You check it, add your price, and it's on your store.`,
        ],
        sections: [
          ["How it works", [
            "On the <b>Products</b> page, tap <b>Start from a photo</b>.",
            "Take a photo of your product, or choose one from your phone.",
            "In a few seconds the form fills in: <b>name, description, category and type</b>. Your photo becomes the product's main photo.",
            "Change anything you like, add the price and tap <b>Add</b>.",
          ]],
          ["You stay in charge", ["Nothing goes on your store until you tap <b>Add</b>. The suggestions are a starting point: you know your product best, so check the details, especially colours, sizes and materials. Prices are always yours to set."]],
          ["💡 Tips for the best suggestions", [
            "One product per photo, filling most of the picture.",
            "Bright daylight and a plain background.",
            "If the label or brand is part of the product, make sure it's clear in the photo.",
            "Not quite right? Tap <b>Try again</b>, or just edit the words.",
          ]],
        ],
        steps: [
          "Open the AQUENORA app. If you don't see <b>Start from a photo</b>, wait about 20 seconds, then close the app fully and open it again.",
          "Go to <b>Products</b> and tap <b>Start from a photo</b>.",
          "Check the suggestion, add your price and tap <b>Add</b>.",
        ],
        closing: [
          "Got a lot of products to add? This is the fastest way to fill your store.",
          "Questions? Just reply to this email and our team will help.",
        ],
      })
      return { subject: "New: add a product from a photo 📷", text, html, reply_to: supportEmail() }
    },
  },
]

type Sent = { step: string; at: string }
const step = (id: string) => `news:${id}`

async function audienceOf(container: MedusaContainer, news: News) {
  const { sellers: rows } = await ownerSellers(container, "", "all", 100000)
  const targets = rows.filter((s) => !s.suspended_at && s.email && news.for(s))
  const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)
  const full = targets.length ? await sellers.listSellers({ id: targets.map((t) => t.id) }, { select: ["id", "nudges"], take: targets.length }) : []
  const history = new Map(full.map((x) => [x.id, ((x as { nudges?: { sent?: Sent[] } | null }).nudges?.sent ?? []) as Sent[]]))
  return { targets, history }
}

/** The announcements, with how many sellers would get each and how many already have. */
export async function listNews(container: MedusaContainer) {
  return Promise.all(NEWS.map(async (n) => {
    const { targets, history } = await audienceOf(container, n)
    const done = targets.filter((s) => (history.get(s.id) ?? []).some((h) => h.step === step(n.id))).length
    const preview = n.email("Your shop")
    return { id: n.id, title: n.title, summary: n.summary, audience: n.audience, subject: preview.subject, eligible: targets.length, sent: done, waiting: targets.length - done }
  }))
}

/** Sends one announcement to everyone in its audience who hasn't had it ("test": only to AQUENORA's own inbox). */
export async function sendNews(container: MedusaContainer, id: string, test = false) {
  const news = NEWS.find((n) => n.id === id)
  if (!news) return null
  const notifications = container.resolve(Modules.NOTIFICATION)
  if (test) {
    await notifications.createNotifications({ to: adminAlertEmail(), channel: "email", template: "aquenora-news", data: news.email("Your shop") })
    return { sent: 1, skipped: 0, matched: 1, test: true }
  }
  const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)
  const { targets, history } = await audienceOf(container, news)
  let sent = 0
  let skipped = 0
  for (const s of targets) {
    const past = history.get(s.id) ?? []
    if (past.some((h) => h.step === step(news.id))) { skipped++; continue }
    try {
      await notifications.createNotifications({ to: s.email, channel: "email", template: "aquenora-news", data: news.email(s.name) })
      await sellers.updateSellers({ id: s.id, nudges: { sent: [...past, { step: step(news.id), at: new Date().toISOString() }].slice(-20) } })
      await pushToSeller(container, s.id, news.push).catch(() => undefined)
      sent++
    } catch (e) {
      container.resolve(ContainerRegistrationKeys.LOGGER).warn(`News ${news.id} to ${s.id} failed: ${e instanceof Error ? e.message : e}`)
    }
  }
  return { sent, skipped, matched: targets.length, test: false }
}

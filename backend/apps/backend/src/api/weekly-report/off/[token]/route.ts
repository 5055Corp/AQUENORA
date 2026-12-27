import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { SELLER_MODULE } from "../../../../modules/seller"
import type SellerModuleService from "../../../../modules/seller/service"
import { readOffToken } from "../../../../lib/weekly-report"

// Public: the "Turn off weekly reports" link in the weekly email. GET shows a button (so email
// scanners that open links don't turn it off by accident); POST turns it off, including the
// one-click POST that Gmail and Outlook send from their own "Unsubscribe" button.

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

function page(title: string, body: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escape(title)}</title></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f6f3ee;font-family:Arial,Helvetica,sans-serif;color:#1c1a17;">
<main style="max-width:420px;padding:32px 20px;text-align:center;"><div style="font-weight:bold;letter-spacing:0.08em;">AQUENORA</div><div style="font-size:12px;font-style:italic;color:#7a7368;margin:4px 0 18px;">Illuminating possibilities. Connecting the world.</div>${body}</main></body></html>`
}

const button = (label: string, on: boolean) =>
  `<form method="post">${on ? `<input type="hidden" name="on" value="1">` : ""}<button type="submit" style="margin-top:8px;border:none;border-radius:999px;background:#1c1a17;color:#fff;font-weight:bold;font-size:15px;padding:14px 24px;cursor:pointer;">${label}</button></form>`

async function findSeller(req: MedusaRequest) {
  const id = readOffToken(String(req.params.token ?? ""))
  if (!id) return null
  const sellers: SellerModuleService = req.scope.resolve(SELLER_MODULE)
  const [seller] = await sellers.listSellers({ id }, { take: 1 })
  return seller ? { seller: seller as unknown as { id: string; name: string; weekly_report_off: boolean }, sellers } : null
}

function notFound(res: MedusaResponse) {
  res.status(404).type("html").send(page("Link not found", `<h1 style="font-size:22px;">This link isn't valid</h1><p style="color:#5b554c;line-height:1.5;">It may have been copied incompletely. You can also turn weekly reports off in the AQUENORA app: Business, then Settings.</p>`))
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const found = await findSeller(req)
  if (!found) return notFound(res)
  const shop = escape(found.seller.name)
  if (found.seller.weekly_report_off) {
    return res.type("html").send(page("Weekly reports are off", `<h1 style="font-size:22px;">Weekly reports are off</h1><p style="color:#5b554c;line-height:1.5;">You won't get the Monday email about ${shop}.</p>${button("Turn them back on", true)}`))
  }
  res.type("html").send(page("Turn off weekly reports", `<h1 style="font-size:22px;">Stop the weekly report for ${shop}?</h1><p style="color:#5b554c;line-height:1.5;">You'll still get emails about orders, bookings and your account.</p>${button("Turn off weekly reports", false)}`))
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const found = await findSeller(req)
  if (!found) return notFound(res)
  const on = String((req.body as { on?: unknown } | undefined)?.on ?? "") === "1"
  await found.sellers.updateSellers({ id: found.seller.id, weekly_report_off: !on } as never)
  const shop = escape(found.seller.name)
  res.type("html").send(
    on
      ? page("Weekly reports are on", `<h1 style="font-size:22px;">Weekly reports are back on</h1><p style="color:#5b554c;line-height:1.5;">You'll get the next one about ${shop} on Monday morning.</p>`)
      : page("Weekly reports are off", `<h1 style="font-size:22px;">Weekly reports are off</h1><p style="color:#5b554c;line-height:1.5;">You won't get the Monday email about ${shop} any more. You can turn it back on in the app: Business, then Settings.</p>`)
  )
}

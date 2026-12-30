import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { supportEmail } from "../../../../../lib/account-email"
import { FOOD_CATEGORY, foodSettingsOf } from "../../../../../lib/food-orders"
import { ordersFrom } from "../../../../../lib/order-email"
import { pushToSeller } from "../../../../../lib/push"
import { SELLER_MODULE } from "../../../../../modules/seller"
import type SellerModuleService from "../../../../../modules/seller/service"
import type { CateringRequestBody } from "../../../../sellers/validators"

// A few requests per hour per address, so the form can't be used to flood a seller.
const recent = new Map<string, number[]>()
const tooMany = (key: string, now = Date.now()) => {
  const list = (recent.get(key) ?? []).filter((t) => now - t < 3600_000)
  list.push(now)
  recent.set(key, list)
  return list.length > 5
}

/** POST /store/sellers/:handle/catering: a customer asks a food shop for a catering quote. */
export async function POST(req: MedusaRequest<CateringRequestBody>, res: MedusaResponse) {
  const b = req.validatedBody
  if (tooMany(`${req.ip}:${b.email.toLowerCase()}`)) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "You've sent a few requests already. Please wait a little and try again.")
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "seller", fields: ["id", "name", "email", "category", "suspended_at", "food_orders"], filters: { handle: req.params.handle } })
  const seller = data[0] as unknown as { id: string; name: string; email: string; category: string; suspended_at: string | null; food_orders: unknown } | undefined
  if (!seller || seller.suspended_at || seller.category !== FOOD_CATEGORY || !foodSettingsOf(seller.food_orders).catering) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "This shop doesn't take catering requests.")
  }
  const request = await req.scope.resolve<SellerModuleService>(SELLER_MODULE).createCateringRequests({ seller_id: seller.id, ...b, email: b.email.toLowerCase(), budget: b.budget || null, address: b.address || null })
  const lines = [
    `${b.name} would like a catering quote.`,
    ``,
    `Occasion: ${b.occasion}`,
    `When: ${b.event_date}`,
    `Guests: ${b.guests}`,
    `Food: ${b.menu}`,
    b.budget ? `Budget: ${b.budget}` : "",
    b.service === "delivery" ? `Deliver and set up at: ${b.address ?? ""}` : "They'll collect.",
    ``,
    `Reply to this email or call ${b.phone} with your price.`,
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "")
  try {
    await req.scope.resolve(Modules.NOTIFICATION).createNotifications({
      to: seller.email,
      channel: "email",
      template: "aquenora-catering",
      from: ordersFrom(),
      data: { subject: `Catering request: ${b.occasion}, ${b.guests} guests`, text: lines.join("\n"), html: `<pre style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;white-space:pre-wrap">${lines.join("\n").replace(/[&<>]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[ch]!)}</pre>`, reply_to: b.email || supportEmail() },
    })
  } catch (e) {
    req.scope.resolve(ContainerRegistrationKeys.LOGGER).warn(`Catering email failed for ${seller.id}: ${(e as Error).message}`)
  }
  await pushToSeller(req.scope, seller.id, { title: `Catering request: ${b.guests} guests 🍲`, body: `${b.name.split(/\s+/)[0]}, ${b.occasion} on ${b.event_date}. Reply with your price.`.slice(0, 180), tab: "orders" }).catch(() => undefined)
  res.status(201).json({ id: request.id })
}

import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { SELLER_MODULE } from "../../../../modules/seller"
import type SellerModuleService from "../../../../modules/seller/service"
import { inviteUrl, staffInviteEmail } from "../../../../lib/staff"

const view = (m: { id: string; email: string; name: string; status: string; joined_at: Date | null; created_at: Date }) => ({
  id: m.id, email: m.email, name: m.name, status: m.status, joined_at: m.joined_at, invited_at: m.created_at,
})

/** GET /sellers/me/staff: the shop's team (owner only). */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const team = await sellers.listSellerStaffs({ seller_id: req.auth_context.actor_id, status: ["invited", "active"] } as never, { order: { created_at: "ASC" }, take: 50 })
  res.json({ staff: team.map((m) => view(m as never)) })
}

const InviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(200),
  name: z.string().trim().min(2, "Enter their name").max(80),
})

/** POST /sellers/me/staff { email, name }: invite someone to the team (they get an email). */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const parsed = InviteSchema.safeParse(req.body)
  if (!parsed.success) throw new MedusaError(MedusaError.Types.INVALID_DATA, parsed.error.issues[0]?.message ?? "Check the details.")
  const { email, name } = parsed.data
  const sellers = req.scope.resolve<SellerModuleService>(SELLER_MODULE)
  const shop = await sellers.retrieveSeller(req.auth_context.actor_id, { select: ["id", "name", "email"] })
  if (shop.email.toLowerCase() === email) throw new MedusaError(MedusaError.Types.INVALID_DATA, "That's your own email. Invite your team member's email.")
  const team = await sellers.listSellerStaffs({ seller_id: shop.id, status: ["invited", "active"] } as never, { take: 50 })
  if (team.length >= 10) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "A shop can have up to 10 team members.")
  const existing = team.find((m) => m.email === email)
  const member = existing ?? (await sellers.createSellerStaffs({ seller_id: shop.id, email, name, status: "invited" }))
  if (existing?.status === "active") throw new MedusaError(MedusaError.Types.INVALID_DATA, `${existing.name} is already on your team.`)
  // (Re)send the invite.
  await req.scope.resolve(Modules.NOTIFICATION).createNotifications({
    to: email, channel: "email", template: "aquenora-staff-invite",
    data: staffInviteEmail({ name, shopName: shop.name, url: inviteUrl(member.id) }),
  })
  res.json({ staff: view(member as never) })
}

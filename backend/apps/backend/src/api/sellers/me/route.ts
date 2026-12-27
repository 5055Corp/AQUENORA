import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { removeCustomHostname } from "../../../lib/cloudflare"
import { LIVE_ORIGINS } from "../../../lib/shipbubble"
import { homeCountry } from "../../../modules/seller/shipping"
import { deleteSellerAccountWorkflow } from "../../../workflows/delete-seller-account"
import { updateSellerWorkflow } from "../../../workflows/update-seller"
import { SELLER_FIELDS } from "../fields"
import { SELLER_MODULE } from "../../../modules/seller"
import type SellerModuleService from "../../../modules/seller/service"
import type { UpdateSellerBody } from "../validators"

/** GET /sellers/me: the signed-in seller's store details. */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph(
    {
      entity: "seller",
      fields: SELLER_FIELDS,
      filters: { id: req.auth_context.actor_id },
    },
    { throwIfKeyNotFound: true }
  )
  // Team logins: who's signed in (null = the owner).
  const staffId = (req.auth_context.app_metadata as { staff_id?: string } | undefined)?.staff_id
  const [member] = staffId ? await req.scope.resolve<SellerModuleService>(SELLER_MODULE).listSellerStaffs({ id: staffId }, { take: 1, select: ["id", "name"] }) : []
  res.json({ seller: data[0], staff: member ? { id: member.id, name: member.name } : null })
}

/** POST /sellers/me: update shop details, onboarding progress or store design. */
export async function POST(req: AuthenticatedMedusaRequest<UpdateSellerBody>, res: MedusaResponse) {
  const changes: Record<string, unknown> = { ...req.validatedBody }
  if (req.validatedBody.booking_settings) {
    // Keep the private calendar link (it isn't part of what the app sends).
    const current = (await req.scope.resolve<SellerModuleService>(SELLER_MODULE).retrieveSeller(req.auth_context.actor_id)) as unknown as { booking_settings?: { calendar_key?: string } | null }
    const key = current.booking_settings?.calendar_key
    changes.booking_settings = { ...req.validatedBody.booking_settings, ...(key ? { calendar_key: key } : {}) }
  }
  if (req.validatedBody.shipping?.live?.enabled) {
    // Live courier prices pick parcels up in Nigeria, and are paid with the order online.
    const current = (await req.scope.resolve<SellerModuleService>(SELLER_MODULE).retrieveSeller(req.auth_context.actor_id)) as unknown as { country_code: string }
    if (!LIVE_ORIGINS.has(homeCountry({ country_code: current.country_code, shipping: req.validatedBody.shipping }) ?? "")) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Live courier prices are only for shops that ship from Nigeria for now.")
    }
  }
  await updateSellerWorkflow(req.scope).run({
    input: { id: req.auth_context.actor_id, data: changes },
  })

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "seller",
    fields: SELLER_FIELDS,
    filters: { id: req.auth_context.actor_id },
  })
  res.json({ seller: data[0] })
}

/**
 * DELETE /sellers/me: delete the seller's account and take the store offline for good
 * (app: Settings → Delete account). Order and payment records are kept, as the law requires.
 */
export async function DELETE(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph(
    { entity: "seller", fields: ["id", "custom_domain"], filters: { id: req.auth_context.actor_id } },
    { throwIfKeyNotFound: true }
  )
  const domain = data[0]?.custom_domain
  if (domain) {
    await removeCustomHostname(domain).catch((e) =>
      req.scope.resolve(ContainerRegistrationKeys.LOGGER).error(`Cloudflare remove ${domain}: ${(e as Error).message}`)
    )
  }
  await deleteSellerAccountWorkflow(req.scope).run({
    input: { seller_id: req.auth_context.actor_id, auth_identity_id: req.auth_context.auth_identity_id },
  })
  res.json({ deleted: true })
}

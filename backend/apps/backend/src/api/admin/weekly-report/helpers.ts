import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../../../modules/seller"
import type SellerModuleService from "../../../modules/seller/service"
import { dayOf } from "../../../lib/visits"
import { reportWeek } from "../../../lib/weekly-report"

/** The shop to preview: by web address (handle) or id, or else last week's most visited shop. */
export async function pickShop(container: MedusaContainer, shop?: unknown): Promise<string> {
  const sellers = container.resolve<SellerModuleService>(SELLER_MODULE)
  const v = String(shop ?? "").trim().toLowerCase().replace(/\.aquenora\.com$/, "")
  if (v) {
    const [s] = await sellers.listSellers(v.startsWith("sel_") ? { id: v } : { handle: v }, { take: 1, select: ["id"] })
    if (!s) throw new MedusaError(MedusaError.Types.NOT_FOUND, `No shop called "${v}".`)
    return s.id
  }
  const week = reportWeek()
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const rows = await pg.raw(
    `select v."seller_id" from "store_visit" v join "seller" s on s."id" = v."seller_id" and s."deleted_at" is null
     where v."day" >= ? and v."day" < ? group by v."seller_id" order by sum(v."count") desc limit 1`,
    [dayOf(week.start), dayOf(week.end)]
  )
  const id = rows.rows?.[0]?.seller_id as string | undefined
  if (id) return id
  const [any] = await sellers.listSellers({}, { take: 1, select: ["id"], order: { created_at: "DESC" } })
  if (!any) throw new MedusaError(MedusaError.Types.NOT_FOUND, "There are no shops yet.")
  return any.id
}

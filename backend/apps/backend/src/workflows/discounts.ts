import { MedusaError } from "@medusajs/framework/utils"
import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { normalizeCode, type DiscountRow } from "../lib/discounts"
import { SELLER_MODULE } from "../modules/seller"
import type SellerModuleService from "../modules/seller/service"

const service = (container: { resolve: <T>(k: string) => T }) => container.resolve<SellerModuleService>(SELLER_MODULE)

export type DiscountFields = {
  code: string
  kind: "percent" | "amount"
  value: number
  applies_to: "all" | "chosen"
  item_ids?: string[] | null
  ends_at?: string | null
  min_order?: number | null
  once_per_customer?: boolean
  max_uses?: number | null
  active?: boolean
}

const clean = (f: Partial<DiscountFields>) => ({
  ...f,
  ...(f.code !== undefined ? { code: normalizeCode(f.code) } : {}),
  ...(f.ends_at !== undefined ? { ends_at: f.ends_at ? new Date(f.ends_at) : null } : {}),
  ...(f.applies_to === "all" ? { item_ids: null } : {}),
})

async function codeTaken(container: { resolve: <T>(k: string) => T }, seller_id: string, code: string, except?: string) {
  const [other] = await service(container).listDiscountCodes({ seller_id, code }, { take: 1 })
  if (other && other.id !== except) throw new MedusaError(MedusaError.Types.DUPLICATE_ERROR, `You already have a code called ${code}.`)
}

const createDiscountStep = createStep(
  "create-discount-code",
  async (input: { seller_id: string; fields: DiscountFields }, { container }) => {
    const data = clean(input.fields)
    await codeTaken(container, input.seller_id, data.code!)
    const made = await service(container).createDiscountCodes({ ...data, seller_id: input.seller_id } as never)
    return new StepResponse(made as unknown as DiscountRow, made.id)
  },
  async (id, { container }) => {
    if (id) await service(container).deleteDiscountCodes(id)
  }
)

export const createDiscountWorkflow = createWorkflow("create-discount-code", function (input: { seller_id: string; fields: DiscountFields }) {
  return new WorkflowResponse(createDiscountStep(input))
})

const ownCode = async (container: { resolve: <T>(k: string) => T }, seller_id: string, id: string) => {
  const [d] = await service(container).listDiscountCodes({ id, seller_id }, { take: 1 })
  if (!d) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Discount code not found.")
  return d as unknown as DiscountRow
}

const updateDiscountStep = createStep(
  "update-discount-code",
  async (input: { seller_id: string; id: string; fields: Partial<DiscountFields> }, { container }) => {
    const before = await ownCode(container, input.seller_id, input.id)
    const data = clean(input.fields)
    if (data.code && data.code !== before.code) await codeTaken(container, input.seller_id, data.code, before.id)
    if ((data.applies_to ?? before.applies_to) === "chosen" && !((data.item_ids ?? before.item_ids) ?? []).length) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose at least one product or service.")
    }
    const updated = await service(container).updateDiscountCodes({ id: before.id, ...data } as never)
    const { created_at: _c, ...prev } = before
    return new StepResponse(updated as unknown as DiscountRow, prev)
  },
  async (prev, { container }) => {
    if (prev) await service(container).updateDiscountCodes(prev as never)
  }
)

export const updateDiscountWorkflow = createWorkflow("update-discount-code", function (input: { seller_id: string; id: string; fields: Partial<DiscountFields> }) {
  return new WorkflowResponse(updateDiscountStep(input))
})

const deleteDiscountStep = createStep(
  "delete-discount-code",
  async (input: { seller_id: string; id: string }, { container }) => {
    const d = await ownCode(container, input.seller_id, input.id)
    await service(container).softDeleteDiscountCodes(d.id)
    return new StepResponse(d.id, d.id)
  },
  async (id, { container }) => {
    if (id) await service(container).restoreDiscountCodes(id)
  }
)

export const deleteDiscountWorkflow = createWorkflow("delete-discount-code", function (input: { seller_id: string; id: string }) {
  return new WorkflowResponse(deleteDiscountStep(input))
})

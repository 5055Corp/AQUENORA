import { Modules } from "@medusajs/framework/utils"
import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

/** Counts one download of a file in the order (metadata.downloads[fileId]). */
const countDownloadStep = createStep(
  "count-download",
  async (input: { order_id: string; file_id: string }, { container }) => {
    const orders = container.resolve(Modules.ORDER)
    const o = await orders.retrieveOrder(input.order_id, { select: ["id", "metadata"] })
    const before = (o.metadata ?? {}) as Record<string, unknown>
    const used = { ...((before.downloads as Record<string, number> | undefined) ?? {}) }
    used[input.file_id] = (used[input.file_id] ?? 0) + 1
    await orders.updateOrders(o.id, { metadata: { ...before, downloads: used } })
    return new StepResponse(used[input.file_id], { id: o.id, metadata: before })
  },
  async (prev, { container }) => {
    if (prev) await container.resolve(Modules.ORDER).updateOrders(prev.id, { metadata: prev.metadata })
  }
)

export const countDownloadWorkflow = createWorkflow("count-download", function (input: { order_id: string; file_id: string }) {
  return new WorkflowResponse(countDownloadStep(input))
})

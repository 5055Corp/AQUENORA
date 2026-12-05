import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { orderDownloads, safeFileName } from "../../../lib/downloads"
import { orderIdFromToken } from "../../../lib/order-tracking"
import { countDownloadWorkflow } from "../../../workflows/downloads"

/**
 * GET /downloads/:token?file=<id> (outside /store, so it works as a plain link from emails and the order page)
 * Sends one of the order's files (the buyer's private order link). Up to 5 downloads per file,
 * for 30 days. The file is streamed through AQUENORA, so it never has a public address.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const id = orderIdFromToken(String(req.params.token ?? ""))
  if (!id) throw new MedusaError(MedusaError.Types.NOT_FOUND, "We couldn't find that order. Check the link in your email.")
  const fileId = String(req.query.file ?? "")
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "order", fields: ["id", "created_at", "status", "metadata", "items.title", "items.metadata"], filters: { id } })
  const o = data[0] as unknown as Parameters<typeof orderDownloads>[0] & { id: string } | undefined
  if (!o) throw new MedusaError(MedusaError.Types.NOT_FOUND, "We couldn't find that order.")
  const d = orderDownloads(o)
  const file = d.files.find((f) => f.id === fileId)
  if (!file) throw new MedusaError(MedusaError.Types.NOT_FOUND, "That file isn't part of this order.")
  if (d.expired) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This download link has expired. Reply to your order email and the shop can help.")
  if (file.left <= 0) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "You've downloaded this file the most times allowed. Reply to your order email if you need it again.")
  await countDownloadWorkflow(req.scope).run({ input: { order_id: o.id, file_id: file.id } })
  const files = req.scope.resolve(Modules.FILE) as unknown as { getDownloadStream: (id: string) => Promise<NodeJS.ReadableStream> }
  const stream = await files.getDownloadStream(file.id)
  res.setHeader("Content-Type", file.mime || "application/octet-stream")
  res.setHeader("Content-Disposition", `attachment; filename="${safeFileName(file.name)}"; filename*=UTF-8''${encodeURIComponent(file.name)}`)
  if (file.size) res.setHeader("Content-Length", String(file.size))
  res.setHeader("Cache-Control", "private, no-store")
  stream.on("error", () => res.destroy())
  stream.pipe(res)
}

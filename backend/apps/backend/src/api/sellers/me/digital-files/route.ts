import crypto from "node:crypto"
import { PassThrough, Transform } from "node:stream"
import { pipeline } from "node:stream/promises"
import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { checkFileName, MAX_FILE_BYTES, safeFileName } from "../../../../lib/downloads"

/**
 * POST /sellers/me/digital-files  (the file itself as the body; headers: x-file-name, content-type)
 * Saves a file for a digital product PRIVATELY (never a public link) and returns its id. Buyers
 * only get it through their paid order's page. Streamed, so big files don't fill the server's memory.
 */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const original = decodeURIComponent(String(req.headers["x-file-name"] ?? "")).trim()
  if (!original) throw new MedusaError(MedusaError.Types.INVALID_DATA, "The file has no name.")
  checkFileName(original)
  const declared = Number(req.headers["content-length"] ?? 0)
  if (declared > MAX_FILE_BYTES) throw new MedusaError(MedusaError.Types.INVALID_DATA, "That file is too big. The largest is 200 MB.")
  const mime = String(req.headers["content-type"] ?? "application/octet-stream").split(";")[0].trim().slice(0, 120) || "application/octet-stream"
  const name = safeFileName(original)
  // A long random part makes the stored name impossible to guess.
  const filename = `digital-${crypto.randomBytes(16).toString("hex")}-${name}`

  const files = req.scope.resolve(Modules.FILE) as unknown as {
    getUploadStream: (d: { filename: string; mimeType: string; access: "private" | "public" }) => Promise<{ writeStream: NodeJS.WritableStream; promise: Promise<{ key: string }>; fileKey: string }>
    deleteFiles: (ids: string[]) => Promise<void>
  }
  const { writeStream, promise, fileKey } = await files.getUploadStream({ filename, mimeType: mime, access: "private" })
  let size = 0
  const counter = new Transform({
    transform(chunk: Buffer, _enc, done) {
      size += chunk.length
      if (size > MAX_FILE_BYTES) return done(new MedusaError(MedusaError.Types.INVALID_DATA, "That file is too big. The largest is 200 MB."))
      done(null, chunk)
    },
  })
  try {
    await pipeline(req as unknown as NodeJS.ReadableStream, counter, writeStream as unknown as PassThrough)
    const saved = await promise
    if (!size) throw new MedusaError(MedusaError.Types.INVALID_DATA, "That file is empty.")
    res.status(201).json({ file: { id: saved.key ?? fileKey, name: original.slice(0, 150), size, mime } })
  } catch (e) {
    await files.deleteFiles([fileKey]).catch(() => undefined)
    throw e
  }
}

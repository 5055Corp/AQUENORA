// Digital products: what a paid order's buyer can download, and the limits.
import { MedusaError } from "@medusajs/framework/utils"
import type { Digital } from "./product-options"
import { trackToken } from "./order-tracking"
import { publicApiUrl } from "./campaign-email"

/** Each file can be downloaded this many times, for this many days after the order. */
export const DOWNLOADS_PER_FILE = 5
export const DOWNLOAD_DAYS = 30
/** Largest file a seller can upload. */
export const MAX_FILE_BYTES = 200 * 1024 * 1024

/** File types that could harm a buyer's device are refused. */
const BLOCKED = /\.(exe|msi|bat|cmd|com|scr|pif|vbs|vbe|js|jse|ws|wsf|ps1|sh|bash|apk|app|dmg|pkg|jar|html?|svg|php|py|rb|pl|dll|so|reg|lnk|iso|img)$/i

/** A safe file name ("My Course Vol.1.pdf" -> "My-Course-Vol.1.pdf"). */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file"
  const clean = base.normalize("NFKD").replace(/[^\w.\- ]+/g, "").trim().replace(/\s+/g, "-").replace(/^\.+/, "").slice(-120)
  return clean || "file"
}
export function checkFileName(name: string) {
  if (BLOCKED.test(name)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "That type of file can't be sold here. Use a PDF, ebook, audio, video, image or ZIP file.")
}

type OrderItem = { title: string; metadata?: Record<string, unknown> | null }

/** The files and links in an order (from what was bought), with downloads left per file. */
export function orderDownloads(o: { created_at: string | Date; status: string; metadata: Record<string, unknown> | null; items?: (OrderItem | null)[] | null }) {
  const used = (o.metadata?.downloads as Record<string, number> | undefined) ?? {}
  const expires = new Date(new Date(o.created_at).getTime() + DOWNLOAD_DAYS * 86400000)
  const files: { id: string; name: string; size: number; mime: string; item: string; left: number }[] = []
  const links: { item: string; url: string }[] = []
  for (const i of o.items ?? []) {
    const d = i?.metadata?.digital as Digital | undefined
    if (!i || !d) continue
    for (const f of d.files ?? []) files.push({ id: f.id, name: f.name, size: f.size, mime: f.mime, item: i.title, left: Math.max(0, DOWNLOADS_PER_FILE - (used[f.id] ?? 0)) })
    if (d.link) links.push({ item: i.title, url: d.link })
  }
  return { files, links, expires_at: expires.toISOString(), expired: Date.now() > expires.getTime() || o.status === "canceled" }
}

/** A file's download address (works as a plain link: the order's private token is in it). */
export const downloadUrl = (orderId: string, fileId: string) => `${publicApiUrl()}/downloads/${encodeURIComponent(trackToken(orderId))}?file=${encodeURIComponent(fileId)}`

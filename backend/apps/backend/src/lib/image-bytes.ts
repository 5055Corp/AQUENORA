// Checks an uploaded picture really is the type it claims (by its first bytes).
export type ImageMime = "image/webp" | "image/jpeg" | "image/png"
export const IMAGE_EXT: Record<ImageMime, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" }

export function looksLikeImage(buf: Buffer, mime: ImageMime): boolean {
  switch (mime) {
    case "image/png":
      return buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    case "image/jpeg":
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
    case "image/webp":
      return buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP"
  }
}

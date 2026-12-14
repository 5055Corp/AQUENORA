/**
 * A link token with its signature changed, so it must be refused. Always different from the
 * original (replacing the end with "xx" wasn't when the signature already ended in "xx").
 */
export function tamper(token: string): string {
  const last = token.slice(-1)
  return token.slice(0, -1) + (last === "A" ? "B" : "A")
}

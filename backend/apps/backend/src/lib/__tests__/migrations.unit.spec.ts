import fs from "node:fs"
import path from "node:path"

// All modules share one table of migrations that already ran, keyed by name: two modules with a
// migration of the same name means the second one silently never runs (this broke photo suggestions).
describe("migrations", () => {
  it("have a different name in every module", () => {
    const modules = path.join(__dirname, "..", "..", "modules")
    const seen = new Map<string, string>()
    const dupes: string[] = []
    for (const mod of fs.readdirSync(modules)) {
      const dir = path.join(modules, mod, "migrations")
      if (!fs.existsSync(dir)) continue
      for (const f of fs.readdirSync(dir).filter((n) => /^Migration.*\.ts$/.test(n))) {
        if (seen.has(f)) dupes.push(`${f} (${seen.get(f)} and ${mod})`)
        seen.set(f, mod)
      }
    }
    expect(dupes).toEqual([])
  })
})

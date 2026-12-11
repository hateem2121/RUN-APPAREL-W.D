import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/*
 * ⚠️ NO 3D CODE IN A PAGE'S OWN SCRIPT, AND THIS IS HOW THE TESTS SEE IT. The buyer pages keep
 * model-viewer's loader out of the page until the first movement because `HeroGarment` reaches
 * `LiveGarment` only through `lazy(() => import(…))`. A STATIC import of `LiveGarment.tsx` (or of
 * model-viewer) anywhere a page imports would put that code in the page's script and start it on
 * scroll, which is the failure the buyer pages were built against (HeroGarment.tsx: Lighthouse 100
 * against 67). This walks every relative static import from a route, as the bundler would;
 * `import()` is not followed. Shared by `GuideLiveGarment.test.ts` (the guides, 10 Dec 2026) and
 * `CaseStudyLiveGarment.test.ts` (the case studies, 11 Dec 2026). Test-only: no page imports it.
 */

/** `apps/cms/src`, which every path below is written against. */
export const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

/** What no page may reach statically: the live garment and model-viewer itself. */
export const FORBIDDEN_3D = [join(SRC, 'components/site/LiveGarment.tsx'), '@google/model-viewer']

/** The modules a file imports statically: `import … from`, `import '…'`, `export … from`. */
export function staticImports(source: string): string[] {
  const found: string[] = []
  const patterns = [
    /^import\s+(?!type\s)[^'"]*?\bfrom\s*['"]([^'"]+)['"]/gm,
    /^import\s*['"]([^'"]+)['"]/gm,
    /^export\s+(?!type\s)[^'";]*?\bfrom\s*['"]([^'"]+)['"]/gm,
  ]
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) if (match[1]) found.push(match[1])
  }
  return found
}

function resolveFile(from: string, specifier: string): string | null {
  const base = resolve(dirname(from), specifier)
  const candidates = ['', '.ts', '.tsx', '.mjs', '.js', '/index.ts', '/index.tsx']
  for (const ending of candidates) {
    const candidate = `${base}${ending}`
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  }
  return null
}

/** Every forbidden module a file reaches through static imports, with the path that reached it. */
export function reachesForbidden(
  entry: string,
  read = (file: string) => readFileSync(file, 'utf8'),
): string[] {
  const seen = new Set<string>()
  const hits: string[] = []
  const walk = (file: string, trail: string[]) => {
    if (seen.has(file)) return
    seen.add(file)
    for (const specifier of staticImports(read(file))) {
      if (!specifier.startsWith('.')) {
        if (FORBIDDEN_3D.includes(specifier)) hits.push([...trail, specifier].join(' > '))
        continue
      }
      const next = resolveFile(file, specifier)
      if (!next) continue
      const step = [...trail, next.slice(SRC.length + 1)]
      if (FORBIDDEN_3D.includes(next)) hits.push(step.join(' > '))
      else walk(next, step)
    }
  }
  walk(entry, [entry.slice(SRC.length + 1)])
  return hits
}

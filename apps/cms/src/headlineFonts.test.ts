import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * A no-swap headline must come with its fonts asked for in the <head> (look-and-feel audit,
 * 28 Nov 2026). `hero-guide`, `hero-legal`, `hero-family` and `hero-notfound` draw "Archivo
 * Optional" and "Instrument Serif Optional" (`font-display: optional`); without a preload those
 * fonts arrive after the moment `optional` allows on a first visit and the headline is Arial and
 * Georgia for the whole page (`components/site/HeadlineFonts.tsx` has the measurements).
 *
 * What would fail this: a new page or component that gives its `h1` one of those classes without
 * rendering `<HeadlineFonts>`, or HeadlineFonts preloading a file no optional face uses (a wasted
 * download, or a renamed file the faces no longer name).
 */

const CMS = join(__dirname, '..')
const REPO = join(CMS, '..', '..')
const NO_SWAP = /<h1\b[^>]*?hero-(?:guide|legal|family|notfound|home)/g
const PRELOAD = /<HeadlineFonts\b/g

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return tsxFiles(path)
    return name.endsWith('.tsx') && !name.endsWith('.test.tsx') ? [path] : []
  })
}

/** Per file: how many no-swap headlines it draws, and how many preloads it renders. */
function unpaired(files: { path: string; source: string }[]) {
  return files
    .map(({ path, source }) => ({
      path,
      headlines: source.match(NO_SWAP)?.length ?? 0,
      preloads: source.match(PRELOAD)?.length ?? 0,
    }))
    .filter(({ headlines, preloads }) => headlines > 0 && preloads === 0)
    .map(
      ({ path, headlines, preloads }) =>
        `${path}: ${headlines} headline(s), ${preloads} preload(s)`,
    )
}

/**
 * ⚠️ THE ROOT not-found PAGE IS LEFT OUT, ON PURPOSE (measured 28 Nov 2026). Next renders it into every
 * page as the boundary's fallback, so a preload there was in the head of EVERY page, the home page
 * included: 2 fonts on /, /contact and /products, where nothing draws them. Its headline keeps the
 * no-swap face without a preload, as before (`.hero-notfound` in site.css).
 */
const EXEMPT = new Set([join('src', 'app', 'not-found.tsx')])

const sources = tsxFiles(join(CMS, 'src'))
  .filter((path) => !EXEMPT.has(relative(CMS, path)))
  .map((path) => ({
    path: relative(CMS, path),
    source: readFileSync(path, 'utf8'),
  }))

describe('every no-swap headline preloads its fonts', () => {
  it('finds the headlines it guards (the instrument sees something)', () => {
    const total = sources.reduce((sum, file) => sum + (file.source.match(NO_SWAP)?.length ?? 0), 0)
    // 17 on 28 Nov 2026: guides, policies, family pages, FAQ, glossary, journal, case studies,
    // the factory and company pages, privacy and terms in both languages and the Russian guides
    // list (the not-found page is EXEMPT, above). A drop to a handful means the pattern stopped matching.
    expect(total).toBeGreaterThanOrEqual(15)
  })

  it('pairs each with <HeadlineFonts>', () => {
    expect(unpaired(sources)).toEqual([])
  })

  it('reports a headline planted without one (negative control)', () => {
    const planted = {
      path: 'planted.tsx',
      source:
        '<section>\n  <h1\n    className="display display--hero hero-legal">Planted</h1>\n</section>',
    }
    expect(unpaired([planted])).toEqual(['planted.tsx: 1 headline(s), 0 preload(s)'])
  })

  it('preloads only files the optional faces draw', () => {
    const component = readFileSync(
      join(CMS, 'src', 'components', 'site', 'HeadlineFonts.tsx'),
      'utf8',
    )
    const preloaded = [...component.matchAll(/^import \w+ from '[^']*\/([^/']+\.woff2)'/gm)].map(
      ([, file]) => file,
    )
    const optionalFaces = [
      readFileSync(join(CMS, 'src', 'app', '(frontend)', 'site.css'), 'utf8'),
      readFileSync(join(REPO, 'packages', 'ui', 'src', 'cyrillic.css'), 'utf8'),
    ]
      .flatMap((css) => [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, body = '']) => body))
      .filter((body) => /font-display:\s*optional/.test(body))
      .join('\n')
    expect(preloaded).toHaveLength(6)
    for (const file of preloaded) expect(optionalFaces, file).toContain(file)
  })
})

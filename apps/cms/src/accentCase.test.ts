import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The italic accent keeps a name's capitals (owner, 17 Dec 2026, visual audit theme H). Until then
 * `.serif-accent` forced lowercase, so the family pages read "made in pakistan." and «пошив в
 * пакистане.». Now no case is forced, so each accent must be TYPED as it should show: ordinary words
 * in lowercase, a name as written. This reads every accent in the source, the words inside a
 * `serif-accent` span and every `headingAccent` / `accent` field, and lists any capital that is not a
 * name's. The class sets `text-transform: none`, so what is typed is what shows. The live crawl of 18 Dec 2026 (all 250 sitemap pages) found these names and no others.
 */
const NAMES = new Set(['Pakistan', 'Пакистан', 'Пакистане', 'Пакистана', 'Excel', 'СТМ', '3D'])

const REPO = join(import.meta.dirname, '..', '..', '..')
const ROOTS = ['apps/cms/src', 'apps/viewer/src'].map((root) => join(REPO, root))

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : []
  })
}

/** The accents a source file types out: span text without code in it, and accent fields. */
function accentsIn(source: string): string[] {
  const spans = [...source.matchAll(/className="serif-accent">([^<{]+)</g)].map((m) => m[1] ?? '')
  const fields = [...source.matchAll(/\b(?:headingAccent|accent):\s*'([^']+)'/g)].map(
    (m) => m[1] ?? '',
  )
  return [...spans, ...fields].map((text) => text.replaceAll('&nbsp;', ' ').trim())
}

/** Each word with a capital that is not a name's. */
function wrongCapitals(accent: string): string[] {
  return accent
    .split(/[\s ]+/)
    .map((word) => word.replace(/[.,:;!?«»"“”’]/g, ''))
    .filter((word) => word !== word.toLowerCase() && !NAMES.has(word))
}

describe('every italic accent is typed as it should show', () => {
  const found = ROOTS.flatMap(sourceFiles).flatMap((path) =>
    accentsIn(readFileSync(path, 'utf8')).map((accent) => ({
      path: path.slice(REPO.length + 1),
      accent,
    })),
  )

  it('reads enough of them to mean something', () => {
    // 146 on 18 Dec 2026: a scan that stops matching reads far fewer, and this fails.
    expect(found.length).toBeGreaterThanOrEqual(140)
  })

  it('has a capital only on a name', () => {
    const wrong = found
      .filter(({ accent }) => wrongCapitals(accent).length > 0)
      .map(({ path, accent }) => `${path}: "${accent}"`)
    expect(wrong).toEqual([])
  })

  it('keeps the names that were lowercased until 17 Dec 2026', () => {
    const all = found.map(({ accent }) => accent).join(' | ')
    for (const name of ['made in Pakistan.', 'пошив в Пакистане.', 'Excel']) {
      expect(all).toContain(name)
    }
  })

  // `none`, never left out: the headline around an accent is set in capitals (`.display`), which an
  // accent with no rule of its own inherits ("MADE PROPERLY.", 18 Dec 2026). And never `lowercase`.
  it('sets the accent as typed: text-transform none in base.css, and no other case anywhere', () => {
    const sheets = [
      join(REPO, 'packages/ui/src'),
      join(REPO, 'apps/cms/src/app/(frontend)'),
      join(REPO, 'apps/viewer/src/styles'),
    ].flatMap((dir) =>
      readdirSync(dir)
        .filter((name) => name.endsWith('.css'))
        .map((name) => join(dir, name)),
    )
    const cases = sheets.flatMap((path) =>
      [
        ...readFileSync(path, 'utf8').matchAll(
          /\.serif-accent[\w-]*[^{]*\{[^}]*text-transform:\s*([\w-]+)/g,
        ),
      ].map((m) => `${path.slice(REPO.length + 1)}: ${m[1]}`),
    )
    expect(cases).toEqual(['packages/ui/src/base.css: none'])
  })

  // NEGATIVE CONTROLS: the accents as they were typed until 17 Dec 2026 are caught; names pass.
  it('sees the fault: a capital on an ordinary word', () => {
    expect(wrongCapitals('Made properly.')).toEqual(['Made'])
    expect(wrongCapitals('Шьём на совесть.')).toEqual(['Шьём'])
    expect(wrongCapitals('made in Pakistan.')).toEqual([])
    expect(wrongCapitals('под СТМ в Пакистане.')).toEqual([])
    expect(
      accentsIn('<span className="serif-accent">A&nbsp;sketch is&nbsp;enough.</span>'),
    ).toEqual(['A sketch is enough.'])
    expect(accentsIn("  headingAccent: 'Попробуйте ещё раз.',")).toEqual(['Попробуйте ещё раз.'])
  })
})

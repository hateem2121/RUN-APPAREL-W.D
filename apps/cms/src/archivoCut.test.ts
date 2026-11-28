import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Both apps draw Archivo from packages/ui's cut copy (width 100-125%, `packages/ui/src/archivo.css`),
 * made from the installed @fontsource-variable/archivo by `packages/ui/scripts/cut-archivo.py`
 * (2026-10-21). What would have to break for these to fail:
 * - the font package moves (a Dependabot bump) and the cut is not made again, so the site keeps an
 *   older Archivo than the one installed;
 * - a cut file is replaced by anything but the recorded cut;
 * - a page goes back to the package's full-width files, paying the 27.6 KB again;
 * - a style asks for a width under 100%, which the cut font cannot draw: the browser would clamp it
 *   to 100% and the text would set wider than designed, silently.
 */

const REPO = join(__dirname, '..', '..', '..')
const FONTS = join(REPO, 'packages', 'ui', 'fonts')
const PACKAGE = join(REPO, 'apps', 'cms', 'node_modules', '@fontsource-variable', 'archivo')
const read = (...parts: string[]) => readFileSync(join(REPO, ...parts), 'utf8')
const sha256 = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex')

type Manifest = {
  version: string
  wdth: [number, number]
  files: Record<string, { source: string; cut: string }>
}
const manifest = JSON.parse(readFileSync(join(FONTS, 'archivo.json'), 'utf8')) as Manifest

/** Every `font-stretch` value set on an element (not an @font-face range) under 100%. */
function narrowWidths(css: string): string[] {
  const outsideFaces = css.replace(/@font-face\s*\{[^}]*\}/g, '')
  return [...outsideFaces.matchAll(/font-stretch\s*:\s*(\d+(?:\.\d+)?)%/g)]
    .filter((match) => Number(match[1]) < 100)
    .map((match) => match[0])
}

describe('Archivo is the cut copy, made from the installed font package', () => {
  it('was cut from the installed version, file for file, and the committed files are that cut', () => {
    const installed = JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8')) as {
      version: string
    }
    const remake = 'run `python3 packages/ui/scripts/cut-archivo.py` (needs fonttools and brotli)'
    expect(installed.version, `the font package moved: ${remake}`).toBe(manifest.version)
    expect(Object.keys(manifest.files).sort()).toEqual(['latin', 'latin-ext', 'vietnamese'])
    for (const [subset, { source, cut }] of Object.entries(manifest.files)) {
      const from = join(PACKAGE, 'files', `archivo-${subset}-wdth-normal.woff2`)
      expect(sha256(from), `${subset} changed in the package: ${remake}`).toBe(source)
      expect(sha256(join(FONTS, `archivo-${subset}-wdth-100-125.woff2`)), subset).toBe(cut)
    }
    expect(manifest.wdth).toEqual([100, 125])
    expect(readFileSync(join(FONTS, 'OFL.txt'), 'utf8')).toContain('SIL OPEN FONT LICENSE')
  })

  it('is what both apps load, and nothing loads the full-width files', () => {
    const sheet = read('packages', 'ui', 'src', 'archivo.css')
    expect(sheet.match(/font-stretch: 100% 125%;/g)).toHaveLength(3)
    for (const subset of Object.keys(manifest.files))
      expect(sheet).toContain(`../fonts/archivo-${subset}-wdth-100-125.woff2`)
    const loaders = [
      ['apps', 'cms', 'src', 'app', '(frontend)', 'layout.tsx'],
      ['apps', 'cms', 'src', 'app', 'not-found.tsx'],
      ['apps', 'viewer', 'src', 'main.tsx'],
    ]
    for (const file of loaders) {
      expect(read(...file), file.join('/')).toContain("import '@run-apparel/ui/archivo.css'")
      expect(read(...file), file.join('/')).not.toContain('@fontsource-variable/archivo')
    }
    const site = read('apps', 'cms', 'src', 'app', '(frontend)', 'site.css')
    expect(site).not.toContain('@fontsource-variable/archivo/files')
    // Two, not three, since 2026-11-28: the no-swap latin face is the fixed headline cut (below).
    expect(
      site.match(/@run-apparel\/ui\/fonts\/archivo-[a-z-]+-wdth-100-125\.woff2/g),
    ).toHaveLength(2)
  })

  /*
   * The no-swap headlines' fixed cuts (2026-11-28; why: the HEADLINE note in cut-archivo.py). What
   * would fail this: a cut replaced by anything but the recorded one, its source moving without a
   * re-cut, the setting drifting from what `.display` draws (a fixed cut cannot draw another), or
   * the latin no-swap face going back to the 62 KB variable file the first paint cannot wait for.
   */
  it('the no-swap headline cuts are the recorded fixed instances, at the setting .display draws', () => {
    type Cut = Record<string, { source: string; cut: string; bytes: [number, number] }>
    const headline = (
      manifest as Manifest & {
        headline: { axes: { wght: number; wdth: number }; files: Cut; russian: Cut }
      }
    ).headline
    expect(headline.axes).toEqual({ wght: 860, wdth: 122 })
    const base = read('packages', 'ui', 'src', 'base.css')
    const display = base.match(/\n\.display \{([^}]*)\}/)?.[1] ?? ''
    expect(display).toContain('font-weight: 860;')
    expect(display).toContain('font-stretch: 122%;')
    const sources: Record<string, string> = {
      'archivo-latin-860-122': join(PACKAGE, 'files', 'archivo-latin-wdth-normal.woff2'),
      'roboto-flex-cyrillic-860-122': join(FONTS, 'roboto-flex-cyrillic-wdth-100-125.woff2'),
    }
    expect(Object.keys(headline.files).sort()).toEqual(Object.keys(sources).sort())
    for (const [name, { source, cut, bytes }] of Object.entries(headline.files)) {
      expect(sha256(sources[name] as string), `${name}'s source moved: re-run cut-archivo.py`).toBe(
        source,
      )
      expect(sha256(join(FONTS, `${name}.woff2`)), name).toBe(cut)
      // Small enough to be there by the first paint: under a quarter of the file it replaces.
      expect(bytes[1], name).toBeLessThan(bytes[0] / 4)
    }
    expect(read('apps', 'cms', 'src', 'app', '(frontend)', 'site.css')).toContain(
      'url("@run-apparel/ui/fonts/archivo-latin-860-122.woff2")',
    )
    const cyrillic = read('packages', 'ui', 'src', 'cyrillic.css')
    expect(cyrillic).toContain('url(../fonts/roboto-flex-cyrillic-860-122.woff2)')
    // The Russian pages' capitals and punctuation subsets: the recorded cuts, of these sources.
    const russianSources: Record<string, string> = {
      'archivo-latin-860-122-caps': join(FONTS, 'archivo-latin-860-122.woff2'),
      'instrument-serif-italic-punctuation': join(
        REPO,
        'apps',
        'cms',
        'node_modules',
        '@fontsource',
        'instrument-serif',
        'files',
        'instrument-serif-latin-400-italic.woff2',
      ),
    }
    expect(Object.keys(headline.russian).sort()).toEqual(Object.keys(russianSources).sort())
    for (const [name, { source, cut, bytes }] of Object.entries(headline.russian)) {
      expect(
        sha256(russianSources[name] as string),
        `${name}'s source moved: re-run cut-archivo.py`,
      ).toBe(source)
      expect(sha256(join(FONTS, `${name}.woff2`)), name).toBe(cut)
      expect(bytes[1], name).toBeLessThan(bytes[0] / 2)
      expect(cyrillic).toContain(`url(../fonts/${name}.woff2)`)
    }
    expect(readFileSync(join(FONTS, 'OFL-instrument-serif.txt'), 'utf8')).toContain(
      'SIL OPEN FONT LICENSE',
    )
  })

  it('no style asks for a width the cut font cannot draw (under 100%)', () => {
    const sheets = [
      ...readdirSync(join(REPO, 'packages', 'ui', 'src'))
        .filter((f) => f.endsWith('.css'))
        .map((f) => read('packages', 'ui', 'src', f)),
      ...readdirSync(join(REPO, 'apps', 'viewer', 'src', 'styles'))
        .filter((f) => f.endsWith('.css'))
        .map((f) => read('apps', 'viewer', 'src', 'styles', f)),
      read('apps', 'cms', 'src', 'app', '(frontend)', 'site.css'),
    ]
    expect(sheets.flatMap(narrowWidths)).toEqual([])
  })

  // NEGATIVE CONTROL: the scan sees a planted narrow width, and ignores a face's own range.
  it('the width scan sees a planted narrow width', () => {
    expect(narrowWidths('.x { font-stretch: 87.5%; } .y { font-stretch: 122%; }')).toEqual([
      'font-stretch: 87.5%',
    ])
    expect(narrowWidths('@font-face { font-stretch: 62% 125%; }')).toEqual([])
  })
})

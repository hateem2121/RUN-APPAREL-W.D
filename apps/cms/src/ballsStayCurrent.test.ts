import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import approved from '../../../packages/shared/src/balls.approved.json'
import colourNames from '../../../scripts/colourway-names.json'
import { LIVE_PRODUCTS } from '../../../scripts/live-products.mjs'
import { translateFabricCompositionRu, translatePerformanceFeatureRu } from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'

/**
 * The balls' old files, names and counts do not come back (owner's plan, 25 Dec 2026).
 *
 * On 24 December the four balls got new 3D files, pictures, films, colour names and texts, and TORO
 * became the fifth. Their old words stood in 60 places in two languages, so a revert, an old branch or
 * a copied sentence could bring one back with nothing red. This reads the program's own text, comments
 * left out, for each of them. Garments still use some of the old colour names, so those are checked in
 * the balls' own record only.
 */
const ROOT = join(import.meta.dirname, '../../..')
const FOLDERS = ['apps/cms/src', 'apps/viewer/src', 'apps/viewer/worker', 'packages/shared/src']

const files = FOLDERS.flatMap((folder) =>
  readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(ts|tsx|json)$/.test(entry.name))
    .filter((entry) => !/\.test\.|\.measured\.|modelTextureSafety/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name)),
).filter((file) => !/[/\\]migrations[/\\]/.test(file))

/** The words of a source file: no comments, non-breaking spaces as spaces. */
const wordsOf = (source: string): string =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\\u00a0|\u00a0/g, ' ')

const GONE: readonly (readonly [string, RegExp])[] = [
  ['a ball file from before 24 December', /\b(?:kaizen|maxfly|kura|orbx)-(?:360-|2026-1[01]-)/],
  [
    'a ball picture from before 24 December',
    /\/(?:kaizen|maxfly|kura|orbx)-[a-z-]+-(?:poster|render)\.webp/,
  ],
  ['"four balls"', /\bfour (?:size 5 )?(?:soccer )?balls\b|\ball four are size 5/i],
  ['«четыре мяча»', /четыр\S* (?:наш\S* )?(?:футбольн\S* )?мяч|все четыре — размер/i],
  ['the pro match ball', /\bpro match (?:soccer )?ball|профессиональный матчевый мяч/i],
  ['the order of joining', /thermobonded, then machine stitched|сборк\S* в четыре этапа/i],
  ['the foam panel patch', /foam panel patch/i],
  ['the IMAC claim about our hall', /IMAC\)? monitors|контролирует[^.]{0,60}IMAC/],
  ['a message about a QR code nobody scanned', /linked by this QR/],
]
/** Kept on purpose: the old words a rule still has to recognise. */
const KEPT: Readonly<Record<string, readonly string[]>> = {
  // Read until the CMS says the new type, and shown as the new message.
  'packages/shared/src/garmentTypes.ru.ts': ['the pro match ball'],
  'apps/cms/src/collections/Products.ts': ['a message about a QR code nobody scanned'],
  'apps/cms/src/seed/seed.ts': ['a message about a QR code nobody scanned'],
}

const found = (source: string): string[] =>
  GONE.filter(([, pattern]) => pattern.test(wordsOf(source))).map(([name]) => name)

describe('the balls stay as they are since 24 December 2026', () => {
  it('no program text brings an old file, count or claim back', () => {
    expect(files.length).toBeGreaterThan(300)
    const back = files.flatMap((file) => {
      const path = relative(ROOT, file)
      return found(readFileSync(file, 'utf8'))
        .filter((name) => !KEPT[path]?.includes(name))
        .map((name) => `${path}: ${name}`)
    })
    expect(back).toEqual([])
  })

  it('NEGATIVE CONTROL: each old text is seen, and the new ones are not', () => {
    const old = [
      'https://media.wear-run.com/kura-360-av1.mp4',
      'https://media.wear-run.com/kaizen-blue-grey-poster.webp',
      'Turn any of our four balls in 3D',
      'Поверните любой из наших четырёх мячей в 3D',
      'A 16-panel pro match soccer ball in size 5',
      'Panels are thermobonded, then machine stitched.',
      '3 mm foam panel patch',
      'Our balls are stitched in our own hall, which IMAC monitors.',
      'The colorway linked by this QR is no longer active.',
    ]
    expect(old.map((text) => found(text))).toEqual(GONE.map(([name]) => [name]))
    expect(found('media.wear-run.com/kura-2026-12-24-360-av1.mp4')).toEqual([])
    expect(found('media.wear-run.com/kura-2026-12-24-teal-poster.webp')).toEqual([])
    expect(found('Four ways to build a ball. Any of our five balls.')).toEqual([])
    // A comment may tell the story.
    expect(found('// four soccer balls, which IMAC monitors\nconst x = 1')).toEqual([])
  })

  it('the record of colour names holds the approved name and dot of all 25', () => {
    for (const [ball, colours] of Object.entries(approved)) {
      const record = colourNames.products[ball as keyof typeof approved].colours
      expect(record.map(({ slug, displayName, hex }) => [slug, displayName, hex])).toEqual(
        Object.entries(colours).map(([slug, { en, hex }]) => [slug, en, hex]),
      )
      const live = LIVE_PRODUCTS.find((product) => product.slug === ball)
      expect(live?.colourways, ball).toEqual(Object.keys(colours))
    }
  })

  it('every material line and limit of a ball has its Russian partner', () => {
    const lines = [
      '0.6 mm Vimini-textured PU cover / 3 mm EPDM foam laminate / Extra 4 mm EPDM foam pad behind each panel / Thread-wound butyl bladder / 16 panels / Trinity Technology construction',
      '1.5 mm golf-textured PU cover / 2 mm foam lining / Extra 3 mm foam pad behind each panel / Thread-wound butyl bladder / 20 panels / Trinity Technology construction',
      '1.2 mm Prisma-textured PU cover / 2.5 mm foam lining / Extra 3 mm foam pad behind each panel / Thread-wound butyl bladder / 12 panels / Trinity Technology construction',
      '1.3 mm textured PU cover / 2.5 mm foam lining / Extra 3 mm foam pad behind each panel / Thread-wound butyl bladder / 32 panels / Trinity Technology construction',
      '0.6 mm crocodile-textured PU cover / 3 mm EPDM foam laminate / Extra 4 mm EPDM foam pad behind each panel / Thread-wound butyl bladder / 12 panels / Trinity Technology construction',
    ]
    for (const line of lines) expect(translateFabricCompositionRu(line).translated, line).toBe(true)
    expect(translateFabricCompositionRu('4 mm EPDM foam brick').translated).toBe(false)
    expect(translatePerformanceFeatureRu('Water absorption: 10% max').translated).toBe(true)
  })
})

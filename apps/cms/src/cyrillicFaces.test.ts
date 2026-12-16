import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The Cyrillic companions (packages/ui/src/cyrillic.css) join the brand's families under their
 * own names, so each must carry EXACTLY the brand face's style, weight and stretch. Font
 * matching picks one set of those descriptors before it reads `unicode-range`; a companion
 * that differs is a set of its own, and a browser may choose it for every letter. On
 * 2026-11-16 Roboto Flex said `font-weight: 100 1000` beside Archivo's `100 900`, and Chromium
 * on Linux drew every Latin letter of an English garment page in the system font (CI's Docker
 * image, apps/viewer/e2e/consent.spec.ts; a Mac never showed it). What would fail this: a
 * companion's descriptor drifting from its brand face, or the brand face changing alone.
 */

const REPO = join(__dirname, '..', '..', '..')
const read = (...parts: string[]) => readFileSync(join(REPO, ...parts), 'utf8')

type Face = {
  family: string
  style: string
  weight: string
  stretch: string
  range: string
  src: string
}

function faces(css: string): Face[] {
  return [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, body = '']) => {
    const get = (name: string, fallback: string) =>
      (body.match(new RegExp(`${name}\\s*:\\s*([^;]+);`))?.[1] ?? fallback)
        .replace(/\s+/g, ' ')
        .trim()
    return {
      family: get('font-family', '').replace(/["']/g, ''),
      style: get('font-style', 'normal'),
      weight: get('font-weight', 'normal'),
      stretch: get('font-stretch', 'normal'),
      range: get('unicode-range', 'U+0-10FFFF'),
      src: get('src', ''),
    }
  })
}

const descriptors = ({ style, weight, stretch }: Face) => ({ style, weight, stretch })

const brand = [
  ...faces(read('packages', 'ui', 'src', 'archivo.css')),
  ...faces(
    read('apps', 'viewer', 'node_modules', '@fontsource', 'instrument-serif', '400-italic.css'),
  ),
  // The website's no-swap headline families (site.css), which have companions of their own.
  ...faces(read('apps', 'cms', 'src', 'app', '(frontend)', 'site.css')).filter((face) =>
    face.family.endsWith(' Optional'),
  ),
]
/*
 * Since 2026-11-28 cyrillic.css also carries two LATIN subsets for the Russian headlines (their
 * spaces, punctuation and capitals, from smaller files: the note above them there). They are not
 * companions: they join the same no-swap families, so they must match those descriptors too, but they
 * claim Latin characters on purpose.
 */
const russianFaces = [
  ...faces(read('packages', 'ui', 'src', 'cyrillic-viewer.css')),
  ...faces(read('packages', 'ui', 'src', 'cyrillic.css')),
]
const LATIN_SUBSET = /archivo-latin-860-122-caps|instrument-serif-italic-punctuation/
// The Cyrillic stand-ins (local() only, 2026-11-28) join the Latin STAND-INS, not the brand faces.
const isStandIn = (face: Face) => face.src.startsWith('local(')
const companions = russianFaces.filter((face) => !LATIN_SUBSET.test(face.src) && !isStandIn(face))
const cyrillicStandIns = russianFaces.filter(isStandIn)
const latinSubsets = russianFaces.filter((face) => LATIN_SUBSET.test(face.src))

describe('the Cyrillic companions match the brand faces they join', () => {
  it('declares one companion each for Archivo and the Instrument Serif italic, swapping and no-swap', () => {
    expect(companions.map((face) => `${face.family} ${face.style}`).sort()).toEqual([
      'Archivo Optional normal',
      'Archivo Variable normal',
      'Instrument Serif Optional italic',
      'Instrument Serif italic',
    ])
  })

  it('finds the no-swap brand faces it compares against (five in site.css)', () => {
    expect(brand.filter((face) => face.family.endsWith(' Optional'))).toHaveLength(5)
  })

  for (const companion of companions) {
    it(`${companion.family} (${companion.style}): the same style, weight and stretch`, () => {
      const own = brand.filter(
        (face) => face.family === companion.family && face.style === companion.style,
      )
      expect(own.length, 'no brand face of this family and style to join').toBeGreaterThan(0)
      for (const face of own) expect(descriptors(companion)).toEqual(descriptors(face))
    })
  }

  it('adds Cyrillic only: no companion claims a Latin letter', () => {
    for (const face of companions) {
      const starts = face.range.split(',').map((part) => Number.parseInt(part.trim().slice(2), 16))
      expect(starts.length).toBeGreaterThan(0)
      // U+0400 is the first Cyrillic letter; everything below it is Latin, Greek or punctuation.
      for (const start of starts) expect(start).toBeGreaterThanOrEqual(0x400)
    }
  })
})

describe("the Russian headlines' Latin subsets (2026-11-28)", () => {
  it("are two, one per no-swap family, with that family's descriptors", () => {
    expect(latinSubsets.map((face) => face.family).sort()).toEqual([
      'Archivo Optional',
      'Instrument Serif Optional',
    ])
    for (const face of latinSubsets) {
      const own = brand.filter((b) => b.family === face.family && b.style === face.style)
      expect(own.length, face.family).toBeGreaterThan(0)
      for (const b of own) expect(descriptors(face), face.family).toEqual(descriptors(b))
    }
  })

  it('claim no lowercase Latin letter (the files hold none) and no Cyrillic', () => {
    for (const face of latinSubsets) {
      for (const part of face.range.split(',')) {
        const [from = 0, to = from] = part
          .trim()
          .slice(2)
          .split('-')
          .map((hex) => Number.parseInt(hex, 16))
        expect(to < 0x61 || from > 0x7a, `${face.family} ${part}`).toBe(true)
        expect(to < 0x400 || from > 0x4ff, `${face.family} ${part}`).toBe(true)
      }
    }
  })
})

describe('the Russian stand-in twins (2026-11-28)', () => {
  const latinStandIns = [
    ...faces(read('packages', 'ui', 'src', 'fallback-faces.css')),
    ...faces(read('apps', 'cms', 'src', 'app', '(frontend)', 'site.css')),
    ...faces(read('apps', 'cms', 'src', 'app', '(frontend)', 'products.css')),
  ].filter(isStandIn)
  const FAMILIES = [
    'Archivo Card Fallback',
    'Archivo Card Fallback Android',
    'Archivo Display Fallback',
    'Archivo Display Fallback Android',
    'Archivo Display Fallback Home',
    'Archivo Display Fallback Home Android',
    'Archivo Display Fallback Products',
    'Archivo Display Fallback Products Android',
    'Archivo Fallback',
    'Archivo Fallback Android',
    'Instrument Serif Fallback',
    'Instrument Serif Fallback Android',
    'Instrument Serif Fallback Home',
    'Instrument Serif Fallback Home Android',
    'Instrument Serif Fallback Home Liberation',
    'Instrument Serif Fallback Liberation',
    'Instrument Serif Fallback Products',
    'Instrument Serif Fallback Products Android',
    'Instrument Serif Fallback Products Liberation',
  ]

  it('give each body, display, card and serif stand-in a letters twin and a spaces twin', () => {
    expect([...new Set(cyrillicStandIns.map((face) => face.family))].sort()).toEqual(FAMILIES)
    for (const family of FAMILIES)
      expect(
        cyrillicStandIns
          .filter((face) => face.family === family)
          .map((face) => face.range)
          .sort(),
        family,
      ).toEqual(['U+0020, U+00A0', 'U+0400-045F, U+0490-0491, U+04B0-04B1'])
  })

  for (const face of cyrillicStandIns) {
    it(`${face.family} (${face.range}): the Latin stand-in's descriptors and sources`, () => {
      const latin = latinStandIns.filter((l) => l.family === face.family)
      expect(latin, 'no Latin stand-in of this name').toHaveLength(1)
      expect(descriptors(face)).toEqual(descriptors(latin[0] as Face))
      expect(face.src).toBe((latin[0] as Face).src)
    })
  }
})

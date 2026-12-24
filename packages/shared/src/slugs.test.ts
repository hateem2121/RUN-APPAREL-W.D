import { describe, expect, it } from 'vitest'
import {
  buildViewerPath,
  canonicalViewerPath,
  GARMENT_PATH_PREFIX,
  garmentPathPrefix,
  isGarmentPagePath,
  isValidSlug,
  normalizeSlug,
  parseViewerPath,
  RU_GARMENT_PATH_PREFIX,
} from './slugs'

describe('isValidSlug', () => {
  it('accepts lowercase url-safe slugs', () => {
    expect(isValidSlug('n001')).toBe(true)
    expect(isValidSlug('deep-forest-2')).toBe(true)
  })
  it('rejects uppercase, spaces and stray hyphens', () => {
    expect(isValidSlug('N001')).toBe(false)
    expect(isValidSlug('navy blue')).toBe(false)
    expect(isValidSlug('-navy')).toBe(false)
    expect(isValidSlug('navy-')).toBe(false)
    expect(isValidSlug('')).toBe(false)
  })
})

describe('normalizeSlug', () => {
  it('lowercases and collapses separators', () => {
    expect(normalizeSlug(' N001 ')).toBe('n001')
    expect(normalizeSlug('Deep  Forest')).toBe('deep-forest')
    expect(normalizeSlug('navy/')).toBe('navy')
  })
  it('returns null when nothing slug-like remains', () => {
    expect(normalizeSlug('///')).toBeNull()
    expect(normalizeSlug('')).toBeNull()
  })
})

describe('parseViewerPath', () => {
  it('parses /:productSlug/:colourSlug', () => {
    expect(parseViewerPath('/n001/navy')).toEqual({ productSlug: 'n001', colourSlug: 'navy' })
    expect(parseViewerPath('/n001/navy/')).toEqual({ productSlug: 'n001', colourSlug: 'navy' })
  })
  it('normalises sloppy QR input', () => {
    expect(parseViewerPath('/N001/Navy')).toEqual({ productSlug: 'n001', colourSlug: 'navy' })
  })
  // A tag printed with only the product code, or a buyer who deletes the last
  // path segment, used to land on the "reference unavailable" page. The product
  // is real and published; the visitor simply did not name a colour. Resolving
  // to the default colour is the only non-hostile reading of /n001.
  it('parses a product-only path, with no colour requested', () => {
    expect(parseViewerPath('/n001')).toEqual({ productSlug: 'n001', colourSlug: null })
    expect(parseViewerPath('/n001/')).toEqual({ productSlug: 'n001', colourSlug: null })
    expect(parseViewerPath('/N001')).toEqual({ productSlug: 'n001', colourSlug: null })
  })
  it('rejects other shapes', () => {
    expect(parseViewerPath('/')).toBeNull()
    expect(parseViewerPath('/a/b/c')).toBeNull()
    expect(parseViewerPath('/!!!')).toBeNull()
  })
  // The garment pages' home on wear-run.com (owner decision 2026-09-28). The old
  // shape above keeps parsing because viewer.wear-run.help serves it until the switch
  // and forwards it for ever after.
  it('parses the same two shapes inside the /products folder', () => {
    expect(parseViewerPath('/products/n001/navy')).toEqual({
      productSlug: 'n001',
      colourSlug: 'navy',
    })
    expect(parseViewerPath('/products/n001/navy/')).toEqual({
      productSlug: 'n001',
      colourSlug: 'navy',
    })
    expect(parseViewerPath('/products/n001')).toEqual({ productSlug: 'n001', colourSlug: null })
  })
  // Health check 2026-12-03: `/products/rxps/wine%` answered a bare plain-text 500 live, because
  // decodeURIComponent threw out of this function and the viewer Worker calls it before any
  // try/catch. A clipped escape is a broken link: null, which the Worker answers with its
  // branded not-found page. Each of these threw before the fix.
  it('treats a malformed percent-escape as a broken link, never a crash', () => {
    for (const path of [
      '/products/rxps/wine%',
      '/products/rxps%/wine',
      '/products/rxps/wine%E0%A4%A',
      '/rxps/%E0%A4%A',
      '/rxps%',
      '/ru/products/rxps/wine%',
    ]) {
      expect(() => parseViewerPath(path), path).not.toThrow()
      expect(parseViewerPath(path), path).toBeNull()
    }
  })
  it('still decodes a well-formed escape', () => {
    expect(parseViewerPath('/products/rxps/wine%20')).toEqual({
      productSlug: 'rxps',
      colourSlug: 'wine',
    })
  })
  it('does not read the /products listing, or a third segment inside it, as a garment', () => {
    expect(parseViewerPath('/products')).toBeNull()
    expect(parseViewerPath('/products/')).toBeNull()
    expect(parseViewerPath('/products/a/b/c')).toBeNull()
  })
})

describe('isGarmentPagePath', () => {
  it('is true only inside the /products folder', () => {
    expect(isGarmentPagePath('/products/n001/navy')).toBe(true)
    expect(isGarmentPagePath('/products/n001')).toBe(true)
    expect(isGarmentPagePath('/products')).toBe(false)
    expect(isGarmentPagePath('/n001/navy')).toBe(false)
    // A product that happened to be called "products-x" must not count.
    expect(isGarmentPagePath('/products-x/navy')).toBe(false)
  })
})

describe('buildViewerPath', () => {
  it('joins slugs', () => {
    expect(buildViewerPath('n001', 'black')).toBe('/n001/black')
  })
  it('joins slugs inside the /products folder when asked', () => {
    expect(buildViewerPath('n001', 'black', GARMENT_PATH_PREFIX)).toBe('/products/n001/black')
  })
})

// The Russian garment pages (owner, 2026-11-16): the same Latin slugs under `/ru/products`.
describe('the Russian garment folder', () => {
  it('parses /ru/products/<product>/<colour> and /ru/products/<product>', () => {
    expect(parseViewerPath('/ru/products/rxps/wine')).toEqual({
      productSlug: 'rxps',
      colourSlug: 'wine',
    })
    expect(parseViewerPath('/ru/products/rxps')).toEqual({ productSlug: 'rxps', colourSlug: null })
  })
  it('never reads the Russian folder itself, or a deeper path, as a garment', () => {
    expect(parseViewerPath('/ru/products/')).toBeNull()
    expect(parseViewerPath('/ru/products/a/b/c')).toBeNull()
  })
  it('names the folder each shape is in, so a colour change keeps the language', () => {
    expect(garmentPathPrefix('/ru/products/rxps/wine')).toBe(RU_GARMENT_PATH_PREFIX)
    expect(garmentPathPrefix('/products/rxps/wine')).toBe(GARMENT_PATH_PREFIX)
    expect(garmentPathPrefix('/rxps/wine')).toBe('')
    expect(isGarmentPagePath('/ru/products/rxps')).toBe(true)
    expect(isGarmentPagePath('/ru/products')).toBe(false)
    expect(buildViewerPath('rxps', 'lime', RU_GARMENT_PATH_PREFIX)).toBe('/ru/products/rxps/lime')
  })
})

describe('canonicalViewerPath', () => {
  it('returns the canonical lowercase, trailing-slash-free path for English, Russian, and bare routes', () => {
    expect(canonicalViewerPath('/products/rxps/wine')).toBe('/products/rxps/wine')
    expect(canonicalViewerPath('/products/rxps/wine/')).toBe('/products/rxps/wine')
    expect(canonicalViewerPath('/products/RXPS/Wine')).toBe('/products/rxps/wine')
    expect(canonicalViewerPath('/products/rxps')).toBe('/products/rxps')
    expect(canonicalViewerPath('/products/rxps/')).toBe('/products/rxps')
    expect(canonicalViewerPath('/ru/products/rxps/wine')).toBe('/ru/products/rxps/wine')
    expect(canonicalViewerPath('/ru/products/RXPS/WINE/')).toBe('/ru/products/rxps/wine')
    expect(canonicalViewerPath('/ru/products/rxps')).toBe('/ru/products/rxps')
    expect(canonicalViewerPath('/ru/products/rxps/')).toBe('/ru/products/rxps')
    expect(canonicalViewerPath('/RXPS/Wine/')).toBe('/rxps/wine')
    expect(canonicalViewerPath('/RXPS/')).toBe('/rxps')
  })

  // The owner replaced the Training Trouser and its five colours on 24 Dec 2026.
  it.each([
    ['heather-grey', 'ash'],
    ['charcoal', 'black'],
    ['royal-blue', 'navy'],
    ['crimson', 'burgundy'],
    ['lilac', 'forest-green'],
  ])('sends the old trouser colour %s to %s, in one step and never onwards', (old, now) => {
    for (const prefix of ['/products', '/ru/products', '']) {
      expect(canonicalViewerPath(`${prefix}/r-tt/${old}`)).toBe(`${prefix}/r-tt/${now}`)
      expect(canonicalViewerPath(`${prefix}/R-TT/${old.toUpperCase()}/`)).toBe(
        `${prefix}/r-tt/${now}`,
      )
      expect(canonicalViewerPath(`${prefix}/r-tt/${now}`)).toBe(`${prefix}/r-tt/${now}`)
    }
  })

  it('leaves the same colour words alone on every other garment, and a garment that is not one', () => {
    expect(canonicalViewerPath('/products/r-cats/crimson')).toBe('/products/r-cats/crimson')
    expect(canonicalViewerPath('/products/r-tt')).toBe('/products/r-tt')
    expect(canonicalViewerPath('/products/constructor/name')).toBe('/products/constructor/name')
  })

  it('returns null for unparseable paths', () => {
    expect(canonicalViewerPath('/')).toBeNull()
    expect(canonicalViewerPath('/products')).toBeNull()
    expect(canonicalViewerPath('/products/')).toBeNull()
    expect(canonicalViewerPath('/ru/products/')).toBeNull()
    expect(canonicalViewerPath('/products/a/b/c')).toBeNull()
    expect(canonicalViewerPath('/products/rxps/wine%')).toBeNull()
  })
})

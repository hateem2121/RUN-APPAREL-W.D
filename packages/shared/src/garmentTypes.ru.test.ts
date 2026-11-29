import { describe, expect, it } from 'vitest'
import { GARMENT_TYPE_RU, GARMENT_TYPE_RU_TITLE, garmentTypeRuTitle } from './garmentTypes.ru'
import { garmentPageTitle, PAGE_TITLE_BRAND, PAGE_TITLE_MAX } from './pageTitle'

/**
 * The short Russian types a garment page's TITLE uses (owner, 29 Nov 2026: "titles only").
 *
 * Measured as Googlebot that day, after PR #509 deployed: of the 111 Russian pages in the
 * sitemap, these seven main-colour pages had titles of 63-69 characters, the colour and the brand
 * already dropped, because the name and the type are never the part dropped (pageTitle.ts). The
 * names below are the products' names as the CMS held them that day.
 */
const MEASURED: [productName: string, englishType: string, liveLength: number][] = [
  ['CRIMSON STRIDE PULLOVER', "Men's Half-Zip Fleece Pullover", 69],
  ['THE AGGRESSOR JERSEY MEN', "Men's American Football Jersey", 67],
  ['HYDRA-FIT JERSEY', "Men's Long-Sleeve Training Jersey", 65],
  ['MOTION-X TRAINING ZIPPER', "Men's Full-Zip Training Top", 64],
  ['THE AGGRESSOR JERSEY', "Women's American Football Jersey", 63],
  ['THE AGGRESSOR UNIFORM', "Men's American Football Uniform", 63],
  ['ARISAN SPORTS BRA', 'High-Support Sports Bra', 63],
]

const mainTitle = (productName: string, garmentType: string) =>
  garmentPageTitle({
    productName,
    productCode: 'R-X',
    garmentType,
    colour: 'Night Indigo',
    brand: PAGE_TITLE_BRAND,
    isDefaultColour: true,
  })

describe('the short Russian types for page titles', () => {
  it('each shortens a type the full list already has', () => {
    for (const [english, short] of Object.entries(GARMENT_TYPE_RU_TITLE)) {
      const full = GARMENT_TYPE_RU[english]
      expect(full, `${english} is not in GARMENT_TYPE_RU`).toBeDefined()
      expect([...short].length, english).toBeLessThan([...(full ?? '')].length)
    }
  })

  it('bring the seven measured titles to 60 characters or fewer, still naming the type', () => {
    for (const [name, english, liveLength] of MEASURED) {
      // The control: with the full type the title is as long as it measured live.
      expect([...mainTitle(name, GARMENT_TYPE_RU[english] ?? '')].length, name).toBe(liveLength)
      const title = mainTitle(name, garmentTypeRuTitle(english) ?? '')
      expect([...title].length, title).toBeLessThanOrEqual(PAGE_TITLE_MAX)
      expect(title, name).toContain(GARMENT_TYPE_RU_TITLE[english])
    }
  })

  it('falls back to the full Russian type, and to nothing for a type with no Russian', () => {
    expect(garmentTypeRuTitle('Soccer Jersey')).toBe(GARMENT_TYPE_RU['Soccer Jersey'])
    expect(garmentTypeRuTitle('Not A Type')).toBeUndefined()
  })
})

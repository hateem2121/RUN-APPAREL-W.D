import { describe, expect, it } from 'vitest'
import {
  audienceOf,
  buildCatalogCardMeta,
  buildCatalogSearchText,
  catalogSportOf,
  evaluateCatalogFilter,
  initialCatalogFacetCounts,
  matchesCatalogQuery,
} from './catalogFilter'
import { normalizeCatalogText } from './garmentSearch'
import type { ProductCard } from './projectPublic'

const makeProduct = (overrides: Partial<ProductCard>): ProductCard => ({
  slug: 'sample',
  productName: 'Sample Garment',
  productCode: 'R-001',
  category: 'Sportswear',
  garmentType: 'Training Top',
  shortDescription: '',
  fabricComposition: '',
  gsm: '',
  garmentFit: '',
  performanceFeatures: [],
  posterUrl: null,
  posterAlt: '',
  defaultColourSlug: 'black',
  colourNames: ['Black'],
  colours: [],
  model: null,
  updatedAt: null,
  ...overrides,
})

describe('catalogFilter normalization and matching', () => {
  it('folds case, whitespace, and Cyrillic ё to е', () => {
    expect(normalizeCatalogText('  Лёгкая   Куртка  ')).toBe('легкая куртка')
    expect(matchesCatalogQuery('легкая ветрозащитная куртка', 'лёгкая куртка')).toBe(true)
    expect(matchesCatalogQuery('легкая ветрозащитная куртка', 'велошорты')).toBe(false)
  })

  it('finds tights by the word leggings, and nothing else by it (25 Dec 2026: it found 0 of 55 live)', () => {
    const tights = buildCatalogSearchText(makeProduct({ garmentType: "Women's Yoga Tights" }))
    expect(matchesCatalogQuery(tights, 'yoga leggings')).toBe(true)
    expect(matchesCatalogQuery(buildCatalogSearchText(makeProduct({})), 'leggings')).toBe(false)
  })

  // Live, 31 Dec 2026: "red" found 35 garments, by "tailored", "tapered" and "engineered".
  it('finds a colour as a whole word, from the names the card shows', () => {
    const colours = [{ slug: 'sky', name: 'Bluebird Day', swatch: null, image: null }]
    const tights = buildCatalogSearchText(
      makeProduct({
        category: 'Teamwear & Uniforms',
        shortDescription: 'Tailored, tapered and engineered.',
        colours,
      }),
    )
    expect(matchesCatalogQuery(tights, 'blue')).toBe(true)
    expect(matchesCatalogQuery(tights, 'синий')).toBe(false)
    expect(matchesCatalogQuery(tights, 'голубой')).toBe(true)
    expect(matchesCatalogQuery(tights, 'red')).toBe(false)
    expect(matchesCatalogQuery(tights, 'tailored')).toBe(true)
  })

  // Live, 30 Dec 2026: "football" found the 3 American football uniforms and none of the 12 soccer
  // products; легинсы, ветровка, велотрусы and кофта found 0 of 55 on /ru/products.
  it('finds soccer by the word football, and keeps American football to its own', () => {
    const soccer = buildCatalogSearchText(makeProduct({ garmentType: 'Soccer Jersey' }))
    const american = buildCatalogSearchText(
      makeProduct({ garmentType: "Men's American Football Jersey" }),
    )
    expect(matchesCatalogQuery(soccer, 'football')).toBe(true)
    expect(matchesCatalogQuery(american, 'football')).toBe(true)
    expect(matchesCatalogQuery(soccer, 'american football')).toBe(false)
    expect(matchesCatalogQuery(american, 'soccer')).toBe(false)
  })

  it.each([
    ["Women's Yoga Tights", ['легинсы', 'леггинсы', 'лосины', 'тайтсы']],
    ['Sublimated Windbreaker Jacket', ['ветровка', 'виндбрейкер']],
    ["Men's Cycling Bib Shorts", ['велотрусы', 'велошорты']],
    ["Men's Full-Zip Training Top", ['кофта']],
  ])('finds %s by the Russian words for it', (garmentType, words) => {
    const text = buildCatalogSearchText(makeProduct({ garmentType }))
    for (const word of words) expect(matchesCatalogQuery(text, word), word).toBe(true)
    expect(matchesCatalogQuery(text, 'гидрокостюм')).toBe(false)
  })

  it('derives audience from garmentType first, then shortDescription, defaulting to unisex', () => {
    expect(audienceOf("Men's Cycling Bib Shorts", '')).toBe('mens')
    expect(audienceOf("Women's Tennis Dress", '')).toBe('womens')
    expect(audienceOf('Tennis Bra and Skirt Set', '')).toBe('womens')
    expect(audienceOf('Soccer Jersey', 'A women’s fitted match jersey')).toBe('womens')
    expect(audienceOf('Tracksuit', 'A men’s tech tracksuit')).toBe('mens')
    expect(audienceOf('Soccer Jersey', 'A lightweight match jersey for teams')).toBe('unisex')
    expect(audienceOf('Unisex Hoodie', "Men's and women's shared fit")).toBe('unisex')
  })

  it('derives sport from garmentType with shortDescription fallback', () => {
    expect(catalogSportOf("Men's Cycling Bib Shorts", '')).toBe('cycling')
    expect(catalogSportOf('Soccer Training Top', '')).toBe('soccer')
    expect(
      catalogSportOf(
        'Windbreaker',
        'Made for road cycling, gravel and long outdoor training in any weather.',
      ),
    ).toBe('cycling')
    expect(catalogSportOf('Heavyweight Fleece Hoodie', 'Everyday casual layer')).toBeNull()
  })

  it('indexes all public ProductCard fields including fabric, fit, features, and Russian copy', () => {
    const product = makeProduct({
      slug: 'r-xmp',
      productName: 'X-MILO PRO BIB',
      productCode: 'R-XMP',
      category: 'Teamwear & Uniforms',
      garmentType: "Men's Cycling Bib Shorts",
      shortDescription:
        'Men’s performance cycling bib shorts for road, MTB and endurance riding. Pro compression spandex holds a chamois pad in several densities and breathable mesh bib straps, and the whole garment takes a full sublimation print. Silicone leg grippers, flatlock stitching and shaped panels keep everything in place over long distances.',
      fabricComposition: '80% Nylon / 20% Spandex',
      garmentFit: 'Aero compression',
      performanceFeatures: ['4-way stretch', 'Moisture-wicking'],
    })

    const text = buildCatalogSearchText(product)
    expect(matchesCatalogQuery(text, 'R-XMP')).toBe(true)
    expect(matchesCatalogQuery(text, 'nylon spandex')).toBe(true)
    expect(matchesCatalogQuery(text, 'aero compression')).toBe(true)
    expect(matchesCatalogQuery(text, 'moisture-wicking')).toBe(true)
    expect(matchesCatalogQuery(text, 'командная форма')).toBe(true)
    expect(matchesCatalogQuery(text, 'велошорты')).toBe(true)
    expect(matchesCatalogQuery(text, 'велоспорт')).toBe(true)
    expect(matchesCatalogQuery(text, 'wetsuit')).toBe(false)
  })

  it('finds a garment by its weight, the ends of the range and the tens inside it', () => {
    const text = buildCatalogSearchText(makeProduct({ gsm: '160–220 GSM' }))
    for (const query of ['160', '200', '200 gsm', '220 GSM', '160–220'])
      expect(matchesCatalogQuery(text, query), query).toBe(true)
    expect(matchesCatalogQuery(text, '230')).toBe(false)
    // "3 mm neoprene (about 700 g/m²)" and "420–445 g" are not fabric ranges: found as written only.
    const wetsuit = buildCatalogSearchText(makeProduct({ gsm: '3 mm neoprene (about 700 g/m²)' }))
    expect(matchesCatalogQuery(wetsuit, '700')).toBe(true)
    expect(matchesCatalogQuery(wetsuit, '200')).toBe(false)
  })

  // Live, 30 Dec 2026: "160-220" typed with the keyboard's hyphen found 0 of 60 (with the long dash 3),
  // and a phone's curly apostrophe and a straight one each missed the garments written the other way.
  it('reads any dash, apostrophe or raised 2 as the one on a keyboard', () => {
    const text = buildCatalogSearchText(makeProduct({ gsm: '160–220 GSM' }))
    for (const query of ['160-220', '160-220 gsm', '160–220', '160—220', '160‑220'])
      expect(matchesCatalogQuery(text, query), query).toBe(true)
    const typed = buildCatalogSearchText(makeProduct({ gsm: '160-220 GSM' }))
    for (const query of ['160–220', '200'])
      expect(matchesCatalogQuery(typed, query), query).toBe(true)

    for (const shortDescription of ["The men's top", 'The men’s top']) {
      const mens = buildCatalogSearchText(makeProduct({ garmentType: 'Top', shortDescription }))
      for (const query of ["men's", 'men’s', 'men‘s'])
        expect(matchesCatalogQuery(mens, query), `${query} in ${shortDescription}`).toBe(true)
    }
    const wetsuit = buildCatalogSearchText(makeProduct({ gsm: '3 mm neoprene (about 700 g/m²)' }))
    expect(matchesCatalogQuery(wetsuit, '700 g/m2')).toBe(true)
  })

  // Live, 30 Dec 2026: хлопок and г/м² found 0 of 60 on /ru/products, though the garment pages say both.
  it('finds a garment by the Russian words its own page gives its fabric, weight, fit and features', () => {
    const text = buildCatalogSearchText(
      makeProduct({
        fabricComposition: '85% Cotton / 15% Spandex',
        gsm: '340–380 GSM',
        garmentFit: 'Boxy Fit',
        performanceFeatures: ['EVA padding'],
      }),
    )
    for (const query of [
      ...['хлопок', 'спандекс', '360 г/м²', '360 г/м2', '340-380 г/м²'],
      ...['свободный прямой крой', 'защитные вставки', '85% хлопок'],
    ])
      expect(matchesCatalogQuery(text, query), query).toBe(true)
    expect(matchesCatalogQuery(text, 'нейлон')).toBe(false)
    // A value with no Russian stays findable as it is written.
    const unknown = buildCatalogSearchText(makeProduct({ fabricComposition: 'Mystery Blend' }))
    expect(matchesCatalogQuery(unknown, 'mystery blend')).toBe(true)
  })

  it('intersects keyword, sport, and audience filters and updates live facet counts', () => {
    const items = [
      buildCatalogCardMeta(
        makeProduct({
          slug: 'r-xmp',
          productName: 'X-MILO PRO BIB',
          productCode: 'R-XMP',
          garmentType: "Men's Cycling Bib Shorts",
          shortDescription: 'Compression cycling bib shorts',
        }),
      ),
      buildCatalogCardMeta(
        makeProduct({
          slug: 'rxps',
          productName: 'X-MILO PRO SKIN-SUIT',
          productCode: 'R-XPS',
          garmentType: "Women's Cycling Skinsuit",
          shortDescription: 'Compression cycling skinsuit',
        }),
      ),
      buildCatalogCardMeta(
        makeProduct({
          slug: 'r-css',
          productName: 'CLASSIC SOCCER SHIRT',
          productCode: 'R-CSS',
          garmentType: 'Polo-Collar Soccer Jersey',
          shortDescription: 'Breathable soccer jersey',
        }),
      ),
    ]

    const initial = initialCatalogFacetCounts(items)
    expect(initial.sportCounts.cycling).toBe(2)
    expect(initial.sportCounts.soccer).toBe(1)
    expect(initial.audienceCounts).toEqual({ mens: 1, womens: 1, unisex: 1 })

    const cyclingWomens = evaluateCatalogFilter(items, {
      query: 'compression',
      sport: 'cycling',
      audience: 'womens',
    })
    expect(cyclingWomens.shown).toBe(1)
    expect(cyclingWomens.matched).toEqual([false, true, false])
    expect(cyclingWomens.sportCounts.cycling).toBe(1)
    expect(cyclingWomens.sportCounts.soccer).toBe(0)
    expect(cyclingWomens.audienceCounts).toEqual({ mens: 1, womens: 1, unisex: 0 })

    const empty = evaluateCatalogFilter(items, {
      query: 'compression',
      sport: 'soccer',
      audience: null,
    })
    expect(empty.shown).toBe(0)
    expect(empty.matched).toEqual([false, false, false])
  })
})

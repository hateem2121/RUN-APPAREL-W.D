import { describe, expect, it } from 'vitest'
import {
  availableCatalogChips,
  CATALOG_FILTER_CHIPS,
  catalogFilterTags,
  catalogSearchText,
  matchesCatalogFilter,
} from './catalogFilter'

const hoodie = {
  productName: 'Core Pullover Hoodie',
  productCode: 'RUN-CW-01',
  garmentType: 'Heavyweight Fleece Hoodie',
  shortDescription: 'Brushed 420gsm cotton fleece pullover with kangaroo pocket.',
  fabricComposition: '80% Cotton, 20% Polyester Fleece',
  colourNames: ['Charcoal', 'Forest Green'],
}

const jersey = {
  productName: 'Classic Soccer Shirt',
  productCode: 'RUN-TW-04',
  garmentType: 'Sublimated Soccer Jersey',
  shortDescription: 'Breathable interlock match jersey.',
  fabricComposition: '100% Recycled Polyester Interlock',
  colourNames: ['Navy / White'],
}

const jacket = {
  productName: 'Alpine Softshell Jacket',
  productCode: 'RUN-OW-02',
  garmentType: 'Water-Resistant Softshell Jacket',
  shortDescription: 'Three-layer bonded softshell.',
  fabricComposition: '92% Polyester, 8% Elastane',
  colourNames: ['Obsidian'],
}

describe('catalogSearchText', () => {
  it('concatenates name, code, garmentType, shortDescription, fabricComposition, and colourNames', () => {
    const text = catalogSearchText(hoodie)
    expect(text).toContain('core pullover hoodie')
    expect(text).toContain('run-cw-01')
    expect(text).toContain('heavyweight fleece hoodie')
    expect(text).toContain('420gsm cotton fleece')
    expect(text).toContain('80% cotton, 20% polyester fleece')
    expect(text).toContain('charcoal')
    expect(text).toContain('forest green')
  })

  it('handles missing optional fields cleanly', () => {
    const text = catalogSearchText({
      productName: 'Basic Tee',
      productCode: 'RUN-01',
      garmentType: '',
      shortDescription: '',
      fabricComposition: undefined,
      colourNames: [],
    })
    expect(text).toBe('basic tee run-01')
  })
})

describe('catalogFilterTags and availableCatalogChips', () => {
  it('assigns matching quick-filter tags from garment metadata', () => {
    expect(catalogFilterTags(hoodie)).toEqual(['fleece', 'tops', 'hoodies'])
    expect(catalogFilterTags(jersey)).toEqual(['jerseys', 'tops'])
    expect(catalogFilterTags(jacket)).toEqual(['jackets'])
  })

  it('returns only chips present in the catalog, in canonical order', () => {
    const chips = availableCatalogChips([jacket, hoodie, jersey])
    expect(chips).toEqual(['jackets', 'fleece', 'jerseys', 'tops', 'hoodies'])
    expect(CATALOG_FILTER_CHIPS.map((c) => c.key)).toEqual(expect.arrayContaining([...chips]))
  })
})

describe('matchesCatalogFilter', () => {
  const hoodieSearch = catalogSearchText(hoodie)
  const hoodieTags = catalogFilterTags(hoodie).join(' ')

  it('matches all when query is empty and chip is "all"', () => {
    expect(matchesCatalogFilter(hoodieSearch, hoodieTags, '', 'all')).toBe(true)
    expect(matchesCatalogFilter(hoodieSearch, hoodieTags, '   ', 'all')).toBe(true)
  })

  it('requires every whitespace-separated token in the query to match', () => {
    expect(matchesCatalogFilter(hoodieSearch, hoodieTags, 'cotton charcoal', 'all')).toBe(true)
    expect(matchesCatalogFilter(hoodieSearch, hoodieTags, 'RUN-CW-01', 'all')).toBe(true)
    expect(matchesCatalogFilter(hoodieSearch, hoodieTags, 'cotton navy', 'all')).toBe(false)
  })

  it('combines active chip with text query', () => {
    expect(matchesCatalogFilter(hoodieSearch, hoodieTags, 'fleece', 'hoodies')).toBe(true)
    expect(matchesCatalogFilter(hoodieSearch, hoodieTags, 'fleece', 'jackets')).toBe(false)
    expect(matchesCatalogFilter(hoodieSearch, hoodieTags, '', 'hoodies')).toBe(true)
  })
})

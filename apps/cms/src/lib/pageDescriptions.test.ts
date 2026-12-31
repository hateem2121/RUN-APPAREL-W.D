import { describe, expect, it } from 'vitest'
import { TITLE_MAX } from '../../../../scripts/seo-page-rules.mjs'
import {
  findBritishSpellings,
  findBuzzwords,
  findEmoji,
  findPlaceholders,
} from '../../../../scripts/copy-rules.mjs'
import { FACTS, STANDARD_MINIMUM } from './companyFacts'
import {
  CONTACT_DESCRIPTION,
  HOME_DESCRIPTION,
  HOME_TITLE,
  MAX_PAGE_DESCRIPTION,
  PRODUCTS_DESCRIPTION,
} from './pageDescriptions'

/**
 * L-06 / FI-01. Search results show about the first 160 characters of a description.
 * Measured live 2026-09-16: the home page's ran 296 and the products page's 186, so the
 * end of each was cut off in front of every searcher.
 */
// The family filters' own descriptions went with the filters (polish S3, 2026-10-05).
const EVERY: [string, string][] = [
  ['home', HOME_DESCRIPTION],
  ['products', PRODUCTS_DESCRIPTION],
  // Moved here from its page on 2026-10-11, so the same rules now hold it.
  ['contact', CONTACT_DESCRIPTION],
]

describe('page descriptions (L-06, FI-01)', () => {
  it('the ceiling is the one search results use', () => {
    expect(MAX_PAGE_DESCRIPTION).toBe(160)
  })

  it.each(EVERY)('%s fits a search result', (_page, text) => {
    expect(text.length).toBeGreaterThanOrEqual(50)
    expect(text.length).toBeLessThanOrEqual(MAX_PAGE_DESCRIPTION)
  })

  it.each(EVERY)('%s follows the copy rules', (_page, text) => {
    expect(findBritishSpellings(text)).toEqual([])
    expect(findBuzzwords(text)).toEqual([])
    expect(findEmoji(text)).toEqual([])
    expect(findPlaceholders(text)).toEqual([])
    expect(text).not.toContain('—')
  })

  it('keeps the wording the owner chose (home 2026-10-11, products 2026-09-16) with both minimums', () => {
    expect(HOME_DESCRIPTION).toBe(
      'RUN APPAREL is a private label sportswear manufacturer in Pakistan: teamwear, uniforms, casual wear, outerwear, sports accessories. 250 MOQ, 50-piece test run.',
    )
    expect(PRODUCTS_DESCRIPTION).toBe(
      'Every RUN APPAREL garment in 3D. Turn it, check how it is made and see the print before a sample ships.',
    )
  })

  it('states both STANDARD_MINIMUM and the first-order test run in HOME_DESCRIPTION', () => {
    const firstOrderMinimum =
      FACTS.find((entry) => entry.label.startsWith('Minimum order'))?.value ?? ''
    const hasBothMinimums = (text: string) =>
      text.includes(STANDARD_MINIMUM) && text.includes(firstOrderMinimum)
    expect(hasBothMinimums(HOME_DESCRIPTION)).toBe(true)
    // NEGATIVE CONTROL: a stale description mentioning only 50 pieces fails.
    expect(
      hasBothMinimums(
        'RUN APPAREL is a private label sportswear manufacturer in Pakistan, from 50 pieces per style.',
      ),
    ).toBe(false)
  })

  it('leaves Sialkot out of the home description, as the owner chose on 2026-09-16 and kept on 2026-10-11', () => {
    expect(HOME_DESCRIPTION).not.toContain('Sialkot')
  })

  it('names every product family on the home page, as the owner asked', () => {
    const text = HOME_DESCRIPTION.toLowerCase()
    for (const word of [
      'sportswear',
      'teamwear',
      'uniforms',
      'casual wear',
      'outerwear',
      'sports accessories',
    ]) {
      expect(text, `the home description no longer names ${word}`).toContain(word)
    }
  })
})

/*
 * The home title. Owner, 2026-10-23: Google sent "private label sportswear" searches to the
 * casual-wear page while this title said "Custom B2B Sportswear & Team Wear Manufacturer". Owner,
 * 2026-12-17 (visual audit theme I): the words first, the place in them, the brand last, as the
 * Sialkot makers that appeared in 10 buyer searches that day do, where wear-run.com did not.
 *
 * Owner, 2026-12-31: "in Sialkot" dropped, because Bing Webmaster rated the 72 characters "title too
 * long". The place is now the country.
 *
 * ⚠️ 61 CHARACTERS, ONE OVER THE 60 A RESULT USUALLY SHOWS WHOLE. Google's "Influencing title
 * links" (updated 2025-12-10, read 2026-12-17): "there's no limit on how long a <title> element can
 * be, the title link is truncated … as needed". So what must fit is the part a buyer reads: the
 * words before the bar. A cut then drops only "| RUN APPAREL", which the result's site name shows.
 */
describe('the home page title', () => {
  it('leads with the words buyers search and the place, then the brand', () => {
    expect(HOME_TITLE).toBe('Private Label Sportswear Manufacturer, Pakistan | RUN APPAREL')
  })

  it('fits its words before the bar in the 60 characters a result shows whole', () => {
    const words = HOME_TITLE.split(' | ')[0] ?? ''
    expect(words.length).toBeLessThanOrEqual(TITLE_MAX)
    expect(HOME_TITLE.endsWith(' | RUN APPAREL')).toBe(true)
    // NEGATIVE CONTROL: the place in front of the words would push "Manufacturer" past the cut.
    expect(
      'Sialkot, Pakistan: Private Label Sportswear Manufacturer of Teamwear'.length,
    ).toBeGreaterThan(TITLE_MAX)
  })
})

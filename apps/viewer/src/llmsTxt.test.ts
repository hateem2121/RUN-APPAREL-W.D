import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { findBritishSpellings, llmsTxtProblems } from '../../../scripts/copy-rules.mjs'
import { LIVE_PRODUCTS } from '../../../scripts/live-products.mjs'

/**
 * `public/llms.txt` is served verbatim to AI readers, and it states counts.
 *
 * ⚠️ IT SAID 55 PAGES AND 11 GARMENTS ON 2026-09-10, while 80 pages and 16 garments were
 * live. Nothing compared the file with the product list, so it went stale on the day five
 * garments were published. `sitemap.test.ts` closes the same loop for the sitemap; this
 * closes it for this file, from the same list, on disk and without fetching.
 */
const LLMS_TXT = join(import.meta.dirname, '..', 'public', 'llms.txt')
const text = () => readFileSync(LLMS_TXT, 'utf8')

const NUMBER_WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
]

/** "(80 pages, 16 garments x 5 colorways)" → the three numbers; null if the sentence is gone. */
function statedCounts(source: string) {
  const m = source.match(/\((\d+)\s+pages,\s+(\d+)\s+garments\s+x\s+(\d+)\s+colorways\)/)
  return m ? { pages: Number(m[1]), garments: Number(m[2]), colorways: Number(m[3]) } : null
}

describe('llms.txt states the live counts', () => {
  const pages = LIVE_PRODUCTS.reduce((sum, product) => sum + product.colourways.length, 0)
  const perGarment = [...new Set(LIVE_PRODUCTS.map((product) => product.colourways.length))]

  it('every live garment has the same number of colorways, so one number describes them', () => {
    expect(
      perGarment,
      'garments differ in colorway count — reword llms.txt, then this test',
    ).toHaveLength(1)
  })

  it('the Structure section’s numbers match scripts/live-products.mjs', () => {
    expect(statedCounts(text())).toEqual({
      pages,
      garments: LIVE_PRODUCTS.length,
      colorways: perGarment[0],
    })
  })

  it('the "colorways per garment" line says the same number in words', () => {
    const word = NUMBER_WORDS[perGarment[0] ?? -1]
    expect(word, 'more colorways than NUMBER_WORDS covers').toBeDefined()
    expect(text()).toMatch(new RegExp(`\\b${word} colorways per garment`, 'i'))
  })

  it('the count reader can fail — negative control', () => {
    // The sentence as it stood on 2026-09-10, in the new spelling: it must read as 55/11/5.
    const stale = '(55 pages, 11 garments x 5 colorways)'
    expect(statedCounts(stale)).toEqual({ pages: 55, garments: 11, colorways: 5 })
    expect(statedCounts(stale)).not.toEqual({ pages, garments: LIVE_PRODUCTS.length, colorways: 5 })
    expect(statedCounts('no counts here')).toBeNull()
  })
})

describe('llms.txt passes Lighthouse 13.5.0’s llms-txt audit', () => {
  it('has an H1, a Markdown link and enough text', () => {
    expect(llmsTxtProblems(text())).toEqual([])
  })
})

describe('llms.txt spells the American way — owner decision 2026-09-04', () => {
  it('has no British spellings', () => {
    expect(findBritishSpellings(text())).toEqual([])
  })
})

/**
 * ⚠️ IT STILL SAID "Each page carries schema.org Product structured data" AFTER D38 (2026-10-11)
 * took that label off every garment page. The branch's review found it; no test did. AI readers
 * quote this file as the site's own word, so it may name only the structured data a page really
 * carries: its breadcrumbs. `worker/preview.test.ts` → "no product label for crawlers (D38)" pins
 * the same list on the pages' side.
 */
const PAGE_TYPES = ['BreadcrumbList']

/**
 * "schema.org Product structured data" or "schema.org/Product" → ['Product']: the word after each
 * "schema.org". Words, not one pattern: a pattern that spells the host reads to CodeQL as a URL
 * check with no anchor (js/regex/missing-regexp-anchor, alert 90, 2026-10-11), and this checks no
 * URL.
 */
const namedTypes = (source: string) => {
  const words = source.split(/[^\w.-]+/)
  return words.flatMap((word, index) => {
    const type = /^[A-Z]\w*/.exec(words[index + 1] ?? '')?.[0]
    return word === 'schema.org' && type ? [type] : []
  })
}

describe('llms.txt names only the structured data the pages carry (D38)', () => {
  it('names no schema.org type that a garment page does not carry', () => {
    expect(namedTypes(text()).filter((type) => !PAGE_TYPES.includes(type))).toEqual([])
  })

  it('the type reader can fail — negative control', () => {
    // The sentence as it stood until D38, and the same type written as an address.
    const stale = 'Each page carries schema.org Product structured data as JSON-LD.'
    expect(namedTypes(stale)).toEqual(['Product'])
    expect(namedTypes('see https://schema.org/ProductGroup')).toEqual(['ProductGroup'])
  })
})

/**
 * 25 Dec 2026: it said robots.txt "allows all user agents, AI crawlers included" while the file beside it
 * refused seven of them, and that the sitemap lists every page while it lists each garment once.
 */
describe('llms.txt says what robots.txt and the sitemap really do', () => {
  const robots = readFileSync(join(import.meta.dirname, '..', 'public', 'robots.txt'), 'utf8')
  const groups = robots.split(/\n\s*\n/)
  const refused = groups
    .filter((group) => /^Disallow: \/$/m.test(group))
    .flatMap((group) => [...group.matchAll(/^User-agent: (.+)$/gm)].map((match) => match[1] ?? ''))
    // The shared "no AI training" sign is not a crawler (D56).
    .filter((name) => !name.startsWith('__'))

  it('names exactly the crawlers robots.txt refuses, with their number', () => {
    expect(refused.length).toBeGreaterThan(0)
    const notes = text().slice(text().indexOf('## Notes for crawlers'))
    for (const name of refused) expect(notes, name).toContain(name)
    expect(notes).toMatch(new RegExp(`refuses the ${refused.length} crawlers`))
    expect(notes).not.toMatch(/allows all user agents/)
  })

  it('says the sitemap lists a garment once, not every page', () => {
    expect(text()).toMatch(/\[The sitemap\]\(\S+\) lists each garment once/)
    expect(text()).not.toMatch(/Every page is listed/)
  })
})

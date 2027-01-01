import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { CATEGORY_PAGE_PATHS, PRODUCT_LINE_PAGES } from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'
import { FAMILY_PAGE_SOURCES, PUBLIC_PAGE_SOURCES } from '../../publicViewerHeaders.mjs'
import { CMS_PUBLIC_PATHS } from '../../siteHostRules.mjs'
import { LIVE_TEAMWEAR } from '../../e2e/fixtures/teamwear'
import { DESCRIPTION_MAX, DESCRIPTION_MIN, TITLE_MAX } from '../../../../scripts/seo-page-rules.mjs'
import { FACTS, STANDARD_MINIMUM } from './companyFacts'
import { FAMILIES } from './families'
import { faqEntryById } from './faqs'
import { FOOTBALL_KIT_MINIMUM } from './footballKit'
import { ABOUT_PAGE } from './aboutPages'
import { ABOUT_PAGE_RU } from './aboutPages.ru'
import {
  BALL_LINEAGE,
  FAMILY_PAGES,
  familyHref,
  familyOf,
  familyPageFor,
  COUNTRY_GUIDE_PATH,
  rangeGuidePaths,
} from './familyPages'
import { BALL_LINEAGE_RU, FAMILY_PAGES_RU } from './familyPages.ru'
import { guideAt } from './guides'
import { guideAtRu } from './i18n/ruNames'
import { buildLlmsTxt } from './llmsTxt'
import { sitemapFor } from './searchVisibility'
import { breadcrumbJsonLd, faqJsonLd } from './structuredData'

/**
 * A buyer page has to be wired in six places, and missing any one of them is silent: the
 * page renders, every other test passes, and it simply has no security policy, or is never
 * offered to a search engine, or 404s on the admin host. These tests are the only thing
 * that fails when a page is added to one list and not the others.
 */
const FRONTEND = join(import.meta.dirname, '..', 'app', '(frontend)')
const ORIGIN = 'https://wear-run.com'
const BRAND_SUFFIX = ' | RUN APPAREL'
/** A buyer-page title must LEAD with the term a buyer types. */
const LEADS_WITH_SEARCH_TERM = /^(?:custom|private label)/i

/** The questions allowed to name a printing method (owner, 2026-10-26, site check). */
const PRINTING_QUESTIONS = new Set([
  'Which printing methods suit team kit?',
  'Which decoration suits the polo?',
  // The football kit page's own (owner's plan, 2026-12-06): the teamwear answer, told for a shirt.
  'Which printing suits a football shirt?',
])

/**
 * The one buyer page whose minimum is not "from 50 pieces per style": a football kit starts at 20
 * kits, a kit being a shirt and shorts (owner, 2026-12-06, answer 2; `footballKit.ts`).
 */
const FOOTBALL_PAGE = '/custom-football-kit-manufacturer'

/** The FAQ's recycled-and-organic sentence (F10, 2026-10-07), as the pages use it. */
const RECYCLED_ORGANIC = faqEntryById('recycled-organic').entry.answer.replace(/^Yes\. /, '')

/** The clothing families' pages, whose minimum and sample time `FACTS` states. */
const CLOTHING_PAGES = FAMILY_PAGES.filter((page) => page.familySlug !== 'sports-accessories')
/** A family's own page: a product line's page is not the family's link. */
const OWN_PAGES = FAMILY_PAGES.filter((page) => !page.productLine)

const everyWord = (page: (typeof FAMILY_PAGES)[number]): string =>
  [
    page.title,
    page.description,
    page.eyebrow,
    page.heading,
    page.headingAccent,
    page.lede,
    page.makesHeading,
    ...page.makes.flatMap((entry) => [entry.group, entry.garments]),
    ...(page.specTable
      ? [page.specTable.caption, ...page.specTable.columns, ...page.specTable.rows.flat()]
      : []),
    page.stepsHeading,
    page.closingHeading,
    ...page.questions.flatMap((entry) => [entry.question, entry.answer]),
  ].join('\n')

describe('every buyer page is wired everywhere a public page must be', () => {
  it('the page list and the header list name the same addresses, in the same order', () => {
    expect(FAMILY_PAGES.map((page) => page.path)).toEqual(FAMILY_PAGE_SOURCES)
  })

  for (const page of FAMILY_PAGES) {
    it(`${page.path} has a route folder, a policy, a redirect, a sitemap entry and an llms.txt line`, () => {
      expect(existsSync(join(FRONTEND, page.path.slice(1), 'page.tsx'))).toBe(true)
      expect(PUBLIC_PAGE_SOURCES).toContain(page.path)
      expect(CMS_PUBLIC_PATHS).toContain(page.path)
      expect(sitemapFor('visible', ORIGIN).map((entry) => entry.url)).toContain(
        `${ORIGIN}${page.path}`,
      )
      expect(buildLlmsTxt(ORIGIN)).toContain(`(${ORIGIN}${page.path})`)
    })

    it(`${page.path} is not under /products/, which the viewer Worker answers`, () => {
      expect(page.path.startsWith('/products')).toBe(false)
      expect(page.path).toMatch(/^\/[a-z0-9-]+$/)
    })
  }

  it('a hidden site offers no buyer page to a crawler', () => {
    expect(sitemapFor('hidden', ORIGIN)).toEqual([])
  })

  it('the garment pages send each category to its page here, and to no other (polish S5)', () => {
    // packages/shared repeats the addresses, because the garment pages cannot import this file.
    const fromPages = Object.fromEntries(OWN_PAGES.map((page) => [familyOf(page).name, page.path]))
    expect(CATEGORY_PAGE_PATHS).toEqual(fromPages)
    // NEGATIVE CONTROL: the comparison sees a page missing from either side.
    expect({ ...CATEGORY_PAGE_PATHS, Outerwear: undefined }).not.toEqual(fromPages)
  })

  it('the garment pages link each product line page here, in its own heading (2026-11-15)', () => {
    // packages/shared repeats them too: a ball's garment page links the soccer-ball page.
    const here = FAMILY_PAGES.filter((page) => page.productLine).map((page) => ({
      category: familyOf(page).name,
      words: String(page.productLine?.words),
      path: page.path,
      label: page.heading.replace(/,\s*$/, ''),
    }))
    const shared = PRODUCT_LINE_PAGES.map((line) => ({ ...line, words: String(line.words) }))
    expect(here.length, 'no product line pages to compare').toBeGreaterThan(0)
    expect(shared).toEqual(here)
    // NEGATIVE CONTROL: a changed heading on either side is seen.
    expect(shared).not.toEqual(here.map((line) => ({ ...line, label: `${line.label}!` })))
  })
})

describe('what a search result shows', () => {
  for (const page of FAMILY_PAGES) {
    it(`${page.path}: the whole title fits, brand included`, () => {
      expect(`${page.title}${BRAND_SUFFIX}`.length).toBeLessThanOrEqual(TITLE_MAX)
    })

    it(`${page.path}: the description is long enough to be the snippet and short enough to show whole`, () => {
      expect(page.description.length).toBeGreaterThanOrEqual(DESCRIPTION_MIN)
      expect(page.description.length).toBeLessThanOrEqual(DESCRIPTION_MAX)
    })

    it(`${page.path}: the title and the heading both say what a buyer searches for`, () => {
      expect(page.title).toMatch(/manufacturer/i)
      expect(page.title).toMatch(LEADS_WITH_SEARCH_TERM)
      expect(`${page.heading} ${page.headingAccent}`).toMatch(/custom|private label/i)
    })
  }

  it('negative control: a title with the search term NOT first is refused', () => {
    // GitHub's code scan (CodeQL js/regex/missing-regexp-anchor, 2026-10-01): written as
    // /^custom|private label/i, the `^` bound to "custom" alone, so "private label"
    // passed anywhere in the title. Every live title leads with the term; this pins it.
    expect('Casual Wear Private Label Manufacturer').not.toMatch(LEADS_WITH_SEARCH_TERM)
    expect('Private Label Casual Wear Manufacturer').toMatch(LEADS_WITH_SEARCH_TERM)
  })

  for (const page of FAMILY_PAGES_RU) {
    it(`/ru${page.path}: the Russian description is long enough to be the snippet and short enough to show whole`, () => {
      expect(page.description.length).toBeGreaterThanOrEqual(DESCRIPTION_MIN)
      expect(page.description.length).toBeLessThanOrEqual(DESCRIPTION_MAX)
    })
  }

  it('no two buyer pages share a title or a description', () => {
    expect(new Set(FAMILY_PAGES.map((page) => page.title)).size).toBe(FAMILY_PAGES.length)
    expect(new Set(FAMILY_PAGES.map((page) => page.description)).size).toBe(FAMILY_PAGES.length)
    expect(new Set(FAMILY_PAGES_RU.map((page) => page.description)).size).toBe(
      FAMILY_PAGES_RU.length,
    )
  })
})

describe('the words state only what the site already states', () => {
  const minimum = FACTS.find((fact) => fact.label.startsWith('Minimum'))?.value ?? 'missing'
  const sampleDays = FACTS.find((fact) => fact.label.startsWith('Working days'))?.value ?? 'missing'

  for (const page of FAMILY_PAGES) {
    const words = everyWord(page)

    // The sample time is the clothing's; the owner left the ball's time off the page (2026-10-31).
    it(`${page.path}: the minimum and the sample time are the confirmed ones`, () => {
      if (page.path === FOOTBALL_PAGE) {
        expect(page.description).toContain(`from ${FOOTBALL_KIT_MINIMUM} kits`)
        expect(page.eyebrow).toContain(`From ${FOOTBALL_KIT_MINIMUM} kits`)
        expect(page.lede).toContain(`${FOOTBALL_KIT_MINIMUM} kits`)
      } else if (!CLOTHING_PAGES.includes(page)) {
        // Soccer balls and accessories stay at 50 (owner, 12 Dec 2026, "Keep 50").
        expect(page.description).toContain(`from ${minimum} pieces`)
      }
      if (CLOTHING_PAGES.includes(page)) {
        // Clothing: 250 per style as standard, a 50-piece test run for a first order (owner,
        // 11 Dec 2026), both named even in the short places ("Both, short", 12 Dec 2026).
        if (page.path !== FOOTBALL_PAGE) {
          expect(page.description).toContain(
            `from ${STANDARD_MINIMUM} pieces per style or a ${minimum}-piece test run`,
          )
          expect(page.eyebrow).toContain(
            `From ${STANDARD_MINIMUM} pieces per style · ${minimum}-piece test run`,
          )
          expect(page.lede).toContain(`${STANDARD_MINIMUM} pieces per style`)
          expect(page.lede.replaceAll('\u00a0', ' ')).toContain(
            `${minimum}-piece test run for a first order`,
          )
        }
        expect(page.lede).toContain(`${sampleDays} working days`)
      } else {
        expect(page.lede).not.toMatch(/working days/i)
      }
    })

    // The kit minimum is the football page's and the low-MOQ capability page's alone.
    it(`${page.path}: says "kits" as a minimum only if it is the football kit or low-MOQ page`, () => {
      const kitMinimum = new RegExp(`\\b${FOOTBALL_KIT_MINIMUM} kits\\b`, 'i')
      if (page.path === FOOTBALL_PAGE || page.path === '/low-moq-sportswear-manufacturer') {
        expect(words).toMatch(kitMinimum)
      } else {
        expect(words).not.toMatch(kitMinimum)
      }
    })

    /*
     * Each of these was left out on purpose on 2026-09-30, and each is the owner's to add:
     * sublimation (the site pictures screen printing only, except on the dedicated sublimation
     * capability page grounded in aboutPages.ts), a bulk lead time (removed by the owner,
     * `companyFacts.ts`), monthly capacity (never cited on commercial landing pages), a certificate
     * the company does not itself hold, and 1889 as a founding year.
     */
    /*
     * Owner, 2026-10-26 (site check): two questions may name sublimation and embroidery (the printing
     * guide's own words, and the polo's own page), and the recycled-fabric sentence may say
     * "certified suppliers" (the FAQ's answer F10, word for word). Anywhere else on a page each still
     * fails.
     */
    /*
     * Owner's decision 3, 2026-12-04: the /about page's own 1889 sentence opens the soccer ball page,
     * word for word (`BALL_LINEAGE`). That exact sentence on that page is the one exception; any other
     * wording of the year, or the sentence on another page, still fails.
     */
    it(`${page.path}: no printing method, lead time, capacity, certificate or founding year is claimed`, () => {
      const elsewhere = everyWord({
        ...page,
        questions: page.questions.filter((entry) => !PRINTING_QUESTIONS.has(entry.question)),
      })
      const withoutLineage = page.productLine ? words.split(BALL_LINEAGE).join('') : words
      if (page.path !== '/custom-sublimation-sportswear-manufacturer') {
        expect(elsewhere).not.toMatch(/sublimat/i)
        expect(elsewhere).not.toMatch(/embroider/i)
      }
      expect(words).not.toMatch(/\d+\s*(?:–|-|to)\s*\d+\s*(?:days|weeks)/i)
      expect(words).not.toMatch(/100,000|pieces per month/i)
      expect(words.split(RECYCLED_ORGANIC).join('')).not.toMatch(
        /certified|OEKO|GOTS|SMETA|SEDEX|ISO\s?9001/i,
      )
      expect(withoutLineage).not.toMatch(/1889|since \d{4}|founded|established/i)
    })

    it(`${page.path}: no invented proof and no pressure`, () => {
      expect(words).not.toMatch(/trusted by|\d+\+?\s*(?:brands|teams|clients|customers)/i)
      expect(words).not.toMatch(/limited time|only \d+ (?:slots|left)|hurry|act now/i)
    })

    // It shows no factory pictures since polish S4: the home page has them, once.
    it(`${page.path}: it shows a real family`, () => {
      expect(FAMILIES).toContain(familyOf(page))
    })
  }

  it('the ball page’s 1889 sentence is /about’s, word for word, in both languages (2026-12-04)', () => {
    const ball = FAMILY_PAGES.find((page) => page.productLine)
    const ballRu = FAMILY_PAGES_RU.find((page) => page.productLine)
    expect(ball?.lede.startsWith(`${BALL_LINEAGE} `)).toBe(true)
    expect(ballRu?.lede.startsWith(`${BALL_LINEAGE_RU} `)).toBe(true)
    expect(ABOUT_PAGE.quickAnswer).toContain(BALL_LINEAGE)
    expect(ABOUT_PAGE_RU.quickAnswer).toContain(BALL_LINEAGE_RU)
    // NEGATIVE CONTROL, run both ways: only the exact sentence is let through, on the ball page only.
    const strip = (text: string) => text.split(BALL_LINEAGE).join('')
    expect(strip(`${BALL_LINEAGE} Rest.`)).not.toMatch(/1889/)
    expect(strip('Family-made since 1889.')).toMatch(/1889|since \d{4}/i)
    for (const page of FAMILY_PAGES.filter((entry) => !entry.productLine))
      expect(everyWord(page), page.path).not.toContain(BALL_LINEAGE)
  })

  it('the kit minimum on another page is caught (negative control)', () => {
    const kitMinimum = new RegExp(`\\b${FOOTBALL_KIT_MINIMUM} kits\\b`, 'i')
    const teamwear = FAMILY_PAGES.find((page) => page.path === '/custom-teamwear-manufacturer')
    expect(teamwear, 'no teamwear page to plant on').toBeDefined()
    if (!teamwear) return
    expect(everyWord(teamwear)).not.toMatch(kitMinimum)
    expect(everyWord({ ...teamwear, lede: `${teamwear.lede} Kits start at 20 kits.` })).toMatch(
      kitMinimum,
    )
  })

  it('a planted claim is caught (negative control)', () => {
    const planted = `${everyWord(FAMILY_PAGES[0] as (typeof FAMILY_PAGES)[number])}\nFull sublimation, 15-20 days.`
    expect(planted).toMatch(/sublimat/i)
    expect(planted).toMatch(/\d+\s*(?:–|-|to)\s*\d+\s*days/i)
  })
})

describe('where a family card leads', () => {
  it('to its buyer page when it has one, else to its group on the products page (polish S1)', () => {
    for (const family of FAMILIES) {
      const page = familyPageFor(family)
      expect(familyHref(family)).toBe(page ? page.path : `/products#${family.slug}`)
    }
    const teamwear = FAMILIES.find((family) => family.slug === 'teamwear-uniforms')
    expect(teamwear && familyHref(teamwear)).toBe('/custom-teamwear-manufacturer')
    // The family's own page, never its product line's (owner, 2026-10-31).
    const accessories = FAMILIES.find((family) => family.slug === 'sports-accessories')
    expect(accessories && familyHref(accessories)).toBe('/custom-sports-accessories-manufacturer')
  })

  it('a page naming a family that does not exist throws rather than rendering empty', () => {
    const first = FAMILY_PAGES[0] as (typeof FAMILY_PAGES)[number]
    expect(() => familyOf({ ...first, familySlug: 'no-such-family' })).toThrow(/no-such-family/)
  })
})

describe('the accessory pages speak of products, never garments', () => {
  const accessory = FAMILY_PAGES.filter((page) => page.familySlug === 'sports-accessories')
  it.each(accessory)('$path', (page) => {
    expect(everyWord(page)).not.toMatch(/garment/i)
    expect(page.questions.map((entry) => entry.answer).join(' ')).toContain('3D products')
  })
  // The low-minimum page shows balls among clothes (owner's text 41, 24 Dec 2026); a clothing page does not.
  it.each([
    ['English', FAMILY_PAGES, '3D products', '3D garments'],
    ['Russian', FAMILY_PAGES_RU, '3D-модели изделий', '3D-модели одежды'],
  ] as const)(
    '%s: "products" on the pages that show balls, "garments" on every other page',
    (_, pages, products, garments) => {
      for (const page of pages) {
        const balls =
          page.familySlug === 'sports-accessories' ||
          page.path === '/low-moq-sportswear-manufacturer'
        const answers = page.questions.map((entry) => entry.answer).join(' ')
        expect(answers, page.path).toContain(balls ? products : garments)
        expect(answers, page.path).not.toContain(balls ? garments : products)
      }
    },
  )
  // NEGATIVE CONTROL: a clothing page keeps its word, so the check can see it.
  it('sees the word on a clothing page', () => {
    expect(everyWord(CLOTHING_PAGES[0] as (typeof FAMILY_PAGES)[number])).toMatch(/garment/i)
  })
})

describe('what the ball page must never say', () => {
  const ball = FAMILY_PAGES.find((page) => page.productLine)
  const words = ball ? everyWord(ball) : ''

  // FIFA's marks are licensed; the ball holds none, so a buyer has to read that here.
  it('says the ball holds no FIFA licence wherever it names FIFA', () => {
    expect(words).toMatch(/Are your balls FIFA licensed\?/)
    expect(words).toMatch(/none carries a FIFA mark/)
    expect(words).not.toMatch(/FIFA[- ](?:approved|certified|inspected)/i)
    // NEGATIVE CONTROL: the pattern sees the claim it forbids.
    expect('A FIFA-approved ball').toMatch(/FIFA[- ](?:approved|certified|inspected)/i)
  })
})

describe('the data a search engine reads', () => {
  const page = FAMILY_PAGES[0] as (typeof FAMILY_PAGES)[number]

  it('the trail is Home, then this page, on absolute addresses', () => {
    const trail = breadcrumbJsonLd(page)
    expect(trail['@type']).toBe('BreadcrumbList')
    expect(trail.itemListElement.map((item) => item.item)).toEqual([
      `${ORIGIN}/`,
      `${ORIGIN}${page.path}`,
    ])
  })

  it('carries every question the page shows, word for word, and nothing else', () => {
    const data = faqJsonLd(page.questions)
    expect(data['@type']).toBe('FAQPage')
    expect(data.mainEntity.map((entry) => [entry.name, entry.acceptedAnswer.text])).toEqual(
      page.questions.map((entry) => [entry.question, entry.answer]),
    )
  })
})

/*
 * The guides each buyer page links to (owner, 2026-10-23). A crawl that day counted 2 internal links
 * to the country comparison and to the start-up cost guide, against 8–9 for every other guide.
 */
describe('the guides a buyer page links to', () => {
  it.each(OWN_PAGES)(
    '$path links the printing and fabrics guides, and the country guide only from its duty answer',
    (page) => {
      expect(rangeGuidePaths(page)).toEqual(
        expect.arrayContaining([
          '/guides/garment-printing-methods',
          '/guides/sportswear-fabrics-and-weights',
        ]),
      )
      // Nothing linked twice (D75): the answer names it, and the page turns the name into the link.
      expect(rangeGuidePaths(page)).not.toContain(COUNTRY_GUIDE_PATH)
      expect(page.questions.map((entry) => entry.answer).join(' ')).toContain(
        guideAt(COUNTRY_GUIDE_PATH).title,
      )
    },
  )

  it('keeps the guides about cloth off the soccer ball page', () => {
    const ball = FAMILY_PAGES.find((page) => page.productLine)
    // The soccer-ball guide joined on 2026-11-05 (wave 1): it speaks of balls, not cloth.
    expect(ball && rangeGuidePaths(ball)).toEqual(['/guides/how-soccer-balls-are-made'])
  })

  it('links the start-up cost guide from the activewear page, and only there', () => {
    const withCost = FAMILY_PAGES.filter((page) =>
      rangeGuidePaths(page).includes('/guides/cost-to-start-an-activewear-brand'),
    ).map((page) => page.path)
    expect(withCost).toEqual(['/custom-activewear-manufacturer'])
  })

  it.each(FAMILY_PAGES)('$path names only guides that exist, each once', (page) => {
    const paths = rangeGuidePaths(page)
    expect(new Set(paths).size).toBe(paths.length)
    for (const path of paths) expect(() => guideAt(path)).not.toThrow()
  })

  it('links the 5 family buyer pages to relevant Buyer Library guides including testing and yarn count', () => {
    const linked = new Set(OWN_PAGES.flatMap((page) => rangeGuidePaths(page)))
    expect(linked.has('/guides/fabric-and-garment-testing')).toBe(true)
    expect(linked.has('/guides/yarn-count-and-denier')).toBe(true)
    for (const page of OWN_PAGES) {
      expect(rangeGuidePaths(page).length, page.path).toBeGreaterThan(3)
    }
  })

  it('links /guides/apparel-design-software from activewear and teamwear buyer pages', () => {
    const withSoftware = (pages: readonly (typeof FAMILY_PAGES)[number][]) =>
      pages
        .filter((page) => rangeGuidePaths(page).includes('/guides/apparel-design-software'))
        .map((page) => page.path)
        .sort()
    expect(withSoftware(FAMILY_PAGES)).toEqual([
      '/custom-activewear-manufacturer',
      '/custom-teamwear-manufacturer',
    ])
    // NEGATIVE CONTROL: dropping activewear from the list fails the check.
    expect(
      withSoftware(FAMILY_PAGES.filter((page) => page.path !== '/custom-activewear-manufacturer')),
    ).not.toEqual(['/custom-activewear-manufacturer', '/custom-teamwear-manufacturer'])
  })
})

/*
 * The questions each buyer page asks (owner, 2026-10-26, site check: "nothing said twice on one
 * page"). Four of the six every page shared repeated the page's own opening paragraph and closing
 * band, so a page now asks its own questions and keeps only the two that say something new.
 */
describe('the questions on a buyer page (owner, 2026-10-26)', () => {
  const SHARED = ['Do you keep stock designs we can pick from?', 'Where do you ship?']
  // The four the owner dropped: what the page already says in its label, opening and closing.
  const DROPPED =
    /^What is the minimum order for\b|^How long does a sample take\?|^Can the (?:kit|jackets|garments) carry our own brand\?|^What do you need from us to quote\?/

  const own = (page: (typeof FAMILY_PAGES)[number]) =>
    page.questions.filter((entry) => !SHARED.includes(entry.question))

  it('each page ends with the two shared questions and asks its own before them', () => {
    for (const page of FAMILY_PAGES) {
      expect(
        page.questions.slice(-2).map((entry) => entry.question),
        page.path,
      ).toEqual(SHARED)
      expect(own(page).length, page.path).toBe(page.questions.length - 2)
    }
  })

  it('no page asks the four questions that repeated the page', () => {
    for (const page of FAMILY_PAGES) {
      for (const entry of page.questions) expect(entry.question, page.path).not.toMatch(DROPPED)
    }
    // NEGATIVE CONTROL, run both ways: the dropped questions are caught, and a kept one is not.
    for (const old of [
      'What is the minimum order for custom teamwear?',
      'How long does a sample take?',
      'Can the kit carry our own brand?',
      'Can the garments carry our own brand?',
      'What do you need from us to quote?',
    ]) {
      expect(old).toMatch(DROPPED)
    }
    expect('Do you keep stock designs we can pick from?').not.toMatch(DROPPED)
  })

  it('no page repeats a question or an answer', () => {
    for (const page of FAMILY_PAGES) {
      const questions = page.questions.map((entry) => entry.question)
      const answers = page.questions.map((entry) => entry.answer)
      expect(new Set(questions).size, page.path).toBe(questions.length)
      expect(new Set(answers).size, page.path).toBe(answers.length)
    }
  })

  it('the teamwear page carries the owner’s name-and-number answer, word for word', () => {
    const teamwear = FAMILY_PAGES.find((page) => page.path === '/custom-teamwear-manufacturer')
    expect(teamwear?.questions).toContainEqual({
      question: 'Can each piece carry its own name and number?',
      answer:
        'Yes. Each piece can carry its own name and number, and they count toward the same minimum.',
    })
  })

  // Fact 8b stays out until the owner gives the water temperatures a wetsuit is made for.
  it('no page says what water temperature a wetsuit suits', () => {
    for (const page of FAMILY_PAGES) expect(everyWord(page), page.path).not.toMatch(/temperature/i)
  })

  // A guide is static and a page's counts are database figures: a typed "nine of the ten" or "four
  // use DTF" is wrong the day a garment is added. An answer names its garments instead.
  it('no answer counts the catalogue', () => {
    const counted =
      /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten) (?:reference |live )?(?:garments|colou?rways|families)\b|\b(?:nine|seven|six|three) of (?:them|the ten)\b|\b(?:four|two|one|three|five) uses?\b/i
    for (const page of FAMILY_PAGES) {
      for (const entry of page.questions) expect(entry.answer, page.path).not.toMatch(counted)
    }
    for (const planted of [
      'Nine of the ten blend in 5 to 25% spandex.',
      'Four use DTF: the pullover.',
      'One uses digital printing.',
      'The 41 reference garments come in five colorways.',
    ]) {
      expect(planted, planted).toMatch(counted)
    }
  })
})

/*
 * The football kit page (owner's plan, approved 2026-12-06). Each check is run both ways: the real
 * page passes, and the defect it guards against, planted, fails.
 */
describe('the football kit page', () => {
  const football = FAMILY_PAGES.find((page) => page.path === FOOTBALL_PAGE)
  const teamwear = FAMILY_PAGES.find((page) => page.path === '/custom-teamwear-manufacturer')
  const lineWords = football?.productLine?.words ?? /(?!)/

  it('exists, inside Teamwear, as a product line page', () => {
    expect(football?.familySlug).toBe('teamwear-uniforms')
    expect(football?.productLine).toBeDefined()
  })

  // The 19 live teamwear garments and their types (`e2e/fixtures/teamwear.ts`, read from production).
  it('its words pick exactly the five soccer tops, and no American football garment', () => {
    const picked = LIVE_TEAMWEAR.filter(([, type]) => lineWords.test(type)).map(([name]) => name)
    expect(picked.sort()).toEqual([
      'CHEVRON V-NECK SOCCER JERSEY',
      'CLASSIC SOCCER SHIRT',
      'FLEX FITTED TRAINING VEST',
      'SHORT RAGLAN SLEEVE',
      'VELOCITY PERFORMANCE JERSEY',
    ])
    // NEGATIVE CONTROLS: "football" alone would take the American game, and without "scrimmage"
    // the training bib is lost.
    const loose = LIVE_TEAMWEAR.filter(([, type]) =>
      /\b(?:soccer|scrimmage|football)\b/i.test(type),
    )
    expect(loose.length).toBeGreaterThan(5)
    const noBib = LIVE_TEAMWEAR.filter(([, type]) => /\bsoccer\b/i.test(type))
    expect(noBib.length).toBe(4)
  })

  it('the teamwear page says "American football" wherever it means the American game', () => {
    const bare = (text: string) =>
      [...text.matchAll(/\bfootball\b/gi)].filter(
        (match) => !/American $/i.test(text.slice(0, match.index)),
      ).length
    expect(teamwear, 'no teamwear page').toBeDefined()
    expect(bare(teamwear ? everyWord(teamwear) : '')).toBe(0)
    // NEGATIVE CONTROL: the question as it read before 2026-12-06 is caught.
    expect(bare('What should a football program send first?')).toBe(1)
  })

  it('no question is asked on both the teamwear page and the football page', () => {
    // The questions every clothing page asks by design (3D reference, checks, files, stock,
    // shipping) are left out; the pages' OWN questions must differ.
    const onEveryClothingPage = (question: string) =>
      CLOTHING_PAGES.every((page) => page.questions.some((entry) => entry.question === question))
    const both = (a: readonly string[], b: readonly string[]) =>
      a.filter((question) => b.includes(question) && !onEveryClothingPage(question))
    const asked = (page: (typeof FAMILY_PAGES)[number] | undefined) =>
      (page?.questions ?? []).map((entry) => entry.question)
    expect(both(asked(teamwear), asked(football))).toEqual([])
    // NEGATIVE CONTROL: the soccer jersey question left on the teamwear page is caught.
    expect(both([...asked(teamwear), 'What are the jerseys made from?'], asked(football))).toEqual([
      'What are the jerseys made from?',
    ])
  })

  it('lists the team kits guide first, then the clothing guides; never the ball guides', () => {
    expect(football && rangeGuidePaths(football)).toEqual([
      '/guides/how-to-order-team-kits',
      '/guides/garment-printing-methods',
      '/guides/sportswear-fabrics-and-weights',
    ])
    // A line page with no guides of its own fails loudly instead of borrowing the ball's.
    expect(() =>
      rangeGuidePaths({ ...(football as (typeof FAMILY_PAGES)[number]), path: '/new-line' }),
    ).toThrow(/no guides/)
  })

  it('links a case study that is published from this repository', () => {
    const file = join(import.meta.dirname, '..', '..', '..', '..', 'scripts', 'case-studies')
    const expected = [
      ['/custom-teamwear-manufacturer', 'dutch-sports-club-team-kits-and-windbreakers'],
      ['/custom-activewear-manufacturer', 'us-activewear-brand-hoodies-and-t-shirts'],
      ['/custom-outerwear-manufacturer', 'dutch-sports-club-team-kits-and-windbreakers'],
      ['/private-label-casual-wear-manufacturer', 'us-activewear-brand-hoodies-and-t-shirts'],
      ['/custom-football-kit-manufacturer', 'dutch-sports-club-team-kits-and-windbreakers'],
      ['/custom-hoodie-and-tracksuit-manufacturer', 'us-activewear-brand-hoodies-and-t-shirts'],
    ] as const
    for (const [path, slug] of expected) {
      const en = FAMILY_PAGES.find((page) => page.path === path)
      const ru = FAMILY_PAGES_RU.find((page) => page.path === path)
      expect(en?.caseStudy?.path, `en ${path}`).toBe(`/case-studies/${slug}`)
      expect(ru?.caseStudy?.path, `ru ${path}`).toBe(`/case-studies/${slug}`)
      expect(existsSync(join(file, `${slug}.json`)), slug).toBe(true)
    }
    // NEGATIVE CONTROL: a slug with no file is seen.
    expect(existsSync(join(file, 'no-such-case-study.json'))).toBe(false)
  })

  // Owner, 2026-12-06: socks come from partner makers (the team kits guide says so), never "made".
  it('says socks come from partner makers, in both languages', () => {
    const socks = football?.makes.find((entry) => entry.group === 'Socks')
    expect(socks?.garments).toMatch(/partner makers/)
    expect(socks?.plain).toBe(true)
    const kit = football?.questions.find((entry) => entry.question === 'What counts as a kit?')
    expect(kit?.answer).toMatch(/Socks come from our partner makers/)
    const ru = FAMILY_PAGES_RU.find((page) => page.path === FOOTBALL_PAGE)
    expect(ru?.makes.find((entry) => entry.group === 'Гетры')?.garments).toMatch(
      /партнёрских фабрик/,
    )
  })

  it('opens and leads with "football kit", and says "soccer" in its words (owner, answer 3)', () => {
    expect(football?.title).toBe('Custom Football Kit Manufacturer Pakistan')
    expect(football?.lede).toMatch(/\bsoccer\b/)
  })
})

describe('the activewear page Pakistan sourcing, duty and shipping copy', () => {
  const ACTIVEWEAR_PATH = '/custom-activewear-manufacturer'
  const activewear = FAMILY_PAGES.find((page) => page.path === ACTIVEWEAR_PATH)
  const activewearRu = FAMILY_PAGES_RU.find((page) => page.path === ACTIVEWEAR_PATH)

  const hasEnPakistanHeadings = (page: (typeof FAMILY_PAGES)[number] | undefined) =>
    /pakistan/i.test(`${page?.heading ?? ''} ${page?.headingAccent ?? ''}`) &&
    /sialkot|pakistan/i.test(page?.makesHeading ?? '')

  const hasEnPakistanFaqs = (questions: readonly { question: string; answer: string }[]) => {
    const duty = questions.find(
      (entry) =>
        /pakistan/i.test(entry.question) &&
        /GSP\+/.test(entry.answer) &&
        /DCTS/.test(entry.answer) &&
        /Section 301/.test(entry.answer) &&
        entry.answer.includes(guideAt(COUNTRY_GUIDE_PATH).title),
    )
    const shipping = questions.find(
      (entry) =>
        /ship/i.test(entry.question) &&
        /pakistan/i.test(entry.question) &&
        /EXW/.test(entry.answer) &&
        /DDP/.test(entry.answer) &&
        /certificate of origin/i.test(entry.answer),
    )
    return Boolean(duty && shipping)
  }

  const hasRuPakistanTitle = (title: string | undefined) =>
    Boolean(title && /пакистан/i.test(title) && `${title}${BRAND_SUFFIX}`.length <= TITLE_MAX)

  const hasRuPakistanHeadings = (page: (typeof FAMILY_PAGES_RU)[number] | undefined) =>
    /пакистан/i.test(`${page?.heading ?? ''} ${page?.headingAccent ?? ''}`) &&
    /сиалкот|пакистан/i.test(page?.makesHeading ?? '')

  const hasRuPakistanFaqs = (questions: readonly { question: string; answer: string }[]) => {
    const duty = questions.find(
      (entry) =>
        /пакистан/i.test(entry.question) &&
        /GSP\+/.test(entry.answer) &&
        /DCTS/.test(entry.answer) &&
        /301/.test(entry.answer) &&
        entry.answer.includes(guideAtRu(COUNTRY_GUIDE_PATH).title),
    )
    const shipping = questions.find(
      (entry) =>
        /доставляете/i.test(entry.question) &&
        /пакистан/i.test(entry.question) &&
        /EXW/.test(entry.answer) &&
        /DDP/.test(entry.answer) &&
        /сертификат происхождения/i.test(entry.answer),
    )
    return Boolean(duty && shipping)
  }

  it('surfaces Pakistan and Sialkot in EN activewear headings and duty/shipping FAQs', () => {
    expect(hasEnPakistanHeadings(activewear)).toBe(true)
    expect(hasEnPakistanFaqs(activewear?.questions ?? [])).toBe(true)
    // NEGATIVE CONTROLS: stripping Pakistan from headings or dropping the duty FAQ is caught.
    expect(
      hasEnPakistanHeadings(
        activewear
          ? {
              ...activewear,
              headingAccent: 'made to your spec.',
              makesHeading: 'What we make for active brands',
            }
          : undefined,
      ),
    ).toBe(false)
    expect(
      hasEnPakistanFaqs(
        (activewear?.questions ?? []).filter((entry) => !/import duties/i.test(entry.question)),
      ),
    ).toBe(false)
  })

  it('includes Пакистан in RU activewear title (<= 46 raw chars), headings and FAQs', () => {
    expect(hasRuPakistanTitle(activewearRu?.title)).toBe(true)
    expect(hasRuPakistanHeadings(activewearRu)).toBe(true)
    expect(hasRuPakistanFaqs(activewearRu?.questions ?? [])).toBe(true)
    // NEGATIVE CONTROLS: omitting Пакистан from the title or dropping the shipping FAQ is caught.
    expect(hasRuPakistanTitle('Контрактный пошив одежды для фитнеса СТМ')).toBe(false)
    expect(
      hasRuPakistanHeadings(
        activewearRu
          ? {
              ...activewearRu,
              headingAccent: 'по вашему ТЗ.',
              makesHeading: 'Что мы шьём для спортивных брендов',
            }
          : undefined,
      ),
    ).toBe(false)
    expect(
      hasRuPakistanFaqs(
        (activewearRu?.questions ?? []).filter((entry) => !/доставляете/i.test(entry.question)),
      ),
    ).toBe(false)
  })
})

describe('the six non-activewear buyer pages Pakistan titles, headings, export and accessories FAQs', () => {
  const NON_ACTIVEWEAR_PATHS = [
    '/custom-teamwear-manufacturer',
    '/custom-outerwear-manufacturer',
    '/private-label-casual-wear-manufacturer',
    '/custom-sports-accessories-manufacturer',
    '/custom-soccer-ball-manufacturer',
    '/custom-football-kit-manufacturer',
  ] as const

  const hasEnExportFaqs = (questions: readonly { question: string; answer: string }[]) => {
    const duty = questions.find(
      (entry) =>
        /import duty/i.test(entry.question) &&
        /pakistan/i.test(entry.question) &&
        /EXW/.test(entry.answer) &&
        /DDP/.test(entry.answer) &&
        entry.answer.includes(guideAt(COUNTRY_GUIDE_PATH).title),
    )
    const shipping = questions.find(
      (entry) =>
        entry.question === 'Where do you ship?' &&
        /Sialkot, Pakistan/i.test(entry.answer) &&
        /EXW/.test(entry.answer) &&
        /DDP/.test(entry.answer) &&
        /certificate of origin/i.test(entry.answer),
    )
    return Boolean(duty && shipping)
  }

  const hasRuExportFaqs = (questions: readonly { question: string; answer: string }[]) => {
    const duty = questions.find(
      (entry) =>
        /пошлин/i.test(entry.question) &&
        /пакистан/i.test(entry.question) &&
        /EXW/.test(entry.answer) &&
        /DDP/.test(entry.answer) &&
        entry.answer.includes(guideAtRu(COUNTRY_GUIDE_PATH).title),
    )
    const shipping = questions.find(
      (entry) =>
        entry.question === 'Куда вы доставляете?' &&
        /Сиалкота, Пакистан/i.test(entry.answer) &&
        /EXW/.test(entry.answer) &&
        /DDP/.test(entry.answer) &&
        /сертификат происхождения/i.test(entry.answer),
    )
    return Boolean(duty && shipping)
  }

  it('includes Pakistan in title and headingAccent plus export/duty FAQs on all 6 EN pages', () => {
    for (const path of NON_ACTIVEWEAR_PATHS) {
      const page = FAMILY_PAGES.find((entry) => entry.path === path)
      expect(page, path).toBeDefined()
      expect(page?.title, path).toMatch(/Pakistan/)
      expect(page?.title, path).toMatch(LEADS_WITH_SEARCH_TERM)
      expect(page?.title, path).toMatch(/Manufacturer/)
      expect(`${page?.title ?? ''}${BRAND_SUFFIX}`.length, path).toBeLessThanOrEqual(TITLE_MAX)
      expect(page?.headingAccent, path).toContain('Pakistan')
      expect(hasEnExportFaqs(page?.questions ?? []), path).toBe(true)
    }
    // NEGATIVE CONTROL: dropping the shared export duty FAQ is caught.
    const teamwear = FAMILY_PAGES.find((entry) => entry.path === '/custom-teamwear-manufacturer')
    expect(
      hasEnExportFaqs(
        (teamwear?.questions ?? []).filter((entry) => !/import duty/i.test(entry.question)),
      ),
    ).toBe(false)
  })

  it('includes Пакистан in title and headingAccent plus export/duty FAQs on all 6 RU pages', () => {
    for (const path of NON_ACTIVEWEAR_PATHS) {
      const page = FAMILY_PAGES_RU.find((entry) => entry.path === path)
      expect(page, path).toBeDefined()
      expect(page?.title, path).toMatch(/Пакистан/i)
      expect(`${page?.title ?? ''}${BRAND_SUFFIX}`.length, path).toBeLessThanOrEqual(TITLE_MAX)
      expect(page?.headingAccent, path).toMatch(/Пакистан/i)
      expect(hasRuExportFaqs(page?.questions ?? []), path).toBe(true)
    }
    // NEGATIVE CONTROL: reverting 'Куда вы доставляете?' to 'По всему миру.' is caught.
    const teamwearRu = FAMILY_PAGES_RU.find(
      (entry) => entry.path === '/custom-teamwear-manufacturer',
    )
    expect(
      hasRuExportFaqs(
        (teamwearRu?.questions ?? []).map((entry) =>
          entry.question === 'Куда вы доставляете?'
            ? { ...entry, answer: 'По всему миру.' }
            : entry,
        ),
      ),
    ).toBe(false)
  })

  it('includes at least three category-specific accessories FAQs on EN and RU accessories pages', () => {
    const enAcc = FAMILY_PAGES.find(
      (entry) => entry.path === '/custom-sports-accessories-manufacturer',
    )
    const ruAcc = FAMILY_PAGES_RU.find(
      (entry) => entry.path === '/custom-sports-accessories-manufacturer',
    )
    // Subtract FILES_QUESTION (1) + EXPORT_DUTY_QUESTION (1) + ACCESSORY_SHARED_QUESTIONS (2) = 4
    expect((enAcc?.questions.length ?? 0) - 4).toBeGreaterThanOrEqual(3)
    expect((ruAcc?.questions.length ?? 0) - 4).toBeGreaterThanOrEqual(3)
    const enOwnText = (enAcc?.questions.slice(0, -4) ?? [])
      .map((entry) => `${entry.question} ${entry.answer}`)
      .join(' ')
    expect(enOwnText).toContain('50 pieces per style')
    expect(enOwnText).toMatch(/bags, caps, socks and gloves/i)
  })

  it('provides a populated two-column specTable on all 12 commercial pages in EN and RU', () => {
    expect(FAMILY_PAGES).toHaveLength(12)
    expect(FAMILY_PAGES_RU).toHaveLength(12)
    for (const [label, pages] of [
      ['en', FAMILY_PAGES],
      ['ru', FAMILY_PAGES_RU],
    ] as const) {
      for (const page of pages) {
        expect(page.specTable, `${label} ${page.path} missing specTable`).toBeDefined()
        const table = page.specTable!
        expect(table.caption.trim().length, `${label} ${page.path} caption`).toBeGreaterThan(0)
        expect(table.columns, `${label} ${page.path} columns`).toHaveLength(2)
        expect(table.rows.length, `${label} ${page.path} rows`).toBeGreaterThanOrEqual(2)
        for (const row of table.rows) {
          expect(row, `${label} ${page.path} row width`).toHaveLength(table.columns.length)
          for (const cell of row) {
            expect(cell.trim().length, `${label} ${page.path} non-empty cell`).toBeGreaterThan(0)
          }
        }
        const tableText = [table.caption, ...table.columns, ...table.rows.flat()].join(' ')
        expect(tableText, `${label} ${page.path} must not mention monthly capacity`).not.toMatch(
          /100[, ]?000|pieces per month|в месяц/i,
        )
        expect(tableText, `${label} ${page.path} must not mention bulk lead time`).not.toMatch(
          /2\s*[–-]\s*4\s*(?:weeks|недел)/i,
        )
      }
    }
  })

  it('expands /custom-sports-accessories-manufacturer lede to 40–80 words in EN and RU', () => {
    const enAcc = FAMILY_PAGES.find(
      (entry) => entry.path === '/custom-sports-accessories-manufacturer',
    )
    const ruAcc = FAMILY_PAGES_RU.find(
      (entry) => entry.path === '/custom-sports-accessories-manufacturer',
    )
    const countWords = (value: string) => value.trim().split(/\s+/).filter(Boolean).length
    const enWords = countWords(enAcc?.lede ?? '')
    const ruWords = countWords(ruAcc?.lede ?? '')
    expect(enWords).toBeGreaterThanOrEqual(40)
    expect(enWords).toBeLessThanOrEqual(80)
    expect(ruWords).toBeGreaterThanOrEqual(40)
    expect(ruWords).toBeLessThanOrEqual(80)
  })
})

describe('casual wear & sports accessories alignment + wave-1 product-line pages', () => {
  const WAVE_1_PATHS = [
    '/custom-american-football-uniform-manufacturer',
    '/custom-leggings-and-sports-bra-manufacturer',
    '/custom-hoodie-and-tracksuit-manufacturer',
    '/custom-sublimation-sportswear-manufacturer',
    '/low-moq-sportswear-manufacturer',
  ] as const

  it('aligns casual wear title, eyebrow, heading, lede, and makesHeading around streetwear and casual wear (EN & RU)', () => {
    const en = FAMILY_PAGES.find((p) => p.path === '/private-label-casual-wear-manufacturer')
    const ru = FAMILY_PAGES_RU.find((p) => p.path === '/private-label-casual-wear-manufacturer')
    expect(en?.title).toMatch(/streetwear/i)
    expect(en?.eyebrow).toMatch(/streetwear/i)
    expect(en?.heading).toMatch(/streetwear/i)
    expect(en?.lede).toMatch(/streetwear/i)
    expect(en?.makesHeading).toMatch(/streetwear/i)
    expect(ru?.title).toMatch(/стритвир/i)
    expect(ru?.eyebrow).toMatch(/стритвир/i)
    expect(ru?.heading).toMatch(/стритвир/i)
    expect(ru?.lede).toMatch(/стритвир/i)
  })

  it('aligns sports accessories title, heading, description, and lede to the 4 live 3D soccer balls plus made-to-order accessories (EN & RU)', () => {
    const en = FAMILY_PAGES.find((p) => p.path === '/custom-sports-accessories-manufacturer')
    const ru = FAMILY_PAGES_RU.find((p) => p.path === '/custom-sports-accessories-manufacturer')
    expect(en?.title).toBe('Custom Sports Gear Manufacturer Pakistan')
    expect(en?.heading).toMatch(/soccer balls and sports accessories/i)
    expect(en?.description).toMatch(/soccer balls/i)
    expect(en?.lede).toMatch(/five size 5 soccer balls/i)
    expect(ru?.heading).toMatch(/футбольные мячи и спортивные аксессуары/i)
    expect(ru?.lede).toMatch(/пять футбольных мячей/i)
  })

  it('launches all 5 wave-1 product-line and capability pages in EN and RU with matching productLine filters', () => {
    const sampleGarmentTypes: Record<(typeof WAVE_1_PATHS)[number], string[]> = {
      '/custom-american-football-uniform-manufacturer': [
        "Men's American Football Jersey",
        "Women's American Football Jersey",
        "Men's American Football Uniform",
      ],
      '/custom-leggings-and-sports-bra-manufacturer': [
        'High-Support Sports Bra',
        "Women's Compression Yoga Tights",
        "Women's Yoga Tights",
      ],
      '/custom-hoodie-and-tracksuit-manufacturer': [
        "Women's Crop Hoodie",
        "Men's Tracksuit",
        "Men's Full-Zip Tracksuit",
        "Men's Half-Zip Fleece Pullover",
        'Sweatshirt',
      ],
      '/custom-sublimation-sportswear-manufacturer': [
        'Sublimated Windbreaker Jacket',
        'Soccer Jersey',
        "Men's American Football Uniform",
      ],
      '/low-moq-sportswear-manufacturer': [
        'High-Support Sports Bra',
        'Soccer Jersey',
        "Women's Crop Hoodie",
        "Men's Softshell Jacket",
      ],
    }

    for (const path of WAVE_1_PATHS) {
      const en = FAMILY_PAGES.find((p) => p.path === path)
      const ru = FAMILY_PAGES_RU.find((p) => p.path === path)
      expect(en, `EN missing ${path}`).toBeDefined()
      expect(ru, `RU missing ${path}`).toBeDefined()
      expect(en?.productLine, `EN ${path} missing productLine`).toBeDefined()
      for (const garmentType of sampleGarmentTypes[path]) {
        expect(
          en?.productLine?.words.test(garmentType),
          `${path} should match ${garmentType}`,
        ).toBe(true)
      }
    }
  })

  // 25 Dec 2026: "soccer ball" was added to the English low-MOQ rule only, so the Russian page left out Kaizen.
  it('leaves the skin-suit off the sublimation page: it is screen printed (owner, 1 Jan 2027)', () => {
    for (const pages of [FAMILY_PAGES, FAMILY_PAGES_RU]) {
      const page = pages.find(({ path }) => path === '/custom-sublimation-sportswear-manufacturer')
      expect(page?.productLine?.words.test("Women's Cycling Skinsuit")).toBe(false)
      expect(JSON.stringify(page)).not.toMatch(/skin-?suit|велокомбинезон/i)
    }
  })

  it('picks the same products in both languages', () => {
    const rules = (pages: readonly (typeof FAMILY_PAGES)[number][]) =>
      Object.fromEntries(pages.map((page) => [page.path, String(page.productLine?.words)]))
    expect(rules(FAMILY_PAGES_RU)).toEqual(rules(FAMILY_PAGES))
  })

  it('never mentions monthly capacity or bulk lead time on any EN or RU commercial landing page', () => {
    for (const page of [...FAMILY_PAGES, ...FAMILY_PAGES_RU]) {
      const text = everyWord(page)
      expect(text, `${page.path} mentions monthly capacity`).not.toMatch(
        /100[\s,\u00a0]000|pieces per month|изделий в месяц/i,
      )
      expect(text, `${page.path} mentions bulk lead time`).not.toMatch(
        /\b2\s*[–-]\s*4\s*(?:weeks|недел)/i,
      )
    }
  })
})

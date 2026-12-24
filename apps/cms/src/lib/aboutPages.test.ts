import { describe, expect, it } from 'vitest'
import { ABOUT } from './aboutCopy'
import {
  CUTTING_LINES,
  FACTS,
  LEAD_TIME,
  PRECISION_MACHINES,
  SAMPLE_TIME,
  SHIPS_TO,
  SITE_COMPANY,
} from './companyFacts'
import { ABOUT_PORTRAITS, FACTORY_PHOTOS, WHOLE_PHOTOS } from './factoryPhotos'
import { AUTHORS } from './bylines'
import { ENVIRONMENTAL_LINES, ABOUT_FACTORY_PATHS, ABOUT_PAGE, FACTORY_PAGE } from './aboutPages'
import { ABOUT_PAGE_RU } from './aboutPages.ru'
import { DESCRIPTION_MAX, DESCRIPTION_MIN, TITLE_MAX } from '../../../../scripts/seo-page-rules.mjs'

/**
 * The about and factory pages' words (the about-factory build, 2026-10-09), held as
 * `companyPages.test.ts` holds the other company pages: the owner approved every word on
 * 2026-10-09, so a change to a sentence here is a change the owner has not seen. The site-wide
 * claims (no founding date, no year count, no "certified") are `siteFacts.test.ts`'s, which walks
 * this module like the other copy modules.
 */
const BRAND_SUFFIX = ' | RUN APPAREL'
const factValue = (prefix: string) =>
  FACTS.find((fact) => fact.label.startsWith(prefix))?.value ?? ''

describe('what a search result shows', () => {
  for (const page of [ABOUT_PAGE, FACTORY_PAGE]) {
    it(`${page.path}: the whole title fits and the description can be the snippet`, () => {
      expect(`${page.title}${BRAND_SUFFIX}`.length).toBeLessThanOrEqual(TITLE_MAX)
      expect(page.description.length).toBeGreaterThanOrEqual(DESCRIPTION_MIN)
      expect(page.description.length).toBeLessThanOrEqual(DESCRIPTION_MAX)
    })
  }
})

describe("the owner's approved words stay word for word", () => {
  it('1904–1980 keeps the owner’s words of 2026-10-09 exactly', () => {
    expect(ABOUT_PAGE.people.generations[0].years[2].body).toBe(
      "Allah Ditta Ghafuree helps scale Pakistan's daily football output to 200,000. He starts Sandal Trading Corporation in 1942 and renames it Loyal Sports in 1952. The family was exporting to Europe by 1958.",
    )
  })

  it('the factory label is built from the shared address, in normal letters (VA-44)', () => {
    expect(FACTORY_PAGE.label).toBe('[ 13 Km Daska Road · Sialkot · Pakistan ]')
    const letters = FACTORY_PAGE.label.replace(/[^A-Za-z]/g, '')
    expect(letters).not.toBe(letters.toUpperCase())
  })
})

/*
 * The look-and-feel audit of 2026-11-28: the owner said the page "feels like AI slop" and took out the
 * mission quote, the word strip, the six-figure band, the facts table and the three department cards.
 * On 2026-12-24 he found the page "incomplete" and chose version A of three: today's works and their
 * numbers come back, each under its own photo, and those five blocks do not.
 */
describe('version A (owner, 2026-12-24)', () => {
  it('brings back none of the blocks he removed on 28 November', () => {
    for (const key of ['mission', 'marquee', 'factsBand', 'factsTable', 'timeline'])
      expect(Object.keys(ABOUT_PAGE), key).not.toContain(key)
    expect(Object.keys(ABOUT_PAGE.people)).not.toContain('cards')
  })

  it('the certificates heading is plain words, not "ecosystem"', () => {
    expect(ABOUT_PAGE.certificates.heading).toBe('Audits and certificates')
  })

  it('today’s numbers are the constants, each once, with the home page’s own sentence', () => {
    expect(ABOUT_PAGE.floor.body).toBe(ABOUT.body)
    expect(ABOUT_PAGE.floor.figures.map(({ value }) => value)).toEqual([
      factValue('People'),
      PRECISION_MACHINES.value,
      CUTTING_LINES.value,
      factValue('Pieces per month'),
      factValue('Sq m'),
    ])
  })

  it('a first order is told in the approved sentences', () => {
    expect(ABOUT_PAGE.order.lead).toBe(
      'Our standard minimum is 250 pieces per style. For a first order, you can start with a test run of 50 pieces per style.',
    )
    expect(ABOUT_PAGE.order.steps.map(({ body }) => body)).toEqual([
      SAMPLE_TIME,
      '',
      LEAD_TIME,
      SHIPS_TO,
    ])
  })

  it('every picture it names is in the register', () => {
    const known = new Set([
      ...FACTORY_PHOTOS.map(({ slug }) => slug),
      ...WHOLE_PHOTOS.map(({ slug }) => slug),
      // The hero's square crop, drawn again over the third generation.
      'works-front-tall',
    ])
    for (const { photo } of [...ABOUT_PAGE.floor.figures, ...ABOUT_PAGE.people.generations])
      expect(known.has(photo), photo).toBe(true)
  })
})

/*
 * Corrected by the owner on 2026-12-24 ("Currently what you have in about is wrong"): the page had his
 * sons second and M. Iqbal Sandal third. M. Iqbal Sandal is the second generation. Later that day he
 * added who founded what: Allah Ditta Ghafuree started Sandal Trading Corporation and renamed it Loyal
 * Sports (the page credited his sons); M. Iqbal Sandal joined it, then founded DURUS INDUSTRIES with his
 * sons, Jamshaid Iqbal and Junaid Iqbal, who are the third generation.
 */
describe('the four generations, as the owner corrected them on 24 December 2026', () => {
  it('are in the order he confirmed, the names in Latin letters in both languages', () => {
    const names = ABOUT_PAGE.people.generations.map((step) => step.name)
    expect(names).toEqual([
      'Allah Ditta Ghafuree',
      'M. Iqbal Sandal',
      'Jamshaid Iqbal and Junaid Iqbal',
      AUTHORS.hateem.name,
    ])
    expect(ABOUT_PAGE_RU.people.generations.map((step) => step.name)).toEqual(
      names.map((name) => name.replace(' and ', ' и ')),
    )
    expect(ABOUT_PAGE.people.generations[3].years[0].body).toContain(AUTHORS.hateem.jobTitle)
  })

  it('say who started, joined and founded what, in both languages', () => {
    for (const page of [ABOUT_PAGE, ABOUT_PAGE_RU]) {
      const [first, second, third] = page.people.generations.map((step) =>
        step.years.map(({ body }) => body).join(' '),
      )
      expect(first).toMatch(/Sandal Trading Corporation.*Loyal Sports/)
      expect(second).toContain('Loyal Sports')
      for (const name of [SITE_COMPANY, 'Jamshaid Iqbal', 'Junaid Iqbal'])
        expect(second).toContain(name)
      expect(third).toContain(SITE_COMPANY)
    }
    // Loyal Sports was never his sons' company, in either language.
    expect(JSON.stringify([ABOUT_PAGE, ABOUT_PAGE_RU])).not.toMatch(/His sons|Его сыновья/)
  })

  /*
   * A picture must not claim a year it does not have (owner's brief, 2026-12-24). Only the two archive
   * portraits stand over years without a word; today's building over "1992" says "The building today",
   * and the old ball, whose age nobody knows, says so.
   */
  it('a picture over a past year is a portrait of the time, or says what it is', () => {
    for (const page of [ABOUT_PAGE, ABOUT_PAGE_RU]) {
      const silent = page.people.generations
        .filter((step) => step.years.some(({ year }) => /\d{4}/.test(year)) && !('note' in step))
        .map((step) => step.photo)
      expect(silent).toEqual([...ABOUT_PORTRAITS])
      expect(page.people.balls.note).not.toMatch(/\d/)
    }
  })
})

describe('the numbers come from the constants', () => {
  it('the factory description’s floor area is the FACTS value', () => {
    expect(FACTORY_PAGE.description).toContain(`${factValue('Sq m')} sq m`)
    expect(FACTORY_PAGE.description).not.toMatch(/sq\.?\s*ft/i)
  })

  it('the environmental lines are the policy’s own, not a second copy typed here', () => {
    expect(ENVIRONMENTAL_LINES.length).toBe(4)
    expect(ENVIRONMENTAL_LINES[0]).toContain('Solar panels on the roof')
  })
})

/*
 * The owner's rule: a page says nothing twice (2026-10-15). The site check of 2026-10-26 found
 * About printing 100,000, 200 and 200+ twice and Factory its solar share twice; the owner chose
 * the count-up band and the stat as each figure's one place.
 */
describe('a figure is said once per page', () => {
  /** True when `text` holds `figure` as a whole number ("200" is not in "200,000"). */
  const holds = (text: string, figure: string) =>
    new RegExp(`(^|[^\\d,.])${figure.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\d,])`).test(text)

  // About's numbers came back on 2026-12-24, each under its own photo and nowhere else on the page.
  it('About: each of today’s numbers is on the page once', () => {
    const { floor, ...rest } = ABOUT_PAGE
    for (const { value } of floor.figures) {
      const others = [...floor.figures.filter((figure) => figure.value !== value), rest]
      // "3" and "200" are too short to look for alone; the rest of the page never types the others.
      if (value.length > 3)
        expect(holds(JSON.stringify(others), value), `"${value}" is said twice`).toBe(false)
    }
    expect(JSON.stringify(rest)).not.toMatch(/200 people|200\+|three cutting|3 cutting/i)
  })

  it('Factory: the "How we run it" lines leave the solar share to the stat', () => {
    expect(FACTORY_PAGE.howWeRunIt.stat).toBe('About 83%')
    for (const line of FACTORY_PAGE.howWeRunIt.lines) expect(line).not.toContain('83%')
    expect(FACTORY_PAGE.howWeRunIt.lines.length).toBe(ENVIRONMENTAL_LINES.length - 1)
  })
})

describe('every photo and link the pages name exists', () => {
  const slugs = new Set(FACTORY_PHOTOS.map((photo) => photo.slug))

  it('stage and gallery photos are factory photos', () => {
    for (const stage of FACTORY_PAGE.walkthrough.stages) {
      for (const slug of stage.photos) expect(slugs.has(slug), slug).toBe(true)
    }
    for (const set of FACTORY_PAGE.gallery.sets) {
      expect(set.photos.length, `${set.label} has no photos`).toBeGreaterThan(0)
      for (const slug of set.photos) expect(slugs.has(slug), slug).toBe(true)
    }
  })

  it('links only to pages this site serves', () => {
    const known = new Set([
      '/',
      '/contact',
      '/guides/how-a-private-label-order-works',
      '/policies/environmental',
      // All seven buyer pages `whatWeMake` links (the copy guard's own known list).
      '/custom-teamwear-manufacturer',
      '/custom-football-kit-manufacturer',
      '/custom-activewear-manufacturer',
      '/private-label-casual-wear-manufacturer',
      '/custom-outerwear-manufacturer',
      '/custom-soccer-ball-manufacturer',
      '/custom-sports-accessories-manufacturer',
      ...ABOUT_FACTORY_PATHS,
    ])
    const links = [
      ...ABOUT_PAGE.whatWeMake.links.map((link) => link.href),
      ABOUT_PAGE.whatWeMake.also.link.href,
      ABOUT_PAGE.crossLink.href,
      FACTORY_PAGE.walkthrough.close.href,
      FACTORY_PAGE.howWeRunIt.link.href,
      FACTORY_PAGE.crossLink.href,
    ]
    for (const href of links) expect(known.has(href), href).toBe(true)
  })
})

/**
 * The headline as drawn: the plain words, then the one serif-accent word. The accent is part of
 * the sentence, never a repeat of its last word — the first build drew "Inside the factory
 * factory" on the page and on its share card (caught in the picture check, 2026-10-09).
 */
describe('each headline reads its approved words once', () => {
  const drawn = (words: string, accent: string) => `${words} ${accent}`.toLowerCase()

  it('/about: "Since 1889 still running"', () => {
    const { partLeft, partRight, accent } = ABOUT_PAGE.hero
    expect(drawn(`${partLeft} ${partRight}`, accent)).toBe('since 1889 still running')
  })

  it('/inside-the-factory: "Inside the factory"', () => {
    const { heading, accent } = FACTORY_PAGE.hero
    expect(drawn(heading, accent)).toBe('inside the factory')
  })
})

/**
 * The owner's garment wash tests (2026-11-05): shrinkage, colorfastness to washing and appearance
 * after washing, named in the quality stage and nowhere as a promise of a result. The fabric stage
 * already names colorfastness and shrinkage for incoming fabric; this stage is the finished garment.
 */
describe('the quality stage names the garment wash tests', () => {
  const quality = FACTORY_PAGE.walkthrough.stages[4]

  it('names all three tests, as tests and not as results', () => {
    expect(quality.title).toContain('Quality Assurance')
    expect(quality.body).toContain(
      'Finished garments are wash-tested for shrinkage, colorfastness to washing and appearance after washing.',
    )
    expect(quality.body).not.toMatch(/guarantee|promise|never shrink|will not fade/i)
  })
})

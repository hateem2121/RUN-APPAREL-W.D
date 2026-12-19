import { describe, expect, it } from 'vitest'
import { FACTS, PRECISION_MACHINES, CUTTING_LINES } from './companyFacts'
import { FACTORY_PHOTOS } from './factoryPhotos'
import { AUTHORS } from './bylines'
import { ENVIRONMENTAL_LINES, ABOUT_FACTORY_PATHS, ABOUT_PAGE, FACTORY_PAGE } from './aboutPages'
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
  it('timeline card 3 keeps the owner’s words of 2026-10-09 exactly', () => {
    expect(ABOUT_PAGE.timeline.entries[2].body).toBe(
      "Allah Ditta Ghafuree helps scale Pakistan's daily football output to 200,000. His sons extend the reach: Sandal Trading Corporation in 1942, Loyal Sports in 1952. They were exporting to Europe by 1958.",
    )
  })

  it('the factory label is built from the shared address, in normal letters (VA-44)', () => {
    expect(FACTORY_PAGE.label).toBe('[ 13 Km Daska Road · Sialkot · Pakistan ]')
    const letters = FACTORY_PAGE.label.replace(/[^A-Za-z]/g, '')
    expect(letters).not.toBe(letters.toUpperCase())
  })
})

/*
 * The look-and-feel audit of 2026-11-28: the owner said the page "feels like AI slop" and chose,
 * that day, what goes (his answers to four questions). Gone: the mission quote, the word strip,
 * the six-figure band and the facts table (every figure and row is on the home page or in the
 * footer: the site says nothing twice), the three department cards, and the closing "Tell us what
 * you're making" (the footer asks the same). The four department-and-name boxes became the family
 * line, in the order the owner confirmed: Allah Ditta Ghafuree, his sons, M. Iqbal Sandal, and
 * M. Hateem Jamshaid. Every name but the owner's is already in the timeline, so the line invents
 * no one; the owner's is the guides' byline.
 */
describe('the 28 November rework (owner, 2026-11-28)', () => {
  it('the mission, the word strip, the figures band and the facts table are gone', () => {
    for (const key of ['mission', 'marquee', 'factsBand', 'factsTable'])
      expect(Object.keys(ABOUT_PAGE), key).not.toContain(key)
  })

  it('the certificates heading is plain words, not "ecosystem"', () => {
    expect(ABOUT_PAGE.certificates.heading).toBe('Audits and certificates')
  })

  it('the people are the four generations, in the order the owner confirmed', () => {
    const { generations } = ABOUT_PAGE.people
    expect(Object.keys(ABOUT_PAGE.people)).not.toContain('cards')
    expect(generations.map((step) => step.name)).toEqual([
      'Allah Ditta Ghafuree',
      'His sons',
      'M. Iqbal Sandal',
      AUTHORS.hateem.name,
    ])
    expect(generations[3]?.line).toContain(AUTHORS.hateem.jobTitle)
  })

  it('names no one the timeline does not already name', () => {
    const timeline = ABOUT_PAGE.timeline.entries.map((entry) => entry.body).join(' ')
    for (const step of ABOUT_PAGE.people.generations.slice(0, 3))
      expect(timeline, step.name).toContain(step.name)
    // The sons' two companies and their years, as card 3 writes them.
    expect(timeline).toContain('Sandal Trading Corporation in 1942, Loyal Sports in 1952')
    expect(ABOUT_PAGE.people.generations[1]?.when).toBe('1942 · 1952')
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

  // About's band and table left the page on 2026-11-28: the home page and the footer hold their
  // figures. What stays is that About types none of them back in.
  it('About: no capacity figure is typed back into the page', () => {
    const words = JSON.stringify(ABOUT_PAGE)
    for (const value of [
      factValue('Pieces per month'),
      factValue('People'),
      factValue('Sq m'),
      PRECISION_MACHINES.value,
    ])
      expect(holds(words, value), `"${value}" is back on /about`).toBe(false)
    expect(words).not.toMatch(/three cutting/i)
    expect(CUTTING_LINES.value).toBeTruthy()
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

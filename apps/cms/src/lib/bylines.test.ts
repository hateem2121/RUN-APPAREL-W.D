import { createHash } from 'node:crypto'
import { OPENED_BALL_SECTION, openedBallWords } from './openedBall'
import { describe, expect, it } from 'vitest'
import { AUTHORS, BYLINES, authorName, bylineFor } from './bylines'
import { ABOUT_PAGE, FACTORY_PAGE } from './aboutPages'
import { ABOUT_PAGE_RU, FACTORY_PAGE_RU } from './aboutPages.ru'
import { CAREERS_PAGE } from './companyPages'
import { CAREERS_PAGE_RU } from './companyPages.ru'
import { DIAGRAM_WORDS } from './guideDiagrams'
import { DIAGRAM_WORDS_RU } from './guideDiagrams.ru'
import { LIBRARY_GUIDES_RU } from './guideLibrary.ru'
import { GUIDES, type Guide } from './guides'
import { GUIDES_RU } from './guides.ru'
import { ORDER_PHASES } from './orderProcess'
import { ORDER_PHASES_RU } from './orderProcess.ru'
import { POLICIES } from './policies'
import { POLICIES_RU } from './policies.ru'

/**
 * The bylines stay true (`bylines.ts`): every page that should have one has one, the writers are
 * the owner's, and no page's words can change while its date stands still.
 *
 * ⚠️ THE FINGERPRINTS ARE THE ONES MEASURED ON 2026-10-08 by rebuilding every earlier version of
 * these pages. A guide's covers what a visitor reads: its title, description, headline, lede and
 * sections, the home page's order steps when it draws them, and the garments it links (added
 * 2026-10-08: absent on a guide with none, so the measured fingerprints of the others hold). A policy's and careers' cover the
 * whole page entry but its address. Change how they are computed and every date is wrong.
 */
const sha = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12)

const diagramsOf = (guide: Guide) => {
  const drawn = guide.sections.flatMap((section) =>
    section.blocks.flatMap((block) =>
      block.kind === 'diagram' ? [DIAGRAM_WORDS[block.diagram]] : [],
    ),
  )
  return drawn.length ? drawn : undefined
}

const guideWords = (guide: Guide) =>
  sha({
    title: guide.title,
    description: guide.description,
    heading: guide.heading,
    headingAccent: guide.headingAccent,
    lede: guide.lede,
    answer: guide.answer,
    sections: guide.sections,
    orderSteps: JSON.stringify(guide.sections).includes('"orderSteps"') ? ORDER_PHASES : undefined,
    // The reference garments a guide links, and the sources it quotes, are part of what it
    // shows (2026-10-08).
    garments: guide.garments,
    sources: guide.sources,
    // A drawn diagram's words live with the drawing (owner, 10 Dec 2026), so they join the guide's
    // here; absent on a guide with none, so the others' fingerprints hold.
    diagrams: diagramsOf(guide),
    // The ORBX ball's seven layers, on the one guide that has them (2 Jan 2027).
    opened: OPENED_BALL_SECTION.startsWith(`${guide.path}#`) ? openedBallWords('en') : undefined,
  })

/*
 * The search title (`metaTitle`) is left out: a policy's date is the day the owner approved its
 * words, and its page prints it as "Last reviewed" (owner, 2026-10-26: a new search title is not a
 * new review). Leaving out a key the measured entries never had keeps their fingerprints.
 */
const pageWords = ({
  path: _path,
  metaTitle: _metaTitle,
  ...visible
}: {
  path: string
  metaTitle?: string
}) => sha(visible)

const PAGES: ReadonlyArray<{ path: string; words: string }> = [
  ...GUIDES.map((guide) => ({ path: guide.path, words: guideWords(guide) })),
  ...POLICIES.map((policy) => ({ path: policy.path, words: pageWords(policy) })),
  { path: CAREERS_PAGE.path, words: pageWords(CAREERS_PAGE) },
  // The about and factory pages (the about-factory build, 2026-10-09): what a visitor reads of
  // them is the pages' whole entry, minus the path.
  { path: ABOUT_PAGE.path, words: pageWords(ABOUT_PAGE) },
  { path: FACTORY_PAGE.path, words: pageWords(FACTORY_PAGE) },
]

const diagramsOfRu = (guide: Guide) => {
  const drawn = guide.sections.flatMap((section) =>
    section.blocks.flatMap((block) =>
      block.kind === 'diagram' ? [DIAGRAM_WORDS_RU[block.diagram]] : [],
    ),
  )
  return drawn.length ? drawn : undefined
}

const guideWordsRu = (guide: Guide) =>
  sha({
    title: guide.title,
    metaTitle: guide.metaTitle,
    description: guide.description,
    heading: guide.heading,
    headingAccent: guide.headingAccent,
    lede: guide.lede,
    answer: guide.answer,
    sections: guide.sections,
    orderSteps: JSON.stringify(guide.sections).includes('"orderSteps"')
      ? ORDER_PHASES_RU
      : undefined,
    garments: guide.garments,
    sources: guide.sources,
    diagrams: diagramsOfRu(guide),
    opened: OPENED_BALL_SECTION.startsWith(`${guide.path}#`) ? openedBallWords('ru') : undefined,
  })

/** Russian byline pages include `metaTitle` so Russian SEO title edits advance Russian dates. */
const pageWordsRu = ({ path: _path, ...visible }: { path: string }) => sha(visible)

const PAGES_RU: ReadonlyArray<{ path: string; words: string }> = [
  ...[...GUIDES_RU, ...LIBRARY_GUIDES_RU].map((guide) => ({
    path: guide.path,
    words: guideWordsRu(guide),
  })),
  ...POLICIES_RU.map((policy) => ({ path: policy.path, words: pageWordsRu(policy) })),
  { path: CAREERS_PAGE_RU.path, words: pageWordsRu(CAREERS_PAGE_RU) },
  { path: ABOUT_PAGE_RU.path, words: pageWordsRu(ABOUT_PAGE_RU) },
  { path: FACTORY_PAGE_RU.path, words: pageWordsRu(FACTORY_PAGE_RU) },
]

describe('bylines', () => {
  if (process.env.PRINT_BYLINE_WORDS)
    console.log(JSON.stringify(Object.fromEntries(PAGES_RU.map((p) => [p.path, p.words]))))

  it('every guide, every policy and the careers page has one, and nothing else does', () => {
    expect(Object.keys(BYLINES).sort()).toEqual(PAGES.map((page) => page.path).sort())
    expect(Object.keys(BYLINES).sort()).toEqual(PAGES_RU.map((page) => page.path).sort())
  })

  it.each(PAGES)('$path: its words have not changed since its date', ({ path, words }) => {
    const byline = BYLINES[path]
    expect(
      byline?.changed.words,
      `${path}'s words changed. In bylines.ts set its changed to { on: <now, ISO with zone>, words: '${words}' }` +
        (path.startsWith('/policies/')
          ? ', and its lastReviewed to the day the owner approved them'
          : ''),
    ).toBe(words)
  })

  it.each(PAGES_RU)(
    '$path (ru): its Russian words have not changed since its date',
    ({ path, words }) => {
      const byline = BYLINES[path]
      expect(
        byline?.changedRu.words,
        `${path}'s Russian words changed. In bylines.ts set its Russian changed to (<now, ISO with zone>, '${words}')`,
      ).toBe(words)
    },
  )

  it('names the writers the owner chose (2026-10-08)', () => {
    const by = (path: string) => (BYLINES[path] ? authorName(BYLINES[path].author) : '')
    for (const path of [
      '/guides/how-a-private-label-order-works',
      '/guides/minimum-order-and-samples',
      '/guides/private-label-packaging',
      '/guides/shipping-and-import-duties',
    ]) {
      expect(by(path)).toBe('Merchandiser, RUN APPAREL')
    }
    expect(by('/guides/garment-printing-methods')).toBe('Production in-charge, RUN APPAREL')
    expect(by('/guides/sportswear-fabrics-and-weights')).toBe('Production in-charge, RUN APPAREL')
    expect(by('/guides/3d-garment-reference')).toBe('M. Hateem Jamshaid')
    expect(by('/guides/cost-to-start-an-activewear-brand')).toBe('M. Hateem Jamshaid')
    expect(by('/guides/pakistan-vs-china-vs-turkey')).toBe('M. Hateem Jamshaid')
    expect(BYLINES['/guides/3d-garment-reference']?.author).toEqual(AUTHORS.hateem)
    for (const policy of POLICIES) expect(by(policy.path)).toBe('HR, RUN APPAREL')
    expect(by('/careers')).toBe('HR, RUN APPAREL')
    expect(by('/about')).toBe('Content Team, RUN APPAREL')
    expect(by('/inside-the-factory')).toBe('Content Team, RUN APPAREL')
  })

  it('dates every page in ISO 8601 with its zone, published first, never in the future (en and ru)', () => {
    const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/
    for (const [path, byline] of Object.entries(BYLINES)) {
      expect(byline.published, path).toMatch(iso)
      expect(byline.changed.on, path).toMatch(iso)
      expect(Date.parse(byline.published), path).not.toBeGreaterThan(Date.parse(byline.changed.on))
      expect(Date.parse(byline.changed.on), path).not.toBeGreaterThan(Date.now())
      expect(byline.changedRu.on, `${path} (ru)`).toMatch(iso)
      expect(Date.parse(byline.published), `${path} (ru)`).not.toBeGreaterThan(
        Date.parse(byline.changedRu.on),
      )
      expect(Date.parse(byline.changedRu.on), `${path} (ru)`).not.toBeGreaterThan(Date.now())
      expect(bylineFor(path, 'en')?.changed).toEqual(byline.changed)
      expect(bylineFor(path, 'ru')?.changed).toEqual(byline.changedRu)
    }
  })

  it('gives a policy the day the owner approved its words', () => {
    for (const policy of POLICIES) {
      expect(BYLINES[policy.path]?.changed.on.slice(0, 10), policy.path).toBe(policy.lastReviewed)
    }
  })
})

/*
 * A Russian page prints each byline role in Russian (the language audit of 2026-11-15 found
 * «Production in-charge, RUN APPAREL» in English on 13 Russian guides). What would have to break:
 * a role added in English with no Russian, or a person's name translated.
 */
describe('bylines on Russian pages', () => {
  it('has Russian for every role and keeps a person’s name as written', () => {
    for (const author of Object.values(AUTHORS)) {
      const ru = authorName(author, 'ru')
      if (author.kind === 'person') expect(ru).toBe(author.name)
      else expect(ru, author.role).toMatch(/[А-яЁё]/)
      expect(authorName(author)).toBe(author.kind === 'person' ? author.name : author.role)
    }
  })
})

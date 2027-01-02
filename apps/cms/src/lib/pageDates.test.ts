import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseSync, Visitor } from 'vite'
import { describe, expect, it } from 'vitest'
import * as aboutCopy from './aboutCopy'
import * as aboutCopyRu from './aboutCopy.ru'
import { BYLINES } from './bylines'
import { CASE_STUDIES_HUB, CASE_STUDY_FACTS, CASE_STUDY_STORY } from './caseStudies'
import {
  CASE_STUDIES_HUB_RU,
  CASE_STUDY_FACT_LABELS_RU,
  CASE_STUDY_STORY_LABELS_RU,
} from './caseStudies.ru'
import { COMMUNITY_PAGE, PRESS_PAGE } from './companyPages'
import { COMMUNITY_PAGE_RU, PRESS_PAGE_RU } from './companyPages.ru'
import * as companyFacts from './companyFacts'
import * as companyFactsRu from './companyFacts.ru'
import { FAQ_BUYER_PAGES, FAQ_GUIDES, FAQ_INDEX, FAQ_TOPIC_LEDE, FAQ_TOPICS } from './faqs'
import { FAQ_INDEX_RU, FAQ_TOPIC_LEDE_RU, FAQ_TOPICS_RU } from './faqs.ru'
import { FAMILIES } from './families'
import { FAMILY_LIST_RU, FAMILY_NAMES_RU, FAMILY_PHOTO_ALT_RU, FAMILY_TEXT_RU } from './families.ru'
import { FAMILY_PAGES, FAMILY_SOON, rangeGuidePaths } from './familyPages'
import { FAMILY_PAGES_RU, FAMILY_SOON_RU } from './familyPages.ru'
import { FILM_WATCH_LINKS, FILM_WATCH_PAGES, filmWatchWords } from './filmWatch'
import { OPENED_BALL_FILM_PAGE, openedBallWords } from './openedBall'
import { GLOSSARY_CATEGORIES, GLOSSARY_INDEX, GLOSSARY_TERMS } from './glossary'
import { GLOSSARY_CATEGORIES_RU, GLOSSARY_INDEX_RU, GLOSSARY_TERMS_RU } from './glossary.ru'
import { LIBRARY_GUIDES_RU } from './guideLibrary.ru'
import { GUIDES, GUIDES_INDEX } from './guides'
import { GUIDES_INDEX_RU, GUIDES_RU } from './guides.ru'
import * as inquiryForm from './inquiryForm'
import * as inquiryFormRu from './inquiryForm.ru'
import { JOURNAL_CLUSTERS, JOURNAL_HUB, JOURNAL_RELATED_PAGES } from './journal'
import { IN_ENGLISH_RU, JOURNAL_CLUSTER_NAMES_RU, JOURNAL_HUB_RU } from './journal.ru'
import { ORDER_PHASES } from './orderProcess'
import { ORDER_PHASES_RU } from './orderProcess.ru'
import { CONTACT_STEPS } from './contactSteps'
import { CONTACT_STEPS_HEADING_RU, CONTACT_STEPS_RU } from './contactSteps.ru'
import { PAGE_DATES, pageDateFor } from './pageDates'
import * as pageDescriptions from './pageDescriptions'
import * as pageDescriptionsRu from './pageDescriptions.ru'
import { POLICIES, POLICIES_INDEX } from './policies'
import { POLICIES_INDEX_RU, POLICIES_RU } from './policies.ru'
import * as press from './press'
import * as pressRu from './press.ru'
import { sitemapFor } from './sitemapEntries'

/**
 * The page dates stay true (`pageDates.ts`): every page the sitemap lists has a date, and no
 * page's words can change while its date stands still. `bylines.test.ts` does the same for the
 * pages with a byline.
 *
 * Each fingerprint covers what the page shows: the copy it reads, as data, and the source of the
 * page and of the components that hold its sentences, with comments and spaces taken out.
 */
const sha = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12)

const APP = join(__dirname, '..', 'app', '(frontend)')
const RU_APP = join(__dirname, '..', 'app', '(ru)', 'ru')
const SITE = join(__dirname, '..', 'components', 'site')

/**
 * Source without its import statements (one line or several): where a page takes a component from
 * is not its words (review of 27 Oct: 17 dates moved when the faster-taps work changed only the
 * `Link` import). Read line by line, so no pattern can backtrack.
 */
const withoutImports = (source: string) => {
  const kept: string[] = []
  let inImport = false
  for (const line of source.split('\n')) {
    if (!inImport && /^import[\s{'"]/.test(line)) inImport = true
    if (!inImport) kept.push(line)
    else if (/(?:from\s*|^import\s*)['"][^'"]*['"];?\s*$/.test(line)) inImport = false
  }
  return kept.join('\n')
}

/**
 * Source with imports, comments, spaces AND RUSSIAN taken out, so none of them moves a date. A
 * component that draws both languages (2026-11-15) holds Russian strings beside the English; the
 * English page's date is about its English words, and a Russian twin shows that same date.
 *
 * The Russian strings are found by a parser, never a pattern (10 Dec 2026). The pattern used until
 * then, /`[^`]*[\u0400-\u04FF][^`]*`/, could start at one template's CLOSING backtick and run to the next
 * one's opening backtick whenever Russian lay between them, so it cut English code too: 2,953 of
 * FamilyLanding.tsx's 18,924 characters, English words every buyer page shows among them, and an
 * English change there moved no date. The parser is oxc, through `vite`'s `parseSync` (a direct
 * dependency of this app; Vite 8 parses with it). What goes is what the pattern meant to take: each
 * string literal, and each template literal whose text holds a Cyrillic letter, becomes `''`.
 */
const CYRILLIC = /[\u0400-\u04FF]/
const withoutRussianStrings = (source: string) => {
  const parsed = parseSync('source.tsx', source, { lang: 'tsx' })
  // A file the parser cannot read would be fingerprinted half-blind: fail instead.
  if (parsed.errors.length) throw new Error(`unparsable source: ${parsed.errors[0]?.message}`)
  const cuts: { from: number; to: number }[] = []
  new Visitor({
    Literal(node) {
      if (typeof node.value === 'string' && CYRILLIC.test(node.value))
        cuts.push({ from: node.start, to: node.end })
    },
    TemplateLiteral(node) {
      if (node.quasis.some((text) => CYRILLIC.test(text.value.raw)))
        cuts.push({ from: node.start, to: node.end })
    },
  }).visit(parsed.program)
  // A Russian string inside a Russian template's `${...}` goes with the template: keep the outer cut.
  const outer = cuts
    .sort((a, b) => a.from - b.from || b.to - a.to)
    .filter((cut, i, all) => !all.slice(0, i).some((before) => cut.from < before.to))
  // From the end backwards, so each cut leaves the offsets of the ones before it true.
  let out = source
  for (const { from, to } of outer.reverse()) out = `${out.slice(0, from)}''${out.slice(to)}`
  return out
}
/**
 * Russian JSX text between two tags (`>words<`). Checked against the parser on 10 Dec 2026: every
 * match is exactly one JSX text node, never code, since it cannot cross a brace or a tag. It does
 * miss Russian text that sits beside a `{...}` (four such texts in HomePage and HomeHero), which
 * then stays in the English fingerprint: a date a little early to move, the lesser fault.
 */
const CYRILLIC_TEXT = />[^<>{}]*[\u0400-\u04FF][^<>{}]*</g
/**
 * The no-swap headlines' font preload (`components/site/HeadlineFonts.tsx`, 2026-11-28) is not words
 * either: it draws nothing, and adding it beside each headline moved 11 dates while no sentence
 * changed. Taken out like an import.
 */
const FONT_PRELOAD = /<HeadlineFonts\b[^>]*\/>/g
/**
 * The opened ORBX ball's film and link stand in components that a dozen pages share, and draw on one page
 * each (2 Jan 2027). Taken out here, and their words are counted on those two pages alone.
 */
const OPENED_BALL = /<OpenedBall\w+\b[^>]*\/>/g
// The Russian strings go first, from the whole source as written, because the parser needs real
// code; the other steps then run as before.
const stripped = (source: string) =>
  withoutImports(withoutRussianStrings(source))
    .replace(FONT_PRELOAD, '')
    .replace(OPENED_BALL, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[\s;{}(),])\/\/[^\n]*/g, '$1')
    .replace(CYRILLIC_TEXT, '><')
    .replace(/\s+/g, '')
const code = (file: string) => stripped(readFileSync(file, 'utf8'))
const pageCode = (folder: string) => code(join(APP, folder, 'page.tsx'))
const components = (...names: string[]) => names.map((name) => code(join(SITE, `${name}.tsx`)))

/**
 * Cyrillic string literals, template literals, and JSX text nodes in a shared component
 * (`components/site/*.tsx`), extracted with oxc (`vite`'s `parseSync`) so an English-only edit in
 * a shared component never moves a Russian page's fingerprint, while any Russian edit does.
 */
const russianStrings = (source: string): string[] => {
  const parsed = parseSync('source.tsx', source, { lang: 'tsx' })
  if (parsed.errors.length) throw new Error(`unparsable source: ${parsed.errors[0]?.message}`)
  const nodes: { from: number; to: number; text: string }[] = []
  new Visitor({
    Literal(node) {
      if (typeof node.value === 'string' && CYRILLIC.test(node.value))
        nodes.push({ from: node.start, to: node.end, text: node.value })
    },
    TemplateLiteral(node) {
      if (node.quasis.some((text) => CYRILLIC.test(text.value.raw)))
        nodes.push({
          from: node.start,
          to: node.end,
          text: source.slice(node.start, node.end).replace(/\s+/g, ' '),
        })
    },
    JSXText(node) {
      if (CYRILLIC.test(node.value))
        nodes.push({
          from: node.start,
          to: node.end,
          text: node.value.replace(/\s+/g, ' ').trim(),
        })
    },
  }).visit(parsed.program)
  return nodes
    .sort((a, b) => a.from - b.from || b.to - a.to)
    .filter((cut, i, all) => !all.slice(0, i).some((before) => cut.from < before.to))
    .map((node) => node.text)
}

/** Russian route files under `app/(ru)/ru/` hold only Russian prose; strip imports/comments/spaces. */
const strippedRuRoute = (source: string) =>
  withoutImports(source)
    .replace(FONT_PRELOAD, '')
    .replace(OPENED_BALL, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[\s;{}(),])\/\/[^\n]*/g, '$1')
    .replace(/\s+/g, '')
const ruPageCode = (folder: string) =>
  strippedRuRoute(readFileSync(join(RU_APP, folder, 'page.tsx'), 'utf8'))
const ruComponents = (...names: string[]) =>
  names.map((name) => russianStrings(readFileSync(join(SITE, `${name}.tsx`), 'utf8')))

const familyName = (slug: string) => FAMILIES.find((family) => family.slug === slug)?.name

const WORDS: Readonly<Record<string, string>> = {
  '/': sha({
    page: pageCode(''),
    parts: components(
      // The page's markup, moved out of page.tsx on 2026-11-15 so /ru draws the same page.
      'HomePage',
      'HomeHero',
      'AboutSection',
      'FactsBento',
      'FamilyCard',
      'OrderTimeline',
      'ViewerCue',
      // The clients' words (10 Dec 2026), under the case-study hub's name as their label.
      'ClientQuotes',
    ),
    copy: [aboutCopy, companyFacts, pageDescriptions, ORDER_PHASES, FAMILIES],
    quotesLabel: CASE_STUDIES_HUB.title,
  }),
  '/products': sha({
    page: pageCode('products'),
    parts: components(
      'ProductsPage',
      'CatalogFilterBar',
      'FamilyGroup',
      'FamilyChips',
      'ProductCardItem',
    ),
    copy: [pageDescriptions.PRODUCTS_DESCRIPTION, FAMILIES, FAMILY_SOON],
  }),
  ...Object.fromEntries(
    FAMILY_PAGES.map((page) => {
      const { path, ...words } = page
      return [
        path,
        sha({
          words,
          family: familyName(words.familySlug),
          guides: rangeGuidePaths(page),
          parts: components('FamilyLanding', 'SampleBoard', 'ClientQuotes'),
          opened: path === OPENED_BALL_FILM_PAGE ? openedBallWords('en') : undefined,
          quotesLabel: CASE_STUDIES_HUB.title,
        }),
      ]
    }),
  ),
  '/guides': sha({
    index: GUIDES_INDEX,
    cards: GUIDES.map(({ path, title, description }) => ({ path, title, description })),
    page: pageCode('guides'),
    parts: components('GuideCard'),
  }),
  '/policies': sha({
    index: POLICIES_INDEX,
    list: POLICIES.map(({ path, title, description, group }) => ({
      path,
      title,
      description,
      group,
    })),
    page: pageCode('policies'),
    parts: components('PolicyIndex'),
  }),
  '/community': sha({ words: COMMUNITY_PAGE, parts: components('CommunityPage') }),
  '/press': sha({ words: PRESS_PAGE, press, parts: components('PressPage') }),
  '/faq': sha({
    index: FAQ_INDEX,
    topics: FAQ_TOPICS.map(({ path, title, description }) => ({ path, title, description })),
    parts: components('FaqPages'),
  }),
  ...Object.fromEntries(
    FAQ_TOPICS.map((topic) => [
      topic.path,
      sha({
        topic,
        lede: FAQ_TOPIC_LEDE,
        guides: FAQ_GUIDES[topic.path],
        buyerPages: FAQ_BUYER_PAGES[topic.path],
        parts: components('FaqPages'),
      }),
    ]),
  ),
  '/glossary': sha({
    index: GLOSSARY_INDEX,
    categories: GLOSSARY_CATEGORIES,
    terms: GLOSSARY_TERMS,
    parts: components('GlossaryPage'),
  }),
  '/journal': sha({
    hub: JOURNAL_HUB,
    clusters: JOURNAL_CLUSTERS,
    related: JOURNAL_RELATED_PAGES,
    page: pageCode('journal'),
    parts: components('JournalIndex'),
  }),
  '/case-studies': sha({
    hub: CASE_STUDIES_HUB,
    facts: CASE_STUDY_FACTS,
    story: CASE_STUDY_STORY,
    page: pageCode('case-studies'),
    parts: components('CaseStudyPage'),
  }),
  '/contact': sha({
    page: pageCode('contact'),
    parts: components('ContactPage'),
    form: inquiryForm,
    copy: pageDescriptions,
    steps: CONTACT_STEPS,
  }),
  // The soccer balls' film watch pages (11 Dec 2026): the English words, the film, the links, and
  // the source of the page and of the components that draw it.
  ...Object.fromEntries(
    FILM_WATCH_PAGES.map((page) => [
      page.path,
      sha({
        page: pageCode(page.path.slice(1)),
        film: page,
        words: filmWatchWords(page),
        links: FILM_WATCH_LINKS,
        parts: components('FilmWatchPage', 'FilmWatchPlayer'),
        opened: page.slug === 'orbx' ? openedBallWords('en').inside : undefined,
      }),
    ]),
  ),
  '/privacy': sha({ page: pageCode('privacy') }),
  '/terms': sha({ page: pageCode('terms') }),
}

const ALL_GUIDES_RU = [...GUIDES_RU, ...LIBRARY_GUIDES_RU]

const WORDS_RU: Readonly<Record<string, string>> = {
  '/': sha({
    page: ruPageCode(''),
    parts: ruComponents(
      'HomePage',
      'HomeHero',
      'AboutSection',
      'FactsBento',
      'FamilyCard',
      'OrderTimeline',
      'ViewerCue',
      'ClientQuotes',
    ),
    copy: [
      aboutCopyRu,
      companyFactsRu,
      pageDescriptionsRu,
      ORDER_PHASES_RU,
      FAMILY_NAMES_RU,
      FAMILY_TEXT_RU,
      FAMILY_LIST_RU,
      FAMILY_PHOTO_ALT_RU,
    ],
    quotesLabel: CASE_STUDIES_HUB_RU.title,
  }),
  '/products': sha({
    page: ruPageCode('products'),
    parts: ruComponents(
      'ProductsPage',
      'CatalogFilterBar',
      'FamilyGroup',
      'FamilyChips',
      'ProductCardItem',
    ),
    copy: [
      pageDescriptionsRu.PRODUCTS_DESCRIPTION_RU,
      FAMILY_NAMES_RU,
      FAMILY_TEXT_RU,
      FAMILY_PHOTO_ALT_RU,
      FAMILY_SOON_RU,
    ],
  }),
  ...Object.fromEntries(
    FAMILY_PAGES_RU.map((page) => {
      const { path, ...words } = page
      return [
        path,
        sha({
          words,
          family: FAMILY_NAMES_RU[words.familySlug],
          guides: rangeGuidePaths(page),
          parts: ruComponents('FamilyLanding', 'SampleBoard', 'ClientQuotes'),
          opened: path === OPENED_BALL_FILM_PAGE ? openedBallWords('ru') : undefined,
          quotesLabel: CASE_STUDIES_HUB_RU.title,
        }),
      ]
    }),
  ),
  '/guides': sha({
    index: GUIDES_INDEX_RU,
    cards: ALL_GUIDES_RU.map(({ path, title, description }) => ({ path, title, description })),
    page: ruPageCode('guides'),
    parts: ruComponents('GuideCard'),
  }),
  '/policies': sha({
    index: POLICIES_INDEX_RU,
    list: POLICIES_RU.map(({ path, title, description, group }) => ({
      path,
      title,
      description,
      group,
    })),
    page: ruPageCode('policies'),
    parts: ruComponents('PolicyIndex'),
  }),
  '/community': sha({ words: COMMUNITY_PAGE_RU, parts: ruComponents('CommunityPage') }),
  '/press': sha({ words: PRESS_PAGE_RU, press: pressRu, parts: ruComponents('PressPage') }),
  '/faq': sha({
    index: FAQ_INDEX_RU,
    topics: FAQ_TOPICS_RU.map(({ path, title, description }) => ({ path, title, description })),
    parts: ruComponents('FaqPages'),
  }),
  ...Object.fromEntries(
    FAQ_TOPICS_RU.map((topic) => [
      topic.path,
      sha({
        topic,
        lede: FAQ_TOPIC_LEDE_RU,
        guides: FAQ_GUIDES[topic.path],
        buyerPages: FAQ_BUYER_PAGES[topic.path],
        parts: ruComponents('FaqPages'),
      }),
    ]),
  ),
  '/glossary': sha({
    index: GLOSSARY_INDEX_RU,
    categories: GLOSSARY_CATEGORIES_RU,
    terms: GLOSSARY_TERMS_RU,
    parts: ruComponents('GlossaryPage'),
  }),
  '/journal': sha({
    hub: JOURNAL_HUB_RU,
    clusters: JOURNAL_CLUSTER_NAMES_RU,
    inEnglish: IN_ENGLISH_RU,
    page: ruPageCode('journal'),
    parts: ruComponents('JournalIndex'),
  }),
  '/case-studies': sha({
    hub: CASE_STUDIES_HUB_RU,
    facts: CASE_STUDY_FACT_LABELS_RU,
    story: CASE_STUDY_STORY_LABELS_RU,
    page: ruPageCode('case-studies'),
    parts: ruComponents('CaseStudyPage'),
  }),
  '/contact': sha({
    page: ruPageCode('contact'),
    parts: ruComponents('ContactPage'),
    form: inquiryFormRu,
    copy: pageDescriptionsRu,
    steps: [CONTACT_STEPS_HEADING_RU, CONTACT_STEPS_RU],
  }),
  ...Object.fromEntries(
    FILM_WATCH_PAGES.map((page) => [
      page.path,
      sha({
        page: ruPageCode(page.path.slice(1)),
        film: {
          slug: page.slug,
          ball: page.ball,
          colour: page.colour,
          kindRu: page.kindRu,
          path: page.path,
          garmentPath: page.garmentPath,
          film: page.film,
        },
        words: filmWatchWords(page, 'ru'),
        links: FILM_WATCH_LINKS,
        parts: ruComponents('FilmWatchPage', 'FilmWatchPlayer'),
        opened: page.slug === 'orbx' ? openedBallWords('ru').inside : undefined,
      }),
    ]),
  ),
  '/privacy': sha({ page: ruPageCode('privacy') }),
  '/terms': sha({ page: ruPageCode('terms') }),
}

/** The paths the sitemap lists for the site's own pages (no garments, no posts). */
// The English pages. A Russian twin (2026-11-15) shows its English twin's date, by its English
// path; `searchVisibility.test.ts` proves the sitemap's /ru list mirrors this one exactly.
const LISTED = sitemapFor('visible', 'https://example.test')
  .map((entry) => entry.url.replace('https://example.test', '') || '/')
  .filter((path) => !/^\/ru(\/|$)/.test(path))

describe('page dates', () => {
  if (process.env.PRINT_PAGE_WORDS) console.log(JSON.stringify({ en: WORDS, ru: WORDS_RU }))

  it('every page the sitemap lists has a byline or a page date, never both', () => {
    for (const path of LISTED) {
      const dated = [BYLINES[path], PAGE_DATES[path]].filter(Boolean).length
      expect(dated, `${path}: ${dated === 0 ? 'no date' : 'two dates'}`).toBe(1)
    }
    expect(Object.keys(PAGE_DATES).sort()).toEqual(Object.keys(WORDS).sort())
    expect(Object.keys(PAGE_DATES).sort()).toEqual(Object.keys(WORDS_RU).sort())
  })

  it.each(Object.entries(WORDS))('%s: its words have not changed since its date', (path, words) => {
    expect(
      PAGE_DATES[path]?.words,
      `${path}'s words changed. In pageDates.ts set it to page(<now, ISO with zone>, '${words}', ...)`,
    ).toBe(words)
  })

  it.each(Object.entries(WORDS_RU))(
    '%s (ru): its Russian words have not changed since its date',
    (path, words) => {
      expect(
        PAGE_DATES[path]?.ru.words,
        `${path}'s Russian words changed. In pageDates.ts set its Russian entry to (<now, ISO with zone>, '${words}')`,
      ).toBe(words)
    },
  )

  // Review of 27 Oct: the faster-taps work changed one line in 13 page files, the `Link` import,
  // and 17 sitemap dates moved though no word changed. Where a page takes its link from is not
  // its words, so an import line (one line or several) moves no date.
  it('a change to an import line alone moves no date', () => {
    const before =
      "import Link from 'next/link'\nimport type { A } from './a'\nexport const P = () => <Link href=\"/x\">x</Link>\n"
    const after =
      "import {\n  IntentLink as Link,\n} from './IntentLink'\nimport type { A } from './a'\nexport const P = () => <Link href=\"/x\">x</Link>\n"
    expect(stripped(after)).toBe(stripped(before))
    expect(stripped(after.replace('>x<', '>y<')), 'a word change must still show').not.toBe(
      stripped(before),
    )
  })

  // 10 Dec 2026: the old pattern ran from one template's closing backtick to the next one's opening
  // backtick when Russian lay between them, and took the English with it (FamilyLanding.tsx: 2,953
  // of 18,924 characters). Negative control, run both ways: the old pattern misses an English change
  // planted between two templates with Russian between them; the parser sees it.
  it('an English change between two templates moves the date, and Russian alone does not', () => {
    const OLD_CYRILLIC_LITERAL =
      /'[^'\n]*[\u0400-\u04FF][^'\n]*'|"[^"\n]*[\u0400-\u04FF][^"\n]*"|`[^`]*[\u0400-\u04FF][^`]*`/g
    const oldStripped = (source: string) =>
      source.replace(OLD_CYRILLIC_LITERAL, "''").replace(/\s+/g, '')
    // Assembled from fragments because literal `$` + `{` in a TS string trips Biome's
    // noTemplateCurlyInString (same idiom as workflowHardening.test.ts).
    const expr = (inner: string) => `$${'{'}${inner}}`
    const before = [
      'export const Ask = ({ ru, w }: { ru: boolean; w: number }) => (',
      `  <p style={{ width: \`${expr('w')}px\` }}>`,
      "    {ru ? 'Сначала образцы' : 'Samples first'}",
      `    <span className={\`ask-${expr('w')}\`}>{ru ? \`${expr('w')} моделей\` : \`${expr('w')} models\`}</span>`,
      '  </p>',
      ')',
    ].join('\n')
    const english = before.replace('Samples first', 'Samples later')
    expect(english).not.toBe(before)
    expect(oldStripped(english), 'the old pattern cuts the English too').toBe(oldStripped(before))
    expect(stripped(english), 'an English change must show').not.toBe(stripped(before))

    // The Russian still goes: its words, quoted, in a template, or nested in one, move nothing.
    const russian = before
      .replace('Сначала образцы', 'Образцы сначала')
      .replace(
        `\`${expr('w')} моделей\``,
        `\`${expr('w')} шт., ${expr("w > 4 ? 'моделей' : 'модели'")}\``,
      )
    expect(stripped(russian)).toBe(stripped(before))
    expect(stripped(before)).not.toMatch(CYRILLIC)
    // An English template beside it stays, `${…}` and all.
    expect(
      stripped(before.replace(`\`${expr('w')} models\``, `\`${expr('w + 1')} models\``)),
    ).not.toBe(stripped(before))

    // The Russian extractor is the mirror image: Russian edits move it, English edits do not.
    expect(russianStrings(english), 'an English-only edit must not move Russian').toEqual(
      russianStrings(before),
    )
    expect(russianStrings(russian), 'a Russian edit must show').not.toEqual(russianStrings(before))
    const jsxRu = 'export const Note = () => <p>Срок пошива — 3 недели</p>\n'
    expect(russianStrings(jsxRu)).toEqual(['Срок пошива — 3 недели'])
    expect(russianStrings(jsxRu.replace('3 недели', '4 недели'))).not.toEqual(russianStrings(jsxRu))
  })

  it('dates every page in ISO 8601 with its zone, never in the future (en and ru)', () => {
    const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/
    for (const [path, date] of Object.entries(PAGE_DATES)) {
      expect(date.on, path).toMatch(iso)
      expect(Date.parse(date.on), path).not.toBeGreaterThan(Date.now())
      expect(date.ru.on, `${path} (ru)`).toMatch(iso)
      expect(Date.parse(date.ru.on), `${path} (ru)`).not.toBeGreaterThan(Date.now())
      expect(pageDateFor(path, 'en')?.on).toBe(date.on)
      expect(pageDateFor(path, 'ru')?.on).toBe(date.ru.on)
    }
  })
})

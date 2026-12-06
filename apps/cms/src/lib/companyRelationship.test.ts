import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'
import { ABOUT } from './aboutCopy'
import { ABOUT_RU } from './aboutCopy.ru'
import { ABOUT_PAGE, FACTORY_PAGE } from './aboutPages'
import { ABOUT_PAGE_RU, FACTORY_PAGE_RU } from './aboutPages.ru'
import { CERTIFICATION, CERTIFICATION_LINES, RELATIONSHIP, SITE_COMPANY } from './companyFacts'
import { CAREERS_PAGE, COMMUNITY_PAGE, PRESS_PAGE } from './companyPages'
import { CAREERS_PAGE_RU, COMMUNITY_PAGE_RU, PRESS_PAGE_RU } from './companyPages.ru'
import { FAMILY_PAGES } from './familyPages'
import { FAMILY_PAGES_RU } from './familyPages.ru'
import { FAQ_TOPICS } from './faqs'
import { CERTIFICATION_LINES_RU, FAQ_TOPICS_RU, RELATIONSHIP_RU } from './faqs.ru'
import { GLOSSARY_TERMS } from './glossary'
import { GLOSSARY_TERMS_RU } from './glossary.ru'
import { LIBRARY_GUIDES_RU } from './guideLibrary.ru'
import { GUIDES } from './guides'
import { GUIDES_RU } from './guides.ru'
import { buildLlmsFullTxt } from './llmsFullTxt'
import { buildLlmsTxt } from './llmsTxt'
import { POLICIES } from './policies'
import { POLICIES_RU } from './policies.ru'
import { PRESS_FACTS } from './press'
import { PRESS_FACTS_RU } from './press.ru'
import { readability } from './readingLevel'
import { EMPTY_FOOTER, type PublicSiteSettings } from './projectPublic'
import { organizationJsonLd } from './structuredData'

/**
 * HOW THE SITE MAY DESCRIBE RUN APPAREL AND DURUS INDUSTRIES (legal review, 2026-11-04; the
 * owner's go-ahead to draft that day).
 *
 * The owner's facts of that day: RUN APPAREL (PRIVATE) LIMITED and DURUS INDUSTRIES are separate
 * companies of one family, and DURUS INDUSTRIES is not RUN's holding company; the two share one
 * site in Sialkot; some production steps are DURUS INDUSTRIES' and some RUN's own. So:
 *
 * - "parent company", "parentOrganization", "division", "spins off" are untrue. Companies Act
 *   2017 s.2(68): a subsidiary is a company whose board, or more than half of whose voting
 *   securities, another company controls. Competition Act 2010 s.10(2)(b) forbids misleading
 *   information about the "place of production".
 * - "GOTS" may not appear: GOTS's Conditions for Use of Signs v4.0, s.3.3.1 (in force
 *   2026-08-01), "Uncertified processors, manufacturers, Traders shall not use GOTS Signs or make
 *   any claims referring to GOTS". RUN APPAREL is not certified.
 *
 * The site used every one of these words until that day, in about twenty places, including the
 * machine-readable data Google and AI answers copy. This test reads every body of copy the site
 * publishes from code and refuses them all, so a new page cannot quietly bring one back. The
 * CMS's own fields (the footer's Standards lines) are not code and are not covered here.
 */

const settings: PublicSiteSettings = {
  ...DEFAULT_SITE_SETTINGS,
  logoUrl: null,
  logoMimeType: null,
  footer: EMPTY_FOOTER,
  familyLists: {},
}

const ORIGIN = 'https://wear-run.com'

/** Every body of copy the site publishes from code, by a name for the failure message. */
const PUBLISHED: Readonly<Record<string, string>> = {
  'llms.txt': buildLlmsTxt(ORIGIN),
  'llms-full.txt': buildLlmsFullTxt(ORIGIN),
  'organisation data': JSON.stringify(organizationJsonLd(settings)),
  'home №01': JSON.stringify(ABOUT),
  '/about': JSON.stringify(ABOUT_PAGE),
  '/inside-the-factory': JSON.stringify(FACTORY_PAGE),
  '/careers': JSON.stringify(CAREERS_PAGE),
  '/community': JSON.stringify(COMMUNITY_PAGE),
  '/press': JSON.stringify([PRESS_PAGE, PRESS_FACTS]),
  '/faq': JSON.stringify(FAQ_TOPICS),
  '/glossary': JSON.stringify(GLOSSARY_TERMS),
  '/guides': JSON.stringify(GUIDES),
  '/policies': JSON.stringify(POLICIES),
  'family pages': JSON.stringify(FAMILY_PAGES),
  'certification lines': JSON.stringify([CERTIFICATION, CERTIFICATION_LINES]),
}

/** The Russian twins (owner's plan of 2026-12-06: the refusal never read them before). */
const PUBLISHED_RU: Readonly<Record<string, string>> = {
  'organisation data (ru)': JSON.stringify(organizationJsonLd(settings, 'ru')),
  'home №01 (ru)': JSON.stringify(ABOUT_RU),
  '/ru/about': JSON.stringify(ABOUT_PAGE_RU),
  '/ru/inside-the-factory': JSON.stringify(FACTORY_PAGE_RU),
  '/ru/careers': JSON.stringify(CAREERS_PAGE_RU),
  '/ru/community': JSON.stringify(COMMUNITY_PAGE_RU),
  '/ru/press': JSON.stringify([PRESS_PAGE_RU, PRESS_FACTS_RU]),
  '/ru/faq': JSON.stringify(FAQ_TOPICS_RU),
  '/ru/glossary': JSON.stringify(GLOSSARY_TERMS_RU),
  '/ru/guides': JSON.stringify([GUIDES_RU, LIBRARY_GUIDES_RU]),
  '/ru/policies': JSON.stringify(POLICIES_RU),
  'family pages (ru)': JSON.stringify(FAMILY_PAGES_RU),
  'certification lines (ru)': JSON.stringify(CERTIFICATION_LINES_RU),
}

/*
 * The journal posts as `scripts/publish-journal-post.mjs` sends them: the live posts' words, kept
 * in the repository. Read as the page shows them: a link's address is not words.
 */
const JOURNAL_DIR = fileURLToPath(new URL('../../../../scripts/journal-posts/', import.meta.url))

type JournalPost = { title: string; description: string; body: unknown }

/** Every word of a post body, in order, its links' addresses left out. */
function bodyWords(node: unknown): string {
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(bodyWords).join(' ')
  if (node !== null && typeof node === 'object') {
    return Object.entries(node)
      .filter(([key]) => key !== 'link')
      .map(([, value]) => bodyWords(value))
      .join(' ')
  }
  return ''
}

const JOURNAL: Readonly<Record<string, JournalPost>> = Object.fromEntries(
  readdirSync(JOURNAL_DIR)
    .filter((file) => file.endsWith('.json'))
    .map((file) => {
      const { post } = JSON.parse(readFileSync(join(JOURNAL_DIR, file), 'utf8')) as {
        post: JournalPost
      }
      return [file.replace(/\.json$/, ''), post]
    }),
)

/** Each post's title, description and body, by "journal <slug>". */
const PUBLISHED_JOURNAL: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(JOURNAL).map(([slug, post]) => [
    `journal ${slug}`,
    `${post.title} ${post.description} ${bodyWords(post.body)}`,
  ]),
)

/** The words refused, each with the reason a reader of the failure needs. */
const REFUSED: readonly { words: RegExp; why: string }[] = [
  { words: /parent\s+compan/i, why: 'DURUS INDUSTRIES is not RUN APPAREL’s holding company' },
  { words: /parentOrganization|subOrganization/, why: 'the same, in Google’s data' },
  /*
   * A child's "parent or caregiver" is the one other use (the team kits guide quotes The FA on
   * players' names, buyer library, 2026-11-06). Only that phrase is let through; "parent" in any
   * other words still fails, and the control below proves both.
   */
  { words: /\bparent\b(?! or caregiver)/i, why: 'DURUS INDUSTRIES is not RUN APPAREL’s parent' },
  { words: /\bdivision\b/i, why: 'RUN APPAREL is its own company, not part of DURUS INDUSTRIES' },
  { words: /spins?\s+off|spun\s+off/i, why: 'nothing was spun off: RUN is a separate company' },
  { words: /\bGOTS\b/i, why: 'GOTS sign rules s.3.3.1: no claim referring to GOTS' },
  // Added 2026-12-06 (owner's plan): Claude's answer that day called RUN "a division of Durus".
  { words: /\bsubsidiar/i, why: 'RUN APPAREL is not a subsidiary: each one is its own company' },
  // Russian: no \b, which JavaScript draws only around Latin letters.
  { words: /дочерн/i, why: 'RUN APPAREL is not DURUS INDUSTRIES’ subsidiary («дочерняя»)' },
  { words: /материнск/i, why: 'DURUS INDUSTRIES is not RUN APPAREL’s parent («материнская»)' },
]

/** Each refused word found, as "where: why (the words around it)". */
function findings(texts: Readonly<Record<string, string>>): string[] {
  const found: string[] = []
  for (const [where, text] of Object.entries(texts)) {
    for (const { words, why } of REFUSED) {
      const hit = text.match(words)
      if (hit?.index === undefined) continue
      const around = text.slice(Math.max(0, hit.index - 40), hit.index + 40)
      found.push(`${where}: ${why} (…${around}…)`)
    }
  }
  return found
}

describe('how the site describes RUN APPAREL and DURUS INDUSTRIES', () => {
  it('reads real copy, so a pass means something', () => {
    for (const [where, text] of Object.entries(PUBLISHED)) {
      expect(text.length, `${where} came back empty, so nothing was checked`).toBeGreaterThan(200)
    }
    // DURUS INDUSTRIES is still named where it belongs: the site, and the audits it holds.
    expect(PUBLISHED['/about']).toContain(SITE_COMPANY)
    expect(PUBLISHED['llms.txt']).toContain(RELATIONSHIP)
    expect(PUBLISHED['/faq']).toContain('Is RUN APPAREL part of DURUS INDUSTRIES?')
  })

  it('never calls DURUS INDUSTRIES a parent, RUN a division, or names GOTS', () => {
    expect(findings(PUBLISHED)).toEqual([])
  })

  it('reads the Russian pages and the journal posts too, and refuses the same in them', () => {
    for (const [where, text] of Object.entries({ ...PUBLISHED_RU, ...PUBLISHED_JOURNAL })) {
      expect(text.length, `${where} came back empty, so nothing was checked`).toBeGreaterThan(200)
    }
    expect(Object.keys(PUBLISHED_JOURNAL)).toContain('journal why-we-started-run-apparel')
    expect(findings(PUBLISHED_RU)).toEqual([])
    expect(findings(PUBLISHED_JOURNAL)).toEqual([])
  })

  // NEGATIVE CONTROL for the words added on 2026-12-06, in both languages.
  it('catches "subsidiary", «дочерняя» and «материнская»', () => {
    expect(
      findings({
        en: 'RUN APPAREL is a subsidiary of DURUS INDUSTRIES.',
        ru: 'RUN APPAREL — дочерняя компания DURUS INDUSTRIES.',
        ru2: 'DURUS INDUSTRIES — материнская компания RUN APPAREL.',
      }),
    ).toHaveLength(3)
    expect(findings({ now: RELATIONSHIP, ru: RELATIONSHIP_RU })).toEqual([])
  })

  // NEGATIVE CONTROL, run both ways: each sentence the site carried until 2026-11-04 is caught,
  // and the sentence that replaced it is not.
  it('catches every wording the site used until 2026-11-04', () => {
    const old = {
      certification: 'RUN APPAREL operates under our parent company, DURUS INDUSTRIES.',
      timeline: 'Durus spins off RUN APPAREL as an apparel division of its own.',
      data: '{"parentOrganization":{"@type":"Organization","name":"DURUS INDUSTRIES"}}',
      footer: 'Parent: SEDEX-registered, SMETA-audited',
      suppliers: 'Our fabric and trim suppliers hold ISO 9001, OEKO-TEX, GOTS, and GRS.',
    }
    expect(findings(old)).toHaveLength(7)
    expect(findings({ now: RELATIONSHIP })).toEqual([])
    // A child's parent or caregiver passes; a parent in other words, even beside it, does not.
    expect(findings({ kits: 'consent from every player and their parent or caregiver' })).toEqual(
      [],
    )
    expect(
      findings({ kits: 'DURUS INDUSTRIES, our parent, and a parent or caregiver' }),
    ).toHaveLength(1)
  })

  it('states the relationship as the owner’s facts allow', () => {
    expect(RELATIONSHIP).toContain('sister companies')
    // "Sister company" alone may read as "same owner" (legal review, 2026-11-04): these two stay.
    expect(RELATIONSHIP).toContain('The same family is behind both.')
    expect(RELATIONSHIP).toContain('Each one is its own company.')
    // Only once the owner confirms a written agreement is signed.
    expect(RELATIONSHIP).not.toMatch(/agreement|contract/i)
  })

  /*
   * A 10-year-old can follow it (owner, 2026-11-04: "even a 5th grader"). Flesch–Kincaid counts
   * "INDUSTRIES" as three syllables, so each company's name is counted as one word here: a reader
   * reads a name as a name. Measured 4.0 that way and 6.1 raw; the sentence it replaced, 14.7.
   */
  it('reads at grade 5 or below, names counted as names', () => {
    const asNames = (text: string) =>
      text.replaceAll('RUN APPAREL', 'RUN').replaceAll('DURUS INDUSTRIES', 'DURUS')
    expect(readability(asNames(RELATIONSHIP))?.grade).toBeLessThanOrEqual(5)
    // NEGATIVE CONTROL: the certification sentence the site carried until 2026-11-04 fails it.
    const old =
      'RUN APPAREL operates under our parent company, DURUS INDUSTRIES, which is SEDEX-registered and SMETA-audited.'
    expect(readability(asNames(old))?.grade).toBeGreaterThan(5)
  })
})

/*
 * ONE SENTENCE, SAID WHOLE WHERE IT IS SAID (owner's plan of 2026-12-06). That day Claude called RUN
 * "a division of Durus Industries" and Google's AI Mode called it "a recently formed entity". The
 * sentence was whole on the FAQ, the vetting guide and the two llms files only; /about and /press
 * said "sister company" in other words, and the Russian guide had its own third sentence. The owner
 * chose: keep the sentence word for word, and put it on About, Press and the company data.
 */
const VETTING_GUIDE = '/guides/how-to-vet-a-clothing-manufacturer'

const guideAt = (guides: readonly { path: string }[], path: string): string => {
  const guide = guides.find((entry) => entry.path === path)
  if (!guide) throw new Error(`no guide at ${path}`)
  return JSON.stringify(guide)
}

/** Each place that must carry the sentence whole, by language. */
const CARRIERS: readonly { sentence: string; where: Readonly<Record<string, string>> }[] = [
  {
    sentence: RELATIONSHIP,
    where: {
      '/faq/working-with-us': JSON.stringify(FAQ_TOPICS),
      [VETTING_GUIDE]: guideAt(GUIDES, VETTING_GUIDE),
      '/about': JSON.stringify(ABOUT_PAGE),
      '/press': JSON.stringify(PRESS_PAGE),
      'llms.txt': PUBLISHED['llms.txt'] ?? '',
      'llms-full.txt': PUBLISHED['llms-full.txt'] ?? '',
      'the journal post': PUBLISHED_JOURNAL['journal why-we-started-run-apparel'] ?? '',
    },
  },
  {
    sentence: RELATIONSHIP_RU,
    where: {
      '/ru/faq/working-with-us': JSON.stringify(FAQ_TOPICS_RU),
      [`/ru${VETTING_GUIDE}`]: guideAt([...GUIDES_RU, ...LIBRARY_GUIDES_RU], VETTING_GUIDE),
      '/ru/about': JSON.stringify(ABOUT_PAGE_RU),
      '/ru/press': JSON.stringify(PRESS_PAGE_RU),
    },
  },
]

/*
 * Waits on the owner (plan, section 6): he edits the journal post in the CMS admin after this merge,
 * then `scripts/journal-posts/why-we-started-run-apparel.json` takes the same words. Until then the
 * post is the one place allowed to miss the sentence and to give the date first. Once the file
 * carries both, the two tests below fail: take the post off this list then.
 */
const WAITS_ON_THE_OWNER_EDIT = 'the journal post'

describe('the relationship sentence, said whole, one way', () => {
  it('is on every page that names the relationship, in English and Russian', () => {
    const missing = CARRIERS.flatMap(({ sentence, where }) =>
      Object.entries(where)
        .filter(([, text]) => !text.includes(sentence))
        .map(([place]) => place),
    )
    expect(missing).toEqual([WAITS_ON_THE_OWNER_EDIT])
  })

  // NEGATIVE CONTROL: one word changed, as the Russian guide's «отдельная» was until 2026-12-06.
  it('misses a page that changes one word', () => {
    const drifted = RELATIONSHIP_RU.replace('самостоятельная', 'отдельная')
    expect(drifted).not.toBe(RELATIONSHIP_RU)
    expect(`Кто шьёт ваш заказ. ${drifted}`.includes(RELATIONSHIP_RU)).toBe(false)
  })
})

/** The second sentence, in each language: what only a retyped copy of the whole would hold. */
const RETYPE_MARKERS = ['The same family is behind both', 'За обеими стоит одна семья'] as const
/** The two files where the sentence is written; every other file imports it. */
const WRITTEN_IN = ['apps/cms/src/lib/companyFacts.ts', 'apps/cms/src/lib/faqs.ru.ts']

const REPO = fileURLToPath(new URL('../../../../', import.meta.url))

/** Each source file under the given folders, tests left out, as path → text. */
function sources(folders: readonly string[]): Record<string, string> {
  const found: Record<string, string> = {}
  for (const folder of folders) {
    for (const entry of readdirSync(join(REPO, folder), { recursive: true })) {
      const file = `${folder}/${String(entry)}`
      if (!/\.(ts|tsx|mjs|js)$/.test(file) || /\.(test|spec)\./.test(file)) continue
      found[file] = readFileSync(join(REPO, file), 'utf8')
    }
  }
  return found
}

/** The files, other than the two where it is written, that hold the sentence typed out. */
function retyped(files: Readonly<Record<string, string>>): string[] {
  return Object.entries(files)
    .filter(([file]) => !WRITTEN_IN.includes(file))
    .filter(([, text]) => RETYPE_MARKERS.some((marker) => text.includes(marker)))
    .map(([file]) => file)
}

describe('the relationship sentence is imported, never retyped', () => {
  const files = sources(['apps/cms/src', 'packages/shared/src', 'apps/viewer/src'])

  it('reads the real source, so a pass means something', () => {
    expect(Object.keys(files).length).toBeGreaterThan(100)
    for (const file of WRITTEN_IN) expect(files[file], `${file} was not read`).toBeDefined()
  })

  it('appears typed out only where it is written', () => {
    expect(retyped(files)).toEqual([])
  })

  // NEGATIVE CONTROL: a copy typed into another file is caught, in either language.
  it('catches a typed copy', () => {
    expect(
      retyped({
        'apps/cms/src/lib/a.ts': `text: '${RELATIONSHIP}'`,
        'apps/cms/src/lib/b.ts': `text: '${RELATIONSHIP_RU}'`,
        'apps/cms/src/lib/companyFacts.ts': RELATIONSHIP,
      }),
    ).toEqual(['apps/cms/src/lib/a.ts', 'apps/cms/src/lib/b.ts'])
  })
})

/*
 * THE DATE COMES AFTER THE FAMILY (owner, 2026-12-06: "family first"). Google's AI Mode read
 * "launched in January 2025" off the journal post and called RUN "a recently formed entity". The
 * family has made and exported from Sialkot since 1889, so wherever the site says January 2025,
 * "since 1889" comes first in the same body. A post's title is left out: the owner kept "Why we
 * started RUN APPAREL in January 2025" as it is.
 */
// A month and a year, no day: "1 January 2025" is a law's date in the PFAS guide, not RUN's start.
const THE_DATE = /(?<!\d )(?:January 2025|январ\S* 2025)/i
const THE_FAMILY = /since 1889|(?:^|\s)с 1889/i

/** The bodies that say January 2025 with no "since 1889" before it. */
function dateBeforeFamily(texts: Readonly<Record<string, string>>): string[] {
  return Object.entries(texts)
    .filter(([, text]) => {
      const date = text.search(THE_DATE)
      if (date < 0) return false
      const family = text.search(THE_FAMILY)
      return family < 0 || family > date
    })
    .map(([where]) => where)
}

describe('the January 2025 date never comes before the 1889 family line', () => {
  const bodies: Record<string, string> = { ...PUBLISHED, ...PUBLISHED_RU }
  for (const [slug, post] of Object.entries(JOURNAL)) {
    bodies[`journal ${slug}: description`] = post.description
    bodies[`journal ${slug}: body`] = bodyWords(post.body)
  }

  it('reads the post that carries the date, so a pass means something', () => {
    expect(bodies['journal why-we-started-run-apparel: description']).toMatch(THE_DATE)
  })

  it('holds everywhere the site says it', () => {
    expect(dateBeforeFamily(bodies)).toEqual([
      // WAITS_ON_THE_OWNER_EDIT: the post's opening line gets the family first.
      'journal why-we-started-run-apparel: body',
    ])
  })

  // NEGATIVE CONTROL, run both ways and in both languages.
  it('catches the date alone or before the family, and passes the family first', () => {
    expect(
      dateBeforeFamily({
        alone: 'In January 2025 we started RUN APPAREL.',
        after: 'In January 2025 we started RUN APPAREL. The family has made clothing since 1889.',
        aloneRu: 'В январе 2025 года мы основали RUN APPAREL.',
        familyFirst:
          'The family behind RUN APPAREL has made and exported from Sialkot since 1889. In January 2025, members of that family started RUN APPAREL to make clothing.',
        familyFirstRu:
          'Семья, которая стоит за RUN APPAREL, производит и экспортирует из Сиалкота с 1889 года. В январе 2025 года члены этой семьи основали RUN APPAREL, чтобы шить одежду.',
        noDate: 'The family has made clothing since 1889.',
        lawDate:
          'New York bars the sale of new apparel with intentionally added PFAS after 1 January 2025.',
        lawDateRu: 'Нью-Йорк — с 1 января 2025 года.',
      }),
    ).toEqual(['alone', 'after', 'aloneRu'])
  })
})

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DESCRIPTION_MAX, TITLE_MAX } from '../../../../scripts/seo-page-rules.mjs'
import { ABOUT_PAGE_RU, FACTORY_PAGE_RU } from './aboutPages.ru'
import { CASE_STUDIES_HUB } from './caseStudies'
import { CASE_STUDIES_HUB_RU } from './caseStudies.ru'
import { FACTS, STANDARD_MINIMUM } from './companyFacts'
import { COMMUNITY_PAGE, CAREERS_PAGE, PRESS_PAGE } from './companyPages'
import { CAREERS_PAGE_RU, COMMUNITY_PAGE_RU, PRESS_PAGE_RU } from './companyPages.ru'
import { FAMILY_PAGES_RU } from './familyPages.ru'
import { FAQ_INDEX, FAQ_TOPICS } from './faqs'
import { FAQ_INDEX_RU, FAQ_TOPICS_RU } from './faqs.ru'
import { FILM_WATCH_PAGES, filmWatchWords } from './filmWatch'
import { GLOSSARY_INDEX } from './glossary'
import { GLOSSARY_INDEX_RU } from './glossary.ru'
import { LIBRARY_GUIDES_RU } from './guideLibrary.ru'
import { GUIDES, GUIDES_INDEX } from './guides'
import { GUIDES_INDEX_RU, GUIDES_RU } from './guides.ru'
import { JOURNAL_HUB } from './journal'
import { JOURNAL_HUB_RU } from './journal.ru'
import { HOME_DESCRIPTION_RU, HOME_TITLE_RU, PRODUCTS_TITLE_RU } from './pageDescriptions.ru'
import { POLICIES, POLICIES_INDEX } from './policies'
import { POLICIES_INDEX_RU, POLICIES_RU } from './policies.ru'
import { metaTitleOf } from './seo'

/**
 * The search titles the owner approved on 2026-10-26 (the site check's section 2), word for
 * word. Each page's short `title` stays as it was, because it is also the page's breadcrumb,
 * footer link and `llms.txt` line; only the `<title>` takes the longer words (`metaTitleOf`).
 */
const BRAND_SUFFIX = ' | RUN APPAREL'
const FRONTEND = join(__dirname, '..', 'app', '(frontend)')
const policy = (path: string) => {
  const found = POLICIES.find((entry) => entry.path === path)
  if (!found) throw new Error(`no policy at ${path}`)
  return found
}

/** A page whose title is typed in its own `page.tsx`: the one `title:` in its metadata. */
const typedTitle = (folder: string) => {
  const source = readFileSync(join(FRONTEND, folder, 'page.tsx'), 'utf8')
  const match = source.match(/buildMetadata\(\{\s*title: '([^']+)'/)
  if (!match?.[1]) throw new Error(`${folder}/page.tsx: no typed title`)
  return match[1]
}

const APPROVED: readonly [path: string, shipped: string, approved: string, short?: string][] = [
  ['/faq', metaTitleOf(FAQ_INDEX), 'Private Label Apparel FAQ for Buyers', FAQ_INDEX.title],
  [
    '/press',
    metaTitleOf(PRESS_PAGE),
    'Press Kit: Facts, Photos and Media Contact',
    PRESS_PAGE.title,
  ],
  ['/terms', typedTitle('terms'), 'Website and 3D Reference Terms'],
  [
    '/careers',
    metaTitleOf(CAREERS_PAGE),
    'Careers at a Sialkot Sportswear Factory',
    CAREERS_PAGE.title,
  ],
  ['/contact', typedTitle('contact'), 'Contact a Sialkot Private Label Manufacturer'],
  ['/privacy', typedTitle('privacy'), 'Privacy Notice: What We Collect and Why'],
  [
    '/glossary',
    metaTitleOf(GLOSSARY_INDEX),
    'Garment and Export Terms in Plain Words',
    GLOSSARY_INDEX.title,
  ],
  [
    '/policies',
    metaTitleOf(POLICIES_INDEX),
    'Factory Policies: Labor, Safety, Quality',
    POLICIES_INDEX.title,
  ],
  [
    '/policies/quality',
    metaTitleOf(policy('/policies/quality')),
    'Quality Policy: Checks on Every Order',
    'Quality',
  ],
  [
    '/community',
    metaTitleOf(COMMUNITY_PAGE),
    'Work and Community in Sialkot Since 1889',
    COMMUNITY_PAGE.title,
  ],
  [
    '/policies/environmental',
    metaTitleOf(policy('/policies/environmental')),
    'Environmental Policy: Solar Power and Scraps',
    'Environmental',
  ],
  [
    '/policies/equal-opportunity',
    metaTitleOf(policy('/policies/equal-opportunity')),
    'Equal Opportunity Policy',
    'Equal Opportunity',
  ],
  [
    '/policies/health-and-safety',
    metaTitleOf(policy('/policies/health-and-safety')),
    'Health and Safety Policy',
    'Health and Safety',
  ],
  [
    '/policies/workplace-conduct',
    metaTitleOf(policy('/policies/workplace-conduct')),
    'Workplace Conduct Policy',
    'Workplace Conduct',
  ],
  [
    '/policies/health-and-vaccination',
    metaTitleOf(policy('/policies/health-and-vaccination')),
    'Health and Vaccination Policy',
    'Health and Vaccination',
  ],
]

/*
 * 2026-11-15: three hubs whose titles were under 30 characters with the brand (Screaming Frog that
 * day: "Buyer Guides", "Case studies", "Journal"), a title too short to say what the page holds.
 * The owner approved these words that day; the short titles stay the breadcrumbs.
 */
const APPROVED_NOV: typeof APPROVED = [
  [
    '/guides',
    metaTitleOf(GUIDES_INDEX),
    'Apparel Manufacturing Guides for Brands',
    GUIDES_INDEX.title,
  ],
  [
    '/case-studies',
    metaTitleOf(CASE_STUDIES_HUB),
    'Case Studies: Garments Made in Sialkot',
    CASE_STUDIES_HUB.title,
  ],
  [
    '/journal',
    metaTitleOf(JOURNAL_HUB),
    'Journal: Notes From a Sialkot Factory',
    JOURNAL_HUB.title,
  ],
]

describe('the search titles the owner approved on 2026-10-26 and 2026-11-15', () => {
  for (const [path, shipped, approved, short] of [...APPROVED, ...APPROVED_NOV]) {
    it(`${path}: "${approved}"`, () => {
      expect(shipped).toBe(approved)
      expect(`${shipped}${BRAND_SUFFIX}`.length).toBeLessThanOrEqual(TITLE_MAX)
    })
    if (short !== undefined) {
      it(`${path}: the breadcrumb and link keep the short "${short}"`, () => {
        expect(short).not.toBe(shipped)
        expect(short.length).toBeLessThan(shipped.length)
      })
    }
  }

  // The words above reach the page only if its metadata asks for them (2026-11-15).
  it('the three hubs put their search title, not their short one, in the <title>', () => {
    for (const folder of ['guides', 'case-studies', 'journal']) {
      const source = readFileSync(join(FRONTEND, folder, 'page.tsx'), 'utf8')
      expect(source, folder).toMatch(/buildMetadata\(\{\s*title: metaTitleOf\(/)
    }
  })

  it('no two pages share a search title', () => {
    const titles = [
      // The policies come from POLICIES below, so they are not counted twice.
      ...APPROVED.filter(([path]) => !path.startsWith('/policies/')).map(([, shipped]) => shipped),
      metaTitleOf(CASE_STUDIES_HUB),
      metaTitleOf(JOURNAL_HUB),
      ...POLICIES.map(metaTitleOf),
      ...FAQ_TOPICS.map(metaTitleOf),
      ...GUIDES.map(metaTitleOf),
      metaTitleOf(GUIDES_INDEX),
    ]
    expect(new Set(titles).size).toBe(titles.length)
  })

  it('gives all 5 English FAQ topic pages a B2B metaTitle <= 60 chars wired via metaTitleOf', () => {
    expect(FAQ_TOPICS).toHaveLength(5)
    for (const topic of FAQ_TOPICS) {
      expect(topic.metaTitle, `${topic.path} missing metaTitle`).toBeTruthy()
      expect(topic.metaTitle, topic.path).not.toBe(topic.title)
      expect(`${metaTitleOf(topic)}${BRAND_SUFFIX}`.length, topic.path).toBeLessThanOrEqual(
        TITLE_MAX,
      )
      const slug = topic.path.replace('/faq/', '')
      const source = readFileSync(join(FRONTEND, 'faq', slug, 'page.tsx'), 'utf8')
      // Since #822 the page takes its metadata from faqTopicMetadata, which titles with
      // metaTitleOf (faqs.test.ts checks the helper itself).
      expect(source, `faq/${slug}/page.tsx`).toMatch(
        /metadata:\s*Metadata\s*=\s*faqTopicMetadata\(PATH\)/,
      )
    }
  })
})

describe('Russian B2B search titles and brand-suffix preservation', () => {
  const RU_APP = join(__dirname, '..', 'app', '(ru)', 'ru')
  const RU_MAX_RAW = TITLE_MAX - BRAND_SUFFIX.length // 46 characters

  const ruTypedTitle = (folder: string) => {
    const source = readFileSync(join(RU_APP, folder, 'page.tsx'), 'utf8')
    const match = source.match(/buildMetadata\(\{\s*title: '([^']+)'/)
    if (!match?.[1]) throw new Error(`ru/${folder}/page.tsx: no typed title`)
    return match[1]
  }

  const ALL_RU_GUIDES = [...GUIDES_RU, ...LIBRARY_GUIDES_RU]
  const TEMPLATED_RU_TITLES: ReadonlyArray<readonly [string, string]> = [
    ['/ru/products', PRODUCTS_TITLE_RU],
    ['/ru/contact', ruTypedTitle('contact')],
    ['/ru/privacy', ruTypedTitle('privacy')],
    ['/ru/terms', ruTypedTitle('terms')],
    ...FAMILY_PAGES_RU.map((page) => [`/ru${page.path}`, metaTitleOf(page)] as const),
    ['/ru/guides', metaTitleOf(GUIDES_INDEX_RU)],
    ...ALL_RU_GUIDES.map((guide) => [`/ru${guide.path}`, metaTitleOf(guide)] as const),
    ['/ru/policies', metaTitleOf(POLICIES_INDEX_RU)],
    ...POLICIES_RU.map((entry) => [`/ru${entry.path}`, metaTitleOf(entry)] as const),
    ['/ru/faq', metaTitleOf(FAQ_INDEX_RU)],
    ...FAQ_TOPICS_RU.map((topic) => [`/ru${topic.path}`, metaTitleOf(topic)] as const),
    ['/ru/glossary', metaTitleOf(GLOSSARY_INDEX_RU)],
    ['/ru/careers', metaTitleOf(CAREERS_PAGE_RU)],
    ['/ru/community', metaTitleOf(COMMUNITY_PAGE_RU)],
    ['/ru/press', metaTitleOf(PRESS_PAGE_RU)],
    ['/ru/about', metaTitleOf(ABOUT_PAGE_RU)],
    ['/ru/inside-the-factory', metaTitleOf(FACTORY_PAGE_RU)],
    ['/ru/journal', metaTitleOf(JOURNAL_HUB_RU)],
    ['/ru/case-studies', metaTitleOf(CASE_STUDIES_HUB_RU)],
    ...FILM_WATCH_PAGES.map(
      (watch) => [`/ru${watch.path}`, filmWatchWords(watch, 'ru').title] as const,
    ),
  ]

  it('keeps every templated /ru raw title within 46 characters so " | RUN APPAREL" fits in 60', () => {
    expect(TEMPLATED_RU_TITLES).toHaveLength(74)
    for (const [path, title] of TEMPLATED_RU_TITLES) {
      expect(
        title.length,
        `${path}: "${title}" is ${title.length} chars (max ${RU_MAX_RAW})`,
      ).toBeLessThanOrEqual(RU_MAX_RAW)
      expect(`${title}${BRAND_SUFFIX}`.length, path).toBeLessThanOrEqual(TITLE_MAX)
    }
    // The home title (owner, 2026-12-17) is the English one's twin: its words before the bar fit
    // the 60 a result shows whole, and only the brand after it may be cut (pageDescriptions.test.ts).
    expect(HOME_TITLE_RU).toBe(
      'Производитель спортивной одежды СТМ в Сиалкоте, Пакистан | RUN APPAREL',
    )
    expect((HOME_TITLE_RU.split(' | ')[0] ?? '').length).toBeLessThanOrEqual(TITLE_MAX)
    expect(HOME_DESCRIPTION_RU.length).toBeLessThanOrEqual(DESCRIPTION_MAX)
    const ruTitles = TEMPLATED_RU_TITLES.map(([, title]) => title)
    expect(new Set(ruTitles).size).toBe(ruTitles.length)
  })

  it('gives all 5 Russian FAQ topic pages a B2B metaTitle <= 46 chars wired via metaTitleOf', () => {
    expect(FAQ_TOPICS_RU).toHaveLength(5)
    for (const topic of FAQ_TOPICS_RU) {
      expect(topic.metaTitle, `/ru${topic.path} missing metaTitle`).toBeTruthy()
      expect(topic.metaTitle, `/ru${topic.path}`).not.toBe(topic.title)
      expect(topic.metaTitle?.length, `/ru${topic.path}`).toBeLessThanOrEqual(RU_MAX_RAW)
      const slug = topic.path.replace('/faq/', '')
      const source = readFileSync(join(RU_APP, 'faq', slug, 'page.tsx'), 'utf8')
      expect(source, `ru/faq/${slug}/page.tsx`).toMatch(
        /metadata:\s*Metadata\s*=\s*faqTopicMetadata\(PATH,\s*'ru'\)/,
      )
    }
  })

  it('gives the 5 Russian twin guides from commit 51e47f93 and sportswear-fibers a metaTitle <= 46 chars', () => {
    const required = [
      '/guides/fabric-and-garment-testing',
      '/guides/yarn-count-and-denier',
      '/guides/how-soccer-balls-are-made',
      '/guides/clothing-labels',
      '/guides/apparel-design-software',
      '/guides/sportswear-fibers',
    ]
    for (const path of required) {
      const guide = ALL_RU_GUIDES.find((entry) => entry.path === path)
      expect(guide?.metaTitle, `${path} missing metaTitle`).toBeTruthy()
      expect(guide?.metaTitle?.length, path).toBeLessThanOrEqual(RU_MAX_RAW)
    }
    const guideMetadataUsesMetaTitle = (helperSource: string) => {
      const block = helperSource.match(/export function guideMetadata\([\s\S]*?\n\}/)?.[0] ?? ''
      return /title:\s*metaTitleOf\(/.test(block)
    }
    const routeUsesGuideMetadata = (routeSource: string) =>
      /export const metadata\b[^\n]*=\s*guideMetadata\(/.test(routeSource)

    const routeMetadataSource = readFileSync(join(__dirname, 'routeMetadata.ts'), 'utf8')
    expect(guideMetadataUsesMetaTitle(routeMetadataSource)).toBe(true)
    // NEGATIVE CONTROL: reverting guideMetadata() to raw `guide.title` fails.
    expect(
      guideMetadataUsesMetaTitle(
        routeMetadataSource.replace('title: metaTitleOf(guide)', 'title: guide.title'),
      ),
    ).toBe(false)

    for (const guide of ALL_RU_GUIDES.filter((entry) => entry.metaTitle)) {
      const slug = guide.path.replace('/guides/', '')
      const source = readFileSync(join(RU_APP, 'guides', slug, 'page.tsx'), 'utf8')
      expect(routeUsesGuideMetadata(source), `ru/guides/${slug}/page.tsx`).toBe(true)
    }
    // NEGATIVE CONTROL: a Russian guide page inlining raw `.title` instead of guideMetadata() fails.
    expect(
      routeUsesGuideMetadata(
        "export const metadata: Metadata = buildMetadata({ title: guideAt(PATH).title, description: '', path: PATH, locale: 'ru' })",
      ),
    ).toBe(false)
  })

  it('includes Russian B2B procurement terms and <= 160-char descriptions on /ru home and all 12 buyer pages', () => {
    const homeCorpus = `${HOME_TITLE_RU} ${HOME_DESCRIPTION_RU}`.toLowerCase()
    for (const term of ['контрактн', 'стм', 'оптом', 'пакистан']) {
      expect(homeCorpus, `/ru home missing "${term}"`).toContain(term)
    }
    const firstOrderMinimum =
      FACTS.find((entry) => entry.label.startsWith('Minimum order'))?.value ?? ''
    const statesBothMinimums = (text: string) =>
      text.includes(STANDARD_MINIMUM) && text.includes(firstOrderMinimum)
    expect(statesBothMinimums(HOME_DESCRIPTION_RU)).toBe(true)
    // NEGATIVE CONTROL: a stale Russian home description citing only 50 fails.
    expect(
      statesBothMinimums(
        'RUN APPAREL — контрактное производство спортивной одежды оптом в Пакистане. От 50 шт./модель.',
      ),
    ).toBe(false)
    expect(FAMILY_PAGES_RU).toHaveLength(12)
    for (const page of FAMILY_PAGES_RU) {
      expect(
        page.description.length,
        `${page.path} description is ${page.description.length} chars`,
      ).toBeLessThanOrEqual(DESCRIPTION_MAX)
      const corpus = `${page.title} ${page.description} ${page.lede}`.toLowerCase()
      expect(corpus, `${page.path} missing контрактн*`).toContain('контрактн')
      expect(corpus, `${page.path} missing СТМ`).toContain('стм')
      expect(corpus, `${page.path} missing оптом`).toContain('оптом')
      expect(corpus, `${page.path} missing Пакистан`).toContain('пакистан')
    }
  })
})

import { performance } from 'node:perf_hooks'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { keptRenders } from '../../pageCache.mjs'
import { FALLBACK_SITE_SETTINGS } from './projectPublic'

/**
 * Per-render D1 query deduplication during kept-page draws (`keptRenders().run(...)`) and
 * parallelized detail routes (`journal/[slug]/page.tsx`, `case-studies/[slug]/page.tsx`).
 *
 * Exercises the real `content.ts` and the real route handlers against an instrumented stand-in
 * for Payload so we can measure exact D1 query counts, failure eviction, cross-render freshness,
 * and concurrent vs sequential latency.
 */

const payload = vi.hoisted(() => ({
  findGlobal: vi.fn(),
  find: vi.fn(),
}))
const reported = vi.hoisted(() => vi.fn(async () => {}))
const notFoundMock = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
)

vi.mock('server-only', () => ({}))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: vi.fn(async () => payload) }))
vi.mock('./reportCaught', () => ({ reportCaught: reported }))
vi.mock('next/navigation', () => ({ notFound: notFoundMock }))

const content = await import('./content')
const journalDetailRoute = await import('../app/(frontend)/journal/[slug]/page')
const caseStudyDetailRoute = await import('../app/(frontend)/case-studies/[slug]/page')
const caseStudyIndexRoute = await import('../app/(frontend)/case-studies/page')
const russianCaseStudyIndexRoute = await import('../app/(ru)/ru/case-studies/page')
const journalIndexRoute = await import('../app/(frontend)/journal/page')

const SAMPLE_SETTINGS = {
  companyName: 'RUN APPAREL',
  contactEmail: 'hello@wear-run.com',
}

const SAMPLE_PRODUCT = {
  id: 1,
  slug: 'core-hoodie',
  productName: 'Core Hoodie',
  productCode: 'RH-01',
  category: 'Hoodies',
  status: 'published',
  sortOrder: 1,
  colourways: [
    {
      slug: 'black',
      name: 'Black',
      hex: '#111111',
      modelGlb: { url: 'https://media.wear-run.com/models/core-hoodie-black.glb' },
    },
  ],
}

const SAMPLE_JOURNAL_POST = {
  _status: 'published',
  slug: 'how-we-grade-tech-fleece',
  title: 'How we grade tech fleece',
  description: 'A look at tolerance and shrinkage across production runs.',
  publishedAt: '2026-11-10T00:00:00.000Z',
  updatedAt: '2026-11-12T00:00:00.000Z',
  body: null,
}

const SAMPLE_CASE_STUDY = {
  _status: 'published',
  slug: 'nordic-running-club-shell',
  title: 'Lightweight shell for a Nordic running club',
  description: 'Custom seam-sealed shells delivered in eight weeks.',
  firstPublishedAt: '2026-11-20T00:00:00.000Z',
  updatedAt: '2026-11-22T00:00:00.000Z',
  clientQuote: 'Every seam held up in winter rain.',
  quoteAttribution: 'Running club, Oslo',
  clientPermission: true,
  clientNamed: false,
  relatedProducts: [],
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function drawnToKeep<T>(work: () => Promise<T>): Promise<{ value: T; spoiled: boolean }> {
  const render = { spoiled: false }
  const value = await keptRenders().run(render, work)
  return { value, spoiled: render.spoiled }
}

function setupHealthyPayload(latencyMs = 0) {
  payload.findGlobal.mockImplementation(async () => {
    if (latencyMs > 0) await delay(latencyMs)
    return SAMPLE_SETTINGS
  })
  payload.find.mockImplementation(async (args: { collection: string }) => {
    if (latencyMs > 0) await delay(latencyMs)
    if (args.collection === 'products') return { docs: [SAMPLE_PRODUCT] }
    if (args.collection === 'journal-posts') return { docs: [SAMPLE_JOURNAL_POST] }
    if (args.collection === 'case-studies') return { docs: [SAMPLE_CASE_STUDY] }
    return { docs: [] }
  })
}

describe('per-render deduplication during kept-page draws', () => {
  beforeEach(() => {
    payload.findGlobal.mockReset()
    payload.find.mockReset()
    reported.mockClear()
    notFoundMock.mockClear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('deduplicates sequential and concurrent getSiteSettings() calls within one kept render', async () => {
    setupHealthyPayload(5)

    const { value, spoiled } = await drawnToKeep(async () => {
      const [a, b] = await Promise.all([content.getSiteSettings(), content.getSiteSettings()])
      const c = await content.getSiteSettings()
      const d = await content.getSiteSettings()
      return [a, b, c, d]
    })

    expect(spoiled).toBe(false)
    expect(payload.findGlobal).toHaveBeenCalledTimes(1)
    expect(value.every((settings) => settings.companyName === 'RUN APPAREL')).toBe(true)
  })

  it('deduplicates all collection loaders per unique key within one kept render', async () => {
    setupHealthyPayload(5)

    await drawnToKeep(async () => {
      await Promise.all([content.getProductCards(), content.getProductCards()])
      await content.getProductCards()
      await Promise.all([
        content.getProductCardsBySlugs(['core-hoodie', 'second-garment']),
        content.getProductCardsBySlugs(['second-garment', 'core-hoodie']),
      ])

      await Promise.all([content.getJournalPosts(), content.getJournalPosts()])
      await content.getJournalPosts()

      await Promise.all([
        content.getJournalPost('how-we-grade-tech-fleece'),
        content.getJournalPost('how-we-grade-tech-fleece'),
      ])
      await content.getJournalPost('how-we-grade-tech-fleece')
      await content.getJournalPost('another-slug')

      await Promise.all([content.getCaseStudies(), content.getCaseStudies()])
      await Promise.all([
        content.getCaseStudiesWithGarments(),
        content.getCaseStudiesWithGarments(),
      ])
      await Promise.all([content.getClientQuotes(), content.getClientQuotes()])
      await content.getClientQuotes()

      await Promise.all([
        content.getCaseStudy('nordic-running-club-shell'),
        content.getCaseStudy('nordic-running-club-shell'),
      ])
      await content.getCaseStudy('nordic-running-club-shell')
      await content.getCaseStudy('second-study')
    })

    const countsByCollection = payload.find.mock.calls.reduce<Record<string, number>>(
      (acc, [args]) => {
        const key = (args as { collection: string }).collection
        acc[key] = (acc[key] ?? 0) + 1
        return acc
      },
      {},
    )
    // products: 1 full catalog + 1 coalesced slug batch = 2,
    // journal-posts: 1 list + 2 distinct slugs = 3,
    // case-studies: 1 light list + 1 garments list + 1 depth-0 quotes list + 2 distinct slugs = 5
    expect(countsByCollection).toEqual({
      products: 2,
      'journal-posts': 3,
      'case-studies': 5,
    })
  })

  it('reads D1 fresh across two separate kept renders and ignores the 60s cross-request cache', async () => {
    payload.findGlobal
      .mockResolvedValueOnce({ companyName: 'Before Save' })
      .mockResolvedValueOnce({ companyName: 'After Save' })

    const first = await drawnToKeep(() => content.getSiteSettings())
    const second = await drawnToKeep(() => content.getSiteSettings())

    expect(first.value.companyName).toBe('Before Save')
    expect(second.value.companyName).toBe('After Save')
    expect(payload.findGlobal).toHaveBeenCalledTimes(2)
  })

  it('isolates concurrent kept renders so they never share promises', async () => {
    let call = 0
    payload.findGlobal.mockImplementation(async () => {
      const id = ++call
      await delay(10)
      return { companyName: `Render ${id}` }
    })

    const [a, b] = await Promise.all([
      drawnToKeep(async () => {
        const r1 = await content.getSiteSettings()
        const r2 = await content.getSiteSettings()
        return [r1.companyName, r2.companyName]
      }),
      drawnToKeep(async () => {
        const r1 = await content.getSiteSettings()
        const r2 = await content.getSiteSettings()
        return [r1.companyName, r2.companyName]
      }),
    ])

    expect(a.value[0]).toBe(a.value[1])
    expect(b.value[0]).toBe(b.value[1])
    expect(a.value[0]).not.toBe(b.value[0])
    expect(payload.findGlobal).toHaveBeenCalledTimes(2)
  })

  it('evicts a failed per-render entry, spoils the render, reports the error, and never caches the failure', async () => {
    payload.findGlobal
      .mockRejectedValueOnce(new Error('D1 busy'))
      .mockResolvedValueOnce({ companyName: 'Recovered Co' })

    const { value, spoiled } = await drawnToKeep(async () => {
      const first = await content.getSiteSettings()
      // Second call in the same render must retry D1 because the failed entry was evicted.
      const second = await content.getSiteSettings()
      return { first, second }
    })

    expect(value.first.companyName).toBe(FALLBACK_SITE_SETTINGS.companyName)
    expect(value.second.companyName).toBe('Recovered Co')
    expect(spoiled).toBe(true)
    expect(reported).toHaveBeenCalledWith('content.site-settings', expect.any(Error))
    expect(payload.findGlobal).toHaveBeenCalledTimes(2)
  })

  it('never writes missing or failed detail lookups into cross-request caches', async () => {
    // Missing slug: returns missing, not cached across requests
    const freshSlug = 'never-cached-missing-slug'
    payload.find.mockResolvedValueOnce({ docs: [] }).mockResolvedValueOnce({
      docs: [{ ...SAMPLE_JOURNAL_POST, slug: freshSlug }],
    })
    expect(await content.getJournalPost(freshSlug)).toEqual({ status: 'missing' })
    expect((await content.getJournalPost(freshSlug)).status).toBe('found')
    expect(payload.find).toHaveBeenCalledTimes(2)

    // Failed slug inside kept render: returns failed, spoils render, evicts per-render entry, and does not cache
    payload.find.mockReset()
    payload.find
      .mockRejectedValueOnce(new Error('D1 timeout'))
      .mockResolvedValueOnce({ docs: [SAMPLE_CASE_STUDY] })

    const { value, spoiled } = await drawnToKeep(async () => {
      const failed = await content.getCaseStudy('nordic-running-club-shell')
      const recovered = await content.getCaseStudy('nordic-running-club-shell')
      return { failed, recovered }
    })

    expect(value.failed).toEqual({ status: 'failed' })
    expect(value.recovered.status).toBe('found')
    expect(spoiled).toBe(true)
    expect(reported).toHaveBeenCalledWith('content.case-study', expect.any(Error))
    expect(payload.find).toHaveBeenCalledTimes(2)
  })
})

describe('detail route parallelization and error handling', () => {
  beforeEach(() => {
    payload.findGlobal.mockReset()
    payload.find.mockReset()
    reported.mockClear()
    notFoundMock.mockClear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('journal/[slug]/page.tsx runs getJournalPost and getSiteSettings concurrently on healthy renders', async () => {
    let active = 0
    let maxActive = 0
    payload.findGlobal.mockImplementation(async () => {
      active += 1
      maxActive = Math.max(maxActive, active)
      await delay(30)
      active -= 1
      return SAMPLE_SETTINGS
    })
    payload.find.mockImplementation(async () => {
      active += 1
      maxActive = Math.max(maxActive, active)
      await delay(30)
      active -= 1
      return { docs: [SAMPLE_JOURNAL_POST] }
    })

    await drawnToKeep(async () => {
      const params = Promise.resolve({ slug: SAMPLE_JOURNAL_POST.slug })
      await journalDetailRoute.generateMetadata({ params })
      await journalDetailRoute.default({ params })
    })

    expect(maxActive).toBe(2)
    expect(payload.findGlobal).toHaveBeenCalledTimes(1)
    expect(payload.find).toHaveBeenCalledTimes(1)
  })

  it('case-studies/[slug]/page.tsx runs getCaseStudy and getSiteSettings concurrently in generateMetadata', async () => {
    let active = 0
    let maxActive = 0
    payload.findGlobal.mockImplementation(async () => {
      active += 1
      maxActive = Math.max(maxActive, active)
      await delay(30)
      active -= 1
      return SAMPLE_SETTINGS
    })
    payload.find.mockImplementation(async () => {
      active += 1
      maxActive = Math.max(maxActive, active)
      await delay(30)
      active -= 1
      return { docs: [SAMPLE_CASE_STUDY] }
    })

    await drawnToKeep(async () => {
      const params = Promise.resolve({ slug: SAMPLE_CASE_STUDY.slug })
      await caseStudyDetailRoute.generateMetadata({ params })
      await caseStudyDetailRoute.default({ params })
    })

    expect(maxActive).toBe(2)
    expect(payload.findGlobal).toHaveBeenCalledTimes(1)
    expect(payload.find).toHaveBeenCalledTimes(1)
  })

  it('preserves notFound() for missing slugs and throws on failed lookups for both detail routes', async () => {
    payload.findGlobal.mockResolvedValue(SAMPLE_SETTINGS)

    // Missing journal post -> notFound()
    payload.find.mockResolvedValueOnce({ docs: [] })
    await expect(
      drawnToKeep(() =>
        journalDetailRoute.generateMetadata({ params: Promise.resolve({ slug: 'missing-post' }) }),
      ),
    ).rejects.toThrow('NEXT_NOT_FOUND')
    expect(notFoundMock).toHaveBeenCalledTimes(1)

    // Failed journal post -> Error (500)
    payload.find.mockRejectedValueOnce(new Error('D1 down'))
    await expect(
      drawnToKeep(() =>
        journalDetailRoute.default({ params: Promise.resolve({ slug: 'broken-post' }) }),
      ),
    ).rejects.toThrow('The Journal post could not be read.')

    // Missing case study -> notFound()
    payload.find.mockResolvedValueOnce({ docs: [] })
    await expect(
      drawnToKeep(() =>
        caseStudyDetailRoute.generateMetadata({
          params: Promise.resolve({ slug: 'missing-study' }),
        }),
      ),
    ).rejects.toThrow('NEXT_NOT_FOUND')
    expect(notFoundMock).toHaveBeenCalledTimes(2)

    // Failed case study -> Error (500)
    payload.find.mockRejectedValueOnce(new Error('D1 down'))
    await expect(
      drawnToKeep(() =>
        caseStudyDetailRoute.generateMetadata({
          params: Promise.resolve({ slug: 'broken-study' }),
        }),
      ),
    ).rejects.toThrow('The case study could not be read.')
  })
})

describe('simulated kept-render route benchmark (50ms D1 latency per query)', () => {
  const D1_LATENCY_MS = 50

  beforeEach(() => {
    payload.findGlobal.mockReset()
    payload.find.mockReset()
    reported.mockClear()
    notFoundMock.mockClear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setupHealthyPayload(D1_LATENCY_MS)
  })

  async function measureRoute(name: string, simulate: () => Promise<void>) {
    payload.findGlobal.mockClear()
    payload.find.mockClear()
    const start = performance.now()
    await drawnToKeep(simulate)
    const durationMs = Math.round(performance.now() - start)
    const settingsQueries = payload.findGlobal.mock.calls.length
    const findQueries = payload.find.mock.calls.length
    console.info(
      `[benchmark] ${name}: settings=${settingsQueries}, find=${findQueries}, total=${settingsQueries + findQueries}, duration=${durationMs}ms`,
    )
    return { settingsQueries, findQueries, durationMs }
  }

  it('measures kept renders for /, /journal, /journal/[slug], and /case-studies/[slug]', async () => {
    // `/` and `/ru`: layout generateMetadata + layout render + HomePageView(settings, products, quotes)
    const home = await measureRoute('/', async () => {
      await content.getSiteSettings() // layout generateMetadata
      await content.getSiteSettings() // layout body
      await Promise.all([
        content.getSiteSettings(),
        content.getProductCards(),
        content.getClientQuotes(),
      ])
    })

    // `/journal`: layout generateMetadata + layout render + journal generateMetadata + JournalPage
    const journal = await measureRoute('/journal', async () => {
      await content.getSiteSettings() // layout generateMetadata
      await content.getSiteSettings() // layout body
      await journalIndexRoute.generateMetadata()
      await journalIndexRoute.default()
    })

    // `/journal/[slug]`: layout generateMetadata + layout render + page generateMetadata + JournalPostPage
    const journalSlug = await measureRoute('/journal/[slug]', async () => {
      const params = Promise.resolve({ slug: SAMPLE_JOURNAL_POST.slug })
      await content.getSiteSettings() // layout generateMetadata
      await content.getSiteSettings() // layout body
      await journalDetailRoute.generateMetadata({ params })
      await journalDetailRoute.default({ params })
    })

    // `/case-studies/[slug]`: layout generateMetadata + layout render + page generateMetadata + CaseStudyRoute
    const caseStudySlug = await measureRoute('/case-studies/[slug]', async () => {
      const params = Promise.resolve({ slug: SAMPLE_CASE_STUDY.slug })
      await content.getSiteSettings() // layout generateMetadata
      await content.getSiteSettings() // layout body
      await caseStudyDetailRoute.generateMetadata({ params })
      await caseStudyDetailRoute.default({ params })
    })

    expect(home.settingsQueries).toBe(1)
    expect(home.findQueries).toBe(2) // products + case-studies (for quotes)
    expect(journal.settingsQueries).toBe(1)
    expect(journal.findQueries).toBe(1) // journal-posts
    expect(journalSlug.settingsQueries).toBe(1)
    expect(journalSlug.findQueries).toBe(1) // journal-post(slug)
    expect(caseStudySlug.settingsQueries).toBe(1)
    expect(caseStudySlug.findQueries).toBe(1) // case-study(slug)
  })

  it('records query counts and hydrated product rows across all three case-study routes with linked garments', async () => {
    const linkedGarments = [
      SAMPLE_PRODUCT,
      { ...SAMPLE_PRODUCT, id: 2, slug: 'tempo-shell', productName: 'Tempo Shell' },
    ]
    const catalog = [
      ...linkedGarments,
      ...Array.from({ length: 18 }, (_, i) => ({
        ...SAMPLE_PRODUCT,
        id: i + 3,
        slug: `extra-product-${i + 1}`,
        productName: `Extra Product ${i + 1}`,
      })),
    ]
    const studies = [
      { ...SAMPLE_CASE_STUDY, slug: 'study-1', relatedProducts: [linkedGarments[0]] },
      { ...SAMPLE_CASE_STUDY, slug: 'study-2', relatedProducts: [linkedGarments[1]] },
      { ...SAMPLE_CASE_STUDY, slug: 'study-3', relatedProducts: [linkedGarments[0]] },
    ]

    let hydratedProductRows = 0
    payload.find.mockImplementation(
      async (args: { collection: string; where?: Record<string, unknown>; limit?: number }) => {
        if (args.collection === 'case-studies') {
          const slugMatch = /"slug":\{"equals":"([^"]+)"\}/.exec(
            JSON.stringify(args.where ?? {}),
          )?.[1]
          return { docs: slugMatch ? studies.filter((s) => s.slug === slugMatch) : studies }
        }
        if (args.collection === 'products') {
          const inMatch = /"slug":\{"in":(\[[^\]]*\])\}/.exec(JSON.stringify(args.where ?? {}))?.[1]
          const slugs = inMatch ? (JSON.parse(inMatch) as string[]) : null
          const docs = (slugs ? catalog.filter((p) => slugs.includes(p.slug)) : catalog).slice(
            0,
            args.limit ?? catalog.length,
          )
          hydratedProductRows += docs.length
          return { docs }
        }
        return { docs: [] }
      },
    )

    // `/case-studies` (before: 1 + 3 + 1 = 5 find queries hydrating 20 products; after: 2 find queries hydrating 2 products)
    hydratedProductRows = 0
    const enIndex = await measureRoute('/case-studies (3 studies, 2 linked garments)', async () => {
      await content.getSiteSettings()
      await caseStudyIndexRoute.default()
    })
    const enHydrated = hydratedProductRows

    // `/ru/case-studies` (same 2 bounded queries)
    hydratedProductRows = 0
    const ruIndex = await measureRoute(
      '/ru/case-studies (3 studies, 2 linked garments)',
      async () => {
        await content.getSiteSettings()
        await russianCaseStudyIndexRoute.default()
      },
    )
    const ruHydrated = hydratedProductRows

    // `/case-studies/[slug]` (1 coalesced case-study query + 1 targeted product query hydrating 1 product)
    hydratedProductRows = 0
    const detail = await measureRoute('/case-studies/[slug] (1 linked garment)', async () => {
      const params = Promise.resolve({ slug: 'study-1' })
      await content.getSiteSettings()
      await caseStudyDetailRoute.generateMetadata({ params })
      await caseStudyDetailRoute.default({ params })
    })
    const detailHydrated = hydratedProductRows

    console.info(
      `[benchmark] hydrated product rows: /case-studies=${enHydrated}/${catalog.length}, /ru/case-studies=${ruHydrated}/${catalog.length}, /case-studies/[slug]=${detailHydrated}/${catalog.length}`,
    )

    expect(enIndex.findQueries).toBe(2)
    expect(enHydrated).toBe(2)
    expect(ruIndex.findQueries).toBe(2)
    expect(ruHydrated).toBe(2)
    expect(detail.findQueries).toBe(2)
    expect(detailHydrated).toBe(1)
  })
})

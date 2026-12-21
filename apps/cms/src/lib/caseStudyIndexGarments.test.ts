import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { keptRenders } from '../../pageCache.mjs'

/**
 * The case-study index cards show each study's first studio render (visual audit, 17 Dec 2026),
 * found through the study's related garments. Live after #922 both cards still drew the shared
 * "Proof, not promises." graphic: the list query leaves `relatedProducts` out of its `select`
 * (#790, kept light for eight routes), so every study arrived with no garments. This fake
 * database does what Payload does with a `select`: a field it does not name is not returned.
 */
const payload = vi.hoisted(() => ({ findGlobal: vi.fn(), find: vi.fn() }))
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
const englishIndexRoute = await import('../app/(frontend)/case-studies/page')
const russianIndexRoute = await import('../app/(ru)/ru/case-studies/page')
const detailRoute = await import('../app/(frontend)/case-studies/[slug]/page')

const makeGarment = (id: number, slug: string, name: string) => ({
  id,
  slug,
  productName: name,
  productCode: `RH-0${id}`,
  category: 'Hoodies',
  status: 'published',
  sortOrder: id,
  colourways: [
    {
      active: true,
      slug: 'black',
      displayName: 'Black',
      hexSwatch: '#111111',
      renderImage: { url: `https://media.wear-run.com/${slug}-black-render.webp`, alt: name },
    },
  ],
})

const GARMENT = makeGarment(1, 'core-hoodie', 'Core Hoodie')
const GARMENT_TWO = makeGarment(2, 'tempo-shell', 'Tempo Shell')
const UNLINKED_GARMENT = makeGarment(3, 'unlinked-tee', 'Unlinked Tee')

const STUDY = {
  _status: 'published',
  slug: 'nordic-running-club-shell',
  title: 'Lightweight shell for a Nordic running club',
  description: 'Custom seam-sealed shells delivered in eight weeks.',
  firstPublishedAt: '2026-11-20T00:00:00.000Z',
  updatedAt: '2026-11-22T00:00:00.000Z',
  clientPermission: true,
  clientNamed: false,
  relatedProducts: [GARMENT],
}

const STUDY_TWO = {
  ...STUDY,
  slug: 'alpine-trail-team-kit',
  title: 'Alpine trail team kit',
  firstPublishedAt: '2026-11-18T00:00:00.000Z',
  relatedProducts: [GARMENT, GARMENT_TWO],
}

const STUDY_NO_GARMENTS = {
  ...STUDY,
  slug: 'no-garments-study',
  title: 'Study without garments',
  relatedProducts: [],
}

type MockFindArgs = {
  collection: string
  where?: Record<string, unknown>
  limit?: number
  depth?: number
  pagination?: boolean
  joins?: boolean
  select?: Record<string, unknown>
}

async function drawnToKeep<T>(work: () => Promise<T>): Promise<{ value: T; spoiled: boolean }> {
  const render = { spoiled: false }
  const value = await keptRenders().run(render, work)
  return { value, spoiled: render.spoiled }
}

function mockFindWith(
  studies: ReadonlyArray<Record<string, unknown>>,
  products: ReadonlyArray<Record<string, unknown>> = [GARMENT, GARMENT_TWO, UNLINKED_GARMENT],
) {
  payload.find.mockImplementation(async (args: MockFindArgs) => {
    if (args.collection === 'case-studies') {
      const slugMatch = /"slug":\{"equals":"([^"]+)"\}/.exec(JSON.stringify(args.where ?? {}))?.[1]
      const filtered = slugMatch ? studies.filter((s) => s.slug === slugMatch) : studies
      return {
        docs: filtered.map((study) =>
          args.select
            ? Object.fromEntries(Object.entries(study).filter(([key]) => args.select?.[key]))
            : study,
        ),
      }
    }
    if (args.collection === 'products') {
      const inMatch = /"slug":\{"in":(\[[^\]]*\])\}/.exec(JSON.stringify(args.where ?? {}))?.[1]
      const slugs = inMatch ? (JSON.parse(inMatch) as string[]) : null
      const filtered = slugs ? products.filter((p) => slugs.includes(String(p.slug))) : products
      return { docs: filtered.slice(0, args.limit ?? filtered.length) }
    }
    return { docs: [] }
  })
}

beforeEach(() => {
  payload.find.mockReset()
  payload.findGlobal.mockReset()
  reported.mockClear()
  notFoundMock.mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mockFindWith([STUDY])
})

describe('the case-study index knows each study’s garments', () => {
  it('the list query alone drops them (why the cards fell back to the share graphic)', async () => {
    const { value: studies } = await drawnToKeep(() => content.getCaseStudies())
    expect(studies[0]?.garments).toEqual([])
  })

  it('getCaseStudiesWithGarments returns them in list order with exactly one D1 query for N studies', async () => {
    mockFindWith([STUDY, STUDY_TWO, STUDY_NO_GARMENTS])
    const { value: studies } = await drawnToKeep(() => content.getCaseStudiesWithGarments())
    expect(studies.map((s) => s.slug)).toEqual([
      'nordic-running-club-shell',
      'alpine-trail-team-kit',
      'no-garments-study',
    ])
    expect(studies[0]?.garments.map((g) => g.slug)).toEqual(['core-hoodie'])
    expect(studies[1]?.garments.map((g) => g.slug)).toEqual(['core-hoodie', 'tempo-shell'])
    expect(studies[2]?.garments).toEqual([])
    // Regression guard: must never fan out N+1 `getCaseStudy` queries per published study.
    expect(payload.find).toHaveBeenCalledTimes(1)
    expect(payload.find.mock.calls[0]?.[0]).toMatchObject({
      collection: 'case-studies',
      depth: 1,
      draft: false,
      pagination: false,
    })
    expect((payload.find.mock.calls[0]?.[0] as MockFindArgs | undefined)?.select).toHaveProperty(
      'relatedProducts',
      true,
    )
  })

  it('both index pages and the detail page load garments via getProductCardsBySlugs, never getProductCards', () => {
    for (const page of [
      '../app/(frontend)/case-studies/page.tsx',
      '../app/(ru)/ru/case-studies/page.tsx',
    ]) {
      const code = readFileSync(new URL(page, import.meta.url), 'utf8')
      expect(code, page).toContain('getCaseStudiesWithGarments()')
      expect(code, page).toContain('getProductCardsBySlugs(')
      expect(code, page).not.toContain('getProductCards()')
    }
    const detailCode = readFileSync(
      new URL('../app/(frontend)/case-studies/[slug]/page.tsx', import.meta.url),
      'utf8',
    )
    expect(detailCode).toContain('getProductCardsBySlugs(')
    expect(detailCode).not.toContain('getProductCards()')
  })

  it('getCaseStudiesWithGarments handles D1 failure identically to getCaseStudies', async () => {
    payload.find
      .mockRejectedValueOnce(new Error('D1 timeout'))
      .mockResolvedValueOnce({ docs: [STUDY] })

    const { value, spoiled } = await drawnToKeep(async () => {
      const failed = await content.getCaseStudiesWithGarments()
      const recovered = await content.getCaseStudiesWithGarments()
      return { failed, recovered }
    })

    expect(value.failed).toEqual([])
    expect(value.recovered.map((s) => s.slug)).toEqual(['nordic-running-club-shell'])
    expect(spoiled).toBe(true)
    expect(reported).toHaveBeenCalledWith('content.case-studies', expect.any(Error))
    expect(payload.find).toHaveBeenCalledTimes(2)
  })
})

describe('targeted product card loading by slug and route query budgets', () => {
  it('queries only the deduplicated published slugs with bounded limit and no full-catalog scan', async () => {
    const { value: cards } = await drawnToKeep(() =>
      content.getProductCardsBySlugs(['core-hoodie', 'core-hoodie', 'tempo-shell', '  ']),
    )
    expect(cards.map((c) => c.slug)).toEqual(['core-hoodie', 'tempo-shell'])
    expect(payload.find).toHaveBeenCalledTimes(1)
    expect(payload.find.mock.calls[0]?.[0]).toMatchObject({
      collection: 'products',
      where: {
        and: [
          { status: { equals: 'published' } },
          { slug: { in: ['core-hoodie', 'tempo-shell'] } },
        ],
      },
      limit: 2,
      depth: 1,
      pagination: false,
      joins: false,
    })
  })

  it('returns [] with zero D1 queries when given no valid slugs', async () => {
    const { value: cards } = await drawnToKeep(() => content.getProductCardsBySlugs(['', '   ']))
    expect(cards).toEqual([])
    expect(payload.find).not.toHaveBeenCalled()
  })

  it('serves from warm productsCache with zero D1 queries when not drawingToKeep, and bypasses cache during kept renders', async () => {
    // Warm the in-process productsCache outside a kept render.
    mockFindWith([STUDY], [GARMENT, GARMENT_TWO, UNLINKED_GARMENT])
    const allCards = await content.getProductCards()
    expect(allCards).toHaveLength(3)
    payload.find.mockClear()

    // Non-kept request must filter from warm productsCache with zero D1 queries.
    const fromCache = await content.getProductCardsBySlugs(['tempo-shell', 'core-hoodie'])
    expect(fromCache.map((c) => c.slug)).toEqual(['core-hoodie', 'tempo-shell'])
    expect(payload.find).not.toHaveBeenCalled()

    // Kept-page render must ignore the 60s memory cache and hit D1 with only the requested slugs.
    const { value: fromDb } = await drawnToKeep(() =>
      content.getProductCardsBySlugs(['tempo-shell']),
    )
    expect(fromDb.map((c) => c.slug)).toEqual(['tempo-shell'])
    expect(payload.find).toHaveBeenCalledTimes(1)
    expect(payload.find.mock.calls[0]?.[0]).toMatchObject({
      collection: 'products',
      where: {
        and: [{ status: { equals: 'published' } }, { slug: { in: ['tempo-shell'] } }],
      },
      limit: 1,
    })
  })

  it('handles D1 failure in getProductCardsBySlugs by returning [], reporting, spoiling kept render, and evicting perRender', async () => {
    payload.find
      .mockRejectedValueOnce(new Error('D1 busy'))
      .mockResolvedValueOnce({ docs: [GARMENT] })

    const { value, spoiled } = await drawnToKeep(async () => {
      const failed = await content.getProductCardsBySlugs(['core-hoodie'])
      const recovered = await content.getProductCardsBySlugs(['core-hoodie'])
      return { failed, recovered }
    })

    expect(value.failed).toEqual([])
    expect(value.recovered.map((c) => c.slug)).toEqual(['core-hoodie'])
    expect(spoiled).toBe(true)
    expect(reported).toHaveBeenCalledWith('content.products', expect.any(Error))
    expect(payload.find).toHaveBeenCalledTimes(2)
  })

  it('English and Russian index routes execute at most 2 D1 queries (1 case-studies + 1 targeted products)', async () => {
    mockFindWith([STUDY, STUDY_TWO, STUDY_NO_GARMENTS])

    for (const renderIndex of [
      () => englishIndexRoute.default(),
      () => russianIndexRoute.default(),
    ]) {
      payload.find.mockClear()
      await drawnToKeep(renderIndex)
      expect(payload.find).toHaveBeenCalledTimes(2)
      expect((payload.find.mock.calls[0]?.[0] as MockFindArgs | undefined)?.collection).toBe(
        'case-studies',
      )
      expect(payload.find.mock.calls[1]?.[0]).toMatchObject({
        collection: 'products',
        where: {
          and: [
            { status: { equals: 'published' } },
            { slug: { in: ['core-hoodie', 'tempo-shell'] } },
          ],
        },
        limit: 2,
      })
    }
  })

  it('index routes skip the products query when no published study has linked garments', async () => {
    mockFindWith([STUDY_NO_GARMENTS])

    for (const renderIndex of [
      () => englishIndexRoute.default(),
      () => russianIndexRoute.default(),
    ]) {
      payload.find.mockClear()
      await drawnToKeep(renderIndex)
      expect(payload.find).toHaveBeenCalledTimes(1)
      expect((payload.find.mock.calls[0]?.[0] as MockFindArgs | undefined)?.collection).toBe(
        'case-studies',
      )
    }
  })

  it('detail route executes 1 coalesced case-studies query and 1 targeted products query for linked garments', async () => {
    mockFindWith([STUDY_TWO])
    payload.findGlobal.mockResolvedValue({ companyName: 'RUN APPAREL' })

    await drawnToKeep(async () => {
      const params = Promise.resolve({ slug: STUDY_TWO.slug })
      await detailRoute.generateMetadata({ params })
      await detailRoute.default({ params })
    })

    expect(payload.find).toHaveBeenCalledTimes(2)
    expect((payload.find.mock.calls[0]?.[0] as MockFindArgs | undefined)?.collection).toBe(
      'case-studies',
    )
    expect(payload.find.mock.calls[1]?.[0]).toMatchObject({
      collection: 'products',
      where: {
        and: [
          { status: { equals: 'published' } },
          { slug: { in: ['core-hoodie', 'tempo-shell'] } },
        ],
      },
      limit: 2,
    })
  })
})

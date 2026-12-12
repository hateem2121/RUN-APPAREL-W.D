import { beforeEach, describe, expect, it, vi } from 'vitest'
import { KEPT_TAGS, keptHeaders, keptRenders } from '../../pageCache.mjs'
import { CaseStudies } from '../collections/CaseStudies'
import { keptPagesAfterChange, keptPagesAfterDelete } from './contentVersion'

/**
 * How the clients' words reach the home page and the buyer pages (owner's choice, 10 Dec 2026),
 * read through the real `content.ts` against a stand-in for Payload: the healthy read, the degraded
 * read (D1 busy, as during a backup export), and the save that must refresh every page showing one.
 *
 * What would have to break for these to fail: a reader that throws into the page instead of
 * falling back, a fallback that is not reported or that lets the page be kept for a day without
 * its quotes, a quote shown without the client's permission, or a case-study save that no longer
 * marks the kept pages stale.
 */

const payload = vi.hoisted(() => ({ find: vi.fn() }))
const reported = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('server-only', () => ({}))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: vi.fn(async () => payload) }))
vi.mock('./reportCaught', () => ({ reportCaught: reported }))

const { getClientQuotes, getProductCards } = await import('./content')

/** A published case study as the database returns it, with the client's agreement. */
const study = {
  _status: 'published',
  slug: 'dutch-sports-club-team-kits-and-windbreakers',
  title: 'Team kits and windbreakers for a Dutch sports club',
  firstPublishedAt: '2026-11-28T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  clientQuote: 'Everything landed on time for the club.',
  quoteAttribution: 'Sports club, Netherlands',
  clientPermission: true,
  clientNamed: false,
}

/** Draw as worker.mjs draws a page it means to keep, and say whether the copy was spoiled. */
async function drawnToKeep<T>(read: () => Promise<T>): Promise<{ value: T; spoiled: boolean }> {
  const render = { spoiled: false }
  const value = await keptRenders().run(render, read)
  return { value, spoiled: render.spoiled }
}

describe('reading the clients’ words', () => {
  beforeEach(() => {
    payload.find.mockReset()
    reported.mockClear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('gives the agreed quotes, published only, and keeps the page', async () => {
    payload.find.mockResolvedValue({
      docs: [study, { ...study, slug: 'not-agreed', clientPermission: false }],
    })
    const { value, spoiled } = await drawnToKeep(getClientQuotes)
    expect(value).toEqual([
      {
        text: 'Everything landed on time for the club.',
        attribution: 'Sports club, Netherlands',
        path: '/case-studies/dutch-sports-club-team-kits-and-windbreakers',
        title: 'Team kits and windbreakers for a Dutch sports club',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ])
    expect(spoiled).toBe(false)
    expect(reported).not.toHaveBeenCalled()
    // Depth 0 with only the ten scalar fields: no image or related-product hydration.
    expect(payload.find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'case-studies',
        draft: false,
        depth: 0,
        pagination: false,
        where: { _status: { equals: 'published' } },
        select: {
          _status: true,
          slug: true,
          title: true,
          firstPublishedAt: true,
          updatedAt: true,
          clientPermission: true,
          clientNamed: true,
          clientName: true,
          clientQuote: true,
          quoteAttribution: true,
        },
      }),
    )
    const sentSelect = payload.find.mock.calls[0]?.[0]?.select as Record<string, unknown>
    expect(sentSelect).not.toHaveProperty('images')
    expect(sentSelect).not.toHaveProperty('shareImage')
    expect(sentSelect).not.toHaveProperty('relatedProducts')
  })

  it('a busy database gives no quotes, never an error, is reported, and the page is not kept', async () => {
    payload.find.mockRejectedValue(new Error('D1_ERROR: database is locked (backup export)'))
    const { value, spoiled } = await drawnToKeep(getClientQuotes)
    expect(value).toEqual([])
    expect(spoiled).toBe(true)
    expect(reported).toHaveBeenCalledWith('content.case-studies', expect.any(Error))
  })

  it('reads the database again once it is back (a failure is never remembered)', async () => {
    // Past the 60-second memory the earlier tests filled, so this read goes to the database.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 120_000)
    try {
      payload.find.mockRejectedValueOnce(new Error('busy')).mockResolvedValue({ docs: [study] })
      expect(await getClientQuotes()).toEqual([])
      expect((await getClientQuotes()).map((quote) => quote.attribution)).toEqual([
        'Sports club, Netherlands',
      ])
      expect(payload.find).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('serves a second quote read from memory within TTL without touching Payload', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 240_000)
    try {
      payload.find.mockResolvedValue({ docs: [study] })
      expect((await getClientQuotes()).length).toBe(1)
      expect((await getClientQuotes()).length).toBe(1)
      expect(payload.find).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
})

/**
 * The kept copies: every website page is kept under ONE tag (`KEPT_TAGS.pages`, pageCache.mjs), the
 * home page and the buyer pages with the rest, and a case-study save marks that tag stale in both
 * page stores (`recordContentChange`, contentVersion.test.ts pins the call). So a quote saved,
 * changed or withdrawn reaches every page that shows one without a hook of its own.
 */
describe('a case-study save refreshes the pages that show its quote', () => {
  it('the save and the deletion each mark the kept pages stale', () => {
    expect(CaseStudies.hooks?.afterChange).toContain(keptPagesAfterChange)
    expect(CaseStudies.hooks?.afterDelete).toContain(keptPagesAfterDelete)
  })

  it('a kept page carries the one tag a save marks stale, whatever its address', () => {
    expect(keptHeaders(new Headers()).get('cache-tag')).toBe(KEPT_TAGS.pages)
  })
})

describe('reading the product cards', () => {
  /** Same base-trip model as `endpoints/publicViewer.test.ts`: read + COUNT + rawUploads join. */
  const tripsFor = (args: { pagination?: boolean; joins?: unknown }): number =>
    1 + (args.pagination === false ? 0 : 1) + (args.joins === false ? 0 : 1)

  const productDoc = {
    slug: 'rxps',
    productName: 'Velocity Performance Tee',
    productCode: 'RXPS',
    category: 'tops',
    garmentType: 'T-Shirt',
    shortDescription: 'Breathable running tee',
    fabricComposition: '100% recycled polyester',
    gsm: '135',
    garmentFit: 'Athletic',
    performanceFeatures: [{ feature: 'Moisture-wicking' }],
    posterFallback: { url: 'https://media.wear-run.com/rxps-poster.webp', alt: 'Poster' },
    updatedAt: '2026-12-01T00:00:00.000Z',
    variantMode: 'separate-glb-per-colour',
    glbAsset: null,
    frontCameraOrbit: '0deg 82deg 105%',
    cameraTarget: 'auto auto auto',
    defaultFieldOfView: '30deg',
    colourways: [
      {
        active: true,
        slug: 'wine',
        displayName: 'Wine',
        hexSwatch: '#5b1e2d',
        variantId: 'Wine',
        renderImage: { url: 'https://media.wear-run.com/rxps-wine.webp', alt: 'Wine render' },
        posterPreview: { url: 'https://media.wear-run.com/rxps-wine-p.webp', alt: 'Wine poster' },
        glbAsset: { url: 'https://media.wear-run.com/rxps-wine.glb' },
      },
      {
        active: false,
        slug: 'retired-blue',
        displayName: 'Retired Blue',
        hexSwatch: '#112233',
        variantId: 'Blue',
        renderImage: null,
        posterPreview: null,
        glbAsset: null,
      },
    ],
  }

  beforeEach(() => {
    payload.find.mockReset()
    reported.mockClear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('disables COUNT and rawUploads joins and selects only ProductCard fields', async () => {
    expect(tripsFor({}), 'control: Payload defaults cost 3 base trips').toBe(3)
    payload.find.mockResolvedValue({ docs: [productDoc] })
    const { value, spoiled } = await drawnToKeep(getProductCards)
    expect(spoiled).toBe(false)
    expect(value).toHaveLength(1)
    expect(value[0]?.colourNames).toEqual(['Wine'])
    expect(value[0]?.model?.url).toBe('https://media.wear-run.com/rxps-wine.glb')

    const args = payload.find.mock.calls[0]?.[0] as {
      pagination?: boolean
      joins?: unknown
      depth?: number
      select?: Record<string, unknown>
    }
    expect(args).toMatchObject({
      collection: 'products',
      where: { status: { equals: 'published' } },
      sort: 'sortOrder',
      limit: 200,
      depth: 1,
      pagination: false,
      joins: false,
    })
    expect(tripsFor(args), '1 base trip instead of 3').toBe(1)

    const select = args.select ?? {}
    expect(select).not.toHaveProperty('rawUploads')
    expect(select).not.toHaveProperty('customisationIntro')
    expect(select).not.toHaveProperty('customisationSteps')
    expect(select).not.toHaveProperty('fileColours')
    expect(select).not.toHaveProperty('fileColourDetails')
    expect(select).not.toHaveProperty('catalogueUrl')
    const colourwaysSelect = select.colourways as Record<string, unknown>
    expect(colourwaysSelect).toEqual({
      active: true,
      slug: true,
      displayName: true,
      hexSwatch: true,
      variantId: true,
      renderImage: true,
      posterPreview: true,
      glbAsset: true,
    })
    expect(colourwaysSelect).not.toHaveProperty('renderScreen')
    expect(colourwaysSelect).not.toHaveProperty('altText')
    expect(colourwaysSelect).not.toHaveProperty('note')
  })
})

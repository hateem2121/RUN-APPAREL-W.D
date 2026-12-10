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

const { getClientQuotes } = await import('./content')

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
    // The same query the hub sends: published rows, never a draft version.
    expect(payload.find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'case-studies',
        draft: false,
        where: { _status: { equals: 'published' } },
      }),
    )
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

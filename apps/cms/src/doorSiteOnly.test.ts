import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import door, {
  buildFromSite,
  DOOR_FULL,
  DOOR_OFF,
  DOOR_SWITCH_KEY,
  DOOR_WAIT_LOGGED_MS,
  doorClock,
  forgetBuild,
  forSiteOnly,
  hasSiteOnly,
  SITE_BUILD_PATH,
  siteOnlyOn,
  VERSION_OVERRIDES_HEADER,
  withDoorTiming,
} from '../door.mjs'
import {
  CONTENT_VERSION_KEY,
  forgetKvMemo,
  keptHeaders,
  STORE_BUILD_KEY,
  STORE_MODE_KEY,
} from '../pageCache.mjs'
import { POSTHOG_PROJECT_TOKEN } from '../posthogProxy.mjs'
import { RSC_STORE_KEY } from '../tapStore.mjs'
import {
  CMS_WORKER,
  SITE_ONLY_WORKER,
  workerName,
  workerVersionResponse,
} from '../workerVersion.mjs'

/**
 * The front door and the SITE-ONLY Worker (the admin split, 22 Nov 2026).
 *
 * WHAT PRODUCTION WOULD DO IF THIS WENT WRONG, and the stand-in that can show each fault:
 *   - a page drawn by one Worker loading the OTHER Worker's script files. The two builds do not
 *     share all of them (7 script files were only in the site-only build, measured that day), so
 *     here the two Workers answer DIFFERENT things for the same address and hold different files:
 *     `only-in-site.js` is a 404 on the CMS Worker and `only-in-cms.js` a 404 on the site-only one;
 *   - a form post reaching the Worker that has no mail or Turnstile secret;
 *   - the garment data asked of a store that cannot draw it;
 *   - the off switch not switching, or a deploy's check passing on the Worker that is already live;
 *   - the smaller Worker failing, and the page failing with it.
 *
 * `cms` stands in for the CMS Worker behind the route (door.mjs handOn; `ORIGIN` in a preview),
 * `siteOnly` for the site-only Worker's default entrypoint. Every test says which of the two was
 * asked, because "the page came back" is true of both.
 */
const CMS_BUILD = 'site-aaaaaaaaaaaaaaaaaaaa.aaaaaaaaaaaa'
const SITE_ONLY_BUILD = 'site-bbbbbbbbbbbbbbbbbbbb.bbbbbbbbbbbb'

const kvOf = (values: Record<string, string | null>) => ({
  get: vi.fn(async (key: string) => values[key] ?? null),
})

const kept = () =>
  keptHeaders(new Headers({ 'content-type': 'text/plain; charset=utf-8' }), Date.now() - 60_000)

type World = {
  /** KV `front-door`. */
  door?: string | null
  /** false = the door as it was before the split: no bindings to the site-only Worker. */
  bound?: boolean
  /** What the site-only Worker does with a request it is handed. */
  siteOnly?: (request: Request) => Response | Promise<Response>
}

function world(options: World = {}) {
  const pathOf = (request: Request) => new URL(request.url).pathname
  const cms = {
    fetch: vi.fn(async (request: Request) => {
      const path = pathOf(request)
      if (path === SITE_BUILD_PATH) return new Response('refused', { status: 530 })
      if (path === '/_next/static/chunks/only-in-site.js') return new Response('', { status: 404 })
      return new Response(`CMS Worker: ${request.method} ${path}`)
    }),
  }
  const cmsFiles = { fetch: vi.fn(async (_request: Request) => new Response(`${CMS_BUILD}\n`)) }
  const cmsPages = {
    fetch: vi.fn(
      async (_r: Request, _i?: unknown) => new Response('CMS store', { headers: kept() }),
    ),
  }
  const siteOnly = {
    fetch: vi.fn(async (request: Request) => {
      const path = pathOf(request)
      if (path === SITE_BUILD_PATH) return new Response(`${SITE_ONLY_BUILD}\n`)
      if (options.siteOnly) return options.siteOnly(request)
      if (path === '/_next/static/chunks/only-in-cms.js') return new Response('', { status: 404 })
      if (path === '/factory/missing.webp') return new Response('', { status: 404 })
      return new Response(`site-only Worker: ${request.method} ${path}`)
    }),
  }
  const siteOnlyPages = {
    fetch: vi.fn(
      async (_r: Request, _i?: unknown) => new Response('site-only store', { headers: kept() }),
    ),
  }
  const viewer = { fetch: vi.fn(async (_request: Request) => new Response('viewer Worker')) }
  const env = {
    ORIGIN: cms,
    SITE_FILES: cmsFiles,
    SITE_PAGES: cmsPages,
    ...(options.bound === false ? {} : { SITE_ONLY: siteOnly, SITE_ONLY_PAGES: siteOnlyPages }),
    VIEWER: viewer,
    SITE_CACHE: kvOf({
      [DOOR_SWITCH_KEY]: options.door ?? null,
      [STORE_BUILD_KEY]: null,
      'content-version': '7',
    }),
    CF_VERSION_METADATA: { id: 'door-version' },
    STORE_HEDGE: 'on',
    PAGE_COPY: 'off',
  }
  const ctx = { waitUntil: vi.fn() }
  /** Requests that reached a Worker's CODE (the build file is a static file: it starts nothing). */
  const asked = (worker: { fetch: { mock: { calls: Array<[Request]> } } }) =>
    worker.fetch.mock.calls.map(([request]) => pathOf(request)).filter((p) => p !== SITE_BUILD_PATH)
  return { env, ctx, cms, cmsFiles, cmsPages, siteOnly, siteOnlyPages, viewer, asked }
}

const get = (url: string, headers: HeadersInit = {}) => new Request(url, { headers })

beforeEach(() => {
  forgetKvMemo()
  forgetBuild()
  // A stopped clock, so only the tests that move it see the door's timing marks.
  doorClock.now = () => 0
})

/**
 * WHERE THE DOOR'S OWN WAIT GOES (door.mjs doorTiming, 24 Nov 2026).
 *
 * WHAT PRODUCTION DID. From Sydney on 23 Nov 2026, after 21 quiet minutes, ten garment-data
 * requests took 582 to 862 ms to their first byte. Each was a store hit answered by the door
 * alone, and the answer's own marks covered under half of it (`kv;dur` 267 to 273 ms,
 * `store;dur` 3 to 6 ms): about 400 ms went to waits nothing measured.
 *
 * THE STAND-IN. A Worker's clock moves only while it waits on something outside itself, so the
 * clock here is moved BY the things the door waits on: each KV key and the build-name file cost
 * what the test says, and nothing else moves it. Every read ends its cost after the moment it was
 * STARTED, and the reads finish in the order of their finishing times, as real ones do. So reads
 * started together overlap (door.mjs startSettingsReads, 24 Nov 2026, and startBuildRead, 25 Nov
 * 2026): the longest wait covers the others, and what a later step still waits for is only what
 * is left. That is the production shape: a copy of the door that has just started pays for its
 * reads once, and one that remembers them pays nothing.
 */
describe('the door’s own wait, in its timing marks', () => {
  type Costs = { switchMs: number; flagMs: number; fileMs: number }

  /** A world whose reads cost time, and the garment-data request the Sydney probes sent. */
  function slowWorld(costs: Costs) {
    const w = world()
    let clock = 0
    doorClock.now = () => clock
    /** Reads that have started and not finished: each finishes at its own time. */
    const waiting: Array<{ doneAt: number; finish: () => void }> = []
    const taking = (cost: number) =>
      new Promise<void>((finish) => {
        waiting.push({ doneAt: clock + cost, finish })
      })
    const values: Record<string, string | null> = { 'content-version': '7' }
    w.env.SITE_CACHE.get.mockImplementation(async (key: string) => {
      await taking(
        key === DOOR_SWITCH_KEY ? costs.switchMs : key === STORE_BUILD_KEY ? costs.flagMs : 0,
      )
      return values[key] ?? null
    })
    const answerOf = w.siteOnly.fetch.getMockImplementation()
    w.siteOnly.fetch.mockImplementation(async (request: Request) => {
      if (new URL(request.url).pathname === SITE_BUILD_PATH) await taking(costs.fileMs)
      return (answerOf as (request: Request) => Promise<Response>)(request)
    })
    /** Let the door run until it waits, then finish the read that is due first; repeat. */
    const drive = async (answer: Promise<Response>) => {
      let settled = false
      const done = answer.finally(() => {
        settled = true
      })
      while (!settled) {
        await new Promise((resolve) => setTimeout(resolve, 0))
        waiting.sort((a, b) => a.doneAt - b.doneAt)
        const next = waiting.shift()
        if (next) {
          clock = Math.max(clock, next.doneAt)
          next.finish()
        }
      }
      return done
    }
    const ask = () =>
      drive(door.fetch(get('https://cms.wear-run.help/api/public/viewer/rxps/wine'), w.env, w.ctx))
    return { ...w, ask, drive }
  }

  it('a copy of the door that has just started says how long each of its three waits took', async () => {
    const w = slowWorld({ switchMs: 270, flagMs: 130, fileMs: 60 })
    const response = await w.ask()
    const timing = response.headers.get('server-timing') ?? ''
    // The flag's read and the build-name file's ran inside the switch's wait (all three start
    // together), so both show 0. Until 24 Nov 2026 this read 270, 130, 60, one wait after
    // another; on 24 Nov 270, 0, 60, the file still waiting for the switch.
    expect(timing).toContain('door-switch;dur=270, door-flags;dur=0, door-build;dur=0')
    // The answer is the store's, still marked as a hit, and neither Worker behind the door ran.
    expect(timing).toContain('api-cache;desc="hit"')
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('CMS store')
    expect(w.asked(w.cms)).toEqual([])
    expect(w.asked(w.siteOnly)).toEqual([])
  })

  it('a copy that remembers all three adds nothing: the next answer carries no door marks', async () => {
    const w = slowWorld({ switchMs: 270, flagMs: 130, fileMs: 60 })
    await w.ask()
    const second = await w.ask()
    expect(second.headers.get('server-timing')).toContain('api-cache;desc="hit"')
    expect(second.headers.get('server-timing')).not.toContain('door-')
    // Negative control for the line above: the first answer in a fresh world does carry them.
    forgetKvMemo()
    forgetBuild()
    const fresh = await slowWorld({ switchMs: 270, flagMs: 130, fileMs: 60 }).ask()
    expect(fresh.headers.get('server-timing')).toContain('door-switch;dur=270')
  })

  it('a website page gets the same marks, beside what the store said', async () => {
    const w = slowWorld({ switchMs: 12, flagMs: 0, fileMs: 30 })
    const response = await w.drive(door.fetch(get('https://wear-run.com/faq'), w.env, w.ctx))
    const timing = response.headers.get('server-timing') ?? ''
    expect(timing).toContain('page-cache;desc="hit"')
    // The file takes longer than the switch here, so the door still waits for what is left of
    // it: 30 less the 12 already spent on the switch.
    expect(timing).toContain('door-switch;dur=12, door-flags;dur=0, door-build;dur=18')
    expect(await response.text()).toBe('site-only store')
  })

  it('a cold form POST pays zero door wait, zero KV reads, and zero build-file fetches', async () => {
    const w = slowWorld({ switchMs: 217, flagMs: 211, fileMs: 231 })
    const sent = new Request('https://wear-run.com/contact/submit', {
      method: 'POST',
      body: 'name=A',
    })
    const response = await w.drive(door.fetch(sent, w.env, w.ctx))
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('CMS Worker: POST /contact/submit')
    expect(response.headers.get('server-timing')).toBeNull()
    expect(doorClock.now()).toBe(0)
    expect(w.env.SITE_CACHE.get).not.toHaveBeenCalled()
    expect(w.siteOnly.fetch).not.toHaveBeenCalled()
    expect(w.cmsFiles.fetch).not.toHaveBeenCalled()
    expect(w.siteOnlyPages.fetch).not.toHaveBeenCalled()
    expect(w.cmsPages.fetch).not.toHaveBeenCalled()
  })

  it('a long wait is written to Workers Logs as well, a short one is not', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      const waits = () => log.mock.calls.map(([line]) => line).filter((line) => line?.doorWait)
      await slowWorld({ switchMs: 270, flagMs: 130, fileMs: 60 }).ask()
      expect(waits()).toEqual([{ doorWait: 270, switchMs: 270, flagsMs: 0, buildMs: 0 }])
      log.mockClear()
      forgetKvMemo()
      forgetBuild()
      const short = await slowWorld({ switchMs: 40, flagMs: 30, fileMs: 20 }).ask()
      expect(40).toBeLessThan(DOOR_WAIT_LOGGED_MS)
      expect(short.headers.get('server-timing')).toContain('door-switch;dur=40')
      expect(waits()).toEqual([])
    } finally {
      log.mockRestore()
    }
  })

  it('an answer the door did not wait for leaves as the very object it arrived as', () => {
    const answer = new Response('kept')
    expect(withDoorTiming(answer, { switchMs: 0, flagsMs: 0, buildMs: 0 })).toBe(answer)
    expect(withDoorTiming(answer, { switchMs: 0.4, flagsMs: 0.3, buildMs: 0.2 })).toBe(answer)
  })

  it('never fails an answer: one whose headers cannot be read is sent as it is', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const broken = {
        get headers(): Headers {
          throw new Error('headers are gone')
        },
      } as unknown as Response
      expect(withDoorTiming(broken, { switchMs: 300, flagsMs: 0, buildMs: 0 })).toBe(broken)
      expect(error).toHaveBeenCalledTimes(1)
    } finally {
      error.mockRestore()
    }
  })
})

/**
 * THE SETTINGS READS START TOGETHER (door.mjs startSettingsReads, 24 Nov 2026).
 *
 * WHAT PRODUCTION DID. Sydney, 05:08 UTC that day: ten garment-data requests, all store hits,
 * first byte 429 to 718 ms, each made of three waits in a row of about 210 ms (the switch, the
 * `page-store-build` flag, then the content version and store mode). Each step asked KV for its
 * own key only when the step before had its answer.
 *
 * THE STAND-IN. A stopwatch cannot show this honestly in a test, so the KV here does not answer
 * until the test lets it: whatever has been asked for by then is what the door asks for AT ONCE.
 * In production each of those reads takes about 210 ms from a region that has gone quiet, so
 * "asked at once" is one wait and "asked one after another" is three.
 */
describe('the door’s settings reads, started together', () => {
  /** A world whose KV holds every answer back until `release()`; `asked()` is what was read so far. */
  function heldWorld() {
    const w = world()
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const values: Record<string, string | null> = { [CONTENT_VERSION_KEY]: '7' }
    w.env.SITE_CACHE.get.mockImplementation(async (key: string) => {
      await gate
      return values[key] ?? null
    })
    const asked = () => w.env.SITE_CACHE.get.mock.calls.map(([key]) => key).sort()
    /** Long enough for every step that is not waiting on KV to have run. */
    const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
    return { ...w, release, asked, settle }
  }

  const EVERY_READ = [CONTENT_VERSION_KEY, DOOR_SWITCH_KEY, STORE_BUILD_KEY, STORE_MODE_KEY].sort()
  /** The contact form's address: a stand-in request inside this test, sent to no server. */
  const FORM_PATH = '/contact/submit'

  const GARMENT_DATA_READS = [CONTENT_VERSION_KEY, DOOR_SWITCH_KEY, STORE_MODE_KEY].sort()

  it('a garment’s data: only its three keys are asked for before the first one answers, and no build file is read', async () => {
    const w = heldWorld()
    const answer = door.fetch(
      get('https://cms.wear-run.help/api/public/viewer/rxps/wine'),
      w.env,
      w.ctx,
    )
    await w.settle()
    expect(w.asked()).toEqual(GARMENT_DATA_READS)
    w.release()
    const response = await answer
    expect(await response.text()).toBe('CMS store')
    expect(response.headers.get('server-timing')).toContain('api-cache;desc="hit"')
    // Asked for once each: no STORE_BUILD_KEY read and no build-name file fetch.
    expect(w.asked()).toEqual(GARMENT_DATA_READS)
    expect(w.siteOnly.fetch).not.toHaveBeenCalled()
    expect(w.cmsFiles.fetch).not.toHaveBeenCalled()
  })

  it('a website page: the same four, at once, and the page is the store’s', async () => {
    const w = heldWorld()
    const answer = door.fetch(get('https://wear-run.com/faq'), w.env, w.ctx)
    await w.settle()
    expect(w.asked()).toEqual(EVERY_READ)
    w.release()
    expect(await (await answer).text()).toBe('site-only store')
    expect(w.asked()).toEqual(EVERY_READ)
  })

  it('a tap between pages also starts its own switch', async () => {
    const w = heldWorld()
    const answer = door.fetch(get('https://wear-run.com/faq', { rsc: '1' }), w.env, w.ctx)
    await w.settle()
    expect(w.asked()).toEqual([...EVERY_READ, RSC_STORE_KEY].sort())
    w.release()
    await answer
  })

  it('a file starts nothing extra: it reads the switch and no other key', async () => {
    const w = heldWorld()
    const answer = door.fetch(get('https://wear-run.com/_next/static/chunks/a.js'), w.env, w.ctx)
    await w.settle()
    expect(w.asked()).toEqual([DOOR_SWITCH_KEY])
    w.release()
    expect(await (await answer).text()).toBe('site-only Worker: GET /_next/static/chunks/a.js')
    expect(w.asked()).toEqual([DOOR_SWITCH_KEY])
  })

  it('a form post resolves immediately while KV is held open, with zero KV reads and zero build-file fetches', async () => {
    const w = heldWorld()
    const sent = new Request(`https://wear-run.com${FORM_PATH}`, { method: 'POST', body: 'a=b' })
    const response = await door.fetch(sent, w.env, w.ctx)
    // Resolved without waiting for w.release(): KV was never consulted.
    expect(await response.text()).toBe(`CMS Worker: POST ${FORM_PATH}`)
    expect(w.asked()).toEqual([])
    expect(w.siteOnly.fetch).not.toHaveBeenCalled()
    expect(w.cmsFiles.fetch).not.toHaveBeenCalled()
    expect(w.siteOnlyPages.fetch).not.toHaveBeenCalled()
    expect(w.cmsPages.fetch).not.toHaveBeenCalled()
    w.release()
  })

  /**
   * THE BUILD-NAME FILE TOO (door.mjs startBuildRead, 25 Nov 2026). Sydney on 24 Nov 2026, after
   * the settings reads had been started together: `door-build` 223 to 231 ms on a copy of the
   * door that had just started, because the file was asked for only once the switch had answered.
   */
  it('the build-name file is asked for before the switch answers on a website page', async () => {
    const w = heldWorld()
    const buildReads = () =>
      w.siteOnly.fetch.mock.calls.filter(
        ([request]) => new URL(request.url).pathname === SITE_BUILD_PATH,
      ).length
    const answer = door.fetch(get('https://wear-run.com/faq'), w.env, w.ctx)
    await w.settle()
    // NEGATIVE CONTROL, run on the door as it was on 24 Nov 2026: 0 here, the file not yet asked.
    expect(buildReads()).toBe(1)
    w.release()
    expect(await (await answer).text()).toBe('site-only store')
    // Asked once: liveBuild found the read already made, and the other Worker's file is not read.
    expect(buildReads()).toBe(1)
    expect(w.cmsFiles.fetch).not.toHaveBeenCalled()
  })

  it('a file and a form post start no build-name read', async () => {
    const w = heldWorld()
    const file = door.fetch(get('https://wear-run.com/_next/static/chunks/a.js'), w.env, w.ctx)
    const sent = door.fetch(
      new Request(`https://wear-run.com${FORM_PATH}`, { method: 'POST', body: 'a=b' }),
      w.env,
      w.ctx,
    )
    await w.settle()
    expect(
      w.siteOnly.fetch.mock.calls.filter(
        ([request]) => new URL(request.url).pathname === SITE_BUILD_PATH,
      ),
    ).toHaveLength(0)
    w.release()
    await Promise.all([file, sent])
  })

  it('a KV that fails every read never fails the page: in live mode it still answers from the store', async () => {
    const w = world()
    w.env.SITE_CACHE.get.mockImplementation(async () => {
      throw new Error('KV is down')
    })
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const response = await door.fetch(get('https://wear-run.com/faq'), w.env, w.ctx)
      expect(response.status).toBe(200)
      expect(await response.text()).toBe('site-only store')
      expect(w.siteOnlyPages.fetch).toHaveBeenCalledTimes(1)
    } finally {
      error.mockRestore()
    }
  })
})

/**
 * A BUILD-NAME READ THAT ANSWERS LATE (door.mjs buildFromSite, 25 Nov 2026).
 *
 * WHAT PRODUCTION WOULD DO IF THIS WENT WRONG. Since startBuildRead the door asks for one Worker's
 * build-name file before the switch has answered. When the switch then names the OTHER Worker,
 * the first read is still on its way. Written down when it lands, it would replace the name the
 * door is using: the next request would forget it and read the file again, and with the switch at
 * `full` that would repeat on every request. A late read that FAILED would also clear the mark
 * that says "a read is on its way", so requests arriving together would each start their own.
 *
 * THE STAND-IN. The first file is held open by hand, so the test decides that it answers AFTER
 * the other Worker's. What is counted is how often the other Worker's file is read: once is the
 * door keeping what it knows, twice is the late answer having undone it. #480 shipped these
 * guards with no test that fails without them; each test here was run with its guard taken out.
 */
describe('a build-name read that answers after the switch has moved on', () => {
  /** One Worker's file held open until the test lets it answer, and the other's answering at once. */
  function heldOpen() {
    let answer: (response: Response) => void = () => {}
    let fail: (error: Error) => void = () => {}
    const late = new Promise<Response>((resolve, reject) => {
      answer = resolve
      fail = reject
    })
    const cmsFiles = { fetch: vi.fn((_request: Request) => late) }
    const siteOnly = { fetch: vi.fn(async (_r: Request) => new Response(`${SITE_ONLY_BUILD}\n`)) }
    return { env: { SITE_FILES: cmsFiles, SITE_ONLY: siteOnly }, cmsFiles, siteOnly, answer, fail }
  }

  it('a late NAME is handed to whoever asked for it, and is not written over the name in use', async () => {
    const w = heldOpen()
    const early = buildFromSite(w.env, 1_000, false)
    expect(await buildFromSite(w.env, 1_000, true)).toBe(SITE_ONLY_BUILD)

    w.answer(new Response(`${CMS_BUILD}\n`))
    expect(await early).toBe(CMS_BUILD)

    // Still remembered: the same Worker's name comes back without its file being read again.
    expect(await buildFromSite(w.env, 1_001, true)).toBe(SITE_ONLY_BUILD)
    expect(w.siteOnly.fetch).toHaveBeenCalledTimes(1)
    expect(w.cmsFiles.fetch).toHaveBeenCalledTimes(1)
  })

  /**
   * The first read ends badly while the read that replaced it is still on its way. A request
   * arriving then must join that read: a second one means the late answer cleared its mark.
   */
  async function endsBadlyMeanwhile(end: (w: ReturnType<typeof heldOpen>) => void) {
    const w = heldOpen()
    let answerSiteOnly: (response: Response) => void = () => {}
    w.siteOnly.fetch.mockImplementation(
      (_r: Request) =>
        new Promise<Response>((resolve) => {
          answerSiteOnly = resolve
        }),
    )
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const early = buildFromSite(w.env, 1_000, false)
      const current = buildFromSite(w.env, 1_000, true)

      end(w)
      expect(await early).toBeNull()

      const joined = buildFromSite(w.env, 1_000, true)
      expect(w.siteOnly.fetch).toHaveBeenCalledTimes(1)

      answerSiteOnly(new Response(`${SITE_ONLY_BUILD}\n`))
      expect(await current).toBe(SITE_ONLY_BUILD)
      expect(await joined).toBe(SITE_ONLY_BUILD)
      expect(w.siteOnly.fetch).toHaveBeenCalledTimes(1)
    } finally {
      error.mockRestore()
    }
  }

  it('a late REFUSAL leaves the read that replaced it in flight, so the next request shares it', async () => {
    await endsBadlyMeanwhile((w) => w.answer(new Response('refused', { status: 530 })))
  })

  it('a late FAILURE leaves it in flight too', async () => {
    await endsBadlyMeanwhile((w) => w.fail(new Error('the binding dropped the read')))
  })
})

describe('a website page, with the site-only Worker in use', () => {
  it('a kept page comes from the SITE-ONLY Worker’s store, keyed by ITS build, and no Worker starts', async () => {
    const w = world()
    const response = await door.fetch(get('https://wear-run.com/faq'), w.env, w.ctx)
    expect(await response.text()).toBe('site-only store')
    expect(w.siteOnlyPages.fetch).toHaveBeenCalledTimes(1)
    const init = w.siteOnlyPages.fetch.mock.calls[0]?.[1] as { cf: { cacheKey: string } }
    expect(init.cf.cacheKey).toContain(SITE_ONLY_BUILD)
    expect(init.cf.cacheKey).not.toContain(CMS_BUILD)
    expect(w.cmsPages.fetch).not.toHaveBeenCalled()
    expect(w.asked(w.cms)).toEqual([])
    expect(w.asked(w.siteOnly)).toEqual([])
    // The other Worker's build file is never read: its name would key the wrong store.
    expect(w.cmsFiles.fetch).not.toHaveBeenCalled()
  })

  it('negative control: the door as it was (no bindings) asks the CMS Worker’s store, by ITS build', async () => {
    const w = world({ bound: false })
    const response = await door.fetch(get('https://wear-run.com/faq'), w.env, w.ctx)
    expect(await response.text()).toBe('CMS store')
    const init = w.cmsPages.fetch.mock.calls[0]?.[1] as { cf: { cacheKey: string } }
    expect(init.cf.cacheKey).toContain(CMS_BUILD)
    expect(w.siteOnly.fetch).not.toHaveBeenCalled()
  })

  it('a page that is never kept (a signed-in visitor) is drawn by the site-only Worker', async () => {
    const w = world()
    const request = get('https://wear-run.com/faq', { cookie: 'payload-token=abc' })
    const response = await door.fetch(request, w.env, w.ctx)
    expect(await response.text()).toBe('site-only Worker: GET /faq')
    expect(w.asked(w.cms)).toEqual([])
  })
})

describe('what still goes to the CMS Worker', () => {
  it.each([
    '/contact/submit',
    '/careers/submit',
    '/guides/tech-pack-template/download',
    // The three templates of 10 Dec 2026: their notice needs the same secrets.
    '/guides/sportswear-pattern-making/download',
    '/guides/cost-to-start-an-activewear-brand/download',
    '/guides/how-to-vet-a-clothing-manufacturer/download',
  ])(
    'a form post to %s, with its body: reaches CMS Worker directly with zero KV or build-file reads',
    async (path) => {
      const w = world()
      const request = new Request(`https://wear-run.com${path}`, { method: 'POST', body: 'name=A' })
      const response = await door.fetch(request, w.env, w.ctx)
      expect(await response.text()).toBe(`CMS Worker: POST ${path}`)
      const sent = w.cms.fetch.mock.calls.at(-1)?.[0]
      expect(await sent?.text()).toBe('name=A')
      expect(w.env.SITE_CACHE.get).not.toHaveBeenCalled()
      expect(w.siteOnly.fetch).not.toHaveBeenCalled()
      expect(w.cmsFiles.fetch).not.toHaveBeenCalled()
      expect(w.siteOnlyPages.fetch).not.toHaveBeenCalled()
      expect(w.cmsPages.fetch).not.toHaveBeenCalled()
    },
  )

  it.each(['OPTIONS', 'PUT', 'PATCH', 'DELETE'] as const)(
    'a %s request fast-paths straight to the CMS Worker with zero KV or build-file reads',
    async (method) => {
      const w = world()
      const request = new Request('https://wear-run.com/contact/submit', { method })
      const response = await door.fetch(request, w.env, w.ctx)
      expect(await response.text()).toBe(`CMS Worker: ${method} /contact/submit`)
      expect(w.env.SITE_CACHE.get).not.toHaveBeenCalled()
      expect(w.siteOnly.fetch).not.toHaveBeenCalled()
      expect(w.cmsFiles.fetch).not.toHaveBeenCalled()
      expect(w.siteOnlyPages.fetch).not.toHaveBeenCalled()
      expect(w.cmsPages.fetch).not.toHaveBeenCalled()
    },
  )

  it('negative control: POST /rw/e/ still hits PostHog and never falls through to the CMS Worker', async () => {
    const w = world()
    const upstream = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('{"status":1}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )
    try {
      const request = new Request('https://wear-run.com/rw/e/', {
        method: 'POST',
        body: JSON.stringify({
          event: '$pageview',
          properties: {
            token: POSTHOG_PROJECT_TOKEN,
            $session_id: '019b1234-door-test',
          },
        }),
        headers: {
          'content-type': 'application/json',
          origin: 'https://wear-run.com',
          'sec-fetch-site': 'same-origin',
        },
      })
      const response = await door.fetch(request, w.env, w.ctx)
      expect(response.status).toBe(200)
      expect(await response.text()).toBe('{"status":1}')
      expect(upstream).toHaveBeenCalledTimes(1)
      expect(String(upstream.mock.calls[0]?.[0])).toBe('https://us.i.posthog.com/e/')
      expect(w.cms.fetch).not.toHaveBeenCalled()
      expect(w.env.SITE_CACHE.get).not.toHaveBeenCalled()
    } finally {
      upstream.mockRestore()
    }
  })

  it('negative control: GET /faq still uses the page store and reads KV', async () => {
    const w = world()
    const response = await door.fetch(get('https://wear-run.com/faq'), w.env, w.ctx)
    expect(await response.text()).toBe('site-only store')
    expect(w.siteOnlyPages.fetch).toHaveBeenCalledTimes(1)
    expect(w.env.SITE_CACHE.get).toHaveBeenCalled()
    expect(w.cms.fetch).not.toHaveBeenCalled()
  })

  it('the garment data: asked of the CMS Worker’s store, never of the store that cannot draw it', async () => {
    const w = world()
    w.cmsPages.fetch.mockResolvedValueOnce(
      new Response('{"product":{"slug":"rxps"},"colourways":[{"slug":"wine"}]}', {
        headers: keptHeaders(
          new Headers({ 'content-type': 'application/json' }),
          Date.now() - 60_000,
        ),
      }),
    )
    const request = get('https://cms.wear-run.help/api/public/viewer/rxps/wine')
    await door.fetch(request, w.env, w.ctx)
    expect(w.cmsPages.fetch).toHaveBeenCalledTimes(1)
    expect(w.siteOnlyPages.fetch).not.toHaveBeenCalled()
    expect(w.asked(w.siteOnly)).toEqual([])
  })

  it('a card’s warm request on the website asks the CMS Worker’s store too', async () => {
    const w = world()
    const response = await door.fetch(
      get('https://wear-run.com/__warm/garment/rxps/wine'),
      w.env,
      w.ctx,
    )
    expect(response.status).toBe(204)
    expect(w.cmsPages.fetch).toHaveBeenCalledTimes(1)
    expect(w.siteOnlyPages.fetch).not.toHaveBeenCalled()
  })

  it('anything else on the admin host', async () => {
    const w = world()
    const request = get('https://cms.wear-run.help/api/public/viewer/rxps/wine?draft=1')
    const response = await door.fetch(request, w.env, w.ctx)
    expect(await response.text()).toBe('CMS Worker: GET /api/public/viewer/rxps/wine')
    expect(w.asked(w.siteOnly)).toEqual([])
  })

  it('garment pages still go straight to the viewer Worker', async () => {
    const w = world()
    const response = await door.fetch(get('https://wear-run.com/products/rxps/wine'), w.env, w.ctx)
    expect(await response.text()).toBe('viewer Worker')
    expect(w.asked(w.siteOnly)).toEqual([])
    expect(w.asked(w.cms)).toEqual([])
  })
})

describe('a page’s files come from the Worker that drew the page', () => {
  it('a script file is asked of the site-only Worker', async () => {
    const w = world()
    const url = 'https://wear-run.com/_next/static/chunks/only-in-site.js'
    const response = await door.fetch(get(url), w.env, w.ctx)
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('site-only Worker')
    expect(w.asked(w.cms)).toEqual([])
  })

  it('negative control: the CMS Worker does not have that file, so sending it there is a 404', async () => {
    const w = world({ door: DOOR_FULL })
    const url = 'https://wear-run.com/_next/static/chunks/only-in-site.js'
    expect((await door.fetch(get(url), w.env, w.ctx)).status).toBe(404)
  })

  it('a script file only the CMS Worker has (a page it drew before the switch) is found there', async () => {
    const w = world()
    const url = 'https://wear-run.com/_next/static/chunks/only-in-cms.js'
    const response = await door.fetch(get(url), w.env, w.ctx)
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('CMS Worker')
    expect(w.asked(w.siteOnly)).toEqual(['/_next/static/chunks/only-in-cms.js'])
  })

  it('a missing photo is a 404 once: public/ is the same in both builds, so nothing is asked twice', async () => {
    const w = world()
    const response = await door.fetch(
      get('https://wear-run.com/factory/missing.webp'),
      w.env,
      w.ctx,
    )
    expect(response.status).toBe(404)
    expect(w.asked(w.cms)).toEqual([])
  })
})

describe('the site-only Worker’s off switch (KV `front-door` = `full`)', () => {
  it('every visitor is served by the CMS Worker and its store, exactly as before the split', async () => {
    const w = world({ door: DOOR_FULL })
    expect(await (await door.fetch(get('https://wear-run.com/faq'), w.env, w.ctx)).text()).toBe(
      'CMS store',
    )
    const file = await door.fetch(
      get('https://wear-run.com/_next/static/chunks/a.js'),
      w.env,
      w.ctx,
    )
    expect(await file.text()).toContain('CMS Worker')
    const init = w.cmsPages.fetch.mock.calls[0]?.[1] as { cf: { cacheKey: string } }
    expect(init.cf.cacheKey).toContain(CMS_BUILD)
    // Nothing reaches the site-only Worker's CODE. Since 25 Nov 2026 a copy of the door that has
    // never had the switch's answer reads that Worker's build-name file once before it knows
    // (door.mjs startBuildRead): a static file, served without the Worker running.
    expect(w.asked(w.siteOnly)).toEqual([])
    expect(w.siteOnly.fetch.mock.calls.length).toBeLessThanOrEqual(1)
    expect(w.siteOnlyPages.fetch).not.toHaveBeenCalled()
  })

  it('the whole door’s switch (`off`) still wins: nothing is asked of any store', async () => {
    const w = world({ door: DOOR_OFF })
    const response = await door.fetch(get('https://wear-run.com/faq'), w.env, w.ctx)
    expect(await response.text()).toBe('CMS Worker: GET /faq')
    expect(w.asked(w.siteOnly)).toEqual([])
    expect(w.siteOnlyPages.fetch).not.toHaveBeenCalled()
    expect(w.cmsPages.fetch).not.toHaveBeenCalled()
  })

  /**
   * THE EARLY BUILD-NAME READ MUST NOT UNDO THE SWITCH (door.mjs startBuildRead, 25 Nov 2026).
   * What would break in production: with `full` thrown because the site-only Worker is faulty,
   * a door that read that Worker's file early on every request would make its two remembered
   * names forget each other, reading two files per request and remembering nothing.
   */
  it('with `full` thrown, a copy that knows it reads only the CMS Worker’s file, once', async () => {
    const w = world({ door: DOOR_FULL })
    for (let i = 0; i < 4; i++) {
      const page = await door.fetch(get('https://wear-run.com/faq'), w.env, w.ctx)
      expect(await page.text()).toBe('CMS store')
    }
    // One stray read while the fresh copy did not know the switch yet; none after that.
    expect(w.siteOnly.fetch.mock.calls.length).toBeLessThanOrEqual(1)
    expect(w.cmsFiles.fetch).toHaveBeenCalledTimes(1)
    const keys = w.cmsPages.fetch.mock.calls.map(
      ([, init]) => (init as { cf: { cacheKey: string } }).cf.cacheKey,
    )
    expect(keys).toHaveLength(4)
    for (const key of keys) expect(key).toContain(CMS_BUILD)
  })

  it('with `off` thrown, a copy that knows it reads no build-name file at all', async () => {
    const w = world({ door: DOOR_OFF })
    await door.fetch(get('https://wear-run.com/faq'), w.env, w.ctx)
    const readsBefore = w.siteOnly.fetch.mock.calls.length + w.cmsFiles.fetch.mock.calls.length
    for (let i = 0; i < 3; i++) await door.fetch(get('https://wear-run.com/faq'), w.env, w.ctx)
    const readsAfter = w.siteOnly.fetch.mock.calls.length + w.cmsFiles.fetch.mock.calls.length
    expect(readsAfter).toBe(readsBefore)
    expect(w.asked(w.siteOnly)).toEqual([])
  })

  it('says so: on without a value, off for `full` and `off`, off without the bindings', async () => {
    expect(await siteOnlyOn(world().env)).toBe(true)
    forgetKvMemo()
    expect(await siteOnlyOn(world({ door: DOOR_FULL }).env)).toBe(false)
    forgetKvMemo()
    expect(await siteOnlyOn(world({ door: DOOR_OFF }).env)).toBe(false)
    forgetKvMemo()
    expect(await siteOnlyOn(world({ bound: false }).env)).toBe(false)
    expect(hasSiteOnly(world({ bound: false }).env)).toBe(false)
  })

  it('a build name read from one Worker is never used for the other when the switch is thrown', async () => {
    const on = world()
    await door.fetch(get('https://wear-run.com/faq'), on.env, on.ctx)
    // The same copy of the door, a moment later, with the switch thrown (the KV memo has run out).
    forgetKvMemo()
    const off = world({ door: DOOR_FULL })
    await door.fetch(get('https://wear-run.com/faq'), off.env, off.ctx)
    const init = off.cmsPages.fetch.mock.calls[0]?.[1] as { cf: { cacheKey: string } }
    expect(init.cf.cacheKey).toContain(CMS_BUILD)
    expect(init.cf.cacheKey).not.toContain(SITE_ONLY_BUILD)
  })
})

describe('a deploy’s pre-live check (the version-overrides header)', () => {
  const checked = { [VERSION_OVERRIDES_HEADER]: 'run-apparel-site-only="new"' }

  it.each([null, DOOR_FULL, DOOR_OFF])(
    'reaches the site-only Worker whole, header and all, whatever the switch says (%s)',
    async (mode) => {
      const w = world({ door: mode })
      const response = await door.fetch(get('https://wear-run.com/faq', checked), w.env, w.ctx)
      expect(await response.text()).toBe('site-only Worker: GET /faq')
      const sent = w.siteOnly.fetch.mock.calls.at(-1)?.[0] as Request
      expect(sent.headers.get(VERSION_OVERRIDES_HEADER)).toBe('run-apparel-site-only="new"')
      // Never a kept answer: it would pass the check without the new version running.
      expect(w.siteOnlyPages.fetch).not.toHaveBeenCalled()
      expect(w.cmsPages.fetch).not.toHaveBeenCalled()
      expect(w.asked(w.cms)).toEqual([])
    },
  )

  it('sees the site-only Worker’s own failure: a check is never quietly answered by the other Worker', async () => {
    const w = world({ siteOnly: () => new Response('broken', { status: 500 }) })
    const response = await door.fetch(get('https://wear-run.com/faq', checked), w.env, w.ctx)
    expect(response.status).toBe(500)
    expect(w.asked(w.cms)).toEqual([])
  })

  it('a checked form post and a checked admin-host request still go to the CMS Worker', async () => {
    const w = world()
    const post = new Request('https://wear-run.com/contact/submit', {
      method: 'POST',
      headers: checked,
    })
    expect(await (await door.fetch(post, w.env, w.ctx)).text()).toBe(
      'CMS Worker: POST /contact/submit',
    )
    const api = get('https://cms.wear-run.help/api/public/viewer/rxps/wine', checked)
    expect(await (await door.fetch(api, w.env, w.ctx)).text()).toContain('CMS Worker')
    expect(w.asked(w.siteOnly)).toEqual([])
  })
})

describe('the site-only Worker must never be the reason a page fails', () => {
  it.each([
    ['answers 500', () => new Response('broken', { status: 500 })],
    ['answers 503', () => new Response('over limits', { status: 503 })],
    [
      'throws',
      () => {
        throw new Error('the Worker could not be loaded')
      },
    ],
  ] as const)(
    'when it %s, the CMS Worker draws the page, and the logs say so',
    async (_name, siteOnly) => {
      const w = world({ siteOnly })
      const loud = vi.spyOn(console, 'error').mockImplementation(() => {})
      const request = get('https://wear-run.com/faq', { cookie: 'payload-token=abc' })
      const response = await door.fetch(request, w.env, w.ctx)
      expect(await response.text()).toBe('CMS Worker: GET /faq')
      expect(loud.mock.calls.flat().join(' ')).toContain('site-only Worker')
      loud.mockRestore()
    },
  )

  it('negative control: a 404 page is the site-only Worker’s own answer, and stays', async () => {
    const w = world({ siteOnly: () => new Response('no such page', { status: 404 }) })
    const request = get('https://wear-run.com/nope', { cookie: 'payload-token=abc' })
    const response = await door.fetch(request, w.env, w.ctx)
    expect(response.status).toBe(404)
    expect(w.asked(w.cms)).toEqual([])
  })
})

describe('which requests may go to the site-only Worker', () => {
  it('a GET or HEAD on the website’s own host, and nothing else', () => {
    expect(forSiteOnly(get('https://wear-run.com/faq'))).toBe(true)
    expect(forSiteOnly(new Request('https://wear-run.com/faq', { method: 'HEAD' }))).toBe(true)
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      expect(forSiteOnly(new Request('https://wear-run.com/faq', { method })), method).toBe(false)
    }
    expect(forSiteOnly(get('https://cms.wear-run.help/admin'))).toBe(false)
    expect(forSiteOnly(get('https://www.wear-run.com/faq'))).toBe(false)
  })
})

/**
 * One file, two Workers: worker.mjs says which it is from `WORKER_NAME`, and the deploy's version
 * check (scripts/version-overrides.mjs) fails unless each Worker answers under its own name.
 */
describe('which Worker the shared entry is running as', () => {
  it('the site-only Worker by its variable; the CMS Worker by default, as before the split', () => {
    expect(workerName({ WORKER_NAME: SITE_ONLY_WORKER })).toBe(SITE_ONLY_WORKER)
    expect(workerName({})).toBe(CMS_WORKER)
    expect(workerName(undefined)).toBe(CMS_WORKER)
    expect(workerName({ WORKER_NAME: 'something-else' })).toBe(CMS_WORKER)
  })

  it('each answers its own name at the version address', async () => {
    const url = new URL('https://wear-run.com/__worker/version')
    const site = workerVersionResponse(url, { id: 'v1' }, SITE_ONLY_WORKER)
    expect(await site?.json()).toEqual({ worker: SITE_ONLY_WORKER, version: 'v1' })
    expect(await workerVersionResponse(url, { id: 'v2' })?.json()).toEqual({
      worker: CMS_WORKER,
      version: 'v2',
    })
  })
})

/**
 * The three wrangler files that make the split, read side by side. A fault here ships silently:
 * a route on the site-only Worker would take visitors past the door and its off switch; a second
 * cron would delete template records twice; a setting that differs between two Workers running
 * the same code on the same data shows up as one page behaving two ways.
 */
describe('the site-only Worker’s configuration', () => {
  const cms = join(import.meta.dirname, '..')
  const parse = (file: string) =>
    JSON.parse(
      readFileSync(join(cms, file), 'utf8')
        .split('\n')
        .filter((line) => !line.trim().startsWith('//'))
        .join('\n'),
    )
  const site = parse('wrangler.site.jsonc')
  const doorConfig = parse('wrangler.door.jsonc')
  const cmsText = readFileSync(join(cms, 'wrangler.jsonc'), 'utf8')

  it('has no address of any kind, and no cron', () => {
    expect(site.name).toBe(SITE_ONLY_WORKER)
    expect(site.routes).toBeUndefined()
    expect(site.triggers).toBeUndefined()
    expect(site.workers_dev).toBe(false)
    expect(site.preview_urls).toBe(false)
  })

  it('runs the same entry on the same data as the CMS Worker', () => {
    expect(site.main).toBe('worker.mjs')
    expect(cmsText).toContain('"main": "worker.mjs"')
    for (const key of ['compatibility_date', 'minify', 'upload_source_maps']) {
      expect(cmsText, key).toContain(`"${key}": ${JSON.stringify(site[key])}`)
    }
    // Compared as lists: two flags print with a space after the comma, which JSON.stringify omits.
    const cmsFlags = cmsText
      .split('\n')
      .filter((line) => !line.trim().startsWith('//'))
      .join('\n')
      .match(/"compatibility_flags":\s*(\[[^\]]*\])/)?.[1]
    expect(JSON.parse(cmsFlags ?? 'null')).toEqual(site.compatibility_flags)
    expect(cmsText).toContain(`"database_id": "${site.d1_databases[0].database_id}"`)
    expect(cmsText).toContain(`"id": "${site.kv_namespaces[0].id}"`)
    for (const bucket of site.r2_buckets) {
      expect(cmsText, bucket.binding).toContain(`"binding": "${bucket.binding}"`)
      expect(cmsText, bucket.binding).toContain(`"bucket_name": "${bucket.bucket_name}"`)
    }
    // Every bucket the CMS Worker binds, none left out: Payload names each one when it starts.
    expect(site.r2_buckets.length).toBe([...cmsText.matchAll(/"bucket_name": "/g)].length)
    for (const [name, value] of Object.entries(site.vars)) {
      if (name === 'WORKER_NAME') continue
      expect(cmsText, name).toContain(`"${name}": "${value}"`)
    }
    expect(site.vars.WORKER_NAME).toBe(SITE_ONLY_WORKER)
  })

  it('keeps pages in front of SitePages only, never in front of the default entrypoint', () => {
    expect(site.exports.SitePages.cache.enabled).toBe(true)
    expect(site.exports.default.cache.enabled).toBe(false)
    expect(site.cache).toEqual({ enabled: false, cross_version_cache: true })
    expect(site.assets.run_worker_first).toEqual(['/film/*'])
  })

  it('asks the CMS Worker’s store for the garment data', () => {
    expect(site.services).toContainEqual({
      binding: 'CMS_PAGES',
      service: CMS_WORKER,
      entrypoint: 'SitePages',
    })
    expect(site.services).toContainEqual({ binding: 'VIEWER', service: 'run-apparel-viewer-site' })
  })

  it('the door binds both of its entrypoints, and still binds the CMS Worker’s', () => {
    expect(doorConfig.services).toContainEqual({ binding: 'SITE_ONLY', service: SITE_ONLY_WORKER })
    expect(doorConfig.services).toContainEqual({
      binding: 'SITE_ONLY_PAGES',
      service: SITE_ONLY_WORKER,
      entrypoint: 'SitePages',
    })
    expect(doorConfig.services).toContainEqual({
      binding: 'SITE_PAGES',
      service: CMS_WORKER,
      entrypoint: 'SitePages',
    })
  })

  it('the CMS Worker binds the site-only Worker’s page store, to tell it of a save', () => {
    expect(cmsText).toMatch(
      /"binding": "SITE_ONLY_PAGES",\s*"service": "run-apparel-site-only",\s*"entrypoint": "SitePages"/,
    )
  })

  it('the CMS Worker keeps every address and the cron: the split moves none of them', () => {
    for (const pattern of ['cms.wear-run.help', 'wear-run.com', 'www.wear-run.com']) {
      expect(cmsText).toContain(`{ "pattern": "${pattern}", "custom_domain": true }`)
    }
    expect(cmsText).toContain('"triggers": { "crons": ["35 0 * * *"] }')
  })
})

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isValidSlug } from '@run-apparel/shared'
import type { PayloadRequest } from 'payload'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CONTENT_VERSION_KEY,
  drawingToKeep,
  forgetKvMemo,
  KEPT_CACHE_CONTROL,
  keptRenders,
  STALE_SECONDS,
  STORE_MODE_KEY,
  sharedCacheKey,
  VERSION_CACHE_SECONDS,
} from '../pageCache.mjs'
import { COPY_KEY_HEADER, COPY_SERVED_CACHE_CONTROL } from '../pageCopy.mjs'

// KV reads go through a per-isolate memo since 10 Nov 2026; each test starts with it empty.
beforeEach(() => {
  forgetKvMemo()
})
import { PUBLIC_VIEWER_VARY } from '../publicViewerHeaders.mjs'
import {
  API_HOST,
  API_RENDER_HEADERS,
  allowedOrigins,
  answerFromApiCopy,
  apiCopyName,
  KEPT_NOT_FOUND_CACHE_CONTROL,
  keepableApiAnswer,
  keepableApiRequest,
  keepApiAnswer,
  keptApiHeaders,
  serveViewerApi,
  servedApiHeaders,
  VIEWER_DATA_SHAPE,
  answerWarmRequest,
  warmGarmentTarget,
  withViewerCors,
} from '../viewerApiCache.mjs'
import { __clearSiteSettingsCache, publicViewerEndpoint } from './endpoints/publicViewer'
import { __clearRelatedCache, publishedCards } from './endpoints/relatedGarments'
import { __clearViewerCache, viewerCacheKey, writeViewerCache } from './endpoints/viewerCache'

/**
 * The garment data kept in Cloudflare's cache (viewerApiCache.mjs, 2026-10-07: an uncached answer
 * took 4.0–4.5 s from Pakistan, ~10 database trips from `local-ISB` to ENAM). Each case below is a
 * way to serve one visitor something not meant for them, or everyone a stale or broken answer.
 * The worst is CORS: the Cache API ignores `Vary`, so a kept `Access-Control-Allow-Origin` would
 * be served to the next visitor from another origin and their browser would refuse the garment.
 */

const ALLOWED = 'https://viewer.wear-run.help,https://wear-run.help,https://wear-run.com'
const API = `https://${API_HOST}/api/public/viewer`

/** The Server-Timing of a garment-data answer: the store's verdict, then the two timed awaits. */
const TIMING = (state: string) =>
  new RegExp(`^api-cache;desc="${state}", kv;dur=\\d+(\\.\\d)?, store;dur=\\d+(\\.\\d)?$`)

const GARMENT = {
  product: { slug: 'rxps', productName: 'Skinsuit' },
  selectedColourway: { slug: 'wine' },
  colourways: [{ slug: 'wine' }],
}

/** What OpenNext + Payload answer: Payload's CORS rule applied to the request it was GIVEN. */
const payloadLike =
  (body: unknown = GARMENT, status = 200, contentType = 'application/json') =>
  async (request: Request): Promise<Response> => {
    const headers = new Headers({
      'content-type': contentType,
      'cache-control': 'public, s-maxage=60, stale-while-revalidate=300',
      'x-robots-tag': 'noindex',
      vary: PUBLIC_VIEWER_VARY,
      'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
      'access-control-allow-methods': 'PUT, PATCH, POST, GET, DELETE, OPTIONS',
    })
    const origin = request.headers.get('origin')
    if (origin && ALLOWED.split(',').includes(origin)) {
      headers.set('access-control-allow-credentials', 'true')
      headers.set('access-control-allow-origin', origin)
    }
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
      status,
      headers,
    })
  }

/**
 * Workers Cache in front of SitePages, in memory: read-through by `cf.cacheKey`. A miss runs
 * SitePages's own decision (keepApiAnswer, as worker.mjs does) and stores only an answer it marked
 * kept; a hit comes back as a fresh Response with `Cf-Cache-Status: HIT`.
 *
 * ⚠️ AND IT FOLLOWS A REDIRECT UNLESS TOLD NOT TO, AS THE RUNTIME DOES. `fetch()` on a service
 * binding or `ctx.exports` has Fetch semantics: the default redirect mode follows a 3xx "resulting
 * in an HTTP request to the public internet" (Cloudflare, Workers RPC "Reserved methods", read
 * 2026-10-25). That is how #247 served /factory as the factory page (200) instead of its 308 live
 * on 2026-10-25: this fake used to hand the 308 back whatever the caller asked, so it could not fail
 * the way production did.
 */
const FOLLOWED_BODY = 'the page the redirect pointed at'
const fakeStore = (draw: (request: Request) => Promise<Response>) => {
  const kept = new Map<string, { text: string; status: number; headers: [string, string][] }>()
  const follow = (answer: Response, init?: { redirect?: string }) =>
    answer.status >= 300 && answer.status < 400 && init?.redirect !== 'manual'
      ? new Response(FOLLOWED_BODY, { status: 200, headers: { 'content-type': 'text/html' } })
      : answer
  return {
    kept,
    fetch: vi.fn(
      async (request: Request, init?: { cf?: { cacheKey?: string }; redirect?: string }) => {
        const key = init?.cf?.cacheKey
        if (!key) throw new Error('every call into the store must carry its key')
        const hit = kept.get(key)
        if (hit) {
          return new Response(hit.text, {
            status: hit.status,
            headers: [...hit.headers, ['cf-cache-status', 'HIT']],
          })
        }
        const answer = await keepApiAnswer(request, draw)
        if (answer.headers.get('x-run-kept') === 'yes') {
          const copy = answer.clone()
          kept.set(key, {
            text: await copy.text(),
            status: copy.status,
            headers: [...copy.headers.entries()],
          })
        }
        return follow(answer, init)
      },
    ),
    /** The one copy kept so far: what a later visitor would be served. */
    only: () => {
      const [copy, ...more] = [...kept.values()]
      if (!copy || more.length > 0) throw new Error(`expected one kept copy, found ${kept.size}`)
      return copy
    },
  }
}

const setup = (draw = payloadLike()) => {
  let version = 'v1'
  let mode: string | null = null
  const env = {
    CF_VERSION_METADATA: { id: 'deploy-1' },
    SITE_CACHE: { get: vi.fn(async (key: string) => (key === STORE_MODE_KEY ? mode : version)) },
    VIEWER_ALLOWED_ORIGINS: ALLOWED,
  }
  const ctx = { waitUntil: () => {} }
  const drawSpy = vi.fn(draw)
  const store = fakeStore(drawSpy)
  const ask = (path = '/rxps/wine', init: RequestInit = {}) =>
    serveViewerApi(new Request(`${API}${path}`, init), env, ctx, store)
  return {
    env,
    store,
    draw: drawSpy,
    ask,
    save: (next: string) => {
      version = next
    },
    /** The off switch (pageCache.mjs STORE_MODE_KEY): 'versioned' is the key before 2026-10-25. */
    switchTo: (next: string | null) => {
      mode = next
    },
  }
}

const from = (origin: string): RequestInit => ({ headers: { origin } })

afterEach(() => {
  __clearViewerCache()
  __clearRelatedCache()
  __clearSiteSettingsCache()
})

describe('which requests the garment-data cache may answer', () => {
  it.each(['/rxps/wine', '/rxps', '/r-avn/navy'])('keeps GET %s on the API host', (path) => {
    expect(keepableApiRequest(new Request(`${API}${path}`))).toBe(true)
  })

  it.each<[string, Request]>([
    ['a POST', new Request(`${API}/rxps/wine`, { method: 'POST', body: 'x' })],
    ['a HEAD', new Request(`${API}/rxps/wine`, { method: 'HEAD' })],
    ['a preflight', new Request(`${API}/rxps/wine`, { method: 'OPTIONS' })],
    ['a query string', new Request(`${API}/rxps/wine?x=1`)],
    ['a deeper path', new Request(`${API}/rxps/wine/extra`)],
    ['the bare prefix', new Request(API)],
    ['a trailing slash', new Request(`${API}/rxps/`)],
    ['another API path', new Request(`https://${API_HOST}/api/health`)],
    ['the products API', new Request(`https://${API_HOST}/api/products`)],
    ['the admin', new Request(`https://${API_HOST}/admin`)],
    ['the website host', new Request('https://wear-run.com/api/public/viewer/rxps/wine')],
    ['the old host', new Request('https://wear-run.help/api/public/viewer/rxps/wine')],
  ])('never %s', (_label, request) => {
    expect(keepableApiRequest(request)).toBe(false)
  })

  it('leaves every other request to the Worker untouched: no store call, no draw', async () => {
    const { ask, draw, store } = setup()
    for (const path of ['/rxps/wine?x=1', '/rxps/wine/extra']) {
      expect(await ask(path)).toBeNull()
    }
    expect(await serveViewerApi(new Request(`https://${API_HOST}/admin`), {}, {}, store)).toBeNull()
    expect(draw).not.toHaveBeenCalled()
    expect(store.fetch).not.toHaveBeenCalled()
  })

  it('answers as before (null) without the deploy id, the KV binding, the store, or a reachable one', async () => {
    const { env, draw, store } = setup()
    const request = () => new Request(`${API}/rxps/wine`)
    expect(
      await serveViewerApi(request(), { ...env, CF_VERSION_METADATA: undefined }, {}, store),
    ).toBeNull()
    expect(await serveViewerApi(request(), { ...env, SITE_CACHE: undefined }, {}, store)).toBeNull()
    // `next start` and a local preview without ctx.exports have no store at all.
    expect(await serveViewerApi(request(), env, {})).toBeNull()
    const unreachable = { fetch: vi.fn().mockRejectedValue(new Error('loopback failed')) }
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    expect(await serveViewerApi(request(), env, {}, unreachable)).toBeNull()
    expect(draw).not.toHaveBeenCalled()
  })

  it('in live mode, still hits SITE_PAGES under "live" and omits COPY_KEY_HEADER when SITE_CACHE.get rejects', async () => {
    const { env, ask, draw, store } = setup()
    // Warm the store under "live" first, then simulate a cold isolate hitting KV quota failure.
    await ask()
    expect(draw).toHaveBeenCalledTimes(1)
    forgetKvMemo()
    const bucket = { get: vi.fn(async () => null), put: vi.fn(async () => {}) }
    const broken = {
      ...env,
      PAGE_COPIES: bucket,
      PAGE_COPY: 'on',
      SITE_CACHE: { get: vi.fn().mockRejectedValue(new Error('KV down')) },
    }
    const answer = await serveViewerApi(new Request(`${API}/rxps/wine`), broken, {}, store)
    expect(answer).not.toBeNull()
    expect(answer?.status).toBe(200)
    expect(answer?.headers.get('server-timing')).toContain('api-cache;desc="hit"')
    expect(draw).toHaveBeenCalledTimes(1)
    const [render, init] = store.fetch.mock.calls.at(-1) as [Request, { cf: { cacheKey: string } }]
    expect(init.cf.cacheKey).toBe(sharedCacheKey(`${API}/rxps/wine`, VIEWER_DATA_SHAPE, 'live'))
    expect(render.headers.has(COPY_KEY_HEADER)).toBe(false)
    expect(bucket.get).not.toHaveBeenCalled()
    expect(bucket.put).not.toHaveBeenCalled()
  })

  it('in "versioned" mode, returns null (fail-closed) when content-version rejects', async () => {
    const { env, draw, store } = setup()
    const brokenVersioned = {
      ...env,
      SITE_CACHE: {
        get: vi.fn(async (key: string) => {
          if (key === STORE_MODE_KEY) return 'versioned'
          if (key === CONTENT_VERSION_KEY) throw new Error('KV down')
          return null
        }),
      },
    }
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    expect(
      await serveViewerApi(new Request(`${API}/rxps/wine`), brokenVersioned, {}, store),
    ).toBeNull()
    expect(store.fetch).not.toHaveBeenCalled()
    expect(draw).not.toHaveBeenCalled()
  })
})

describe('the store key', () => {
  it('is the shared key: the API host, the data shape and the address, not the deploy', async () => {
    const { ask, store } = setup()
    await ask()
    const [, init] = store.fetch.mock.calls[0] as [Request, { cf: { cacheKey: string } }]
    expect(init.cf.cacheKey).toBe(sharedCacheKey(`${API}/rxps/wine`, VIEWER_DATA_SHAPE, 'live'))
    expect(init.cf.cacheKey).toContain(API_HOST)
    expect(init.cf.cacheKey).not.toContain('deploy-1')
  })

  it('switched to "versioned", names the content version again', async () => {
    const { ask, store, switchTo } = setup()
    switchTo('versioned')
    await ask()
    const [, init] = store.fetch.mock.calls[0] as [Request, { cf: { cacheKey: string } }]
    expect(init.cf.cacheKey).toBe(sharedCacheKey(`${API}/rxps/wine`, VIEWER_DATA_SHAPE, 'v1'))
  })
})

/*
 * THE DATA'S SHAPE, FINGERPRINTED (4 Nov 2026). Garment-data copies outlive deploys
 * (`cross_version_cache`, wrangler.jsonc), so the key must change whenever the code that shapes the
 * answer changes, or a new deploy would serve an old shape. What would have to break: a change to
 * one of these files, or to the Payload packages that render rich text, deployed with the key it
 * replaced. This recomputes the fingerprint from the files themselves; a mismatch names the value.
 */
const SHAPE_SOURCES = [
  'src/endpoints/publicViewer.ts',
  'src/endpoints/projectViewer.ts',
  'src/endpoints/relatedGarments.ts',
  'src/lib/colourwayAccess.ts',
  'src/lib/projectPublic.ts',
  // A corrected Russian text must reach the page, so the kept copies follow this file too.
  'src/lib/productCustomisation.ru.ts',
  // Joined 2 Jan 2027: a new Russian ball text went live while the kept copies served the old one.
  'src/lib/productDescriptions.ru.ts',
  'src/lib/families.ts',
  'src/lib/siteMedia.ts',
  '../../packages/shared/src/types.ts',
]
const SHAPE_PACKAGES = ['payload', '@payloadcms/richtext-lexical']
const cmsRoot = join(import.meta.dirname, '..')

function shapeFingerprint(read: (file: string) => string, versions: Record<string, string>) {
  const hash = createHash('sha256')
  for (const file of SHAPE_SOURCES) hash.update(`${file}\0${read(file)}\0`)
  for (const name of SHAPE_PACKAGES) hash.update(`${name}@${versions[name] ?? 'missing'}\0`)
  return `shape-${hash.digest('hex').slice(0, 16)}`
}

describe("the garment data's shape version", () => {
  const read = (file: string) => readFileSync(join(cmsRoot, file), 'utf8')
  const pkg = JSON.parse(read('package.json')) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  }
  const versions = { ...pkg.devDependencies, ...pkg.dependencies }

  it('names every file the endpoint builds its answer from, and each exists', () => {
    for (const file of SHAPE_SOURCES) expect(() => read(file), file).not.toThrow()
    for (const name of SHAPE_PACKAGES) expect(versions[name], name).toBeTruthy()
  })

  it('equals the fingerprint of those files and packages today', () => {
    const expected = shapeFingerprint(read, versions)
    expect(
      VIEWER_DATA_SHAPE,
      `The code that shapes the garment data changed: set VIEWER_DATA_SHAPE in viewerApiCache.mjs to '${expected}'`,
    ).toBe(expected)
  })

  it('NEGATIVE CONTROL: a one-character change to a file, or a package bump, changes it', () => {
    const base = shapeFingerprint(read, versions)
    const edited = shapeFingerprint(
      (file) => read(file) + (file.endsWith('projectViewer.ts') ? ' ' : ''),
      versions,
    )
    const bumped = shapeFingerprint(read, { ...versions, payload: '9.9.9' })
    expect(edited).not.toBe(base)
    expect(bumped).not.toBe(base)
  })
})

describe('a miss draws and keeps, a hit answers without drawing', () => {
  it('draws once, then answers the same body from the kept copy', async () => {
    const { ask, draw } = setup()
    const first = await ask()
    expect(first?.status).toBe(200)
    expect(first?.headers.get('server-timing')).toContain('miss')
    const firstBody = await first?.text()

    const second = await ask()
    expect(second?.status).toBe(200)
    expect(second?.headers.get('server-timing')).toContain('hit')
    expect(await second?.text()).toBe(firstBody)
    expect(draw).toHaveBeenCalledTimes(1)
  })

  it('a CMS save no longer changes the key: the kept copy answers, and the save marks it stale', async () => {
    const { ask, draw, save } = setup()
    await ask()
    save('v2')
    expect((await ask())?.headers.get('server-timing')).toContain('hit')
    expect(draw).toHaveBeenCalledTimes(1)
  })

  // NEGATIVE CONTROL: with the switch off, a save is a new key and the next request draws again.
  it('switched to "versioned", a CMS save makes the next request draw again, as before', async () => {
    const { ask, draw, save, switchTo } = setup()
    switchTo('versioned')
    await ask()
    await ask()
    expect(draw).toHaveBeenCalledTimes(1)
    save('v2')
    forgetKvMemo() // the save, read 30 s later (pageCache.mjs memoKvGet's life)
    expect((await ask())?.headers.get('server-timing')).toContain('miss')
    expect(draw).toHaveBeenCalledTimes(2)
  })

  it('serves the answer’s own Cache-Control and headers, and none of the cache’s bookkeeping', async () => {
    const { ask, store } = setup()
    await ask()
    const kept = store.only()
    const keptHeaders = new Headers(kept.headers)
    expect(keptHeaders.get('cache-control')).toBe(KEPT_CACHE_CONTROL)
    expect(keptHeaders.get('cache-tag')).toBe('garment-data')
    const hit = await ask()
    expect(hit?.headers.get('cache-control')).toBe(
      'public, s-maxage=60, stale-while-revalidate=300',
    )
    expect(hit?.headers.get('x-robots-tag')).toBe('noindex')
    expect(hit?.headers.get('strict-transport-security')).toContain('max-age=63072000')
    expect(hit?.headers.get('content-type')).toBe('application/json')
    expect(hit?.headers.get('vary')).toBe(PUBLIC_VIEWER_VARY)
    for (const name of ['x-run-browser-cache-control', 'x-run-kept', 'x-run-drawn-at']) {
      expect(hit?.headers.has(name), name).toBe(false)
    }
    expect(hit?.headers.get('server-timing')).toMatch(TIMING('hit'))
  })

  it('draws from a clean request: none of the visitor’s headers reach Payload', async () => {
    const { ask, draw } = setup()
    await ask('/rxps/wine', {
      headers: { origin: 'https://wear-run.com', cookie: 'payload-token=x', 'x-evil': '1' },
    })
    const [drawn] = draw.mock.calls[0] as [Request]
    expect(drawn.url).toBe(`${API}/rxps/wine`)
    expect([...drawn.headers.keys()].sort()).toEqual(Object.keys(API_RENDER_HEADERS).sort())
  })

  it('draws inside the keep marker, so the handler skips its minute-old memory', async () => {
    const seen: boolean[] = []
    const { ask } = setup(async (request) => {
      seen.push(drawingToKeep())
      return payloadLike()(request)
    })
    await ask()
    expect(seen).toEqual([true])
    expect(drawingToKeep(), 'and only inside it').toBe(false)
  })
})

describe('CORS is worked out for each request, never kept (the Origin trap)', () => {
  it('each origin gets its own grant, a stranger and the viewer binding get none', async () => {
    const { ask, draw, store } = setup()
    const first = await ask('/rxps/wine', from('https://wear-run.com'))
    expect(first?.headers.get('access-control-allow-origin')).toBe('https://wear-run.com')
    // Never credentials (audit CMS-02, 30 Nov 2026; publicCors.mjs): the drawing above still
    // carries Payload's old grant, so this also shows the edge removes one that arrives.
    expect(first?.headers.has('access-control-allow-credentials')).toBe(false)

    // The kept copy carries no grant at all.
    const kept = store.only()
    const keptNames = kept.headers.map(([name]) => name.toLowerCase())
    expect(keptNames).not.toContain('access-control-allow-origin')
    expect(keptNames).not.toContain('access-control-allow-credentials')

    const viewer = await ask('/rxps/wine', from('https://viewer.wear-run.help'))
    expect(viewer?.headers.get('server-timing')).toContain('hit')
    expect(viewer?.headers.get('access-control-allow-origin')).toBe('https://viewer.wear-run.help')

    const stranger = await ask('/rxps/wine', from('https://evil.example'))
    expect(stranger?.headers.has('access-control-allow-origin')).toBe(false)
    expect(stranger?.headers.has('access-control-allow-credentials')).toBe(false)

    // The viewer Worker's binding sends no Origin.
    const binding = await ask('/rxps/wine')
    expect(binding?.headers.has('access-control-allow-origin')).toBe(false)
    expect(draw).toHaveBeenCalledTimes(1)
  })

  it('a copy that somehow kept a grant still answers with the asker’s own (belt and braces)', () => {
    const planted = new Headers({
      'access-control-allow-origin': 'https://viewer.wear-run.help',
      'access-control-allow-credentials': 'true',
    })
    const allowed = allowedOrigins({ VIEWER_ALLOWED_ORIGINS: ALLOWED })
    const served = servedApiHeaders(planted, 'https://evil.example', allowed)
    expect(served.has('access-control-allow-origin')).toBe(false)
    expect(served.has('access-control-allow-credentials')).toBe(false)
    expect(
      servedApiHeaders(planted, 'https://wear-run.com', allowed).get('access-control-allow-origin'),
    ).toBe('https://wear-run.com')
    // And keeping strips one before it is ever stored.
    expect(keptApiHeaders(planted).has('access-control-allow-origin')).toBe(false)
  })

  it('matches Payload exactly: no prefix, case or trailing-slash look-alikes', () => {
    const allowed = allowedOrigins({ VIEWER_ALLOWED_ORIGINS: ALLOWED })
    for (const near of [
      'https://wear-run.com.evil.example',
      'https://WEAR-RUN.com',
      'https://wear-run.com/',
      'http://wear-run.com',
      'null',
    ]) {
      expect(withViewerCors(new Headers(), near, allowed).has('access-control-allow-origin')).toBe(
        false,
      )
    }
  })

  it('falls back to Payload’s own default list when the variable is missing', () => {
    expect(allowedOrigins({})).toEqual(['https://wear-run.com'])
    expect(
      allowedOrigins({ VIEWER_ALLOWED_ORIGINS: ' https://a.example , https://b.example' }),
    ).toEqual(['https://a.example', 'https://b.example'])
  })

  it('a verified 404 is cached for 30s with garment-data tag and zero CORS stored, and hits apply per-request CORS', async () => {
    const draw404 = async (request: Request): Promise<Response> => {
      const res = await payloadLike(
        { error: 'not_found', message: 'This product reference is not currently available.' },
        404,
      )(request)
      res.headers.set('cache-control', 'public, s-maxage=30')
      return res
    }
    const { ask, draw, store } = setup(draw404)

    const first = await ask('/nope/wine', from('https://wear-run.com'))
    expect(first?.status).toBe(404)
    expect(first?.headers.get('server-timing')).toMatch(TIMING('miss'))
    expect(first?.headers.get('access-control-allow-origin')).toBe('https://wear-run.com')
    expect(first?.headers.get('cache-control')).toBe('public, s-maxage=30')
    expect(first?.headers.get('x-robots-tag')).toBe('noindex')

    const kept = store.only()
    const keptHeaders = new Headers(kept.headers)
    expect(keptHeaders.get('cache-control')).toBe(KEPT_NOT_FOUND_CACHE_CONTROL)
    expect(keptHeaders.get('cache-control')).not.toContain('stale-while-revalidate')
    expect(keptHeaders.get('cache-tag')).toBe('garment-data')
    expect(keptHeaders.has('access-control-allow-origin')).toBe(false)
    expect(keptHeaders.has('access-control-allow-credentials')).toBe(false)

    // Second request from a different allowed origin hits Workers Cache and gets its own CORS grant.
    const second = await ask('/nope/wine', from('https://viewer.wear-run.help'))
    expect(second?.status).toBe(404)
    expect(second?.headers.get('server-timing')).toMatch(TIMING('hit'))
    expect(second?.headers.get('access-control-allow-origin')).toBe('https://viewer.wear-run.help')
    expect(second?.headers.get('cache-control')).toBe('public, s-maxage=30')
    expect(second?.headers.get('x-robots-tag')).toBe('noindex')

    // Stranger gets no CORS grant on a cached 404 hit.
    const stranger = await ask('/nope/wine', from('https://evil.example'))
    expect(stranger?.status).toBe(404)
    expect(stranger?.headers.get('server-timing')).toMatch(TIMING('hit'))
    expect(stranger?.headers.has('access-control-allow-origin')).toBe(false)
    expect(draw).toHaveBeenCalledTimes(1)
  })
})

describe('only a whole, real garment or verified 404 is kept', () => {
  it.each<[string, () => (request: Request) => Promise<Response>]>([
    ['a 500', () => payloadLike({ errors: [{ message: 'D1' }] }, 500)],
    [
      'a 404 with a non-not_found error body',
      () => payloadLike({ error: 'other', message: 'x' }, 404),
    ],
    ['a 404 without a message string', () => payloadLike({ error: 'not_found' }, 404)],
    ['an HTML 404 page', () => payloadLike('<html>Not found</html>', 404, 'text/html')],
    // The status alone must refuse it: the body checks below would let this one through.
    ['a non-200 carrying a garment-shaped body', () => payloadLike(GARMENT, 203)],
    ['an error body with a 200', () => payloadLike({ error: 'not_found', message: 'x' })],
    ['a body naming no garment', () => payloadLike({ product: {} })],
    ['a body that is not JSON', () => payloadLike('{"product":', 200)],
    ['an HTML page', () => payloadLike('<html></html>', 200, 'text/html')],
  ])('never keeps %s, and draws again next time', async (_label, make) => {
    const { ask, draw, store } = setup(make())
    const first = await ask()
    expect(first?.headers.get('server-timing')).toMatch(TIMING('skip'))
    await ask()
    expect(store.kept.size).toBe(0)
    expect(draw).toHaveBeenCalledTimes(2)
  })

  it('never keeps an answer drawn without its "More from" list (a spoiled render)', async () => {
    const { ask, store } = setup(async (request) => {
      keptRenders().getStore().spoiled = true
      return payloadLike()(request)
    })
    expect((await ask())?.status).toBe(200)
    expect(store.kept.size).toBe(0)
  })

  it('a refused answer still reaches the browser with its own cache rule', async () => {
    const { ask } = setup(payloadLike({ errors: [{ message: 'D1' }] }, 500))
    const res = await ask()
    expect(res?.headers.get('cache-control')).toBe(
      'public, s-maxage=60, stale-while-revalidate=300',
    )
  })

  it('never keeps an answer that sets a cookie or arrives compressed', () => {
    const text = JSON.stringify(GARMENT)
    const ok = new Response(text, { headers: { 'content-type': 'application/json' } })
    expect(keepableApiAnswer(ok, text)).toBe(true)
    const cookie = new Response(text, {
      headers: { 'content-type': 'application/json', 'set-cookie': 'a=1' },
    })
    expect(keepableApiAnswer(cookie, text)).toBe(false)
    const gzip = new Response(text, {
      headers: { 'content-type': 'application/json', 'content-encoding': 'gzip' },
    })
    expect(keepableApiAnswer(gzip, text)).toBe(false)
  })
})

describe('a redirect from the store reaches the browser as a redirect (live, 2026-10-25)', () => {
  it('passes a 308 through instead of following it to its target', async () => {
    const redirect = async () =>
      new Response(null, { status: 308, headers: { location: `${API}/rxps/navy` } })
    const { ask } = setup(redirect)
    const res = await ask()
    expect(res?.status).toBe(308)
    expect(res?.headers.get('location')).toBe(`${API}/rxps/navy`)
    expect(await res?.text()).not.toContain(FOLLOWED_BODY)
  })

  it('asks the store not to follow redirects', async () => {
    const { ask, store } = setup()
    await ask()
    expect(store.fetch.mock.calls[0]?.[1]).toMatchObject({ redirect: 'manual' })
  })
})

describe('the handler while a copy is being drawn to keep', () => {
  const PRODUCT = {
    productCode: 'N001',
    slug: 'n001',
    productName: 'Velocity Tee',
    category: 'Sportswear',
    variantMode: 'single-glb-variants',
    glbAsset: { url: '/media/n001.glb', mimeType: 'model/gltf-binary' },
    status: 'published',
    colourways: [
      {
        variantId: 'N001-WINE',
        displayName: 'Wine',
        slug: 'wine',
        sequence: 1,
        posterPreview: { url: '/media/wine.webp', mimeType: 'image/webp' },
        active: true,
      },
    ],
  }
  const handler = publicViewerEndpoint.handler as (req: PayloadRequest) => Promise<Response>
  const makeReq = (find: ReturnType<typeof vi.fn>) =>
    ({
      routeParams: { productSlug: 'n001', colourSlug: 'wine' },
      url: 'https://cms.example/api/x',
      payload: { find, findGlobal: vi.fn().mockResolvedValue({}) },
    }) as unknown as PayloadRequest

  it('reads the database, not the minute-old memory (control: outside, the memory answers)', async () => {
    const old = { product: { slug: 'n001' }, stale: true }
    writeViewerCache(viewerCacheKey('https://cms.example', 'n001', 'wine'), old)
    const outside = vi.fn(async () => ({ docs: [PRODUCT] }))
    expect(await (await handler(makeReq(outside))).json()).toEqual(old)
    expect(outside).not.toHaveBeenCalled()

    const inside = vi.fn(async () => ({ docs: [PRODUCT] }))
    const body = await keptRenders().run({ spoiled: false }, async () =>
      (await handler(makeReq(inside))).json(),
    )
    expect(body).not.toEqual(old)
    expect(inside).toHaveBeenCalled()
  })

  it('reads the published list fresh, and a failed list spoils the copy', async () => {
    const payload = { find: vi.fn(async () => ({ docs: [PRODUCT] })) }
    await publishedCards(payload as never)
    await publishedCards(payload as never)
    expect(payload.find, 'outside: the minute-old list').toHaveBeenCalledTimes(1)
    await publishedCards(payload as never, { fresh: true })
    expect(payload.find, 'fresh: the database').toHaveBeenCalledTimes(2)

    const failing = { find: vi.fn().mockRejectedValue(new Error('D1 is having a bad minute')) }
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    const render = { spoiled: false }
    await keptRenders().run(render, () => publishedCards(failing as never, { fresh: true }))
    expect(render.spoiled).toBe(true)
  })
})

// Faster-taps plan, Task 5: a website page may not call cms.wear-run.help (its connect-src does not
// list it), so a card touch asks the site's own address and the Worker asks the store.
describe('warmGarmentTarget: the same-origin address that warms one garment’s data', () => {
  const warm = (address: string) => warmGarmentTarget(new URL(address))?.href ?? null

  it('maps a garment to its data address on the admin host', () => {
    expect(warm('https://wear-run.com/__warm/garment/r-asb/petrol')).toBe(
      `https://${API_HOST}/api/public/viewer/r-asb/petrol`,
    )
  })

  it.each([
    ['a product without a colour', 'https://wear-run.com/__warm/garment/a'],
    ['a deeper path', 'https://wear-run.com/__warm/garment/a/b/c'],
    ['a query', 'https://wear-run.com/__warm/garment/a/b?x=1'],
    ['the admin host', `https://${API_HOST}/__warm/garment/a/b`],
    ['another warm path', 'https://wear-run.com/__warm/other/a/b'],
    ['capitals', 'https://wear-run.com/__warm/garment/R-ASB/petrol'],
    ['an encoded character', 'https://wear-run.com/__warm/garment/r-asb/pet%2Frol'],
    ['an underscore', 'https://wear-run.com/__warm/garment/r_asb/petrol'],
    ['a doubled hyphen', 'https://wear-run.com/__warm/garment/r--asb/petrol'],
    ['a leading hyphen', 'https://wear-run.com/__warm/garment/r-asb/-petrol'],
  ])('refuses %s', (_name, address) => {
    expect(warm(address)).toBeNull()
  })

  // Review of 27 Oct: the path took any characters. It now takes what a product or colour slug can
  // be (packages/shared slugs.ts), so a crafted address is refused before the store is asked.
  it.each(['r-asb', 'rxps', 'wine', 'R-ASB', 'r_asb', 'r--asb', '-wine', 'wine-', '2026'])(
    'takes %s exactly when it is a slug',
    (slug) => {
      expect(warm(`https://wear-run.com/__warm/garment/${slug}/${slug}`) !== null).toBe(
        isValidSlug(slug),
      )
    },
  )
})

describe('answerWarmRequest: what the Worker does with a warm request', () => {
  const fakeCtx = () => {
    const waited: Promise<unknown>[] = []
    return { ctx: { waitUntil: (p: Promise<unknown>) => waited.push(p) }, waited }
  }

  it('asks the store for the garment’s data and answers 204 once the answer is read', async () => {
    const asked: string[] = []
    const serve = async (request: Request) => {
      asked.push(request.url)
      return new Response('{"product":{}}')
    }
    const { ctx } = fakeCtx()
    const answer = await answerWarmRequest(
      new Request('https://wear-run.com/__warm/garment/r-asb/petrol'),
      {},
      ctx,
      serve,
    )
    expect(answer?.status).toBe(204)
    expect(answer?.headers.get('cache-control')).toBe('no-store')
    expect(asked).toEqual([`https://${API_HOST}/api/public/viewer/r-asb/petrol`])
  })

  // Review of 27 Oct: it answered 204 at once, so one client could start drawings without waiting
  // for any of them. Now each warm request holds its connection until its answer is read in full.
  it('does not answer before the store’s answer has been read to the end', async () => {
    let finish = () => {}
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"product":'))
        finish = () => {
          controller.enqueue(new TextEncoder().encode('{}}'))
          controller.close()
        }
      },
    })
    const { ctx } = fakeCtx()
    let answered = false
    const answer = answerWarmRequest(
      new Request('https://wear-run.com/__warm/garment/r-asb/petrol'),
      {},
      ctx,
      async () => new Response(body),
    ).then((response) => {
      answered = true
      return response
    })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(answered).toBe(false)
    finish()
    expect((await answer)?.status).toBe(204)
  })

  it('still answers 204 when the store fails: a warm-up that fails changes nothing for a visitor', async () => {
    const { ctx } = fakeCtx()
    const answer = await answerWarmRequest(
      new Request('https://wear-run.com/__warm/garment/r-asb/petrol'),
      {},
      ctx,
      async () => {
        throw new Error('the store is unreachable')
      },
    )
    expect(answer?.status).toBe(204)
  })

  it('leaves every other request alone, and a warm address asked with anything but GET', async () => {
    const serve = async () => new Response('')
    const { ctx } = fakeCtx()
    expect(
      await answerWarmRequest(new Request('https://wear-run.com/products'), {}, ctx, serve),
    ).toBeNull()
    expect(
      await answerWarmRequest(
        new Request('https://wear-run.com/__warm/garment/a/b', { method: 'POST' }),
        {},
        ctx,
        serve,
      ),
    ).toBeNull()
  })
})

describe('Server-Timing says where the time went (19 Nov 2026)', () => {
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
  const spans = (answer: Response | null | undefined) => {
    const timing = answer?.headers.get('server-timing') ?? ''
    return {
      kv: Number(/kv;dur=([\d.]+)/.exec(timing)?.[1]),
      store: Number(/store;dur=([\d.]+)/.exec(timing)?.[1]),
    }
  }

  it('a slow store shows up as store;dur and a fast one does not (run both ways)', async () => {
    const fast = spans(await setup().ask())
    const slow = spans(
      await setup(async (request) => {
        await sleep(150)
        return payloadLike()(request)
      }).ask(),
    )
    expect(Number.isFinite(fast.store), 'the control read nothing').toBe(true)
    expect(slow.store).toBeGreaterThan(fast.store + 100)
    expect(slow.kv).toBeLessThan(100)
  })

  it('slow flag reads show up as kv;dur and the store call stays quick', async () => {
    const world = setup()
    const realGet = world.env.SITE_CACHE.get
    world.env.SITE_CACHE.get = vi.fn(async (key: string) => {
      await sleep(150)
      return realGet(key)
    })
    const { kv, store } = spans(await world.ask())
    expect(kv).toBeGreaterThanOrEqual(140)
    expect(store).toBeLessThan(kv)
  })

  /*
   * Counted, not timed alone (18 Dec 2026). This asked for kv;dur under 5 ms against a KV that
   * answers at once, so it could not fail without the memo and failed on load instead: 7.2 ms on
   * GitHub's shared runner (PR #923, and #549). The KV now takes 150 ms, so a second read shows
   * as 150 against a margin of 100, and the read count says it never happened.
   */
  it('reads about 0 for the flags once this isolate already holds them', async () => {
    const world = setup()
    const realGet = world.env.SITE_CACHE.get
    world.env.SITE_CACHE.get = vi.fn(async (key: string) => {
      await sleep(150)
      return realGet(key)
    })
    await world.ask() // the first answer reads the three flags and keeps them (memoKvGet)
    const readsFirst = world.env.SITE_CACHE.get.mock.calls.length
    expect(readsFirst, 'the first answer read no flag, so this measures nothing').toBeGreaterThan(0)
    const { kv } = spans(await world.ask())
    expect(world.env.SITE_CACHE.get, 'the second answer read KV again').toHaveBeenCalledTimes(
      readsFirst,
    )
    expect(kv).toBeLessThan(100)
  })
})

/*
 * THE GARMENT DATA'S SHARED COPY (21 Nov 2026). What production did without one: 23 minutes after
 * a deploy that changed the data's shape, a region whose store did not hold r-atw/turquoise and
 * r-xmp/wine had nothing to read, SitePages drew each (1.3 to 1.4 s on a Worker that had just
 * started), and three of thirty US first visits took 2,171 to 2,344 ms.
 *
 * R2 here is a Map. `slowDraw` is the drawing of that afternoon: it takes longer than a read.
 */
describe('the garment data’s shared copy', () => {
  const COPY_HEADER = 'x-run-copy-key'
  const garment = (colour: string) =>
    JSON.stringify({ product: { slug: 'rxps' }, selectedColourway: { slug: colour } })
  const bucket = () => {
    const held = new Map<string, string>()
    return {
      held,
      get: vi.fn(async (key: string) => {
        const body = held.get(key)
        return body === undefined ? null : { text: async () => body }
      }),
      put: vi.fn(async (key: string, body: string) => void held.set(key, body)),
    }
  }
  const world = () => {
    const apac = bucket()
    const enam = bucket()
    const waits: Promise<unknown>[] = []
    return {
      apac,
      enam,
      env: { PAGE_COPIES: apac, PAGE_COPIES_ENAM: enam },
      ctx: { waitUntil: (p: Promise<unknown>) => void waits.push(p) },
      settle: () => Promise.all(waits),
    }
  }
  const drawOf = (text: string, ms = 0) =>
    vi.fn(
      () =>
        new Promise<Response>((resolve) =>
          setTimeout(
            () => resolve(new Response(text, { headers: { 'content-type': 'application/json' } })),
            ms,
          ),
        ),
    )
  const asked = (version: string | null) =>
    new Request(`${API}/rxps/wine`, {
      headers: { [COPY_HEADER]: apiCopyName(`${API}/rxps/wine`, version) },
    })

  it('its name holds the data’s shape and the content version', () => {
    const name = apiCopyName(`${API}/rxps/wine`, 'v7')
    expect(name).toContain(VIEWER_DATA_SHAPE)
    expect(name).toContain('/v7/')
    expect(name.endsWith('/api/public/viewer/rxps/wine')).toBe(true)
    expect(apiCopyName(`${API}/rxps/wine`, 'v8')).not.toBe(name)
  })

  it('a drawn garment is copied to both buckets; a region without it then reads the copy and draws nothing new', async () => {
    const w = world()
    const first = await keepApiAnswer(asked('v7'), drawOf(garment('wine')), w)
    expect(first.headers.get('x-run-kept')).toBe('yes')
    expect(first.headers.get('cache-control')).toBe(KEPT_CACHE_CONTROL)
    await w.settle()
    expect(w.apac.held.size).toBe(1)
    expect(w.enam.held.size).toBe(1)

    // The same afternoon's drawing, in another region: 150 ms here, 1.3 s there.
    const slowDraw = drawOf(garment('STALE-IF-SERVED'), 150)
    const second = await keepApiAnswer(asked('v7'), slowDraw, w)
    expect(await second.text()).toBe(garment('wine'))
    // Marked kept, so that region's store holds it from now on, capped to three minutes.
    expect(second.headers.get('x-run-kept')).toBe('yes')
    expect(second.headers.get('cache-control')).toBe(COPY_SERVED_CACHE_CONTROL)
    await w.settle()
  })

  /*
   * A save writes KV `content-version` and then marks kept copies stale, but a region can read the
   * old version for up to ~120 s (KV spreads in about 60 s, plus KV's 30 s cache, plus the 30 s
   * memo). An R2 copy served in that window must not be kept for a day; three minutes covers it.
   */
  it('answers from the copy, kept for three minutes only, tagged so a save still reaches it', async () => {
    const w = world()
    const name = apiCopyName(`${API}/rxps/wine`, 'v7')
    w.apac.held.set(
      name,
      JSON.stringify({
        v: 1,
        headers: [
          ['content-type', 'application/json'],
          ['cache-control', 'public, s-maxage=60, stale-while-revalidate=300'],
        ],
        text: garment('wine'),
      }),
    )
    const answer = await answerFromApiCopy(asked('v7'), w.env)
    expect(answer?.status).toBe(200)
    expect(await answer?.text()).toBe(garment('wine'))
    expect(answer?.headers.get('cache-control')).toBe(COPY_SERVED_CACHE_CONTROL)
    expect(COPY_SERVED_CACHE_CONTROL).toBe(
      `public, max-age=180, stale-while-revalidate=${STALE_SECONDS}`,
    )
    // Longer than the worst case for a save to reach every region (60 + 30 + 30 s).
    expect(180).toBeGreaterThan(60 + VERSION_CACHE_SECONDS + VERSION_CACHE_SECONDS)
    expect(answer?.headers.get('cache-tag')).toBe('garment-data')
    expect(answer?.headers.get('x-run-kept')).toBe('yes')
  })

  it('negative control: without the buckets the same request waits for the drawing', async () => {
    const drawn = await keepApiAnswer(asked('v7'), drawOf(garment('drawn'), 30))
    expect(await drawn.text()).toBe(garment('drawn'))
  })

  it('a CMS save changes the content version, and the old copy is never read again', async () => {
    const w = world()
    await keepApiAnswer(asked('v7'), drawOf(garment('wine')), w)
    await w.settle()
    // The product was saved: the next request names version v8, which no copy has.
    const after = await keepApiAnswer(asked('v8'), drawOf(garment('wine-renamed'), 20), w)
    expect(await after.text()).toBe(garment('wine-renamed'))
    await w.settle()
    expect(w.apac.held.size).toBe(2)
  })

  it('a copy that is not a whole, real garment is refused, and the data is drawn', async () => {
    const w = world()
    const name = apiCopyName(`${API}/rxps/wine`, 'v7')
    const broken = JSON.stringify({
      v: 1,
      headers: [['content-type', 'application/json']],
      text: '{"error":"not found"}',
    })
    w.apac.held.set(name, broken)
    w.enam.held.set(name, broken)
    expect(await answerFromApiCopy(asked('v7'), w.env, 200)).toBeNull()
    const drawn = await keepApiAnswer(asked('v7'), drawOf(garment('wine'), 20), w)
    expect(await drawn.text()).toBe(garment('wine'))
    await w.settle()
  })

  it('a verified 404 is kept in Workers Cache for 30s but is never written to R2 PAGE_COPIES', async () => {
    const w = world()
    const notFound = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            error: 'not_found',
            message: 'This product reference is not currently available.',
          }),
          {
            status: 404,
            headers: {
              'content-type': 'application/json',
              'cache-control': 'public, s-maxage=30',
            },
          },
        ),
    )
    const answer = await keepApiAnswer(asked('v7'), notFound, w)
    await w.settle()
    expect(answer.status).toBe(404)
    expect(answer.headers.get('x-run-kept')).toBe('yes')
    expect(answer.headers.get('cache-control')).toBe(KEPT_NOT_FOUND_CACHE_CONTROL)
    expect(answer.headers.get('cache-tag')).toBe('garment-data')
    expect(w.apac.put).not.toHaveBeenCalled()
    expect(w.enam.put).not.toHaveBeenCalled()
  })

  it('an answer the store would not keep is never copied', async () => {
    const w = world()
    const refusal = vi.fn(async () => new Response('{"error":"no such garment"}', { status: 404 }))
    await keepApiAnswer(asked('v7'), refusal, w)
    await w.settle()
    expect(w.apac.put).not.toHaveBeenCalled()
    expect(w.enam.put).not.toHaveBeenCalled()
  })

  it('at the door: the store is still drawing, the copy answers, with this request’s CORS grant', async () => {
    const w = world()
    await keepApiAnswer(asked('v1'), drawOf(garment('wine')), w)
    await w.settle()
    // A region that does not hold it: the store's answer is a SitePages that takes a second.
    const slowStore = {
      fetch: vi.fn(
        (_request: Request, _init?: unknown) =>
          new Promise<Response>((resolve) =>
            setTimeout(() => resolve(new Response(garment('late'))), 600),
          ),
      ),
    }
    const env = {
      ...w.env,
      CF_VERSION_METADATA: { id: 'deploy-1' },
      SITE_CACHE: { get: vi.fn(async (key: string) => (key === STORE_MODE_KEY ? null : 'v1')) },
      VIEWER_ALLOWED_ORIGINS: ALLOWED,
    }
    const startedAt = Date.now()
    const answer = await serveViewerApi(
      new Request(`${API}/rxps/wine`, { headers: { origin: 'https://wear-run.com' } }),
      env,
      w.ctx,
      slowStore,
    )
    expect(Date.now() - startedAt).toBeLessThan(500)
    expect(await answer?.text()).toBe(garment('wine'))
    expect(answer?.headers.get('server-timing')).toContain('api-cache;desc="miss-copy"')
    expect(answer?.headers.get('access-control-allow-origin')).toBe('https://wear-run.com')
    // The render request named the copy, and carried nothing of the visitor's.
    const render = slowStore.fetch.mock.calls[0]?.[0] as unknown as Request
    expect(render.headers.get(COPY_HEADER)).toBe(apiCopyName(`${API}/rxps/wine`, 'v1'))
    expect(render.headers.get('origin')).toBeNull()
  })
})

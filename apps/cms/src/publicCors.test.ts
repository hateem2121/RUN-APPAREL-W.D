import { readFileSync } from 'node:fs'
import { headersWithCors, type PayloadRequest } from 'payload'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { withViewerCors as edgeRule } from '../viewerApiCache.mjs'
import { withViewerCors } from '../publicCors.mjs'
import {
  __clearSiteSettingsCache,
  publicViewerDefaultColourEndpoint,
  publicViewerEndpoint,
} from './endpoints/publicViewer'
import { __clearRelatedCache } from './endpoints/relatedGarments'
import { __clearViewerCache } from './endpoints/viewerCache'

/**
 * AUDIT CMS-02 (30 Nov 2026): THE PUBLIC SITE'S ORIGIN WAS TRUSTED WITH CREDENTIALS ON EVERY ROUTE.
 * Live, an OPTIONS from https://wear-run.com to `users/login`, `inquiries` and the garment data got
 * `Access-Control-Allow-Origin: https://wear-run.com` + `Access-Control-Allow-Credentials: true`
 * (evidence E-014), from Payload's global `cors` list. `publicCors.mjs` lists every cross-origin
 * caller and why only the garment data needs a grant, and never credentials.
 *
 * These run Payload's own `headersWithCors` (the function every Payload answer and preflight goes
 * through, `routeError` and `handleEndpoints` included) on the config's real `cors` value, and the
 * endpoint's real handlers, so the before and the after are both Payload's behaviour, not a copy.
 */
const SITE = 'https://wear-run.com'
const STRANGER = 'https://evil.example'
const CONFIG_SOURCE = readFileSync(new URL('./payload.config.ts', import.meta.url), 'utf8')

/** The `cors:` value written in payload.config.ts, as source. */
function configuredCors(): string {
  const match = CONFIG_SOURCE.match(/^ {2}cors: (.+),$/m)
  if (!match) throw new Error('payload.config.ts no longer has a top-level `cors:` line')
  return match[1] ?? ''
}

/** What Payload answers an Origin with, for a given `cors` setting. */
function payloadAnswer(cors: unknown, origin: string): Headers {
  const req = {
    headers: new Headers({ origin }),
    payload: { config: { cors } },
  } as unknown as PayloadRequest
  return headersWithCors({ headers: new Headers(), req })
}

describe('Payload grants no origin on its own routes (login, inquiries, the REST API)', () => {
  it('the config’s `cors` is an empty list', () => {
    expect(configuredCors()).toBe('[]')
  })

  it('so the site’s origin gets neither an origin grant nor credentials from Payload', () => {
    const headers = payloadAnswer([], SITE)
    expect(headers.has('access-control-allow-origin')).toBe(false)
    expect(headers.has('access-control-allow-credentials')).toBe(false)
  })

  it('NEGATIVE CONTROL: the list it replaced granted the site credentials on every route', () => {
    const headers = payloadAnswer(
      ['https://viewer.wear-run.help', 'https://wear-run.help', SITE],
      SITE,
    )
    expect(headers.get('access-control-allow-origin')).toBe(SITE)
    expect(headers.get('access-control-allow-credentials')).toBe('true')
  })
})

describe('the shared rule (publicCors.mjs) and the edge that uses it', () => {
  const allowed = [SITE]

  it('grants an allowed origin, never credentials, and strips a grant already present', () => {
    const before = new Headers({
      'access-control-allow-origin': STRANGER,
      'access-control-allow-credentials': 'true',
    })
    const out = withViewerCors(before, SITE, allowed, 'Origin')
    expect(out.get('access-control-allow-origin')).toBe(SITE)
    expect(out.has('access-control-allow-credentials')).toBe(false)
    expect(out.get('vary')).toBe('Origin')
  })

  it('grants a stranger nothing, and a request with no Origin nothing', () => {
    expect(
      withViewerCors(new Headers(), STRANGER, allowed).has('access-control-allow-origin'),
    ).toBe(false)
    expect(withViewerCors(new Headers(), null, allowed).has('access-control-allow-origin')).toBe(
      false,
    )
  })

  it('the edge’s kept copies follow the same rule (viewerApiCache.mjs)', () => {
    const out = edgeRule(new Headers({ 'access-control-allow-credentials': 'true' }), SITE, allowed)
    expect(out.get('access-control-allow-origin')).toBe(SITE)
    expect(out.has('access-control-allow-credentials')).toBe(false)
    expect(out.get('vary')).toContain('Origin')
  })
})

describe('the garment data grants its own readers, without credentials', () => {
  afterEach(() => {
    __clearViewerCache()
    __clearRelatedCache()
    __clearSiteSettingsCache()
  })

  const handlerOf = (endpoint: typeof publicViewerEndpoint) =>
    endpoint.handler as (req: PayloadRequest) => Promise<Response>

  function req(origin: string | null, find: ReturnType<typeof vi.fn>): PayloadRequest {
    return {
      routeParams: { productSlug: 'rxps', colourSlug: 'wine' },
      url: 'https://cms.wear-run.help/api/public/viewer/rxps/wine',
      headers: new Headers(origin ? { origin } : {}),
      payload: {
        config: { custom: { viewerOrigins: [SITE] } },
        find,
        findGlobal: vi.fn().mockResolvedValue({}),
      },
    } as unknown as PayloadRequest
  }

  it('an unknown garment’s 404 reaches the site (the viewer reads that body)', async () => {
    const find = vi.fn().mockResolvedValue({ docs: [] })
    const res = await handlerOf(publicViewerEndpoint)(req(SITE, find))
    expect(res.status).toBe(404)
    expect(res.headers.get('access-control-allow-origin')).toBe(SITE)
    expect(res.headers.has('access-control-allow-credentials')).toBe(false)
    expect(res.headers.get('vary')).toContain('Origin')
  })

  it('a stranger’s request is answered with no grant', async () => {
    const find = vi.fn().mockResolvedValue({ docs: [] })
    const res = await handlerOf(publicViewerDefaultColourEndpoint)(req(STRANGER, find))
    expect(res.headers.has('access-control-allow-origin')).toBe(false)
  })

  it('a database failure is a 500 the site can still read, in Payload’s shape', async () => {
    const failure = Object.assign(new Error('D1_ERROR: internal error'), { status: 500 })
    const find = vi.fn().mockRejectedValue(failure)
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await handlerOf(publicViewerEndpoint)(req(SITE, find))
    quiet.mockRestore()
    expect(res.status).toBe(500)
    expect(res.headers.get('access-control-allow-origin')).toBe(SITE)
    expect(res.headers.has('access-control-allow-credentials')).toBe(false)
    // The error's own text never leaves: routeError's rule for a 500.
    expect(await res.json()).toEqual({ errors: [{ message: 'Something went wrong.' }] })
  })
})

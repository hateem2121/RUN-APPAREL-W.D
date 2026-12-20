import { timingSafeEqual as nodeTimingSafeEqual } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { SECURITY_TXT } from '@run-apparel/shared'
import { describe, expect, it, vi } from 'vitest'
import {
  MANIFEST_CACHE_TTL_MS,
  createManifestLoader,
  loadManifest,
} from '../../../infra/apex-404/checks.js'
// GuessCounter from the MAIN module on purpose: Cloudflare finds a Durable Object class only there.
import apexWorker, {
  CACHE_CONTROL,
  FILES,
  GUESS_MISS_WEIGHT,
  GUESS_WINDOW_SECONDS,
  GuessCounter,
  ROBOTS_TXT,
  createHandler,
  finish,
  visitorKey,
  visitorName,
} from '../../../infra/apex-404/index.js'
import * as manifestModule from '../../../infra/apex-404/manifest.js'
import { createVisitRecorder } from '../../../infra/apex-404/visits.js'
import { migratedDatabase } from './migrationReplay/migrated'
import { d1From } from './migrationReplay/sqliteD1'

/**
 * The private document Worker end to end, against a stub R2 bucket.
 *
 * WHAT MUST NEVER BREAK, in order of cost if it did:
 *   1. No code, a wrong code, or the other document's code → the "not active" page, and
 *      R2 is NEVER read. Every refusal below asserts `calls` is empty.
 *   2. A picture is served only if the manifest lists it — the bucket cannot be walked.
 *   3. The download is a whole 200 and never forwards the Range to R2 — a 206 from a
 *      Worker is not cached (the 2026-08-30 incident), so the edge must slice.
 *   4. No response header, and no body except a page the code opened, contains a code.
 *   5. A visit is recorded only for a GET, only after the response is built, and only
 *      through `ctx.waitUntil`: a failed write changes no status, header or byte, and no
 *      stored visit row holds a code (owner decisions D24–D32, 2026-09-15).
 *
 * The codes are non-words on purpose: the real links' words must never appear in this
 * public repository.
 */
const CATALOGUE_CODE = 'zzzz-yyyy-xxxx-wwww-vvvv-uuuu'
const PROFILE_CODE = 'tttt-ssss-rrrr-qqqq-pppp-oooo'
const CATALOGUE_VERSION = '20260911-e8698731'
const PROFILE_VERSION = '20260911-ea7936d5'
const part = (id: string, width = 2400, height = 1350) => ({ id, width, height })

const OBJECTS: Record<string, string> = {
  'documents/catalogue/manifest.json': JSON.stringify({
    schema: 1,
    document: 'catalogue',
    version: CATALOGUE_VERSION,
    widths: [800, 1600, 2400],
    pdf: {
      key: 'RUN PRODUCT CATALOUGE.pdf',
      bytes: 54_336_461,
      md5: 'e8698731ac2348595c3268dfd6d466c6',
    },
    pages: [{ number: 1, parts: [part('p001a'), part('p001b')] }],
  }),
  'documents/profile/manifest.json': JSON.stringify({
    schema: 1,
    document: 'profile',
    version: PROFILE_VERSION,
    widths: [800, 1600, 2400],
    pdf: { key: 'Company Profile.pdf', bytes: 16_891_515, md5: 'ea7936d585961a06d1e83c4cd8d02b14' },
    pages: [{ number: 1, parts: [part('p001w')] }],
  }),
  [`documents/catalogue/${CATALOGUE_VERSION}/p001a-1600.webp`]: 'webp:catalogue:p001a',
  [`documents/profile/${PROFILE_VERSION}/p001w-800.webp`]: 'webp:profile:p001w',
  'RUN PRODUCT CATALOUGE.pdf': '%PDF-catalogue',
  'Company Profile.pdf': '%PDF-profile',
}

type Call = { key: string; ranged: boolean }
type Captured = { url: string; status: number; headers: [string, string][]; body: string }
type Ctx = { waitUntil(promise: Promise<unknown>): void }
type StoredVisit = Record<string, string | number | null>

/** Every response this file produces, for the leak scan at the end. */
const captured: Captured[] = []
/** Every visit row this file reads back, for the same scan. */
const stored: StoredVisit[] = []

/**
 * Every console line the Worker wrote while answering a request, with that request's URL
 * (30 Nov 2026). Workers Logs attaches the URL to every line a request logs, so a line written
 * while serving a code-bearing path stores the code; the scan at the end allows lines only on
 * the code-free health address.
 */
const LOG_METHODS = ['log', 'info', 'warn', 'error', 'debug'] as const
const logged: { url: string; text: string }[] = []

async function capturingLogs<T>(url: string, run: () => Promise<T>): Promise<T> {
  const originals = LOG_METHODS.map((method) => console[method])
  LOG_METHODS.forEach((method, index) => {
    console[method] = (...args: unknown[]) => {
      logged.push({ url, text: args.map(String).join(' ') })
      originals[index]!(...args)
    }
  })
  try {
    return await run()
  } finally {
    LOG_METHODS.forEach((method, index) => {
      console[method] = originals[index]!
    })
  }
}

/**
 * One handler for the whole file, with a fixed clock and a fixed salt so every stored row
 * is predictable. A request sent without a `ctx` records nothing at all, which is exactly
 * how the Worker behaved before visits, and what every older test below still checks.
 */
const handle = createHandler({
  timingSafeEqual: (a, b) => nodeTimingSafeEqual(a, b),
  recordVisit: createVisitRecorder({
    now: () => new Date('2026-09-15T10:00:00.000Z'),
    randomHex: () => 'ab'.repeat(32),
  }),
  // Uncached here so existing tests that swap `over.objects` keep isolated `calls` assertions.
  // The per-isolate cache is exercised in its own describe block below.
  loadManifest,
})

async function send(
  url: string,
  init: RequestInit = {},
  over: {
    objects?: Record<string, string>
    env?: Record<string, unknown>
    cf?: Record<string, string>
    ctx?: Ctx
    handler?: typeof handle
  } = {},
) {
  const calls: Call[] = []
  const headCalls: string[] = []
  const getCalls: string[] = []
  const objects = over.objects ?? OBJECTS
  const env = {
    CATALOGUE_CODE,
    PROFILE_CODE,
    ...over.env,
    ASSETS: {
      head: async (key: string) => {
        calls.push({ key, ranged: false })
        headCalls.push(key)
        return objects[key] === undefined ? null : { httpEtag: `"etag:${key}"` }
      },
      get: async (key: string, options?: { range?: unknown }) => {
        calls.push({ key, ranged: options?.range !== undefined })
        getCalls.push(key)
        const body = objects[key]
        return body === undefined
          ? null
          : { body, httpEtag: `"etag:${key}"`, text: async () => body }
      },
    },
  }
  const request = new Request(url, init)
  // Cloudflare attaches `request.cf`; a Node Request has none, so a test lends it one.
  if (over.cf) Object.defineProperty(request, 'cf', { value: over.cf })
  const activeHandler = over.handler ?? handle
  const res = await capturingLogs(url, () => activeHandler(request, env as never, over.ctx))
  // Bytes, not text: a marker's GIF is compared byte for byte. A null body reads as none.
  const bytes = new Uint8Array(await res.arrayBuffer())
  const body = new TextDecoder().decode(bytes)
  captured.push({ url, status: res.status, headers: [...res.headers], body })
  return { res, body, bytes, calls, headCalls, getCalls }
}

/**
 * The documents open on wear-run.com only: the first pair, catalogue./profile.wear-run.help,
 * was retired 2026-12-01 (owner's choice; see "the retired .help addresses" below).
 */
const catalogue = (path = '', host = 'catalogue.wear-run.com') =>
  `https://${host}/${CATALOGUE_CODE}${path}`
const profile = (path = '', host = 'profile.wear-run.com') =>
  `https://${host}/${PROFILE_CODE}${path}`
const MESSAGE = 'This link is not complete or no longer active.'

/** Safari on an iPhone (iOS 17.5), in the format WebKit sends. */
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
/** WhatsApp's link-preview fetcher: `WhatsApp/<version> <platform letter>`. */
const WHATSAPP = 'WhatsApp/2.23.20.0 A'
/**
 * A person, as a browser and Cloudflare describe one. 203.0.113.7 is a documentation address.
 * The Fetch Metadata and navigation headers are what Safari 17.5 sends when a link is opened;
 * since 2026-09-18 a visit counts as a person only with them (visitorAgent.js).
 */
const PERSON = {
  'user-agent': IPHONE_SAFARI,
  'cf-connecting-ip': '203.0.113.7',
  'accept-language': 'en-GB,en;q=0.9',
  referer: 'https://mail.google.com/mail/u/0/',
  'sec-fetch-mode': 'navigate',
  'sec-fetch-dest': 'document',
  'sec-fetch-site': 'cross-site',
  'upgrade-insecure-requests': '1',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
}
const CF = {
  country: 'PK',
  region: 'Punjab',
  city: 'Lahore',
  timezone: 'Asia/Karachi',
  asOrganization: 'Example Network',
}
/** Three pages, so `pages_total` (3) can never pass for `furthest_page` (1). */
const THREE_PAGES: Record<string, string> = {
  ...OBJECTS,
  'documents/catalogue/manifest.json': JSON.stringify({
    schema: 1,
    document: 'catalogue',
    version: CATALOGUE_VERSION,
    widths: [800, 1600, 2400],
    pdf: {
      key: 'RUN PRODUCT CATALOUGE.pdf',
      bytes: 54_336_461,
      md5: 'e8698731ac2348595c3268dfd6d466c6',
    },
    pages: [
      { number: 1, parts: [part('p001a'), part('p001b')] },
      { number: 2, parts: [part('p002a'), part('p002b')] },
      { number: 3, parts: [part('p003w', 4800)] },
    ],
  }),
}
/**
 * The marker's bytes, decoded here with Node's own base64, not the Worker's `atob`, so a
 * wrong constant in index.js cannot pass by being compared with itself. 42 bytes: the
 * base64 is 56 characters with no padding.
 */
const TRANSPARENT_GIF = new Uint8Array(
  Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'),
)

/**
 * A fresh database with every real migration applied, and a ctx that keeps whatever the
 * Worker hands to waitUntil. The write runs AFTER the response, so a test that read the
 * table without waiting for it would pass against an empty table.
 */
async function visitsDatabase() {
  const database = await migratedDatabase()
  const pending: Promise<unknown>[] = []
  const ctx: Ctx = {
    waitUntil: (promise) => {
      pending.push(promise)
    },
  }
  const rows = async () => {
    await Promise.all(pending)
    const found = database
      .prepare('SELECT * FROM document_visits ORDER BY id')
      .all() as StoredVisit[]
    stored.push(...found)
    return found
  }
  return { env: { VISITS: d1From(database) }, ctx, pending, rows }
}

/**
 * index.js says these are "Asserted as whole strings" — pin them here as literals, not
 * by re-deriving them from CACHE_CONTROL, or a value could drift with every assertion
 * below still passing because both sides changed together.
 *
 * ⚠️ `page` IS `no-store` FOR THE VISIT RECORDS (owner decision D32, 2026-09-15). It was
 * `public, max-age=300`, and a cache HIT never runs the Worker, so an open served from that
 * copy could not be counted. The pictures and the PDF keep their long cache.
 */
describe('CACHE_CONTROL is pinned to literal strings', () => {
  it('matches exactly what every response below is compared against', () => {
    expect(CACHE_CONTROL).toEqual({
      page: 'no-store',
      picture: 'public, max-age=31536000, immutable',
      download: 'public, max-age=3600',
      none: 'no-store',
      securityTxt: 'public, max-age=3600',
      robotsTxt: 'public, max-age=3600',
    })
  })
})

describe('a document page', () => {
  it('opens with the right code on its own host, reading only the manifest', async () => {
    const { res, body, calls } = await send(catalogue())
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(res.headers.get('cache-control')).toBe(CACHE_CONTROL.page)
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'")
    expect(body).toContain(`/${CATALOGUE_CODE}/p/${CATALOGUE_VERSION}/p001a-1600.webp`)
    expect(calls).toEqual([{ key: 'documents/catalogue/manifest.json', ranged: false }])
  })

  it('opens with a trailing slash too', async () => {
    expect((await send(catalogue('/'))).res.status).toBe(200)
  })

  it('forgives capitals, which a messaging app may add', async () => {
    const url = `https://catalogue.wear-run.com/${CATALOGUE_CODE.toUpperCase()}`
    expect((await send(url)).res.status).toBe(200)
  })

  it('opens the profile with its own code', async () => {
    const { res, body } = await send(profile())
    expect(res.status).toBe(200)
    expect(body).toContain(`/${PROFILE_CODE}/p/${PROFILE_VERSION}/p001w-1600.webp`)
  })
})

/**
 * THE DOCUMENTS ON wear-run.com (decided 2026-09-17, live from the merge that deploys it).
 */
describe('the documents open on wear-run.com', () => {
  it('the catalogue opens on catalogue.wear-run.com, reading only its manifest', async () => {
    const { res, body, calls } = await send(catalogue())
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe(CACHE_CONTROL.page)
    expect(body).toContain(`/${CATALOGUE_CODE}/p/${CATALOGUE_VERSION}/p001a-1600.webp`)
    expect(calls).toEqual([{ key: 'documents/catalogue/manifest.json', ranged: false }])
  })

  it('the profile opens on profile.wear-run.com', async () => {
    const { res, body } = await send(profile())
    expect(res.status).toBe(200)
    expect(body).toContain(`/${PROFILE_CODE}/p/${PROFILE_VERSION}/p001w-1600.webp`)
  })

  it('serves the picture and the download on wear-run.com', async () => {
    const picture = await send(catalogue(`/p/${CATALOGUE_VERSION}/p001a-1600.webp`))
    expect(picture.res.status).toBe(200)
    expect(picture.body).toBe('webp:catalogue:p001a')
    expect(picture.res.headers.get('cache-control')).toBe(CACHE_CONTROL.picture)
    const download = await send(profile('/download'))
    expect(download.res.status).toBe(200)
    expect(download.body).toBe('%PDF-profile')
    expect(download.res.headers.get('content-disposition')).toBe(
      'attachment; filename="RUN-Apparel-Company-Profile.pdf"',
    )
  })
})

/**
 * THE .help ADDRESSES ARE RETIRED (owner's choice, 2026-12-01): an old .help link stops
 * opening. The deploy detaches both custom domains, so a request should never get here;
 * this is the second wall. If either name were ever attached again (a dashboard click),
 * the Worker must still serve nothing on it: the same answer as any host it does not know,
 * with no R2 read and no visit row, even for the right code.
 */
describe('the retired .help addresses', () => {
  it.each([
    ['the catalogue', catalogue('', 'catalogue.wear-run.help')],
    ['the profile', profile('', 'profile.wear-run.help')],
    ['the catalogue download', catalogue('/download', 'catalogue.wear-run.help')],
    ['the health address', 'https://catalogue.wear-run.help/_health'],
  ])('%s with the right code → 404 "Not found.", no R2 read, no visit', async (_name, url) => {
    const visits = await visitsDatabase()
    const { res, body, calls } = await send(
      url,
      { headers: PERSON },
      { env: visits.env, cf: CF, ctx: visits.ctx },
    )
    expect(res.status).toBe(404)
    expect(body).toBe('Not found.')
    expect(calls).toEqual([])
    expect(await visits.rows()).toEqual([])
  })
})

/**
 * security.txt (RFC 9116) on every document host — decided 2026-09-18, live from the merge
 * that deploys it. It is answered BEFORE the word check (a `.well-known` segment is never a
 * code), costs no R2 read, and is never offered to the visit recorder.
 */
describe('security.txt', () => {
  it.each([
    'https://catalogue.wear-run.com/.well-known/security.txt',
    'https://profile.wear-run.com/.well-known/security.txt',
  ])('%s is the shared text, as plain UTF-8, cacheable, with no R2 read', async (url) => {
    const { res, body, calls } = await send(url)
    expect(res.status).toBe(200)
    expect(body).toBe(SECURITY_TXT)
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    expect(res.headers.get('cache-control')).toBe('public, max-age=3600')
    expect(calls).toEqual([])
  })

  it('HEAD gets the same headers and no body', async () => {
    const { res, body } = await send('https://catalogue.wear-run.com/.well-known/security.txt', {
      method: 'HEAD',
    })
    expect(res.status).toBe(200)
    expect(body).toBe('')
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8')
  })

  it('is never recorded as a visit', async () => {
    const visits = await visitsDatabase()
    const { res } = await send(
      'https://profile.wear-run.com/.well-known/security.txt',
      { headers: PERSON },
      { env: visits.env, cf: CF, ctx: visits.ctx },
    )
    expect(res.status).toBe(200)
    expect(visits.pending).toEqual([])
  })

  it('only the exact path — anything else under .well-known is the not-active page', async () => {
    const { res, calls } = await send('https://catalogue.wear-run.com/.well-known/other.txt')
    expect(res.status).toBe(404)
    expect(calls).toEqual([])
  })
})

/**
 * robots.txt on every document host (10 Dec 2026): it names Cloudflare's verifier so "Share site
 * and page insights", left ON for wear-run.com, leaves the link codes out. Answered like
 * security.txt. Until this, `/robots.txt` fell through to the "not a code" page and the live file
 * was only Cloudflare's content-signals comments, with no rule (fetched 10 Dec 2026).
 */
describe('robots.txt', () => {
  it.each(['https://catalogue.wear-run.com/robots.txt', 'https://profile.wear-run.com/robots.txt'])(
    '%s blocks Cloudflare-Verifier by name, as plain UTF-8, cacheable, with no R2 read',
    async (url) => {
      const { res, body, calls } = await send(url)
      expect(res.status).toBe(200)
      expect(body).toBe(ROBOTS_TXT)
      expect(body).toBe('User-agent: Cloudflare-Verifier\nDisallow: /\n')
      expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8')
      expect(res.headers.get('cache-control')).toBe('public, max-age=3600')
      expect(calls).toEqual([])
    },
  )

  it('HEAD gets the same headers and no body', async () => {
    const { res, body } = await send('https://profile.wear-run.com/robots.txt', { method: 'HEAD' })
    expect(res.status).toBe(200)
    expect(body).toBe('')
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8')
  })

  it('refuses other methods', async () => {
    const { res, calls } = await send('https://catalogue.wear-run.com/robots.txt', {
      method: 'POST',
    })
    expect(res.status).toBe(405)
    expect(res.headers.get('allow')).toBe('GET, HEAD')
    expect(calls).toEqual([])
  })

  it('is never recorded as a visit', async () => {
    const visits = await visitsDatabase()
    const { res } = await send(
      'https://catalogue.wear-run.com/robots.txt',
      { headers: PERSON },
      { env: visits.env, cf: CF, ctx: visits.ctx },
    )
    expect(res.status).toBe(200)
    expect(visits.pending).toEqual([])
  })

  it.each([
    [
      'CATALOGUE_CODE is the retired word "catalogue" (the word rule refuses)',
      { CATALOGUE_CODE: 'catalogue' },
    ],
    ['CATALOGUE_CODE is missing', { CATALOGUE_CODE: undefined }],
  ])(
    'still answers when %s: it comes BEFORE the word check (spec review, 10 Dec)',
    async (_why, env) => {
      // A misconfigured secret takes the documents down on purpose; it must not take the shield too.
      const { res, body, calls } = await send(
        'https://catalogue.wear-run.com/robots.txt',
        {},
        { env },
      )
      expect(res.status).toBe(200)
      expect(body).toBe(ROBOTS_TXT)
      expect(calls).toEqual([])
    },
  )

  it('only the exact path — /robots.txt/x and /ROBOTS.TXT are not it', async () => {
    for (const url of [
      'https://catalogue.wear-run.com/robots.txt/x',
      'https://catalogue.wear-run.com/ROBOTS.TXT',
    ]) {
      const { res } = await send(url)
      expect(res.status, url).not.toBe(200)
    }
  })
})

/**
 * A host this Worker has no document for. Production never routes one here — there is no
 * route on wear-run.com's own apex, which belongs to the separate email-signature project
 * — but if one arrived it must learn nothing and cost nothing.
 */
describe('a host this Worker does not serve', () => {
  it.each([
    'https://wear-run.com/catalogue',
    'https://go.wear-run.com/',
    `https://catalogue.wear-run.co/${CATALOGUE_CODE}`,
  ])('%s → a plain 404, no R2 read, never cached', async (url) => {
    const { res, body, calls } = await send(url)
    expect(res.status).toBe(404)
    expect(body).toBe('Not found.')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(calls).toEqual([])
  })
})

describe('refusals never touch R2', () => {
  const cases: [string, string][] = [
    ['a code one letter away', 'https://catalogue.wear-run.com/zzzz-yyyy-xxxx-wwww-vvvv-uuut'],
    ['the bare host', 'https://catalogue.wear-run.com/'],
    ['five words', 'https://catalogue.wear-run.com/zzzz-yyyy-xxxx-wwww-vvvv'],
    ['seven words', 'https://catalogue.wear-run.com/zzzz-yyyy-xxxx-wwww-vvvv-uuuu-tttt'],
    ["the profile's code on the catalogue host", `https://catalogue.wear-run.com/${PROFILE_CODE}`],
    ["the catalogue's code on the profile host", `https://profile.wear-run.com/${CATALOGUE_CODE}`],
    [
      "the profile's code on catalogue.wear-run.com",
      `https://catalogue.wear-run.com/${PROFILE_CODE}`,
    ],
    [
      "the catalogue's code on profile.wear-run.com",
      `https://profile.wear-run.com/${CATALOGUE_CODE}`,
    ],
    ['the bare wear-run.com host', 'https://profile.wear-run.com/'],
    [
      'a code one letter away on wear-run.com',
      'https://profile.wear-run.com/tttt-ssss-rrrr-qqqq-pppp-ooon',
    ],
    ['a percent-encoded code', 'https://catalogue.wear-run.com/zzzz%2Dyyyy-xxxx-wwww-vvvv-uuuu'],
    ['an underscore in the code', 'https://catalogue.wear-run.com/zzzz_yyyy-xxxx-wwww-vvvv-uuuu'],
    ['an unknown sub-path', catalogue('/admin')],
    ['extra segments', catalogue(`/p/${CATALOGUE_VERSION}/p001a-1600.webp/more`)],
  ]

  it.each(cases)('%s → the not-active page', async (_label, url) => {
    const { res, body, calls } = await send(url)
    expect(res.status).toBe(404)
    expect(body).toContain(MESSAGE)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(calls).toEqual([])
  })
})

describe('fails closed without a secret', () => {
  it.each([undefined, '', '  \n'])(
    'CATALOGUE_CODE = %j → not active, no R2 read',
    async (secret) => {
      const { res, calls } = await send(catalogue(), {}, { env: { CATALOGUE_CODE: secret } })
      expect(res.status).toBe(404)
      expect(calls).toEqual([])
    },
  )

  it('and the same request opens once the secret is set (positive control)', async () => {
    expect((await send(catalogue(), {}, { env: { CATALOGUE_CODE } })).res.status).toBe(200)
  })
})

describe('pictures', () => {
  it('serves a listed picture, immutable, same-origin only', async () => {
    const { res, body, calls } = await send(catalogue(`/p/${CATALOGUE_VERSION}/p001a-1600.webp`))
    expect(res.status).toBe(200)
    expect(body).toBe('webp:catalogue:p001a')
    expect(res.headers.get('content-type')).toBe('image/webp')
    expect(res.headers.get('cache-control')).toBe(CACHE_CONTROL.picture)
    expect(res.headers.get('cross-origin-resource-policy')).toBe('same-origin')
    expect(calls.map((c) => c.key)).toEqual([
      'documents/catalogue/manifest.json',
      `documents/catalogue/${CATALOGUE_VERSION}/p001a-1600.webp`,
    ])
  })

  it.each([
    ['an unlisted part', `/p/${CATALOGUE_VERSION}/p009a-1600.webp`],
    ['an unlisted width', `/p/${CATALOGUE_VERSION}/p001a-1200.webp`],
    ['an old version', `/p/20250101-e8698731/p001a-1600.webp`],
    ['an encoded slash', `/p/${CATALOGUE_VERSION}/p001a%2F1600.webp`],
    ['the manifest', `/p/${CATALOGUE_VERSION}/manifest.json`],
  ])('refuses %s after reading only the manifest', async (_label, path) => {
    const { res, calls } = await send(catalogue(path))
    expect(res.status).toBe(404)
    expect(calls.map((c) => c.key)).toEqual(['documents/catalogue/manifest.json'])
  })

  it('answers 503, not cached, when a listed picture is missing from R2', async () => {
    const { res } = await send(catalogue(`/p/${CATALOGUE_VERSION}/p001b-1600.webp`))
    expect(res.status).toBe(503)
    expect(res.headers.get('cache-control')).toBe('no-store')
  })
})

describe('the download', () => {
  it('is the original PDF, as an attachment, cacheable for an hour', async () => {
    const { res, body, calls } = await send(catalogue('/download'))
    expect(res.status).toBe(200)
    expect(body).toBe('%PDF-catalogue')
    expect(res.headers.get('content-type')).toBe('application/pdf')
    expect(res.headers.get('content-disposition')).toBe(
      'attachment; filename="RUN-Apparel-Catalogue.pdf"',
    )
    expect(res.headers.get('cache-control')).toBe(CACHE_CONTROL.download)
    expect(res.headers.get('accept-ranges')).toBe('bytes')
    expect(calls).toEqual([{ key: 'RUN PRODUCT CATALOUGE.pdf', ranged: false }])
  })

  it('answers a Range request with a whole 200 and never forwards the Range', async () => {
    const { res, calls } = await send(catalogue('/download'), {
      headers: { range: 'bytes=0-1023' },
    })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-range')).toBeNull()
    expect(calls[0]?.ranged).toBe(false)
  })

  it('refuses a speculative prefetch, so nobody downloads 54 MB by hovering', async () => {
    const { res, calls } = await send(catalogue('/download'), {
      headers: { 'sec-purpose': 'prefetch' },
    })
    expect(res.status).toBe(503)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(calls).toEqual([])
  })

  it('names the profile download after the profile', async () => {
    const { res } = await send(profile('/download'))
    expect(res.headers.get('content-disposition')).toBe(
      'attachment; filename="RUN-Apparel-Company-Profile.pdf"',
    )
  })
})

describe('the retired apex addresses', () => {
  it.each([
    'https://wear-run.help/catalogue',
    'https://wear-run.help/CATALOGUE/',
    'https://wear-run.help/catalogue.pdf',
    'https://www.wear-run.help/catalogue',
    'https://wear-run.help/profile',
    'https://wear-run.help/profile/anything',
    'https://www.wear-run.help/profile',
  ])('%s → 410 not active, never a PDF, no R2 read', async (url) => {
    const { res, body, calls } = await send(url)
    expect(res.status).toBe(410)
    expect(body).toContain(MESSAGE)
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(calls).toEqual([])
  })

  it('refuses every method the same way', async () => {
    const { res, calls } = await send('https://wear-run.help/catalogue', { method: 'POST' })
    expect(res.status).toBe(410)
    expect(calls).toEqual([])
  })
})

describe('methods', () => {
  it('HEAD gets the page headers and no body', async () => {
    const { res, body } = await send(catalogue(), { method: 'HEAD' })
    expect(res.status).toBe(200)
    expect(body).toBe('')
    expect(res.headers.get('cache-control')).toBe(CACHE_CONTROL.page)
  })

  it('HEAD on /download uses ASSETS.head, skips ASSETS.get, and keeps all headers', async () => {
    const getRes = await send(catalogue('/download'))
    const { res, body, headCalls, getCalls } = await send(catalogue('/download'), {
      method: 'HEAD',
    })
    expect(res.status).toBe(200)
    expect(body).toBe('')
    expect(headCalls).toEqual(['RUN PRODUCT CATALOUGE.pdf'])
    expect(getCalls).toEqual([])
    expect(res.headers.get('content-type')).toBe('application/pdf')
    expect(res.headers.get('content-disposition')).toBe(
      'attachment; filename="RUN-Apparel-Catalogue.pdf"',
    )
    expect(res.headers.get('etag')).toBe('"etag:RUN PRODUCT CATALOUGE.pdf"')
    expect(res.headers.get('accept-ranges')).toBe('bytes')
    expect(res.headers.get('cache-control')).toBe(CACHE_CONTROL.download)
    expect([...res.headers]).toEqual([...getRes.res.headers])
  })

  it('HEAD on /download returns 503 with no-store when the PDF is missing from R2', async () => {
    const { 'RUN PRODUCT CATALOUGE.pdf': _missing, ...withoutPdf } = OBJECTS
    const { res, body, headCalls, getCalls } = await send(
      catalogue('/download'),
      { method: 'HEAD' },
      { objects: withoutPdf },
    )
    expect(res.status).toBe(503)
    expect(body).toBe('')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(headCalls).toEqual(['RUN PRODUCT CATALOUGE.pdf'])
    expect(getCalls).toEqual([])
  })

  it('HEAD on a picture uses ASSETS.head for the image, skips ASSETS.get, and keeps all headers', async () => {
    const picturePath = `/p/${CATALOGUE_VERSION}/p001a-1600.webp`
    const pictureKey = `documents/catalogue/${CATALOGUE_VERSION}/p001a-1600.webp`
    const getRes = await send(catalogue(picturePath))
    const { res, body, headCalls, getCalls } = await send(catalogue(picturePath), {
      method: 'HEAD',
    })
    expect(res.status).toBe(200)
    expect(body).toBe('')
    expect(headCalls).toEqual([pictureKey])
    expect(getCalls).toEqual(['documents/catalogue/manifest.json'])
    expect(res.headers.get('content-type')).toBe('image/webp')
    expect(res.headers.get('etag')).toBe(`"etag:${pictureKey}"`)
    expect(res.headers.get('cache-control')).toBe(CACHE_CONTROL.picture)
    expect(res.headers.get('cross-origin-resource-policy')).toBe('same-origin')
    expect([...res.headers]).toEqual([...getRes.res.headers])
  })

  it('HEAD on a missing picture returns 503 with no-store without calling ASSETS.get for the image', async () => {
    const missingKey = `documents/catalogue/${CATALOGUE_VERSION}/p001b-1600.webp`
    const { res, body, headCalls, getCalls } = await send(
      catalogue(`/p/${CATALOGUE_VERSION}/p001b-1600.webp`),
      { method: 'HEAD' },
    )
    expect(res.status).toBe(503)
    expect(body).toBe('')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(headCalls).toEqual([missingKey])
    expect(getCalls).toEqual(['documents/catalogue/manifest.json'])
  })

  it('finish cancels a streamed Response body on HEAD and preserves status and headers', async () => {
    const cancel = vi.fn()
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2, 3]))
      },
      cancel,
    })
    const original = new Response(stream, {
      status: 200,
      headers: { 'content-type': 'application/pdf', etag: '"etag:test"' },
    })

    const headRes = finish('HEAD', original)
    // Allow the cancel microtask to settle.
    await Promise.resolve()

    expect(cancel).toHaveBeenCalledTimes(1)
    expect(headRes.status).toBe(200)
    expect(headRes.body).toBeNull()
    expect(headRes.headers.get('content-type')).toBe('application/pdf')
    expect(headRes.headers.get('etag')).toBe('"etag:test"')
  })

  it('finish leaves a GET stream untouched and tolerates null or locked bodies on HEAD', async () => {
    const getCancel = vi.fn()
    const getStream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([4, 5, 6]))
        controller.close()
      },
      cancel: getCancel,
    })
    const getResponse = new Response(getStream, { status: 200 })
    expect(finish('GET', getResponse)).toBe(getResponse)
    expect(getCancel).not.toHaveBeenCalled()
    await getResponse.arrayBuffer()

    // Null body on HEAD.
    const emptyHead = finish('HEAD', new Response(null, { status: 204 }))
    expect(emptyHead.status).toBe(204)
    expect(emptyHead.body).toBeNull()

    // Locked stream on HEAD: cancel() rejects internally and must be swallowed.
    const lockedStream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([7]))
      },
    })
    const lockedResponse = new Response(lockedStream, { status: 200 })
    const reader = lockedResponse.body?.getReader()
    const lockedHead = finish('HEAD', lockedResponse)
    await Promise.resolve()
    expect(lockedHead.status).toBe(200)
    expect(lockedHead.body).toBeNull()
    reader?.releaseLock()
    await lockedStream.cancel()
  })

  it('any other method on a matching code → 405 with an allow header', async () => {
    const { res, calls } = await send(catalogue(), { method: 'POST' })
    expect(res.status).toBe(405)
    expect(res.headers.get('allow')).toBe('GET, HEAD')
    expect(calls).toEqual([])
  })
})

describe('a broken upload is diagnosable and never cached', () => {
  // The link path logs NOTHING (its URL holds the code, and Workers Logs attaches the URL to
  // every line: health.js, 30 Nov 2026). The health address names the reason instead.
  it.each<[string, Record<string, string>, string]>([
    ['a missing manifest', {}, 'is missing from R2'],
    ['a manifest that is not JSON', { 'documents/catalogue/manifest.json': '{' }, 'is not JSON'],
    [
      "the profile's manifest under the catalogue's key",
      { 'documents/catalogue/manifest.json': OBJECTS['documents/profile/manifest.json']! },
      'rejected: document must be catalogue',
    ],
  ])('%s → 503', async (_label, objects, logged) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const { res } = await send(catalogue(), {}, { objects })
      expect(res.status).toBe(503)
      expect(res.headers.get('cache-control')).toBe('no-store')
      expect(log).not.toHaveBeenCalled()
      const health = await send('https://catalogue.wear-run.com/_health', {}, { objects })
      expect(health.res.status).toBe(503)
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining(`catalogue health: manifest ${logged}`),
      )
    } finally {
      log.mockRestore()
    }
  })
})

/**
 * THE WORD RULE (review Important 1, owner decision D18, 2026-09-15). Workers Caching
 * keys on path, not host, and the four retired zone routes match any suffix
 * (`wear-run.help/catalogue*`, `/profile*`, and the `www.` pair) — so a code shaped
 * like a retired word could be served from a cache entry the retired routes still
 * match, and two documents sharing one code would answer for each other. Checked
 * against the deployed secret itself, before the code comparison, so it costs no R2
 * read either way.
 */
describe('the word rule: a retired path word or a shared code refuses, before any R2 read', () => {
  it.each<[string, string, Record<string, string>, string]>([
    [
      'CATALOGUE_CODE is exactly the retired word "catalogue"',
      'https://catalogue.wear-run.com/catalogue',
      { CATALOGUE_CODE: 'catalogue' },
      `[apex] catalogue health: code starts with the retired path "catalogue"`,
    ],
    [
      'CATALOGUE_CODE starts with the retired word, e.g. "catalogue-2027"',
      'https://catalogue.wear-run.com/catalogue-2027',
      { CATALOGUE_CODE: 'catalogue-2027' },
      `[apex] catalogue health: code starts with the retired path "catalogue"`,
    ],
    [
      // 2026-09-16 (re-review, New Breakage): every existing prefix case used
      // "catalogue"; a regression that hard-coded that word at index.js's badPrefix
      // check would have stayed green. RETIRED_PATH_NAMES.find(...) is already generic,
      // so this passes today — it is the guard against that regression, not a fix.
      'PROFILE_CODE starts with its OWN retired word, e.g. "profile-2027"',
      'https://profile.wear-run.com/profile-2027',
      { PROFILE_CODE: 'profile-2027' },
      `[apex] profile health: code starts with the retired path "profile"`,
    ],
    [
      "PROFILE_CODE starts with the OTHER document's retired word too",
      'https://profile.wear-run.com/catalogue-oops',
      { PROFILE_CODE: 'catalogue-oops' },
      `[apex] profile health: code starts with the retired path "catalogue"`,
    ],
    [
      'CATALOGUE_CODE equals PROFILE_CODE',
      'https://catalogue.wear-run.com/zzzz-shared-code',
      { CATALOGUE_CODE: 'zzzz-shared-code', PROFILE_CODE: 'zzzz-shared-code' },
      `[apex] catalogue health: code equals profile's code`,
    ],
    [
      'the same shared code also refuses on the profile host',
      'https://profile.wear-run.com/zzzz-shared-code',
      { CATALOGUE_CODE: 'zzzz-shared-code', PROFILE_CODE: 'zzzz-shared-code' },
      `[apex] profile health: code equals catalogue's code`,
    ],
    [
      // 2026-09-17: the rule is about the DOCUMENT, so a second address changes nothing —
      // and that is worth pinning, because wear-run.com has no retired route of its own.
      'the retired-word rule holds on wear-run.com too',
      'https://catalogue.wear-run.com/catalogue-2027',
      { CATALOGUE_CODE: 'catalogue-2027' },
      `[apex] catalogue health: code starts with the retired path "catalogue"`,
    ],
    [
      'and so does the shared-code rule',
      'https://profile.wear-run.com/zzzz-shared-code',
      { CATALOGUE_CODE: 'zzzz-shared-code', PROFILE_CODE: 'zzzz-shared-code' },
      `[apex] profile health: code equals catalogue's code`,
    ],
  ])('%s → the not-active page, no R2 read', async (_label, url, env, logged) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const { res, calls } = await send(url, {}, { env })
      expect(res.status).toBe(404)
      expect(calls).toEqual([])
      // Silent on the link path since 30 Nov 2026; the health address names the reason.
      expect(log).not.toHaveBeenCalled()
      const health = await send(`${new URL(url).origin}/_health`, {}, { env })
      expect(health.res.status).toBe(503)
      expect(health.body).toBe('not ok\n')
      expect(log).toHaveBeenCalledWith(logged)
      // Never the secret's value — only the retired word or the other document's name.
      const loggedText = log.mock.calls.flat().join('\n')
      expect(loggedText).not.toContain('zzzz-shared-code')
      expect(loggedText).not.toContain('catalogue-2027')
      expect(loggedText).not.toContain('profile-2027')
      expect(loggedText).not.toContain('catalogue-oops')
    } finally {
      log.mockRestore()
    }
  })

  it('the control "zzzz-catalogue" — contains but does not START WITH the word — still opens', async () => {
    const { res, calls } = await send(
      'https://catalogue.wear-run.com/zzzz-catalogue',
      {},
      {
        env: { CATALOGUE_CODE: 'zzzz-catalogue' },
      },
    )
    expect(res.status).toBe(200)
    expect(calls).toEqual([{ key: 'documents/catalogue/manifest.json', ranged: false }])
  })
})

describe('the backup script still finds both PDFs', () => {
  it('exports FILES with the real R2 keys', () => {
    expect(Object.values(FILES).map((f) => f.key)).toEqual([
      'RUN PRODUCT CATALOUGE.pdf',
      'Company Profile.pdf',
    ])
  })
})

/**
 * The owner's words for each link must exist ONLY as Worker secrets. This proves the
 * Worker compares a request against `env[doc.secret]` and never against text written in
 * its source — which is how a real link's words would otherwise end up in this public
 * repository.
 */
describe("no link's words are ever written into the Worker", () => {
  const dir = join(import.meta.dirname, '..', '..', '..', 'infra', 'apex-404')
  const sources = readdirSync(dir)
    .filter((file) => file.endsWith('.js'))
    .map((file) => ({ file, text: readFileSync(join(dir, file), 'utf8') }))
  const literalCompare = /codesMatch\([^,)]+,\s*['"`]/

  it('compares a request only against the secret held in env', () => {
    const sites = sources
      .filter((s) => s.file !== 'codes.js')
      .flatMap((s) =>
        [...s.text.matchAll(/codesMatch\(([^)]*)\)/g)].map((m) => ({ file: s.file, args: m[1]! })),
      )
    expect(sites.length).toBeGreaterThan(0)
    for (const site of sites) {
      expect(site.args.split(',')[1]?.trim(), site.file).toBe('env[doc.secret]')
    }
  })

  it('passes no string literal to codesMatch anywhere (negative control included)', () => {
    for (const { file, text } of sources) {
      expect(literalCompare.test(text), file).toBe(false)
    }
    expect(literalCompare.test("codesMatch(code, 'zzzz-yyyy', equal)")).toBe(true)
  })
})

describe('visits: opening the page', () => {
  it('a GET from an iPhone is one person row, and the page itself is never cached', async () => {
    const visits = await visitsDatabase()
    const { res } = await send(
      catalogue(),
      { headers: PERSON },
      { objects: THREE_PAGES, env: visits.env, cf: CF, ctx: visits.ctx },
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const rows = await visits.rows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      day: '2026-09-15',
      document: 'catalogue',
      kind: 'person',
      first_at: '2026-09-15T10:00:00.000Z',
      last_at: '2026-09-15T10:00:00.000Z',
      minutes_active: 0,
      opens: 1,
      furthest_page: 1,
      pages_total: 3,
      downloads: 0,
      country: 'PK',
      region: 'Punjab',
      city: 'Lahore',
      timezone: 'Asia/Karachi',
      network: 'Example Network',
      device: 'phone',
      system: 'iOS',
      browser: 'Safari',
      language: 'en-GB',
      came_from: 'mail.google.com',
    })
    expect(rows[0]?.visitor).toMatch(/^[0-9a-f]{16}$/)
  })

  /**
   * A visit row is keyed on (day, document, visitor, kind) and carries no hostname, so the
   * same reader opening the document twice is one row with two opens, not two rows. (Owner
   * decision W4, 2026-09-17, counted the .help and .com addresses together this way; the
   * .help pair was retired 2026-12-01.)
   */
  it('two opens by the same reader are counted in one row', async () => {
    const visits = await visitsDatabase()
    for (let open = 0; open < 2; open++) {
      const { res } = await send(
        catalogue(),
        { headers: PERSON },
        { objects: THREE_PAGES, env: visits.env, cf: CF, ctx: visits.ctx },
      )
      expect(res.status).toBe(200)
    }
    const rows = await visits.rows()
    expect(rows).toHaveLength(1)
    // Only what this change is about: one row, one document, both opens counted. The
    // test above pins every other column of a row like this one.
    expect(rows[0]).toMatchObject({ document: 'catalogue', opens: 2 })
  })

  /**
   * ⚠️ THE TEST BELOW IS TRUE OF THIS CODE AND FALSE OF PRODUCTION, which is why this one
   * exists (2026-09-18). The Worker's logs showed Cloudflare hand the FIRST HEAD for an
   * address to the Worker as a GET — Workers Caching keeps one entry for GET and HEAD and
   * fills a miss with a GET — so a HEAD checker arrives here looking like this: a GET with
   * none of a browser's navigation headers. It must not become a person.
   */
  it("a HEAD that the cache turned into a GET is a robot, even with a browser's name", async () => {
    const visits = await visitsDatabase()
    const converted = {
      'user-agent': IPHONE_SAFARI,
      'cf-connecting-ip': '203.0.113.9',
      accept: '*/*',
    }
    const { res } = await send(
      catalogue(),
      { headers: converted },
      { objects: THREE_PAGES, env: visits.env, cf: CF, ctx: visits.ctx },
    )
    expect(res.status).toBe(200)
    expect(await visits.rows()).toEqual([
      expect.objectContaining({ kind: 'robot', browser: 'no browser signals' }),
    ])
  })

  it('a HEAD is not an open, and is never offered to the recorder', async () => {
    const visits = await visitsDatabase()
    const { res } = await send(
      catalogue(),
      { method: 'HEAD', headers: PERSON },
      { objects: THREE_PAGES, env: visits.env, ctx: visits.ctx },
    )
    expect(res.status).toBe(200)
    expect(visits.pending).toEqual([])
    expect(await visits.rows()).toEqual([])
  })

  it('a wrong code records nothing', async () => {
    const visits = await visitsDatabase()
    const { res } = await send(
      'https://catalogue.wear-run.com/zzzz-yyyy-xxxx-wwww-vvvv-uuut',
      { headers: PERSON },
      { env: visits.env, ctx: visits.ctx },
    )
    expect(res.status).toBe(404)
    expect(visits.pending).toEqual([])
    expect(await visits.rows()).toEqual([])
  })

  it('without a ctx no write is even attempted, although VISITS is bound', async () => {
    const VISITS = { prepare: vi.fn(), batch: vi.fn() }
    const { res } = await send(catalogue(), { headers: PERSON }, { env: { VISITS } })
    expect(res.status).toBe(200)
    expect(VISITS.prepare).not.toHaveBeenCalled()
    expect(VISITS.batch).not.toHaveBeenCalled()
  })
})

describe('visits: reading markers', () => {
  it('answers a transparent GIF, never cached, without touching R2, and records the page', async () => {
    const visits = await visitsDatabase()
    const { res, bytes, calls } = await send(
      catalogue('/seen/3'),
      { headers: PERSON },
      { env: visits.env, ctx: visits.ctx },
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/gif')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('cross-origin-resource-policy')).toBe('same-origin')
    expect(bytes).toEqual(TRANSPARENT_GIF)
    expect(bytes).toHaveLength(42)
    expect(calls).toEqual([])
    const rows = await visits.rows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'person', opens: 0, furthest_page: 3, downloads: 0 })
  })

  it.each(['/seen/0', '/seen/1000', '/seen/abc'])(
    '%s → the not-active page, no R2 read, nothing recorded',
    async (path) => {
      const visits = await visitsDatabase()
      const { res, body, calls } = await send(
        catalogue(path),
        { headers: PERSON },
        { env: visits.env, ctx: visits.ctx },
      )
      expect(res.status).toBe(404)
      expect(body).toContain(MESSAGE)
      expect(calls).toEqual([])
      expect(visits.pending).toEqual([])
    },
  )
})

describe('visits: the download stop', () => {
  it('counts a press and sends the browser on, with no R2 read and no code in any header', async () => {
    const visits = await visitsDatabase()
    const { res, body, calls } = await send(
      catalogue('/get'),
      { headers: PERSON },
      { env: visits.env, ctx: visits.ctx },
    )
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('download')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(body).toBe('')
    expect(calls).toEqual([])
    // A browser resolves the relative location against the stop's own address.
    expect(new URL('download', catalogue('/get')).href).toBe(catalogue('/download'))
    const rows = await visits.rows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'person', opens: 0, furthest_page: 0, downloads: 1 })
  })

  it('refuses a speculative prefetch and counts nothing', async () => {
    const visits = await visitsDatabase()
    const { res, calls } = await send(
      catalogue('/get'),
      { headers: { ...PERSON, 'sec-purpose': 'prefetch' } },
      { env: visits.env, ctx: visits.ctx },
    )
    expect(res.status).toBe(503)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(calls).toEqual([])
    expect(visits.pending).toEqual([])
    expect(await visits.rows()).toEqual([])
  })
})

describe('visits: the retired addresses', () => {
  it.each([
    ['https://wear-run.help/catalogue', 'catalogue'],
    ['https://www.wear-run.help/profile', 'profile'],
  ])(
    'a person at %s is one old-link try for the %s, and the 410 is unchanged',
    async (url, document) => {
      const visits = await visitsDatabase()
      const { res, body, calls } = await send(
        url,
        { headers: PERSON },
        { env: visits.env, ctx: visits.ctx },
      )
      expect(res.status).toBe(410)
      expect(body).toContain(MESSAGE)
      expect(calls).toEqual([])
      const rows = await visits.rows()
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        document,
        kind: 'old-link',
        opens: 1,
        furthest_page: 0,
        pages_total: 0,
        downloads: 0,
      })
    },
  )

  it.each<[string, Record<string, string>]>([
    ['asks not to be tracked (Sec-GPC: 1)', { ...PERSON, 'sec-gpc': '1' }],
    ['comes from curl', { ...PERSON, 'user-agent': 'curl/8.7.1' }],
  ])('a GET that %s is not recorded', async (_label, headers) => {
    const visits = await visitsDatabase()
    const { res } = await send(
      'https://wear-run.help/catalogue',
      { headers },
      { env: visits.env, ctx: visits.ctx },
    )
    expect(res.status).toBe(410)
    expect(await visits.rows()).toEqual([])
  })

  it('a HEAD is never offered to the recorder', async () => {
    const visits = await visitsDatabase()
    const { res } = await send(
      'https://wear-run.help/catalogue',
      { method: 'HEAD', headers: PERSON },
      { env: visits.env, ctx: visits.ctx },
    )
    expect(res.status).toBe(410)
    expect(visits.pending).toEqual([])
    expect(await visits.rows()).toEqual([])
  })
})

describe('visits: who is counted', () => {
  it('Sec-GPC: 1 on the page is a private visit that keeps nothing about the visitor', async () => {
    const visits = await visitsDatabase()
    await send(
      catalogue(),
      { headers: { ...PERSON, 'sec-gpc': '1' } },
      { objects: THREE_PAGES, env: visits.env, cf: CF, ctx: visits.ctx },
    )
    const rows = await visits.rows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      kind: 'private',
      visitor: '',
      opens: 1,
      country: '',
      region: '',
      city: '',
      timezone: '',
      network: '',
      device: '',
      system: '',
      browser: '',
      language: '',
      came_from: '',
    })
  })

  it("WhatsApp's link-preview fetcher is a link preview, named as such", async () => {
    const visits = await visitsDatabase()
    await send(
      catalogue(),
      { headers: { 'user-agent': WHATSAPP } },
      { objects: THREE_PAGES, env: visits.env, ctx: visits.ctx },
    )
    const rows = await visits.rows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      kind: 'link-preview',
      browser: 'WhatsApp',
      device: 'unknown',
      opens: 1,
    })
  })
})

describe('visits: a failing database changes nothing a visitor receives', () => {
  it('same status, headers and bytes as with no database, and no log line', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const pending: Promise<unknown>[] = []
      const ctx: Ctx = {
        waitUntil: (promise) => {
          pending.push(promise)
        },
      }
      const failing = {
        prepare: () => {
          throw new Error('D1_ERROR: no such table: document_visits')
        },
        batch: async () => [],
      }
      const init = { headers: PERSON }
      const plain = await send(catalogue(), init, { objects: THREE_PAGES, cf: CF, ctx })
      const broken = await send(catalogue(), init, {
        objects: THREE_PAGES,
        env: { VISITS: failing },
        cf: CF,
        ctx,
      })
      await Promise.all(pending)
      expect(broken.res.status).toBe(plain.res.status)
      expect([...broken.res.headers]).toEqual([...plain.res.headers])
      expect(broken.bytes).toEqual(plain.bytes)
      // One write was attempted — the plain request has no database to try — and it failed.
      expect(pending).toHaveLength(1)
      // Silent since 30 Nov 2026: this write runs inside a link visit (health.js says why).
      expect(log).not.toHaveBeenCalled()
    } finally {
      log.mockRestore()
    }
  })
})

describe('the health address (audit INF-02, 30 Nov 2026)', () => {
  const health = (host = 'catalogue.wear-run.com') => `https://${host}/_health`

  it.each(['catalogue.wear-run.com', 'profile.wear-run.com'])(
    '%s/_health: 200 "ok", no-store, no code, and it read its own PDF and manifest',
    async (host) => {
      const { res, body, calls } = await send(health(host))
      expect(res.status).toBe(200)
      expect(body).toBe('ok\n')
      expect(res.headers.get('cache-control')).toBe('no-store')
      const doc = host.startsWith('catalogue.') ? 'catalogue' : 'profile'
      const pdf = doc === 'catalogue' ? 'RUN PRODUCT CATALOUGE.pdf' : 'Company Profile.pdf'
      expect(calls.map((c) => c.key).sort()).toEqual([`documents/${doc}/manifest.json`, pdf].sort())
    },
  )

  it('HEAD, as UptimeRobot sends it: same status, no body', async () => {
    const { res, body } = await send(health(), { method: 'HEAD' })
    expect(res.status).toBe(200)
    expect(body).toBe('')
  })

  it('any other method → 405', async () => {
    const { res, calls } = await send(health(), { method: 'POST' })
    expect(res.status).toBe(405)
    expect(calls).toEqual([])
  })

  it.each<[string, { objects?: Record<string, string>; env?: Record<string, unknown> }, string]>([
    [
      'the PDF missing from R2',
      { objects: { ...OBJECTS, 'RUN PRODUCT CATALOUGE.pdf': undefined as never } },
      'PDF missing from R2',
    ],
    ['the code not set', { env: { CATALOGUE_CODE: '' } }, 'code is not set'],
    [
      'the visit table unreadable',
      {
        env: {
          VISITS: {
            prepare: () => ({
              all: async () => {
                throw new Error('D1_ERROR: no such table: document_visits')
              },
            }),
          },
        },
      },
      'visit table unreadable: Error',
    ],
  ])(
    '%s → 503 "not ok", and the reason is logged on this code-free address',
    async (_l, over, why) => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      try {
        const { res, body } = await send(health(), {}, over)
        expect(res.status).toBe(503)
        expect(body).toBe('not ok\n')
        expect(log).toHaveBeenCalledWith(`[apex] catalogue health: ${why}`)
      } finally {
        log.mockRestore()
      }
    },
  )

  it('a readable visit table is healthy', async () => {
    const VISITS = { prepare: () => ({ all: async () => ({ results: [] }) }) }
    const { res } = await send(health(), {}, { env: { VISITS } })
    expect(res.status).toBe(200)
  })

  it('/_health with a query is not the health address: a silent 404, R2 untouched', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      // Even when unhealthy, so a query would otherwise have been logged with the URL.
      const { res, calls } = await send(`${health()}?x=${CATALOGUE_CODE}`, {}, { objects: {} })
      expect(res.status).toBe(404)
      expect(calls).toEqual([])
      expect(log).not.toHaveBeenCalled()
    } finally {
      log.mockRestore()
    }
  })

  it('a wrong code still answers 404 next to it', async () => {
    const { res, calls } = await send('https://catalogue.wear-run.com/not-the-code')
    expect(res.status).toBe(404)
    expect(calls).toEqual([])
  })
})

describe('the guess limit (audit INF-12, 30 Nov 2026)', () => {
  /** A limiter stub with a fixed budget per key, like the binding's per-location counter. */
  function limiter(budget: number) {
    const spent = new Map<string, number>()
    const asked: { key: string; delta: number }[] = []
    return {
      asked,
      binding: {
        limit: async ({ key, delta = 1 }: { key: string; delta?: number }) => {
          asked.push({ key, delta })
          const total = (spent.get(key) ?? 0) + delta
          spent.set(key, total)
          return { success: total <= budget }
        },
      },
    }
  }
  const FROM = { headers: { 'cf-connecting-ip': '198.51.100.7' } }

  it('a miss weighs GUESS_MISS_WEIGHT and a match weighs 1, keyed on the visitor address', async () => {
    const { asked, binding } = limiter(300)
    await send('https://catalogue.wear-run.com/not-the-code', FROM, {
      env: { GUESS_LIMIT: binding },
    })
    await send(catalogue(), FROM, { env: { GUESS_LIMIT: binding } })
    expect(asked).toEqual([
      { key: 'visitor:198.51.100.7', delta: GUESS_MISS_WEIGHT },
      { key: 'visitor:198.51.100.7', delta: 1 },
    ])
  })

  it('past the limit, a wrong AND a right code both get 429 — a right guess teaches nothing', async () => {
    const { binding } = limiter(300)
    const env = { GUESS_LIMIT: binding }
    const misses = 300 / GUESS_MISS_WEIGHT
    for (let i = 0; i < misses; i += 1) {
      const { res } = await send(`https://catalogue.wear-run.com/guess-${i}`, FROM, { env })
      expect(res.status).toBe(404)
    }
    const wrong = await send('https://catalogue.wear-run.com/guess-x', FROM, { env })
    const right = await send(catalogue(), FROM, { env })
    for (const { res, body, calls } of [wrong, right]) {
      expect(res.status).toBe(429)
      expect(res.headers.get('retry-after')).toBe(String(GUESS_WINDOW_SECONDS))
      expect(res.headers.get('cache-control')).toBe('no-store')
      expect(body).toBe(wrong.body)
      expect(calls).toEqual([])
    }
  })

  it('another visitor address is not affected', async () => {
    const { binding } = limiter(0)
    const blocked = await send(catalogue(), FROM, { env: { GUESS_LIMIT: binding } })
    expect(blocked.res.status).toBe(429)
    const { binding: fresh } = limiter(300)
    const other = { headers: { 'cf-connecting-ip': '203.0.113.9' } }
    const { res } = await send(catalogue(), other, { env: { GUESS_LIMIT: fresh } })
    expect(res.status).toBe(200)
  })

  it('a reader opening a page, 60 markers and the download stays under the limit', async () => {
    const { binding } = limiter(300)
    const env = { GUESS_LIMIT: binding }
    expect((await send(catalogue(), FROM, { env })).res.status).toBe(200)
    for (let page = 1; page <= 60; page += 1) {
      expect((await send(catalogue(`/seen/${page}`), FROM, { env })).res.status).toBe(200)
    }
    expect((await send(catalogue('/get'), FROM, { env })).res.status).toBe(302)
  })

  it('three readers behind one office address, each with pictures and a favicon, stay under it', async () => {
    const { asked, binding } = limiter(300)
    const env = { GUESS_LIMIT: binding }
    for (let reader = 0; reader < 3; reader += 1) {
      expect((await send(catalogue(), FROM, { env })).res.status).toBe(200)
      // The browser's own requests: never code-shaped, so never charged (spec review, 30 Nov).
      for (const own of [
        '/favicon.ico',
        '/apple-touch-icon.png',
        '/apple-touch-icon-precomposed.png',
      ]) {
        expect((await send(`https://catalogue.wear-run.com${own}`, FROM, { env })).res.status).toBe(
          404,
        )
      }
      for (let i = 0; i < 20; i += 1) {
        const picture = catalogue(`/p/${CATALOGUE_VERSION}/p001a-1600.webp`)
        expect((await send(picture, FROM, { env })).res.status).toBe(200)
      }
      for (let page = 1; page <= 30; page += 1) {
        expect((await send(catalogue(`/seen/${page}`), FROM, { env })).res.status).toBe(200)
      }
    }
    // Only code-shaped requests were charged, each at 1: 3 × (1 + 20 + 30).
    expect(asked.every((a) => a.delta === 1)).toBe(true)
    expect(asked).toHaveLength(153)
  })

  it('negative control: a code-shaped wrong guess IS charged at the miss weight', async () => {
    const { asked, binding } = limiter(300)
    await send('https://catalogue.wear-run.com/favicon', FROM, { env: { GUESS_LIMIT: binding } })
    expect(asked).toEqual([{ key: 'visitor:198.51.100.7', delta: GUESS_MISS_WEIGHT }])
  })

  it('fails open: a binding that throws, or none, still opens a right code', async () => {
    const throwing = {
      limit: async () => {
        throw new Error('rate limiter unavailable')
      },
    }
    expect((await send(catalogue(), FROM, { env: { GUESS_LIMIT: throwing } })).res.status).toBe(200)
    expect((await send(catalogue(), FROM)).res.status).toBe(200)
  })
})

describe('the STRICT guess count behind the binding (owner, 30 Nov 2026)', () => {
  /** A real GuessCounter per name, over in-memory storage, as the Durable Object namespace hands out. */
  function counters() {
    const names: string[] = []
    const charges: number[] = []
    const objects = new Map<string, GuessCounter>()
    const namespace = {
      getByName: (name: string) => {
        names.push(name)
        if (!objects.has(name)) {
          const data = new Map<string, unknown>()
          const storage = {
            get: async (k: string) => structuredClone(data.get(k)),
            put: async (k: string, v: unknown) => void data.set(k, structuredClone(v)),
            setAlarm: async () => undefined,
            deleteAll: async () => data.clear(),
          }
          objects.set(name, new GuessCounter({ storage } as never))
        }
        const object = objects.get(name)!
        return {
          fetch: (url: string, init?: RequestInit) => {
            charges.push(Number(new URL(url).searchParams.get('w')))
            return object.fetch(new Request(url, init))
          },
        }
      },
    }
    return { names, charges, namespace }
  }
  /** The binding as MEASURED live: it lets every request through (the worst case of its lag). */
  const leaky = { limit: async () => ({ success: true }) }
  const FROM = { headers: { 'cf-connecting-ip': '198.51.100.7' } }

  it('the 16th wrong code in a minute is refused even when the binding lets it through', async () => {
    const { namespace } = counters()
    const env = { GUESS_LIMIT: leaky, GUESS_COUNTER: namespace }
    const statuses: number[] = []
    for (let i = 0; i < 16; i += 1) {
      statuses.push(
        (await send(`https://catalogue.wear-run.com/guess-${i}`, FROM, { env })).res.status,
      )
    }
    expect(statuses.slice(0, 15)).toEqual(Array(15).fill(404))
    expect(statuses[15]).toBe(429)
    // And a right code from the same address learns nothing: 429 too, R2 untouched.
    const right = await send(catalogue(), FROM, { env })
    expect(right.res.status).toBe(429)
    expect(right.calls).toEqual([])
  })

  it('counts per visitor, under a hashed name: never the address itself', async () => {
    const { names, namespace } = counters()
    const env = { GUESS_LIMIT: leaky, GUESS_COUNTER: namespace }
    for (let i = 0; i < 16; i += 1)
      await send(`https://catalogue.wear-run.com/g-${i}`, FROM, { env })
    const other = { headers: { 'cf-connecting-ip': '203.0.113.9' } }
    expect((await send(catalogue(), other, { env })).res.status).toBe(200)
    expect(new Set(names).size).toBe(2)
    for (const name of names) {
      expect(name).toMatch(/^[0-9a-f]{64}$/)
      expect(name).not.toContain('198.51.100.7')
    }
  })

  it('three readers on one address, with pictures and markers, are never refused', async () => {
    const { charges, namespace } = counters()
    const env = { GUESS_LIMIT: leaky, GUESS_COUNTER: namespace }
    for (let reader = 0; reader < 3; reader += 1) {
      expect((await send(catalogue(), FROM, { env })).res.status).toBe(200)
      for (let i = 0; i < 20; i += 1) {
        const picture = catalogue(`/p/${CATALOGUE_VERSION}/p001a-1600.webp`)
        expect((await send(picture, FROM, { env })).res.status).toBe(200)
      }
      for (let page = 1; page <= 68; page += 1) {
        expect((await send(catalogue(`/seen/${page}`), FROM, { env })).res.status).toBe(200)
      }
    }
    // Reading only LOOKS (weight 0): the 68-page catalogue, read three times, spent nothing.
    expect(charges.length).toBeGreaterThan(250)
    expect(charges.every((w) => w === 0)).toBe(true)
  })

  it('the name is keyed with the link secrets and the day: not a plain hash, and new each day', async () => {
    const env = { CATALOGUE_CODE, PROFILE_CODE }
    const day1 = await visitorName(env as never, '198.51.100.7', new Date('2026-12-01T10:00:00Z'))
    const sameDay = await visitorName(
      env as never,
      '198.51.100.7',
      new Date('2026-12-01T23:59:00Z'),
    )
    const day2 = await visitorName(env as never, '198.51.100.7', new Date('2026-12-02T00:00:00Z'))
    const otherKey = await visitorName(
      { CATALOGUE_CODE: 'other-words', PROFILE_CODE } as never,
      '198.51.100.7',
      new Date('2026-12-01T10:00:00Z'),
    )
    const { createHash } = await import('node:crypto')
    const plain = createHash('sha256').update('apex-guess:198.51.100.7').digest('hex')
    expect(day1).toMatch(/^[0-9a-f]{64}$/)
    expect(day1).toBe(sameDay)
    expect(day2).not.toBe(day1)
    expect(otherKey).not.toBe(day1)
    expect(day1).not.toBe(plain)
  })

  it('with a counter, the binding is never asked on a link path: a refusing binding blocks no reader', async () => {
    const { namespace } = counters()
    let asked = 0
    const refusing = {
      limit: async () => {
        asked += 1
        return { success: false }
      },
    }
    const env = { GUESS_LIMIT: refusing, GUESS_COUNTER: namespace }
    expect((await send(catalogue(), FROM, { env })).res.status).toBe(200)
    expect(
      (await send(catalogue(`/p/${CATALOGUE_VERSION}/p001a-1600.webp`), FROM, { env })).res.status,
    ).toBe(200)
    expect((await send(catalogue('/seen/1'), FROM, { env })).res.status).toBe(200)
    expect(asked).toBe(0)
  })

  it('control: WITHOUT a counter the same refusing binding does refuse (the fallback)', async () => {
    const refusing = { limit: async () => ({ success: false }) }
    expect((await send(catalogue(), FROM, { env: { GUESS_LIMIT: refusing } })).res.status).toBe(429)
  })

  it('the health address never reaches the strict count', async () => {
    const { names, namespace } = counters()
    await send('https://catalogue.wear-run.com/_health', FROM, {
      env: { GUESS_LIMIT: leaky, GUESS_COUNTER: namespace },
    })
    expect(names).toEqual([])
  })

  it('IPv6: every address in one /64 shares ONE count (commit security review, 30 Nov)', async () => {
    const { names, namespace } = counters()
    const env = { GUESS_LIMIT: leaky, GUESS_COUNTER: namespace }
    const statuses: number[] = []
    for (let i = 0; i < 16; i += 1) {
      const from = {
        headers: { 'cf-connecting-ip': `2001:db8:1:2:${(i + 1).toString(16)}::${i + 7}` },
      }
      statuses.push(
        (await send(`https://catalogue.wear-run.com/v6-${i}`, from, { env })).res.status,
      )
    }
    expect(statuses[15]).toBe(429)
    expect(new Set(names).size).toBe(1)
  })

  it.each([
    ['2001:db8:1:2:3:4:5:6', '2001:0db8:0001:0002::/64'],
    ['2001:DB8:1:2::9', '2001:0db8:0001:0002::/64'],
    ['2001:db8::1', '2001:0db8:0000:0000::/64'],
    ['::1', '0000:0000:0000:0000::/64'],
    ['198.51.100.7', '198.51.100.7'],
    ['::ffff:198.51.100.7', '::ffff:198.51.100.7'],
    ['not-an-address', 'not-an-address'],
    ['1:2:3:4:5:6:7:8:9', '1:2:3:4:5:6:7:8:9'],
  ])('visitorKey(%s) → %s', (address, key) => {
    expect(visitorKey(address)).toBe(key)
  })

  it('fails open: a counter that throws still opens a right code', async () => {
    const broken = {
      getByName: () => ({
        fetch: async () => {
          throw new Error('Durable Object unavailable')
        },
      }),
    }
    const env = { GUESS_LIMIT: leaky, GUESS_COUNTER: broken }
    expect((await send(catalogue(), FROM, { env })).res.status).toBe(200)
  })
})

describe('an uncaught error is answered, never thrown (30 Nov 2026)', () => {
  it('the deployed entry turns any thrown error into a silent 503', async () => {
    const env = {
      CATALOGUE_CODE,
      PROFILE_CODE,
      ASSETS: {
        get: async () => {
          throw new Error('R2 unreachable')
        },
      },
    }
    const url = catalogue()
    const res = await capturingLogs(url, () =>
      apexWorker.fetch(new Request(url), env as never, { waitUntil: () => undefined } as never),
    )
    expect(res.status).toBe(503)
    expect(res.headers.get('cache-control')).toBe('no-store')
  })
})

describe('per-isolate manifest cache', () => {
  const makeHandler = (options?: { ttlMs?: number; now?: () => number }) =>
    createHandler({
      timingSafeEqual: (a, b) => nodeTimingSafeEqual(a, b),
      loadManifest: createManifestLoader(options),
    })

  it('defaults to a 30-second TTL and caches manifests on the default createHandler()', async () => {
    expect(MANIFEST_CACHE_TTL_MS).toBe(30_000)
    const defaultHandler = createHandler({
      timingSafeEqual: (a, b) => nodeTimingSafeEqual(a, b),
    })
    const first = await send(catalogue(), {}, { handler: defaultHandler })
    const second = await send(catalogue(), {}, { handler: defaultHandler })
    expect(first.res.status).toBe(200)
    expect(second.res.status).toBe(200)
    expect(first.calls).toEqual([{ key: 'documents/catalogue/manifest.json', ranged: false }])
    expect(second.calls).toEqual([])
  })

  it('turns 1 page + 100 cold pictures from 101 manifest R2 reads into 1 read and 1 validation', async () => {
    const pages = Array.from({ length: 50 }, (_, index) => {
      const number = index + 1
      const stem = `p${String(number).padStart(3, '0')}`
      return { number, parts: [part(`${stem}a`), part(`${stem}b`)] }
    })
    const picturePaths: string[] = []
    const burstObjects: Record<string, string> = {
      ...OBJECTS,
      'documents/catalogue/manifest.json': JSON.stringify({
        schema: 1,
        document: 'catalogue',
        version: CATALOGUE_VERSION,
        widths: [800, 1600, 2400],
        pdf: {
          key: 'RUN PRODUCT CATALOUGE.pdf',
          bytes: 54_336_461,
          md5: 'e8698731ac2348595c3268dfd6d466c6',
        },
        pages,
      }),
    }
    for (const page of pages) {
      for (const p of page.parts) {
        const fileName = `${p.id}-1600.webp`
        picturePaths.push(`/p/${CATALOGUE_VERSION}/${fileName}`)
        burstObjects[`documents/catalogue/${CATALOGUE_VERSION}/${fileName}`] = `webp:${p.id}`
      }
    }
    expect(picturePaths).toHaveLength(100)

    const validateSpy = vi.spyOn(manifestModule, 'validateManifest')
    try {
      // Baseline: uncached handler performs 101 manifest R2 GETs and 101 validations.
      let baselineManifestReads = 0
      const baselinePage = await send(catalogue(), {}, { objects: burstObjects })
      expect(baselinePage.res.status).toBe(200)
      baselineManifestReads += baselinePage.calls.filter(
        (c) => c.key === 'documents/catalogue/manifest.json',
      ).length
      for (const path of picturePaths) {
        const pic = await send(catalogue(path), {}, { objects: burstObjects })
        expect(pic.res.status).toBe(200)
        baselineManifestReads += pic.calls.filter(
          (c) => c.key === 'documents/catalogue/manifest.json',
        ).length
      }
      expect(baselineManifestReads).toBe(101)
      expect(validateSpy).toHaveBeenCalledTimes(101)

      // Cached handler: 1 manifest R2 GET and 1 validation for the entire 101-request burst.
      validateSpy.mockClear()
      let clock = 1_000
      const cachedHandler = makeHandler({ ttlMs: MANIFEST_CACHE_TTL_MS, now: () => clock })
      let cachedManifestReads = 0
      let cachedPictureReads = 0

      const pageRes = await send(catalogue(), {}, { objects: burstObjects, handler: cachedHandler })
      expect(pageRes.res.status).toBe(200)
      expect(pageRes.res.headers.get('cache-control')).toBe(CACHE_CONTROL.page)
      cachedManifestReads += pageRes.calls.filter(
        (c) => c.key === 'documents/catalogue/manifest.json',
      ).length

      for (const path of picturePaths) {
        clock += 50
        const pic = await send(
          catalogue(path),
          {},
          { objects: burstObjects, handler: cachedHandler },
        )
        expect(pic.res.status).toBe(200)
        expect(pic.res.headers.get('cache-control')).toBe(CACHE_CONTROL.picture)
        cachedManifestReads += pic.calls.filter(
          (c) => c.key === 'documents/catalogue/manifest.json',
        ).length
        cachedPictureReads += pic.calls.filter(
          (c) => c.key !== 'documents/catalogue/manifest.json',
        ).length
      }

      expect(cachedManifestReads).toBe(1)
      expect(cachedPictureReads).toBe(100)
      expect(validateSpy).toHaveBeenCalledTimes(1)
    } finally {
      validateSpy.mockRestore()
    }
  })

  it('caches per document manifestKey and expires at the exact TTL boundary', async () => {
    let clock = 10_000
    const cachedHandler = makeHandler({ ttlMs: 30_000, now: () => clock })

    const cat1 = await send(catalogue(), {}, { handler: cachedHandler })
    const prof1 = await send(profile(), {}, { handler: cachedHandler })
    expect(cat1.calls).toEqual([{ key: 'documents/catalogue/manifest.json', ranged: false }])
    expect(prof1.calls).toEqual([{ key: 'documents/profile/manifest.json', ranged: false }])

    // Just before expiry: both hit cache.
    clock = 39_999
    const cat2 = await send(catalogue(), {}, { handler: cachedHandler })
    const prof2 = await send(profile(), {}, { handler: cachedHandler })
    expect(cat2.res.status).toBe(200)
    expect(prof2.res.status).toBe(200)
    expect(cat2.calls).toEqual([])
    expect(prof2.calls).toEqual([])

    // At exact expiry boundary (now === expiresAt): re-reads R2 and picks up updated version.
    clock = 40_000
    const nextVersion = '20261212-e8698731'
    const updatedObjects = {
      ...OBJECTS,
      'documents/catalogue/manifest.json': JSON.stringify({
        schema: 1,
        document: 'catalogue',
        version: nextVersion,
        widths: [800, 1600, 2400],
        pdf: {
          key: 'RUN PRODUCT CATALOUGE.pdf',
          bytes: 54_336_461,
          md5: 'e8698731ac2348595c3268dfd6d466c6',
        },
        pages: [{ number: 1, parts: [part('p001a'), part('p001b')] }],
      }),
    }
    const cat3 = await send(catalogue(), {}, { objects: updatedObjects, handler: cachedHandler })
    expect(cat3.res.status).toBe(200)
    expect(cat3.body).toContain(`/${CATALOGUE_CODE}/p/${nextVersion}/p001a-1600.webp`)
    expect(cat3.calls).toEqual([{ key: 'documents/catalogue/manifest.json', ranged: false }])

    // Zero TTL disables caching completely.
    const zeroTtlHandler = makeHandler({ ttlMs: 0, now: () => 10_000 })
    const first = await send(catalogue(), {}, { handler: zeroTtlHandler })
    const second = await send(catalogue(), {}, { handler: zeroTtlHandler })
    expect(first.calls).toEqual([{ key: 'documents/catalogue/manifest.json', ranged: false }])
    expect(second.calls).toEqual([{ key: 'documents/catalogue/manifest.json', ranged: false }])
  })

  it.each<[string, Record<string, string>]>([
    ['missing manifest', {}],
    ['invalid JSON manifest', { 'documents/catalogue/manifest.json': '{' }],
    [
      'rejected manifest',
      { 'documents/catalogue/manifest.json': OBJECTS['documents/profile/manifest.json']! },
    ],
  ])('never caches a null result (%s)', async (_label, brokenObjects) => {
    const clock = 1_000
    const cachedHandler = makeHandler({ ttlMs: 30_000, now: () => clock })

    const failed = await send(catalogue(), {}, { objects: brokenObjects, handler: cachedHandler })
    expect(failed.res.status).toBe(503)
    expect(failed.res.headers.get('cache-control')).toBe('no-store')
    expect(failed.calls).toEqual([{ key: 'documents/catalogue/manifest.json', ranged: false }])

    // Immediately after, with R2 restored and the clock unchanged, it must re-read and succeed.
    const recovered = await send(catalogue(), {}, { objects: OBJECTS, handler: cachedHandler })
    expect(recovered.res.status).toBe(200)
    expect(recovered.calls).toEqual([{ key: 'documents/catalogue/manifest.json', ranged: false }])
  })

  it('never caches a thrown R2 error', async () => {
    const clock = 1_000
    const cachedHandler = makeHandler({ ttlMs: 30_000, now: () => clock })
    const throwingEnv = {
      CATALOGUE_CODE,
      PROFILE_CODE,
      ASSETS: {
        get: async () => {
          throw new Error('R2 timeout')
        },
      },
    }
    await expect(
      capturingLogs(catalogue(), () =>
        cachedHandler(new Request(catalogue()), throwingEnv as never),
      ),
    ).rejects.toThrow('R2 timeout')

    // Next request at the same timestamp retries R2 and succeeds.
    const recovered = await send(catalogue(), {}, { handler: cachedHandler })
    expect(recovered.res.status).toBe(200)
    expect(recovered.calls).toEqual([{ key: 'documents/catalogue/manifest.json', ranged: false }])
  })

  it('/_health always reads live R2 state even when the isolate cache is warm', async () => {
    const clock = 1_000
    const cachedHandler = makeHandler({ ttlMs: 30_000, now: () => clock })

    const warm = await send(catalogue(), {}, { handler: cachedHandler })
    expect(warm.res.status).toBe(200)
    expect(warm.calls).toEqual([{ key: 'documents/catalogue/manifest.json', ranged: false }])

    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const health = await send(
        'https://catalogue.wear-run.com/_health',
        {},
        { objects: {}, handler: cachedHandler },
      )
      expect(health.res.status).toBe(503)
      expect(health.body).toBe('not ok\n')
      expect(health.calls.map((c) => c.key)).toContain('documents/catalogue/manifest.json')
      expect(log).toHaveBeenCalledWith('[apex] catalogue health: manifest is missing from R2')
    } finally {
      log.mockRestore()
    }
  })

  it('never touches R2 on 404 or 429 refusals, whether cold or warm', async () => {
    const cachedHandler = makeHandler({ ttlMs: 30_000, now: () => 1_000 })
    const refusing = { limit: async () => ({ success: false }) }

    // Cold refusals.
    const wrongCode = await send(
      'https://catalogue.wear-run.com/zzzz-yyyy-xxxx-wwww-vvvv-uuut',
      {},
      { handler: cachedHandler },
    )
    expect(wrongCode.res.status).toBe(404)
    expect(wrongCode.calls).toEqual([])

    const rateLimitedCold = await send(
      catalogue(),
      { headers: { 'cf-connecting-ip': '198.51.100.7' } },
      { env: { GUESS_LIMIT: refusing }, handler: cachedHandler },
    )
    expect(rateLimitedCold.res.status).toBe(429)
    expect(rateLimitedCold.calls).toEqual([])

    // Warm the cache, then verify 404 and 429 still refuse without touching R2.
    expect((await send(catalogue(), {}, { handler: cachedHandler })).res.status).toBe(200)

    const wrongCodeWarm = await send(
      'https://catalogue.wear-run.com/zzzz-yyyy-xxxx-wwww-vvvv-uuut',
      {},
      { handler: cachedHandler },
    )
    expect(wrongCodeWarm.res.status).toBe(404)
    expect(wrongCodeWarm.calls).toEqual([])

    const rateLimitedWarm = await send(
      catalogue(),
      { headers: { 'cf-connecting-ip': '198.51.100.7' } },
      { env: { GUESS_LIMIT: refusing }, handler: cachedHandler },
    )
    expect(rateLimitedWarm.res.status).toBe(429)
    expect(rateLimitedWarm.calls).toEqual([])
  })
})

describe('every response', () => {
  it('no console line is written while serving anything but the health address', () => {
    // The instrument works: the health tests above logged through it.
    expect(logged.some((line) => new URL(line.url).pathname === '/_health')).toBe(true)
    for (const line of logged) {
      expect(new URL(line.url).pathname, line.text).toBe('/_health')
      expect(line.text).not.toContain(CATALOGUE_CODE)
      expect(line.text).not.toContain(PROFILE_CODE)
    }
  })

  it('asks not to be indexed, not to pass on the address, and not to be sniffed', () => {
    expect(captured.length).toBeGreaterThan(30)
    // The visit routes are inside this scan, not beside it.
    expect(captured.some((r) => r.url.includes('/seen/') && r.status === 200)).toBe(true)
    expect(captured.some((r) => r.url.endsWith('/get') && r.status === 302)).toBe(true)
    for (const response of captured) {
      const headers = new Map(response.headers)
      expect(headers.get('x-robots-tag'), response.url).toBe('noindex, nofollow')
      expect(headers.get('referrer-policy'), response.url).toBe('no-referrer')
      expect(headers.get('x-content-type-options'), response.url).toBe('nosniff')
      // 2026-09-18: the two headers securityheaders.com and internet.nl found missing on
      // these hosts. The value is the site's own, byte for byte.
      expect(headers.get('x-frame-options'), response.url).toBe('DENY')
      expect(headers.get('permissions-policy'), response.url).toBe(
        'accelerometer=(), camera=(), geolocation=(), gyroscope=(), microphone=(), payment=(), usb=()',
      )
    }
  })

  it('never carries a code — except the links inside a page that code opened', () => {
    for (const response of captured) {
      const headerText = response.headers.map(([k, v]) => `${k}: ${v}`).join('\n')
      expect(headerText, response.url).not.toContain(CATALOGUE_CODE)
      expect(headerText, response.url).not.toContain(PROFILE_CODE)
      const openedPage =
        response.status === 200 &&
        response.headers.some(([k, v]) => k === 'content-type' && v.startsWith('text/html'))
      if (!openedPage) {
        expect(response.body, response.url).not.toContain(CATALOGUE_CODE)
        expect(response.body, response.url).not.toContain(PROFILE_CODE)
      } else {
        const other = response.url.includes('catalogue.') ? PROFILE_CODE : CATALOGUE_CODE
        expect(response.body, response.url).not.toContain(other)
      }
    }
  })

  it('and no visit row this file stored ever holds a code', () => {
    expect(stored.length).toBeGreaterThan(5)
    for (const row of stored) {
      const text = Object.values(row).join('\n')
      expect(text).not.toContain(CATALOGUE_CODE)
      expect(text).not.toContain(PROFILE_CODE)
    }
  })
})

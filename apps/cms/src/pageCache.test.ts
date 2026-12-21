import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HTML_LIMITED_BOTS } from '../htmlLimitedBots.mjs'
import {
  forgetKvMemo,
  memoKvGet,
  BROWSER_CACHE_CONTROL,
  CONTENT_VERSION_KEY,
  drawingToKeep,
  KEPT_CACHE_CONTROL,
  KEPT_FILES,
  KEPT_RENDER_HEADERS,
  KEPT_TAGS,
  keepableFile,
  keepablePage,
  keepablePageRequest,
  keptFileRequest,
  keptHeaders,
  keptRenderRequest,
  keptBuild,
  keptRenders,
  keptStoreKey,
  keptStoreKeys,
  PAGE_CACHE_SECONDS,
  PER_DEPLOY,
  pageCacheKey,
  pageCacheTiming,
  SITE_HOST,
  servedHeaders,
  sharedCacheKey,
  spoilKeptRender,
  STALE_SECONDS,
  STORE_BUILD_KEY,
  STORE_MODE_KEY,
  storeAnswerLog,
  storeLookupRequest,
  storeState,
  unkeptHeaders,
  VERSION_CACHE_SECONDS,
  VERSIONED_MODE,
  wholeFile,
  wholePage,
  withoutTracking,
} from '../pageCache.mjs'
import { COPY_KEY_HEADER } from '../pageCopy.mjs'
import { PUBLIC_PAGE_CSP } from '../publicViewerHeaders.mjs'
import { fromSharedStore } from '../siteEdge.mjs'
import { hostPattern, siteRedirects } from '../siteHostRules.mjs'
import { Media } from './collections/Media'
import { Products } from './collections/Products'
import { SiteSettings } from './globals/SiteSettings'
import { buyerQuestionsCsv, CSV_FILE_NAME } from './lib/buyerQuestions'
import {
  keptPagesAfterChange,
  keptPagesAfterDelete,
  keptPagesAfterGlobalChange,
} from './lib/contentVersion'
import { buildJournalRss } from './lib/journalRss'
import { buildLlmsFullTxt } from './lib/llmsFullTxt'

/**
 * The stored page cache (polish audit X15, 2026-10-04). pageCache.mjs decides; worker.mjs
 * applies. The decisions below are each a way to serve one visitor something that was not
 * meant for them, or to serve everyone a stale or broken page for a day.
 */

const page = (path: string, init: RequestInit = {}) =>
  new Request(`https://${SITE_HOST}${path}`, init)
// The admin's policy (as in cspNonce.test.ts): never the public pages' one.
const ADMIN_CSP = "frame-ancestors 'none'"

describe('which requests may be answered from a kept copy', () => {
  it.each(['/', '/products', '/contact', '/privacy', '/guides/garment-printing-methods'])(
    'keeps %s',
    (path) => {
      expect(keepablePageRequest(page(path))).toBe(true)
    },
  )

  it.each<[string, Request]>([
    ['a form post', page('/contact', { method: 'POST', body: 'x' })],
    ['a HEAD request', page('/', { method: 'HEAD' })],
    ['another host (the admin)', new Request('https://cms.wear-run.help/')],
    ['the old host', new Request('https://wear-run.help/')],
    ['a family filter', page('/products?family=teamwear')],
    ['a client navigation', page('/products?_rsc=abc')],
    ['a family filter with a tag', page('/products?utm_source=x&family=teamwear')],
    ['a tag with a client navigation', page('/products?fbclid=a&_rsc=abc')],
    ['an unknown parameter', page('/?x=1')],
    ['a tag-like name that is not one', page('/?utm=1')],
    ['an RSC request', page('/products', { headers: { rsc: '1' } })],
    ['a prefetch', page('/products', { headers: { 'next-router-prefetch': '1' } })],
    ['a router state', page('/products', { headers: { 'next-router-state-tree': '[]' } })],
    ['a server action', page('/contact', { headers: { 'next-action': 'x' } })],
    ['a byte range', page('/', { headers: { range: 'bytes=0-99' } })],
    ['a signed-in editor', page('/', { headers: { cookie: 'a=1; payload-token=x' } })],
    ['a draft preview', page('/', { headers: { cookie: '__prerender_bypass=x' } })],
    ['the admin', page('/admin')],
    ['the API', page('/api/public/viewer/rxps/wine')],
    ['a build file', page('/_next/static/chunks/a.js')],
    ['the film', page('/film/products.mp4')],
    ['security.txt', page('/.well-known/security.txt')],
    ['an image transform', page('/cdn-cgi/image/width=400/x.webp')],
  ])('never %s', (_label, request) => {
    expect(keepablePageRequest(request)).toBe(false)
  })

  /*
   * 3 Nov 2026: a tagged link skipped the store and was drawn every time, 2.2–3.7 s live
   * (`?utm_source=chatgpt.com` from Karachi and Muscat). Tracking tags alone now use the plain copy.
   */
  it.each([
    '/?utm_source=linkedin',
    '/?utm_source=chatgpt.com',
    '/custom-outerwear-manufacturer?utm_source=chatgpt.com',
    '/?fbclid=IwAR0abc',
    '/products?utm_source=ig&utm_medium=social&utm_content=link_in_bio',
    '/?gclid=x&srsltid=y&msclkid=z',
    '/?UTM_SOURCE=upper',
    // Google's AI features add googsrc=ai-uk for UK visitors (Google's "Identify Google Search
    // traffic" page, read 9 Dec 2026). Until then each such visit missed the store: live that
    // day `/?googsrc=ai-uk` took 2.34 and 4.05 s to the first byte, `/` 0.40 s from the store.
    '/?googsrc=ai-uk',
    '/custom-outerwear-manufacturer?googsrc=ai-uk',
  ])('keeps the tagged link %s as the plain page', (path) => {
    expect(keepablePageRequest(page(path))).toBe(true)
  })

  it('removes only the tracking tags, keeping every other parameter in order', () => {
    expect(withoutTracking(`https://${SITE_HOST}/?utm_source=a&fbclid=b`)).toBe(
      `https://${SITE_HOST}/`,
    )
    expect(withoutTracking(`https://${SITE_HOST}/products?family=x&utm_medium=y&b=2`)).toBe(
      `https://${SITE_HOST}/products?family=x&b=2`,
    )
    // NEGATIVE CONTROL: an address without tags is returned unchanged, query and all.
    expect(withoutTracking(`https://${SITE_HOST}/products?family=x`)).toBe(
      `https://${SITE_HOST}/products?family=x`,
    )
  })

  /*
   * The tags may be ignored only while no page reads them. A page that starts reading the address
   * must be added here on purpose, after checking it never reads a tracking tag.
   */
  it('has exactly the pages that read the address, and none reads a tracking tag', () => {
    const root = join(__dirname, 'app', '(frontend)')
    const readers: string[] = []
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name)
        if (entry.isDirectory()) walk(path)
        else if (/\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name)) {
          const source = readFileSync(path, 'utf8')
          if (/searchParams|useSearchParams/.test(source)) readers.push(path.slice(root.length + 1))
          expect(source, path).not.toMatch(/utm_|fbclid|gclid|srsltid|msclkid|googsrc/)
        }
      }
    }
    walk(root)
    expect(readers.sort()).toEqual([
      'careers/page.tsx',
      'contact/page.tsx',
      // The four guides with a free template read `error` alone, a refused download's code (C1,
      // 2026-11-06; the size chart, costing sheet and factory checklist, 2026-12-10).
      'guides/cost-to-start-an-activewear-brand/page.tsx',
      'guides/how-to-vet-a-clothing-manufacturer/page.tsx',
      'guides/sportswear-pattern-making/page.tsx',
      'guides/tech-pack-template/page.tsx',
      'products/page.tsx',
    ])
  })

  it('reads a cookie that merely CONTAINS the name as no login', () => {
    expect(keepablePageRequest(page('/', { headers: { cookie: 'my-payload-token=x' } }))).toBe(true)
  })

  /*
   * 2026-10-25: a HEAD (the README's Shields.io badge, a Go client) was drawn in full every time,
   * at a median 636 ms of processor time, because the store keeps GET answers only. It is now
   * looked up as the GET it describes; worker.mjs sends the headers without the body.
   */
  it('looks a HEAD up as the GET it describes, with the same address and headers', () => {
    const head = page('/', { method: 'HEAD', headers: { 'user-agent': 'Shields.io' } })
    const asked = storeLookupRequest(head)
    expect(asked.method).toBe('GET')
    expect(asked.url).toBe(head.url)
    expect(asked.headers.get('user-agent')).toBe('Shields.io')
    expect(keepablePageRequest(asked)).toBe(true)
    expect(keptFileRequest(storeLookupRequest(page('/sitemap.xml', { method: 'HEAD' })))).toBe(true)
    // NEGATIVE CONTROL: as it arrives, the HEAD is still refused, and nothing else is rewritten.
    expect(keepablePageRequest(head)).toBe(false)
    const post = page('/contact', { method: 'POST', body: 'x' })
    expect(storeLookupRequest(post)).toBe(post)
    expect(keepablePageRequest(storeLookupRequest(post))).toBe(false)
  })
})

describe('the request a kept page is drawn from', () => {
  // Headers from the 2026-10-04 probe (pageCache.mjs): each is a way a visitor could try to
  // make the copy everyone gets differ from the page a plain visit draws.
  const crafted = page('/products', {
    headers: {
      accept: 'text/x-component',
      'accept-language': 'de-DE',
      'user-agent': 'Mozilla/5.0 (crafted)',
      cookie: 'consent=granted',
      'x-matched-path': '/privacy',
      'x-middleware-prefetch': '1',
      'x-forwarded-host': 'evil.example',
      'next-url': '/privacy',
    },
  })

  it('keeps the address and asks for the page', () => {
    const clean = keptRenderRequest(crafted)
    expect(clean.url).toBe(`https://${SITE_HOST}/products`)
    expect(clean.method).toBe('GET')
  })

  it('draws a tagged link from the plain address, so the copy is the plain page', () => {
    const tagged = page('/?utm_source=chatgpt.com&fbclid=x')
    expect(keptRenderRequest(tagged).url).toBe(`https://${SITE_HOST}/`)
  })

  it('carries none of the visitor’s headers, only the fixed ones', () => {
    expect(Object.fromEntries(keptRenderRequest(crafted).headers)).toEqual(KEPT_RENDER_HEADERS)
  })

  it('is the same request for a crafted visit as for a plain one', () => {
    const plain = keptRenderRequest(page('/products'))
    expect(Object.fromEntries(plain.headers)).toEqual(
      Object.fromEntries(keptRenderRequest(crafted).headers),
    )
  })

  it('its fixed user agent gets the crawler page shape, as every visitor does', () => {
    expect(new RegExp(HTML_LIMITED_BOTS).test(KEPT_RENDER_HEADERS['user-agent'])).toBe(true)
  })

  /*
   * ⚠️ THE SITE'S FORWARDS ARE TESTED AGAINST THE HOST HEADER, and a Request made in code has
   * none. Live after #154 (2026-10-10): plain https://wear-run.com/factory answered 404 while
   * /factory?x=1, /factory/ and the same address with a Range header forwarded — every one of
   * those skips this clean request. OpenNext builds its headers from the request's headers only
   * (@opennextjs/aws 4.1.4, dist/overrides/converters/edge.js) and tests a `has: host` rule as
   * `new RegExp(value).test(headers.host)` (dist/core/routing/matcher.js), so with no host the
   * forward never matched and the page fell through to the 404. This is that test.
   */
  const openNextHostMatch = (value: string, headers: Record<string, string>) =>
    headers.host !== '' && new RegExp(value).test(headers.host as string)
  const siteHostForwards = siteRedirects().filter((rule) =>
    rule.has?.some((h) => h.type === 'host' && h.value === hostPattern(SITE_HOST)),
  )

  it('carries the host every one of the site’s forwards is tested against', () => {
    expect(siteHostForwards.map((rule) => rule.source)).toContain('/factory')
    const headers = Object.fromEntries(keptRenderRequest(crafted).headers)
    for (const rule of siteHostForwards) {
      expect(openNextHostMatch(rule.has?.[0]?.value ?? '', headers), rule.source).toBe(true)
    }
  })

  // NEGATIVE CONTROL: the clean request as it was before the fix — no host — matches none.
  it('sees the fault: without a host, no forward on the site matches', () => {
    const before = Object.fromEntries(
      new Request(`https://${SITE_HOST}/factory`, {
        headers: { accept: 'text/html', 'user-agent': 'RUN APPAREL page cache' },
      }).headers,
    )
    for (const rule of siteHostForwards) {
      expect(openNextHostMatch(rule.has?.[0]?.value ?? '', before), rule.source).toBe(false)
    }
  })
})

describe('the key', () => {
  const url = `https://${SITE_HOST}/products`

  it('names the page, the deploy and the content version', () => {
    expect(pageCacheKey(url, 'deploy-1', 'content-1')).toBe(
      `https://${SITE_HOST}/__page-cache/deploy-1/content-1/products`,
    )
  })

  it('changes with a deploy, so a page asking for renamed script files is never served', () => {
    expect(pageCacheKey(url, 'deploy-2', 'content-1')).not.toBe(
      pageCacheKey(url, 'deploy-1', 'content-1'),
    )
  })

  it('changes with a save, so a page with yesterday’s products is never served', () => {
    expect(pageCacheKey(url, 'deploy-1', 'content-2')).not.toBe(
      pageCacheKey(url, 'deploy-1', 'content-1'),
    )
  })

  it('ignores the query, which keepablePageRequest refuses anyway', () => {
    expect(pageCacheKey(`${url}?x=1`, 'd', 'c')).toBe(pageCacheKey(url, 'd', 'c'))
  })

  it('cannot be steered by a version holding a slash', () => {
    expect(pageCacheKey(url, 'a/b', 'c')).toContain('/__page-cache/a%2Fb/c/products')
  })
})

describe('the shared store’s key (Workers Cache, 2026-10-24)', () => {
  const url = `https://${SITE_HOST}/products`

  it('names the host, the deploy, the content version and the page', () => {
    expect(sharedCacheKey(url, 'deploy-1', 'content-1')).toBe(
      `/__kept/${SITE_HOST}/deploy-1/content-1/products`,
    )
  })

  // Workers Cache leaves the host out of its own key, and this Worker answers on five.
  it('sees the fault: the same path on two hosts never shares a copy', () => {
    expect(sharedCacheKey('https://cms.wear-run.help/robots.txt', 'd', 'c')).not.toBe(
      sharedCacheKey(`https://${SITE_HOST}/robots.txt`, 'd', 'c'),
    )
  })

  it('changes with a deploy and with a save', () => {
    expect(sharedCacheKey(url, 'd2', 'c1')).not.toBe(sharedCacheKey(url, 'd1', 'c1'))
    expect(sharedCacheKey(url, 'd1', 'c2')).not.toBe(sharedCacheKey(url, 'd1', 'c1'))
  })

  it('cannot be steered by a version holding a slash, and ignores the query', () => {
    expect(sharedCacheKey(url, 'a/b', 'c')).toBe(`/__kept/${SITE_HOST}/a%2Fb/c/products`)
    expect(sharedCacheKey(`${url}?x=1`, 'd', 'c')).toBe(sharedCacheKey(url, 'd', 'c'))
  })

  it('a kept page is drawn from the clean request, carrying the key for the store', () => {
    const drawn = keptRenderRequest(page('/products'), { cacheKey: 'k' }) as Request & {
      cf?: { cacheKey?: string }
    }
    expect([...drawn.headers.entries()]).toEqual(Object.entries(KEPT_RENDER_HEADERS).sort())
    expect(drawn.cf?.cacheKey ?? 'k').toBe('k')
  })
})

// The KV memo (below) lives for the isolate; every test here starts with it empty.
beforeEach(() => {
  forgetKvMemo()
})

/*
 * 10 Nov 2026: `run-apparel-site-page-cache` read up to 100,905 keys a day (free limit 100,000),
 * because every page asked KV for three keys and every tap for four; `cacheTtl` makes a read fast,
 * not free (KV pricing: "per-key basis"). Each isolate now asks once per VERSION_CACHE_SECONDS.
 */
describe('memoKvGet: one KV read per key per isolate per 30 seconds', () => {
  const counting = (values: Record<string, string | null>, fail = false) => {
    const calls: string[] = []
    return {
      calls,
      get: async (key: string, _options?: unknown) => {
        calls.push(key)
        if (fail) throw new Error('KV down')
        return values[key] ?? null
      },
    }
  }

  it('asks KV once for two reads of a key within 30 seconds', async () => {
    const kv = counting({ 'content-version': 'c1' })
    expect(await memoKvGet(kv, 'content-version', 1_000)).toBe('c1')
    expect(await memoKvGet(kv, 'content-version', 1_000 + 29_999)).toBe('c1')
    expect(kv.calls).toEqual(['content-version'])
  })

  it('asks again once 30 seconds have passed, and sees a save', async () => {
    const values = { 'content-version': 'c1' }
    const kv = counting(values)
    await memoKvGet(kv, 'content-version', 1_000)
    values['content-version'] = 'c2'
    expect(await memoKvGet(kv, 'content-version', 1_000 + VERSION_CACHE_SECONDS * 1000)).toBe('c2')
    expect(kv.calls).toHaveLength(2)
  })

  it('shares one read between calls made at the same moment', async () => {
    const kv = counting({ 'page-store-mode': null })
    await Promise.all([memoKvGet(kv, 'page-store-mode', 5), memoKvGet(kv, 'page-store-mode', 5)])
    expect(kv.calls).toHaveLength(1)
  })

  it('keeps the last good value when KV fails, and fails as before when it has none', async () => {
    await memoKvGet(counting({ 'content-version': 'c1' }), 'content-version', 1_000)
    const down = counting({}, true)
    expect(await memoKvGet(down, 'content-version', 1_000 + 60_000)).toBe('c1')
    forgetKvMemo()
    await expect(memoKvGet(down, 'content-version', 1_000)).rejects.toThrow('KV down')
  })

  // NEGATIVE CONTROL: with the memo emptied between reads, every read reaches KV, as before.
  it('reaches KV every time once forgotten, which is how it worked before 10 Nov', async () => {
    const kv = counting({ 'content-version': 'c1' })
    await memoKvGet(kv, 'content-version', 1_000)
    forgetKvMemo()
    await memoKvGet(kv, 'content-version', 1_001)
    expect(kv.calls).toHaveLength(2)
  })

  it('a page key costs at most three KV reads per isolate per 30 seconds', async () => {
    const kv = counting({ 'content-version': 'c1' })
    for (let i = 0; i < 50; i++) await keptStoreKeys(`https://${SITE_HOST}/p${i}`, 'd1', kv, 'dep')
    expect(kv.calls.length).toBe(3)
  })
})

/*
 * 2026-10-25 (owner's plan): a save marks the kept copies stale instead of changing the key, so a
 * region's next visitor is answered at once while the new copy is drawn; KV's 'page-store-mode' =
 * 'versioned' switches the content version back into the key with no deploy.
 */
describe('the key a request is kept under, and its off switch', () => {
  const url = `https://${SITE_HOST}/products`
  const kv = (values: Record<string, string | null>) => ({
    get: async (key: string) => values[key] ?? null,
  })

  it('names the deploy, and not the content version: a save leaves the key alone', async () => {
    const before = await keptStoreKey(url, 'd1', kv({ 'content-version': 'c1' }))
    const after = await keptStoreKey(url, 'd1', kv({ 'content-version': 'c2' }))
    expect(after).toBe(before)
    expect(before).toBe(sharedCacheKey(url, 'd1', 'live'))
  })

  it('still changes with a deploy', async () => {
    expect(await keptStoreKey(url, 'd2', kv({}))).not.toBe(await keptStoreKey(url, 'd1', kv({})))
  })

  // NEGATIVE CONTROL: the switch set to 'versioned' is today's key, which a save does change.
  it('switched to "versioned", keys by the content version again, as before 2026-10-25', async () => {
    expect(VERSIONED_MODE).toBe('versioned')
    const off = { [STORE_MODE_KEY]: VERSIONED_MODE }
    const before = await keptStoreKey(url, 'd1', kv({ ...off, 'content-version': 'c1' }))
    forgetKvMemo() // the save, read 30 s later (memoKvGet's life)
    const after = await keptStoreKey(url, 'd1', kv({ ...off, 'content-version': 'c2' }))
    expect(before).toBe(sharedCacheKey(url, 'd1', 'c1'))
    expect(after).not.toBe(before)
    forgetKvMemo()
    expect(await keptStoreKey(url, 'd1', kv(off))).toBe(sharedCacheKey(url, 'd1', 'none'))
  })

  /*
   * Site speed plan, 4 Nov 2026: the website build keys the pages, and KV `page-store-build` =
   * `per-deploy` puts the deploy back without a deploy.
   */
  it('switched to "per-deploy", names the deploy in place of the build', async () => {
    const build = `site-${'a'.repeat(20)}.${'b'.repeat(12)}`
    expect(await keptStoreKey(url, build, kv({}), 'deploy-1')).toBe(
      sharedCacheKey(url, build, 'live'),
    )
    const switched = kv({ [STORE_BUILD_KEY]: PER_DEPLOY })
    forgetKvMemo() // the switch, read 30 s later (memoKvGet's life)
    expect(await keptStoreKey(url, build, switched, 'deploy-1')).toBe(
      sharedCacheKey(url, 'deploy-1', 'live'),
    )
    // Without a deploy id (the garment data passes its data shape), the switch is never read.
    expect(await keptStoreKey(url, build, switched)).toBe(sharedCacheKey(url, build, 'live'))
  })

  // Shared page copy (10 Nov 2026): the copy is named from what the key already read, no extra KV.
  it('keptStoreKeys hands back the content version and the name it keyed by, with the same key', async () => {
    const values = kv({ 'content-version': 'c9' })
    const keys = await keptStoreKeys(url, 'd1', values)
    expect(keys).toEqual({
      cacheKey: await keptStoreKey(url, 'd1', values),
      contentVersion: 'c9',
      named: 'd1',
      contentVersionKnown: true,
    })
    forgetKvMemo()
    const unset = await keptStoreKeys(url, 'd1', kv({}))
    expect(unset.contentVersion).toBeNull()
    expect(unset.contentVersionKnown).toBe(true)
    forgetKvMemo()
    const perDeploy = kv({ [STORE_BUILD_KEY]: PER_DEPLOY })
    expect((await keptStoreKeys(url, 'd1', perDeploy, 'deploy-1')).named).toBe('deploy-1')
  })

  it('keptStoreKeys fails open under "live" with contentVersionKnown: false when content-version rejects in live mode', async () => {
    const broken = {
      get: async (key: string) => {
        if (key === CONTENT_VERSION_KEY) throw new Error('KV quota exceeded')
        return null
      },
    }
    expect(await keptStoreKeys(url, 'd1', broken)).toEqual({
      cacheKey: sharedCacheKey(url, 'd1', 'live'),
      contentVersion: null,
      named: 'd1',
      contentVersionKnown: false,
    })
  })

  it('keptStoreKeys fails closed by rethrowing when content-version rejects in "versioned" mode', async () => {
    const kvError = new Error('KV quota exceeded')
    const broken = {
      get: async (key: string) => {
        if (key === STORE_MODE_KEY) return 'versioned'
        if (key === CONTENT_VERSION_KEY) throw kvError
        return null
      },
    }
    await expect(keptStoreKeys(url, 'd1', broken)).rejects.toBe(kvError)
  })

  it('fromSharedStore hits the store under "live" without COPY_KEY_HEADER when content-version rejects in live mode, and falls back in versioned mode', async () => {
    const storeFetch = vi.fn(async () => new Response('<html></html>', { status: 200 }))
    const edge = {
      draw: vi.fn(),
      store: () => ({ fetch: storeFetch }),
    }
    const liveBroken = {
      CF_VERSION_METADATA: { id: 'd1' },
      SITE_CACHE: {
        get: async (key: string) => {
          if (key === CONTENT_VERSION_KEY) throw new Error('KV down')
          return null
        },
      },
    }
    const result = await fromSharedStore(edge, new Request(url), liveBroken, {})
    expect(result).not.toBeNull()
    expect(storeFetch).toHaveBeenCalledTimes(1)
    const [clean, init] = storeFetch.mock.calls[0] as unknown as [
      Request,
      { cf: { cacheKey: string } },
    ]
    expect(init.cf.cacheKey).toBe(sharedCacheKey(url, 'd1', 'live'))
    expect(clean.headers.has(COPY_KEY_HEADER)).toBe(false)

    forgetKvMemo()
    storeFetch.mockClear()
    const versionedBroken = {
      CF_VERSION_METADATA: { id: 'd1' },
      SITE_CACHE: {
        get: async (key: string) => {
          if (key === STORE_MODE_KEY) return 'versioned'
          if (key === CONTENT_VERSION_KEY) throw new Error('KV down')
          return null
        },
      },
    }
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    expect(await fromSharedStore(edge, new Request(url), versionedBroken, {})).toBeNull()
    expect(storeFetch).not.toHaveBeenCalled()
  })

  it('a switch that cannot be read leaves the new behaviour on', async () => {
    const broken = {
      get: async (key: string) => {
        if (key === STORE_MODE_KEY) throw new Error('KV down')
        return 'c1'
      },
    }
    expect(await keptStoreKey(url, 'd1', broken)).toBe(sharedCacheKey(url, 'd1', 'live'))
  })

  it('reads both through KV’s shortest cache', async () => {
    const seen: unknown[] = []
    await keptStoreKey(url, 'd1', {
      get: async (key: string, options: unknown) => {
        seen.push([key, options])
        return null
      },
    })
    expect(seen).toEqual([
      [STORE_MODE_KEY, { cacheTtl: VERSION_CACHE_SECONDS }],
      [CONTENT_VERSION_KEY, { cacheTtl: VERSION_CACHE_SECONDS }],
    ])
  })

  it('tags every kept copy, so a save can mark it stale, and serves it while redrawing', () => {
    expect(KEPT_TAGS).toEqual({ pages: 'site-pages', garmentData: 'garment-data' })
    expect(keptHeaders(new Headers()).get('cache-tag')).toBe('site-pages')
    expect(keptHeaders(new Headers(), Date.now(), KEPT_TAGS.garmentData).get('cache-tag')).toBe(
      'garment-data',
    )
    expect(KEPT_CACHE_CONTROL).toBe(
      `public, max-age=${PAGE_CACHE_SECONDS}, stale-while-revalidate=${STALE_SECONDS}`,
    )
    expect(STALE_SECONDS).toBe(604_800)
    // The tag is the store's bookkeeping; a visitor never sees it.
    expect(servedHeaders(keptHeaders(new Headers())).has('cache-tag')).toBe(false)
  })
})

describe('the seven generated files and explicit Markdown twins', () => {
  const CSV_PATH = '/guides/what-sportswear-buyers-ask/buyer-questions.csv'

  it('keeps the sitemap, llms.txt, /ru/llms.txt, robots.txt, llms-full.txt, journal RSS, buyer-questions CSV, and explicit .md twins', () => {
    expect([...KEPT_FILES].sort()).toEqual([
      CSV_PATH,
      '/journal/rss.xml',
      '/llms-full.txt',
      '/llms.txt',
      '/robots.txt',
      '/ru/llms.txt',
      '/sitemap.xml',
    ])
    for (const path of KEPT_FILES) expect(keptFileRequest(page(path)), path).toBe(true)
    for (const mdPath of [
      '/about.md',
      '/products.md',
      '/inside-the-factory.md',
      '/custom-teamwear-manufacturer.md',
      '/guides/aql-inspection.md',
      '/ru/about.md',
      '/ru/products.md',
      '/ru/guides/aql-inspection.md',
    ]) {
      expect(keptFileRequest(page(mdPath)), mdPath).toBe(true)
    }
    expect(keptFileRequest(page('/unknown-page.md'))).toBe(false)
    expect(keptFileRequest(page('/about.md?x=1'))).toBe(false)
    expect(keptFileRequest(page('/about.md', { method: 'HEAD' }))).toBe(false)
  })

  // The AI catalogue address is a deliberate 404 (apps/viewer/worker/notFound.ts).
  it.each<[string, Request]>([
    ['the AI catalogue 404', page('/.well-known/ai-catalog.json')],
    ['a page', page('/products')],
    ['the admin host', new Request('https://cms.wear-run.help/robots.txt')],
    ['the admin host for llms-full.txt', new Request('https://cms.wear-run.help/llms-full.txt')],
    ['a query', page('/sitemap.xml?x=1')],
    ['a query on RSS', page('/journal/rss.xml?page=2')],
    ['a query on CSV', page(`${CSV_PATH}?download=1`)],
    ['a HEAD', page('/sitemap.xml', { method: 'HEAD' })],
    ['a POST on llms-full.txt', page('/llms-full.txt', { method: 'POST' })],
    ['an RSC request on RSS', page('/journal/rss.xml', { headers: { rsc: '1' } })],
    ['a prefetch on CSV', page(CSV_PATH, { headers: { 'next-router-prefetch': '1' } })],
    ['a signed-in editor', page('/robots.txt', { headers: { cookie: 'payload-token=x' } })],
    [
      'a draft preview on RSS',
      page('/journal/rss.xml', { headers: { cookie: '__prerender_bypass=1' } }),
    ],
  ])('never %s', (_label, request) => {
    expect(keptFileRequest(request)).toBe(false)
  })

  const sitemap =
    '<?xml version="1.0"?><urlset><url><loc>https://wear-run.com/</loc></url></urlset>\n'
  it('keeps only a file that arrived whole', () => {
    expect(wholeFile('/sitemap.xml', sitemap)).toBe(true)
    expect(wholeFile('/sitemap.xml', sitemap.slice(0, 60))).toBe(false)
    expect(wholeFile('/sitemap.xml', '<urlset></urlset>')).toBe(false)
    expect(wholeFile('/llms.txt', '# RUN APPAREL\n\n> A private label maker')).toBe(true)
    expect(wholeFile('/llms.txt', '')).toBe(false)
    expect(wholeFile('/robots.txt', 'User-agent: *\nAllow: /\nSitemap: https://x/s.xml\n')).toBe(
      true,
    )
    expect(wholeFile('/robots.txt', 'User-agent: *\nAllow: /\n')).toBe(false)

    // Real outputs from the three newly kept file builders + truncated/empty negative controls.
    const llmsFull = buildLlmsFullTxt(`https://${SITE_HOST}`, [])
    expect(wholeFile('/llms-full.txt', llmsFull)).toBe(true)
    expect(wholeFile('/llms-full.txt', llmsFull.slice(0, llmsFull.indexOf('## 9.')))).toBe(false)
    // The file now ends with its complete technical buyer guides, so a copy cut off before Section 10 is not whole.
    expect(wholeFile('/llms-full.txt', llmsFull.slice(0, llmsFull.indexOf('## 10.')))).toBe(false)
    expect(wholeFile('/llms-full.txt', '## 10. Complete Technical Buyer Guides')).toBe(false)
    expect(wholeFile('/llms-full.txt', '')).toBe(false)

    const emptyRss = buildJournalRss([], `https://${SITE_HOST}`)
    const populatedRss = buildJournalRss(
      [
        {
          path: '/journal/sublimation-vs-screen-print',
          title: 'Sublimation vs screen print',
          description: 'How each method holds up.',
          publishedAt: '2026-10-07T00:00:00.000Z',
          cluster: { label: 'Printing' },
        },
      ],
      `https://${SITE_HOST}`,
    )
    expect(wholeFile('/journal/rss.xml', emptyRss)).toBe(true)
    expect(wholeFile('/journal/rss.xml', populatedRss)).toBe(true)
    expect(wholeFile('/journal/rss.xml', emptyRss.slice(0, emptyRss.indexOf('</rss>')))).toBe(false)
    expect(wholeFile('/journal/rss.xml', '<rss></rss>')).toBe(false)
    expect(wholeFile('/journal/rss.xml', '')).toBe(false)

    const csv = buyerQuestionsCsv()
    expect(wholeFile(CSV_PATH, csv)).toBe(true)
    expect(wholeFile(CSV_PATH, csv.slice(0, csv.indexOf('All inquiries counted,')))).toBe(false)
    expect(wholeFile(CSV_PATH, 'All inquiries counted,20,100 percent\r\n')).toBe(false)
    expect(wholeFile(CSV_PATH, '')).toBe(false)

    expect(wholeFile('/ru/llms.txt', '# RUN APPAREL\n\n> Производитель спортивной одежды')).toBe(
      true,
    )
    expect(wholeFile('/ru/llms.txt', '')).toBe(false)
    expect(wholeFile('/about.md', '# About RUN APPAREL\n\n> Summary')).toBe(true)
    expect(wholeFile('/about.md', 'no heading')).toBe(false)
    expect(wholeFile('/ru/guides/aql-inspection.md', '# Инспекция AQL\n\nТекст')).toBe(true)
    expect(wholeFile('/products', sitemap)).toBe(false)
  })

  const file = (headers: Record<string, string> = {}, status = 200) =>
    new Response(sitemap, { status, headers: { 'content-type': 'application/xml', ...headers } })
  it('keeps an ordinary answer in an allowed MIME type and nothing personal or compressed', () => {
    for (const type of [
      'text/plain',
      'text/plain; charset=utf-8',
      'text/markdown',
      'text/markdown; charset=utf-8',
      'application/xml',
      'application/xml; charset=utf-8',
      'text/xml',
      'text/xml; charset=utf-8',
      'application/rss+xml',
      'application/rss+xml; charset=utf-8',
      'text/csv',
      'text/csv; charset=utf-8',
    ]) {
      expect(keepableFile(file({ 'content-type': type })), type).toBe(true)
    }
    expect(keepableFile(file({}, 500))).toBe(false)
    expect(keepableFile(file({}, 404))).toBe(false)
    expect(keepableFile(file({ 'set-cookie': 'a=1' }))).toBe(false)
    expect(keepableFile(file({ vary: '*' }))).toBe(false)
    expect(keepableFile(file({ 'content-encoding': 'gzip' }))).toBe(false)
    expect(keepableFile(file({ 'content-type': 'text/html' }))).toBe(false)
    expect(keepableFile(file({ 'content-type': 'text/html; charset=utf-8' }))).toBe(false)
    expect(keepableFile(file({ 'content-type': 'text/csv-schema' }))).toBe(false)
  })

  it('preserves browser Cache-Control, Content-Disposition and X-Content-Type-Options across keptHeaders and servedHeaders', () => {
    const csvOriginHeaders = new Headers({
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${CSV_FILE_NAME}"`,
      'cache-control': 'public, max-age=300',
      'x-content-type-options': 'nosniff',
    })
    const kept = keptHeaders(csvOriginHeaders)
    expect(kept.get('cache-control')).toBe(KEPT_CACHE_CONTROL)
    expect(kept.get(BROWSER_CACHE_CONTROL)).toBe('public, max-age=300')
    expect(kept.get('cache-tag')).toBe(KEPT_TAGS.pages)

    const served = servedHeaders(kept)
    expect(served.get('content-type')).toBe('text/csv; charset=utf-8')
    expect(served.get('content-disposition')).toBe(`attachment; filename="${CSV_FILE_NAME}"`)
    expect(served.get('cache-control')).toBe('public, max-age=300')
    expect(served.get('x-content-type-options')).toBe('nosniff')
    expect(served.has(BROWSER_CACHE_CONTROL)).toBe(false)
    expect(served.has('cache-tag')).toBe(false)
    expect(served.has('x-run-kept')).toBe(false)
    expect(served.has('x-run-drawn-at')).toBe(false)
  })
})

describe('which answers may be kept', () => {
  const html = (status = 200, headers: Record<string, string> = {}) =>
    new Response('<html></html>', {
      status,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': PUBLIC_PAGE_CSP,
        ...headers,
      },
    })

  it('keeps an ordinary public page', () => {
    expect(keepablePage(html())).toBe(true)
  })

  it.each<[string, Response]>([
    ['a not-found page', html(404)],
    ['an error page', html(500)],
    ['a page that sets a cookie', html(200, { 'set-cookie': 'a=1' })],
    ['a page varying on everything', html(200, { vary: '*' })],
    ['a compressed body (the guard cannot read it)', html(200, { 'content-encoding': 'gzip' })],
    ['the admin', html(200, { 'content-security-policy': ADMIN_CSP })],
    ['JSON', new Response('{}', { headers: { 'content-type': 'application/json' } })],
    ['an empty body', new Response(null, { headers: { 'content-type': 'text/html' } })],
  ])('never %s', (_label, response) => {
    expect(keepablePage(response)).toBe(false)
  })

  it('keeps only a page that arrived whole', () => {
    expect(wholePage('<!DOCTYPE html><html><body></body></html>')).toBe(true)
    expect(wholePage('<html><body></body></html>\n')).toBe(true)
    expect(wholePage('<!DOCTYPE html><html><body><main>half a pa')).toBe(false)
  })
})

describe('the headers', () => {
  it('kept: a lifetime the Cache API obeys, and no cookie or validator', () => {
    const kept = keptHeaders(
      new Headers({
        'content-security-policy': PUBLIC_PAGE_CSP,
        'cache-control': 'private, no-cache, no-store, max-age=0, must-revalidate',
        etag: '"x"',
        'last-modified': 'Sat, 04 Oct 2026 00:00:00 GMT',
        'set-cookie': 'a=1',
        'content-length': '10',
      }),
    )
    expect(kept.get('cache-control')).toBe(KEPT_CACHE_CONTROL)
    for (const name of ['etag', 'last-modified', 'set-cookie', 'content-length']) {
      expect(kept.has(name), name).toBe(false)
    }
    expect(kept.get('content-security-policy')).toBe(PUBLIC_PAGE_CSP)
  })

  it("served: the cache's bookkeeping removed, the page's own headers kept", () => {
    const served = servedHeaders(
      new Headers({
        'content-type': 'text/html',
        'content-security-policy': PUBLIC_PAGE_CSP,
        age: '30',
        expires: 'x',
        'cf-cache-status': 'HIT',
        etag: '"x"',
      }),
    )
    for (const name of ['age', 'expires', 'cf-cache-status', 'etag']) {
      expect(served.has(name), name).toBe(false)
    }
    expect(served.get('content-security-policy')).toBe(PUBLIC_PAGE_CSP)
  })

  it('labels the answer for the network panel', () => {
    expect(pageCacheTiming('hit')).toBe('page-cache;desc="hit"')
  })

  // The warm-up after a deploy reads the build here (scripts/warm-regions.mjs); a deploy id or any
  // other string is never printed into a public header.
  it('names the site build it was kept under, and only a real fingerprint', () => {
    const build = `site-${'a'.repeat(20)}.${'b'.repeat(12)}`
    expect(pageCacheTiming('hit', build)).toBe(`page-cache;desc="hit", site-build;desc="${build}"`)
    expect(pageCacheTiming('miss', '7c1e2f0a-uuid-of-a-deploy')).toBe('page-cache;desc="miss"')
    expect(pageCacheTiming('miss', `${build}"; x="y`)).toBe('page-cache;desc="miss"')
  })

  // keptBuild: what a kept page names in place of the deploy (4 Nov 2026).
  const siteBuild = `site-${'0123456789abcdef0123'}.${'0123456789ab'}`
  const deploy = { id: 'f3c2a1b0-0000-4000-8000-000000000000' }

  it('is the website build when the deploy handed one over', () => {
    expect(keptBuild({ SITE_BUILD: siteBuild, CF_VERSION_METADATA: deploy })).toBe(siteBuild)
  })

  // NEGATIVE CONTROL: a deploy without a fingerprint keys by the deploy, exactly as before.
  it('is the deploy for `per-deploy`, a malformed value, or none', () => {
    for (const SITE_BUILD of ['per-deploy', 'site-short', `${siteBuild}x`, undefined, 42]) {
      expect(keptBuild({ SITE_BUILD, CF_VERSION_METADATA: deploy }), String(SITE_BUILD)).toBe(
        deploy.id,
      )
    }
  })

  it('is null with neither, so nothing is kept', () => {
    expect(keptBuild({})).toBeNull()
    expect(keptBuild(undefined)).toBeNull()
  })

  // The store obeys the kept lifetime; the browser must still get the answer's own rule
  // (robots.txt asks for 5 minutes, the sitemap for none).
  it('the answer’s own cache rule travels with the copy and comes back on the way out', () => {
    const own = 'public, max-age=300, stale-while-revalidate=3600'
    const kept = keptHeaders(new Headers({ 'cache-control': own }))
    expect(kept.get(BROWSER_CACHE_CONTROL)).toBe(own)
    const served = servedHeaders(kept)
    expect(served.get('cache-control')).toBe(own)
    expect(served.has(BROWSER_CACHE_CONTROL)).toBe(false)
  })

  it('an answer that must not be kept tells the store so, and still serves its own rule', () => {
    const own = 'private, no-cache, max-age=0, must-revalidate'
    const unkept = unkeptHeaders(new Headers({ 'cache-control': own }))
    expect(unkept.get('cache-control')).toBe('no-store')
    expect(servedHeaders(unkept).get('cache-control')).toBe(own)
  })

  it('an answer with no rule of its own leaves the store without one', () => {
    expect(servedHeaders(keptHeaders(new Headers())).has('cache-control')).toBe(false)
  })

  it.each<[string, Record<string, string>, 'hit' | 'miss' | 'skip']>([
    ['HIT', { 'cf-cache-status': 'HIT' }, 'hit'],
    ['STALE', { 'cf-cache-status': 'STALE' }, 'hit'],
    ['UPDATING', { 'cf-cache-status': 'UPDATING' }, 'hit'],
    ['REVALIDATED', { 'cf-cache-status': 'REVALIDATED' }, 'hit'],
    ['MISS', { 'cf-cache-status': 'MISS' }, 'miss'],
    ['BYPASS', { 'cf-cache-status': 'BYPASS' }, 'miss'],
    ['no status but an age', { age: '12' }, 'hit'],
    ['nothing at all', {}, 'miss'],
    [
      'a copy SitePages refused to keep',
      { 'x-run-kept': 'no', 'cf-cache-status': 'BYPASS' },
      'skip',
    ],
  ])('reads %s as a %s', (_label, headers, state) => {
    expect(storeState(new Headers(headers))).toBe(state)
  })

  it('tells a stored copy from a fresh drawing by its age when Cloudflare says nothing', () => {
    const drawn = keptHeaders(new Headers(), 1_000_000)
    expect(storeState(drawn, 1_000_050)).toBe('miss') // read the moment it arrived
    expect(storeState(drawn, 1_000_000 + 60_000)).toBe('hit') // a minute old: from the store
    expect(servedHeaders(drawn).has('x-run-drawn-at')).toBe(false)
  })

  it('SitePages marks its verdict, and the visitor never sees the mark', () => {
    expect(keptHeaders(new Headers()).get('x-run-kept')).toBe('yes')
    expect(unkeptHeaders(new Headers()).get('x-run-kept')).toBe('no')
    expect(servedHeaders(keptHeaders(new Headers())).has('x-run-kept')).toBe(false)
    expect(servedHeaders(unkeptHeaders(new Headers())).has('x-run-kept')).toBe(false)
  })

  // Step 0.1 of the slow-miss design: an object, so Workers Logs indexes each field (Cloudflare,
  // Workers Logs, "Logging structured JSON objects"), and nothing about the visitor in it.
  it('logs a store answer as its kind, its state and whole milliseconds, and nothing more', () => {
    expect(storeAnswerLog('page', 'hit', 12.6)).toEqual({
      storeAnswer: 'page',
      state: 'hit',
      ms: 13,
    })
    expect(storeAnswerLog('tap', 'miss', 1_988)).toEqual({
      storeAnswer: 'tap',
      state: 'miss',
      ms: 1_988,
    })
  })
})

describe('the signal from worker.mjs to content.ts', () => {
  it('is off outside a render the worker means to keep', () => {
    expect(drawingToKeep()).toBe(false)
    spoilKeptRender() // and spoiling nothing is harmless
  })

  it('is on inside one, across awaits and timers, and records a fallback', async () => {
    const render = { spoiled: false }
    await keptRenders().run(render, async () => {
      expect(drawingToKeep()).toBe(true)
      await new Promise((resolve) => setTimeout(resolve, 1))
      expect(drawingToKeep()).toBe(true)
      spoilKeptRender()
    })
    expect(render.spoiled).toBe(true)
    expect(drawingToKeep()).toBe(false)
  })

  // Next bundles its own copy of pageCache.mjs. Two module-level stores would never meet.
  it('lives on globalThis, so a second copy of the module reaches the same store', () => {
    expect(keptRenders()).toBe((globalThis as { __runKeptRenders?: unknown }).__runKeptRenders)
  })
})

describe('what the cache relies on', () => {
  it('pages do not differ between browsers: every visitor gets the crawler page shape', () => {
    // If HTML_LIMITED_BOTS narrows, Next streams a different <head> to browsers than to
    // crawlers, and a copy kept from one would be served to the other.
    expect(HTML_LIMITED_BOTS).toBe('.*')
  })

  const wrangler = JSON.parse(
    readFileSync(join(import.meta.dirname, '..', 'wrangler.jsonc'), 'utf8')
      .split('\n')
      .filter((line) => !line.trim().startsWith('//'))
      .join('\n')
      .replace(/\/\*[\s\S]*?\*\//g, ''),
  ) as {
    kv_namespaces?: { binding: string; id: string }[]
    version_metadata?: { binding: string }
    cache?: { enabled?: boolean; cross_version_cache?: boolean }
    exports?: Record<string, { type?: string; cache?: { enabled?: boolean } }>
  }

  // ⚠️ The default entrypoint serves the admin and the API too. Caching it would hand one
  // visitor's stamped page (and its nonce) to the next.
  it('caches only the SitePages entrypoint, never the default one', () => {
    expect(wrangler.cache?.enabled).toBe(false)
    expect(wrangler.exports?.default).toEqual({ type: 'worker', cache: { enabled: false } })
    expect(wrangler.exports?.SitePages).toEqual({ type: 'worker', cache: { enabled: true } })
  })

  // A page drawn by the last deploy names script files the new deploy no longer has. Since
  // 4 Nov 2026 `cross_version_cache` is on (so the garment data, keyed by its shape, survives a
  // deploy), and what keeps a page or tap inside its own deploy is our key, which names it.
  it('never serves one deploy’s page or tap to another: every page and tap key names the deploy', async () => {
    expect(wrangler.cache?.cross_version_cache).toBe(true)
    const kv = { get: async () => null }
    expect(await keptStoreKey('https://wear-run.com/about', 'deploy-A', kv)).not.toBe(
      await keptStoreKey('https://wear-run.com/about', 'deploy-B', kv),
    )
    // siteEdge.mjs builds every page and tap key from the deploy id, never from anything else.
    // keptStoreKeys (10 Nov 2026, shared page copy) is the same key plus what it read.
    const pageAndTapKeys = [...edge.matchAll(/kept(?:Tap)?StoreKeys?\(([^)]*)\)/g)].map((m) => m[1])
    expect(pageAndTapKeys.length).toBeGreaterThanOrEqual(2)
    for (const args of pageAndTapKeys) expect(args).toMatch(/,\s*deploy,/)
  })

  const worker = readFileSync(join(import.meta.dirname, '..', 'worker.mjs'), 'utf8')
  // The steps around the store moved to siteEdge.mjs on 20 Nov 2026, word for word, so the front
  // door (door.mjs) applies the same ones; what these tests pin moved with them.
  const edge = readFileSync(join(import.meta.dirname, '..', 'siteEdge.mjs'), 'utf8')
  it('worker.mjs exports the cached entrypoint and no longer keeps pages in the per-data-centre cache', () => {
    expect(worker).toMatch(/export class SitePages extends WorkerEntrypoint/)
    expect(worker).not.toMatch(/caches\.default/)
  })

  /*
   * Live on 2026-10-25 (#247): /factory answered 200 with the factory page instead of its 308. The
   * call into the store has Fetch semantics, and its default redirect mode FOLLOWS a 3xx, out over
   * the internet (Cloudflare, Workers RPC "Reserved methods"). worker.mjs imports the Workers
   * runtime, so this reads its source, the way the test above does: every call into the store says
   * `redirect: 'manual'`, so the redirect reaches withRedirectHeaders and then the browser.
   */
  /*
   * Workers Cache scopes invalidate() to the entrypoint that owns the copies, so it must run inside
   * SitePages (Cloudflare's own example does the same), reached over RPC from a save.
   */
  it('worker.mjs marks the kept copies stale from inside SitePages, and never throws', () => {
    const method = worker.slice(worker.indexOf('async invalidateKept('))
    expect(method.length, 'SitePages has no invalidateKept').toBeLessThan(worker.length)
    expect(method).toMatch(/this\.ctx\?\.cache/)
    expect(method).toMatch(/cache\.invalidate\(\{ tags: \[\.\.\.tags\] \}\)/)
    expect(method.slice(0, method.indexOf('\n  }\n'))).toMatch(/catch \(error\)/)
  })

  /*
   * Review, 27 Oct: SitePages never keeps a tap answer that is not a 200, but fromTapStore handed
   * the visitor whatever status the store returned. Had a drawing ever met Next's 307 (a code it
   * reads differently from the visitor's), every tap to that page would bounce between two codes.
   * A redirect from the store is dropped instead, and the visitor's own request is drawn as it was
   * before the store; a real redirect is never kept, so nothing that worked is lost.
   */
  it('siteEdge.mjs never hands a visitor a redirect from the tap store', () => {
    const start = edge.indexOf('async function fromTapStore(')
    expect(start, 'siteEdge.mjs has no fromTapStore').toBeGreaterThan(-1)
    const method = edge.slice(start, edge.indexOf('\n}\n', start))
    const guard =
      /if \(kept\.status >= 300 && kept\.status < 400\) \{\s*await kept\.body\?\.cancel\(\)\s*return null\s*\}/
    expect(method).toMatch(guard)
    // Before the store's answer is handed on. (A hedged tap drawn directly, storeHedge.mjs, is the
    // visitor's own request, exactly what drawing it after this guard gives.)
    const served = method.indexOf('state: storeState(kept.headers)')
    expect(served).toBeGreaterThan(-1)
    expect(method.search(guard)).toBeLessThan(served)
  })

  it('siteEdge.mjs keys every lookup through keptStoreKey and answers a HEAD without a body', () => {
    expect(edge).not.toMatch(/CONTENT_VERSION_KEY/)
    expect(edge).toMatch(
      /await keptStoreKeys?\(\s*request\.url,\s*deploy,\s*env\.SITE_CACHE,\s*env\.CF_VERSION_METADATA\?\.id,?\s*\)/,
    )
    // The build, not the deploy, names a kept page (keptBuild, 4 Nov 2026), for pages and taps.
    expect(edge.match(/const deploy = keptBuild\(env\)/g)).toHaveLength(2)
    expect(edge).not.toMatch(/const deploy = env\.CF_VERSION_METADATA/)
    expect(edge).toMatch(/storeLookupRequest\(request\)/)
    expect(edge).toMatch(/request\.method === 'HEAD' \? null : kept\.body/)
  })

  it('siteEdge.mjs asks the store never to follow a redirect', () => {
    // Every call, with or without a nested call inside: the page call became `store.fetch(clean,
    // …)` on 10 Nov 2026 (shared page copy), which the old pattern skipped without failing.
    const calls = [...edge.matchAll(/store\.fetch\(((?:[^()]|\([^()]*\))*)\)/g)].map((m) => m[1])
    expect(calls.length).toBe((edge.match(/store\.fetch\(/g) ?? []).length)
    expect(calls.length).toBeGreaterThan(0)
    for (const call of calls) expect(call).toMatch(/redirect:\s*'manual'/)
  })

  /*
   * Slow-miss design, step 0.1 (owner's yes, 27 Oct): the hedge's head start must sit above nearly
   * every hit, and nothing measured a hit INSIDE the Worker (measure-taps' numbers carry the
   * network too). Each store answer logs its time, for pages and for taps alike.
   */
  it('siteEdge.mjs logs how long each store answer took, for pages and for taps', () => {
    for (const [name, kind] of [
      ['async function fromSharedStore(', 'page'],
      ['async function fromTapStore(', 'tap'],
    ] as const) {
      const start = edge.indexOf(name)
      expect(start, `siteEdge.mjs has no ${name}`).toBeGreaterThan(-1)
      const method = edge.slice(start, edge.indexOf('\n}\n', start))
      const clock = method.indexOf('const askedAt = Date.now()')
      // The store is asked through askStore (storeHedge.mjs, 11 Nov 2026), hedged or not.
      const asked = method.indexOf('const askStore = ')
      expect(method).toMatch(/const askStore = (?:async )?\(\) =>\s+store\.fetch\(/)
      const logged = method.indexOf(`console.log(storeAnswerLog('${kind}', `)
      expect(clock, `${kind}: no clock is started before the store is asked`).toBeGreaterThan(-1)
      expect(clock).toBeLessThan(asked)
      expect(logged, `${kind}: the answer's time is not logged after it arrives`).toBeGreaterThan(
        asked,
      )
    }
  })

  it('binds the KV namespace holding the content version, by a real id', () => {
    const kv = wrangler.kv_namespaces?.find((namespace) => namespace.binding === 'SITE_CACHE')
    expect(kv?.id).toMatch(/^[0-9a-f]{32}$/)
  })

  it('binds the deploy version, without which nothing is kept', () => {
    expect(wrangler.version_metadata?.binding).toBe('CF_VERSION_METADATA')
  })

  it('reads the version through KV’s shortest cache, so a save reaches pages in about a minute', () => {
    expect(VERSION_CACHE_SECONDS).toBe(30)
    expect(CONTENT_VERSION_KEY).toBe('content-version')
  })

  it('every save of what the website shows records a change', () => {
    expect(Products.hooks?.afterChange).toContain(keptPagesAfterChange)
    expect(Products.hooks?.afterDelete).toContain(keptPagesAfterDelete)
    expect(Media.hooks?.afterChange).toContain(keptPagesAfterChange)
    expect(Media.hooks?.afterDelete).toContain(keptPagesAfterDelete)
    expect(SiteSettings.hooks?.afterChange).toContain(keptPagesAfterGlobalChange)
  })
})

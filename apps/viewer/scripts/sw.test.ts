import { Script } from 'node:vm'
import { describe, expect, it } from 'vitest'
// @ts-expect-error — plain .mjs beside the tested code, as csp.mjs is.
import {
  CACHE_PREFIX,
  serviceWorkerSource,
  serviceWorkerVersion,
  shellFromBundle,
  swSourceHasNoBacktick,
  UNHASHED_SHELL,
} from './sw.mjs'

/**
 * A bundle shaped like the real one: an entry that statically imports react and the
 * rolldown runtime, and DYNAMICALLY imports model-viewer. The dynamic edge is the
 * whole point of the fixture — see the `.glb` and model-viewer assertions below.
 */
function bundle() {
  return {
    'assets/index-AAAA.js': {
      type: 'chunk',
      isEntry: true,
      fileName: 'assets/index-AAAA.js',
      imports: ['assets/react-BBBB.js', 'assets/rolldown-runtime-CCCC.js'],
      dynamicImports: ['assets/model-viewer-DDDD.js'],
      viteMetadata: { importedCss: new Set(['assets/index-EEEE.css']) },
    },
    'assets/react-BBBB.js': {
      type: 'chunk',
      fileName: 'assets/react-BBBB.js',
      imports: ['assets/rolldown-runtime-CCCC.js'],
    },
    'assets/rolldown-runtime-CCCC.js': {
      type: 'chunk',
      fileName: 'assets/rolldown-runtime-CCCC.js',
      imports: [],
    },
    'assets/model-viewer-DDDD.js': {
      type: 'chunk',
      fileName: 'assets/model-viewer-DDDD.js',
      imports: [],
    },
    'assets/archivo-FFFF.woff2': { type: 'asset', fileName: 'assets/archivo-FFFF.woff2' },
  }
}

describe('shellFromBundle', () => {
  it('walks the entry chunk and excludes inlined CSS', () => {
    const shell = shellFromBundle(bundle(), new Set(['assets/index-EEEE.css']))
    expect(shell).toContain('/assets/index-AAAA.js')
    expect(shell).toContain('/assets/react-BBBB.js')
    expect(shell).toContain('/assets/rolldown-runtime-CCCC.js')
    expect(shell).not.toContain('/assets/index-EEEE.css')
    expect(shell.filter((path) => path.endsWith('.css'))).toEqual([])
  })

  it('omits stylesheets already inlined into index.html while keeping non-inlined CSS', () => {
    const withTwoCss = bundle()
    withTwoCss['assets/index-AAAA.js'].viteMetadata.importedCss.add('assets/extra-GGGG.css')
    const shell = shellFromBundle(withTwoCss, new Set(['assets/index-EEEE.css']))
    expect(shell).not.toContain('/assets/index-EEEE.css')
    // Negative control: any stylesheet that was NOT inlined stays in SHELL for offline rendering.
    expect(shell).toContain('/assets/extra-GGGG.css')
    expect(shell).toContain('/assets/index-AAAA.js')
    expect(shell).toContain('/assets/react-BBBB.js')
    expect(shell).toContain('/assets/rolldown-runtime-CCCC.js')
  })

  it('precaches no document: neither "/" nor "/index.html"', () => {
    // ⚠️ `/` WAS HERE UNTIL 2026-09-28, and on wear-run.com it is the WEBSITE's home
    // page, not the viewer — the offline fallback would have shown the wrong site. The
    // offline document is now the garment page the visitor opened (see
    // serviceWorkerSource). `/index.html` was never right: no navigation asks for it
    // by that name, so the fallback would miss while looking successful.
    const shell = shellFromBundle(bundle())
    expect(shell).not.toContain('/')
    expect(shell).not.toContain('/index.html')
  })

  it('carries the two immutable runtime files the decision record names', () => {
    const shell = shellFromBundle(bundle())
    for (const path of UNHASHED_SHELL) expect(shell).toContain(path)
  })

  /**
   * ⚠️ THE ASSERTION THIS MODULE EXISTS TO EARN.
   *
   * `docs/DECISION-OFFLINE-SCOPE.md` is a recorded owner decision that the 53.69 MB
   * of garments are NOT precached, for four measured reasons. Without this, a later
   * "let's make it work offline properly" reaches a trade-show phone as 53.69 MB of
   * background download, and nothing else in the repo would notice.
   */
  it('NEVER includes a garment, and never the 1.0 MB renderer', () => {
    const shell = shellFromBundle(bundle())
    expect(shell.filter((path) => path.endsWith('.glb'))).toEqual([])
    expect(
      shell.filter((path) => path.includes('model-viewer')),
      'model-viewer is a DYNAMIC import so a visitor who never renders 3D never pays for it',
    ).toEqual([])
  })

  it('does not follow dynamic imports even when they are reachable statically too', () => {
    // NEGATIVE CONTROL on the traversal itself: make the same chunk a STATIC import
    // and it must now appear. Without this, `shellFromBundle` returning a fixed list
    // would pass the assertion above while measuring nothing.
    const withStatic = bundle()
    withStatic['assets/index-AAAA.js'].imports.push('assets/model-viewer-DDDD.js')
    expect(shellFromBundle(withStatic)).toContain('/assets/model-viewer-DDDD.js')
  })

  it('refuses a bundle with no entry rather than emitting an empty shell', () => {
    expect(() => shellFromBundle({})).toThrow(/no entry chunk/)
  })
})

describe('serviceWorkerVersion', () => {
  it('changes when a hashed filename changes', () => {
    const a = serviceWorkerVersion(['/assets/index-AAAA.js'])
    const b = serviceWorkerVersion(['/assets/index-ZZZZ.js'])
    expect(a).not.toBe(b)
  })

  /**
   * ⚠️ The reason the version hashes CONTENT and not just names.
   *
   * `/meshopt_decoder.js` and `/env/studio-soft.hdr` are immutable but NOT
   * content-hashed — `dist/_headers` says so in its own comment. If the version
   * ignored their bytes, a decoder bump would leave the service worker
   * byte-identical, so the browser would never re-install it and the stale decoder
   * would be served from cache forever. A cache that cannot be invalidated is worse
   * than no cache.
   */
  it('changes when an UNHASHED file changes, with the same filename', () => {
    const shell = ['/meshopt_decoder.js']
    const before = serviceWorkerVersion(shell, { '/meshopt_decoder.js': 'v1' })
    const after = serviceWorkerVersion(shell, { '/meshopt_decoder.js': 'v2' })
    expect(after, 'a decoder bump must invalidate the cache').not.toBe(before)
  })

  it('is stable for identical input, so an unchanged build does not churn the cache', () => {
    const shell = ['/assets/index-AAAA.js', '/meshopt_decoder.js']
    const contents = { '/meshopt_decoder.js': 'same' }
    expect(serviceWorkerVersion(shell, contents)).toBe(serviceWorkerVersion(shell, contents))
    // Order must not matter — the caller sorts, but the hash must not depend on it.
    expect(serviceWorkerVersion([...shell].reverse(), contents)).toBe(
      serviceWorkerVersion(shell, contents),
    )
  })
})

describe('serviceWorkerSource', () => {
  const source = () =>
    serviceWorkerSource({ shell: shellFromBundle(bundle()), version: 'abc123' }) as string

  it('contains no backtick', () => {
    // It is emitted from a template literal in sw.mjs, so one backtick inside would
    // end that literal early — and the resulting error names something else
    // entirely. Recorded against review-server.ts in the pipeline's CLAUDE.md.
    expect(swSourceHasNoBacktick(source())).toBe(true)
  })

  /**
   * ⚠️ NETWORK-FIRST FOR NAVIGATIONS, asserted rather than reviewed.
   *
   * Reason 4 of docs/DECISION-OFFLINE-SCOPE.md: `shouldReturnNotFound()` and the
   * `no-transform` handling live in the Cloudflare Worker. Serving a navigation from
   * cache returns 200 without reaching the edge, silently regressing the 404
   * semantics for humans while crawlers stay correct — the hardest kind of bug to
   * see. A cache-first navigation would be measurably faster and wrong.
   */
  it('answers navigations from the network first, with cache only as a fallback', () => {
    const text = source()
    const navigation = text.slice(text.indexOf("request.mode === 'navigate'"))
    const fetchAt = navigation.indexOf('fetch(request)')
    const cacheAt = navigation.indexOf('caches.match')
    expect(fetchAt, 'the navigation branch must call fetch').toBeGreaterThanOrEqual(0)
    expect(cacheAt, 'the navigation branch must have a cache fallback').toBeGreaterThan(fetchAt)
    expect(navigation).toContain('.catch(')
  })

  /**
   * The offline page is the garment page the visitor OPENED, fetched at install.
   *
   * On wear-run.com the worker's scope is `/products/` and `/` is the website's home
   * page (2026-09-28), so a fixed `/` would show the wrong site offline. Every garment
   * page is the viewer's own index.html under its address, so the page the visitor is
   * on is a correct shell by construction. The old viewer host (scope `/`) keeps none:
   * since 2026-09-28 it only forwards, and its `/` fetch was refused by connect-src (VIEWER-S).
   */
  it('keeps the page the visitor opened as the offline page, inside its own scope', () => {
    const text = source()
    expect(text).toContain('self.clients.matchAll')
    expect(text).toContain('client.url.startsWith(self.registration.scope)')
    expect(text).not.toContain("? '/' :")
    // A redirected or foreign response replayed for a navigation is refused by the
    // browser, so only a plain same-origin 200 may become the offline page.
    expect(text).toContain('!response.redirected')
    const navigation = text.slice(text.indexOf("request.mode === 'navigate'"))
    expect(navigation).toContain('caches.match(OFFLINE_DOCUMENT')
  })

  it('ignores cross-origin requests, which is where every garment and payload lives', () => {
    expect(source()).toContain('url.origin !== self.location.origin')
  })

  it('refuses a .glb even same-origin', () => {
    expect(source()).toContain(".endsWith('.glb')")
  })

  it('only handles GET', () => {
    expect(source()).toContain("request.method !== 'GET'")
  })

  it('deletes its own older caches and no one else’s', () => {
    const text = source()
    expect(text).toContain(`key.startsWith(${JSON.stringify(CACHE_PREFIX)})`)
    expect(text).toContain('key !== CACHE')
  })

  it('stores only complete same-origin 200s', () => {
    // A cached opaque or 206 response is replayed forever as a broken asset.
    const text = source()
    expect(text).toContain('response.ok')
    expect(text).toContain("response.type === 'basic'")
  })

  it('bakes the version in, so a changed shell re-installs the worker', () => {
    const a = serviceWorkerSource({ shell: ['/'], version: 'aaa' }) as string
    const b = serviceWorkerSource({ shell: ['/'], version: 'bbb' }) as string
    expect(a).not.toBe(b)
  })

  it('is valid JavaScript', () => {
    // Cheapest possible guard against the backtick class of defect and against a
    // stray interpolation: compile it. `new vm.Script` parses without running —
    // deliberately not `new Function`, which is the same check through an
    // eval-shaped API that static analysis is right to flag.
    expect(() => new Script(source())).not.toThrow()
  })
})

/**
 * 2026-10-21: a chunk a deploy deleted is answered by the SPA fallback as `200 text/html`
 * (measured live). Stored under the chunk's own URL, that page would stand in for the script
 * until the next worker version. Run the GENERATED worker, not a string search, both ways.
 */
describe('the generated worker, run', () => {
  const source = () =>
    serviceWorkerSource({ shell: shellFromBundle(bundle()), version: 'abc123' }) as string

  async function fetchThroughWorker(
    contentType: string,
    options?: {
      url?: string
      mode?: string
      scope?: string
      body?: string
      ok?: boolean
      redirected?: boolean
      type?: string
      putError?: Error
    },
  ): Promise<{
    stored: string[]
    storedResponses: Map<string, Response>
    waitUntilPromises: Promise<unknown>[]
    answered: Response
  }> {
    const listeners: Record<string, (event: unknown) => void> = {}
    const stored: string[] = []
    const storedResponses = new Map<string, Response>()
    const cache = {
      put: (request: string | { url: string }, value: Response) => {
        if (options?.putError) return Promise.reject(options.putError)
        const key = typeof request === 'string' ? request : request.url
        stored.push(key)
        storedResponses.set(key, value)
        return Promise.resolve()
      },
      addAll: () => Promise.resolve(),
    }
    const headers = new Headers({ 'content-type': contentType })
    if (options?.body !== undefined) {
      headers.set('content-length', String(options.body.length))
    }
    const makeMockResponse = () => ({
      ok: options?.ok ?? true,
      status: options?.ok === false ? 404 : 200,
      statusText: options?.ok === false ? 'Not Found' : 'OK',
      type: options?.type ?? 'basic',
      redirected: options?.redirected ?? false,
      headers,
      text: () => Promise.resolve(options?.body ?? ''),
      clone() {
        return makeMockResponse()
      },
    })
    const response = makeMockResponse()
    const scope = options?.scope ?? 'https://wear-run.com/products/'
    const context = {
      self: {
        addEventListener: (name: string, fn: (event: unknown) => void) => {
          listeners[name] = fn
        },
        location: { origin: new URL(scope).origin },
        registration: { scope },
        clients: { matchAll: () => Promise.resolve([]) },
        skipWaiting: () => Promise.resolve(),
      },
      caches: {
        match: () => Promise.resolve(undefined),
        open: () => Promise.resolve(cache),
        keys: () => Promise.resolve([]),
      },
      fetch: () => Promise.resolve(response),
      URL,
      Headers,
      Response,
      Promise,
    }
    new Script(source()).runInNewContext(context)
    let answeredPromise: Promise<Response> = Promise.resolve(response as unknown as Response)
    const waitUntilPromises: Promise<unknown>[] = []
    listeners.fetch({
      request: {
        url: options?.url ?? 'https://wear-run.com/assets/model-viewer-OLDHASH.js',
        method: 'GET',
        mode: options?.mode ?? 'cors',
      },
      respondWith: (p: Promise<Response>) => {
        answeredPromise = p
      },
      waitUntil: (p: Promise<unknown>) => {
        waitUntilPromises.push(p)
      },
    })
    const answered = await answeredPromise
    await Promise.all(waitUntilPromises)
    return { stored, storedResponses, waitUntilPromises, answered }
  }

  it('does not store the HTML page that stands in for a deleted chunk', async () => {
    const result = await fetchThroughWorker('text/html; charset=utf-8')
    expect(result.stored).toEqual([])
    expect(result.waitUntilPromises).toHaveLength(0)
  })

  it('still stores a real script and awaits the write in event.waitUntil() (negative control)', async () => {
    const result = await fetchThroughWorker('text/javascript')
    expect(result.stored).toEqual(['https://wear-run.com/assets/model-viewer-OLDHASH.js'])
    expect(result.waitUntilPromises).toHaveLength(1)
  })

  it('catches storage quota errors inside event.waitUntil() for runtime asset writes', async () => {
    const result = await fetchThroughWorker('text/javascript', {
      putError: new Error('QuotaExceededError'),
    })
    expect(result.waitUntilPromises).toHaveLength(1)
    expect(result.stored).toEqual([])
    expect(result.answered.ok).toBe(true)
  })

  it('refreshes OFFLINE_DOCUMENT (stripped) via event.waitUntil() on successful in-scope navigation', async () => {
    const html =
      '<!doctype html><html><head>' +
      '<script type="module" src="/assets/index-AAAA.js"></script>' +
      '<script type="application/json" id="viewer-payload" data-path="/api/public/viewer/rxps/wine" data-for="person">{"product":"rxps"}</script>' +
      '</head><body></body></html>'
    const result = await fetchThroughWorker('text/html; charset=utf-8', {
      url: 'https://wear-run.com/products/rxps/wine',
      mode: 'navigate',
      body: html,
    })
    expect(result.waitUntilPromises).toHaveLength(1)
    expect(result.stored).toEqual(['https://wear-run.com/products/__offline-document'])
    // The live browser response keeps its embedded payload for first paint.
    expect(await result.answered.text()).toContain('id="viewer-payload"')
    // The cached OFFLINE_DOCUMENT strips the payload and drops content-length.
    const cached = result.storedResponses.get('https://wear-run.com/products/__offline-document')
    expect(cached).toBeDefined()
    expect(cached?.headers.get('content-length')).toBeNull()
    const cachedHtml = await cached?.text()
    expect(cachedHtml).not.toContain('viewer-payload')
    expect(cachedHtml).not.toContain('{"product":"rxps"}')
    expect(cachedHtml).toContain('<script type="module" src="/assets/index-AAAA.js"></script>')
  })

  it('does not refresh OFFLINE_DOCUMENT on 404, redirect, non-HTML, out-of-scope, or scope "/" navigations', async () => {
    const cases = [
      { url: 'https://wear-run.com/products/rxps/missing', ok: false, contentType: 'text/html' },
      {
        url: 'https://wear-run.com/products/rxps/wine',
        redirected: true,
        contentType: 'text/html',
      },
      { url: 'https://wear-run.com/products/rxps/wine', contentType: 'application/json' },
      { url: 'https://wear-run.com/about', contentType: 'text/html' },
      {
        url: 'https://viewer.wear-run.help/rxps/wine',
        scope: 'https://viewer.wear-run.help/',
        contentType: 'text/html',
      },
    ]
    for (const c of cases) {
      const result = await fetchThroughWorker(c.contentType, {
        url: c.url,
        mode: 'navigate',
        scope: c.scope,
        ok: c.ok,
        redirected: c.redirected,
        body: '<html></html>',
      })
      expect(result.stored, c.url).toEqual([])
      expect(result.waitUntilPromises, c.url).toHaveLength(0)
    }
  })

  it('catches storage quota errors inside event.waitUntil() on navigation refresh', async () => {
    const result = await fetchThroughWorker('text/html; charset=utf-8', {
      url: 'https://wear-run.com/products/rxps/wine',
      mode: 'navigate',
      body: '<html><script type="module" src="/assets/index-AAAA.js"></script></html>',
      putError: new Error('QuotaExceededError'),
    })
    expect(result.waitUntilPromises).toHaveLength(1)
    expect(result.stored).toEqual([])
    expect(result.answered.ok).toBe(true)
  })
})

/**
 * The install step, run: both the offline page (11 Dec 2026, Sentry VIEWER-S) and precached
 * SHELL validation. On the old viewer host (scope `/`) the worker fell back to fetching `/`,
 * which answers 301 to wear-run.com/products and was refused by the worker's own connect-src.
 * And for SHELL assets, Cloudflare Workers Static Assets returns 200 text/html for missing
 * chunks (SPA fallback) and captive portals do the same; writing any of those to CACHE would
 * poison an immutable entry until VERSION changes.
 */
describe('the generated worker, installing', () => {
  const shell = shellFromBundle(bundle())
  const source = () => serviceWorkerSource({ shell, version: 'abc123' }) as string

  interface MockResponseInit {
    ok?: boolean
    status?: number
    statusText?: string
    type?: string
    redirected?: boolean
    contentType?: string | null
    contentLength?: string
    body?: string
  }

  function makeResponse(init: MockResponseInit = {}) {
    const headers = new Headers()
    if (init.contentType !== null) {
      headers.set('content-type', init.contentType ?? 'text/javascript')
    }
    if (init.contentLength !== undefined) {
      headers.set('content-length', init.contentLength)
    }
    const body = init.body ?? ''
    const create = () => ({
      ok: init.ok ?? true,
      status: init.status ?? (init.ok === false ? 404 : 200),
      statusText: init.statusText ?? (init.ok === false ? 'Not Found' : 'OK'),
      type: init.type ?? 'basic',
      redirected: init.redirected ?? false,
      headers,
      text: () => Promise.resolve(body),
      clone: () => create(),
    })
    return create()
  }

  async function install(
    scope: string,
    openedUrls: string[],
    responseFor?: (pathname: string, href: string) => MockResponseInit,
    priorCaches?: Record<string, Record<string, MockResponseInit>>,
  ) {
    const listeners: Record<string, (event: unknown) => void> = {}
    const fetched: string[] = []
    const fetchCalls: Array<{ url: string; init?: RequestInit }> = []
    const stored: string[] = []
    const storedResponses = new Map<string, Response>()
    let skipWaitingCalled = false
    let fetchOverride: ((url: string, init?: RequestInit) => Promise<unknown>) | null = null

    const cacheStore = new Map<string, Map<string, Response>>()
    if (priorCaches) {
      for (const [cacheName, entries] of Object.entries(priorCaches)) {
        const map = new Map<string, Response>()
        for (const [key, init] of Object.entries(entries)) {
          map.set(key, makeResponse(init) as unknown as Response)
        }
        cacheStore.set(cacheName, map)
      }
    }

    const mockFetch = (url: string, init?: RequestInit) => {
      if (fetchOverride) return fetchOverride(url, init)
      const resolved = new URL(url, scope)
      fetched.push(resolved.href)
      fetchCalls.push({ url: resolved.href, init })
      const initResponse = responseFor ? responseFor(resolved.pathname, resolved.href) : {}
      return Promise.resolve(makeResponse(initResponse))
    }

    const openCache = (name: string) => {
      let map = cacheStore.get(name)
      if (!map) {
        map = new Map<string, Response>()
        cacheStore.set(name, map)
      }
      return {
        put: (key: string | { url: string }, value: Response) => {
          const keyStr = typeof key === 'string' ? key : key.url
          stored.push(keyStr)
          storedResponses.set(keyStr, value)
          map.set(keyStr, value)
          return Promise.resolve()
        },
        match: (key: string | { url: string }) => {
          const keyStr = typeof key === 'string' ? key : key.url
          return Promise.resolve(map.get(keyStr))
        },
        // Mimic the browser Cache.prototype.addAll: it only checks response.ok and does NOT
        // reject 200 text/html, redirects, or opaque responses. That lets the tests below fail
        // the same way production would if install reverted to cache.addAll(SHELL).
        addAll: (paths: string[]) =>
          Promise.all(
            paths.map((path) =>
              mockFetch(path).then((response) => {
                if (!(response as { ok: boolean }).ok)
                  throw new TypeError('addAll: non-ok response')
                return openCache(name).put(path, response as Response)
              }),
            ),
          ),
      }
    }

    const origin = new URL(scope).origin
    const context = {
      self: {
        addEventListener: (name: string, fn: (event: unknown) => void) => {
          listeners[name] = fn
        },
        location: { origin },
        registration: { scope },
        clients: {
          matchAll: () => Promise.resolve(openedUrls.map((url) => ({ url }))),
          claim: () => Promise.resolve(),
        },
        skipWaiting: () => {
          skipWaitingCalled = true
          return Promise.resolve()
        },
      },
      caches: {
        match: (key: string | { url: string }, opts?: { cacheName?: string }) => {
          const keyStr = typeof key === 'string' ? key : key.url
          if (opts?.cacheName) {
            return Promise.resolve(cacheStore.get(opts.cacheName)?.get(keyStr))
          }
          for (const map of cacheStore.values()) {
            const found = map.get(keyStr)
            if (found) return Promise.resolve(found)
          }
          return Promise.resolve(undefined)
        },
        open: (name: string) => Promise.resolve(openCache(name)),
        keys: () => Promise.resolve([...cacheStore.keys()]),
        delete: (name: string) => Promise.resolve(cacheStore.delete(name)),
      },
      fetch: mockFetch,
      URL,
      Headers,
      Response,
      Promise,
      Error,
    }
    new Script(source()).runInNewContext(context)
    let done: Promise<unknown> = Promise.resolve()
    listeners.install({
      waitUntil: (p: Promise<unknown>) => {
        done = p
      },
    })
    let error: unknown = null
    try {
      await done
    } catch (caught) {
      error = caught
    }

    async function activate() {
      let activateDone: Promise<unknown> = Promise.resolve()
      listeners.activate({
        waitUntil: (p: Promise<unknown>) => {
          activateDone = p
        },
      })
      await activateDone
    }

    async function navigate(
      url: string,
      fetchImpl: (url: string, init?: RequestInit) => Promise<unknown>,
    ) {
      fetchOverride = fetchImpl
      let answered: Promise<Response> = Promise.resolve(Response.error())
      const waitUntilPromises: Promise<unknown>[] = []
      listeners.fetch({
        request: { url, method: 'GET', mode: 'navigate' },
        respondWith: (p: Promise<Response>) => {
          answered = p
        },
        waitUntil: (p: Promise<unknown>) => {
          waitUntilPromises.push(p)
        },
      })
      const response = await answered
      await Promise.all(waitUntilPromises)
      fetchOverride = null
      return response
    }

    return {
      fetched,
      fetchCalls,
      stored,
      storedResponses,
      cacheStore,
      skipWaitingCalled,
      error,
      activate,
      navigate,
    }
  }

  it('fetches nothing for an offline page on the old viewer host, which only forwards', async () => {
    // No window is open there in practice (every page 301s), and even one that is (a tab on
    // /sw.js) is not a garment page.
    const expectedShellUrls = shell.map(
      (path) => new URL(path, 'https://viewer.wear-run.help/').href,
    )
    for (const opened of [[], ['https://viewer.wear-run.help/sw.js']]) {
      const { fetched, stored, error } = await install('https://viewer.wear-run.help/', opened)
      expect(error).toBeNull()
      expect(fetched, `opened: ${opened.join(',') || 'none'}`).toEqual(expectedShellUrls)
      expect(stored).toEqual(shell)
    }
  })

  // NEGATIVE CONTROL, run both ways: on wear-run.com the garment page the visitor opened is
  // still fetched and kept as the offline page.
  it('still keeps the opened garment page on wear-run.com', async () => {
    const expectedShellUrls = shell.map(
      (path) => new URL(path, 'https://wear-run.com/products/').href,
    )
    const { fetched, stored, skipWaitingCalled, error } = await install(
      'https://wear-run.com/products/',
      ['https://wear-run.com/products/rxps/wine'],
      (pathname) =>
        pathname === '/products/rxps/wine' ? { contentType: 'text/html; charset=utf-8' } : {},
    )
    expect(error).toBeNull()
    expect(skipWaitingCalled).toBe(true)
    expect(fetched).toEqual([...expectedShellUrls, 'https://wear-run.com/products/rxps/wine'])
    expect(stored).toEqual([...shell, 'https://wear-run.com/products/__offline-document'])
  })

  it('rejects install and writes nothing when a SHELL asset returns text/html', async () => {
    for (const contentType of ['text/html; charset=utf-8', 'TEXT/HTML; charset=utf-8']) {
      const { stored, skipWaitingCalled, error } = await install(
        'https://wear-run.com/products/',
        ['https://wear-run.com/products/rxps/wine'],
        (pathname) => (pathname === '/assets/index-AAAA.js' ? { contentType } : {}),
      )
      expect(error, `content-type: ${contentType}`).toBeInstanceOf(Error)
      expect(stored).toEqual([])
      expect(skipWaitingCalled).toBe(false)
    }
  })

  it('rejects install and writes nothing when a SHELL asset is redirected', async () => {
    const { stored, skipWaitingCalled, error } = await install(
      'https://wear-run.com/products/',
      ['https://wear-run.com/products/rxps/wine'],
      (pathname) => (pathname === '/meshopt_decoder.js' ? { redirected: true } : {}),
    )
    expect(error).toBeInstanceOf(Error)
    expect(stored).toEqual([])
    expect(skipWaitingCalled).toBe(false)
  })

  it('rejects install and writes nothing when a SHELL asset is non-basic', async () => {
    const { stored, skipWaitingCalled, error } = await install(
      'https://wear-run.com/products/',
      ['https://wear-run.com/products/rxps/wine'],
      (pathname) => (pathname === '/env/studio-soft.hdr' ? { type: 'opaque' } : {}),
    )
    expect(error).toBeInstanceOf(Error)
    expect(stored).toEqual([])
    expect(skipWaitingCalled).toBe(false)
  })

  it('rejects install and writes nothing when a SHELL asset returns a non-200 status', async () => {
    const { stored, skipWaitingCalled, error } = await install(
      'https://wear-run.com/products/',
      ['https://wear-run.com/products/rxps/wine'],
      (pathname) => (pathname === '/assets/react-BBBB.js' ? { ok: false } : {}),
    )
    expect(error).toBeInstanceOf(Error)
    expect(stored).toEqual([])
    expect(skipWaitingCalled).toBe(false)
  })

  it('stores all SHELL assets when every response passes validation, including missing content-type', async () => {
    const { stored, skipWaitingCalled, error } = await install(
      'https://wear-run.com/products/',
      [],
      (pathname) => (pathname === '/env/studio-soft.hdr' ? { contentType: null } : {}),
    )
    expect(error).toBeNull()
    expect(stored).toEqual(shell)
    expect(skipWaitingCalled).toBe(true)
  })

  it('fetches UNHASHED_SHELL with { cache: "reload" } and leaves /assets/* with default cache behavior', async () => {
    const { fetchCalls, error } = await install('https://wear-run.com/products/', [])
    expect(error).toBeNull()
    for (const path of UNHASHED_SHELL) {
      const call = fetchCalls.find((c) => new URL(c.url).pathname === path)
      expect(call, path).toBeDefined()
      expect(call?.init, path).toEqual({ cache: 'reload' })
    }
    const assetCalls = fetchCalls.filter((c) => new URL(c.url).pathname.startsWith('/assets/'))
    expect(assetCalls.length).toBeGreaterThan(0)
    for (const call of assetCalls) {
      expect(call.init, call.url).toBeUndefined()
    }
  })

  it('strips embedded viewer-payload script blocks and content-length from cached OFFLINE_DOCUMENT', async () => {
    const html =
      '<!doctype html><html><head>' +
      '<script type="module" src="/assets/index-AAAA.js"></script>' +
      '<script type="application/json" id="viewer-payload" data-path="/api/public/viewer/rxps/wine" data-for="person">{"product":"rxps"}</script>' +
      '<SCRIPT ID="viewer-payload">{"second":true}</SCRIPT>' +
      '<script data-id="viewer-payload">keep()</script>' +
      '</head><body></body></html>'
    const { storedResponses, error } = await install(
      'https://wear-run.com/products/',
      ['https://wear-run.com/products/rxps/wine'],
      (pathname) =>
        pathname === '/products/rxps/wine'
          ? {
              contentType: 'text/html; charset=utf-8',
              contentLength: String(html.length),
              body: html,
            }
          : {},
    )
    expect(error).toBeNull()
    const cached = storedResponses.get('https://wear-run.com/products/__offline-document')
    expect(cached).toBeDefined()
    expect(cached?.headers.get('content-length')).toBeNull()
    const cachedHtml = await cached?.text()
    expect(cachedHtml).not.toContain(' id="viewer-payload"')
    expect(cachedHtml).not.toContain(' ID="viewer-payload"')
    expect(cachedHtml).not.toContain('{"product":"rxps"}')
    expect(cachedHtml).not.toContain('{"second":true}')
    expect(cachedHtml).toContain('<script type="module" src="/assets/index-AAAA.js"></script>')
    expect(cachedHtml).toContain('<script data-id="viewer-payload">keep()</script>')
  })

  it('tries subsequent open in-scope clients when an earlier client returns 404 or redirect', async () => {
    const { fetched, stored, error } = await install(
      'https://wear-run.com/products/',
      [
        'https://wear-run.com/products/deleted/colour',
        'https://wear-run.com/products/old/redirect',
        'https://wear-run.com/products/rxps/wine',
      ],
      (pathname) => {
        if (pathname === '/products/deleted/colour') {
          return { ok: false, contentType: 'text/html; charset=utf-8' }
        }
        if (pathname === '/products/old/redirect') {
          return { redirected: true, contentType: 'text/html; charset=utf-8' }
        }
        if (pathname === '/products/rxps/wine') {
          return {
            contentType: 'text/html; charset=utf-8',
            body: '<html><script type="module" src="/assets/index-AAAA.js"></script></html>',
          }
        }
        return {}
      },
    )
    expect(error).toBeNull()
    expect(fetched).toContain('https://wear-run.com/products/deleted/colour')
    expect(fetched).toContain('https://wear-run.com/products/old/redirect')
    expect(fetched).toContain('https://wear-run.com/products/rxps/wine')
    expect(stored).toContain('https://wear-run.com/products/__offline-document')
  })

  it('carries over OFFLINE_DOCUMENT from a prior run-shell-* cache on background update and survives activate', async () => {
    const priorHtml =
      '<!doctype html><html><head>' +
      '<script type="module" src="/assets/index-AAAA.js"></script>' +
      '<script type="application/json" id="viewer-payload">{"stale":true}</script>' +
      '</head><body></body></html>'
    const offlineKey = 'https://wear-run.com/products/__offline-document'
    const { stored, cacheStore, error, activate, navigate } = await install(
      'https://wear-run.com/products/',
      [],
      undefined,
      {
        'run-shell-old': {
          [offlineKey]: {
            contentType: 'text/html; charset=utf-8',
            contentLength: String(priorHtml.length),
            body: priorHtml,
          },
        },
      },
    )
    expect(error).toBeNull()
    expect(stored).toContain(offlineKey)

    await activate()
    expect(cacheStore.has('run-shell-old')).toBe(false)

    const offlineResponse = await navigate('https://wear-run.com/products/rxps/wine', () =>
      Promise.reject(new TypeError('Failed to fetch')),
    )
    expect(offlineResponse.type).not.toBe('error')
    expect(offlineResponse.status).toBe(200)
    expect(offlineResponse.headers.get('content-length')).toBeNull()
    const body = await offlineResponse.text()
    expect(body).toContain('/assets/index-AAAA.js')
    expect(body).not.toContain('viewer-payload')
  })

  it('skips carryover when prior OFFLINE_DOCUMENT references a stale entry hash, then refreshes on next online navigation', async () => {
    const staleHtml =
      '<!doctype html><html><head><script type="module" src="/assets/index-STALE.js"></script></head></html>'
    const freshHtml =
      '<!doctype html><html><head><script type="module" src="/assets/index-AAAA.js"></script></head></html>'
    const offlineKey = 'https://wear-run.com/products/__offline-document'
    const { stored, error, activate, navigate } = await install(
      'https://wear-run.com/products/',
      [],
      undefined,
      {
        'run-shell-old': {
          [offlineKey]: {
            contentType: 'text/html; charset=utf-8',
            body: staleHtml,
          },
        },
      },
    )
    expect(error).toBeNull()
    expect(stored).not.toContain(offlineKey)

    await activate()

    const beforeOnline = await navigate('https://wear-run.com/products/rxps/wine', () =>
      Promise.reject(new TypeError('Failed to fetch')),
    )
    expect(beforeOnline.type).toBe('error')

    const online = await navigate('https://wear-run.com/products/rxps/wine', () =>
      Promise.resolve(makeResponse({ contentType: 'text/html; charset=utf-8', body: freshHtml })),
    )
    expect(online.ok).toBe(true)

    const afterOnline = await navigate('https://wear-run.com/products/rxps/wine', () =>
      Promise.reject(new TypeError('Failed to fetch')),
    )
    expect(afterOnline.type).not.toBe('error')
    expect(await afterOnline.text()).toContain('/assets/index-AAAA.js')
  })
})

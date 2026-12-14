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
  it('walks the entry chunk and takes its stylesheet', () => {
    const shell = shellFromBundle(bundle())
    expect(shell).toContain('/assets/index-AAAA.js')
    expect(shell).toContain('/assets/react-BBBB.js')
    expect(shell).toContain('/assets/rolldown-runtime-CCCC.js')
    expect(shell).toContain('/assets/index-EEEE.css')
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

  async function fetchThroughWorker(contentType: string): Promise<string[]> {
    const listeners: Record<string, (event: unknown) => void> = {}
    const stored: string[] = []
    const cache = {
      put: (request: { url: string }) => {
        stored.push(request.url)
        return Promise.resolve()
      },
      addAll: () => Promise.resolve(),
    }
    const response = {
      ok: true,
      type: 'basic',
      redirected: false,
      headers: new Headers({ 'content-type': contentType }),
      clone() {
        return this
      },
    }
    const context = {
      self: {
        addEventListener: (name: string, fn: (event: unknown) => void) => {
          listeners[name] = fn
        },
        location: { origin: 'https://wear-run.com' },
        registration: { scope: 'https://wear-run.com/products/' },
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
      Response,
      Promise,
    }
    new Script(source()).runInNewContext(context)
    let answered: Promise<unknown> = Promise.resolve()
    listeners.fetch({
      request: {
        url: 'https://wear-run.com/assets/model-viewer-OLDHASH.js',
        method: 'GET',
        mode: 'cors',
      },
      respondWith: (p: Promise<unknown>) => {
        answered = p
      },
    })
    await answered
    await new Promise((r) => setTimeout(r, 0)) // the put is chained after the answer
    return stored
  }

  it('does not store the HTML page that stands in for a deleted chunk', async () => {
    expect(await fetchThroughWorker('text/html; charset=utf-8')).toEqual([])
  })

  it('still stores a real script (negative control)', async () => {
    expect(await fetchThroughWorker('text/javascript')).toEqual([
      'https://wear-run.com/assets/model-viewer-OLDHASH.js',
    ])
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
    type?: string
    redirected?: boolean
    contentType?: string | null
  }

  function makeResponse(init: MockResponseInit = {}) {
    const headers = new Headers()
    if (init.contentType !== null) {
      headers.set('content-type', init.contentType ?? 'text/javascript')
    }
    return {
      ok: init.ok ?? true,
      type: init.type ?? 'basic',
      redirected: init.redirected ?? false,
      headers,
    }
  }

  async function install(
    scope: string,
    openedUrls: string[],
    responseFor?: (pathname: string, href: string) => MockResponseInit,
  ) {
    const listeners: Record<string, (event: unknown) => void> = {}
    const fetched: string[] = []
    const stored: string[] = []
    let skipWaitingCalled = false
    const mockFetch = (url: string) => {
      const resolved = new URL(url, scope)
      fetched.push(resolved.href)
      const init = responseFor ? responseFor(resolved.pathname, resolved.href) : {}
      return Promise.resolve(makeResponse(init))
    }
    const cache = {
      put: (key: string) => {
        stored.push(key)
        return Promise.resolve()
      },
      // Mimic the browser Cache.prototype.addAll: it only checks response.ok and does NOT
      // reject 200 text/html, redirects, or opaque responses. That lets the tests below fail
      // the same way production would if install reverted to cache.addAll(SHELL).
      addAll: (paths: string[]) =>
        Promise.all(
          paths.map((path) =>
            mockFetch(path).then((response) => {
              if (!response.ok) throw new TypeError('addAll: non-ok response')
              return cache.put(path)
            }),
          ),
        ),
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
        match: () => Promise.resolve(undefined),
        open: () => Promise.resolve(cache),
        keys: () => Promise.resolve([]),
      },
      fetch: mockFetch,
      URL,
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
    return { fetched, stored, skipWaitingCalled, error }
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
})

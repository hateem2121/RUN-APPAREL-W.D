import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ViewerApiSuccess } from '@run-apparel/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LLMS_TXT_LINK } from './documentHeaders'
import worker from './index'
import { RU_SHELL, SHELL_SELECTORS } from './pageLanguage'
import { RUSSIAN_ASSETS } from './russianAssets'
import { workerResponseHeaders } from './securityHeaders'

// worker/tsconfig.test.json loads DOM lib for DOMParser/jsdom tests alongside
// @cloudflare/workers-types; DOM's CacheStorage lacks Cloudflare's `.default`.
declare global {
  interface CacheStorage {
    readonly default: Cache
  }
}

const CRAWLER_UA = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'
const REAL_INDEX_HTML = readFileSync(join(import.meta.dirname, '..', 'index.html'), 'utf8')
const SHELL_HTML =
  '<!doctype html><html lang="en"><head><title>RUN APPAREL — 3D Product Reference</title></head><body><div id="root"></div></body></html>'

function samplePayload(): ViewerApiSuccess {
  const wine = {
    variantId: 'RXPS-WINE',
    displayName: 'Wine',
    slug: 'wine',
    sequence: 1,
    poster: {
      url: 'https://media.wear-run.com/rxps-wine-poster.webp',
      alt: 'X-MILO PRO SKIN-SUIT in Wine',
      width: 1200,
      height: 1500,
      mimeType: 'image/webp',
    },
    render: null,
    glbUrl: null,
    glbBytes: null,
    isDefault: true,
    altText: 'X-MILO PRO SKIN-SUIT in Wine',
    hexSwatch: '#722f37',
  }
  return {
    product: {
      productCode: 'R-XPS',
      slug: 'rxps',
      productName: 'X-MILO PRO SKIN-SUIT',
      shortDescription: '',
      garmentType: "Women's Cycling Skinsuit",
      category: 'Sportswear',
      variantMode: 'single-glb-variants',
      glbUrl: 'https://media.wear-run.com/rxps.glb',
      glbBytes: 3_839_756,
      posterFallback: null,
      fabricComposition: '80% recycled polyester / 20% elastane',
      gsm: '160 GSM',
      performanceFeatures: [],
      garmentFit: 'Race fit',
      customisationIntroHtml: '',
      customisationSteps: [],
      camera: {
        frontCameraOrbit: '0deg 82deg 105%',
        backCameraOrbit: '180deg 82deg 105%',
        sideCameraOrbit: '90deg 82deg 105%',
        cameraTarget: 'auto auto auto',
        defaultFieldOfView: '30deg',
      },
      retiredMessage: '',
    },
    colourways: [wine],
    selectedColourway: wine,
    requestedColourwayUnavailable: false,
    fallbackMessage: null,
    siteSettings: {
      companyName: 'RUN APPAREL',
      email: 'hello@wear-run.help',
      whatsappNumber: '',
      temporaryWordmark: 'RUN',
      footerLine: '',
      legalLine: '',
    },
  }
}

function staticShellResponse(): Response {
  return new Response(SHELL_HTML, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      etag: '"static-shell-etag"',
      'last-modified': 'Sat, 14 Nov 2026 22:37:56 GMT',
      'cache-control': 'public, max-age=0, must-revalidate',
      'content-security-policy': "default-src 'self'",
    },
  })
}

class StubHTMLRewriter {
  private readonly handlers: Array<{
    selector: string
    handler: {
      element?: (el: {
        setAttribute: (name: string, value: string) => void
        setInnerContent: (content: string, opts?: { html?: boolean }) => void
        append: (content: string, opts?: { html?: boolean }) => void
        remove: () => void
      }) => void
    }
  }> = []

  on(
    selector: string,
    handler: {
      element?: (el: {
        setAttribute: (name: string, value: string) => void
        setInnerContent: (content: string, opts?: { html?: boolean }) => void
        append: (content: string, opts?: { html?: boolean }) => void
        remove: () => void
      }) => void
    },
  ) {
    this.handlers.push({ selector, handler })
    return this
  }

  transform(response: Response): Response {
    const handlers = this.handlers
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const html = await response.text()
        const doc = new DOMParser().parseFromString(html, 'text/html')
        for (const { selector, handler } of handlers) {
          for (const node of Array.from(doc.querySelectorAll(selector))) {
            handler.element?.({
              setAttribute(name, value) {
                node.setAttribute(name, value)
              },
              setInnerContent(content, opts) {
                if (opts?.html) node.innerHTML = content
                else node.textContent = content
              },
              append(content, opts) {
                if (opts?.html) node.insertAdjacentHTML('beforeend', content)
                else node.append(content)
              },
              remove() {
                node.remove()
              },
            })
          }
        }
        const out = `<!doctype html>${doc.documentElement.outerHTML}`
        controller.enqueue(new TextEncoder().encode(out))
        controller.close()
      },
    })
    return new Response(stream, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    })
  }
}

function stubCtx(): ExecutionContext {
  return {
    waitUntil: vi.fn(),
    passThroughOnException: vi.fn(),
  } as unknown as ExecutionContext
}

beforeEach(() => {
  vi.stubGlobal('HTMLRewriter', StubHTMLRewriter)
  vi.stubGlobal('caches', {
    default: {
      match: vi.fn(async () => undefined),
      put: vi.fn(async () => undefined),
    },
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('crawler garment fetch handler', () => {
  it('strips conditional request validators and drops static ETag/Last-Modified on recrawl', async () => {
    const assetRequests: Request[] = []
    const env = {
      ASSETS: {
        fetch: vi.fn(async (req: Request) => {
          assetRequests.push(req)
          // Simulate Static Assets answering 304 whenever conditional validators survive.
          if (req.headers.has('if-none-match') || req.headers.has('if-modified-since')) {
            return new Response(null, {
              status: 304,
              headers: {
                etag: '"static-shell-etag"',
                'last-modified': 'Sat, 14 Nov 2026 22:37:56 GMT',
              },
            })
          }
          return staticShellResponse()
        }),
      },
      CMS: {
        fetch: vi.fn(
          async () =>
            new Response(JSON.stringify(samplePayload()), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
        ),
      },
    }

    const request = new Request('https://wear-run.com/products/rxps/wine', {
      headers: {
        'user-agent': CRAWLER_UA,
        'if-none-match': '"static-shell-etag"',
        'if-modified-since': 'Sat, 14 Nov 2026 22:37:56 GMT',
        'accept-encoding': 'br, gzip',
      },
    })

    const res = await worker.fetch(request, env as never, stubCtx())

    expect(assetRequests).toHaveLength(1)
    expect(assetRequests[0]?.headers.get('if-none-match')).toBeNull()
    expect(assetRequests[0]?.headers.get('if-modified-since')).toBeNull()
    expect(res.status).toBe(200)
    expect(res.headers.get('etag')).toBeNull()
    expect(res.headers.get('last-modified')).toBeNull()
    expect(res.headers.get('vary')).toContain('User-Agent')
    expect(res.headers.get('cache-control')).toContain('no-transform')
    expect(res.headers.get('content-security-policy')).toBe("default-src 'self'")
  })

  it('returns 404 without static validators for a MISSING garment even on conditional recrawl', async () => {
    const assetRequests: Request[] = []
    const env = {
      ASSETS: {
        fetch: vi.fn(async (req: Request) => {
          assetRequests.push(req)
          if (req.headers.has('if-none-match') || req.headers.has('if-modified-since')) {
            return new Response(null, { status: 304 })
          }
          return staticShellResponse()
        }),
      },
      CMS: {
        fetch: vi.fn(async () => new Response('Not found', { status: 404 })),
      },
    }

    const request = new Request('https://wear-run.com/products/rxps/wine', {
      headers: {
        'user-agent': CRAWLER_UA,
        'if-none-match': '"static-shell-etag"',
        'if-modified-since': 'Sat, 14 Nov 2026 22:37:56 GMT',
        'accept-encoding': 'br, gzip',
      },
    })

    const res = await worker.fetch(request, env as never, stubCtx())

    expect(assetRequests).toHaveLength(1)
    expect(assetRequests[0]?.headers.get('if-none-match')).toBeNull()
    expect(assetRequests[0]?.headers.get('if-modified-since')).toBeNull()
    expect(res.status).toBe(404)
    expect(res.headers.get('etag')).toBeNull()
    expect(res.headers.get('last-modified')).toBeNull()
    expect(res.headers.get('vary')).toContain('User-Agent')
    expect(res.headers.get('cache-control')).toContain('no-transform')
    expect(res.headers.get('content-security-policy')).toBe("default-src 'self'")
  })

  it('returns 404 with localized Russian shell, Vary: User-Agent, and all five security headers for a missing /ru/products/* crawler GET', async () => {
    const { 'Content-Type': _plainText, ...securityHeaders } = workerResponseHeaders()
    const env = {
      ASSETS: {
        fetch: vi.fn(
          async () =>
            new Response(REAL_INDEX_HTML, {
              status: 200,
              headers: {
                'content-type': 'text/html; charset=utf-8',
                'cache-control': 'public, max-age=0, must-revalidate',
                etag: '"static-shell-etag"',
                'last-modified': 'Sat, 14 Nov 2026 22:37:56 GMT',
                ...securityHeaders,
              },
            }),
        ),
      },
      CMS: {
        fetch: vi.fn(async () => new Response('Not found', { status: 404 })),
      },
    }

    const request = new Request('https://wear-run.com/ru/products/nonexistent/wine', {
      headers: { 'user-agent': CRAWLER_UA },
    })

    const res = await worker.fetch(request, env as never, stubCtx())
    const html = await res.text()
    const doc = new DOMParser().parseFromString(html, 'text/html')

    expect(res.status).toBe(404)
    expect(doc.documentElement.getAttribute('lang')).toBe('ru')
    expect(doc.querySelector('title')?.textContent).toBe(RU_SHELL.title)
    expect(doc.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
      RU_SHELL.description,
    )
    expect(doc.querySelector('meta[property="og:locale"]')?.getAttribute('content')).toBe('ru_RU')
    expect(res.headers.get('vary')).toContain('User-Agent')
    expect(res.headers.get('cache-control')).toContain('no-transform')
    expect(res.headers.get('etag')).toBeNull()
    expect(res.headers.get('last-modified')).toBeNull()
    for (const [name, value] of Object.entries(securityHeaders)) {
      expect(res.headers.get(name), `missing security header ${name}`).toBe(value)
    }

    // HEAD skips HTMLRewriter and returns 404 with headers intact.
    const headRes = await worker.fetch(
      new Request('https://wear-run.com/ru/products/nonexistent/wine', {
        method: 'HEAD',
        headers: { 'user-agent': CRAWLER_UA },
      }),
      env as never,
      stubCtx(),
    )
    expect(headRes.status).toBe(404)
    expect(headRes.headers.get('vary')).toContain('User-Agent')
    for (const [name, value] of Object.entries(securityHeaders)) {
      expect(headRes.headers.get(name), `missing security header ${name} on HEAD`).toBe(value)
    }
  })

  it('returns a 304 asset response untouched without throwing when CMS returns a payload', async () => {
    const transformSpy = vi.fn(() => {
      throw new TypeError('HTMLRewriter should not run on 304')
    })
    vi.stubGlobal(
      'HTMLRewriter',
      class {
        on() {
          return this
        }
        transform = transformSpy
      },
    )

    const notModified = new Response(null, {
      status: 304,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    })
    const env = {
      ASSETS: { fetch: vi.fn(async () => notModified) },
      CMS: {
        fetch: vi.fn(
          async () =>
            new Response(JSON.stringify(samplePayload()), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
        ),
      },
    }

    const request = new Request('https://wear-run.com/products/rxps/wine', {
      headers: { 'user-agent': CRAWLER_UA },
    })

    const res = await worker.fetch(request, env as never, stubCtx())

    expect(res).toBe(notModified)
    expect(res.status).toBe(304)
    expect(transformSpy).not.toHaveBeenCalled()
  })

  it('returns a 304 asset response untouched without throwing when CMS returns 404 (MISSING)', async () => {
    const notModified = new Response(null, {
      status: 304,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    })
    const env = {
      ASSETS: { fetch: vi.fn(async () => notModified) },
      CMS: { fetch: vi.fn(async () => new Response('Not found', { status: 404 })) },
    }

    const request = new Request('https://wear-run.com/products/rxps/wine', {
      headers: { 'user-agent': CRAWLER_UA },
    })

    const res = await worker.fetch(request, env as never, stubCtx())

    expect(res).toBe(notModified)
    expect(res.status).toBe(304)
  })

  it('returns a 200 fallback shell on CMS failure even when crawler sends conditional headers', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const env = {
      ASSETS: {
        fetch: vi.fn(async (req: Request) => {
          if (req.headers.has('if-none-match') || req.headers.has('if-modified-since')) {
            return new Response(null, { status: 304 })
          }
          return staticShellResponse()
        }),
      },
      CMS: { fetch: vi.fn(async () => new Response('Unavailable', { status: 503 })) },
    }

    const request = new Request('https://wear-run.com/products/rxps/wine', {
      headers: {
        'user-agent': CRAWLER_UA,
        'if-none-match': '"static-shell-etag"',
        'if-modified-since': 'Sat, 14 Nov 2026 22:37:56 GMT',
      },
    })

    const res = await worker.fetch(request, env as never, stubCtx())

    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toContain('no-transform')
  })

  it('localizes the Russian shell and emits og:locale:alternate on Russian crawler GET', async () => {
    const env = {
      ASSETS: {
        fetch: vi.fn(
          async () =>
            new Response(REAL_INDEX_HTML, {
              status: 200,
              headers: {
                'content-type': 'text/html; charset=utf-8',
                'cache-control': 'public, max-age=0, must-revalidate',
              },
            }),
        ),
      },
      CMS: {
        fetch: vi.fn(
          async () =>
            new Response(JSON.stringify(samplePayload()), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
        ),
      },
    }

    const request = new Request('https://wear-run.com/ru/products/rxps/wine', {
      headers: { 'user-agent': CRAWLER_UA },
    })

    const res = await worker.fetch(request, env as never, stubCtx())
    const html = await res.text()
    const doc = new DOMParser().parseFromString(html, 'text/html')

    expect(res.status).toBe(200)
    expect(doc.documentElement.getAttribute('lang')).toBe('ru')
    expect(doc.querySelector('meta[property="og:locale"]')?.getAttribute('content')).toBe('ru_RU')
    expect(doc.querySelector('meta[property="og:locale:alternate"]')?.getAttribute('content')).toBe(
      'en_US',
    )
    const preloaderText = doc.querySelector('.preloader__inner')?.textContent ?? ''
    expect(preloaderText).toContain('Загружаем 3D-модель изделия.')
    expect(preloaderText).toContain('[ 3D-МОДЕЛЬ ИЗДЕЛИЯ ]')
    expect(preloaderText).toContain('Готовим…')
    expect(preloaderText).not.toContain('Loading the product reference.')
    expect(preloaderText).not.toContain('[ 3D PRODUCT REFERENCE ]')
    expect(preloaderText).not.toContain('PREPARING…')
    const noscriptContent = doc.querySelector('noscript')?.textContent ?? ''
    expect(noscriptContent).toContain('Для просмотра этой 3D-модели изделия нужен JavaScript')
    expect(noscriptContent).toContain('https://wear-run.com/ru/contact')
    expect(noscriptContent).not.toContain('This 3D garment reference needs JavaScript')
    expect(noscriptContent).not.toContain('https://wear-run.com/contact"')
  })

  it('emits og:locale en_US and og:locale:alternate ru_RU on English crawler GET', async () => {
    const env = {
      ASSETS: {
        fetch: vi.fn(
          async () =>
            new Response(REAL_INDEX_HTML, {
              status: 200,
              headers: {
                'content-type': 'text/html; charset=utf-8',
                'cache-control': 'public, max-age=0, must-revalidate',
              },
            }),
        ),
      },
      CMS: {
        fetch: vi.fn(
          async () =>
            new Response(JSON.stringify(samplePayload()), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
        ),
      },
    }

    const request = new Request('https://wear-run.com/products/rxps/wine', {
      headers: { 'user-agent': CRAWLER_UA },
    })

    const res = await worker.fetch(request, env as never, stubCtx())
    const html = await res.text()

    expect(res.status).toBe(200)
    expect(html).toContain('<html lang="en">')
    expect(html).toContain('<meta property="og:locale" content="en_US">')
    expect(html).toContain('<meta property="og:locale:alternate" content="ru_RU">')
  })

  function multiColourPayload(selectedSlug: 'wine' | 'blush', retired = false): ViewerApiSuccess {
    const base = samplePayload()
    const wine = base.colourways[0]!
    const blush = {
      ...wine,
      variantId: 'RXPS-BLUSH',
      displayName: 'Blush',
      slug: 'blush',
      sequence: 2,
      isDefault: false,
      altText: 'X-MILO PRO SKIN-SUIT in Blush',
      poster: {
        ...wine.poster!,
        url: 'https://media.wear-run.com/rxps-blush-poster.webp',
        alt: 'X-MILO PRO SKIN-SUIT in Blush',
      },
    }
    const colourways = [wine, blush]
    return {
      ...base,
      colourways,
      selectedColourway: selectedSlug === 'blush' ? blush : wine,
      requestedColourwayUnavailable: retired,
    }
  }

  function realHtmlEnv(payload: ViewerApiSuccess) {
    return {
      ASSETS: {
        fetch: vi.fn(
          async () =>
            new Response(REAL_INDEX_HTML, {
              status: 200,
              headers: {
                'content-type': 'text/html; charset=utf-8',
                'cache-control': 'public, max-age=0, must-revalidate',
              },
            }),
        ),
      },
      CMS: {
        fetch: vi.fn(
          async () =>
            new Response(JSON.stringify(payload), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
        ),
      },
    }
  }

  it('emits self-referencing canonical and symmetric hreflang on default EN and RU crawler GET', async () => {
    for (const [reqUrl, expectedCanonical] of [
      ['https://wear-run.com/products/rxps/wine', 'https://wear-run.com/products/rxps/wine'],
      ['https://wear-run.com/ru/products/rxps/wine', 'https://wear-run.com/ru/products/rxps/wine'],
    ] as const) {
      const res = await worker.fetch(
        new Request(reqUrl, { headers: { 'user-agent': CRAWLER_UA } }),
        realHtmlEnv(multiColourPayload('wine')) as never,
        stubCtx(),
      )
      const html = await res.text()
      const doc = new DOMParser().parseFromString(html, 'text/html')

      expect(res.status).toBe(200)
      expect(doc.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(reqUrl)
      expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
        expectedCanonical,
      )
      expect(doc.querySelectorAll('link[rel="canonical"]')).toHaveLength(1)
      expect(doc.querySelector('link[rel="alternate"][hreflang="en"]')?.getAttribute('href')).toBe(
        'https://wear-run.com/products/rxps/wine',
      )
      expect(doc.querySelector('link[rel="alternate"][hreflang="ru"]')?.getAttribute('href')).toBe(
        'https://wear-run.com/ru/products/rxps/wine',
      )
      expect(
        doc.querySelector('link[rel="alternate"][hreflang="x-default"]')?.getAttribute('href'),
      ).toBe('https://wear-run.com/products/rxps/wine')
      expect(res.headers.get('vary')).toContain('User-Agent')
      expect(res.headers.get('cache-control')).toContain('no-transform')
    }
  })

  it('consolidates non-default EN and RU crawler GET onto default canonical, omits hreflang, keeps og tags specific, and omits sibling links', async () => {
    for (const [reqUrl, expectedCanonical] of [
      ['https://wear-run.com/products/rxps/blush', 'https://wear-run.com/products/rxps/wine'],
      ['https://wear-run.com/ru/products/rxps/blush', 'https://wear-run.com/ru/products/rxps/wine'],
    ] as const) {
      const res = await worker.fetch(
        new Request(reqUrl, { headers: { 'user-agent': CRAWLER_UA } }),
        realHtmlEnv(multiColourPayload('blush')) as never,
        stubCtx(),
      )
      const html = await res.text()
      const doc = new DOMParser().parseFromString(html, 'text/html')

      expect(res.status).toBe(200)
      expect(res.headers.get('location')).toBeNull()
      expect(doc.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(reqUrl)
      expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
        expectedCanonical,
      )
      expect(doc.querySelectorAll('link[rel="canonical"]')).toHaveLength(1)
      expect(doc.querySelectorAll('link[rel="alternate"][hreflang]')).toHaveLength(0)
      expect(doc.querySelector('meta[property="og:locale:alternate"]')).toBeNull()
      expect(doc.querySelector('meta[property="og:title"]')?.getAttribute('content')).toContain(
        'Blush',
      )
      expect(doc.querySelector('meta[property="og:image"]')?.getAttribute('content')).toContain(
        'blush',
      )
      const jsonLdScripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'))
      expect(jsonLdScripts).toHaveLength(2)
      const parsedJsonLd = jsonLdScripts.map(
        (script) => JSON.parse(script.textContent ?? '{}') as Record<string, unknown>,
      )
      const breadcrumb = parsedJsonLd.find((node) => node['@type'] === 'BreadcrumbList') as
        | { '@type': string; itemListElement: Array<{ item: string }> }
        | undefined
      expect(breadcrumb?.itemListElement.at(-1)?.item).toBe(expectedCanonical)
      const graphBlock = parsedJsonLd.find((node) => Array.isArray(node['@graph'])) as
        | { '@context': string; '@graph': Array<Record<string, unknown>> }
        | undefined
      expect(graphBlock?.['@context']).toBe('https://schema.org')
      const webPage = graphBlock?.['@graph'].find((node) => node['@type'] === 'WebPage')
      expect(webPage).toMatchObject({
        '@type': 'WebPage',
        '@id': `${expectedCanonical}#page`,
        url: expectedCanonical,
        inLanguage: reqUrl.includes('/ru/') ? 'ru' : 'en',
        publisher: { '@id': 'https://wear-run.com/#organization' },
        about: { '@id': 'https://wear-run.com/#organization' },
      })
      const org = graphBlock?.['@graph'].find((node) => node['@type'] === 'Organization')
      expect(org).toEqual({
        '@type': 'Organization',
        '@id': 'https://wear-run.com/#organization',
        name: 'RUN APPAREL',
        url: 'https://wear-run.com',
      })
      // Plain-text colourways list with no sibling <a href> links (#871); translated on /ru (#884).
      expect(html).toContain(
        reqUrl.includes('/ru/')
          ? '<ul><li>Винный</li><li>Нежно-розовый</li></ul>'
          : '<ul><li>Wine</li><li>Blush</li></ul>',
      )
      expect(html).not.toContain(`href="${reqUrl}"`)
      expect(res.headers.get('vary')).toContain('User-Agent')
      expect(res.headers.get('cache-control')).toContain('no-transform')
    }
  })

  it.each([
    ['Google-Extended', 'Google-Extended'],
    [
      'Claude-Agent',
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-Agent/1.0)',
    ],
  ])(
    'serves full crawler SSR HTML with public cache, canonical, hreflang, JSON-LD @graph, and llms.txt discovery to %s on EN and RU pages',
    async (_label, ua) => {
      for (const reqUrl of [
        'https://wear-run.com/products/rxps/wine',
        'https://wear-run.com/ru/products/rxps/wine',
      ]) {
        const res = await worker.fetch(
          new Request(reqUrl, { headers: { 'user-agent': ua } }),
          realHtmlEnv(multiColourPayload('wine')) as never,
          stubCtx(),
        )
        const html = await res.text()
        const doc = new DOMParser().parseFromString(html, 'text/html')

        expect(res.status).toBe(200)
        expect(res.headers.get('cache-control')).toContain('public')
        expect(res.headers.get('vary')).toContain('User-Agent')
        expect(res.headers.get('link')).toContain(LLMS_TXT_LINK)
        expect(doc.querySelector('title')?.textContent).toContain('X-MILO PRO SKIN-SUIT')
        expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(reqUrl)
        expect(doc.querySelectorAll('link[rel="alternate"][hreflang]')).toHaveLength(3)
        expect(
          doc.querySelector('link[rel="alternate"][type="text/markdown"]')?.getAttribute('href'),
        ).toBe('/llms.txt')
        const jsonLdScripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'))
        expect(jsonLdScripts).toHaveLength(2)
        const graphBlock = jsonLdScripts
          .map((s) => JSON.parse(s.textContent ?? '{}') as Record<string, unknown>)
          .find((node) => Array.isArray(node['@graph'])) as
          | { '@graph': Array<Record<string, unknown>> }
          | undefined
        expect(graphBlock?.['@graph'].find((n) => n['@type'] === 'Organization')).toEqual({
          '@type': 'Organization',
          '@id': 'https://wear-run.com/#organization',
          name: 'RUN APPAREL',
          url: 'https://wear-run.com',
        })
      }
    },
  )

  it('emits default canonical and hreflang on retired-colourway fallback crawler GET', async () => {
    const res = await worker.fetch(
      new Request('https://wear-run.com/products/rxps/retired-slug', {
        headers: { 'user-agent': CRAWLER_UA },
      }),
      realHtmlEnv(multiColourPayload('wine', true)) as never,
      stubCtx(),
    )
    const html = await res.text()
    const doc = new DOMParser().parseFromString(html, 'text/html')

    expect(res.status).toBe(200)
    expect(doc.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(
      'https://wear-run.com/products/rxps/wine',
    )
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://wear-run.com/products/rxps/wine',
    )
    expect(doc.querySelectorAll('link[rel="alternate"][hreflang]')).toHaveLength(3)
  })

  it('rewrites the Russian shell and social fallback tags on Russian crawler MISSING 404 GET', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const env = {
      ASSETS: {
        fetch: vi.fn(
          async () =>
            new Response(REAL_INDEX_HTML, {
              status: 200,
              headers: {
                'content-type': 'text/html; charset=utf-8',
                etag: '"static-shell-etag"',
                'last-modified': 'Sat, 14 Nov 2026 22:37:56 GMT',
                'cache-control': 'public, max-age=0, must-revalidate',
                'content-security-policy': "default-src 'self'",
              },
            }),
        ),
      },
      CMS: {
        fetch: vi.fn(async () => new Response('Not found', { status: 404 })),
      },
    }

    const request = new Request('https://wear-run.com/ru/products/rxps/missing', {
      headers: { 'user-agent': CRAWLER_UA },
    })

    const res = await worker.fetch(request, env as never, stubCtx())
    const html = await res.text()
    const doc = new DOMParser().parseFromString(html, 'text/html')

    expect(res.status).toBe(404)
    expect(res.headers.get('etag')).toBeNull()
    expect(res.headers.get('last-modified')).toBeNull()
    expect(res.headers.get('vary')).toContain('User-Agent')
    expect(res.headers.get('cache-control')).toContain('no-transform')
    expect(res.headers.get('content-security-policy')).toBe("default-src 'self'")
    expect(doc.documentElement.getAttribute('lang')).toBe('ru')
    expect(doc.querySelector('title')?.textContent).toBe(RU_SHELL.title)
    expect(doc.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
      RU_SHELL.description,
    )
    expect(doc.querySelector('meta[property="og:locale"]')?.getAttribute('content')).toBe('ru_RU')
    expect(doc.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe(
      RU_SHELL.title,
    )
    expect(doc.querySelector('meta[property="og:description"]')?.getAttribute('content')).toBe(
      RU_SHELL.description,
    )
    expect(doc.querySelector('meta[property="og:image:alt"]')?.getAttribute('content')).toBe(
      RU_SHELL.ogImageAlt,
    )
    expect(doc.querySelector('meta[name="twitter:title"]')?.getAttribute('content')).toBe(
      RU_SHELL.title,
    )
    expect(doc.querySelector('meta[name="twitter:description"]')?.getAttribute('content')).toBe(
      RU_SHELL.description,
    )
    expect(doc.querySelector('.preloader__inner')?.textContent).toContain(RU_SHELL.preloaderStatus)
    expect(doc.querySelector('noscript')?.textContent).toContain(RU_SHELL.noscriptContactUrl)
    expect(html).toContain(RUSSIAN_ASSETS.js)
    expect(html).toContain(RUSSIAN_ASSETS.css)
  })

  it('keeps Russian crawler MISSING 404 HEAD bodyless without constructing HTMLRewriter', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const constructed = vi.fn()
    vi.stubGlobal(
      'HTMLRewriter',
      class {
        constructor() {
          constructed()
        }
        on() {
          return this
        }
        transform(r: Response) {
          return r
        }
      },
    )

    const env = {
      ASSETS: { fetch: vi.fn(async () => staticShellResponse()) },
      CMS: { fetch: vi.fn(async () => new Response('Not found', { status: 404 })) },
    }

    const request = new Request('https://wear-run.com/ru/products/rxps/missing', {
      method: 'HEAD',
      headers: { 'user-agent': CRAWLER_UA },
    })

    const res = await worker.fetch(request, env as never, stubCtx())

    expect(res.status).toBe(404)
    expect(res.body).toBeNull()
    expect(res.headers.get('vary')).toContain('User-Agent')
    expect(res.headers.get('cache-control')).toContain('no-transform')
    expect(res.headers.get('etag')).toBeNull()
    expect(constructed).not.toHaveBeenCalled()
  })

  it('runs a single HTMLRewriter pass on Russian crawler 200 GET and injects Russian preloads + body copy', async () => {
    const runs: Array<{ selectors: string[]; headAppends: string[] }> = []
    class RecordingHTMLRewriter {
      private run: { selectors: string[]; headAppends: string[] }
      constructor() {
        this.run = { selectors: [], headAppends: [] }
        runs.push(this.run)
      }
      on(selector: string, handler: { element?: (el: unknown) => void }) {
        this.run.selectors.push(selector)
        if (selector === 'head' && handler.element) {
          handler.element({
            append: (content: string) => {
              this.run.headAppends.push(content)
            },
          })
        }
        return this
      }
      transform(response: Response): Response {
        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers,
        })
      }
    }
    vi.stubGlobal('HTMLRewriter', RecordingHTMLRewriter)

    const env = {
      ASSETS: { fetch: vi.fn(async () => staticShellResponse()) },
      CMS: {
        fetch: vi.fn(
          async () =>
            new Response(JSON.stringify(samplePayload()), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
        ),
      },
    }

    const request = new Request('https://wear-run.com/ru/products/rxps/wine', {
      headers: { 'user-agent': CRAWLER_UA },
    })

    const res = await worker.fetch(request, env as never, stubCtx())

    expect(res.status).toBe(200)
    expect(runs).toHaveLength(1)
    expect(runs[0]?.selectors).toContain('.preloader__inner > .visually-hidden')
    expect(runs[0]?.selectors).toContain('.preloader__inner > .label')
    expect(runs[0]?.selectors).toContain('.preloader__status')
    expect(runs[0]?.selectors).toContain('noscript')
    const appended = runs[0]?.headAppends.join('') ?? ''
    expect(appended).toContain(RUSSIAN_ASSETS.js)
    expect(appended).toContain(RUSSIAN_ASSETS.css)
    expect(appended).toContain('rel="canonical"')
    expect(appended).toContain('id="viewer-payload"')
  })

  it('removes og:image tags on Russian crawler 200 when preview has no image', async () => {
    const payload = samplePayload()
    payload.product.slug = 'no-card-garment'
    payload.selectedColourway.poster = null
    payload.colourways[0]!.poster = null

    const env = {
      ASSETS: {
        fetch: vi.fn(
          async () =>
            new Response(REAL_INDEX_HTML, {
              status: 200,
              headers: { 'content-type': 'text/html; charset=utf-8' },
            }),
        ),
      },
      CMS: {
        fetch: vi.fn(
          async () =>
            new Response(JSON.stringify(payload), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
        ),
      },
    }

    const request = new Request('https://wear-run.com/ru/products/no-card-garment/wine', {
      headers: { 'user-agent': CRAWLER_UA },
    })

    const res = await worker.fetch(request, env as never, stubCtx())
    const html = await res.text()
    const doc = new DOMParser().parseFromString(html, 'text/html')

    expect(res.status).toBe(200)
    expect(doc.documentElement.getAttribute('lang')).toBe('ru')
    expect(doc.querySelector('meta[property^="og:image"]')).toBeNull()
    expect(doc.querySelector('meta[name="twitter:image"]')).toBeNull()
    expect(doc.querySelector('.preloader__inner')?.textContent).toContain(RU_SHELL.preloaderStatus)
  })
})

describe('canonical garment URL redirects', () => {
  const cases = [
    ['https://wear-run.com/products/rxps/wine/', 'https://wear-run.com/products/rxps/wine'],
    ['https://wear-run.com/products/RXPS/Wine', 'https://wear-run.com/products/rxps/wine'],
    ['https://wear-run.com/products/rxps/', 'https://wear-run.com/products/rxps'],
    [
      'https://wear-run.com/ru/products/RXPS/WINE/?a=1',
      'https://wear-run.com/ru/products/rxps/wine?a=1',
    ],
  ] as const

  for (const method of ['GET', 'HEAD'] as const) {
    for (const [input, expectedLocation] of cases) {
      it(`redirects ${method} ${input} with 308 to ${expectedLocation}`, async () => {
        const env = {
          ASSETS: { fetch: vi.fn(async () => staticShellResponse()) },
          CMS: { fetch: vi.fn() },
        }

        const res = await worker.fetch(new Request(input, { method }), env as never, stubCtx())

        expect(res.status).toBe(308)
        expect(res.headers.get('location')).toBe(expectedLocation)
        expect(res.headers.get('cache-control')).toBe('public, max-age=86400')
        for (const [name, value] of Object.entries(workerResponseHeaders())) {
          expect(res.headers.get(name)).toBe(value)
        }
        expect(env.ASSETS.fetch).not.toHaveBeenCalled()
        expect(env.CMS.fetch).not.toHaveBeenCalled()
      })
    }
  }

  it.each(['https://wear-run.com/products/rxps', 'https://wear-run.com/ru/products/rxps'])(
    'serves colourless QR route %s with 200 OK without redirecting',
    async (url) => {
      const env = {
        ASSETS: { fetch: vi.fn(async () => staticShellResponse()) },
        CMS: {
          fetch: vi.fn(
            async () =>
              new Response(JSON.stringify(samplePayload()), {
                status: 200,
                headers: { 'content-type': 'application/json' },
              }),
          ),
        },
      }

      const res = await worker.fetch(new Request(url), env as never, stubCtx())

      expect(res.status).toBe(200)
      expect(res.headers.get('location')).toBeNull()
    },
  )

  it.each([
    'https://wear-run.com/products/rxps/wine%',
    'https://wear-run.com/products/a/b/c',
    'https://wear-run.com/products/favicon.ico',
    'https://wear-run.com/manifest.webmanifest',
  ])('does not redirect unparseable or missing-file path %s and returns 404', async (url) => {
    const env = {
      ASSETS: { fetch: vi.fn(async () => staticShellResponse()) },
      CMS: { fetch: vi.fn() },
    }

    const res = await worker.fetch(new Request(url), env as never, stubCtx())

    expect(res.status).toBe(404)
    expect(res.headers.get('location')).toBeNull()
  })

  it('does not redirect POST requests on non-canonical garment paths', async () => {
    const env = {
      ASSETS: { fetch: vi.fn(async () => staticShellResponse()) },
      CMS: { fetch: vi.fn() },
    }

    const res = await worker.fetch(
      new Request('https://wear-run.com/products/RXPS/Wine/', { method: 'POST' }),
      env as never,
      stubCtx(),
    )

    expect(res.status).toBe(200)
    expect(res.headers.get('location')).toBeNull()
  })
})

describe('visitor garment fetch handler (Russian preloads and single-pass HTMLRewriter)', () => {
  const BROWSER_UA =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'

  function installRecordingRewriter() {
    const runs: Array<{ selectors: string[]; headAppends: string[] }> = []
    class RecordingHTMLRewriter {
      private run: { selectors: string[]; headAppends: string[] }
      constructor() {
        this.run = { selectors: [], headAppends: [] }
        runs.push(this.run)
      }
      on(selector: string, handler: { element?: (el: unknown) => void }) {
        this.run.selectors.push(selector)
        if (selector === 'head' && handler.element) {
          handler.element({
            append: (content: string) => {
              this.run.headAppends.push(content)
            },
          })
        }
        return this
      }
      transform(response: Response): Response {
        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers,
        })
      }
    }
    vi.stubGlobal('HTMLRewriter', RecordingHTMLRewriter)
    return runs
  }

  function makeEnv(options: { cmsResponse?: Response; assetResponse?: Response } = {}) {
    return {
      ASSETS: {
        fetch: vi.fn(async () => options.assetResponse ?? staticShellResponse()),
      },
      CMS: {
        fetch: vi.fn(
          async () =>
            options.cmsResponse ??
            new Response(JSON.stringify(samplePayload()), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
        ),
      },
    }
  }

  it("draws the garment's first screen in #root when the data came in time, and not when it did not (theme F, 18 Dec 2026)", async () => {
    const page = (env: ReturnType<typeof makeEnv>) =>
      worker.fetch(
        new Request('https://wear-run.com/products/rxps/wine', {
          headers: { 'user-agent': BROWSER_UA },
        }),
        env as never,
        stubCtx(),
      )
    const inTime = await (await page(makeEnv())).text()
    expect(inTime).toMatch(/<div id="root"><div class="page first-screen" data-first-screen="">/)
    expect(inTime).toContain('X-MILO PRO SKIN-SUIT')
    const inTimeDoc = new DOMParser().parseFromString(inTime, 'text/html')
    expect(inTimeDoc.querySelectorAll('h1')).toHaveLength(1)
    expect(inTimeDoc.querySelector('h1')?.textContent).toContain('SKIN-SUIT')

    // Non-poster garment: firstScreenMarkup returns '', so withPersonPayload appends one fallback <h1>.
    const noPosterPayload = samplePayload()
    noPosterPayload.selectedColourway.poster = null
    noPosterPayload.colourways[0]!.poster = null
    const noPosterHtml = await (
      await page(
        makeEnv({
          cmsResponse: new Response(JSON.stringify(noPosterPayload), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        }),
      )
    ).text()
    expect(noPosterHtml).not.toContain('data-first-screen')
    const noPosterDoc = new DOMParser().parseFromString(noPosterHtml, 'text/html')
    expect(noPosterDoc.querySelectorAll('h1')).toHaveLength(1)
    expect(noPosterDoc.querySelector('h1')?.textContent).toBe('X-MILO PRO SKIN-SUIT')

    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const late = await (
      await page(makeEnv({ cmsResponse: new Response('Unavailable', { status: 503 }) }))
    ).text()
    expect(late).not.toContain('data-first-screen')
  })

  it('uses a single HTMLRewriter pass on Russian visitor GET with in-budget payload and injects Russian preloads + personHeadMarkup', async () => {
    const runs = installRecordingRewriter()
    const env = makeEnv()
    const request = new Request('https://wear-run.com/ru/products/rxps/wine', {
      headers: { 'user-agent': BROWSER_UA },
    })

    const res = await worker.fetch(request, env as never, stubCtx())

    expect(res.status).toBe(200)
    expect(runs).toHaveLength(1)
    for (const selector of SHELL_SELECTORS) {
      expect(runs[0]?.selectors).toContain(selector)
    }
    const appended = runs[0]?.headAppends.join('') ?? ''
    expect(appended).toContain(
      `<link rel="modulepreload" crossorigin href="${RUSSIAN_ASSETS.js}" />`,
    )
    expect(appended).toContain(
      `<link rel="preload" as="style" crossorigin href="${RUSSIAN_ASSETS.css}" />`,
    )
    expect(appended).toContain('id="viewer-payload"')
    expect(appended).toContain('data-for="person"')
    expect(res.headers.get('etag')).toBeNull()
    expect(res.headers.get('last-modified')).toBeNull()
    expect(res.headers.get('cache-control')).toBe('private, max-age=0, no-transform')
    expect(res.headers.get('vary')).toContain('User-Agent')
    expect(res.headers.get('link')).toBe(LLMS_TXT_LINK)
    expect(res.headers.get('link')).not.toContain('/api/public/viewer/')
    expect(res.headers.get('content-security-policy')).toBe("default-src 'self'")
  })

  it('emits Russian preloads in one pass and keeps withApiPreload fallback when CMS payload is unavailable', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const runs = installRecordingRewriter()
    const env = makeEnv({ cmsResponse: new Response('Unavailable', { status: 503 }) })
    const request = new Request('https://wear-run.com/ru/products/rxps/wine', {
      headers: { 'user-agent': BROWSER_UA },
    })

    const res = await worker.fetch(request, env as never, stubCtx())

    expect(res.status).toBe(200)
    expect(runs).toHaveLength(1)
    const appended = runs[0]?.headAppends.join('') ?? ''
    expect(appended).toContain(RUSSIAN_ASSETS.js)
    expect(appended).toContain(RUSSIAN_ASSETS.css)
    expect(appended).not.toContain('viewer-payload')
    expect(res.headers.get('link')).toContain('/api/public/viewer/rxps/wine')
    expect(res.headers.get('link')).toContain(LLMS_TXT_LINK)
    expect(res.headers.get('cache-control')).toContain('no-transform')
  })

  it('emits zero Russian preload links on English GET requests (with and without payload)', async () => {
    const runsWithPayload = installRecordingRewriter()
    const envWithPayload = makeEnv()
    const req = new Request('https://wear-run.com/products/rxps/wine', {
      headers: { 'user-agent': BROWSER_UA },
    })

    const resWithPayload = await worker.fetch(req, envWithPayload as never, stubCtx())
    expect(resWithPayload.status).toBe(200)
    expect(resWithPayload.headers.get('vary')).toContain('User-Agent')
    expect(runsWithPayload).toHaveLength(1)
    const appended = runsWithPayload[0]?.headAppends.join('') ?? ''
    expect(appended).toContain('id="viewer-payload"')
    expect(appended).not.toContain(RUSSIAN_ASSETS.js)
    expect(appended).not.toContain(RUSSIAN_ASSETS.css)
    expect(appended).not.toContain('rel="modulepreload"')

    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const runsFallback = installRecordingRewriter()
    const envFallback = makeEnv({ cmsResponse: new Response('Unavailable', { status: 503 }) })
    const resFallback = await worker.fetch(req, envFallback as never, stubCtx())
    expect(resFallback.status).toBe(200)
    expect(runsFallback).toHaveLength(0)
    expect(resFallback.headers.get('link')).toContain('/api/public/viewer/rxps/wine')
  })

  it('emits zero Russian preload links and skips HTMLRewriter on HEAD and non-HTML responses', async () => {
    const runs = installRecordingRewriter()
    const env = makeEnv()

    const headRes = await worker.fetch(
      new Request('https://wear-run.com/ru/products/rxps/wine', {
        method: 'HEAD',
        headers: { 'user-agent': BROWSER_UA },
      }),
      env as never,
      stubCtx(),
    )
    expect(headRes.status).toBe(200)
    expect(runs).toHaveLength(0)

    const nonHtmlEnv = makeEnv({
      assetResponse: new Response('{"ok":true}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    })
    const jsonRes = await worker.fetch(
      new Request('https://wear-run.com/ru/products/rxps/wine', {
        headers: { 'user-agent': BROWSER_UA },
      }),
      nonHtmlEnv as never,
      stubCtx(),
    )
    expect(jsonRes.status).toBe(200)
    expect(runs).toHaveLength(0)
  })

  it('embeds posterPreload and data-for="person" inline when loadPayload settles in 750 ms', async () => {
    vi.useFakeTimers()
    try {
      const runs = installRecordingRewriter()
      const env = {
        ASSETS: { fetch: vi.fn(async () => staticShellResponse()) },
        CMS: {
          fetch: vi.fn(
            () =>
              new Promise<Response>((resolve) =>
                setTimeout(
                  () =>
                    resolve(
                      new Response(JSON.stringify(samplePayload()), {
                        status: 200,
                        headers: { 'content-type': 'application/json' },
                      }),
                    ),
                  750,
                ),
              ),
          ),
        },
      }
      const req = new Request('https://wear-run.com/products/rxps/wine', {
        headers: { 'user-agent': BROWSER_UA },
      })

      const resPromise = worker.fetch(req, env as never, stubCtx())
      await vi.advanceTimersByTimeAsync(750)
      const res = await resPromise

      expect(res.status).toBe(200)
      expect(runs).toHaveLength(1)
      const appended = runs[0]?.headAppends.join('') ?? ''
      expect(appended).toContain('rel="preload" as="image"')
      expect(appended).toContain('id="viewer-payload"')
      expect(appended).toContain('data-for="person"')
      expect(res.headers.get('link')).toBe(LLMS_TXT_LINK)
      expect(res.headers.get('link')).not.toContain('/api/public/viewer/')
      expect(res.headers.get('etag')).toBeNull()
      expect(res.headers.get('last-modified')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('falls back to withApiPreload when loadPayload takes 1,100 ms while keeping ctx.waitUntil active', async () => {
    vi.useFakeTimers()
    try {
      const runs = installRecordingRewriter()
      let cmsResolved = false
      const waitUntilPromises: Promise<unknown>[] = []
      const ctx = {
        waitUntil: vi.fn((promise: Promise<unknown>) => {
          waitUntilPromises.push(promise)
        }),
      }
      const env = {
        ASSETS: { fetch: vi.fn(async () => staticShellResponse()) },
        CMS: {
          fetch: vi.fn(
            () =>
              new Promise<Response>((resolve) =>
                setTimeout(() => {
                  cmsResolved = true
                  resolve(
                    new Response(JSON.stringify(samplePayload()), {
                      status: 200,
                      headers: { 'content-type': 'application/json' },
                    }),
                  )
                }, 1_100),
              ),
          ),
        },
      }
      const req = new Request('https://wear-run.com/products/rxps/wine', {
        headers: { 'user-agent': BROWSER_UA },
      })

      const resPromise = worker.fetch(req, env as never, ctx as never)
      await vi.advanceTimersByTimeAsync(900)
      const res = await resPromise

      expect(res.status).toBe(200)
      expect(runs).toHaveLength(0)
      expect(res.headers.get('link')).toContain('/api/public/viewer/rxps/wine')
      expect(ctx.waitUntil).toHaveBeenCalled()
      expect(cmsResolved).toBe(false)

      await vi.advanceTimersByTimeAsync(200)
      await Promise.all(waitUntilPromises)
      expect(cmsResolved).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })
})

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ViewerApiSuccess } from '@run-apparel/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker from './index'
import { workerResponseHeaders } from './securityHeaders'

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
      category: 'Cycling',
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

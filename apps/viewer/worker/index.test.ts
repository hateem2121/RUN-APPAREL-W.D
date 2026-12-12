import type { ViewerApiSuccess } from '@run-apparel/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker from './index'

const CRAWLER_UA = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'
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
  on() {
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
})

import type { ViewerApiSuccess, ViewerColourway, ViewerProduct } from '@run-apparel/shared'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fetchViewerDataMock = vi.fn()
const chooseEnvironmentMock = vi.fn(() =>
  Promise.resolve({
    src: 'blob:https://viewer.test/env-1#studio-soft.hdr',
    failure: null,
  }),
)

vi.mock('@google/model-viewer', () => ({
  ModelViewerElement: {},
}))

vi.mock('./lib/environmentImage', () => ({
  chooseEnvironment: () => chooseEnvironmentMock(),
}))

vi.mock('./lib/pictureFirst', () => ({
  pictureHeadStart: () => Promise.resolve(),
}))

vi.mock('./lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./lib/api')>()
  return {
    ...actual,
    fetchViewerData: (...args: unknown[]) => fetchViewerDataMock(...args),
  }
})

vi.mock('./lib/diagnostic', () => ({
  diagnostic: vi.fn(),
}))

vi.mock('./lib/analytics', () => ({
  track: vi.fn(),
}))

vi.mock('./lib/embeddedPayload', () => ({
  takeEmbeddedPayload: () => null,
}))

vi.mock('./lib/actionBarHeight', () => ({
  startActionBarHeight: () => () => {},
}))

vi.mock('./lib/firstPicture', () => ({
  pictureWaitLeft: () => 0,
  waitForFirstPicture: () => Promise.resolve(),
}))

vi.mock('./components/ConsentBanner', () => ({ ConsentBanner: () => null }))
vi.mock('./components/ContactClicks', () => ({ ContactClicks: () => null }))
vi.mock('./components/Header', () => ({ Header: () => null }))
vi.mock('./components/LanguageNote', () => ({ LanguageNote: () => null }))
vi.mock('./components/Footer', () => ({ Footer: () => null }))
vi.mock('./components/ProductFilm', () => ({ ProductFilm: () => null }))
vi.mock('./components/RelatedGarments', () => ({ RelatedGarments: () => null }))

import App from './App'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function makePayload(
  slug: string,
  colour: string,
  options: { glbUrl: string | null; modelComingSoon?: boolean },
): ViewerApiSuccess {
  const colourway = {
    slug: colour,
    variantId: `${slug.toUpperCase()}-${colour.toUpperCase()}`,
    displayName: colour.toUpperCase(),
    hexSwatch: '#111111',
    isDefault: true,
    glbUrl: null,
    glbBytes: null,
    poster: {
      url: `https://media.example/${slug}-${colour}.png`,
      alt: colour,
      width: 100,
      height: 100,
    },
    posterPreview: null,
    hdImages: [],
  } as unknown as ViewerColourway
  return {
    product: {
      slug,
      productCode: slug.toUpperCase(),
      productName: `Garment ${slug.toUpperCase()}`,
      category: 'athletic',
      garmentType: 'tee',
      shortDescription: 'Test garment.',
      fabricComposition: '100% Poly',
      gsm: '150 GSM',
      garmentFit: 'Athletic',
      performanceFeatures: [],
      customisationSteps: [],
      variantMode: 'single-glb-variants',
      glbUrl: options.glbUrl,
      glbBytes: options.glbUrl ? 16 : null,
      modelComingSoon: options.modelComingSoon,
      colourways: [colourway],
      camera: {
        frontCameraOrbit: '0deg 75deg 105%',
        backCameraOrbit: '180deg 75deg 105%',
        sideCameraOrbit: '90deg 75deg 105%',
        cameraTarget: '0m 0.8m 0m',
        defaultFieldOfView: '30deg',
      },
    } as unknown as ViewerProduct,
    colourways: [colourway],
    selectedColourway: colourway,
    requestedColourwayUnavailable: false,
    fallbackMessage: null,
    siteSettings: {
      temporaryWordmark: 'RUN',
      email: 'info@example.com',
      whatsappNumber: '',
      phone: '',
    },
  } as unknown as ViewerApiSuccess
}

async function flushMicrotasks(turns = 10) {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve()
  }
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  fetchViewerDataMock.mockReset()
  chooseEnvironmentMock.mockClear()
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:https://viewer.test/model-1')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
    type: string,
  ) {
    if (type === 'webgl2' || type === 'webgl') {
      return {} as unknown as RenderingContext
    }
    return null
  })

  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('App cross-product popstate navigation', () => {
  it('remounts StageBand and loads 3D when navigating from a coming-soon product to a 3D product', async () => {
    const comingSoonProduct = makePayload('prod-soon', 'slate', {
      glbUrl: null,
      modelComingSoon: true,
    })
    const liveProduct = makePayload('prod-live', 'wine', {
      glbUrl: 'https://media.example/prod-live.glb',
    })

    const glbFetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) => {
          const key = name.toLowerCase()
          if (key === 'content-length') return '16'
          if (key === 'content-type') return 'model/gltf-binary'
          return null
        },
      },
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          // A valid 16-byte GLB 2.0 header: since #872 the download refuses bytes that are not a GLB.
          const glb = new Uint8Array(16)
          glb.set([0x67, 0x6c, 0x54, 0x46])
          new DataView(glb.buffer).setUint32(4, 2, true)
          new DataView(glb.buffer).setUint32(8, 16, true)
          controller.enqueue(glb)
          controller.close()
        },
      }),
    }))
    vi.stubGlobal('fetch', glbFetchMock)

    fetchViewerDataMock.mockImplementation(async (slug: string) =>
      slug === 'prod-soon' ? comingSoonProduct : liveProduct,
    )

    window.history.replaceState({}, '', '/prod-soon/slate')
    await act(async () => {
      root.render(<App />)
      await flushMicrotasks()
    })

    const firstStageBand = host.querySelector('.stage-block')
    expect(firstStageBand).not.toBeNull()
    expect(host.querySelector('model-viewer')).toBeNull()
    expect(glbFetchMock).not.toHaveBeenCalled()

    // Navigate via browser history to a 3D-enabled product.
    window.history.replaceState({}, '', '/prod-live/wine')
    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'))
      await flushMicrotasks()
    })

    const secondStageBand = host.querySelector('.stage-block')
    expect(secondStageBand).not.toBeNull()
    // Keying StageBand by data.product.slug guarantees a fresh mount with clean Stage state.
    expect(secondStageBand).not.toBe(firstStageBand)
    expect(glbFetchMock).toHaveBeenCalledTimes(1)
    expect(String(glbFetchMock.mock.calls[0]?.[0])).toBe('https://media.example/prod-live.glb')
    expect(host.querySelector('model-viewer')).not.toBeNull()
  })
})

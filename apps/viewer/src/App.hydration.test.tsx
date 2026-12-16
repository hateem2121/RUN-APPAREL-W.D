import type { ViewerApiSuccess, ViewerColourway, ViewerProduct } from '@run-apparel/shared'
import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fetchViewerDataMock = vi.fn()
const trackMock = vi.fn()

vi.mock('./lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./lib/api')>()
  return {
    ...actual,
    fetchViewerData: (...args: unknown[]) => fetchViewerDataMock(...args),
  }
})

vi.mock('./lib/analytics', () => ({
  track: (...args: unknown[]) => trackMock(...args),
}))

vi.mock('./lib/actionBarHeight', () => ({
  startActionBarHeight: () => () => {},
}))

vi.mock('./lib/firstPicture', () => ({
  pictureWaitLeft: () => 0,
  waitForFirstPicture: () => Promise.resolve(),
}))

vi.mock('./components/Stage', () => ({
  Stage: ({
    data,
    selected,
    forCrawler,
  }: {
    data: ViewerApiSuccess
    selected: ViewerColourway
    forCrawler?: boolean
  }) => (
    <div data-testid="mock-stage" data-crawler={String(Boolean(forCrawler))}>
      {data.product.slug}:{selected.slug}
    </div>
  ),
}))

vi.mock('./components/ConsentBanner', () => ({ ConsentBanner: () => null }))
vi.mock('./components/ContactClicks', () => ({ ContactClicks: () => null }))
vi.mock('./components/Header', () => ({ Header: () => null }))
vi.mock('./components/LanguageNote', () => ({ LanguageNote: () => null }))
vi.mock('./components/Footer', () => ({ Footer: () => null }))
vi.mock('./components/ProductFilm', () => ({ ProductFilm: () => null }))
vi.mock('./components/RelatedGarments', () => ({ RelatedGarments: () => null }))

import App from './App'
import { EMBEDDED_PAYLOAD_ID } from './lib/embeddedPayload'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function makePayload(slug: string, colour: string): ViewerApiSuccess {
  const cw = {
    slug: colour,
    variantId: `${slug.toUpperCase()}-${colour.toUpperCase()}`,
    displayName: colour.toUpperCase(),
    hexSwatch: '#5b1e2d',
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
      glbUrl: 'https://media.example/n001.glb',
      glbBytes: 1024,
      colourways: [cw],
      camera: {
        frontCameraOrbit: '0deg 75deg 105%',
        backCameraOrbit: '180deg 75deg 105%',
        sideCameraOrbit: '90deg 75deg 105%',
        cameraTarget: '0m 0.8m 0m',
        defaultFieldOfView: '30deg',
      },
    } as unknown as ViewerProduct,
    colourways: [cw],
    selectedColourway: cw,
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

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  fetchViewerDataMock.mockReset()
  trackMock.mockReset()
  document.getElementById(EMBEDDED_PAYLOAD_ID)?.remove()
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn(() => ({
      matches: false,
      media: '',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  })
  window.history.replaceState({}, '', '/products/n001/wine')
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  document.getElementById(EMBEDDED_PAYLOAD_ID)?.remove()
  vi.restoreAllMocks()
})

describe('App synchronous hydration from #viewer-payload', () => {
  it('mounts Stage on the initial render inside StrictMode without fetching the API', async () => {
    const script = document.createElement('script')
    script.id = EMBEDDED_PAYLOAD_ID
    script.type = 'application/json'
    script.setAttribute('data-path', '/api/public/viewer/n001/wine')
    script.setAttribute('data-for', 'person')
    script.textContent = JSON.stringify(makePayload('n001', 'wine'))
    document.head.appendChild(script)

    await act(async () => {
      root.render(
        <StrictMode>
          <App />
        </StrictMode>,
      )
    })

    const stage = host.querySelector('[data-testid="mock-stage"]')
    expect(stage?.textContent).toBe('n001:wine')
    expect(stage?.getAttribute('data-crawler')).toBe('false')
    expect(fetchViewerDataMock).not.toHaveBeenCalled()
    expect(document.getElementById(EMBEDDED_PAYLOAD_ID)).toBeNull()
    expect(trackMock).toHaveBeenCalledWith('viewer_page_loaded', { product: 'N001' })
  })
})

import {
  DEFAULT_SITE_SETTINGS,
  type ViewerApiSuccess,
  type ViewerColourway,
  type ViewerProduct,
} from '@run-apparel/shared'
import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const diagnosticMock = vi.fn()
const fetchViewerDataMock = vi.fn()

vi.mock('./lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./lib/api')>()
  return {
    ...actual,
    fetchViewerData: (...args: unknown[]) => fetchViewerDataMock(...args),
  }
})

vi.mock('./lib/diagnostic', () => ({
  diagnostic: (...args: unknown[]) => diagnosticMock(...args),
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

vi.mock('./components/Stage', () => ({
  Stage: ({ data, selected }: { data: ViewerApiSuccess; selected: ViewerColourway }) => (
    <div data-testid="mock-stage">
      {data.product.slug}:{selected.slug}
    </div>
  ),
}))

vi.mock('./components/ConsentBanner', () => ({ ConsentBanner: () => null }))
vi.mock('./components/ContactClicks', () => ({ ContactClicks: () => null }))
vi.mock('./components/Header', () => ({
  Header: ({ wordmark }: { wordmark: string }) => (
    <header data-testid="mock-header">{wordmark}</header>
  ),
}))
vi.mock('./components/LanguageNote', () => ({ LanguageNote: () => null }))
vi.mock('./components/Footer', () => ({ Footer: () => null }))
vi.mock('./components/ProductFilm', () => ({ ProductFilm: () => null }))
vi.mock('./components/RelatedGarments', () => ({ RelatedGarments: () => null }))

import App from './App'
import { ViewerFetchError } from './lib/api'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function makePayload(slug: string, colours: string[]): ViewerApiSuccess {
  const colourways = colours.map(
    (c, i) =>
      ({
        slug: c,
        variantId: `${slug.toUpperCase()}-${c.toUpperCase()}`,
        displayName: c.toUpperCase(),
        hexSwatch: '#111111',
        isDefault: i === 0,
        glbUrl: null,
        glbBytes: null,
        poster: { url: `https://media.example/${slug}-${c}.png`, alt: c, width: 100, height: 100 },
        posterPreview: null,
        hdImages: [],
      }) as unknown as ViewerColourway,
  )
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
      glbUrl: null,
      glbBytes: null,
      colourways,
      camera: {
        frontCameraOrbit: '0deg 75deg 105%',
        backCameraOrbit: '180deg 75deg 105%',
        sideCameraOrbit: '90deg 75deg 105%',
        cameraTarget: '0m 0.8m 0m',
        defaultFieldOfView: '30deg',
      },
    } as unknown as ViewerProduct,
    colourways,
    selectedColourway: colourways[0]!,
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

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flushMicrotasks(turns = 8) {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve()
  }
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  diagnosticMock.mockReset()
  fetchViewerDataMock.mockReset()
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
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

describe('App navigation concurrency and StrictMode safety', () => {
  it('aborts superseded fetches and discards out-of-order responses without unreachable diagnostics', async () => {
    const first = deferred<ViewerApiSuccess>()
    const second = deferred<ViewerApiSuccess>()
    const signals: Array<AbortSignal | undefined> = []

    fetchViewerDataMock.mockImplementation(
      (_slug: string, _colour: string | null, signal?: AbortSignal) => {
        signals.push(signal)
        return signals.length === 1 ? first.promise : second.promise
      },
    )

    window.history.replaceState({}, '', '/prod-a/wine')
    await act(async () => {
      root.render(<App />)
      await flushMicrotasks()
    })
    expect(fetchViewerDataMock).toHaveBeenCalledTimes(1)
    expect(signals[0]?.aborted).toBe(false)

    // Navigate via popstate to prod-b while prod-a is still in flight.
    window.history.replaceState({}, '', '/prod-b/navy')
    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'))
      await flushMicrotasks()
    })
    expect(fetchViewerDataMock).toHaveBeenCalledTimes(2)
    expect(signals[0]?.aborted).toBe(true)
    expect(signals[1]?.aborted).toBe(false)

    // Second response settles first -> prod-b renders.
    await act(async () => {
      second.resolve(makePayload('prod-b', ['navy']))
      await flushMicrotasks()
    })
    expect(host.querySelector('[data-testid="mock-stage"]')?.textContent).toBe('prod-b:navy')

    // Stale first response settles late (or rejects from abort) -> must NOT overwrite prod-b or emit diagnostic.
    await act(async () => {
      first.resolve(makePayload('prod-a', ['wine']))
      await flushMicrotasks()
    })
    expect(host.querySelector('[data-testid="mock-stage"]')?.textContent).toBe('prod-b:navy')
    expect(diagnosticMock).not.toHaveBeenCalledWith('viewer-load-failed', expect.anything())
  })

  it('aborts in-flight cross-product fetch when popstate reselects a colourway locally', async () => {
    const initial = makePayload('prod-a', ['wine', 'blush'])
    const pendingB = deferred<ViewerApiSuccess>()
    let signalB: AbortSignal | undefined

    fetchViewerDataMock.mockImplementationOnce(async () => initial)
    fetchViewerDataMock.mockImplementationOnce(
      (_slug: string, _colour: string | null, signal?: AbortSignal) => {
        signalB = signal
        return pendingB.promise
      },
    )

    window.history.replaceState({}, '', '/prod-a/wine')
    await act(async () => {
      root.render(<App />)
      await flushMicrotasks()
    })
    expect(host.querySelector('[data-testid="mock-stage"]')?.textContent).toBe('prod-a:wine')

    // Popstate to prod-b starts fetch 2.
    window.history.replaceState({}, '', '/prod-b/navy')
    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'))
      await flushMicrotasks()
    })
    expect(fetchViewerDataMock).toHaveBeenCalledTimes(2)
    expect(signalB?.aborted).toBe(false)

    // Immediately popstate back to prod-a/blush (local colourway reselection): aborts fetch 2.
    window.history.replaceState({}, '', '/prod-a/blush')
    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'))
      await flushMicrotasks()
    })
    expect(signalB?.aborted).toBe(true)
    expect(host.querySelector('[data-testid="mock-stage"]')?.textContent).toBe('prod-a:blush')

    // Even if fetch 2 rejects on abort, App stays ready with zero viewer-load-failed diagnostic.
    await act(async () => {
      pendingB.reject(new DOMException('The operation was aborted.', 'AbortError'))
      await flushMicrotasks()
    })
    expect(host.querySelector('[data-testid="mock-stage"]')?.textContent).toBe('prod-a:blush')
    expect(diagnosticMock).not.toHaveBeenCalledWith('viewer-load-failed', expect.anything())
  })

  it('does not double-fetch on popstate under StrictMode', async () => {
    fetchViewerDataMock.mockImplementation(async (slug: string, colour: string | null) =>
      makePayload(slug, [colour ?? 'wine']),
    )

    window.history.replaceState({}, '', '/prod-a/wine')
    await act(async () => {
      root.render(
        <StrictMode>
          <App />
        </StrictMode>,
      )
      await flushMicrotasks()
    })

    // Clear initial StrictMode mount calls, then test popstate.
    fetchViewerDataMock.mockClear()

    window.history.replaceState({}, '', '/prod-b/navy')
    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'))
      await flushMicrotasks()
    })

    expect(fetchViewerDataMock).toHaveBeenCalledTimes(1)
    expect(fetchViewerDataMock).toHaveBeenCalledWith('prod-b', 'navy', expect.any(AbortSignal))
    expect(host.querySelector('[data-testid="mock-stage"]')?.textContent).toBe('prod-b:navy')
  })

  it('renders Header with default wordmark on unavailable (404) state', async () => {
    fetchViewerDataMock.mockResolvedValueOnce({ error: 'not_found', message: 'nope' })
    window.history.replaceState({}, '', '/missing/wine')
    await act(async () => {
      root.render(<App />)
      await flushMicrotasks()
    })
    expect(host.querySelector('[data-testid="mock-header"]')?.textContent).toBe(
      DEFAULT_SITE_SETTINGS.temporaryWordmark,
    )
    expect(host.textContent).toContain('[ REFERENCE UNAVAILABLE ]')
  })

  it('renders Header with default wordmark and /products link on unreachable (500) state', async () => {
    fetchViewerDataMock.mockRejectedValueOnce(
      new ViewerFetchError('server', 'Viewer API responded 500'),
    )
    window.history.replaceState({}, '', '/prod-a/wine')
    await act(async () => {
      root.render(<App />)
      await flushMicrotasks()
    })
    expect(host.querySelector('[data-testid="mock-header"]')?.textContent).toBe(
      DEFAULT_SITE_SETTINGS.temporaryWordmark,
    )
    expect(host.textContent).toContain('[ TEMPORARILY UNAVAILABLE ]')
    const productsLink = [...host.querySelectorAll<HTMLAnchorElement>('a')].find((a) =>
      (a.getAttribute('href') ?? '').endsWith('/products'),
    )
    expect(productsLink?.textContent?.trim()).toBe('See products in 3D')
  })
})

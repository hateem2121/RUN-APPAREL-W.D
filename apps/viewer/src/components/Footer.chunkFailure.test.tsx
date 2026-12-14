import {
  DEFAULT_SITE_SETTINGS,
  type ViewerApiSuccess,
  type ViewerColourway,
  type ViewerProduct,
} from '@run-apparel/shared'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * The lazily loaded footer when a deploy has deleted its chunk (`Footer-*.js`).
 *
 * Before: a failed `lazy()` threw out of `<Suspense>` with no boundary below main.tsx's
 * page-wide one, so the whole garment page became "This page ran into a problem". The test mounts
 * `<App />` under a boundary of its OWN that records a throw, which stands in for that page-wide
 * one: if the lazy footer lets the failure out, the marker appears.
 *
 * What would have to break for this to fail: `<LazyFooter>` losing its `<LazyPieceBoundary>`
 * (the marker shows), or the missing file no longer asking for the page's one reload.
 */

const COLOURWAY = {
  variantId: 'N001-WINE',
  displayName: 'Wine',
  slug: 'wine',
  swatchHex: '#5a1e2a',
  glbUrl: 'https://media.wear-run.com/n001-wine.glb',
  posterUrl: 'https://media.wear-run.com/n001-wine-poster.webp',
  hdImageUrl: null,
  status: 'active',
} as unknown as ViewerColourway

const PAYLOAD: ViewerApiSuccess = {
  product: {
    slug: 'n001',
    productCode: 'N001',
    productName: 'Velocity Performance Tee',
    category: 'Athletic',
    shortDescription: 'A race-fit training tee.',
    fabricComposition: '88% Nylon / 12% Spandex',
    gsm: '160–220 GSM',
    garmentFit: 'Race fit',
    performanceFeatures: ['Moisture management'],
    customisationOptions: [],
    customisationSteps: [],
    retiredMessage: '',
    turntableVideoUrl: null,
  } as unknown as ViewerProduct,
  selectedColourway: COLOURWAY,
  colourways: [COLOURWAY],
  requestedColourwayUnavailable: false,
  fallbackMessage: null,
  siteSettings: DEFAULT_SITE_SETTINGS,
  related: [],
}

const StageStub = () => <div data-testid="stage-stub" />
const NullComponent = () => null

let host: HTMLDivElement
let root: Root
let originalPath: string
let originalMatchMedia: typeof window.matchMedia

beforeEach(() => {
  vi.resetModules()
  originalPath = window.location.pathname
  originalMatchMedia = window.matchMedia
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia
  window.history.pushState({}, '', '/n001/wine')
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  window.matchMedia = originalMatchMedia
  window.history.pushState({}, '', originalPath)
  vi.doUnmock('./Footer')
  vi.doUnmock('./Stage')
  vi.doUnmock('./RelatedGarments')
  vi.doUnmock('../lib/api')
  vi.doUnmock('../lib/staleChunkReload')
  vi.doUnmock('../polish')
})

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10))
  })

describe('App when its lazy Footer chunk is missing', () => {
  it('asks for one reload, keeps the garment page intact, and lets nothing reach the page-wide boundary', async () => {
    vi.doMock('./Footer', () => {
      throw new Error('Failed to fetch dynamically imported module')
    })
    vi.doMock('./Stage', () => ({
      Stage: StageStub,
    }))
    vi.doMock('./RelatedGarments', () => ({
      RelatedGarments: NullComponent,
    }))
    vi.doMock('../polish', () => ({
      startPolish: () => () => {},
    }))
    vi.doMock('../lib/api', () => ({
      ViewerFetchError: class ViewerFetchError extends Error {},
      fetchViewerData: async () => PAYLOAD,
    }))
    const reloads: string[] = []
    vi.doMock('../lib/staleChunkReload', () => ({
      reloadOnChunkFailure: (chunk: string, loading: Promise<unknown>) =>
        loading.catch((error: unknown) => {
          reloads.push(chunk)
          throw error
        }),
    }))
    const reports: string[] = []
    const listen = (event: Event) =>
      reports.push((event as CustomEvent<{ kind: string }>).detail.kind)
    document.addEventListener('run:diagnostic', listen)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // React logs a caught render error; this one is the expected failure.
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

    let caughtError: string | null = null
    // biome-ignore lint/correctness/noComponentHookFactories: built once per test, never per render; it must extend the React copy loaded after the module reset, so it cannot be hoisted to the top of the file
    class PageWideStandIn extends (await import('react')).Component<
      { children: React.ReactNode },
      { crashed: boolean }
    > {
      override state = { crashed: false }
      static getDerivedStateFromError() {
        return { crashed: true }
      }
      override componentDidCatch(error: Error) {
        caughtError = error.stack ?? error.message
      }
      override render() {
        return this.state.crashed ? (
          <p data-testid="page-crashed">This page ran into a problem</p>
        ) : (
          this.props.children
        )
      }
    }

    try {
      const { default: App } = await import('../App')
      act(() =>
        root.render(
          <PageWideStandIn>
            <App />
          </PageWideStandIn>,
        ),
      )
      for (
        let step = 0;
        step < 50 && reports.filter((k) => k === 'lazy-piece-failed').length < 1;
        step++
      ) {
        await settle()
      }

      expect(
        host.querySelector('[data-testid="page-crashed"]'),
        `the page-wide boundary caught it: ${caughtError}`,
      ).toBeNull()
      expect(host.querySelector('h1')?.textContent, 'the garment page survived').toMatch(
        /velocity performance tee/i,
      )
      expect(host.querySelector('footer'), 'the missing footer rendered nothing').toBeNull()
      // One shared import, so one request for the reload.
      expect(reloads).toEqual(['footer'])
      // The boundary reports its own failure: a caught error no longer reaches window.onerror.
      expect(reports.filter((k) => k === 'lazy-piece-failed')).toHaveLength(1)
    } finally {
      document.removeEventListener('run:diagnostic', listen)
      warn.mockRestore()
      logged.mockRestore()
    }
  })
})

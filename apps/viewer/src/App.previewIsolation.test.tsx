import type { ViewerApiSuccess, ViewerColourway } from '@run-apparel/shared'
import { act, Profiler } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOVER_INTENT_MS } from './lib/motion'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const renderCounts: Record<string, number> = {}
const seenStagePreviews: Array<string | null> = []

function bump(name: string) {
  renderCounts[name] = (renderCounts[name] ?? 0) + 1
}

vi.mock('./components/Stage', () => ({
  Stage: ({ preview }: { preview?: ViewerColourway | null }) => {
    bump('Stage')
    seenStagePreviews.push(preview?.slug ?? null)
    return <div data-testid="mock-stage" data-preview={preview?.slug ?? ''} />
  },
}))

vi.mock('./components/Header', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./components/Header')>()
  return {
    ...actual,
    Header: (props: Parameters<typeof actual.Header>[0]) => (
      <Profiler id="Header" onRender={() => bump('Header')}>
        <actual.Header {...props} />
      </Profiler>
    ),
  }
})

vi.mock('./components/GarmentTrail', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./components/GarmentTrail')>()
  return {
    ...actual,
    GarmentTrail: (props: Parameters<typeof actual.GarmentTrail>[0]) => (
      <Profiler id="GarmentTrail" onRender={() => bump('GarmentTrail')}>
        <actual.GarmentTrail {...props} />
      </Profiler>
    ),
  }
})

vi.mock('./components/ProductPanel', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./components/ProductPanel')>()
  return {
    ...actual,
    ProductPanel: (props: Parameters<typeof actual.ProductPanel>[0]) => (
      <Profiler id="ProductPanel" onRender={() => bump('ProductPanel')}>
        <actual.ProductPanel {...props} />
      </Profiler>
    ),
  }
})

vi.mock('./components/ProductFilm', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./components/ProductFilm')>()
  return {
    ...actual,
    ProductFilm: (props: Parameters<typeof actual.ProductFilm>[0]) => (
      <Profiler id="ProductFilm" onRender={() => bump('ProductFilm')}>
        <actual.ProductFilm {...props} />
      </Profiler>
    ),
  }
})

vi.mock('./components/CustomisationSection', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./components/CustomisationSection')>()
  return {
    ...actual,
    CustomisationSection: (props: Parameters<typeof actual.CustomisationSection>[0]) => (
      <Profiler id="CustomisationSection" onRender={() => bump('CustomisationSection')}>
        <actual.CustomisationSection {...props} />
      </Profiler>
    ),
  }
})

vi.mock('./components/RelatedGarments', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./components/RelatedGarments')>()
  return {
    ...actual,
    RelatedGarments: (props: Parameters<typeof actual.RelatedGarments>[0]) => (
      <Profiler id="RelatedGarments" onRender={() => bump('RelatedGarments')}>
        <actual.RelatedGarments {...props} />
      </Profiler>
    ),
  }
})

vi.mock('./components/Contact', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./components/Contact')>()
  return {
    ...actual,
    ContactSection: (props: Parameters<typeof actual.ContactSection>[0]) => (
      <Profiler id="ContactSection" onRender={() => bump('ContactSection')}>
        <actual.ContactSection {...props} />
      </Profiler>
    ),
    MobileActionBar: (props: Parameters<typeof actual.MobileActionBar>[0]) => (
      <Profiler id="MobileActionBar" onRender={() => bump('MobileActionBar')}>
        <actual.MobileActionBar {...props} />
      </Profiler>
    ),
  }
})

vi.mock('./components/FooterPrompt', () => ({
  FooterTab: () => null,
  FooterQuestion: () => null,
}))

vi.mock('./components/Footer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./components/Footer')>()
  return {
    ...actual,
    Footer: (props: Parameters<typeof actual.Footer>[0]) => (
      <Profiler id="Footer" onRender={() => bump('Footer')}>
        <actual.Footer {...props} />
      </Profiler>
    ),
  }
})

vi.mock('./lib/api', () => ({
  ViewerFetchError: class ViewerFetchError extends Error {},
  fetchViewerData: vi.fn(),
}))

vi.mock('./lib/analytics', () => ({
  track: vi.fn(),
}))

import App from './App'
import { fetchViewerData } from './lib/api'

const WINE: ViewerColourway = {
  variantId: 'N001-WINE',
  displayName: 'Wine',
  slug: 'wine',
  hexSwatch: '#5b1e2d',
  glbUrl: null,
  glbBytes: null,
  poster: null,
  posterPreview: null,
  render: null,
  altText: 'Velocity Performance Tee in Wine',
} as unknown as ViewerColourway

const BLACK: ViewerColourway = {
  variantId: 'N001-BLACK',
  displayName: 'Black',
  slug: 'black',
  hexSwatch: '#111111',
  glbUrl: null,
  glbBytes: null,
  poster: null,
  posterPreview: null,
  render: null,
  altText: 'Velocity Performance Tee in Black',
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
    customisationSteps: [],
    variantMode: 'single-glb-variants',
    glbUrl: 'https://media.example/n001.glb',
    glbBytes: 1_000_000,
    posterFallback: null,
    camera: {
      frontCameraOrbit: '0deg 75deg 105%',
      backCameraOrbit: '180deg 75deg 105%',
      sideCameraOrbit: '90deg 75deg 105%',
      cameraTarget: '0m 0.8m 0m',
      defaultFieldOfView: '30deg',
    },
  },
  colourways: [WINE, BLACK],
  selectedColourway: WINE,
  fallbackUsed: false,
  fallbackMessage: null,
  siteSettings: {
    temporaryWordmark: 'RUN APPAREL',
    email: 'hello@wear-run.com',
    whatsappNumber: '+15550100123',
  },
  related: [],
} as unknown as ViewerApiSuccess

async function flushMicrotasks(turns = 6) {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve()
  }
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.useFakeTimers()
  for (const key of Object.keys(renderCounts)) delete renderCounts[key]
  seenStagePreviews.length = 0

  window.history.replaceState({}, '', '/products/n001/wine')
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
  vi.mocked(fetchViewerData).mockResolvedValue(PAYLOAD)

  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('App colourway hover preview isolation via StageBand', () => {
  it('updates Stage preview on colourway hover with 0 re-renders of App sibling sections', async () => {
    await act(async () => {
      root.render(<App />)
      await flushMicrotasks(10)
      await vi.advanceTimersByTimeAsync(1_500)
      await vi.dynamicImportSettled()
      await vi.advanceTimersByTimeAsync(10)
      await flushMicrotasks(6)
    })
    await act(async () => {
      await vi.dynamicImportSettled()
      await vi.advanceTimersByTimeAsync(10)
      await flushMicrotasks(6)
    })
    // LazyFooter resolves via dynamic import() on mount; flush one more act turn so
    // its Suspense boundary commits before we snapshot the sibling render baseline.
    await act(async () => {
      await vi.dynamicImportSettled()
      await flushMicrotasks(10)
    })

    const blackTab = host.querySelector('#colourway-tab-black') as HTMLButtonElement | null
    expect(blackTab).not.toBeNull()
    expect(renderCounts.Footer).toBeGreaterThan(0)

    const baseline = { ...renderCounts }

    // Hover the second colourway tab and wait for hover intent.
    await act(async () => {
      blackTab?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      await vi.advanceTimersByTimeAsync(HOVER_INTENT_MS + 10)
      await flushMicrotasks(4)
    })

    expect(host.querySelector('[data-testid="mock-stage"]')?.getAttribute('data-preview')).toBe(
      'black',
    )
    expect(seenStagePreviews.at(-1)).toBe('black')
    expect(renderCounts.Stage).toBeGreaterThan(baseline.Stage ?? 0)

    // Zero re-renders of every App sibling section.
    for (const sibling of [
      'Header',
      'GarmentTrail',
      'ProductPanel',
      'ProductFilm',
      'CustomisationSection',
      'RelatedGarments',
      'ContactSection',
      'MobileActionBar',
      'Footer',
    ]) {
      expect(renderCounts[sibling] ?? 0, `${sibling} should not re-render on hover`).toBe(
        baseline[sibling] ?? 0,
      )
    }

    // Leaving the tab clears the preview back to null, still with 0 sibling re-renders.
    await act(async () => {
      blackTab?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
      await vi.advanceTimersByTimeAsync(10)
      await flushMicrotasks(4)
    })

    expect(host.querySelector('[data-testid="mock-stage"]')?.getAttribute('data-preview')).toBe('')
    for (const sibling of ['ProductPanel', 'ContactSection', 'RelatedGarments', 'Footer']) {
      expect(renderCounts[sibling] ?? 0, `${sibling} should not re-render on hover leave`).toBe(
        baseline[sibling] ?? 0,
      )
    }
  })
})

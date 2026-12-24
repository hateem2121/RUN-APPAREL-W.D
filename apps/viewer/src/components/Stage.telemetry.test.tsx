import type { ViewerApiSuccess, ViewerColourway, ViewerProduct } from '@run-apparel/shared'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@google/model-viewer', () => ({
  ModelViewerElement: {},
}))

vi.mock('../lib/environmentImage', () => ({
  chooseEnvironment: () => Promise.resolve({ image: null, failure: null }),
}))

vi.mock('../lib/pictureFirst', () => ({
  pictureHeadStart: () => Promise.resolve(),
}))

import { STALL_MS } from '@run-apparel/shared/download'
import { Stage } from './Stage'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const SELECTED: ViewerColourway = {
  variantId: 'N001-WINE',
  displayName: 'Wine',
  slug: 'wine',
  hexSwatch: '#5b1e2d',
  glbUrl: null,
  glbBytes: null,
  poster: {
    url: 'https://media.example/wine-poster.png',
    alt: 'Velocity Performance Tee in Wine',
    width: 1200,
    height: 1600,
  },
  render: {
    url: 'https://media.example/wine-hd.png',
    alt: 'Velocity Performance Tee in Wine HD',
    width: 1200,
    height: 1600,
  },
  posterPreview: null,
} as unknown as ViewerColourway

function makeData(glbBytes: number | null): ViewerApiSuccess {
  return {
    product: {
      slug: 'n001',
      productCode: 'N001',
      productName: 'Velocity Performance Tee',
      category: 'athletic',
      shortDescription: 'A race-fit training tee.',
      fabricComposition: '88% Nylon / 12% Spandex',
      gsm: '160–220 GSM',
      garmentFit: 'Race fit',
      performanceFeatures: ['Moisture management'],
      variantMode: 'single-glb-variants',
      glbUrl: 'https://media.example/n001.glb',
      glbBytes,
      colourways: [SELECTED],
      camera: {
        frontCameraOrbit: '0deg 75deg 105%',
        backCameraOrbit: '180deg 75deg 105%',
        sideCameraOrbit: '90deg 75deg 105%',
        cameraTarget: '0m 0.8m 0m',
        defaultFieldOfView: '30deg',
      },
    } as unknown as ViewerProduct,
    colourways: [SELECTED],
    selectedColourway: SELECTED,
  } as unknown as ViewerApiSuccess
}

let host: HTMLDivElement
let root: Root
let posthogEvents: Array<[string, Record<string, unknown>]>
let analyticsEvents: Array<Record<string, string>>
let onAnalytics: (event: Event) => void

async function flushMicrotasks(turns = 8) {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve()
  }
}

function makeGlbBytes(totalBytes: number): Uint8Array {
  const bytes = new Uint8Array(totalBytes)
  bytes[0] = 0x67
  bytes[1] = 0x6c
  bytes[2] = 0x54
  bytes[3] = 0x46
  const view = new DataView(bytes.buffer)
  view.setUint32(4, 2, true)
  view.setUint32(8, totalBytes, true)
  return bytes
}

beforeEach(() => {
  vi.useFakeTimers()
  posthogEvents = []
  analyticsEvents = []

  const w = window as unknown as { posthog?: unknown; runTrackersStarted?: boolean }
  w.posthog = {
    capture: (name: string, props: Record<string, unknown>) => posthogEvents.push([name, props]),
  }
  w.runTrackersStarted = true

  onAnalytics = (event: Event) => {
    analyticsEvents.push((event as CustomEvent<Record<string, string>>).detail)
  }
  document.addEventListener('run:analytics', onAnalytics)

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

  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:https://viewer.test/model')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((type: string) => {
    if (type === 'webgl2' || type === 'webgl') {
      return {} as unknown as ReturnType<typeof HTMLCanvasElement.prototype.getContext>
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
  document.removeEventListener('run:analytics', onAnalytics)
  const w = window as unknown as { posthog?: unknown; runTrackersStarted?: boolean }
  delete w.posthog
  delete w.runTrackersStarted
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const loaderTimings = () =>
  posthogEvents
    .filter(([name, props]) => name === 'loader_timing' && props.loader === 'model_3d')
    .map(([, props]) => props)

describe('Stage — model_3d loader_timing outcomes', () => {
  it('emits reason=ready when model-viewer fires load', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: {
          get: (name: string) => {
            const key = name.toLowerCase()
            if (key === 'content-length') return '1000'
            if (key === 'content-type') return 'model/gltf-binary'
            return null
          },
        },
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(makeGlbBytes(1000))
            controller.close()
          },
        }),
      })),
    )

    await act(async () => {
      root.render(<Stage data={makeData(1000)} selected={SELECTED} />)
      await flushMicrotasks()
    })

    const mv = host.querySelector('model-viewer') as HTMLElement | null
    expect(mv).not.toBeNull()
    await act(async () => {
      mv?.dispatchEvent(new Event('load'))
      await flushMicrotasks()
    })

    expect(loaderTimings()).toHaveLength(1)
    expect(loaderTimings()[0]).toMatchObject({ loader: 'model_3d', reason: 'ready' })
    expect(loaderTimings().some((p) => p.reason === 'ended')).toBe(false)
  })

  it('emits reason=fallback when the download fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 404,
        headers: { get: () => null },
        body: null,
      })),
    )

    await act(async () => {
      root.render(<Stage data={makeData(1000)} selected={SELECTED} />)
      await flushMicrotasks()
    })

    expect(loaderTimings()).toHaveLength(1)
    expect(loaderTimings()[0]).toMatchObject({ loader: 'model_3d', reason: 'fallback' })
    expect(loaderTimings().some((p) => p.reason === 'ended')).toBe(false)
  })

  it('emits reason=hd_toggle when showHd hides WorkingBlock during download', async () => {
    const pendingBody = new ReadableStream<Uint8Array>({
      start() {
        // Keep the stream open while HD is toggled on.
      },
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: {
          get: (name: string) =>
            name.toLowerCase() === 'content-type' ? 'model/gltf-binary' : null,
        },
        body: pendingBody,
      })),
    )

    const data = makeData(1000)
    await act(async () => {
      root.render(<Stage data={data} selected={SELECTED} />)
      await flushMicrotasks()
    })
    expect(host.querySelector('.working')).not.toBeNull()

    const hdButton = Array.from(host.querySelectorAll('button')).find((b) =>
      /hd/i.test(b.textContent ?? ''),
    )
    expect(hdButton).toBeDefined()
    await act(async () => {
      hdButton?.click()
      await flushMicrotasks()
    })

    expect(host.querySelector('.working')).toBeNull()
    expect(loaderTimings()).toHaveLength(1)
    expect(loaderTimings()[0]).toMatchObject({ loader: 'model_3d', reason: 'hd_toggle' })
    expect(loaderTimings().some((p) => p.reason === 'ended')).toBe(false)
  })

  it('emits reason=unmount when Stage unmounts while still downloading', async () => {
    const pendingBody = new ReadableStream<Uint8Array>({
      start() {
        // Keep the stream open until Stage unmounts.
      },
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: {
          get: (name: string) =>
            name.toLowerCase() === 'content-type' ? 'model/gltf-binary' : null,
        },
        body: pendingBody,
      })),
    )

    await act(async () => {
      root.render(<Stage data={makeData(1000)} selected={SELECTED} />)
      await flushMicrotasks()
    })
    expect(host.querySelector('.working')).not.toBeNull()

    await act(async () => {
      root.render(null)
      await flushMicrotasks()
    })

    expect(loaderTimings()).toHaveLength(1)
    expect(loaderTimings()[0]).toMatchObject({ loader: 'model_3d', reason: 'unmount' })
    expect(loaderTimings().some((p) => p.reason === 'ended')).toBe(false)
  })
})

describe('Stage — model_loaded bytes reporting when expectedBytes is exceeded', () => {
  it('reports actual downloaded bytes when Content-Length is absent and stream exceeds expectedBytes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: {
          get: (name: string) => {
            const key = name.toLowerCase()
            if (key === 'content-encoding') return 'gzip'
            if (key === 'content-type') return 'model/gltf-binary'
            return null
          },
        },
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            const payload = makeGlbBytes(1500)
            controller.enqueue(payload.slice(0, 600))
            controller.enqueue(payload.slice(600))
            controller.close()
          },
        }),
      })),
    )

    // expectedBytes (1000) is smaller than actual stream (1500), so fetchWithProgress resets total to 0.
    await act(async () => {
      root.render(<Stage data={makeData(1000)} selected={SELECTED} />)
      await flushMicrotasks()
    })

    const mv = host.querySelector('model-viewer') as HTMLElement | null
    expect(mv).not.toBeNull()
    await act(async () => {
      mv?.dispatchEvent(new Event('load'))
      await flushMicrotasks()
    })

    const loadedEvent = analyticsEvents.find((e) => e.event === 'model_loaded')
    expect(loadedEvent).toBeDefined()
    expect(loadedEvent?.bytes).toBe('1500')
  })

  it('resets downloadLoadedRef on retry so model_loaded reports only the successful attempt bytes', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    let attempt = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        attempt += 1
        if (attempt === 1) {
          return {
            ok: true,
            status: 200,
            headers: {
              get: (name: string) =>
                name.toLowerCase() === 'content-type' ? 'model/gltf-binary' : null,
            },
            body: new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(new Uint8Array(400))
                init?.signal?.addEventListener('abort', () => {
                  controller.error(new DOMException('Aborted', 'AbortError'))
                })
              },
            }),
          }
        }
        return {
          ok: true,
          status: 200,
          headers: {
            get: (name: string) =>
              name.toLowerCase() === 'content-type' ? 'model/gltf-binary' : null,
          },
          body: new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(makeGlbBytes(1200))
              controller.close()
            },
          }),
        }
      }),
    )

    await act(async () => {
      root.render(<Stage data={makeData(500)} selected={SELECTED} />)
      await flushMicrotasks()
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(STALL_MS + 1000)
      await flushMicrotasks(12)
    })
    expect(attempt).toBe(2)

    const mv = host.querySelector('model-viewer') as HTMLElement | null
    expect(mv).not.toBeNull()
    await act(async () => {
      mv?.dispatchEvent(new Event('load'))
      await flushMicrotasks()
    })

    const loadedEvent = analyticsEvents.find((e) => e.event === 'model_loaded')
    expect(loadedEvent).toBeDefined()
    expect(loadedEvent?.bytes).toBe('1200')
  })
})

import type { ViewerApiSuccess, ViewerColourway, ViewerProduct } from '@run-apparel/shared'
import { act, Profiler } from 'react'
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

const stageControlsRenderSpy = vi.fn()
vi.mock('./StageControls', async () => {
  const actual = await vi.importActual<typeof import('./StageControls')>('./StageControls')
  return {
    ...actual,
    StageControls: (props: Parameters<typeof actual.StageControls>[0]) => {
      stageControlsRenderSpy()
      return actual.StageControls(props)
    },
  }
})

import { STALL_MS } from '../lib/downloadWithRetries'
import { GarmentSeam } from './GarmentSeam'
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
  posterPreview: null,
  hdImages: [
    {
      url: 'https://media.example/wine-hd.png',
      alt: 'Velocity Performance Tee in Wine',
      width: 1200,
      height: 1600,
    },
  ],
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
    selectedColourway: SELECTED,
  } as unknown as ViewerApiSuccess
}

/** Builds an RGBA image buffer with a solid opaque square so traceContour yields >= 24 points. */
function makeSilhouetteRgba(width: number, height: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4)
  const padX = Math.floor(width * 0.25)
  const padY = Math.floor(height * 0.25)
  for (let y = padY; y < height - padY; y++) {
    for (let x = padX; x < width - padX; x++) {
      const idx = (y * width + x) * 4
      data[idx] = 91
      data[idx + 1] = 30
      data[idx + 2] = 45
      data[idx + 3] = 255
    }
  }
  return data
}

class FakePath2D {
  moveTo() {}
  lineTo() {}
  closePath() {}
}

class FakeImage {
  crossOrigin = ''
  naturalWidth = 100
  naturalHeight = 100
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  private _src = ''
  get src() {
    return this._src
  }
  set src(value: string) {
    this._src = value
    queueMicrotask(() => {
      this.onload?.()
    })
  }
}

let host: HTMLDivElement
let root: Root
let seamDrawCount = 0
let seamDrawFrames: number[] = []
let currentFrameId = 0

function installCanvasAndBrowserStubs() {
  seamDrawCount = 0
  seamDrawFrames = []
  currentFrameId = 0

  vi.stubGlobal('Path2D', FakePath2D)
  vi.stubGlobal('Image', FakeImage)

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

  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockImplementation(
    () =>
      ({
        width: 320,
        height: 480,
        top: 0,
        left: 0,
        right: 320,
        bottom: 480,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect,
  )

  const originalGetContext = HTMLCanvasElement.prototype.getContext
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
    type: string,
  ) {
    if (type === 'webgl2' || type === 'webgl') {
      return {} as unknown as ReturnType<typeof originalGetContext>
    }
    if (type === '2d') {
      const isSeam = this.classList.contains('stage__seam')
      return {
        setTransform: vi.fn(),
        drawImage: vi.fn(),
        getImageData: (_x: number, _y: number, w: number, h: number) => ({
          data: makeSilhouetteRgba(w, h),
        }),
        isPointInPath: () => true,
        createPattern: () => ({}),
        fillRect: vi.fn(),
        clearRect: vi.fn(() => {
          if (isSeam) {
            seamDrawCount += 1
            seamDrawFrames.push(currentFrameId)
          }
        }),
        fill: vi.fn(),
        stroke: vi.fn(),
        setLineDash: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        arc: vi.fn(),
      } as unknown as ReturnType<typeof originalGetContext>
    }
    return null
  })
}

async function flushMicrotasks(turns = 6) {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve()
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  stageControlsRenderSpy.mockClear()
  installCanvasAndBrowserStubs()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('Stage progress throttling and GarmentSeam rAF coalescing', () => {
  it('caps Stage renders and GarmentSeam draws over a 200-chunk / 1,000 ms GLB stream', async () => {
    const CHUNKS = 200
    const CHUNK_BYTES = 10_000
    const TOTAL_BYTES = CHUNKS * CHUNK_BYTES
    const INTERVAL_MS = 5

    let streamController: ReadableStreamDefaultController<Uint8Array> | null = null
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        streamController = controller
      },
    })

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: {
          get: (name: string) => {
            const key = name.toLowerCase()
            if (key === 'content-length') return String(TOTAL_BYTES)
            if (key === 'content-type') return 'model/gltf-binary'
            return null
          },
        },
        body,
      })),
    )

    let totalStageRenders = 0
    await act(async () => {
      root.render(
        <Profiler
          id="stage"
          onRender={() => {
            totalStageRenders += 1
          }}
        >
          <Stage data={makeData(TOTAL_BYTES)} selected={SELECTED} />
        </Profiler>,
      )
      await flushMicrotasks()
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
      await flushMicrotasks()
      await vi.advanceTimersByTimeAsync(1)
      await flushMicrotasks()
    })

    // Baseline renders before chunks arrive (mount, libReady, initial download setup, GarmentSeam layout).
    const rendersBeforeChunks = totalStageRenders
    const mainTreeRendersBeforeChunks = stageControlsRenderSpy.mock.calls.length
    const drawsBeforeChunks = seamDrawCount
    expect(drawsBeforeChunks).toBeGreaterThanOrEqual(1)
    seamDrawFrames = []

    // <model-viewer> stays non-interactive while !modelLoaded so early mobile taps do not queue on it.
    const mvBeforeLoad = host.querySelector('model-viewer') as HTMLElement | null
    expect(mvBeforeLoad?.style.pointerEvents).toBe('none')

    // Feed 200 chunks at 5 ms intervals (1,000 ms total).
    for (let i = 0; i < CHUNKS; i++) {
      await act(async () => {
        currentFrameId = Math.floor(((i + 1) * INTERVAL_MS) / 16)
        streamController?.enqueue(new Uint8Array(CHUNK_BYTES))
        await flushMicrotasks(4)
        await vi.advanceTimersByTimeAsync(INTERVAL_MS)
      })
    }

    // Stage's main tree must NOT re-render during the 10 Hz download progress ticks.
    const mainTreeRendersDuringChunks =
      stageControlsRenderSpy.mock.calls.length - mainTreeRendersBeforeChunks
    expect(mainTreeRendersDuringChunks).toBe(0)
    // WorkingBlock and GarmentSeam still updated during the stream.
    expect(
      Number.parseInt(host.querySelector('.working__pct')?.textContent ?? '0', 10),
    ).toBeGreaterThanOrEqual(80)

    // Close stream and flush completion + final rAF.
    await act(async () => {
      currentFrameId += 1
      streamController?.close()
      await flushMicrotasks(8)
      await vi.advanceTimersByTimeAsync(20)
    })

    const progressRenders = totalStageRenders - rendersBeforeChunks
    const progressDraws = seamDrawCount - drawsBeforeChunks

    // Verify Stage transitioned to `preparing` at 100% and passed the blob URL to <model-viewer>.
    const progressBar = host.querySelector('progress') as HTMLProgressElement | null
    expect(progressBar).not.toBeNull()
    expect(progressBar?.hasAttribute('value')).toBe(false)
    const mv = host.querySelector('model-viewer') as (HTMLElement & { src?: string }) | null
    expect(mv).not.toBeNull()
    expect(mv?.src ?? mv?.getAttribute('src')).toBe('blob:https://viewer.test/model')

    // Once `load` fires, <model-viewer> becomes interactive again.
    await act(async () => {
      mv?.dispatchEvent(new Event('load'))
      await flushMicrotasks()
    })
    expect(mv?.style.pointerEvents).toBe('')

    // Overlay commits stay bounded (~10-12 progress ticks + completion/load), never ~200.
    expect(progressRenders).toBeGreaterThanOrEqual(10)
    expect(progressRenders).toBeLessThanOrEqual(20)

    // Coalesced: GarmentSeam draws at most once per animation frame (and bounded by throttled commits).
    expect(progressDraws).toBeGreaterThanOrEqual(10)
    expect(progressDraws).toBeLessThanOrEqual(15)
    expect(new Set(seamDrawFrames).size).toBe(seamDrawFrames.length)
  })

  it('flushes final bytesLoaded on completion when total is unknown and last chunk falls inside a throttle window', async () => {
    let streamController: ReadableStreamDefaultController<Uint8Array> | null = null
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        streamController = controller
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
        body,
      })),
    )

    await act(async () => {
      root.render(<Stage data={makeData(null)} selected={SELECTED} />)
      await flushMicrotasks()
    })

    // Chunk 1 at 10 ms: 500 KB -> first-byte flush commits 0.5 MB.
    await act(async () => {
      streamController?.enqueue(new Uint8Array(524_288))
      await flushMicrotasks(4)
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(host.textContent).toContain('0.5 MB')

    // Chunk 2 at +20 ms (inside 100 ms throttle window): +1.0 MB -> total 1.5 MB.
    await act(async () => {
      streamController?.enqueue(new Uint8Array(1_048_576))
      await flushMicrotasks(4)
      await vi.advanceTimersByTimeAsync(20)
    })
    // Still throttled before completion.
    expect(host.textContent).toContain('0.5 MB')

    // Stream completes -> .then flushes final 1.5 MB before setting resolvedSrc.
    await act(async () => {
      streamController?.close()
      await flushMicrotasks(8)
    })
    expect(host.textContent).toContain('1.5 MB')
    const mv = host.querySelector('model-viewer') as (HTMLElement & { src?: string }) | null
    expect(mv?.src ?? mv?.getAttribute('src')).toBe('blob:https://viewer.test/model')
  })

  it('clears retryWaiting immediately on retry byte 1 after a stalled attempt', async () => {
    let attemptCount = 0
    let secondController: ReadableStreamDefaultController<Uint8Array> | null = null

    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        attemptCount += 1
        if (attemptCount === 1) {
          const stalledBody = new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new Uint8Array(1024))
              init?.signal?.addEventListener('abort', () => {
                controller.error(new DOMException('Aborted', 'AbortError'))
              })
            },
          })
          return {
            ok: true,
            status: 200,
            headers: {
              get: (name: string) => {
                const key = name.toLowerCase()
                if (key === 'content-length') return '100000'
                if (key === 'content-type') return 'model/gltf-binary'
                return null
              },
            },
            body: stalledBody,
          }
        }
        const retryBody = new ReadableStream<Uint8Array>({
          start(controller) {
            secondController = controller
          },
        })
        return {
          ok: true,
          status: 200,
          headers: {
            get: (name: string) => {
              const key = name.toLowerCase()
              if (key === 'content-length') return '100000'
              if (key === 'content-type') return 'model/gltf-binary'
              return null
            },
          },
          body: retryBody,
        }
      }),
    )

    await act(async () => {
      root.render(<Stage data={makeData(100_000)} selected={SELECTED} />)
      await flushMicrotasks()
    })

    // Trigger stall watchdog on attempt 1 + retry backoff to enter attempt 2 with 0 bytes.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(STALL_MS + 1000)
      await flushMicrotasks(8)
    })

    expect(attemptCount).toBe(2)
    expect(host.querySelector('.stage__loading-detail')?.textContent).toContain('2')

    // Deliver retry byte 1 after only 5 ms (well inside the 100 ms throttle window).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5)
      secondController?.enqueue(new Uint8Array(10_000))
      await flushMicrotasks(6)
    })

    // retryWaiting must clear immediately on the first byte of attempt 2.
    expect(host.querySelector('.stage__loading-detail')).toBeNull()
    expect(host.querySelector('.working__pct')?.textContent).toBe('10%')

    // Finish attempt 2 cleanly.
    await act(async () => {
      secondController?.enqueue(new Uint8Array(90_000))
      secondController?.close()
      await flushMicrotasks(8)
    })
  })

  it('enters failure fallback state on HTTP error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 404,
        headers: { get: () => null },
        body: null,
      })),
    )

    const onFallbackChange = vi.fn()
    await act(async () => {
      root.render(
        <Stage data={makeData(100_000)} selected={SELECTED} onFallbackChange={onFallbackChange} />,
      )
      await flushMicrotasks(8)
    })

    expect(onFallbackChange).toHaveBeenLastCalledWith(true)
    expect(host.querySelector('.working')).toBeNull()
  })

  it('enters failure fallback state after repeated stalls exhaust retry attempts', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        const stalledBody = new ReadableStream<Uint8Array>({
          start(controller) {
            init?.signal?.addEventListener('abort', () => {
              controller.error(new DOMException('Aborted', 'AbortError'))
            })
          },
        })
        return {
          ok: true,
          status: 200,
          headers: {
            get: (name: string) =>
              name.toLowerCase() === 'content-type' ? 'model/gltf-binary' : null,
          },
          body: stalledBody,
        }
      }),
    )

    const onFallbackChange = vi.fn()
    await act(async () => {
      root.render(
        <Stage data={makeData(100_000)} selected={SELECTED} onFallbackChange={onFallbackChange} />,
      )
      await flushMicrotasks()
    })

    // Exhaust all 3 attempts (each stalls after STALL_MS + backoff).
    for (let attempt = 0; attempt < 3; attempt++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(STALL_MS + 2000)
        await flushMicrotasks(8)
      })
    }

    expect(onFallbackChange).toHaveBeenLastCalledWith(true)
    expect(host.querySelector('.working')).toBeNull()
  })

  it('coalesces multiple GarmentSeam fraction updates in one frame and cancels queued rAF on done or unmount', async () => {
    const rafCallbacks = new Map<number, FrameRequestCallback>()
    let nextRafId = 1
    const cancelSpy = vi.fn((id: number) => {
      rafCallbacks.delete(id)
    })
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: FrameRequestCallback) => {
        const id = nextRafId++
        rafCallbacks.set(id, cb)
        return id
      }),
    )
    vi.stubGlobal('cancelAnimationFrame', cancelSpy)

    await act(async () => {
      root.render(
        <GarmentSeam
          url="https://media.example/wine-hd.png"
          hex="#5b1e2d"
          fraction={0}
          done={false}
          reduceMotion={false}
        />,
      )
      await flushMicrotasks()
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
      await flushMicrotasks()
      await vi.advanceTimersByTimeAsync(1)
      await flushMicrotasks()
    })

    // Initial layout painted once.
    const drawsAfterLayout = seamDrawCount
    expect(drawsAfterLayout).toBe(1)

    // Push 10 fraction updates before a single animation frame fires.
    for (let i = 1; i <= 10; i++) {
      await act(async () => {
        root.render(
          <GarmentSeam
            url="https://media.example/wine-hd.png"
            hex="#5b1e2d"
            fraction={i / 10}
            done={false}
            reduceMotion={false}
          />,
        )
      })
    }

    // No synchronous redraw happened yet; only 1 rAF is queued.
    expect(seamDrawCount).toBe(drawsAfterLayout)
    expect(rafCallbacks.size).toBe(1)

    // Fire that single animation frame -> exactly 1 redraw.
    await act(async () => {
      const entries = [...rafCallbacks.entries()]
      rafCallbacks.clear()
      for (const [, cb] of entries) cb(16)
    })
    expect(seamDrawCount).toBe(drawsAfterLayout + 1)

    // Queue another redraw, then flip done=true before the frame fires -> queued rAF must be cancelled.
    await act(async () => {
      root.render(
        <GarmentSeam
          url="https://media.example/wine-hd.png"
          hex="#5b1e2d"
          fraction={0.95}
          done={false}
          reduceMotion={false}
        />,
      )
    })
    const queuedId = [...rafCallbacks.keys()][0]
    expect(queuedId).toBeDefined()

    await act(async () => {
      root.render(
        <GarmentSeam
          url="https://media.example/wine-hd.png"
          hex="#5b1e2d"
          fraction={1}
          done={true}
          reduceMotion={false}
        />,
      )
    })
    expect(cancelSpy).toHaveBeenCalledWith(queuedId)

    // Mount fresh seam, queue a redraw, and unmount before the frame fires -> queued rAF must be cancelled.
    await act(async () => {
      root.render(
        <GarmentSeam
          url="https://media.example/wine-hd-2.png"
          hex="#5b1e2d"
          fraction={0.1}
          done={false}
          reduceMotion={false}
        />,
      )
      await flushMicrotasks()
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
      await flushMicrotasks()
      await vi.advanceTimersByTimeAsync(1)
      await flushMicrotasks()
    })
    await act(async () => {
      root.render(
        <GarmentSeam
          url="https://media.example/wine-hd-2.png"
          hex="#5b1e2d"
          fraction={0.4}
          done={false}
          reduceMotion={false}
        />,
      )
    })
    const unmountQueuedId = [...rafCallbacks.keys()].at(-1)
    expect(unmountQueuedId).toBeDefined()

    await act(async () => {
      root.render(null)
    })
    expect(cancelSpy).toHaveBeenCalledWith(unmountQueuedId)
  })
})

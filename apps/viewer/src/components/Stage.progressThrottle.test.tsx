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

let stageBodyRenders = 0
let workingBlockRenders = 0

vi.mock('./StageControls', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./StageControls')>()
  return {
    ...actual,
    StageControls: (props: Parameters<typeof actual.StageControls>[0]) => (
      <Profiler
        id="stage-controls"
        onRender={() => {
          stageBodyRenders += 1
        }}
      >
        <actual.StageControls {...props} />
      </Profiler>
    ),
  }
})

vi.mock('./WorkingBlock', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./WorkingBlock')>()
  return {
    ...actual,
    WorkingBlock: (props: Parameters<typeof actual.WorkingBlock>[0]) => (
      <Profiler
        id="working-block"
        onRender={() => {
          workingBlockRenders += 1
        }}
      >
        <actual.WorkingBlock {...props} />
      </Profiler>
    ),
  }
})

import { STALL_MS } from '../lib/downloadWithRetries'
import { GarmentSeam } from './GarmentSeam'
import { DECODE_TIMEOUT_MS, Stage } from './Stage'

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
  stageBodyRenders = 0
  workingBlockRenders = 0
  vi.useFakeTimers()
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

    await act(async () => {
      root.render(<Stage data={makeData(TOTAL_BYTES)} selected={SELECTED} />)
      await flushMicrotasks()
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
      await flushMicrotasks()
      await vi.advanceTimersByTimeAsync(1)
      await flushMicrotasks()
    })

    // Baseline renders before chunks arrive (mount, libReady, initial download setup, GarmentSeam layout).
    const stageRendersBeforeChunks = stageBodyRenders
    const workingRendersBeforeChunks = workingBlockRenders
    const drawsBeforeChunks = seamDrawCount
    expect(drawsBeforeChunks).toBeGreaterThanOrEqual(1)
    seamDrawFrames = []

    // <model-viewer> stays non-interactive while !modelLoaded so early mobile taps do not queue on it.
    const mvBeforeLoad = host.querySelector('model-viewer') as HTMLElement | null
    expect(mvBeforeLoad?.style.pointerEvents).toBe('none')

    const placeholderImg = host.querySelector('.stage__placeholder') as HTMLImageElement | null
    expect(placeholderImg).not.toBeNull()
    expect(placeholderImg?.style.filter).toBe('blur(12px)')

    // Feed 200 chunks at 5 ms intervals (1,000 ms total).
    const firstChunk = makeGlbBytes(TOTAL_BYTES).slice(0, CHUNK_BYTES)
    for (let i = 0; i < CHUNKS; i++) {
      await act(async () => {
        currentFrameId = Math.floor(((i + 1) * INTERVAL_MS) / 16)
        streamController?.enqueue(i === 0 ? firstChunk : new Uint8Array(CHUNK_BYTES))
        await flushMicrotasks(4)
        await vi.advanceTimersByTimeAsync(INTERVAL_MS)
      })
    }

    const stageRendersDuringChunks = stageBodyRenders - stageRendersBeforeChunks
    // Zero progress-driven renders of Stage while chunks stream in.
    expect(stageRendersDuringChunks).toBe(0)

    // Close stream and flush completion + final rAF.
    await act(async () => {
      currentFrameId += 1
      streamController?.close()
      await flushMicrotasks(8)
      await vi.advanceTimersByTimeAsync(20)
    })

    const stageRendersAfterStream = stageBodyRenders - stageRendersBeforeChunks
    const workingProgressRenders = workingBlockRenders - workingRendersBeforeChunks
    const progressDraws = seamDrawCount - drawsBeforeChunks

    // Verify Stage transitioned to `preparing` at 100% and passed the blob URL to <model-viewer>.
    const progressBar = host.querySelector('progress') as HTMLProgressElement | null
    expect(progressBar).not.toBeNull()
    expect(progressBar?.hasAttribute('value')).toBe(false)
    const mv = host.querySelector('model-viewer') as (HTMLElement & { src?: string }) | null
    expect(mv).not.toBeNull()
    expect(mv?.src ?? mv?.getAttribute('src')).toBe('blob:https://viewer.test/model')
    expect(placeholderImg?.style.filter).toBe('blur(2px)')

    // Isolated: Stage commits at most 2 renders (completion/resolvedSrc), not 10-15 progress ticks.
    expect(stageRendersAfterStream).toBeLessThanOrEqual(2)
    // WorkingBlock still updates at ~10 Hz (first byte + 10 Hz ticks + completion/resolvedSrc).
    expect(workingProgressRenders).toBeGreaterThanOrEqual(10)
    expect(workingProgressRenders).toBeLessThanOrEqual(16)

    // Once `load` fires, <model-viewer> becomes interactive again.
    await act(async () => {
      mv?.dispatchEvent(new Event('load'))
      await flushMicrotasks()
    })
    expect(mv?.style.pointerEvents).toBe('')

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
    const unknownTotalPayload = makeGlbBytes(524_288 + 1_048_576)
    await act(async () => {
      streamController?.enqueue(unknownTotalPayload.slice(0, 524_288))
      await flushMicrotasks(4)
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(host.textContent).toContain('0.5 MB')

    // Chunk 2 at +20 ms (inside 100 ms throttle window): +1.0 MB -> total 1.5 MB.
    await act(async () => {
      streamController?.enqueue(unknownTotalPayload.slice(524_288))
      await flushMicrotasks(4)
      await vi.advanceTimersByTimeAsync(20)
    })
    // Still throttled before completion.
    expect(host.textContent).toContain('0.5 MB')

    // Stream completes -> .then flushes final 1.5 MB immediately, then yields a macrotask before setting resolvedSrc.
    await act(async () => {
      streamController?.close()
      await flushMicrotasks(8)
    })
    expect(host.textContent).toContain('1.5 MB')
    const mvBeforeYield = host.querySelector('model-viewer') as
      | (HTMLElement & { src?: string })
      | null
    expect(mvBeforeYield?.src ?? mvBeforeYield?.getAttribute('src')).toBeNull()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
      await flushMicrotasks(4)
    })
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
    const retryPayload = makeGlbBytes(100_000)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5)
      secondController?.enqueue(retryPayload.slice(0, 10_000))
      await flushMicrotasks(6)
    })

    // retryWaiting must clear immediately on the first byte of attempt 2.
    expect(host.querySelector('.stage__loading-detail')).toBeNull()
    expect(host.querySelector('.working__pct')?.textContent).toBe('10%')

    // Finish attempt 2 cleanly.
    await act(async () => {
      secondController?.enqueue(retryPayload.slice(10_000))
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

  it('times out a hung preparing decode after 15,000 ms of visible time and pauses while the tab is hidden', async () => {
    const diagnostics: CustomEvent[] = []
    const onDiagnostic = (event: Event) => diagnostics.push(event as CustomEvent)
    document.addEventListener('run:diagnostic', onDiagnostic)
    const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState')
    let visibility: DocumentVisibilityState = 'visible'
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    })

    try {
      const fetchMock = vi.fn(async () => ({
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
      }))
      vi.stubGlobal('fetch', fetchMock)

      const onFallbackChange = vi.fn()
      await act(async () => {
        root.render(
          <Stage data={makeData(1000)} selected={SELECTED} onFallbackChange={onFallbackChange} />,
        )
        await flushMicrotasks(10)
      })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
        await flushMicrotasks(4)
      })

      // GLB finished and `<model-viewer>` received the blob URL, so Stage is now in `preparing`.
      expect(host.querySelector('.stage__loading')).not.toBeNull()
      expect(host.querySelector('.stage__retry')).toBeNull()

      // Advance 10,000 ms of visible time: still decoding (5,000 ms left).
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000)
        await flushMicrotasks(4)
      })
      expect(host.querySelector('.stage__retry')).toBeNull()

      // Hide the tab and advance 30,000 ms: countdown must remain paused.
      await act(async () => {
        visibility = 'hidden'
        document.dispatchEvent(new Event('visibilitychange'))
        await vi.advanceTimersByTimeAsync(30_000)
        await flushMicrotasks(4)
      })
      expect(host.querySelector('.stage__retry')).toBeNull()
      expect(diagnostics.filter((e) => e.detail?.kind === 'model-decode-timeout')).toHaveLength(0)

      // Return to the tab: 4,000 ms visible is still below the remaining 5,000 ms.
      await act(async () => {
        visibility = 'visible'
        document.dispatchEvent(new Event('visibilitychange'))
        await vi.advanceTimersByTimeAsync(4_000)
        await flushMicrotasks(4)
      })
      expect(host.querySelector('.stage__retry')).toBeNull()

      // The remaining 1,000 ms (+ buffer) expires the 15,000 ms visible watchdog.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(DECODE_TIMEOUT_MS - 14_000 + 100)
        await flushMicrotasks(6)
      })
      expect(onFallbackChange).toHaveBeenLastCalledWith(true)
      expect(host.querySelector('.stage__loading')).toBeNull()
      expect(host.querySelector('.stage__picture')).not.toBeNull()
      expect(host.querySelector('.stage__retry')?.textContent).toBe('TRY 3D AGAIN')
      expect(diagnostics.map((e) => e.detail)).toContainEqual(
        expect.objectContaining({
          kind: 'model-decode-timeout',
          product: 'N001',
          reason: 'preparing-timeout',
        }),
      )

      // Clicking TRY 3D AGAIN after decode timeout must evict cachedGlbRef and issue a second fetch.
      expect(fetchMock).toHaveBeenCalledTimes(1)
      const retryBtn = host.querySelector<HTMLButtonElement>('.stage__retry')
      expect(retryBtn).not.toBeNull()
      await act(async () => {
        retryBtn?.click()
        await flushMicrotasks(10)
      })
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally {
      document.removeEventListener('run:diagnostic', onDiagnostic)
      if (originalVisibility) {
        Object.defineProperty(document, 'visibilityState', originalVisibility)
      } else {
        delete (document as unknown as { visibilityState?: DocumentVisibilityState })
          .visibilityState
      }
    }
  })

  it('shows TRY 3D AGAIN after 1 request on a captive-portal 200 text/html GLB response', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) =>
          name.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null,
      },
      body: { cancel: vi.fn(async () => {}) },
    }))
    vi.stubGlobal('fetch', fetchMock)

    await act(async () => {
      root.render(<Stage data={makeData(100_000)} selected={SELECTED} />)
      await flushMicrotasks(10)
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(host.querySelector('.stage__picture')).not.toBeNull()
    const retry = host.querySelector('.stage__retry') as HTMLButtonElement | null
    expect(retry?.textContent).toBe('TRY 3D AGAIN')
  })

  it.each(['empty body', 'truncated body'])(
    'retries %s 3 times and shows TRY 3D AGAIN for manual recovery',
    async (kind) => {
      const fetchMock = vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: {
          get: (name: string) => {
            const key = name.toLowerCase()
            if (key === 'content-type') return 'model/gltf-binary'
            if (key === 'content-length' && kind === 'truncated body') return '1000'
            return null
          },
        },
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            if (kind === 'truncated body') {
              controller.enqueue(makeGlbBytes(32))
            }
            controller.close()
          },
        }),
      }))
      vi.stubGlobal('fetch', fetchMock)

      await act(async () => {
        root.render(<Stage data={makeData(1000)} selected={SELECTED} />)
        await flushMicrotasks(10)
      })
      await act(async () => {
        await vi.runAllTimersAsync()
        await flushMicrotasks(10)
      })

      expect(fetchMock).toHaveBeenCalledTimes(3)
      expect(host.querySelector('.stage__picture')).not.toBeNull()
      const retry = host.querySelector('.stage__retry') as HTMLButtonElement | null
      expect(retry?.textContent).toBe('TRY 3D AGAIN')
    },
  )
})

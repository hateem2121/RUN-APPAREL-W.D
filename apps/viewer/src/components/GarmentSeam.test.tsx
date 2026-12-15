import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GarmentSeam } from './GarmentSeam'

interface MockContext {
  drawImage: ReturnType<typeof vi.fn>
  getImageData: ReturnType<typeof vi.fn>
  setTransform: ReturnType<typeof vi.fn>
  isPointInPath: ReturnType<typeof vi.fn>
  createPattern: ReturnType<typeof vi.fn>
  clearRect: ReturnType<typeof vi.fn>
  fillRect: ReturnType<typeof vi.fn>
  fill: ReturnType<typeof vi.fn>
  setLineDash: ReturnType<typeof vi.fn>
  stroke: ReturnType<typeof vi.fn>
  beginPath: ReturnType<typeof vi.fn>
  moveTo: ReturnType<typeof vi.fn>
  lineTo: ReturnType<typeof vi.fn>
  arc: ReturnType<typeof vi.fn>
  fillStyle: unknown
  strokeStyle: unknown
  lineCap: string
  lineJoin: string
  lineWidth: number
}

function makeOpaqueSquare(width: number, height: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 40; y < height - 40; y++) {
    for (let x = 40; x < width - 40; x++) {
      data[(y * width + x) * 4 + 3] = 255
    }
  }
  return data
}

describe('GarmentSeam frame batching and memoization', () => {
  let host: HTMLDivElement
  let root: Root
  let mainCtx: MockContext
  let rafCallbacks: Map<number, FrameRequestCallback>
  let nextFrameId: number
  let cancelledFrames: number[]
  let images: Array<{ onload: (() => void) | null; naturalWidth: number; naturalHeight: number }>

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)

    rafCallbacks = new Map()
    nextFrameId = 1
    cancelledFrames = []
    images = []

    const createMockCtx = (): MockContext => ({
      drawImage: vi.fn(),
      getImageData: vi.fn((_x: number, _y: number, w: number, h: number) => ({
        data: makeOpaqueSquare(w, h),
      })),
      setTransform: vi.fn(),
      isPointInPath: vi.fn(() => true),
      createPattern: vi.fn(() => ({}) as CanvasPattern),
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      fill: vi.fn(),
      setLineDash: vi.fn(),
      stroke: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      fillStyle: '',
      strokeStyle: '',
      lineCap: 'butt',
      lineJoin: 'miter',
      lineWidth: 1,
    })

    mainCtx = createMockCtx()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      return (this.classList.contains('stage__seam')
        ? mainCtx
        : createMockCtx()) as unknown as CanvasRenderingContext2D
    })
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 240,
      height: 240,
      top: 0,
      left: 0,
      right: 240,
      bottom: 240,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })

    vi.stubGlobal(
      'Path2D',
      class FakePath2D {
        moveTo() {}
        lineTo() {}
        closePath() {}
      },
    )
    vi.stubGlobal(
      'Image',
      class FakeImage {
        crossOrigin = ''
        naturalWidth = 240
        naturalHeight = 240
        onload: (() => void) | null = null
        set src(_value: string) {
          images.push(this)
        }
      },
    )
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: FrameRequestCallback) => {
        const id = nextFrameId++
        rafCallbacks.set(id, cb)
        return id
      }),
    )
    vi.stubGlobal(
      'cancelAnimationFrame',
      vi.fn((id: number) => {
        cancelledFrames.push(id)
        rafCallbacks.delete(id)
      }),
    )
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  const flushFrames = () => {
    const pending = [...rafCallbacks.entries()]
    rafCallbacks.clear()
    for (const [, cb] of pending) cb(performance.now())
  }

  const renderSeam = (props: Partial<Parameters<typeof GarmentSeam>[0]> = {}) => {
    act(() => {
      root.render(
        <GarmentSeam
          url="https://media.example/poster.webp"
          hex="#6b2d3c"
          fraction={0.1}
          done={false}
          reduceMotion={false}
          {...props}
        />,
      )
    })
  }

  const flushOnload = async () => {
    await act(async () => {
      images[0]?.onload?.()
      await new Promise((resolve) => setTimeout(resolve, 0))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  it('coalesces rapid fraction updates into one animation frame draw', async () => {
    renderSeam({ fraction: 0.1 })
    await flushOnload()
    // Initial layout draws once after the yielded poster image setup completes.
    expect(mainCtx.clearRect).toHaveBeenCalledTimes(1)
    mainCtx.clearRect.mockClear()

    renderSeam({ fraction: 0.25 })
    renderSeam({ fraction: 0.5 })
    renderSeam({ fraction: 0.75 })

    // No synchronous redraws during rapid updates, and only one frame queued.
    expect(mainCtx.clearRect).not.toHaveBeenCalled()
    expect(rafCallbacks.size).toBe(1)

    flushFrames()
    expect(mainCtx.clearRect).toHaveBeenCalledTimes(1)
  })

  it('yields via scheduler.yield before getImageData and between traceContour and layOut', async () => {
    const yieldSpy = vi.fn(() => Promise.resolve())
    vi.stubGlobal('scheduler', { yield: yieldSpy })

    renderSeam({ fraction: 0.1 })
    await act(async () => {
      images[0]?.onload?.()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(yieldSpy).toHaveBeenCalledTimes(2)
    expect(mainCtx.clearRect).toHaveBeenCalledTimes(1)
  })

  it('aborts contour layout if unmounted while yielded', async () => {
    let resumeYield: (() => void) | null = null
    vi.stubGlobal('scheduler', {
      yield: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resumeYield = resolve
          }),
      ),
    })

    renderSeam({ fraction: 0.1 })
    act(() => {
      images[0]?.onload?.()
    })
    act(() => root.unmount())
    await act(async () => {
      resumeYield?.()
      await Promise.resolve()
    })
    expect(mainCtx.clearRect).not.toHaveBeenCalled()
  })

  it('cancels a queued draw frame when done becomes true', async () => {
    renderSeam({ fraction: 0.2, reduceMotion: true })
    await flushOnload()
    mainCtx.clearRect.mockClear()
    mainCtx.fill.mockClear()

    renderSeam({ fraction: 0.6, reduceMotion: true })
    const queuedId = [...rafCallbacks.keys()][0]
    expect(queuedId).toBeDefined()

    renderSeam({ fraction: 1, done: true, reduceMotion: true })
    expect(cancelledFrames).toContain(queuedId)
    // Reduced-motion done clears the canvas once; flushing frames does not run a stale seam draw.
    expect(mainCtx.fill).not.toHaveBeenCalled()
    flushFrames()
    expect(mainCtx.fill).not.toHaveBeenCalled()
  })

  it('cancels a queued draw frame on unmount', async () => {
    renderSeam({ fraction: 0.2 })
    await flushOnload()
    renderSeam({ fraction: 0.5 })
    const queuedId = [...rafCallbacks.keys()][0]
    expect(queuedId).toBeDefined()

    act(() => root.unmount())
    expect(cancelledFrames).toContain(queuedId)
  })

  it('is wrapped in React.memo so unchanged props skip re-rendering', () => {
    expect((GarmentSeam as { $$typeof?: symbol }).$$typeof).toBe(Symbol.for('react.memo'))
  })
})

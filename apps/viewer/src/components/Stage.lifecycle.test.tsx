import type { DyeRun, ViewerApiSuccess, ViewerColourway, ViewerProduct } from '@run-apparel/shared'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const playDyeCalls: Array<{
  gate?: { until: Promise<unknown>; at: number }
  cancel: ReturnType<typeof vi.fn>
  resolveFirstFrame: () => void
  resolveFinished: () => void
}> = []

vi.mock('@google/model-viewer', () => ({
  ModelViewerElement: {},
}))

const chooseEnvironmentMock = vi.fn(() =>
  Promise.resolve({
    src: 'blob:https://viewer.test/env-1#studio-soft.hdr',
    failure: null,
  }),
)

vi.mock('../lib/environmentImage', () => ({
  chooseEnvironment: () => chooseEnvironmentMock(),
}))

vi.mock('../lib/pictureFirst', () => ({
  pictureHeadStart: () => Promise.resolve(),
}))

vi.mock('@run-apparel/shared', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@run-apparel/shared')>()
  return {
    ...actual,
    copyModelFrame: () => true,
    playDye: vi.fn((options: { gate?: { until: Promise<unknown>; at: number } }) => {
      let resolveFirstFrame = () => {}
      let resolveFinished = () => {}
      const firstFrame = new Promise<void>((resolve) => {
        resolveFirstFrame = resolve
      })
      const finished = new Promise<void>((resolve) => {
        resolveFinished = resolve
      })
      const cancel = vi.fn(() => {
        resolveFinished()
      })
      playDyeCalls.push({
        gate: options.gate,
        cancel,
        resolveFirstFrame,
        resolveFinished,
      })
      return { firstFrame, finished, cancel } as unknown as DyeRun
    }),
  }
})

import { reset3DBootstrapForTests } from '../lib/bootstrap3d'
import { Stage } from './Stage'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function makeColourway(
  slug: string,
  variantId: string,
  glbUrl: string | null = null,
): ViewerColourway {
  return {
    variantId,
    displayName: slug.toUpperCase(),
    slug,
    hexSwatch: '#5b1e2d',
    glbUrl,
    glbBytes: 1024,
    poster: {
      url: `https://media.example/${slug}-poster.png`,
      alt: `Tee in ${slug}`,
      width: 1200,
      height: 1600,
    },
    posterPreview: null,
    hdImages: [],
  } as unknown as ViewerColourway
}

const WINE = makeColourway('wine', 'N001-WINE')
const BLUSH = makeColourway('blush', 'N001-BLUSH')
const LIME = makeColourway('lime', 'N001-LIME')

function makeData(
  selected: ViewerColourway,
  options?: { separateMode?: boolean; glbUrl?: string; modelComingSoon?: boolean },
): ViewerApiSuccess {
  const separateMode = options?.separateMode ?? false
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
      variantMode: separateMode ? 'separate-glb-per-colour' : 'single-glb-variants',
      glbUrl: separateMode ? null : (options?.glbUrl ?? 'https://media.example/n001.glb'),
      glbBytes: 1024,
      modelComingSoon: options?.modelComingSoon,
      colourways: [WINE, BLUSH, LIME],
      camera: {
        frontCameraOrbit: '0deg 75deg 105%',
        backCameraOrbit: '180deg 75deg 105%',
        sideCameraOrbit: '90deg 75deg 105%',
        cameraTarget: '0m 0.8m 0m',
        defaultFieldOfView: '30deg',
      },
    } as unknown as ViewerProduct,
    selectedColourway: selected,
  } as unknown as ViewerApiSuccess
}

let host: HTMLDivElement
let root: Root
let reducedMotionMatches = false
let objectUrlCounter = 0

async function flushMicrotasks(turns = 8) {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve()
  }
  await new Promise((resolve) => setTimeout(resolve, 0))
  for (let i = 0; i < 4; i++) {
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

function stubGlbFetch() {
  const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => ({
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
        controller.enqueue(makeGlbBytes(16))
        controller.close()
      },
    }),
  }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function installBrowserStubs() {
  objectUrlCounter = 0
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? reducedMotionMatches : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  })

  vi.spyOn(URL, 'createObjectURL').mockImplementation(
    () => `blob:https://viewer.test/model-${++objectUrlCounter}`,
  )
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})

  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
    type: string,
  ) {
    if (type === 'webgl2' || type === 'webgl') {
      return {} as unknown as RenderingContext
    }
    if (type === '2d') {
      return {
        setTransform: vi.fn(),
        drawImage: vi.fn(),
        clearRect: vi.fn(),
        fillRect: vi.fn(),
      } as unknown as RenderingContext
    }
    return null
  })
}

/** Attach a shadow root with a non-zero canvas so copyModelFrame(mv, old) returns true. */
function makeModelViewerLive(mv: HTMLElement, variants = ['N001-WINE', 'N001-BLUSH', 'N001-LIME']) {
  const shadow = mv.shadowRoot ?? mv.attachShadow({ mode: 'open' })
  if (!shadow.querySelector('canvas')) {
    const canvas = document.createElement('canvas')
    Object.defineProperty(canvas, 'width', { value: 300, configurable: true })
    Object.defineProperty(canvas, 'height', { value: 400, configurable: true })
    shadow.appendChild(canvas)
  }
  Object.defineProperty(mv, 'availableVariants', {
    value: variants,
    configurable: true,
    writable: true,
  })
}

function trackVariantAppliedListeners(mv: HTMLElement) {
  const active = new Set<EventListenerOrEventListenerObject>()
  const origAdd = mv.addEventListener.bind(mv)
  const origRemove = mv.removeEventListener.bind(mv)
  mv.addEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ) => {
    if (type === 'variant-applied' && listener) active.add(listener)
    if (listener) origAdd(type, listener, options)
  }) as typeof mv.addEventListener
  mv.removeEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ) => {
    if (type === 'variant-applied' && listener) active.delete(listener)
    if (listener) origRemove(type, listener, options)
  }) as typeof mv.removeEventListener
  return active
}

beforeEach(() => {
  playDyeCalls.length = 0
  chooseEnvironmentMock.mockClear()
  // #862 caches the module and lighting promises for the page; each test is its own page.
  reset3DBootstrapForTests()
  reducedMotionMatches = false
  installBrowserStubs()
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

describe('Stage variant-applied listener lifecycle', () => {
  it('registers zero dye variant-applied listeners when reduced motion prevents playDye', async () => {
    reducedMotionMatches = true
    stubGlbFetch()

    const data = makeData(WINE)
    await act(async () => {
      root.render(<Stage data={data} selected={WINE} />)
      await flushMicrotasks()
    })

    const mv = host.querySelector('model-viewer') as HTMLElement & { variantName?: string }
    expect(mv).not.toBeNull()
    makeModelViewerLive(mv)
    const activeListeners = trackVariantAppliedListeners(mv)

    await act(async () => {
      mv.dispatchEvent(new Event('load'))
      await flushMicrotasks()
    })
    expect(activeListeners.size).toBe(0)

    // Switch WINE -> BLUSH -> LIME under reduced motion: playDye never runs, so no listener leaks.
    await act(async () => {
      root.render(<Stage data={data} selected={BLUSH} />)
      await flushMicrotasks()
    })
    await act(async () => {
      root.render(<Stage data={data} selected={LIME} />)
      await flushMicrotasks()
    })

    expect(playDyeCalls).toHaveLength(0)
    expect(activeListeners.size).toBe(0)
    expect(mv.variantName).toBe('N001-LIME')
  })

  it('detaches superseded listeners on rapid A -> B -> C switches and ignores B variant-applied', async () => {
    stubGlbFetch()

    const data = makeData(WINE)
    await act(async () => {
      root.render(<Stage data={data} selected={WINE} />)
      await flushMicrotasks()
    })

    const mv = host.querySelector('model-viewer') as HTMLElement & { variantName?: string }
    makeModelViewerLive(mv)
    const activeListeners = trackVariantAppliedListeners(mv)

    await act(async () => {
      mv.dispatchEvent(new Event('load'))
      await flushMicrotasks()
    })
    expect(mv.variantName).toBe('N001-WINE')
    expect(activeListeners.size).toBe(0)

    // Switch A -> B: registers exactly 1 dye variant-applied listener for B.
    await act(async () => {
      root.render(<Stage data={data} selected={BLUSH} />)
      await flushMicrotasks()
    })
    expect(playDyeCalls).toHaveLength(1)
    expect(activeListeners.size).toBe(1)

    // Rapidly switch B -> C before B finishes: B's listener must be removed, only C's remains.
    await act(async () => {
      root.render(<Stage data={data} selected={LIME} />)
      await flushMicrotasks()
    })
    expect(playDyeCalls).toHaveLength(2)
    expect(activeListeners.size).toBe(1)

    let cGateResolved = false
    void playDyeCalls[1]?.gate?.until.then(() => {
      cGateResolved = true
    })

    // Intermediate B variant-applied arrives: must NOT resolve C's gate or remove C's listener.
    await act(async () => {
      mv.variantName = 'N001-BLUSH'
      mv.dispatchEvent(new Event('variant-applied'))
      await flushMicrotasks()
    })
    expect(cGateResolved).toBe(false)
    expect(activeListeners.size).toBe(1)

    // Target C variant-applied arrives: resolves C's gate and detaches C's listener.
    await act(async () => {
      mv.variantName = 'N001-LIME'
      mv.dispatchEvent(new Event('variant-applied'))
      await flushMicrotasks()
    })
    expect(cGateResolved).toBe(true)
    expect(activeListeners.size).toBe(0)
  })

  it('detaches pending variant-applied listener and cancels dye run on unmount', async () => {
    stubGlbFetch()

    const data = makeData(WINE)
    await act(async () => {
      root.render(<Stage data={data} selected={WINE} />)
      await flushMicrotasks()
    })

    const mv = host.querySelector('model-viewer') as HTMLElement & { variantName?: string }
    makeModelViewerLive(mv)
    const activeListeners = trackVariantAppliedListeners(mv)

    await act(async () => {
      mv.dispatchEvent(new Event('load'))
      await flushMicrotasks()
    })

    await act(async () => {
      root.render(<Stage data={data} selected={BLUSH} />)
      await flushMicrotasks()
    })
    expect(playDyeCalls).toHaveLength(1)
    expect(activeListeners.size).toBe(1)

    await act(async () => {
      root.render(null)
      await flushMicrotasks()
    })
    expect(playDyeCalls[0]?.cancel).toHaveBeenCalledTimes(1)
    expect(activeListeners.size).toBe(0)
  })
})

function stubManualRaf() {
  let nextId = 1
  const pending = new Map<number, FrameRequestCallback>()
  const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    const id = nextId++
    pending.set(id, cb)
    return id
  })
  const cancelRaf = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
    pending.delete(id)
  })
  const flush = (time = 16) => {
    const entries = [...pending.entries()]
    pending.clear()
    for (const [, cb] of entries) cb(time)
  }
  return { raf, cancelRaf, pending, flush }
}

function trackVariantWrites(mv: HTMLElement & { variantName?: string }) {
  let value = mv.variantName
  const writes: Array<string | undefined> = []
  Object.defineProperty(mv, 'variantName', {
    configurable: true,
    get: () => value,
    set: (next: string | undefined) => {
      value = next
      writes.push(next)
    },
  })
  return writes
}

describe('Stage variant apply decoupled from dye run cleanup', () => {
  it('applies target variant when playDye resolves finished and firstFrame synchronously before rAF', async () => {
    stubGlbFetch()

    const data = makeData(WINE)
    await act(async () => {
      root.render(<Stage data={data} selected={WINE} />)
      await flushMicrotasks()
    })

    const mv = host.querySelector('model-viewer') as HTMLElement & { variantName?: string }
    makeModelViewerLive(mv)

    await act(async () => {
      mv.dispatchEvent(new Event('load'))
      await flushMicrotasks()
    })
    expect(mv.variantName).toBe('N001-WINE')

    const writes = trackVariantWrites(mv)
    const raf = stubManualRaf()

    await act(async () => {
      root.render(<Stage data={data} selected={BLUSH} />)
      await flushMicrotasks()
    })
    expect(playDyeCalls).toHaveLength(1)

    // Synchronous bailout: finished and firstFrame resolve together before any rAF runs.
    await act(async () => {
      playDyeCalls[0]?.resolveFinished()
      playDyeCalls[0]?.resolveFirstFrame()
      await flushMicrotasks()
    })

    expect(mv.variantName).toBe('N001-BLUSH')
    expect(writes).toEqual(['N001-BLUSH'])

    await act(async () => {
      raf.flush()
      await flushMicrotasks()
    })
    expect(writes).toEqual(['N001-BLUSH'])
  })

  it('applies target variant when finished resolves after firstFrame but before queued rAF runs', async () => {
    stubGlbFetch()

    const data = makeData(WINE)
    await act(async () => {
      root.render(<Stage data={data} selected={WINE} />)
      await flushMicrotasks()
    })

    const mv = host.querySelector('model-viewer') as HTMLElement & { variantName?: string }
    makeModelViewerLive(mv)

    await act(async () => {
      mv.dispatchEvent(new Event('load'))
      await flushMicrotasks()
    })
    expect(mv.variantName).toBe('N001-WINE')

    const writes = trackVariantWrites(mv)
    const raf = stubManualRaf()

    await act(async () => {
      root.render(<Stage data={data} selected={BLUSH} />)
      await flushMicrotasks()
    })
    expect(playDyeCalls).toHaveLength(1)

    // Normal firstFrame queues rAF, deferring the variant write by one frame.
    let queuedRafId: number | undefined
    await act(async () => {
      const pendingBefore = new Set(raf.pending.keys())
      playDyeCalls[0]?.resolveFirstFrame()
      await Promise.resolve()
      queuedRafId = [...raf.pending.keys()].find((id) => !pendingBefore.has(id))
      await flushMicrotasks()
    })
    if (queuedRafId === undefined) {
      throw new Error('Expected Stage to queue an animation frame after firstFrame')
    }
    expect(raf.pending.has(queuedRafId)).toBe(true)
    expect(mv.variantName).toBe('N001-WINE')

    // Tab hides or tick finishes early before the queued rAF fires.
    raf.cancelRaf.mockClear()
    await act(async () => {
      playDyeCalls[0]?.resolveFinished()
      await flushMicrotasks()
    })
    expect(raf.cancelRaf).toHaveBeenCalledWith(queuedRafId)
    expect(raf.pending.has(queuedRafId)).toBe(false)
    expect(mv.variantName).toBe('N001-BLUSH')
    expect(writes).toEqual(['N001-BLUSH'])

    await act(async () => {
      raf.flush()
      await flushMicrotasks()
    })
    expect(writes).toEqual(['N001-BLUSH'])
  })

  it('keeps one-frame deferral after firstFrame during a normal visible transition', async () => {
    stubGlbFetch()

    const data = makeData(WINE)
    await act(async () => {
      root.render(<Stage data={data} selected={WINE} />)
      await flushMicrotasks()
    })

    const mv = host.querySelector('model-viewer') as HTMLElement & { variantName?: string }
    makeModelViewerLive(mv)

    await act(async () => {
      mv.dispatchEvent(new Event('load'))
      await flushMicrotasks()
    })

    const writes = trackVariantWrites(mv)
    const raf = stubManualRaf()

    await act(async () => {
      root.render(<Stage data={data} selected={BLUSH} />)
      await flushMicrotasks()
    })

    await act(async () => {
      playDyeCalls[0]?.resolveFirstFrame()
      await flushMicrotasks()
    })
    expect(mv.variantName).toBe('N001-WINE')

    await act(async () => {
      raf.flush()
      await flushMicrotasks()
    })
    expect(mv.variantName).toBe('N001-BLUSH')

    await act(async () => {
      playDyeCalls[0]?.resolveFinished()
      await flushMicrotasks()
    })
    expect(writes).toEqual(['N001-BLUSH'])
  })

  it('never writes a stale variant on superseded switches (A -> B -> C)', async () => {
    stubGlbFetch()

    const data = makeData(WINE)
    await act(async () => {
      root.render(<Stage data={data} selected={WINE} />)
      await flushMicrotasks()
    })

    const mv = host.querySelector('model-viewer') as HTMLElement & { variantName?: string }
    makeModelViewerLive(mv)

    await act(async () => {
      mv.dispatchEvent(new Event('load'))
      await flushMicrotasks()
    })

    const writes = trackVariantWrites(mv)
    const raf = stubManualRaf()

    // Start A -> B, then supersede with B -> C before B applies.
    await act(async () => {
      root.render(<Stage data={data} selected={BLUSH} />)
      await flushMicrotasks()
    })
    await act(async () => {
      root.render(<Stage data={data} selected={LIME} />)
      await flushMicrotasks()
    })
    expect(playDyeCalls).toHaveLength(2)

    // B resolves both firstFrame and finished: must NOT write N001-BLUSH.
    await act(async () => {
      playDyeCalls[0]?.resolveFirstFrame()
      playDyeCalls[0]?.resolveFinished()
      await flushMicrotasks()
    })
    await act(async () => {
      raf.flush()
      await flushMicrotasks()
    })
    expect(mv.variantName).toBe('N001-WINE')
    expect(writes).toEqual([])

    // C resolves firstFrame + rAF: writes N001-LIME once.
    await act(async () => {
      playDyeCalls[1]?.resolveFirstFrame()
      await flushMicrotasks()
    })
    await act(async () => {
      raf.flush()
      playDyeCalls[1]?.resolveFinished()
      await flushMicrotasks()
    })
    expect(mv.variantName).toBe('N001-LIME')
    expect(writes).toEqual(['N001-LIME'])
  })

  it('never writes a stale variant after unmount', async () => {
    stubGlbFetch()

    const data = makeData(WINE)
    await act(async () => {
      root.render(<Stage data={data} selected={WINE} />)
      await flushMicrotasks()
    })

    const mv = host.querySelector('model-viewer') as HTMLElement & { variantName?: string }
    makeModelViewerLive(mv)

    await act(async () => {
      mv.dispatchEvent(new Event('load'))
      await flushMicrotasks()
    })

    const writes = trackVariantWrites(mv)
    const raf = stubManualRaf()

    await act(async () => {
      root.render(<Stage data={data} selected={BLUSH} />)
      await flushMicrotasks()
    })
    await act(async () => {
      playDyeCalls[0]?.resolveFirstFrame()
      await flushMicrotasks()
    })

    // Commit unmount first, then flush any remaining queued rAF callbacks.
    await act(async () => {
      root.render(null)
      await flushMicrotasks()
    })
    await act(async () => {
      raf.flush()
      await flushMicrotasks()
    })

    expect(mv.variantName).toBe('N001-WINE')
    expect(writes).toEqual([])
  })

  it('never writes a stale variant after resetModelLoadState (webglcontextlost)', async () => {
    stubGlbFetch()

    const data = makeData(WINE)
    await act(async () => {
      root.render(<Stage data={data} selected={WINE} />)
      await flushMicrotasks()
    })

    const mv = host.querySelector('model-viewer') as HTMLElement & { variantName?: string }
    makeModelViewerLive(mv)

    await act(async () => {
      mv.dispatchEvent(new Event('load'))
      await flushMicrotasks()
    })

    const writes = trackVariantWrites(mv)
    const raf = stubManualRaf()

    // Hover BLUSH while WINE is selected so a dye run for BLUSH is in flight.
    await act(async () => {
      root.render(<Stage data={data} selected={WINE} preview={BLUSH} />)
      await flushMicrotasks()
    })
    await act(async () => {
      playDyeCalls[0]?.resolveFirstFrame()
      await flushMicrotasks()
    })

    // Trigger resetModelLoadState via WebGL context loss and clear hover preview.
    await act(async () => {
      mv.dispatchEvent(new CustomEvent('error', { detail: { type: 'webglcontextlost' } }))
      root.render(<Stage data={data} selected={WINE} preview={null} />)
      await flushMicrotasks()
    })
    await act(async () => {
      playDyeCalls[0]?.resolveFinished()
      raf.flush()
      await flushMicrotasks()
    })

    expect(mv.variantName).toBe('N001-WINE')
    expect(writes).not.toContain('N001-BLUSH')
  })
})

describe('Stage GLB blob caching and context-lost recovery', () => {
  it('reuses cached GLB blob on manual TRY 3D AGAIN and stops restore watcher', async () => {
    const fetchMock = stubGlbFetch()
    const sharedCanvas = new EventTarget()
    const rendererSym = Symbol('renderer')

    const data = makeData(WINE)
    await act(async () => {
      root.render(<Stage data={data} selected={WINE} />)
      await flushMicrotasks()
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const mv = host.querySelector('model-viewer') as HTMLElement & { src?: string }
    expect(mv).not.toBeNull()
    const initialSrc = mv.src ?? mv.getAttribute('src')
    expect(initialSrc).toBe('blob:https://viewer.test/model-1')

    // Expose Symbol(renderer) on prototype chain so watchContextRestore attaches to sharedCanvas.
    const proto = Object.create(Object.getPrototypeOf(mv))
    Object.defineProperty(proto, rendererSym, {
      get: () => ({ canvas3D: sharedCanvas }),
      configurable: true,
    })
    Object.setPrototypeOf(mv, proto)

    await act(async () => {
      mv.dispatchEvent(new Event('load'))
      await flushMicrotasks()
    })

    // Lose WebGL context -> poster fallback with TRY 3D AGAIN button.
    await act(async () => {
      mv.dispatchEvent(new CustomEvent('error', { detail: { type: 'webglcontextlost' } }))
      await flushMicrotasks()
    })
    expect(host.querySelector('model-viewer')).toBeNull()
    const retryBtn = host.querySelector<HTMLButtonElement>('.stage__retry')
    expect(retryBtn).not.toBeNull()

    // Click TRY 3D AGAIN -> remounts <model-viewer> with a fresh object URL from cached blob, 0 new fetches.
    await act(async () => {
      retryBtn?.click()
      await flushMicrotasks()
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const recoveredMv = host.querySelector('model-viewer') as HTMLElement & { src?: string }
    expect(recoveredMv).not.toBeNull()
    const recoveredSrc = recoveredMv.src ?? recoveredMv.getAttribute('src')
    expect(recoveredSrc).toBe('blob:https://viewer.test/model-2')
    expect(recoveredSrc).not.toBe(initialSrc)

    // A late webglcontextrestored on the shared canvas must be a no-op because TRY 3D AGAIN stopped the watcher.
    await act(async () => {
      sharedCanvas.dispatchEvent(new Event('webglcontextrestored'))
      await flushMicrotasks()
    })
    expect(objectUrlCounter).toBe(2)
  })

  it('clears cached GLB blob when glbUrl changes in separate-GLB mode', async () => {
    const fetchMock = stubGlbFetch()
    const wineSep = makeColourway('wine', 'N001-WINE', 'https://media.example/wine.glb')
    const blushSep = makeColourway('blush', 'N001-BLUSH', 'https://media.example/blush.glb')

    const data = makeData(wineSep, { separateMode: true })
    await act(async () => {
      root.render(<Stage data={data} selected={wineSep} />)
      await flushMicrotasks()
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const mv = host.querySelector('model-viewer') as HTMLElement
    await act(async () => {
      mv.dispatchEvent(new Event('load'))
      mv.dispatchEvent(new CustomEvent('error', { detail: { type: 'webglcontextlost' } }))
      await flushMicrotasks()
    })

    // Change glbUrl while in context-lost, then retry: must fetch blush.glb, not reuse wine.glb.
    await act(async () => {
      root.render(<Stage data={data} selected={blushSep} />)
      await flushMicrotasks()
    })
    const retryBtn = host.querySelector<HTMLButtonElement>('.stage__retry')
    expect(retryBtn).not.toBeNull()
    await act(async () => {
      retryBtn?.click()
      await flushMicrotasks()
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe('https://media.example/blush.glb')
  })

  it('treats an invalid GLB header as terminal load-failed without showing TRY 3D AGAIN', async () => {
    const fetchMock = vi.fn(async () => ({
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
          controller.enqueue(new Uint8Array(16))
          controller.close()
        },
      }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    const data = makeData(WINE)
    await act(async () => {
      root.render(<Stage data={data} selected={WINE} />)
      await flushMicrotasks(10)
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(host.querySelector('.stage__picture')).not.toBeNull()
    expect(host.querySelector('.stage__retry')).toBeNull()
  })
})

describe('Stage source-changed recovery and single HDR bootstrap', () => {
  it.each([
    { label: 'no-model', modelComingSoon: false },
    { label: 'coming-soon', modelComingSoon: true },
  ])(
    'recovers from a $label poster when switching to a colourway with a valid GLB',
    async ({ modelComingSoon }) => {
      const fetchMock = stubGlbFetch()
      const missing = makeColourway('wine', 'N001-WINE', null)
      const valid = makeColourway('blush', 'N001-BLUSH', 'https://media.example/blush.glb')

      const data = makeData(missing, { separateMode: true, modelComingSoon })
      await act(async () => {
        root.render(<Stage data={data} selected={missing} />)
        await flushMicrotasks()
      })

      // Missing model stays in poster and skips both GLB and HDR fetches.
      expect(host.querySelector('model-viewer')).toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
      expect(chooseEnvironmentMock).not.toHaveBeenCalled()

      // Switch to a valid colourway: exits poster, downloads blush.glb, and mounts <model-viewer>.
      await act(async () => {
        root.render(<Stage data={data} selected={valid} />)
        await flushMicrotasks()
      })

      expect(chooseEnvironmentMock).toHaveBeenCalledTimes(1)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(String(fetchMock.mock.calls[0]?.[0])).toBe('https://media.example/blush.glb')
      const mv = host.querySelector('model-viewer') as HTMLElement | null
      expect(mv).not.toBeNull()
      expect(mv?.getAttribute('environment-image')).toBe(
        'blob:https://viewer.test/env-1#studio-soft.hdr',
      )
    },
  )

  it('recovers from a load-failed poster when switching to a valid GLB colourway', async () => {
    const broken = makeColourway('wine', 'N001-WINE', 'https://media.example/broken.glb')
    const valid = makeColourway('blush', 'N001-BLUSH', 'https://media.example/blush.glb')

    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('broken.glb')) {
        return {
          ok: false,
          status: 404,
          headers: { get: () => null },
          body: null,
        }
      }
      return {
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
            controller.enqueue(makeGlbBytes(16))
            controller.close()
          },
        }),
      }
    })
    vi.stubGlobal('fetch', fetchMock)

    const data = makeData(broken, { separateMode: true })
    await act(async () => {
      root.render(<Stage data={data} selected={broken} />)
      await flushMicrotasks()
    })

    // 404 enters load-failed poster and unmounts <model-viewer>.
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(host.querySelector('model-viewer')).toBeNull()
    expect(chooseEnvironmentMock).toHaveBeenCalledTimes(1)

    // Switch to valid colourway: exits poster, downloads blush.glb, and reuses the single HDR setup.
    await act(async () => {
      root.render(<Stage data={data} selected={valid} />)
      await flushMicrotasks()
    })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe('https://media.example/blush.glb')
    expect(chooseEnvironmentMock).toHaveBeenCalledTimes(1)
    expect(host.querySelector('model-viewer')).not.toBeNull()
  })

  it('keeps <model-viewer> mounted and does not re-run chooseEnvironment across separate-GLB swaps', async () => {
    const fetchMock = stubGlbFetch()
    const wineSep = makeColourway('wine', 'N001-WINE', 'https://media.example/wine.glb')
    const blushSep = makeColourway('blush', 'N001-BLUSH', 'https://media.example/blush.glb')

    const data = makeData(wineSep, { separateMode: true })
    await act(async () => {
      root.render(<Stage data={data} selected={wineSep} />)
      await flushMicrotasks()
    })

    const mv = host.querySelector('model-viewer') as HTMLElement
    expect(mv).not.toBeNull()
    expect(chooseEnvironmentMock).toHaveBeenCalledTimes(1)
    expect(mv.getAttribute('environment-image')).toBe(
      'blob:https://viewer.test/env-1#studio-soft.hdr',
    )

    await act(async () => {
      mv.dispatchEvent(new Event('load'))
      await flushMicrotasks()
    })

    await act(async () => {
      root.render(<Stage data={data} selected={blushSep} />)
      await flushMicrotasks()
    })

    expect(host.querySelector('model-viewer')).toBe(mv)
    expect(chooseEnvironmentMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe('https://media.example/blush.glb')
    expect(mv.getAttribute('environment-image')).toBe(
      'blob:https://viewer.test/env-1#studio-soft.hdr',
    )
  })
})

import {
  parseCameraTarget,
  type SphericalOrbit,
  type Vector3D,
  type ViewerApiSuccess,
  type ViewerColourway,
  type ViewerProduct,
} from '@run-apparel/shared'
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

import { words } from '../lib/words'
import { Stage } from './Stage'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const WINE: ViewerColourway = {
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
  render: {
    url: 'https://media.example/wine-hd.png',
    alt: 'Velocity Performance Tee in Wine',
    width: 1200,
    height: 1600,
  },
  renderScreen: {
    url: 'https://media.example/wine-screen.png',
    alt: 'Velocity Performance Tee in Wine',
    width: 1200,
    height: 1600,
  },
} as unknown as ViewerColourway

const SLATE: ViewerColourway = {
  variantId: 'N001-SLATE',
  displayName: 'Slate',
  slug: 'slate',
  hexSwatch: '#3b4a59',
  glbUrl: null,
  glbBytes: null,
  poster: {
    url: 'https://media.example/slate-poster.png',
    alt: 'Velocity Performance Tee in Slate',
    width: 1200,
    height: 1600,
  },
  posterPreview: null,
  render: {
    url: 'https://media.example/slate-hd.png',
    alt: 'Velocity Performance Tee in Slate',
    width: 1200,
    height: 1600,
  },
  renderScreen: {
    url: 'https://media.example/slate-screen.png',
    alt: 'Velocity Performance Tee in Slate',
    width: 1200,
    height: 1600,
  },
} as unknown as ViewerColourway

function makeData(selected: ViewerColourway = WINE, cameraTarget = '0m 0.8m 0m'): ViewerApiSuccess {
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
      glbBytes: 1024,
      colourways: [WINE, SLATE],
      camera: {
        frontCameraOrbit: '0deg 75deg 105%',
        backCameraOrbit: '180deg 75deg 105%',
        sideCameraOrbit: '90deg 75deg 105%',
        cameraTarget,
        defaultFieldOfView: '30deg',
      },
    } as unknown as ViewerProduct,
    colourways: [WINE, SLATE],
    selectedColourway: selected,
  } as unknown as ViewerApiSuccess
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

type FakeModelViewer = HTMLElement & {
  src?: string
  loaded?: boolean
  fieldOfView?: string
  cameraOrbit?: string
  cameraTarget?: string
  availableVariants?: string[]
  variantName?: string | null
  getFieldOfView?: () => number
  getCameraOrbit?: () => { theta: number; phi: number; radius: number }
  getCameraTarget?: () => { x: number; y: number; z: number }
  jumpCameraToGoal?: () => void
}

let host: HTMLDivElement
let root: Root
let rafCallbacks: Map<number, FrameRequestCallback>
let nextRafId: number
let cancelRafSpy: ReturnType<typeof vi.fn>

function flushRafFrames() {
  const entries = [...rafCallbacks.entries()]
  rafCallbacks.clear()
  for (const [, cb] of entries) cb(16)
}

async function flushMicrotasks(turns = 8) {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve()
  }
}

function getPrimaryStatusLive(container: HTMLElement): HTMLElement {
  const el = container.querySelector(
    'p.visually-hidden[role="status"]:not([data-stage-error-live]):not([data-stage-action-live])',
  )
  expect(el).not.toBeNull()
  return el as HTMLElement
}

function getActionStatusLive(container: HTMLElement): HTMLElement {
  const el = container.querySelector('p.visually-hidden[role="status"][data-stage-action-live]')
  expect(el).not.toBeNull()
  return el as HTMLElement
}

type MountOptions = {
  cameraTarget?: string
  dampedGetters?: boolean
  initialOrbit?: SphericalOrbit
  initialTarget?: Vector3D
  initialFovDeg?: number
}

async function mountAndLoadStage(initial: ViewerColourway = WINE, options: MountOptions = {}) {
  const {
    cameraTarget = '0m 0.8m 0m',
    dampedGetters = false,
    initialOrbit = { theta: 0, phi: (75 * Math.PI) / 180, radius: 2.5 },
    initialTarget = { x: 0, y: 0.8, z: 0 },
    initialFovDeg = 30,
  } = options

  let liveFovDeg = initialFovDeg
  let liveOrbit: SphericalOrbit = { ...initialOrbit }
  let liveTarget: Vector3D = { ...initialTarget }
  let writtenFov = `${initialFovDeg}deg`
  let writtenOrbit = `${initialOrbit.theta}rad ${initialOrbit.phi}rad ${initialOrbit.radius}m`
  let writtenTarget = `${initialTarget.x}m ${initialTarget.y}m ${initialTarget.z}m`

  await act(async () => {
    root.render(<Stage data={makeData(initial, cameraTarget)} selected={initial} />)
    await flushMicrotasks()
  })

  const mv = host.querySelector('model-viewer') as FakeModelViewer | null
  expect(mv).not.toBeNull()
  if (!mv) throw new Error('model-viewer did not mount')

  mv.loaded = true
  mv.availableVariants = [WINE.variantId, SLATE.variantId]
  mv.getFieldOfView = () => liveFovDeg
  mv.getCameraOrbit = () => ({ ...liveOrbit })
  mv.getCameraTarget = () => ({ ...liveTarget })
  Object.defineProperty(mv, 'fieldOfView', {
    configurable: true,
    get: () => writtenFov,
    set: (value: string) => {
      writtenFov = value
      if (!dampedGetters) {
        const parsed = Number.parseFloat(value)
        if (Number.isFinite(parsed)) liveFovDeg = parsed
      }
    },
  })
  Object.defineProperty(mv, 'cameraOrbit', {
    configurable: true,
    get: () => writtenOrbit,
    set: (value: string) => {
      writtenOrbit = value
      if (!dampedGetters) {
        const parts = value.trim().split(/\s+/)
        const theta = Number.parseFloat(parts[0] ?? '')
        const phi = Number.parseFloat(parts[1] ?? '')
        const radius = Number.parseFloat(parts[2] ?? '')
        if (Number.isFinite(theta) && Number.isFinite(phi) && Number.isFinite(radius)) {
          liveOrbit = { theta, phi, radius }
        }
      }
    },
  })
  Object.defineProperty(mv, 'cameraTarget', {
    configurable: true,
    get: () => writtenTarget,
    set: (value: string) => {
      writtenTarget = value
      if (!dampedGetters) {
        const parsed = parseCameraTarget(value)
        if (parsed) liveTarget = parsed
      }
    },
  })
  mv.jumpCameraToGoal = vi.fn()

  await act(async () => {
    mv.dispatchEvent(new Event('load'))
    await flushMicrotasks()
    flushRafFrames()
  })

  return Object.assign(mv, {
    setLivePose(pose: { fovDeg?: number; orbit?: SphericalOrbit; target?: Vector3D }) {
      if (pose.fovDeg !== undefined) liveFovDeg = pose.fovDeg
      if (pose.orbit !== undefined) liveOrbit = { ...pose.orbit }
      if (pose.target !== undefined) liveTarget = { ...pose.target }
    },
  })
}

beforeEach(() => {
  rafCallbacks = new Map()
  nextRafId = 1
  cancelRafSpy = vi.fn((id: number) => {
    rafCallbacks.delete(id)
  })

  vi.stubGlobal('Path2D', FakePath2D)
  vi.stubGlobal('Image', FakeImage)
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn((cb: FrameRequestCallback) => {
      const id = nextRafId++
      rafCallbacks.set(id, cb)
      return id
    }),
  )
  vi.stubGlobal('cancelAnimationFrame', cancelRafSpy)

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
        getImageData: (_x: number, _y: number, w: number, h: number) => ({
          data: new Uint8ClampedArray(w * h * 4),
        }),
        isPointInPath: () => false,
        createPattern: () => ({}),
        fillRect: vi.fn(),
        clearRect: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(),
        setLineDash: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        arc: vi.fn(),
      } as unknown as RenderingContext
    }
    return null
  })

  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) => {
          const key = name.toLowerCase()
          if (key === 'content-length') return '1024'
          if (key === 'content-type') return 'model/gltf-binary'
          return null
        },
      },
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          const bytes = new Uint8Array(1024)
          bytes[0] = 0x67
          bytes[1] = 0x6c
          bytes[2] = 0x54
          bytes[3] = 0x46
          const view = new DataView(bytes.buffer)
          view.setUint32(4, 2, true)
          view.setUint32(8, 1024, true)
          controller.enqueue(bytes)
          controller.close()
        },
      }),
    })),
  )

  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  window.history.replaceState({}, '', '/')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Stage camera action and primary status live regions', () => {
  it('keeps data-stage-action-live always mounted without hidden and lets colourway switches announce', async () => {
    const w = words()
    await mountAndLoadStage(WINE)

    const primaryLive = getPrimaryStatusLive(host)
    const actionLive = getActionStatusLive(host)

    expect(actionLive.hasAttribute('hidden')).toBe(false)
    expect(actionLive.textContent).toBe('')
    expect(primaryLive.textContent).toBe(w.announceShowing('Velocity Performance Tee', 'Wine'))

    await act(async () => {
      root.render(<Stage data={makeData(SLATE)} selected={SLATE} />)
      await flushMicrotasks()
      flushRafFrames()
    })
    expect(primaryLive.textContent).toBe(w.announceShowing('Velocity Performance Tee', 'Slate'))
  })

  it('acknowledges taps on .stage__canvas while !modelLoaded without making model-viewer interactive', async () => {
    const w = words()
    await act(async () => {
      root.render(<Stage data={makeData(WINE)} selected={WINE} />)
      await flushMicrotasks()
    })

    const canvas = host.querySelector('.stage__canvas') as HTMLElement | null
    const mv = host.querySelector('model-viewer') as FakeModelViewer | null
    const working = host.querySelector('.working') as HTMLElement | null
    const actionLive = getActionStatusLive(host)

    expect(canvas).not.toBeNull()
    expect(mv).not.toBeNull()
    expect(working).not.toBeNull()
    expect(mv?.style.pointerEvents).toBe('none')
    expect(working?.classList.contains('working--ack')).toBe(false)

    await act(async () => {
      canvas?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      flushRafFrames()
    })

    expect(mv?.style.pointerEvents).toBe('none')
    expect(working?.classList.contains('working--ack')).toBe(true)
    expect(working?.getAttribute('data-tap-cue')).toBe('true')
    expect(host.querySelector('.stage__loading-detail')?.textContent).toBe(w.loadingTapCue)
    expect(actionLive.textContent).toBeTruthy()
  })

  /*
   * Owner, 17 Dec 2026 (theme B): a plain wheel over the garment scrolls the page, so it must
   * never reach model-viewer's own wheel listener (inside the element: here, the element itself);
   * Ctrl/⌘ + wheel and a trackpad pinch (a wheel with `ctrlKey`) still do, and zoom.
   */
  it('stops a plain wheel before model-viewer, lets Ctrl/⌘ wheels through, and shows the zoom hint', async () => {
    const w = words()
    const mv = await mountAndLoadStage(WINE)
    const reached: string[] = []
    mv.addEventListener('wheel', (event) => {
      reached.push(event.ctrlKey ? 'ctrl' : event.metaKey ? 'meta' : 'plain')
    })
    const wheel = (init: WheelEventInit) =>
      act(async () => {
        mv.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 100, ...init }))
      })

    expect(host.querySelector('.stage__hint')).toBeNull()
    await wheel({})
    expect(host.querySelector('.stage__hint')?.textContent).toBe(w.hintWheelZoom)
    await wheel({ ctrlKey: true })
    await wheel({ metaKey: true })
    expect(reached).toEqual(['ctrl', 'meta'])
  })
})

import {
  DEFAULT_MAX_PAN_OFFSET_M,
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

import { registerRussian } from '../lib/locale'
import { RU_PACK } from '../lib/ru'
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

function getButton(container: HTMLElement, label: string): HTMLButtonElement {
  const btn = container.querySelector(`button[aria-label="${label}"]`)
  expect(btn, `Expected button with aria-label="${label}"`).not.toBeNull()
  return btn as HTMLButtonElement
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

async function openMoveTray(container: HTMLElement) {
  const toggle = container.querySelector(
    'button[aria-controls="stage-move-tray"]',
  ) as HTMLButtonElement | null
  expect(toggle).not.toBeNull()
  await act(async () => {
    toggle?.click()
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
  it('keeps data-stage-action-live always mounted without hidden and lets colourway switches announce after zoom and reset', async () => {
    const w = words()
    await mountAndLoadStage(WINE)

    const primaryLive = getPrimaryStatusLive(host)
    const actionLive = getActionStatusLive(host)

    expect(actionLive.hasAttribute('hidden')).toBe(false)
    expect(actionLive.textContent).toBe('')
    expect(primaryLive.textContent).toBe(w.announceShowing('Velocity Performance Tee', 'Wine'))

    // Zoom in announces in data-stage-action-live without overwriting the primary region.
    await act(async () => {
      getButton(host, w.zoomIn).click()
    })
    expect(actionLive.textContent).toBe('')
    await act(async () => {
      flushRafFrames()
    })
    expect(actionLive.textContent).toBe(w.announceZoomedIn)
    expect(primaryLive.textContent).toBe(w.announceShowing('Velocity Performance Tee', 'Wine'))

    // Zoom out updates data-stage-action-live on the next frame.
    await act(async () => {
      getButton(host, w.zoomOut).click()
      flushRafFrames()
    })
    expect(actionLive.textContent).toBe(w.announceZoomedOut)

    // Reset view updates data-stage-action-live on the next frame.
    await act(async () => {
      getButton(host, w.resetView).click()
      flushRafFrames()
    })
    expect(actionLive.textContent).toBe(w.announceViewReset)
    expect(primaryLive.textContent).toBe(w.announceShowing('Velocity Performance Tee', 'Wine'))

    // Switching colourway still updates the primary status live region.
    await act(async () => {
      root.render(<Stage data={makeData(SLATE)} selected={SLATE} />)
      await flushMicrotasks()
      flushRafFrames()
    })
    expect(primaryLive.textContent).toBe(w.announceShowing('Velocity Performance Tee', 'Slate'))
  })

  it('mutates data-stage-action-live on repeated zoom clicks and cancels superseded rAF on rapid clicks', async () => {
    const w = words()
    await mountAndLoadStage(WINE)

    const actionLive = getActionStatusLive(host)
    const observedTexts: string[] = []
    const observer = new MutationObserver(() => {
      observedTexts.push(actionLive.textContent ?? '')
    })
    observer.observe(actionLive, { childList: true, characterData: true, subtree: true })

    // First zoom in.
    await act(async () => {
      getButton(host, w.zoomIn).click()
    })
    await act(async () => {
      flushRafFrames()
    })
    expect(actionLive.textContent).toBe(w.announceZoomedIn)

    // Second identical zoom in clears to '' synchronously, then writes 'Zoomed in.' on next frame.
    await act(async () => {
      getButton(host, w.zoomIn).click()
    })
    expect(actionLive.textContent).toBe('')
    await act(async () => {
      flushRafFrames()
    })
    expect(actionLive.textContent).toBe(w.announceZoomedIn)
    expect(observedTexts).toEqual([w.announceZoomedIn, '', w.announceZoomedIn])

    // Rapid clicks before the frame fires cancel the pending rAF so only the latest message lands.
    cancelRafSpy.mockClear()
    await act(async () => {
      getButton(host, w.zoomIn).click()
      getButton(host, w.resetView).click()
    })
    expect(cancelRafSpy).toHaveBeenCalledTimes(1)
    await act(async () => {
      flushRafFrames()
    })
    expect(actionLive.textContent).toBe(w.announceViewReset)

    observer.disconnect()
  })

  it('clears actionStatus and cancels pending rAF on WebGL context loss, HD mode, and unmount', async () => {
    const w = words()
    const mv = await mountAndLoadStage(WINE)
    const actionLive = getActionStatusLive(host)

    // 1. Entering HD mode cancels a pending camera action rAF and keeps actionStatus empty.
    cancelRafSpy.mockClear()
    await act(async () => {
      getButton(host, w.zoomIn).click()
    })
    expect(rafCallbacks.size).toBeGreaterThan(0)

    const hdButton = getButton(host, w.hdImageName('Velocity Performance Tee', 'Wine'))
    await act(async () => {
      hdButton.click()
      await flushMicrotasks()
      flushRafFrames()
    })
    expect(cancelRafSpy).toHaveBeenCalled()
    expect(actionLive.textContent).toBe('')

    // Return from HD mode to 3D.
    const view3dButton = getButton(host, w.viewIn3d)
    await act(async () => {
      view3dButton.click()
      await flushMicrotasks()
    })

    // 2. WebGL context loss calls resetModelLoadState, cancelling pending rAF and clearing actionStatus.
    cancelRafSpy.mockClear()
    await act(async () => {
      getButton(host, w.zoomIn).click()
    })
    await act(async () => {
      mv.dispatchEvent(new CustomEvent('error', { detail: { type: 'webglcontextlost' } }))
      await flushMicrotasks()
      flushRafFrames()
    })
    expect(cancelRafSpy).toHaveBeenCalled()
    expect(actionLive.textContent).toBe('')

    // 3. Unmounting while a camera action rAF is pending cancels the frame.
    await act(async () => {
      root.unmount()
    })
    root = createRoot(host)
    await mountAndLoadStage(WINE)
    cancelRafSpy.mockClear()
    await act(async () => {
      getButton(host, w.zoomIn).click()
    })
    expect(rafCallbacks.size).toBeGreaterThan(0)
    await act(async () => {
      root.unmount()
    })
    expect(cancelRafSpy).toHaveBeenCalled()
    // Re-create root so afterEach unmount is a clean no-op.
    root = createRoot(host)
  })

  it('sets aria-disabled and announces polar and pan limits in data-stage-action-live', async () => {
    const w = words()
    const mv = (await mountAndLoadStage(WINE)) as FakeModelViewer & {
      getCameraOrbit?: () => { theta: number; phi: number; radius: number }
      getCameraTarget?: () => { x: number; y: number; z: number }
    }

    let orbit = { theta: 0, phi: (25 * Math.PI) / 180, radius: 2 }
    let target = { x: 0.72, y: 0.8, z: 0 }
    mv.getCameraOrbit = () => orbit
    mv.getCameraTarget = () => target
    Object.defineProperty(mv, 'cameraOrbit', {
      configurable: true,
      get: () => `${orbit.theta}rad ${orbit.phi}rad ${orbit.radius}m`,
      set: (value: string) => {
        const parts = value.split(/\s+/)
        orbit = {
          theta: Number.parseFloat(parts[0] ?? '0'),
          phi: Number.parseFloat(parts[1] ?? '0'),
          radius: Number.parseFloat(parts[2] ?? '2'),
        }
      },
    })
    Object.defineProperty(mv, 'cameraTarget', {
      configurable: true,
      get: () => `${target.x}m ${target.y}m ${target.z}m`,
      set: (value: string) => {
        const parts = value.split(/\s+/)
        target = {
          x: Number.parseFloat(parts[0] ?? '0'),
          y: Number.parseFloat(parts[1] ?? '0'),
          z: Number.parseFloat(parts[2] ?? '0'),
        }
      },
    })

    const actionLive = getActionStatusLive(host)

    // Open Move tray
    await act(async () => {
      getButton(host, w.move).click()
    })

    // Step rotate up into the 20deg polar ceiling: clamps phi, sets aria-disabled, announces limit.
    const rotateUp = getButton(host, w.rotateUp)
    await act(async () => {
      rotateUp.click()
      flushRafFrames()
    })
    expect(rotateUp.getAttribute('aria-disabled')).toBe('true')
    expect(actionLive.textContent).toBe(w.announceRotateTopLimit)

    // Step pan right into the 0.75m pan ceiling: clamps x, sets aria-disabled, announces limit.
    const panRight = getButton(host, w.panRight)
    await act(async () => {
      panRight.click()
      flushRafFrames()
    })
    expect(panRight.getAttribute('aria-disabled')).toBe('true')
    expect(actionLive.textContent).toBe(w.announcePanLimit)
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

  it('announces all four rotate and pan directions in data-stage-action-live while preserving button focus', async () => {
    const w = words()
    await mountAndLoadStage(WINE)
    const actionLive = getActionStatusLive(host)

    // Open the Move tray to expose rotate and pan buttons.
    await act(async () => {
      getButton(host, w.move).click()
    })

    const cases: Array<[string, string]> = [
      [w.rotateUp, w.announceRotatedUp],
      [w.rotateDown, w.announceRotatedDown],
      [w.rotateLeft, w.announceRotatedLeft],
      [w.rotateRight, w.announceRotatedRight],
      [w.panUp, w.announcePannedUp],
      [w.panDown, w.announcePannedDown],
      [w.panLeft, w.announcePannedLeft],
      [w.panRight, w.announcePannedRight],
    ]

    for (const [label, expected] of cases) {
      const btn = getButton(host, label)
      await act(async () => {
        btn.focus()
        btn.click()
      })
      expect(actionLive.textContent, `synchronous clear before rAF for ${label}`).toBe('')
      expect(document.activeElement, `focus stays on ${label}`).toBe(btn)

      await act(async () => {
        flushRafFrames()
      })
      expect(actionLive.textContent, `announcement for ${label}`).toBe(expected)
      expect(document.activeElement, `focus stays on ${label} after rAF`).toBe(btn)
    }

    // Repeated identical rotate click clears synchronously and repopulates on the next frame.
    const rotateLeft = getButton(host, w.rotateLeft)
    await act(async () => {
      rotateLeft.focus()
      rotateLeft.click()
      flushRafFrames()
    })
    expect(actionLive.textContent).toBe(w.announceRotatedLeft)

    await act(async () => {
      rotateLeft.click()
    })
    expect(actionLive.textContent).toBe('')
    await act(async () => {
      flushRafFrames()
    })
    expect(actionLive.textContent).toBe(w.announceRotatedLeft)
    expect(document.activeElement).toBe(rotateLeft)
  })

  it('accumulates three rapid Rotate left clicks into -60deg while getCameraOrbit stays damped', async () => {
    const w = words()
    const mv = await mountAndLoadStage(WINE, { dampedGetters: true })
    await openMoveTray(host)

    const rotateLeft = getButton(host, w.rotateLeft)
    await act(async () => {
      rotateLeft.click()
      rotateLeft.click()
      rotateLeft.click()
    })

    const thetaRad = Number.parseFloat((mv.cameraOrbit ?? '').split(/\s+/)[0] ?? '')
    const thetaDeg = (thetaRad * 180) / Math.PI
    expect(thetaDeg).toBeCloseTo(-60, 1)
  })

  it('accumulates three rapid Zoom in clicks while getFieldOfView stays damped and keeps zoomBounds in sync', async () => {
    const w = words()
    const mv = await mountAndLoadStage(WINE, { dampedGetters: true, initialFovDeg: 30 })

    const zoomIn = getButton(host, w.zoomIn)
    const zoomOut = getButton(host, w.zoomOut)
    expect(zoomOut.getAttribute('aria-disabled')).toBe('true')

    await act(async () => {
      zoomIn.click()
      // Intermediate damped camera-change frame with source !== 'user-interaction' while live getter is still 30deg.
      mv.dispatchEvent(new CustomEvent('camera-change', { detail: { source: 'none' } }))
      zoomIn.click()
      mv.dispatchEvent(new CustomEvent('camera-change', { detail: { source: 'none' } }))
      zoomIn.click()
      mv.dispatchEvent(new CustomEvent('camera-change', { detail: { source: 'none' } }))
    })

    // 30 * 0.8^3 = 15.36deg
    expect(Number.parseFloat(mv.fieldOfView ?? '')).toBeCloseTo(15.36, 2)
    expect(zoomIn.getAttribute('aria-disabled')).toBeNull()
    expect(zoomOut.getAttribute('aria-disabled')).toBeNull()
  })

  it('clamps repeated Pan up clicks within DEFAULT_MAX_PAN_OFFSET_M when cameraTarget is auto auto auto', async () => {
    const w = words()
    const initialTarget = { x: 0, y: 0.8, z: 0 }
    const mv = await mountAndLoadStage(WINE, {
      cameraTarget: 'auto auto auto',
      initialTarget,
    })
    await openMoveTray(host)

    const panUp = getButton(host, w.panUp)
    await act(async () => {
      for (let i = 0; i < 15; i += 1) {
        panUp.click()
      }
    })

    const parsed = parseCameraTarget(mv.cameraTarget)
    expect(parsed).not.toBeNull()
    expect(parsed?.y).toBeCloseTo(initialTarget.y + DEFAULT_MAX_PAN_OFFSET_M, 3)
    expect((parsed?.y ?? 0) - initialTarget.y).toBeLessThanOrEqual(DEFAULT_MAX_PAN_OFFSET_M + 1e-4)
  })

  it('clears pending goals on user-interaction camera-change so the next button tap starts from the live getter', async () => {
    const w = words()
    const mv = await mountAndLoadStage(WINE, { dampedGetters: true })
    await openMoveTray(host)

    const rotateLeft = getButton(host, w.rotateLeft)
    await act(async () => {
      rotateLeft.click()
      rotateLeft.click()
    })
    const beforeDragDeg =
      (Number.parseFloat((mv.cameraOrbit ?? '').split(/\s+/)[0] ?? '') * 180) / Math.PI
    expect(beforeDragDeg).toBeCloseTo(-40, 1)

    // Simulate a manual user drag to +90deg azimuth.
    mv.setLivePose({
      orbit: { theta: (90 * Math.PI) / 180, phi: (75 * Math.PI) / 180, radius: 2.5 },
    })
    await act(async () => {
      mv.dispatchEvent(new CustomEvent('camera-change', { detail: { source: 'user-interaction' } }))
    })

    // Next Rotate left click starts from +90deg -> +70deg, not from the cleared -40deg goal.
    await act(async () => {
      rotateLeft.click()
    })
    const afterDragDeg =
      (Number.parseFloat((mv.cameraOrbit ?? '').split(/\s+/)[0] ?? '') * 180) / Math.PI
    expect(afterDragDeg).toBeCloseTo(70, 1)
  })

  for (const locale of [
    { name: 'English', path: '/products/n001/wine' },
    { name: 'Russian', path: '/ru/products/n001/wine' },
  ] as const) {
    it(`announces all four rotate and four pan directions in data-stage-action-live (${locale.name})`, async () => {
      registerRussian(RU_PACK)
      window.history.replaceState({}, '', locale.path)
      const w = words()
      await mountAndLoadStage(WINE)
      await openMoveTray(host)

      const actionLive = getActionStatusLive(host)
      const cases: [string, string][] = [
        [w.rotateUp, w.announceRotatedUp],
        [w.rotateDown, w.announceRotatedDown],
        [w.rotateLeft, w.announceRotatedLeft],
        [w.rotateRight, w.announceRotatedRight],
        [w.panUp, w.announcePannedUp],
        [w.panDown, w.announcePannedDown],
        [w.panLeft, w.announcePannedLeft],
        [w.panRight, w.announcePannedRight],
      ]

      for (const [label, expected] of cases) {
        await act(async () => {
          getButton(host, label).click()
        })
        expect(actionLive.textContent).toBe('')
        await act(async () => {
          flushRafFrames()
        })
        expect(actionLive.textContent, `${locale.name}: ${label}`).toBe(expected)
      }
    })
  }
})

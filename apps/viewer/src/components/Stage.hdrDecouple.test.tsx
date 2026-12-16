import type { ViewerApiSuccess, ViewerColourway, ViewerProduct } from '@run-apparel/shared'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { chooseEnvironmentMock, diagnosticMock } = vi.hoisted(() => ({
  chooseEnvironmentMock: vi.fn(),
  diagnosticMock: vi.fn(),
}))

vi.mock('@google/model-viewer', () => ({
  ModelViewerElement: {},
}))

vi.mock('../lib/environmentImage', () => ({
  chooseEnvironment: (...args: unknown[]) => chooseEnvironmentMock(...args),
}))

vi.mock('../lib/diagnostic', () => ({
  diagnostic: (...args: unknown[]) => diagnosticMock(...args),
}))

vi.mock('../lib/pictureFirst', () => ({
  pictureHeadStart: () => Promise.resolve(),
}))

import { reset3DBootstrapForTests } from '../lib/bootstrap3d'
import { resetWebGLCapabilityCacheForTests } from '../lib/capabilities'
import { Stage } from './Stage'
import { NEUTRAL_ENVIRONMENT } from './stageConfig'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const WINE = {
  variantId: 'N001-WINE',
  displayName: 'WINE',
  slug: 'wine',
  hexSwatch: '#5b1e2d',
  glbUrl: null,
  glbBytes: 1024,
  poster: {
    url: 'https://media.example/wine-poster.png',
    alt: 'Tee in wine',
    width: 1200,
    height: 1600,
  },
  posterPreview: null,
  hdImages: [],
} as unknown as ViewerColourway

const DATA: ViewerApiSuccess = {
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
    colourways: [WINE],
    camera: {
      frontCameraOrbit: '0deg 75deg 105%',
      backCameraOrbit: '180deg 75deg 105%',
      sideCameraOrbit: '90deg 75deg 105%',
      cameraTarget: '0m 0.8m 0m',
      defaultFieldOfView: '30deg',
    },
  } as unknown as ViewerProduct,
  selectedColourway: WINE,
} as unknown as ViewerApiSuccess

async function flushMicrotasks(turns = 8) {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve()
  }
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  reset3DBootstrapForTests()
  resetWebGLCapabilityCacheForTests()
  chooseEnvironmentMock.mockReset()
  diagnosticMock.mockReset()

  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn(() => ({
      matches: false,
      media: '',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:https://viewer.test/model-1')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
    type: string,
  ) {
    if (type === 'webgl2' || type === 'webgl') {
      return {
        getExtension: () => ({ loseContext: vi.fn() }),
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
        get: (name: string) =>
          name.toLowerCase() === 'content-length'
            ? '16'
            : name.toLowerCase() === 'content-type'
              ? 'model/gltf-binary'
              : null,
      },
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          // A minimal valid GLB 2.0 header (magic `glTF`, version 2, total length 16): since
          // #872, fetchWithProgress refuses bytes that are not a GLB, so 16 zero bytes would
          // never reach <model-viewer>.
          const glb = new Uint8Array(16)
          glb.set([0x67, 0x6c, 0x54, 0x46])
          new DataView(glb.buffer).setUint32(4, 2, true)
          new DataView(glb.buffer).setUint32(8, 16, true)
          controller.enqueue(glb)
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
  reset3DBootstrapForTests()
  resetWebGLCapabilityCacheForTests()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Stage decoupled HDR mount', () => {
  it('mounts <model-viewer> immediately with neutral lighting while HDR validation is pending, then upgrades to the validated blob URL', async () => {
    let resolveEnv!: (choice: { src: string; failure: string | null }) => void
    chooseEnvironmentMock.mockReturnValue(
      new Promise((resolve) => {
        resolveEnv = resolve
      }),
    )

    await act(async () => {
      root.render(<Stage data={DATA} selected={WINE} />)
      await flushMicrotasks()
    })

    // `<model-viewer>` is already mounted with neutral lighting even though HDR has not resolved.
    const mv = host.querySelector('model-viewer')
    expect(mv).not.toBeNull()
    expect(mv?.getAttribute('environment-image')).toBe(NEUTRAL_ENVIRONMENT)

    // Once HDR validation resolves, `environment-image` upgrades seamlessly to the blob URL.
    await act(async () => {
      resolveEnv({
        src: 'blob:https://viewer.test/validated-env#studio-soft.hdr',
        failure: null,
      })
      await flushMicrotasks()
    })

    expect(mv?.getAttribute('environment-image')).toBe(
      'blob:https://viewer.test/validated-env#studio-soft.hdr',
    )
    expect(diagnosticMock).not.toHaveBeenCalledWith('environment-fallback', expect.anything())
  })

  it('stays on neutral lighting and reports environment-fallback when HDR validation fails', async () => {
    let resolveEnv!: (choice: { src: string; failure: string | null }) => void
    chooseEnvironmentMock.mockReturnValue(
      new Promise((resolve) => {
        resolveEnv = resolve
      }),
    )

    await act(async () => {
      root.render(<Stage data={DATA} selected={WINE} />)
      await flushMicrotasks()
    })

    const mv = host.querySelector('model-viewer')
    expect(mv).not.toBeNull()
    expect(mv?.getAttribute('environment-image')).toBe(NEUTRAL_ENVIRONMENT)

    await act(async () => {
      resolveEnv({ src: NEUTRAL_ENVIRONMENT, failure: 'timeout' })
      await flushMicrotasks()
    })

    expect(mv?.getAttribute('environment-image')).toBe(NEUTRAL_ENVIRONMENT)
    expect(diagnosticMock).toHaveBeenCalledWith('environment-fallback', {
      product: 'N001',
      reason: 'timeout',
    })
  })
})

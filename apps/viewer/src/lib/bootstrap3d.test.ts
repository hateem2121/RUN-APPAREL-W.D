import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { chooseEnvironmentMock, modelViewerFactory } = vi.hoisted(() => ({
  chooseEnvironmentMock: vi.fn(),
  modelViewerFactory: vi.fn(),
}))

vi.mock('@google/model-viewer', () => modelViewerFactory())

vi.mock('./environmentImage', () => ({
  chooseEnvironment: (...args: unknown[]) => chooseEnvironmentMock(...args),
}))

import {
  DRACO_DECODER_URL,
  ENVIRONMENT_IMAGE,
  KTX2_TRANSCODER_URL,
  MESHOPT_DECODER_URL,
} from '../components/stageConfig'
import {
  getEnvironmentPromise,
  getModelViewerPromise,
  reset3DBootstrapForTests,
  start3DBootstrap,
  warmMeshoptDecoder,
} from './bootstrap3d'
import { resetWebGLCapabilityCacheForTests } from './capabilities'
import { EMBEDDED_PAYLOAD_ID } from './embeddedPayload'

function stubWebGL(available: boolean) {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
    type: string,
  ) {
    if (available && (type === 'webgl2' || type === 'webgl')) {
      return {
        getExtension: () => ({ loseContext: vi.fn() }),
      } as unknown as RenderingContext
    }
    return null
  })
}

function appendEmbeddedPayload(payload: unknown, forAttr?: string) {
  const script = document.createElement('script')
  script.id = EMBEDDED_PAYLOAD_ID
  script.type = 'application/json'
  script.setAttribute('data-path', '/api/public/viewer/n001/wine')
  if (forAttr !== undefined) script.setAttribute('data-for', forAttr)
  script.textContent = JSON.stringify(payload)
  document.head.appendChild(script)
  return script
}

describe('bootstrap3d', () => {
  beforeEach(() => {
    reset3DBootstrapForTests()
    resetWebGLCapabilityCacheForTests()
    chooseEnvironmentMock.mockReset()
    chooseEnvironmentMock.mockResolvedValue({
      src: 'blob:https://viewer.test/env#studio-soft.hdr',
      failure: null,
    })
    modelViewerFactory.mockReset()
    modelViewerFactory.mockImplementation(() => ({
      ModelViewerElement: {},
    }))
    Object.defineProperty(navigator, 'connection', { configurable: true, value: undefined })
    delete (self as unknown as { ModelViewerElement?: unknown }).ModelViewerElement
    delete (window as unknown as { MeshoptDecoder?: unknown }).MeshoptDecoder
    document.getElementById(EMBEDDED_PAYLOAD_ID)?.remove()
    for (const s of document.querySelectorAll(`script[src="${MESHOPT_DECODER_URL}"]`)) s.remove()
  })

  afterEach(() => {
    reset3DBootstrapForTests()
    resetWebGLCapabilityCacheForTests()
    document.getElementById(EMBEDDED_PAYLOAD_ID)?.remove()
    for (const s of document.querySelectorAll(`script[src="${MESHOPT_DECODER_URL}"]`)) s.remove()
    Object.defineProperty(navigator, 'connection', { configurable: true, value: undefined })
    delete (self as unknown as { ModelViewerElement?: unknown }).ModelViewerElement
    delete (window as unknown as { MeshoptDecoder?: unknown }).MeshoptDecoder
    vi.restoreAllMocks()
  })

  it('skips all 3D startup under Save-Data', () => {
    stubWebGL(true)
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: true },
    })
    appendEmbeddedPayload(
      {
        product: { variantMode: 'single-glb-variants', glbUrl: 'https://media.example/n001.glb' },
        selectedColourway: { glbUrl: null },
      },
      'person',
    )

    expect(start3DBootstrap()).toBe(false)
    expect(chooseEnvironmentMock).not.toHaveBeenCalled()
    expect(document.querySelector(`script[src="${MESHOPT_DECODER_URL}"]`)).toBeNull()
    expect((self as unknown as { ModelViewerElement?: unknown }).ModelViewerElement).toBeUndefined()
  })

  it('skips all 3D startup when WebGL is unavailable', () => {
    stubWebGL(false)
    appendEmbeddedPayload(
      {
        product: { variantMode: 'single-glb-variants', glbUrl: 'https://media.example/n001.glb' },
        selectedColourway: { glbUrl: null },
      },
      'person',
    )

    expect(start3DBootstrap()).toBe(false)
    expect(chooseEnvironmentMock).not.toHaveBeenCalled()
    expect(document.querySelector(`script[src="${MESHOPT_DECODER_URL}"]`)).toBeNull()
  })

  it('skips 3D startup for crawler copies (data-for !== "person") without removing #viewer-payload', () => {
    stubWebGL(true)
    const script = appendEmbeddedPayload({
      product: { variantMode: 'single-glb-variants', glbUrl: 'https://media.example/n001.glb' },
      selectedColourway: { glbUrl: null },
    })

    expect(start3DBootstrap()).toBe(false)
    expect(document.getElementById(EMBEDDED_PAYLOAD_ID)).toBe(script)
    expect(chooseEnvironmentMock).not.toHaveBeenCalled()
    expect(document.querySelector(`script[src="${MESHOPT_DECODER_URL}"]`)).toBeNull()
  })

  it('skips 3D startup for person payloads without a GLB URL', () => {
    stubWebGL(true)
    const script = appendEmbeddedPayload(
      {
        product: { variantMode: 'single-glb-variants', glbUrl: null },
        selectedColourway: { glbUrl: null },
      },
      'person',
    )

    expect(start3DBootstrap()).toBe(false)
    expect(document.getElementById(EMBEDDED_PAYLOAD_ID)).toBe(script)
    expect(chooseEnvironmentMock).not.toHaveBeenCalled()
  })

  it('seeds self.ModelViewerElement before dynamic import, peeks payload without removing it, and shares promises', async () => {
    stubWebGL(true)
    const script = appendEmbeddedPayload(
      {
        product: { variantMode: 'single-glb-variants', glbUrl: 'https://media.example/n001.glb' },
        selectedColourway: { glbUrl: null },
      },
      'person',
    )

    expect(start3DBootstrap()).toBe(true)
    // `#viewer-payload` stays in the DOM for App.tsx to consume synchronously.
    expect(document.getElementById(EMBEDDED_PAYLOAD_ID)).toBe(script)

    // Decoder locations are seeded on `self.ModelViewerElement` before the import resolves.
    const globalConfig = (
      self as unknown as {
        ModelViewerElement?: { dracoDecoderLocation?: string; ktx2TranscoderLocation?: string }
      }
    ).ModelViewerElement
    expect(globalConfig?.dracoDecoderLocation).toBe(DRACO_DECODER_URL)
    expect(globalConfig?.ktx2TranscoderLocation).toBe(KTX2_TRANSCODER_URL)

    // Subsequent calls from Stage reuse the exact in-flight promises with no duplicate fetches.
    const p1 = getModelViewerPromise()
    const p2 = getModelViewerPromise()
    expect(p1).toBe(p2)
    await p1

    const e1 = getEnvironmentPromise()
    const e2 = getEnvironmentPromise()
    expect(e1).toBe(e2)
    expect(chooseEnvironmentMock).toHaveBeenCalledTimes(1)
    expect(chooseEnvironmentMock).toHaveBeenCalledWith(ENVIRONMENT_IMAGE)

    // Meshopt classic script tag was injected for warm-up.
    const decoderScript = document.querySelector<HTMLScriptElement>(
      `script[src="${MESHOPT_DECODER_URL}"]`,
    )
    expect(decoderScript).not.toBeNull()
    expect(decoderScript?.async).toBe(true)
  })

  it('awaits MeshoptDecoder.ready once the classic decoder script loads', async () => {
    let resolveReady!: () => void
    const readyPromise = new Promise<void>((resolve) => {
      resolveReady = resolve
    })
    const warm = warmMeshoptDecoder()
    const script = document.querySelector<HTMLScriptElement>(`script[src="${MESHOPT_DECODER_URL}"]`)
    expect(script).not.toBeNull()

    ;(window as unknown as { MeshoptDecoder?: { ready: Promise<void> } }).MeshoptDecoder = {
      ready: readyPromise,
    }
    let settled = false
    void warm.then(() => {
      settled = true
    })

    script?.onload?.(new Event('load'))
    await Promise.resolve()
    expect(settled).toBe(false)

    resolveReady()
    await warm
    expect(settled).toBe(true)
  })
})

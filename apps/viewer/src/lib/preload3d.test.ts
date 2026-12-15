import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DRACO_DECODER_URL,
  ENVIRONMENT_IMAGE,
  KTX2_TRANSCODER_URL,
} from '../components/stageConfig'
import { EMBEDDED_PAYLOAD_ID } from './embeddedPayload'
import {
  load3DRuntime,
  PRELOADS_3D,
  preload3DAssets,
  reset3DRuntimeForTests,
  warmUp3DRuntime,
} from './preload3d'

function attachPayload(audience?: 'person' | 'robot') {
  const script = document.createElement('script')
  script.id = EMBEDDED_PAYLOAD_ID
  script.type = 'application/json'
  if (audience) script.setAttribute('data-for', audience)
  script.textContent = '{}'
  document.head.append(script)
  return script
}

describe('preload3DAssets (RO-08)', () => {
  afterEach(() => {
    for (const link of document.head.querySelectorAll('link[rel="preload"]')) link.remove()
    document.getElementById(EMBEDDED_PAYLOAD_ID)?.remove()
    Object.defineProperty(navigator, 'connection', { configurable: true, value: undefined })
    delete (self as unknown as { ModelViewerElement?: unknown }).ModelViewerElement
    reset3DRuntimeForTests()
  })

  it('asks for the decoder as a script and the lighting map as a CORS fetch', () => {
    expect(preload3DAssets()).toEqual(PRELOADS_3D.map((file) => file.href))
    const links = [...document.head.querySelectorAll<HTMLLinkElement>('link[rel="preload"]')]
    expect(links.map((l) => [l.getAttribute('href'), l.as, l.crossOrigin])).toEqual([
      ['/meshopt_decoder.js', 'script', null],
      ['/env/studio-soft.hdr', 'fetch', 'anonymous'],
    ])
  })

  it('asks for nothing under Save-Data, where no 3D is drawn', () => {
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: true },
    })
    expect(preload3DAssets()).toEqual([])
    expect(document.head.querySelectorAll('link[rel="preload"]')).toHaveLength(0)
  })

  it('asks for nothing on a crawler copy (#viewer-payload without data-for="person")', () => {
    attachPayload('robot')
    expect(preload3DAssets()).toEqual([])
    expect(document.head.querySelectorAll('link[rel="preload"]')).toHaveLength(0)

    document.getElementById(EMBEDDED_PAYLOAD_ID)?.remove()
    attachPayload(undefined)
    expect(preload3DAssets()).toEqual([])
    expect(document.head.querySelectorAll('link[rel="preload"]')).toHaveLength(0)
  })

  it('preloads normally on a person embedded payload (data-for="person")', () => {
    attachPayload('person')
    expect(preload3DAssets()).toEqual(PRELOADS_3D.map((file) => file.href))
    expect(document.head.querySelectorAll('link[rel="preload"]')).toHaveLength(2)
  })

  it('warmUp3DRuntime skips completely under Save-Data and on crawler copies', () => {
    const importModelViewer = vi.fn(async () => ({ ModelViewerElement: {} }))
    const chooseEnv = vi.fn(async () => ({ src: 'blob:hdr#studio-soft.hdr', failure: null }))

    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: true },
    })
    expect(warmUp3DRuntime(document, { importModelViewer, chooseEnv })).toBeNull()
    expect(importModelViewer).not.toHaveBeenCalled()
    expect(chooseEnv).not.toHaveBeenCalled()

    Object.defineProperty(navigator, 'connection', { configurable: true, value: undefined })
    attachPayload('robot')
    expect(warmUp3DRuntime(document, { importModelViewer, chooseEnv })).toBeNull()
    expect(importModelViewer).not.toHaveBeenCalled()
    expect(chooseEnv).not.toHaveBeenCalled()
  })

  it('warmUp3DRuntime seeds decoder globals before importing model-viewer and deduplicates with Stage', async () => {
    let dracoAtImport: string | undefined
    let ktx2AtImport: string | undefined
    const importModelViewer = vi.fn(async () => {
      const cfg = (
        self as unknown as {
          ModelViewerElement?: { dracoDecoderLocation?: string; ktx2TranscoderLocation?: string }
        }
      ).ModelViewerElement
      dracoAtImport = cfg?.dracoDecoderLocation
      ktx2AtImport = cfg?.ktx2TranscoderLocation
      return { ModelViewerElement: { tag: 'mv' } }
    })
    const chooseEnv = vi.fn(async () => ({
      src: 'blob:http://localhost/hdr#studio-soft.hdr',
      failure: null,
    }))

    attachPayload('person')
    const warmed = warmUp3DRuntime(document, { importModelViewer, chooseEnv })
    expect(warmed).not.toBeNull()
    const reused = load3DRuntime({ importModelViewer, chooseEnv })
    expect(reused).toBe(warmed)

    const result = await reused
    expect(dracoAtImport).toBe(DRACO_DECODER_URL)
    expect(ktx2AtImport).toBe(KTX2_TRANSCODER_URL)
    expect(importModelViewer).toHaveBeenCalledTimes(1)
    expect(chooseEnv).toHaveBeenCalledTimes(1)
    expect(chooseEnv).toHaveBeenCalledWith(ENVIRONMENT_IMAGE)
    expect(result).toEqual({
      ModelViewerElement: { tag: 'mv' },
      lighting: { src: 'blob:http://localhost/hdr#studio-soft.hdr', failure: null },
    })
  })
})

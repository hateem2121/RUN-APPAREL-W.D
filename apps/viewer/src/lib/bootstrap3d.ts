import { isViewerApiError, type ViewerApiResponse } from '@run-apparel/shared'
import {
  DRACO_DECODER_URL,
  ENVIRONMENT_IMAGE,
  KTX2_TRANSCODER_URL,
  MESHOPT_DECODER_URL,
} from '../components/stageConfig'
import { canRender3D } from './capabilities'
import { EMBEDDED_PAYLOAD_ID } from './embeddedPayload'
import { chooseEnvironment, type EnvironmentChoice } from './environmentImage'

/**
 * React-free 3D bootstrap coordinator.
 *
 * Starts the dynamic `@google/model-viewer` import, `/env/studio-soft.hdr` validation, and
 * `/meshopt_decoder.js` WASM warm-up during `main.tsx` execution — before `loadRussian()`
 * resolves and before React mounts `<Stage>`. `Stage.tsx` reuses these exact in-flight
 * promises so zero duplicate network requests are issued.
 *
 * Gated on `canRender3D()` (Save-Data + WebGL) and on peeking `#viewer-payload` without
 * removing it, so crawler copies (`data-for !== 'person'`) and garments without a GLB URL
 * never fetch 3D assets.
 */

type ModelViewerModule = typeof import('@google/model-viewer')

let modelViewerPromise: Promise<ModelViewerModule> | null = null
let modelViewerFailed = false
let environmentPromise: Promise<EnvironmentChoice> | null = null
let meshoptWarmPromise: Promise<void> | null = null

/**
 * Seed Draco and KTX2 decoder paths on `self.ModelViewerElement` BEFORE any dynamic
 * `import('@google/model-viewer')` runs (`lib/features/loading.js` bakes them at
 * module-evaluation time; see `.claude/rules/viewer-model-viewer.md`).
 */
function seedModelViewerGlobals(): void {
  const globalConfig = self as unknown as {
    ModelViewerElement?: { dracoDecoderLocation?: string; ktx2TranscoderLocation?: string }
  }
  globalConfig.ModelViewerElement = globalConfig.ModelViewerElement ?? {}
  globalConfig.ModelViewerElement.dracoDecoderLocation = DRACO_DECODER_URL
  globalConfig.ModelViewerElement.ktx2TranscoderLocation = KTX2_TRANSCODER_URL
}

/**
 * Inspect `#viewer-payload` without removing it so `App.tsx` can still consume it via
 * `takeEmbeddedPayload`. Returns `false` when the embedded payload proves no 3D should
 * start (crawler copy, API error, or garment with no GLB URL). Returns `true` when the
 * payload has a GLB or when no embedded payload is present in the document.
 */
function shouldBootstrapForDocument(doc: Document): boolean {
  const el = doc.getElementById(EMBEDDED_PAYLOAD_ID)
  if (!el) return true
  if (el.getAttribute('data-for') !== 'person') return false
  try {
    const payload = JSON.parse(el.textContent ?? '') as ViewerApiResponse
    if (!payload || typeof payload !== 'object' || isViewerApiError(payload)) return false
    const separate = payload.product.variantMode === 'separate-glb-per-colour'
    return Boolean(separate ? payload.selectedColourway?.glbUrl : payload.product?.glbUrl)
  } catch {
    return false
  }
}

/**
 * Return the shared dynamic `@google/model-viewer` import promise, seeding globals first.
 *
 * `retry` (TRY 3D AGAIN and the `online` recovery, Stage.tsx's `moduleRetryAttempt`) drops a
 * FAILED import so the chunk is asked for again. Without it the first rejection answered every
 * later call, and after a deploy deleted the chunk the retry never left the page
 * (stale-chunk-webgl.spec.ts, 2026-12-16, when this cache met that retry). An ordinary call keeps
 * the failure: forgetting it there let the stage ask again right after the pre-React bootstrap,
 * two refused chunks per page where the reload guard counts one.
 */
export function getModelViewerPromise(options?: { retry?: boolean }): Promise<ModelViewerModule> {
  if (options?.retry && modelViewerFailed) {
    modelViewerPromise = null
    modelViewerFailed = false
  }
  if (!modelViewerPromise) {
    seedModelViewerGlobals()
    const attempt = import('@google/model-viewer')
    modelViewerPromise = attempt
    attempt.catch(() => {
      if (modelViewerPromise === attempt) modelViewerFailed = true
    })
  }
  return modelViewerPromise
}

/** Return the shared validated HDR lighting promise (`chooseEnvironment`). */
export function getEnvironmentPromise(): Promise<EnvironmentChoice> {
  if (!environmentPromise) {
    environmentPromise = chooseEnvironment(ENVIRONMENT_IMAGE)
  }
  return environmentPromise
}

/**
 * Execute `/meshopt_decoder.js` as a classic script and await `MeshoptDecoder.ready` so
 * WASM compilation overlaps the GLB network transfer instead of running after download.
 */
export function warmMeshoptDecoder(doc: Document = document): Promise<void> {
  if (meshoptWarmPromise) return meshoptWarmPromise
  meshoptWarmPromise = (async () => {
    const win = (doc.defaultView ?? globalThis) as unknown as {
      MeshoptDecoder?: { ready?: Promise<unknown> }
    }
    if (win.MeshoptDecoder?.ready) {
      await win.MeshoptDecoder.ready
      return
    }
    const existing = doc.querySelector<HTMLScriptElement>(`script[src="${MESHOPT_DECODER_URL}"]`)
    if (!existing) {
      await new Promise<void>((resolve, reject) => {
        const script = doc.createElement('script')
        script.async = true
        script.src = MESHOPT_DECODER_URL
        script.onload = () => resolve()
        script.onerror = () => reject(new Error('meshopt-script-failed'))
        const target = doc.head ?? doc.body ?? doc.documentElement
        target?.appendChild(script)
      })
    }
    await win.MeshoptDecoder?.ready
  })().catch(() => {})
  return meshoptWarmPromise
}

/**
 * Kick off pre-React 3D startup when the visitor can render 3D and the document is not a
 * crawler copy or a garment without a GLB. Returns `true` if bootstrap started.
 */
export function start3DBootstrap(doc: Document = document): boolean {
  if (!canRender3D()) return false
  if (!shouldBootstrapForDocument(doc)) return false
  // Attach a no-op rejection handler on the floating call so a stale-chunk rejection before
  // Stage mounts cannot fire `unhandledrejection`, while preserving the rejection for Stage.
  void getModelViewerPromise().catch(() => {})
  void getEnvironmentPromise()
  void warmMeshoptDecoder(doc)
  return true
}

/** Clear cached bootstrap promises between unit tests. */
export function reset3DBootstrapForTests(): void {
  modelViewerPromise = null
  modelViewerFailed = false
  environmentPromise = null
  meshoptWarmPromise = null
}

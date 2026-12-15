import {
  DRACO_DECODER_URL,
  ENVIRONMENT_IMAGE,
  KTX2_TRANSCODER_URL,
} from '../components/stageConfig'
import { isCrawlerDocument } from './embeddedPayload'
import { chooseEnvironment, type EnvironmentChoice } from './environmentImage'

/**
 * The two files every 3D load needs, requested as the app starts (RO-08).
 *
 * They were `<link rel="preload">` tags in index.html (audit LIVE-10: fetched ALONGSIDE
 * the model instead of after the 287 KB model-viewer chunk, measured 0.5 s). On slow 3G
 * that put 78 KB on the wire in the same second as the one render-blocking stylesheet,
 * which is all the loading screen now waits for (index.html draws it before React). Asked
 * for here, right after the app mounts, they still start long before model-viewer asks.
 *
 * And not at all on Save-Data or a search robot's copy, where no 3D is drawn: index.html
 * could not know Save-Data. `canRender3D()` also tests WebGL, which costs a context; Stage
 * makes that call anyway.
 *
 * The attributes are the ones the old tags carried, and they are load-bearing: the
 * decoder is injected by model-viewer as a classic script (`as="script"`), and three's
 * FileLoader reads the lighting map over fetch in CORS mode, so its preload must say
 * `as="fetch" crossorigin="anonymous"` or the browser opens a second request.
 */
export const PRELOADS_3D = [
  { href: '/meshopt_decoder.js', as: 'script' },
  { href: '/env/studio-soft.hdr', as: 'fetch', crossOrigin: 'anonymous' },
] as const

function shouldSkip3DStartup(doc: Document): boolean {
  const connection = (doc.defaultView?.navigator as { connection?: { saveData?: boolean } })
    ?.connection
  return Boolean(connection?.saveData) || isCrawlerDocument(doc)
}

export function preload3DAssets(doc: Document = document): string[] {
  if (shouldSkip3DStartup(doc)) return []
  for (const file of PRELOADS_3D) {
    const link = doc.createElement('link')
    link.rel = 'preload'
    link.href = file.href
    link.as = file.as
    if ('crossOrigin' in file) link.crossOrigin = file.crossOrigin
    doc.head.append(link)
  }
  return PRELOADS_3D.map((file) => file.href)
}

export interface Loaded3DRuntime {
  ModelViewerElement: unknown
  lighting: EnvironmentChoice
}

interface RuntimeBootstrapDeps {
  importModelViewer: () => Promise<{ ModelViewerElement: unknown }>
  chooseEnv: (url: string) => Promise<EnvironmentChoice>
}

const defaultRuntimeDeps: RuntimeBootstrapDeps = {
  importModelViewer: () => import('@google/model-viewer'),
  chooseEnv: (url) => chooseEnvironment(url),
}

let inFlightRuntime: Promise<Loaded3DRuntime> | null = null

/**
 * Seed Draco and KTX2 decoder locations on the global BEFORE `@google/model-viewer`
 * evaluates, because `lib/features/loading.js` bakes them at module-evaluation time
 * (`.claude/rules/viewer-model-viewer.md`).
 */
export function seedModelViewerDecoders(): void {
  const globalConfig = self as unknown as {
    ModelViewerElement?: { dracoDecoderLocation?: string; ktx2TranscoderLocation?: string }
  }
  globalConfig.ModelViewerElement = globalConfig.ModelViewerElement ?? {}
  globalConfig.ModelViewerElement.dracoDecoderLocation = DRACO_DECODER_URL
  globalConfig.ModelViewerElement.ktx2TranscoderLocation = KTX2_TRANSCODER_URL
}

/**
 * Start or reuse the single in-flight 3D runtime bootstrap: seeds decoder globals,
 * dynamically imports `@google/model-viewer`, and validates `/env/studio-soft.hdr` in parallel.
 *
 * Caching the promise ensures `main.tsx` warm-up and `Stage` mount share one chunk fetch and
 * one HDR fetch — including on stale-chunk rejection so `reloadForStaleChunk` observes it once.
 */
export function load3DRuntime(
  deps: RuntimeBootstrapDeps = defaultRuntimeDeps,
): Promise<Loaded3DRuntime> {
  if (!inFlightRuntime) {
    seedModelViewerDecoders()
    const promise = Promise.all([deps.importModelViewer(), deps.chooseEnv(ENVIRONMENT_IMAGE)]).then(
      ([{ ModelViewerElement }, lighting]) => ({ ModelViewerElement, lighting }),
    )
    // Prevent an unhandledrejection event if the chunk fails before Stage attaches its catch
    // handler (e.g. a stale chunk deleted by a deploy). Callers still await `promise` directly.
    void promise.catch(() => {})
    inFlightRuntime = promise
  }
  return inFlightRuntime
}

/**
 * Kick off the shared 3D runtime bootstrap during `main.tsx` startup whenever `Save-Data`
 * is off and the page is not a crawler copy, overlapping chunk + HDR transfer with React mount.
 */
export function warmUp3DRuntime(
  doc: Document = document,
  deps: RuntimeBootstrapDeps = defaultRuntimeDeps,
): Promise<Loaded3DRuntime> | null {
  if (shouldSkip3DStartup(doc)) return null
  return load3DRuntime(deps)
}

/** Clear the cached 3D runtime promise between unit tests. */
export function reset3DRuntimeForTests(): void {
  inFlightRuntime = null
}

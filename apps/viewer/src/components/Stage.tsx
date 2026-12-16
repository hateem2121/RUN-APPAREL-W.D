import {
  cameraTargetBounds,
  containedBox,
  copyModelFrame,
  DEFAULT_ORBIT_STEP_DEG,
  deferTrackers,
  type DyeRun,
  fieldOfViewBounds,
  orbitPolarBounds,
  parseCameraOrbit,
  parseCameraTarget,
  parseFieldOfViewDeg,
  playDye,
  readDyeTiming,
  releaseTrackers,
  type SphericalOrbit,
  stepCameraOrbit,
  stepCameraTarget,
  stepFieldOfView,
  type StepDirection,
  type TrackerWindow,
  type Vector3D,
  type ViewerApiSuccess,
  type ViewerColourway,
  type ZoomDirection,
} from '@run-apparel/shared'
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { flushSync } from 'react-dom'
import {
  boundingRadius,
  installAdaptiveNearPlane,
  internalCamera,
  type NearPlaneCamera,
  refreshAdaptiveNearPlane,
} from '../lib/camera-near-plane'
import { applyDecalDepthBias, askForFrame, correlatedThreeMaterials } from '../lib/decal-depth-bias'
import { track } from '../lib/analytics'
import { canRender3D, prefersReducedMotion, savesData } from '../lib/capabilities'
import { displayedColourway } from '../lib/colourwayPreview'
import { diagnostic } from '../lib/diagnostic'
import {
  CUE_IDLE_MS,
  CUE_RETURN_MS,
  CUE_SWEEP_DEGREES,
  offsetOrbitAzimuth,
} from '../lib/interactionCue'
import {
  createDownloadProgressStore,
  type DownloadProgressStore,
} from '../lib/downloadProgressStore'
import { downloadWithRetries, MAX_ATTEMPTS } from '../lib/downloadWithRetries'
import { DownloadStalledError, fetchFailureReason } from '../lib/fetchWithProgress'
import { describeLoad, type LoadPhase, smoothRate } from '../lib/loadProgress'
import { CAMERA_DECAY_MS } from '../lib/motion'
import type { PictureRequest } from '../lib/firstPicture'
import { posterPicture } from '../lib/garmentContour'
import { pictureHeadStart } from '../lib/pictureFirst'
import { reloadForStaleChunk } from '../lib/staleChunkReload'
import { getEnvironmentPromise, getModelViewerPromise } from '../lib/bootstrap3d'
import { watchContextRestore } from '../lib/contextRestore'
import {
  PLACEHOLDER_BLUR_MAX_PX,
  PLACEHOLDER_BLUR_MIN_PX,
  placeholderAsset,
  placeholderBlurPx,
  placeholderLeaveMs,
} from '../lib/placeholder'
import { useCoarsePointer } from '../lib/useCoarsePointer'
import { usePrefersReducedMotion } from '../lib/usePrefersReducedMotion'
import { usePrinting } from '../lib/usePrinting'
import { useStatusAnnouncement } from '../lib/useStatusAnnouncement'
import { GarmentSeam } from './GarmentSeam'
import { WorkingBlock, type WorkingBlockExitReason } from './WorkingBlock'
import { isLive, isPoster, isSwapping, type StagePhase, stagePhase } from './stagePhase'
import { colourwayTabId } from './ColourwayTabs'
import { HdImageButton } from './HdImageButton'
import { RecoverablePicture } from './RecoverablePicture'
import { SpecGroups } from './SpecGroups'
import { StatusLiveRegion } from './StatusLiveRegion'

function StageWorkingBlock({
  store,
  modelReady,
  reduceMotion,
  tapCue,
  exitReasonRef,
}: {
  store: DownloadProgressStore
  modelReady: boolean
  reduceMotion: boolean
  tapCue: boolean
  exitReasonRef?: { readonly current: WorkingBlockExitReason }
}) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const load = describeLoad({
    bytesLoaded: snapshot.bytesLoaded,
    bytesTotal: snapshot.bytesTotal,
    modelLoaded: modelReady,
    bytesPerSecond: snapshot.rate,
  })
  // "STOPPED · TRYING AGAIN" only until the retry's first byte. Once bytes flow again the ordinary
  // readout and its percentages take over: a moving bar under the word STOPPED would contradict itself.
  const retryWaiting = snapshot.downloadAttempt > 1 && snapshot.bytesLoaded === 0
  return (
    <WorkingBlock
      phase={load.phase}
      percent={load.percent}
      bytesLoaded={snapshot.bytesLoaded}
      bytesTotal={snapshot.bytesTotal}
      reduceMotion={reduceMotion}
      retryNote={
        retryWaiting && load.phase === 'downloading'
          ? words().downloadRetrying(snapshot.downloadAttempt, MAX_ATTEMPTS)
          : null
      }
      tapCue={tapCue}
      exitReasonRef={exitReasonRef}
    />
  )
}

function StageGarmentSeam({
  store,
  url,
  hex,
  done,
  reduceMotion,
}: {
  store: DownloadProgressStore
  url: string
  hex: string | null
  done: boolean
  reduceMotion: boolean
}) {
  const fraction = useSyncExternalStore(store.subscribe, () => {
    const { bytesLoaded, bytesTotal } = store.getSnapshot()
    return bytesTotal > 0 ? Math.min(1, bytesLoaded / bytesTotal) : 0
  })
  return (
    <GarmentSeam url={url} hex={hex} fraction={fraction} done={done} reduceMotion={reduceMotion} />
  )
}

/**
 * Coarse progress for assistive technology, at 25% steps.
 *
 * The visible readout changes several times a second. Announcing that verbatim
 * is what made the old preloader read out ~90 times in under two seconds; the
 * selector returns the derived announcement string so this live region
 * re-renders at most four times during a download.
 */
function StageStatusLiveRegion({
  store,
  showHd,
  hdDrawable,
  loading,
  modelLoaded,
  swapping,
  productName,
  colourDisplayName,
}: {
  store: DownloadProgressStore
  showHd: boolean
  hdDrawable: boolean
  loading: boolean
  modelLoaded: boolean
  swapping: boolean
  productName: string
  colourDisplayName: string
}) {
  const message = useSyncExternalStore(store.subscribe, () => {
    // The picture first: while it shows and can actually be drawn, the 3D downloading behind it is not news.
    if (showHd && hdDrawable) return words().announceShowingPicture(productName, colourDisplayName)
    if (!loading) {
      return modelLoaded ? words().announceShowing(productName, colourDisplayName) : ''
    }
    const snapshot = store.getSnapshot()
    const load = describeLoad({
      bytesLoaded: snapshot.bytesLoaded,
      bytesTotal: snapshot.bytesTotal,
      modelLoaded: modelLoaded && !swapping,
      bytesPerSecond: snapshot.rate,
    })
    if (load.phase === 'preparing') return words().announceDownloadDone
    if (snapshot.downloadAttempt > 1 && snapshot.bytesLoaded === 0) {
      return words().announceDownloadStopped(snapshot.downloadAttempt, MAX_ATTEMPTS)
    }
    const announcedPercent = load.percent === null ? null : Math.floor(load.percent / 25) * 25
    return announcedPercent === null
      ? words().announceLoading
      : words().announceLoadingPercent(announcedPercent)
  })

  return (
    <p className="visually-hidden" role="status">
      {message}
    </p>
  )
}

/** How far the dye opens, as a share of its trip, before model-viewer has drawn the new colour. */
const DYE_GATE = 0.2

/** Quantize placeholder blur updates to coarse integer steps to avoid frequent style invalidation. */
const PLACEHOLDER_BLUR_STEP_PX = 4
/** Keep `<model-viewer>` non-interactive until `load` fires so early mobile taps do not queue behind decode. */
const INACTIVE_MODEL_STYLE: CSSProperties = { pointerEvents: 'none' }
/** Duration to highlight `WorkingBlock` after a tap on `.stage__canvas` during 3D loading. */
const LOADING_TAP_CUE_MS = 1_400

function quantizedPlaceholderBlurPx(phase: LoadPhase, percent: number | null): number {
  const raw = placeholderBlurPx(phase, percent)
  if (raw <= PLACEHOLDER_BLUR_MIN_PX) return PLACEHOLDER_BLUR_MIN_PX
  if (raw >= PLACEHOLDER_BLUR_MAX_PX) return PLACEHOLDER_BLUR_MAX_PX
  const stepped = Math.round(raw / PLACEHOLDER_BLUR_STEP_PX) * PLACEHOLDER_BLUR_STEP_PX
  return Math.min(PLACEHOLDER_BLUR_MAX_PX, Math.max(PLACEHOLDER_BLUR_MIN_PX, stepped))
}

/**
 * Visible time allowed for `<model-viewer>` to decode and paint a downloaded GLB (`preparing`
 * phase) before exiting to the sharp picture and TRY 3D AGAIN. Paused while the tab is hidden.
 */
export const DECODE_TIMEOUT_MS = 15_000

/**
 * A colour's dot, in px from the top-left of `layer`'s box, for the dye to start from: found by its
 * tab's id (`colourwayTabId`, which the stage panel already names). `null` where it has none.
 */
function dotIn(layer: HTMLElement, slug: string): { x: number; y: number } | null {
  const dot = document
    .getElementById(colourwayTabId(slug))
    ?.querySelector('.colourway-tab__swatch')
    ?.getBoundingClientRect()
  if (!dot) return null
  const box = layer.getBoundingClientRect()
  return { x: dot.left + dot.width / 2 - box.left, y: dot.top + dot.height / 2 - box.top }
}
import { type CameraView, StageControls } from './StageControls'
import {
  applyAdaptivePan,
  DISABLE_TAP,
  DRACO_DECODER_URL,
  KTX2_TRANSCODER_URL,
  MESHOPT_DECODER_URL,
  MIN_FIELD_OF_VIEW,
  type ModelViewerEl,
  NEUTRAL_ENVIRONMENT,
  PAN_SENSITIVITY,
  PAN_TARGET_STYLE,
  TOUCH_ACTION,
} from './stageConfig'
import { russian } from '../lib/locale'
import { words } from '../lib/words'

interface StageProps {
  data: ViewerApiSuccess
  selected: ViewerColourway
  /**
   * Colourway being hovered in <ColourwayTabs>, or null. Drives the model's
   * variant only — the selection, the URL and the enquiry payload stay put, so
   * a hover never looks like a choice the visitor did not make.
   */
  preview?: ViewerColourway | null
  /**
   * Fires when the model becomes able to accept a variant swap. <ColourwayTabs>
   * uses it to decide between previewing on the real garment and falling back to
   * a thumbnail.
   */
  onModelReadyChange?: (ready: boolean) => void
  /**
   * Picks a colourway for the whole page. The HD image dialog's arrows use it, so
   * closing the dialog lands on the colour the visitor was last looking at.
   */
  onSelectColourway?: (colourway: ViewerColourway) => void
  /**
   * Fires on the visitor's first 3D camera interaction (drag, wheel, view preset,
   * or single-pointer zoom/rotate/pan) so App.tsx can trigger the inquiry CTA cue.
   */
  onCameraInteract?: () => void
  /**
   * Draw the garment's facts in the window's four corners (polish D10). App.tsx decides, from
   * the layout and from `onFallbackChange` below; the stage still draws nothing over a failure
   * state whatever it is told, because there the window holds the picture and the notice (LA-16).
   */
  cornerSpecs?: boolean
  /**
   * Fires when the stage enters or leaves a failure state (no 3D: Save-Data, no WebGL, a failed
   * or stalled download). App.tsx moves the facts out of the corners while it holds.
   */
  onFallbackChange?: (fallback: boolean) => void
  /**
   * Fires with the picture the stage draws first, as it asks for it, or null when it has none.
   * App.tsx holds the opening screen until that very picture has decoded (loader fix B2). With
   * no 3D it is the HD copy, not the poster (PR #383).
   */
  onPicture?: (picture: PictureRequest | null) => void
  /**
   * The page is the Worker's copy for a search robot: show the picture, fetch no model
   * (`PosterReason` 'crawler' has the Search Console numbers). A person never gets it.
   */
  forCrawler?: boolean
}

export function Stage({
  data,
  selected,
  preview = null,
  onModelReadyChange,
  onSelectColourway,
  onCameraInteract,
  cornerSpecs = false,
  onFallbackChange,
  onPicture,
  forCrawler = false,
}: StageProps) {
  const { product } = data
  const separateMode = product.variantMode === 'separate-glb-per-colour'
  const glbUrl = separateMode ? selected.glbUrl : product.glbUrl
  // The model's size, for the download's percentage (polish F12). `?? null`: an API answer cached
  // before the field existed has none, and the readout then shows no percentage, as it did.
  const glbBytes = (separateMode ? selected.glbBytes : product.glbBytes) ?? null

  // What the model should currently DISPLAY, as opposed to what is selected.
  const displayed = displayedColourway(separateMode, preview, selected)

  const mvRef = useRef<ModelViewerEl | null>(null)
  /**
   * The dye's canvas (one colour change everywhere, 2026-10-26), the colour last applied to the model,
   * and the colour last CHOSEN, so a change of choice plays the full dye and a hover the short one.
   */
  const dyeRef = useRef<HTMLCanvasElement | null>(null)
  /** The dye running on the garment and the colour it is taking it to (the colour effect below). */
  const dyeRunRef = useRef<{ run: DyeRun; target: string; stopApplied: () => void } | null>(null)
  /** Monotonic counter for colourway switches so stale dye callbacks never write an old variant. */
  const variantSwitchIdRef = useRef(0)
  useEffect(
    () => () => {
      variantSwitchIdRef.current += 1
      dyeRunRef.current?.stopApplied()
      dyeRunRef.current?.run.cancel()
      dyeRunRef.current = null
    },
    [],
  )
  // The HD picture's dye: its own layer, a copy of the picture last drawn, and that picture's address.
  const hdRef = useRef<HTMLImageElement | null>(null)
  const hdDyeRef = useRef<HTMLCanvasElement | null>(null)
  const hdCopyRef = useRef<HTMLCanvasElement | null>(null)
  const hdShownRef = useRef<string | null>(null)
  const appliedVariantRef = useRef<string | null>(null)
  const committedRef = useRef<string | null>(null)
  // Where keyboard focus goes when TRY 3D AGAIN unmounts itself on press (issue #41).
  const canvasRef = useRef<HTMLDivElement | null>(null)
  /** Last `panSensitivity` written. See PAN_SENS_STEP — one gesture fires ~165 events. */
  const panSensRef = useRef<number | null>(null)
  const [libReady, setLibReady] = useState(false)
  const [moduleRetryAttempt, setModuleRetryAttempt] = useState(0)
  const libReadyRef = useRef(false)
  /**
   * The lighting model-viewer is given: starts on model-viewer's built-in neutral light so the
   * element mounts immediately when the module resolves, then upgrades to the validated studio
   * HDR `blob:...#studio-soft.hdr` URL once `chooseEnvironment` succeeds (audit VWR-01,
   * lib/environmentImage.ts). Never passes an unvalidated `/env/studio-soft.hdr` URL.
   */
  const [environmentSrc, setEnvironmentSrc] = useState<string>(NEUTRAL_ENVIRONMENT)
  /** Stops listening for the GPU's restore (lib/contextRestore.ts) if the stage unmounts first. */
  const stopRestoreWatchRef = useRef<(() => void) | null>(null)
  useEffect(() => () => stopRestoreWatchRef.current?.(), [])
  /**
   * ONE value, not three booleans. `fallback`, `modelLoaded` and `swapping` were
   * eight combinations of which one is actively wrong — `fallback &&
   * modelLoaded`, "showing a photograph AND an interactive model is loaded" —
   * and that state SHIPPED, as the live region offering to rotate a poster after
   * a lost GPU context. See stagePhase.ts. The three derived booleans below keep
   * every read site reading the way it did.
   */
  const [phase, dispatchPhase] = useReducer(stagePhase, { kind: 'loading' } as StagePhase)
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  /**
   * Whether the stage has decided between 3D and the picture. On the first render `phase` is
   * 'loading' either way, and reporting the poster then let a page with no 3D settle on it 2 ms
   * before the stage switched to its HD copy (mobile Safari, PR #383): `onPicture` waits for this.
   */
  const [threeDDecided, setThreeDDecided] = useState(false)
  const fallback = isPoster(phase)
  const modelLoaded = isLive(phase)
  const swapping = isSwapping(phase)
  const stalled = phase.kind === 'poster' && phase.reason === 'stalled'
  const connectionFailed = phase.kind === 'poster' && phase.reason === 'connection-failed'
  const contextLost = phase.kind === 'poster' && phase.reason === 'context-lost'
  const moduleFailed = phase.kind === 'poster' && phase.reason === 'module-failed'
  const comingSoon = phase.kind === 'poster' && phase.reason === 'coming-soon'
  // App.tsx keeps the garment's facts out of the corners while there is no garment (polish D10).
  useEffect(() => {
    onFallbackChange?.(fallback)
  }, [fallback, onFallbackChange])
  const [notice, setNotice] = useState<string | null>(null)
  const [activeView, setActiveView] = useState<CameraView | null>('front')
  /**
   * The garment reads as a photograph and visitors do not touch it — reported by
   * the owner 2026-09-04. `cueVisible` shows the hint; `cueSpent` makes it a
   * once-per-visit thing. See lib/interactionCue.ts for why the fix is a legible
   * hint FIRST and a sweep second, and why the sweep is only 14 degrees.
   */
  const [cueVisible, setCueVisible] = useState(false)
  const cueSpentRef = useRef(false)
  /** The cue has run: it never starts again by itself, though the HD picture re-runs its effect. */
  const cueShownRef = useRef(false)
  /**
   * Once per visit, and permanently. A cue that returns after every colourway
   * switch punishes exactly the buyer who is comparing five colours — someone
   * who has already proved they know the garment is interactive.
   */
  /** The pending return-to-front, so an unmount cannot leave the camera turned. */
  const returnRef = useRef<number | null>(null)
  const onCameraInteractRef = useRef(onCameraInteract)
  onCameraInteractRef.current = onCameraInteract
  const dismissCue = useCallback(() => {
    cueSpentRef.current = true
    setCueVisible(false)
    onCameraInteractRef.current?.()
  }, [])
  // Re-reads when a keyboard is attached or detached — see lib/useCoarsePointer.ts.
  const coarsePointer = useCoarsePointer()
  // Re-reads when the visitor turns reduced motion on or off mid-visit (VA-20) — see
  // lib/usePrefersReducedMotion.ts. Only for what is decided WHILE RENDERING: the camera's
  // damping and the loading sweep. `applyView`, the idle sweep and the placeholder fade read
  // `prefersReducedMotion()` at the moment they act, which is already current.
  const reduceMotion = usePrefersReducedMotion()
  const loadedSrcRef = useRef<string | null>(null)
  /**
   * When this colourway's model download began, for the one number a QR-scan
   * business most wants and never had: how long a real customer waits before the
   * garment appears. It was computed on every single load — the progress bar and
   * the "~8s LEFT" readout cannot exist without it — and then thrown away, because
   * `model_loaded` reported only the product code.
   */
  const downloadStartedAtRef = useRef<number | null>(null)
  /** The colour's picture shown during the download, which the download waits for (polish F13). */
  const placeholderRef = useRef<HTMLImageElement | null>(null)
  /**
   * The download's total size, mirrored into a ref.
   *
   * ⚠️ NOT the `bytesTotal` STATE, deliberately. The `load` handler is created
   * inside `attachRef`, a `useCallback` whose dependency array does not list
   * `bytesTotal` — so reading the state there closes over whatever value the
   * render that produced the attached callback happened to hold. It would usually
   * be right, because the element only mounts after the fetch resolves, and
   * "usually right" is precisely the stale-closure shape this file has been bitten
   * by before (`performance` shadowed by a local, green in every unit test). A ref
   * has one value and it is always the current one.
   */
  const downloadTotalRef = useRef(0)
  /** Actual downloaded bytes, used when a stream omits Content-Length and outgrows expectedBytes. */
  const downloadLoadedRef = useRef(0)
  /** The colour to open on, a ref for the reason above: `attachRef` must not re-run when it changes. */
  const firstVariantRef = useRef(displayed.variantId)
  firstVariantRef.current = displayed.variantId

  // Real bytes, counted by us in a per-instance external store so 10 Hz progress ticks
  // do not re-render `Stage`, `<model-viewer>`, `<SpecGroups>`, or `<StageControls>`.
  // See `fetchWithProgress` for why model-viewer's own `progress` event cannot supply them.
  const progressStoreRef = useRef<DownloadProgressStore | null>(null)
  if (progressStoreRef.current === null) {
    progressStoreRef.current = createDownloadProgressStore()
  }
  const progressStore = progressStoreRef.current
  /**
   * What <model-viewer> is actually given: a `blob:` URL once we have fetched the
   * file ourselves.
   *
   * `<model-viewer>` mounts as soon as `libReady && !fallback` holds so WebGL setup
   * and HDR environment baking run alongside the GLB transfer, with `src` omitted
   * (`undefined`) until this is set — omitting `src` is load-bearing, because giving
   * the element the plain URL while our fetch is active would download the file twice.
   */
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(null)
  const {
    message: actionStatus,
    announce: announceAction,
    clear: clearActionStatus,
  } = useStatusAnnouncement()
  /**
   * Pending camera goals for single-pointer button controls (`#stage-move-tray` and `.stage__inspect`).
   * `<model-viewer>` getters return the damped pose during the 396 ms interpolation window
   * (`CAMERA_DECAY_MS = 50`), so rapid taps that read the live getter overwrite each other instead
   * of accumulating. Cleared on manual `user-interaction`, preset/reset view changes, and model load.
   */
  const pendingCameraGoalRef = useRef<{
    fovDeg?: number
    orbit?: SphericalOrbit
    target?: Vector3D
  }>({})
  /**
   * Resolved home target cached for products whose `cameraTarget` is `"auto auto auto"` (where
   * `parseCameraTarget` returns `null`), so `DEFAULT_MAX_PAN_OFFSET_M` (0.75 m) clamps repeated pan
   * steps against a fixed origin rather than shifting the origin on every tap.
   */
  const anchoredHomeTargetRef = useRef<Vector3D | null>(null)
  const cameraTargetRef = useRef(product.camera.cameraTarget)
  cameraTargetRef.current = product.camera.cameraTarget
  const [loadingTapCue, setLoadingTapCue] = useState(false)
  const loadingTapTimerRef = useRef<number | null>(null)
  const lastLoadingTapAtRef = useRef(0)
  const clearLoadingTapCue = useCallback(() => {
    if (loadingTapTimerRef.current !== null) {
      window.clearTimeout(loadingTapTimerRef.current)
      loadingTapTimerRef.current = null
    }
    setLoadingTapCue(false)
  }, [])
  const triggerLoadingTapCue = useCallback(() => {
    const now = Date.now()
    if (now - lastLoadingTapAtRef.current < 80) return
    lastLoadingTapAtRef.current = now
    if (loadingTapTimerRef.current !== null) {
      window.clearTimeout(loadingTapTimerRef.current)
    }
    setLoadingTapCue(true)
    loadingTapTimerRef.current = window.setTimeout(() => {
      loadingTapTimerRef.current = null
      setLoadingTapCue(false)
    }, LOADING_TAP_CUE_MS)
    const snapshot = progressStore.getSnapshot()
    const load = describeLoad({
      bytesLoaded: snapshot.bytesLoaded,
      bytesTotal: snapshot.bytesTotal,
      modelLoaded: false,
      bytesPerSecond: snapshot.rate,
    })
    if (load.phase === 'preparing') {
      announceAction(words().announceDownloadDone)
    } else if (load.percent !== null) {
      announceAction(words().announceLoadingPercent(load.percent))
    } else {
      announceAction(words().announceLoading)
    }
  }, [announceAction, progressStore])
  /**
   * Downloaded GLB blob retained for the active `glbUrl` so WebGL context recovery
   * (`webglcontextrestored` or manual TRY 3D AGAIN) reuses the already-fetched bytes via a fresh
   * object URL instead of re-downloading 2–10 MB over the network. Cleared when `glbUrl` changes,
   * on unmount, on decode timeout, on non-context-loss retries, or on a non-context-loss load error.
   */
  const cachedGlbRef = useRef<{ url: string; blob: Blob } | null>(null)
  useEffect(
    () => () => {
      cachedGlbRef.current = null
    },
    [],
  )
  useEffect(() => {
    if (cachedGlbRef.current && cachedGlbRef.current.url !== glbUrl) {
      cachedGlbRef.current = null
    }
  }, [glbUrl])
  /**
   * Clear downloaded-model and progress state before starting a fresh load (WebGL context loss,
   * context restore, or manual retry). Without this, `resolvedSrc` keeps a revoked blob URL,
   * `loadedSrcRef.current` routes post-restore errors to `VARIANT_NOTICE`, and a prior retried
   * download leaves `downloadAttempt > 1` so `retryWaiting` flashes during `pictureHeadStart`.
   */
  const resetModelLoadState = useCallback(() => {
    variantSwitchIdRef.current += 1
    dyeRunRef.current?.stopApplied()
    dyeRunRef.current?.run.cancel()
    dyeRunRef.current = null
    loadedSrcRef.current = null
    pendingCameraGoalRef.current = {}
    anchoredHomeTargetRef.current = null
    downloadTotalRef.current = 0
    downloadLoadedRef.current = 0
    setResolvedSrc(null)
    progressStore.reset()
    setNotice(null)
    clearActionStatus()
    clearLoadingTapCue()
  }, [progressStore, clearActionStatus, clearLoadingTapCue])

  const retryThreeD = useCallback(() => {
    stopRestoreWatchRef.current?.()
    stopRestoreWatchRef.current = null
    resetModelLoadState()
    if (!libReady) setModuleRetryAttempt((attempt) => attempt + 1)
    dispatchPhase({ type: 'retry' })
  }, [libReady, resetModelLoadState])

  // Recover automatically when the browser regains connectivity after a chunk load failure
  // (or an offline race where the GLB download failed with `connection-failed` before the
  // `@google/model-viewer` import settled). `useLayoutEffect` matches App.tsx so an `online`
  // event firing immediately after the fallback paints is never missed, and focus is left alone.
  useLayoutEffect(() => {
    if (!(moduleFailed || (connectionFailed && !libReady))) return
    const onOnline = () => retryThreeD()
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [moduleFailed, connectionFailed, libReady, retryThreeD])

  // Keep third-party trackers deferred while the initial 3D load completes (bounded by
  // TRACKERS_DEFER_MAX_MS in consent.ts) so script boot does not compete with GLB decode.
  const initialLoadReleasedRef = useRef(false)
  const initialLoadDone = modelLoaded || fallback
  useEffect(() => {
    if (initialLoadReleasedRef.current) return
    const win = window as unknown as TrackerWindow
    if (initialLoadDone) {
      initialLoadReleasedRef.current = true
      releaseTrackers(win)
      return
    }
    deferTrackers(win)
    return () => {
      releaseTrackers(win)
    }
  }, [initialLoadDone])

  // Detect any `glbUrl` change before availability checks run:
  // - From a poster: reset model load state and dispatch `source-changed` (exits model-specific
  //   posters to `loading` while keeping device/session posters like `context-lost` terminal).
  // - From live in separate-GLB mode: dispatch `swap-started` so `<model-viewer>` stays mounted.
  // Running this before the per-`glbUrl` availability effect ensures switching from a failed GLB
  // (`poster/load-failed`) to a missing GLB (`null`) transitions `load-failed -> loading -> no-model`
  // in one commit instead of stranding in `loading`.
  const previousGlb = useRef(glbUrl)
  useEffect(() => {
    if (previousGlb.current === glbUrl) return
    previousGlb.current = glbUrl
    if (isPoster(phaseRef.current)) {
      resetModelLoadState()
      dispatchPhase({ type: 'source-changed' })
    } else if (separateMode) {
      dispatchPhase({ type: 'swap-started' })
      setNotice(null)
    }
  }, [glbUrl, separateMode, resetModelLoadState])

  // Check per-`glbUrl` 3D availability without re-running the one-time module/HDR bootstrap below.
  //
  // `product.productCode`, `selected.variantId` and `separateMode` appear in this
  // effect only inside diagnostic() payloads — they label a report, they never
  // decide anything. The effect's actual input is `glbUrl`, which already changes
  // whenever any of the three could.
  // biome-ignore lint/correctness/useExhaustiveDependencies: report labels only, never inputs — see above
  useEffect(() => {
    // From here the stage knows whether it opens in 3D: every branch below either goes on to the
    // model or moves `phase` to the picture, in this same pass, so the next render is decided.
    void moduleRetryAttempt
    setThreeDDecided(true)
    // Two very different failures, previously collapsed into one branch whose
    // diagnostic was guarded by `if (glbUrl)` — so the WORSE of the two reported
    // nothing at all. A published product with no finished model looks healthy
    // from every angle: the poster loads, the specs are right, the page scores
    // green. It is exactly the state N001 was in, and the only signal was a human
    // noticing the garment never spun.
    if (!glbUrl) {
      // "3D coming soon" (2026-10-08): no model on purpose, so no alarm. The API sends the
      // flag only while no model exists, so this can never hide a model that went missing.
      if (product.modelComingSoon === true) {
        dispatchPhase({ type: 'load-failed', reason: 'coming-soon' })
        return
      }
      dispatchPhase({ type: 'load-failed', reason: 'no-model' })
      diagnostic('model-missing', {
        product: product.productCode,
        variant: selected.variantId,
        reason: separateMode ? 'colourway-has-no-glb' : 'product-has-no-glb',
      })
      return
    }
    // A search robot gets the picture and never the module or the model (2026-10-23). Before
    // `canRender3D()`, so it neither reports a missing GPU nor imports model-viewer.
    if (forCrawler) {
      dispatchPhase({ type: 'load-failed', reason: 'crawler' })
      return
    }
    if (!canRender3D()) {
      dispatchPhase({ type: 'load-failed', reason: 'no-webgl' })
      diagnostic('render3d-unavailable', {
        product: product.productCode,
        reason: 'capability-or-save-data',
      })
    }
  }, [glbUrl, forCrawler, product.modelComingSoon])

  // One-time `@google/model-viewer` + HDR environment bootstrap.
  // Keyed on `hasGlb` (boolean) rather than `glbUrl` so switching colourways in separate-GLB mode
  // never re-runs `chooseEnvironment` or rewrites `environmentSrc`, while switching from a missing
  // colourway (`glbUrl === null`) to a valid one still boots 3D on demand.
  const hasGlb = Boolean(glbUrl)
  // biome-ignore lint/correctness/useExhaustiveDependencies: product.productCode is a diagnostic label only
  useEffect(() => {
    if (!hasGlb || forCrawler || !canRender3D() || libReadyRef.current) return
    let cancelled = false
    /**
     * Draco and KTX2 must be configured on the GLOBAL, BEFORE the module loads.
     *
     * ⚠️ Setting them on `ModelViewerElement` after the import — which is what the
     * three lines below the import used to do, and which WORKS for meshopt — does
     * NOT work for these two, and the asymmetry is in model-viewer itself.
     * `lib/features/loading.js` bakes them at MODULE-EVALUATION time:
     *
     *     const ModelViewerElement = self.ModelViewerElement || {}
     *     const dracoDecoderLocation =
     *       ModelViewerElement.dracoDecoderLocation || DEFAULT_DRACO_DECODER_LOCATION
     *     CachingGLTFLoader.setDRACODecoderLocation(dracoDecoderLocation)
     *
     * There is NO such line for meshopt (it has no default at all), which is
     * exactly why meshopt has always worked here and draco never did.
     *
     * Measured in production 2026-08-21: on a cold load of viewer.wear-run.help,
     * `ModelViewerElement.dracoDecoderLocation` read
     * `https://www.gstatic.com/draco/versioned/decoders/1.5.6/` while
     * `meshoptDecoderLocation` correctly read `/meshopt_decoder.js`. A draco-encoded
     * garment therefore rendered NOTHING — model-viewer fetched the decoder from
     * gstatic and the CSP (correctly) refused it. The product fell back to its
     * poster with "The 3D view is not available".
     *
     * ⚠️ VERIFY THIS ON A LIVE COLD LOAD BEFORE SHIPPING A DRACO MODEL. The
     * production shrink flags are deliberately still `--meshopt`
     * (packages/shared/src/shrink.ts) and must not be switched back to `--draco`
     * until `customElements.get('model-viewer').dracoDecoderLocation` reads
     * `/draco/` on the deployed site. Checking that the code is committed proves
     * nothing — the previous version was committed, deployed, threw no error, and
     * was inert.
     */
    // Reuse the shared pre-React promises from `bootstrap3d.ts` (which already seeded
    // `self.ModelViewerElement.dracoDecoderLocation` and `ktx2TranscoderLocation` before the
    // dynamic import). Mount `<model-viewer>` as soon as the module resolves in neutral lighting;
    // HDR validation upgrades `environmentSrc` independently once ready so a slow or stalled HDR
    // never blocks `<model-viewer>` mount for 4,000 ms.
    getModelViewerPromise()
      .then(({ ModelViewerElement }) => {
        // Tell model-viewer where the Meshopt decoder lives, BEFORE any model
        // loads. Without this every production GLB fails outright with
        //   "THREE.GLTFLoader: setMeshoptDecoder must be called before loading
        //    compressed files"
        // because the asset pipeline compresses geometry with EXT_meshopt_
        // compression (chosen deliberately: Meshopt decodes far faster than Draco
        // on low-end mobile, which is the QR-scan case) and model-viewer ships
        // decoder locations for Draco and KTX2 but leaves Meshopt unset.
        //
        // Nothing caught this until the first real garment reached the viewer on
        // 2026-07-29: the seeded placeholder GLBs are built by `merge` with no
        // geometry compression at all, so they loaded fine and the gap stayed
        // invisible.
        //
        // Served from our own origin (copied into public/ at build time by
        // scripts/copy-decoders.mjs), so the strict CSP needs no new host
        // and the decoder stays locked to the `meshoptimizer` version the
        // pipeline encodes with.
        const element = ModelViewerElement as unknown as {
          meshoptDecoderLocation: string
          dracoDecoderLocation: string
          ktx2TranscoderLocation: string
          minimumRenderScale: number
        }
        element.meshoptDecoderLocation = MESHOPT_DECODER_URL

        /**
         * Let a struggling phone degrade PAST model-viewer's own floor.
         *
         * `Renderer.js` defaults `lastStep` to 3, i.e. `SCALE_STEPS[3]` = 0.5x —
         * so a device that cannot hold frame rate at half resolution has nowhere
         * left to go and simply stays janky. That is not hypothetical here: the
         * live model is 28,271,780 bytes, it decodes to ~72 MB of vertex and
         * index data before textures, and the owner confirmed on 2026-08-19 that
         * the audience includes iPhone 11-13 class hardware. Measured on the iOS
         * 26.5 simulator the same day: `devicePixelRatio` is **3**, so a
         * 402x328 canvas is already 1.19 megapixels per frame at scale 1.
         *
         * 0.25 is the lowest model-viewer accepts (it warns and clamps below
         * that). It is a FLOOR, not a target — the renderer still starts at 1
         * and only walks down while frames are slow, then walks back up. Nothing
         * here makes a fast phone render worse.
         *
         * ⚠️ There is no matching CEILING knob: `this.dpr = window.devicePixelRatio`
         * is unconditional, so full-DPR is always the first thing tried and the
         * first second of a heavy visit is degraded-after-the-fact by design.
         * The `render-scale` listener below is what makes that visible.
         */
        element.minimumRenderScale = 0.25
        // Draco and KTX2 default to gstatic. Pointing them at our own copies too
        // means the "no third-party runtime dependency" claim above is true for
        // ALL THREE codecs rather than just this one, and lets connect-src drop
        // gstatic entirely. --ktx2 is the documented production texture target,
        // so this stops being hypothetical the moment it is switched on.
        // Kept as a belt-and-braces second write. Harmless, and it is what makes
        // the value correct if a future model-viewer drops the module-eval baking.
        // It is NOT sufficient on its own — see `bootstrap3d.ts` before the import.
        element.dracoDecoderLocation = DRACO_DECODER_URL
        element.ktx2TranscoderLocation = KTX2_TRANSCODER_URL
        if (cancelled) return
        libReadyRef.current = true
        setLibReady(true)
      })
      .catch(() => {
        if (cancelled) return
        // Most often a deploy deleted this chunk while the page was open (2026-10-21:
        // 65 s after the viewer deploy, the owner got the fallback below; a reload drew
        // the garment). One reload asks for the new chunk names — lib/staleChunkReload.ts.
        const outcome = reloadForStaleChunk('model-viewer', { product: product.productCode })
        // `leaving`: the visitor navigated away mid-download and the browser cancelled it.
        if (outcome === 'reloaded' || outcome === 'leaving') return
        dispatchPhase({ type: 'load-failed', reason: 'module-failed' })
        // `product` since 2026-10-21: the two rows before then could not say which garment.
        diagnostic('module-load-failed', {
          product: product.productCode,
          reason: `model-viewer (${outcome})`,
        })
      })

    void getEnvironmentPromise().then((lighting) => {
      if (cancelled) return
      // Reported, and handled: the garment stays in neutral light (owner, 30 Nov 2026).
      if (lighting.failure) {
        diagnostic('environment-fallback', {
          product: product.productCode,
          reason: lighting.failure,
        })
      } else if (lighting.src) {
        const src = lighting.src
        setEnvironmentSrc((current) => (current === src ? current : src))
      }
    })
    return () => {
      cancelled = true
    }
  }, [hasGlb, forCrawler, moduleRetryAttempt])

  // Wire model events once the element exists.
  const attachRef = useCallback(
    (el: HTMLElement | null) => {
      mvRef.current = el as ModelViewerEl | null
      if (!el) return
      // The colour goes on before the model does: model-viewer applies it as the model loads. Set after
      // `load`, as it was until 31 Oct 2026, the file's own default stood for 13-22 ms on a fast Mac with
      // the picture already gone (live r-vpj/blue: purple, no "17"; every garment, longer on a phone).
      if (!separateMode) (el as ModelViewerEl).variantName = firstVariantRef.current
      // Cached per loaded model so `camera-change` (60-120 Hz) does not re-scan
      // `Object.getOwnPropertySymbols(mv)` on every frame. Cleared on context loss and detach.
      let cachedCamera: NearPlaneCamera | null = null

      /**
       * Pull printed cut-outs toward the camera so they win the depth test.
       *
       * A decal authored flush with the cloth gives the GPU two surfaces at
       * near-identical depth; the winner changes per pixel and per frame, and the
       * artwork shatters. Measured 2026-08-27 on `p001`, whose decals sit
       * **0.001 mm** off the cloth: without this the chevrons break into fragments
       * and "NEVER LOOK BACK" fills with holes. On `n001`, at **0.169 mm**, it
       * changes nothing — the control that makes that measurement mean something.
       * glTF 2.0 cannot express a polygon offset, and the only file-side lever is
       * moving decal geometry, which tore multi-panel prints open along their seams.
       *
       * ⚠️ CALLED ON EVERY COLOURWAY, NOT ONLY ON LOAD — the load-time-only version
       * shipped on 2026-08-27 and reached 6 of 26 decals on the live garment.
       * model-viewer builds only the arriving variant's materials; everything
       * reachable solely through `KHR_materials_variants` is a lazy stub whose
       * backing three.js material does not exist yet, so four of five colourways
       * kept flickering. Verified in a browser, not reasoned about: 11/11 biased on
       * load, then 16/16, 21/21, 26/26 as each colourway was visited.
       */
      const biasDecals = () => {
        const materials = (el as ModelViewerEl).model?.materials
        if (!materials) return
        // EVERY three.js material behind each wrapper, not the first (audit DV-01): a
        // colourway switch draws another entry of the same set, and the bib drew 0 of 5.
        const result = applyDecalDepthBias(materials, (m) => correlatedThreeMaterials(m))
        if (result.changed > 0) askForFrame(materials)
        // `pending` is the normal case — those materials belong to colourways the
        // visitor has not opened, and the next `variant-applied` catches them. Only
        // a LOADED material with no backing means the internal symbol has gone, and
        // that failure is otherwise completely silent. Reported, never `pending`,
        // because `variant-missing` already proved what burying signal costs.
        if (result.unreachable > 0) {
          diagnostic('decal-bias-unreachable', {
            product: product.productCode,
            unreachable: String(result.unreachable),
            biased: String(result.biased.length),
          })
        }
      }

      /**
       * Give the depth buffer enough precision at the garment that CLO's 0.100 mm
       * graphic offset survives being zoomed out. model-viewer pins `near` at
       * 0.00436 m, which leaves a 1.5x margin at full zoom-out and 5.1x zoomed in —
       * and the owner's report was exactly that asymmetry: "spots blink on and off,
       * but only zoomed out; zoomed in it seems perfect". See camera-near-plane.ts.
       *
       * Once per load, not per colourway: the override reads the orbit radius on
       * every access, so it follows the camera without being reinstalled.
       */
      const clampNearPlane = () => {
        const mv = el as ModelViewerEl
        const dims = mv.getDimensions?.()
        if (!dims) return
        const camera = internalCamera(mv)
        cachedCamera = camera
        const ok = installAdaptiveNearPlane(
          camera,
          () => mv.getCameraOrbit?.().radius ?? 0,
          boundingRadius(dims),
        )
        // Silence here would mean the flicker quietly returning on a model-viewer
        // upgrade, which is the failure shape this repo keeps paying for.
        if (!ok) diagnostic('near-plane-unavailable', { product: product.productCode })
      }

      const onLoad = () => {
        pendingCameraGoalRef.current = {}
        anchoredHomeTargetRef.current = null
        if (parseCameraTarget(cameraTargetRef.current) === null) {
          const resolvedTarget = (el as ModelViewerEl).getCameraTarget?.()
          if (
            resolvedTarget &&
            Number.isFinite(resolvedTarget.x) &&
            Number.isFinite(resolvedTarget.y) &&
            Number.isFinite(resolvedTarget.z)
          ) {
            anchoredHomeTargetRef.current = {
              x: resolvedTarget.x,
              y: resolvedTarget.y,
              z: resolvedTarget.z,
            }
          }
        }
        dispatchPhase({ type: 'loaded' })
        clampNearPlane()
        biasDecals()
        // PROPERTY first, attribute second. React sets `src` on a custom element
        // as a property and never reflects it to an attribute — confirmed on the
        // live element, whose attribute list carries camera-orbit, tone-mapping
        // and a dozen others and no `src` at all. So `getAttribute('src')` was
        // always null and this dedup key was always the empty string.
        //
        // WHAT THIS FIXES, measured: `model_loaded` deduped against a constant,
        // so it could only ever fire once per page however many models loaded.
        //
        // WHAT IT DOES NOT FIX, also measured: the `onError` branch below still
        // never sees a truthy `loadedSrcRef`, so VARIANT_NOTICE is unreachable
        // FROM THERE and a mid-swap failure tears the stage down to the poster.
        //
        // ⚠️ ANSWERED 2026-08-14 — nothing is broken, and the question above was
        // asking about a path the visitor does not take. VARIANT_NOTICE has two
        // producers, and only one of them is this branch. The one that actually
        // fires is the variant effect below, which sets it when the requested
        // variantId is absent from `availableVariants` — that is the real
        // "colourway missing from the GLB" case, it works, and it is the path an
        // e2e test exercises. The `onError` limb is for a mid-swap LOAD failure,
        // which only separate-GLB mode can reach; N001 is single-GLB with KHR
        // material variants, where a colour change rebinds materials and issues
        // no new request, so no error can arrive mid-swap to observe.
        //
        // Keep the branch: it is correct for the mode that can reach it. The
        // earlier e2e test failed because it was written against single-GLB mode,
        // where the state it asserts is unreachable by construction.
        const src = (el as unknown as { src?: string }).src ?? el.getAttribute('src') ?? ''
        if (loadedSrcRef.current !== src) {
          loadedSrcRef.current = src
          /*
           * ⚠️ THE DURATION IS THE POINT, AND IT USED TO BE DISCARDED. This event
           * carried only the product code, so the question the business actually
           * has — "how long does a buyer wait after scanning a tag?" — could not be
           * answered from the data, despite the browser computing it on every load
           * to draw the progress bar.
           *
           * Measured from the start of OUR fetch, not from navigation: that is the
           * span the visitor spends looking at a blurred photo, and it is the one
           * this page can act on. Navigation-relative timing is what Core Web
           * Vitals is for.
           *
           * Rounded to 10ms and sent as a string because `track` takes
           * Record<string, string> — sub-10ms precision would be false anyway, since
           * the sample is one visitor on one connection.
           *
           * `bytes` rides along because a duration without a size is uninterpretable
           * across an 1.8-7.8 MB catalogue: 4s means something very different for
           * the 1.8 MB pullover than for the 7.8 MB bib.
           */
          const startedAt = downloadStartedAtRef.current
          const loadedBytes = downloadTotalRef.current || downloadLoadedRef.current
          track('model_loaded', {
            product: product.productCode,
            ...(startedAt !== null
              ? { durationMs: String(Math.round((performance.now() - startedAt) / 10) * 10) }
              : {}),
            ...(loadedBytes > 0 ? { bytes: String(loadedBytes) } : {}),
          })
        }
      }
      const onError = (event: Event) => {
        // model-viewer routes THREE different failures through one `error` event
        // and distinguishes them only by `detail.type` (see model-viewer-base.js,
        // which dispatches `{ type: 'webglcontextlost' }` for a lost context).
        // Treating them alike meant a lost GPU context — the model had loaded,
        // so `loadedSrcRef` was set — took the variant-swap branch: a notice
        // saying "this colourway is temporarily unavailable" over a canvas that
        // would never paint again. Wrong message, and the garment stayed gone.
        const type = (event as CustomEvent<{ type?: string }>).detail?.type

        if (type === 'webglcontextlost') {
          // The most likely way the 3D dies in front of a real buyer. iOS Safari
          // caps canvas memory at 256 MB and drops the context on the way past
          // it, and iOS 18.2-18.4 lose contexts in cases 17.x did not — and a QR
          // code on a garment tag is scanned with a phone camera, which opens
          // iOS Safari. The live model decodes to ~72 MB of vertex and index
          // data before textures.
          //
          // Fall back to the poster: still a garment, still the specs, still the
          // contact buttons — rather than a grey rectangle.
          // Reset modelLoaded too. Without this, `loading` (below) evaluates
          // false — it reads `!fallback && …` — so the persistent live region
          // fell through to its `modelLoaded ?` branch and announced "Showing …
          // Drag to rotate, use scroll or pinch to zoom" over a static poster.
          // The sighted visitor sees a photograph; the screen-reader user was
          // invited to interact with a model that no longer exists. Found
          // 2026-08-14. The model is genuinely gone here, so the flag saying it
          // is loaded was simply wrong.
          cachedCamera = null
          resetModelLoadState()
          dispatchPhase({ type: 'context-lost' })
          diagnostic('webgl-context-lost', { product: product.productCode })
          // …and back to the model when the GPU returns the context (audit VWR-05, 29 Nov 2026):
          // until then the picture stayed until a reload. The watch is on model-viewer's shared
          // canvas, which outlives this element (lib/contextRestore.ts).
          stopRestoreWatchRef.current?.()
          stopRestoreWatchRef.current = watchContextRestore(el, () => {
            stopRestoreWatchRef.current = null
            diagnostic('webgl-context-restored', { product: product.productCode })
            resetModelLoadState()
            dispatchPhase({ type: 'context-restored' })
          })
          // Silence here would hide a model-viewer upgrade that moved the renderer.
          if (!stopRestoreWatchRef.current) {
            diagnostic('context-restore-unwatchable', { product: product.productCode })
          }
          return
        }

        cachedGlbRef.current = null
        if (!loadedSrcRef.current) {
          dispatchPhase({ type: 'load-failed', reason: 'load-failed' })
        } else {
          dispatchPhase({ type: 'loaded' })
          setNotice(words().variantNotice)
        }
        diagnostic('model-load-error', {
          product: product.productCode,
          reason: type ?? 'unknown',
        })
      }
      const onCameraChange = (event: Event) => {
        const detail = (event as CustomEvent<{ source?: string }>).detail
        if (detail?.source === 'user-interaction') {
          pendingCameraGoalRef.current = {}
          if (loadedSrcRef.current) {
            setActiveView(null)
            // They have found it. `user-interaction` is model-viewer's own word for
            // "a human did this", so the programmatic sweep below cannot dismiss
            // its own cue by firing this handler. Gated on `loadedSrcRef.current`
            // so drags over the blurred placeholder (`pointer-events: none`) while
            // `<model-viewer>` is mounted pre-load cannot dismiss the cue early.
            dismissCue()
          }
        }
        // Retune the pan for the new zoom level — see src/lib/adaptive-pan.ts.
        //
        // ⚠️ HERE AND NOT ON `pointerdown`. model-viewer reads `panSensitivity`
        // once per gesture, inside `initializePan()`, which runs in ITS OWN
        // pointerdown handler — registered when the element connected, so before
        // any listener we add. A value written from our pointerdown would land one
        // gesture late, which is worse than not adapting at all: the sensitivity
        // would always belong to the previous zoom level.
        //
        // ⚠️ NOT gated on `user-interaction`. A FRONT/BACK/SIDE press also changes
        // the field of view, and the next two-finger gesture after one must not
        // inherit the sensitivity from wherever the visitor had zoomed to before.
        applyAdaptivePan(mvRef.current, panSensRef)
        // Rebuild the projection matrix when the orbit radius changes so radius-only
        // moves (such as `resetRadius()` after a two-finger release or programmatic view
        // jumps) re-read the adaptive `near` getter instead of projecting with a stale
        // near plane, without rescanning symbols on every `camera-change`.
        refreshAdaptiveNearPlane(cachedCamera)
        const fov = pendingCameraGoalRef.current.fovDeg ?? mvRef.current?.getFieldOfView?.()
        if (typeof fov === 'number') {
          if (fov > maxFovDegRef.current) {
            maxFovDegRef.current = fov
          }
          const nextBounds = fieldOfViewBounds(fov, {
            minDeg: parseFieldOfViewDeg(MIN_FIELD_OF_VIEW, 1),
            maxDeg: maxFovDegRef.current,
          })
          setZoomBounds((prev) =>
            prev.canZoomIn === nextBounds.canZoomIn && prev.canZoomOut === nextBounds.canZoomOut
              ? prev
              : nextBounds,
          )
        }
        const orbit = mvRef.current?.getCameraOrbit?.()
        if (orbit) {
          const nextRotate = orbitPolarBounds(orbit.phi)
          setRotateBounds((prev) =>
            prev.canRotateUp === nextRotate.canRotateUp &&
            prev.canRotateDown === nextRotate.canRotateDown
              ? prev
              : nextRotate,
          )
          const target = mvRef.current?.getCameraTarget?.()
          if (target) {
            const baseTarget = parseCameraTarget(cameraTargetRef.current) ?? target
            const nextPan = cameraTargetBounds(target, { thetaRad: orbit.theta, baseTarget })
            setPanBounds((prev) =>
              prev.canPanLeft === nextPan.canPanLeft &&
              prev.canPanRight === nextPan.canPanRight &&
              prev.canPanUp === nextPan.canPanUp &&
              prev.canPanDown === nextPan.canPanDown
                ? prev
                : nextPan,
            )
          }
        }
      }
      // The model loaded fine and THEN the GPU took the context away. Distinct
      // from `error`, which is a load failure, and previously unhandled: the
      // element stayed mounted over a canvas that would never paint again, so
      // the buyer got a grey rectangle where the garment had been.
      //
      // This is the most likely way the 3D dies in front of a real buyer. iOS
      // Safari caps canvas memory at 256 MB and drops the context on the way
      // past it, and iOS 18.2-18.4 lose contexts outright in cases 17.x did not
      // — and a QR code on a garment tag is scanned with a phone camera, which
      // opens iOS Safari. The live model decodes to ~72 MB of vertex and index
      // data before textures.
      //
      // Falling back to the poster keeps the page honest: still a garment, still
      // the specs, still the contact buttons.
      /**
       * The only honest way to know this page is struggling on a phone.
       *
       * model-viewer degrades its own render resolution under load, but it does
       * so REACTIVELY and silently: `Renderer.js` walks `SCALE_STEPS`
       * ([1, .79, .62, .5, .4, .31, .25]) whenever `avgFrameDuration` crosses a
       * threshold, stopping at `DEFAULT_LAST_STEP` (3) = 0.5x unless
       * `minimumRenderScale` says otherwise. So a janky visit and a smooth one
       * produce the same logs, and "the mobile version feels laggy" — reported
       * by the owner 2026-08-19 — had no number attached to it anywhere.
       *
       * `render-scale` carries model-viewer's own verdict, including a `reason`
       * string it sets to 'GPU throttling' when the step moved because frames
       * were slow. Report only when it is NOT 1: a full-resolution render is
       * the expected case and logging it every resize would bury the signal,
       * which is the mistake `variant-missing` already made once.
       */
      const onRenderScale = (event: Event) => {
        const d = (
          event as CustomEvent<{
            renderedDpr?: number
            reportedDpr?: number
            minimumDpr?: number
            reason?: string
          }>
        ).detail
        if (!d || d.reason === '') return
        // `diagnostic` takes Record<string, string> — telemetry.ts reads the
        // detail as strings, so the numbers are formatted here rather than
        // widening that contract for one caller.
        diagnostic('render-scale-degraded', {
          product: product.productCode,
          renderedDpr: String(d.renderedDpr ?? ''),
          reportedDpr: String(d.reportedDpr ?? ''),
          minimumDpr: String(d.minimumDpr ?? ''),
          reason: d.reason ?? 'unknown',
        })
      }

      el.addEventListener('load', onLoad)
      // Fires AFTER `await model[$switchVariant](name)` resolves — i.e. after the
      // newly-active colourway's materials exist and can finally be biased.
      el.addEventListener('variant-applied', biasDecals)
      el.addEventListener('error', onError)
      el.addEventListener('camera-change', onCameraChange)
      el.addEventListener('render-scale', onRenderScale)

      // React 19 supports returning a cleanup from a ref callback, and this is
      // the only removal path there is: the `if (!el) return` above is exactly
      // the null call React makes on detach, so nothing was ever unbound.
      //
      // Verified 2026-08-14 that it is LATENT rather than live — `productCode`
      // cannot change while <Stage> stays mounted, because the only history
      // entries this document pushes are same-product colourway changes and
      // every catalogue link is external. One line removes the need for that
      // four-step argument to keep being true.
      return () => {
        cachedCamera = null
        el.removeEventListener('load', onLoad)
        el.removeEventListener('variant-applied', biasDecals)
        el.removeEventListener('error', onError)
        el.removeEventListener('camera-change', onCameraChange)
        el.removeEventListener('render-scale', onRenderScale)
      }
    },
    // `dismissCue` and `resetModelLoadState` are `useCallback([])`, so they are stable and
    // cannot re-run this ref callback — which would detach and reattach every model event listener.
    [product.productCode, separateMode, dismissCue, resetModelLoadState],
  )

  // Keep the pending variant in sync if the visitor switches colourway while the
  // GLB is still downloading. `attachRef` only writes `firstVariantRef.current` on
  // mount, so without this the initial variant flashes for 13-22 ms after `load`.
  useEffect(() => {
    if (!separateMode && !modelLoaded && mvRef.current) {
      mvRef.current.variantName = displayed.variantId
    }
  }, [displayed.variantId, modelLoaded, separateMode])

  // Apply the colourway currently being displayed — the hovered one if there is
  // one, otherwise the selected one.
  useEffect(() => {
    const mv = mvRef.current
    if (!mv || !modelLoaded) return
    if (separateMode) return // handled via src/poster attributes below
    const available = mv.availableVariants ?? []
    // A change of choice, not a hover: the full dye.
    const chosen = committedRef.current !== null && committedRef.current !== selected.slug
    committedRef.current = selected.slug
    if (available.includes(displayed.variantId)) {
      /*
       * The new colour soaks in from its dot like dye (owner, 2026-10-26: one dye everywhere a garment
       * changes colour, packages/shared/src/dyePlayer.ts; MO2's 200ms cross-fade from 2026-10-04 until
       * then). The old colour's frame is copied over the garment and erased from the dot, the full dye
       * for a pick and the short one for a hover's preview. Not the first colour a page applies
       * (nothing was showing to change from), not under reduced motion (the change is instant, as it
       * was), and not while the HD picture covers the model (`data-hd`).
       *
       * ⚠️ THE NEW COLOUR GOES ON ONE FRAME AFTER THE DYE'S FIRST FRAME. Its first render is the
       * heaviest frame model-viewer draws (121-131 ms of main thread on the live garment, the
       * viewer-model-viewer rule), and drawn with the dye's first opening it held a pick's first
       * change back (website №03, measured 2026-10-26: 160-178 ms against 74-86 ms this way).
       *
       * ⚠️ A HOVER'S DYE CARRIES ON WHEN THAT COLOUR IS THEN CLICKED (whole-branch review, 2026-10-26).
       * The click re-runs this effect for the colour already going on, and cutting the hover's dye
       * there snapped the garment for every mouse user who pointed before clicking. And a different
       * colour mid-dye starts from what is on screen (the player's takeover), never from a cleared
       * garment.
       *
       * ⚠️ AND THE FRONT WAITS AT THE DOT UNTIL model-viewer HAS DRAWN THE NEW COLOUR (`gate`, the
       * same review): until then the dye opened over the old cloth, which on a heavy garment could
       * sweep the whole picture and then snap. MO2 waited for `variant-applied` the same way.
       */
      const target = displayed.variantId
      const current = dyeRunRef.current
      if (current?.target === target) {
        appliedVariantRef.current = target
        setNotice(null)
        return
      }
      const switchId = ++variantSwitchIdRef.current
      // Superseding an in-flight colourway switch: detach its pending `variant-applied` listener
      // immediately so an intermediate event cannot resolve or leak.
      current?.stopApplied()
      const layer = dyeRef.current
      const canPlayDye =
        Boolean(layer) &&
        appliedVariantRef.current !== null &&
        mv.variantName !== target &&
        !reduceMotion &&
        !canvasRef.current?.hasAttribute('data-hd')
      let old: HTMLCanvasElement | null = null
      if (canPlayDye) {
        old = document.createElement('canvas')
        if (!copyModelFrame(mv, old)) old = null
      }
      let mine: { run: DyeRun; target: string; stopApplied: () => void } | null = null
      if (layer && old) {
        let stopApplied = () => {}
        const applied = new Promise<void>((done) => {
          const onVariantApplied = () => {
            if (mv.variantName !== target) return
            stopApplied()
            done()
          }
          stopApplied = () => {
            mv.removeEventListener('variant-applied', onVariantApplied)
          }
          mv.addEventListener('variant-applied', onVariantApplied)
        })
        const run = playDye({
          layer,
          old,
          point: dotIn(layer, displayed.slug),
          swatch: displayed.hexSwatch || null,
          kind: chosen ? 'full' : 'short',
          timing: readDyeTiming((token) => getComputedStyle(layer).getPropertyValue(token)),
          gate: { until: applied, at: DYE_GATE },
        })
        mine = { run, target, stopApplied }
      }
      if (!mine) current?.run.cancel()
      appliedVariantRef.current = target
      dyeRunRef.current = mine
      if (mine) {
        const active = mine
        let appliedTarget = false
        let rafId: number | null = null
        const applyTarget = () => {
          if (appliedTarget) return
          if (variantSwitchIdRef.current !== switchId || mvRef.current !== mv) return
          appliedTarget = true
          mv.variantName = target
        }
        // Applied only while this is still the newest colour: a newer one applies its own.
        // Decoupled from `dyeRunRef.current === active` because `finished` can resolve before the
        // next animation frame (synchronous bailout, tab hidden, or early tick completion).
        active.run.firstFrame.then(() => {
          if (appliedTarget || variantSwitchIdRef.current !== switchId) return
          rafId = requestAnimationFrame(() => {
            rafId = null
            applyTarget()
          })
        })
        active.run.finished.finally(() => {
          if (rafId !== null) {
            cancelAnimationFrame(rafId)
            rafId = null
          }
          active.stopApplied()
          if (dyeRunRef.current === active) dyeRunRef.current = null
          applyTarget()
        })
      } else {
        mv.variantName = target
      }
      setNotice(null)
    } else {
      // Keep the current model visible; never a blank stage.
      setNotice(words().variantNotice)
      // Only report a variant the visitor actually CHOSE. A hover that finds no
      // variant is a no-op they never see, and logging it would bury the real
      // signal — `variant-missing` is one of the two diagnostics that had
      // collected six weeks of unread rows.
      if (displayed.slug === selected.slug) {
        diagnostic('variant-missing', {
          product: product.productCode,
          variant: displayed.variantId,
          available: available.join(','),
        })
      }
    }
  }, [
    modelLoaded,
    displayed.variantId,
    displayed.slug,
    displayed.hexSwatch,
    selected.slug,
    separateMode,
    product.productCode,
    reduceMotion,
  ])

  // Tell the parent when a variant swap would actually be visible, so the tabs
  // can choose between previewing on the garment and showing a thumbnail.
  const variantSwapReady = modelLoaded && !fallback && !separateMode
  useEffect(() => {
    onModelReadyChange?.(variantSwapReady)
  }, [variantSwapReady, onModelReadyChange])

  /**
   * Fetch the GLB ourselves so the readout can show real megabytes and a real
   * time remaining.
   *
   * One counted loader owns all network attempts. Temporary failures retry within its
   * budget; permanent failures show the picture. There is no uncounted second fetch.
   */
  useEffect(() => {
    // `canRender3D()`, NOT `libReady`. The model download used to wait for the
    // model-viewer module to finish downloading and parsing first, serialising
    // two independent transfers on the connection that matters least — a phone
    // on 4G, where the model is already ~23s.
    //
    // ⚠️ TWO TRAPS HERE, BOTH OF WHICH SHIP GREEN.
    // (1) `libReady` was silently doing double duty as the Save-Data / no-WebGL
    //     guard: the effect above returns early WITHOUT importing the module in
    //     those cases, so libReady never became true and this effect never ran.
    //     Removing it without calling canRender3D() would start a 1.9-8.2 MB download
    //     on a connection that explicitly asked us not to.
    // (2) `libReady` must leave the dependency array in the SAME edit. Left in,
    //     the effect re-runs when it flips and the file downloads twice.
    // (3) `forCrawler` too, not only `fallback`: on the first render both effects run before the
    //     effect above has moved the phase to the poster, so `fallback` is still false and a
    //     robot would start the very download it is meant to skip (2026-10-23).
    if (!glbUrl || fallback || forCrawler || !canRender3D()) return
    let cancelled = false
    let objectUrl: string | null = null
    const controller = new AbortController()

    const cached = cachedGlbRef.current
    if (cached && cached.url === glbUrl) {
      downloadStartedAtRef.current = performance.now()
      downloadTotalRef.current = cached.blob.size
      downloadLoadedRef.current = cached.blob.size
      progressStore.update({
        bytesLoaded: cached.blob.size,
        bytesTotal: cached.blob.size,
        rate: null,
      })
      objectUrl = URL.createObjectURL(cached.blob)
      setResolvedSrc(objectUrl)
      return () => {
        cancelled = true
        controller.abort()
        if (objectUrl) URL.revokeObjectURL(objectUrl)
      }
    }

    downloadTotalRef.current = 0
    downloadLoadedRef.current = 0
    progressStore.update({ bytesLoaded: 0, bytesTotal: 0, rate: null })
    setResolvedSrc(null)

    // Instantaneous rate between samples, exponentially smoothed. The running
    // average would also be smooth but reacts too slowly to a network that drops
    // mid-download, leaving the countdown confidently wrong for many seconds.
    let smoothed: number | null = null
    let lastAt = performance.now()
    let lastLoaded = 0
    let latestLoaded = 0
    let latestTotal = 0
    let committedLoaded = 0
    let committedTotal = 0

    // The download itself, started once the colour's picture is in (below). The clock starts
    // with it, so `model_loaded` still times OUR fetch, as it always has.
    const startDownload = () => {
      lastAt = performance.now()
      downloadStartedAtRef.current = lastAt
      downloadWithRetries(glbUrl, {
        signal: controller.signal,
        expectedBytes: glbBytes,
        // Match the 10 Hz throughput rate window so chunk bursts do not re-render subscribers per packet.
        progressIntervalMs: 100,
        onProgress: ({ loaded, total }) => {
          if (cancelled) return
          latestLoaded = loaded
          latestTotal = total
          downloadLoadedRef.current = loaded
          downloadTotalRef.current = total
          const now = performance.now()
          const seconds = (now - lastAt) / 1000
          // Sample no faster than ~10 Hz: below that the deltas are dominated by
          // chunk boundaries rather than throughput, and committing every chunk
          // redraws GarmentSeam synchronously while model-viewer parses concurrently.
          const rateTick = seconds >= 0.1
          if (rateTick) {
            smoothed = smoothRate(smoothed, (loaded - lastLoaded) / seconds)
            lastAt = now
            lastLoaded = loaded
          }
          const isFirstByte = loaded > 0 && committedLoaded === 0
          const isComplete = total > 0 && loaded >= total
          if (isFirstByte || rateTick || isComplete) {
            progressStore.update({
              bytesLoaded: loaded,
              bytesTotal: total,
              ...(rateTick ? { rate: smoothed } : {}),
            })
            committedLoaded = loaded
            committedTotal = total
          }
        },
        onAttempt: (attempt) => {
          if (cancelled) return
          if (attempt === 1) {
            progressStore.update({ downloadAttempt: attempt })
            return
          }
          // A retry starts from byte 0, so the readout must too — otherwise it would
          // hold the dead attempt's count, and the rate would be computed across the
          // 12 s of silence and promise a countdown nobody could meet.
          downloadLoadedRef.current = 0
          downloadTotalRef.current = 0
          progressStore.update({
            downloadAttempt: attempt,
            bytesLoaded: 0,
            bytesTotal: 0,
            rate: null,
          })
          smoothed = null
          lastAt = performance.now()
          lastLoaded = 0
          latestLoaded = 0
          latestTotal = 0
          committedLoaded = 0
          committedTotal = 0
        },
        onFailure: (attempt, error) => {
          diagnostic('model-download-failed', {
            product: product.productCode,
            reason: `${fetchFailureReason(error)}; attempt ${attempt} of ${MAX_ATTEMPTS}`,
          })
        },
        onStall: (attempt, bytes) => {
          // Every stall, not only the last: a stall that a retry cured is the early
          // warning, and on 2026-09-24 no signal of any kind reached us before a
          // person noticed the garments were stuck.
          // In `reason`, because telemetry.ts forwards only kind/product/variant and one
          // message field — separate `attempt`/`bytes` keys were silently dropped, and
          // "a retry cured it" could not be told apart from "gave up".
          diagnostic('model-download-stalled', {
            product: product.productCode,
            reason: `attempt ${attempt} of ${MAX_ATTEMPTS}, ${bytes} bytes`,
          })
        },
      })
        .then((blob) => {
          if (cancelled) return
          if (latestLoaded !== committedLoaded || latestTotal !== committedTotal) {
            progressStore.update({ bytesLoaded: latestLoaded, bytesTotal: latestTotal })
            committedLoaded = latestLoaded
            committedTotal = latestTotal
          }
          cachedGlbRef.current = { url: glbUrl, blob }
          objectUrl = URL.createObjectURL(blob)
          setResolvedSrc(objectUrl)
        })
        .catch((error: unknown) => {
          if (cancelled) return
          // ⚠️ NOT the plain-URL fallback below. <model-viewer> would fetch the same
          // file over the same route and stall the same way, with no readout at all —
          // the exact screen this replaces. The visitor gets STALL_NOTICE and
          // TRY 3D AGAIN instead.
          if (error instanceof DownloadStalledError) {
            dispatchPhase({ type: 'load-failed', reason: 'stalled' })
            return
          }
          // All network attempts belong to the counted loader. A second direct loader
          // would repeat permanent failures and bypass both the budget and the watchdog.
          // Captive portals return `200 text/html` (`html page`): no auto-retry, but once the
          // visitor signs in to Wi-Fi, TRY 3D AGAIN recovers without reloading the page.
          const failureReason = fetchFailureReason(error)
          dispatchPhase({
            type: 'load-failed',
            reason:
              error instanceof TypeError ||
              failureReason === 'html page' ||
              failureReason === 'empty body' ||
              failureReason === 'truncated body' ||
              /^http (408|429|500|502|503|504)$/.test(failureReason)
                ? 'connection-failed'
                : 'load-failed',
          })
        })
    }

    // ⚠️ THE PICTURE FIRST (polish F13): the download waits until the colour's picture is in,
    // at most PICTURE_HEAD_START_MAX_MS. Asked for together, the ~4 MB model held the picture
    // back to about 12 s at 1.6 Mbit/s (lib/pictureFirst.ts has the measurements).
    void pictureHeadStart(placeholderRef.current, controller.signal).then(() => {
      if (!cancelled) startDownload()
    })

    return () => {
      cancelled = true
      controller.abort()
      // Releases the megabytes the blob is holding (~27 MB when written; 1.8-7.8 MB
      // measured across every live GLB on 2026-09-04). Without this a visitor moving
      // between colourways in separate-GLB mode accumulates a copy per swap.
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [glbUrl, glbBytes, fallback, forCrawler, product.productCode, progressStore])
  // Bound the `preparing` decode phase so a hung decoder or stalled `/meshopt_decoder.js`
  // cannot freeze the stage indefinitely. Paused while the tab is hidden, matching
  // `fetchWithProgress.ts`, so backgrounding the tab never cuts off a healthy decode.
  useEffect(() => {
    if (!(libReady && resolvedSrc !== null && !modelLoaded && !fallback)) return
    let remainingMs = DECODE_TIMEOUT_MS
    let armedAt: number | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
    const pause = () => {
      if (timer !== undefined) {
        clearTimeout(timer)
        timer = undefined
      }
      if (armedAt !== null) {
        remainingMs = Math.max(0, remainingMs - (Date.now() - armedAt))
        armedAt = null
      }
    }
    const arm = () => {
      if (hidden()) return
      if (timer !== undefined) clearTimeout(timer)
      armedAt = Date.now()
      timer = setTimeout(() => {
        timer = undefined
        armedAt = null
        cachedGlbRef.current = null
        resetModelLoadState()
        diagnostic('model-decode-timeout', {
          product: product.productCode,
          reason: 'preparing-timeout',
        })
        dispatchPhase({ type: 'load-failed', reason: 'connection-failed' })
      }, remainingMs)
    }
    const onVisibility = () => (hidden() ? pause() : arm())
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility)
    }
    arm()
    return () => {
      clearTimeout(timer)
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility)
      }
    }
  }, [libReady, resolvedSrc, modelLoaded, fallback, product.productCode, resetModelLoadState])

  const maxFovDeg = parseFieldOfViewDeg(product.camera.defaultFieldOfView, 45)
  const maxFovDegRef = useRef(maxFovDeg)
  const lastDefaultFovRef = useRef(maxFovDeg)
  if (lastDefaultFovRef.current !== maxFovDeg) {
    lastDefaultFovRef.current = maxFovDeg
    maxFovDegRef.current = maxFovDeg
  }
  const [moveOpen, setMoveOpen] = useState(false)
  const [zoomBounds, setZoomBounds] = useState({ canZoomIn: true, canZoomOut: false })
  const [rotateBounds, setRotateBounds] = useState({ canRotateUp: true, canRotateDown: true })
  const [panBounds, setPanBounds] = useState({
    canPanLeft: true,
    canPanRight: true,
    canPanUp: true,
    canPanDown: true,
  })

  const applyView = (view: CameraView) => {
    const mv = mvRef.current
    if (!mv) return
    pendingCameraGoalRef.current = {}
    anchoredHomeTargetRef.current = null
    const orbit =
      view === 'front'
        ? product.camera.frontCameraOrbit
        : view === 'back'
          ? product.camera.backCameraOrbit
          : product.camera.sideCameraOrbit
    mv.cameraOrbit = orbit
    mv.cameraTarget = product.camera.cameraTarget
    mv.fieldOfView = product.camera.defaultFieldOfView
    if (prefersReducedMotion()) mv.jumpCameraToGoal?.()
    setActiveView(view)
    setZoomBounds({ canZoomIn: true, canZoomOut: false })
    setRotateBounds(orbitPolarBounds((parseCameraOrbit(orbit).phiDeg * Math.PI) / 180))
    setPanBounds({ canPanLeft: true, canPanRight: true, canPanUp: true, canPanDown: true })
    // A FRONT/BACK/SIDE press is interaction too, and it does NOT come through
    // `camera-change` as `user-interaction` — that source is model-viewer's word
    // for a drag or a wheel. Without this the cue would still appear over a
    // visitor who has just used the controls.
    dismissCue()
    track(`camera_${view}_selected`)
  }

  const stepZoom = (direction: ZoomDirection) => {
    const mv = mvRef.current
    if (!mv) return
    const minDeg = parseFieldOfViewDeg(MIN_FIELD_OF_VIEW, 1)
    const current =
      pendingCameraGoalRef.current.fovDeg ?? mv.getFieldOfView?.() ?? maxFovDegRef.current
    if (current > maxFovDegRef.current) {
      maxFovDegRef.current = current
    }
    const next = stepFieldOfView(current, direction, { minDeg, maxDeg: maxFovDegRef.current })
    pendingCameraGoalRef.current.fovDeg = next.fovDeg
    mv.fieldOfView = next.fieldOfView
    if (prefersReducedMotion()) mv.jumpCameraToGoal?.()
    setActiveView(null)
    setZoomBounds({ canZoomIn: !next.atMin, canZoomOut: !next.atMax })
    announceAction(direction === 'in' ? words().announceZoomedIn : words().announceZoomedOut)
    dismissCue()
  }

  const stepRotate = (direction: StepDirection) => {
    const mv = mvRef.current
    const current = pendingCameraGoalRef.current.orbit ?? mv?.getCameraOrbit?.()
    if (!mv || !current) return
    const deltaTheta =
      direction === 'left'
        ? -DEFAULT_ORBIT_STEP_DEG
        : direction === 'right'
          ? DEFAULT_ORBIT_STEP_DEG
          : 0
    const deltaPhi =
      direction === 'up'
        ? -DEFAULT_ORBIT_STEP_DEG
        : direction === 'down'
          ? DEFAULT_ORBIT_STEP_DEG
          : 0
    const next = stepCameraOrbit(current, deltaTheta, deltaPhi)
    pendingCameraGoalRef.current.orbit = {
      theta: next.theta,
      phi: next.phi,
      radius: next.radius,
    }
    mv.cameraOrbit = next.orbit
    if (prefersReducedMotion()) mv.jumpCameraToGoal?.()
    setActiveView(null)
    const w = words()
    const rotateAnnouncements: Record<StepDirection, string> = {
      up: w.announceRotatedUp,
      down: w.announceRotatedDown,
      left: w.announceRotatedLeft,
      right: w.announceRotatedRight,
    }
    announceAction(rotateAnnouncements[direction])
    // #877: at a polar limit the limit message replaces the step message (the announcer keeps
    // only the last message of a frame).
    const nextBounds = orbitPolarBounds(next.phi)
    setRotateBounds(nextBounds)
    if (
      next.clampedPhi ||
      (direction === 'up' && !nextBounds.canRotateUp) ||
      (direction === 'down' && !nextBounds.canRotateDown)
    ) {
      announceAction(direction === 'up' ? w.announceRotateTopLimit : w.announceRotateBottomLimit)
    }
    dismissCue()
  }

  const stepPan = (direction: StepDirection) => {
    const mv = mvRef.current
    const orbit = pendingCameraGoalRef.current.orbit ?? mv?.getCameraOrbit?.()
    const currentTarget = pendingCameraGoalRef.current.target ?? mv?.getCameraTarget?.()
    if (!mv || !orbit || !currentTarget) return
    const configuredTarget = parseCameraTarget(product.camera.cameraTarget)
    if (!configuredTarget && !anchoredHomeTargetRef.current) {
      anchoredHomeTargetRef.current = {
        x: currentTarget.x,
        y: currentTarget.y,
        z: currentTarget.z,
      }
    }
    const baseTarget = configuredTarget ?? anchoredHomeTargetRef.current ?? currentTarget
    const fovDeg = pendingCameraGoalRef.current.fovDeg ?? mv.getFieldOfView?.() ?? maxFovDeg
    const next = stepCameraTarget(currentTarget, direction, {
      thetaRad: orbit.theta,
      fovDeg,
      radiusMeters: orbit.radius,
      baseTarget,
    })
    pendingCameraGoalRef.current.target = next.target
    mv.cameraTarget = next.cameraTarget
    if (prefersReducedMotion()) mv.jumpCameraToGoal?.()
    setActiveView(null)
    const w = words()
    const panAnnouncements: Record<StepDirection, string> = {
      up: w.announcePannedUp,
      down: w.announcePannedDown,
      left: w.announcePannedLeft,
      right: w.announcePannedRight,
    }
    announceAction(panAnnouncements[direction])
    // #877: at a pan limit the limit message replaces the step message.
    const nextBounds = cameraTargetBounds(next.target, { thetaRad: orbit.theta, baseTarget })
    setPanBounds(nextBounds)
    const directionBlocked =
      (direction === 'left' && !nextBounds.canPanLeft) ||
      (direction === 'right' && !nextBounds.canPanRight) ||
      (direction === 'up' && !nextBounds.canPanUp) ||
      (direction === 'down' && !nextBounds.canPanDown)
    if (next.clamped || directionBlocked) {
      announceAction(w.announcePanLimit)
    }
    dismissCue()
  }

  const resetView = () => {
    applyView('front')
    announceAction(words().announceViewReset)
  }

  /*
   * POLISH D9 (owner-approved 2026-10-03): "HD IMAGE" shows the colour's studio render IN the
   * 3D window, and the same button then reads "VIEW IN 3D". The model stays loaded underneath
   * (`visibility: hidden`, page.css), so going back is instant; FRONT / BACK / SIDE step aside,
   * because there is one picture, from the front; the colour dots switch the picture. The
   * window shows the screen-sized copy (F16), and FULL SCREEN opens the zoomable full render.
   * Not in a failure state: there the picture already IS the window (`fallbackPicture`).
   * Declared up here because the idle cue below waits while the picture is up.
   */
  const [hdShown, setHdShown] = useState(false)
  const hdPicture = selected.renderScreen ?? selected.render ?? null
  const showHd = hdShown && hdPicture !== null && !fallback

  useEffect(() => {
    if (fallback || showHd) clearActionStatus()
  }, [fallback, showHd, clearActionStatus])

  useEffect(
    () => () => {
      // The action status's own frame is cancelled by useStatusAnnouncement (#867).
      if (loadingTapTimerRef.current !== null) {
        window.clearTimeout(loadingTapTimerRef.current)
        loadingTapTimerRef.current = null
      }
    },
    [],
  )

  /**
   * Show the cue only if nobody has touched the garment for a few seconds, then
   * nudge it once.
   *
   * ⚠️ THE SWEEP IS THE SECOND HALF, NOT THE FIRST. The hint below already
   * existed and was 10px of `var(--muted)` in a corner; motion beside an
   * invisible label would have been the expensive half of the fix. Reasoning,
   * the research it came from, and the measured cost of orbiting this garment
   * are in lib/interactionCue.ts.
   *
   * ⚠️ NO MOTION UNDER `prefers-reduced-motion`, and the hint still appears. A
   * garment that turns on its own is a textbook vestibular trigger, and it is
   * the reinforcement here rather than the message — so removing it costs the
   * visitor nothing except the part they asked not to receive.
   *
   * ⚠️ AND NOTHING WHILE THE HD PICTURE IS UP (owner's choice, 2 Dec 2026). The picture hides the
   * model with `visibility: hidden`, which model-viewer does not count as off screen, so it draws
   * whatever moves: HD IMAGE pressed in the first 3 s left the sweep and its way back drawn under
   * the picture, where nobody could see them (50 frames in Chromium and WebKit, 98 at Firefox's
   * 120 Hz, measured on the e2e garment). So the pause starts again once the garment is back, and
   * the hint is seen. Still once per visit (`cueShownRef`), however often the picture opens. A
   * sweep cut short by the picture goes home at once (the cleanup), never left 14° off.
   * e2e/hd-hint-webgl.spec.ts holds all three.
   */
  useEffect(() => {
    if (fallback || !modelLoaded || swapping || showHd) return
    if (cueSpentRef.current || cueShownRef.current) return
    const home = product.camera.frontCameraOrbit
    const idle = window.setTimeout(() => {
      if (cueSpentRef.current) return
      cueShownRef.current = true
      setCueVisible(true)
      if (prefersReducedMotion()) return
      const mv = mvRef.current
      if (!mv) return
      // null when the CMS value is not the "<deg> <deg> <radius>" this expects.
      // Skipping the sweep leaves the visitor exactly where they already were;
      // guessing would aim the camera somewhere nobody calibrated.
      const turned = offsetOrbitAzimuth(home, CUE_SWEEP_DEGREES)
      if (!turned) return
      mv.cameraOrbit = turned
      returnRef.current = window.setTimeout(() => {
        returnRef.current = null
        // Only if they still have not touched it — otherwise this would drag the
        // camera back out from under someone who started exploring mid-sweep.
        if (!cueSpentRef.current && mvRef.current) mvRef.current.cameraOrbit = home
      }, CUE_RETURN_MS)
    }, CUE_IDLE_MS)
    return () => {
      window.clearTimeout(idle)
      if (returnRef.current === null) return
      // Cut short mid-sweep (the picture opened, or the model is changing): home at once, never
      // left turned and never turning where nobody sees it. One line after the other, as in
      // `applyView`: model-viewer jumps in a microtask after the update that takes in the new goal
      // (`features/controls.js`, `updated`), which the spec checks by where the camera lands.
      window.clearTimeout(returnRef.current)
      returnRef.current = null
      const mv = mvRef.current
      if (!mv || cueSpentRef.current) return
      mv.cameraOrbit = home
      mv.jumpCameraToGoal?.()
    }
  }, [fallback, modelLoaded, swapping, showHd, product.camera.frontCameraOrbit])

  /**
   * The photo appears ONLY when 3D cannot run at all.
   *
   * It used to cover the stage for the whole download, and it could not fit:
   * every poster is an opaque WebP with its background baked in at #f0efeb. On
   * the light `--bg` (#f1efea) that nearly matches but still hides the blueprint
   * grid, leaving a visible rectangle; on the dark `--bg` (#1c1f18) it is a
   * near-white slab on near-black. A fixed background cannot follow a themed
   * stage, so during loading the stage shows its own ground instead — which is
   * drawn from tokens and therefore correct in both modes by construction.
   *
   * ⚠️ THAT WAS ONLY HALF TRUE UNTIL 2026-08-17, and the owner reported the other
   * half: "remove the snapshot shown while it's loading — I still see it
   * working". This overlay had indeed been gated to `fallback` since 2026-08-05,
   * but `<model-viewer>` was still being handed the same image via its own
   * `poster` attribute, which it paints as `#default-poster`'s background until
   * the model reveals. `page.css` tried to suppress that with `--poster-color`
   * and `--progress-mask`; **both were removed in model-viewer 4.x** (verified
   * against the installed 4.3.1), so the suppression had done nothing for an
   * entire major version while looking like it did. The attribute is gone now;
   * `e2e/webgl.spec.ts` asserts the PROPERTY is null, because React never
   * reflects it to an attribute and the attribute check would pass vacuously.
   *
   * As the 3D-unavailable fallback the photo is still exactly right, and it is
   * KEPT deliberately: what the owner asked to remove is the automatic capture
   * job (it is billed) and the loading snapshot. Here the image is the only
   * garment a visitor whose device cannot run WebGL will ever see, and it now
   * comes from a photo the owner uploaded by hand, so it costs nothing to show.
   */
  // No longer gated on `libReady`: the download now starts immediately rather
  // than after the model-viewer module lands, so gating the readout on the
  // module would leave the stage blank for the first seconds of a 1.9-8.2 MB
  // transfer — the exact dead time the byte-accurate readout exists to remove.
  // `!fallback` already covers Save-Data and no-WebGL, which is what libReady
  // was standing in for here. `describeLoad` only returns `'ready'` when
  // `modelLoaded && !swapping` holds, so `loading` needs no progress state.
  const modelReady = modelLoaded && !swapping
  const loading = !fallback && !modelReady

  useEffect(() => {
    if (!loading || showHd || modelLoaded || fallback) {
      clearLoadingTapCue()
      return
    }
    const canvas = canvasRef.current
    if (!canvas) return
    const onTap = (event: Event) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('button, a, summary, input, select, textarea')) return
      triggerLoadingTapCue()
    }
    canvas.addEventListener('pointerdown', onTap)
    canvas.addEventListener('click', onTap)
    return () => {
      canvas.removeEventListener('pointerdown', onTap)
      canvas.removeEventListener('click', onTap)
    }
  }, [loading, showHd, modelLoaded, fallback, clearLoadingTapCue, triggerLoadingTapCue])
  // Written during render so WorkingBlock's unmount cleanup sees why it left on the exact commit
  // that hides it; if Stage itself unmounts while still loading, this stays 'unmount'.
  const workingExitReasonRef = useRef<WorkingBlockExitReason>('unmount')
  workingExitReasonRef.current = modelReady
    ? 'ready'
    : fallback
      ? 'fallback'
      : showHd
        ? 'hd_toggle'
        : 'unmount'

  /**
   * The colourway's photo WHILE THE MODEL DOWNLOADS (fix plan Rank 6, 2026-09-03; audits
   * LIVE-04, LIVE-06). Blurred by how much is still to come, then cross-faded into the 3D
   * on `load` and unmounted once the fade is over. See lib/placeholder.ts for the rules.
   * In a failure state the same photo is drawn sharp instead, as `fallbackPicture` below.
   */
  const placeholder = placeholderAsset(displayed, product)
  const [placeholderStage, setPlaceholderStage] = useState<'shown' | 'leaving' | 'gone'>('shown')
  useEffect(() => {
    if (!modelLoaded) {
      setPlaceholderStage('shown')
      return
    }
    const ms = placeholderLeaveMs(prefersReducedMotion())
    if (ms === 0) {
      setPlaceholderStage('gone')
      return
    }
    setPlaceholderStage('leaving')
    const timer = window.setTimeout(() => setPlaceholderStage('gone'), ms)
    return () => window.clearTimeout(timer)
  }, [modelLoaded])
  const showPlaceholder =
    placeholder !== null &&
    !fallback &&
    (loading ? placeholderStage !== 'gone' : placeholderStage === 'leaving')
  /*
   * VA-03 (visual audit, owner-approved 2026-10-01): WHEN 3D CANNOT RUN, THE COLOUR'S PICTURE.
   * From 2026-08-21 no failure state drew one, so a visitor with Data Saver on, a device without
   * WebGL, or a download that stopped got an empty grid and a sentence — measured live on
   * /products/r-afp/butter with 3D off: the picture downloaded, then never drawn. Every live
   * colourway has one now, and on this site the printed artwork IS the product. So every
   * fallback draws it, sharp and described, with the notice kept underneath; a product with no
   * picture keeps the notice alone.
   */
  /*
   * ⚠️ THE SCREEN-SIZED HD COPY STANDS IN WHEN IT EXISTS (polish D9: "if the 3D can't load, the
   * HD picture can stand in for it"), but NEVER under Save-Data: the colour's poster is ~34 KB
   * and the copy a median 175 KB (113 copies measured 2026-10-04), and a visitor who asked the
   * browser to save data gets the small one. The full render is never used here: a stalled
   * download is a failing connection, and the full render is 0.5-1.2 MB.
   */
  const fallbackPicture = fallback ? (!savesData() && selected.renderScreen) || placeholder : null
  // The picture drawn first, as the <img> below asks for it: the HD copy plain when there is no 3D
  // (`.stage__picture`), else the poster at the seam's address with CORS (`.stage__placeholder`).
  // App.tsx waits for exactly this one, so the opening screen never leaves onto an empty stage.
  const firstPictureSrc = fallback
    ? (fallbackPicture?.url ?? null)
    : placeholder
      ? posterPicture(placeholder.url).src
      : null
  const firstPictureCors = !fallback && placeholder !== null
  useEffect(() => {
    if (!onPicture || !threeDDecided) return
    if (firstPictureSrc === null) onPicture(null)
    else
      onPicture(
        firstPictureCors
          ? { src: firstPictureSrc, crossOrigin: 'anonymous' }
          : { src: firstPictureSrc },
      )
  }, [firstPictureSrc, firstPictureCors, onPicture, threeDDecided])
  // The sentence under that picture: a garment with no 3D on purpose says "coming soon"
  // (2026-10-08); a search robot's copy says nothing, since nothing failed and "not available"
  // would be indexed as the garment's words (2026-10-23); everything else says what failed.
  const failureNotice =
    phase.kind === 'poster' && phase.reason === 'crawler'
      ? null
      : comingSoon
        ? words().comingSoonNotice
        : connectionFailed
          ? words().couldNotConnect
          : stalled
            ? words().stallNotice
            : words().loadNotice

  /*
   * POLISH F14: ON PAPER THE WINDOW HOLDS THE CHOSEN COLOUR'S PICTURE, NOT THE 3D. A browser
   * prints a WebGL canvas as the last frame it drew, at the size it drew it: printed from a
   * 1440px window (Chromium, A4, 2026-10-04) the garment came out cropped and pushed to one side.
   * So page.css hides the model in print and shows this still picture instead, on paper only
   * (`display: none` on a screen). The selected colour, never the one a pointer is resting on:
   * the sheet names the selected one.
   *
   * ⚠️ WHEN IT LOADS IS THE WHOLE DESIGN. Every live garment is one 3D file holding every colour
   * (all 68 products, production D1 read 2026-10-04), so changing colour downloads no picture,
   * and this must not start doing so for a sheet almost nobody prints. Measured 2026-10-04:
   *
   *   - The poster painted while the 3D downloads: the copy is made only once that poster has
   *     arrived (`printWaits`, then `heldPosters`), and eager, so no engine waits to see it.
   *     Made while the poster was still arriving, the copy was a request of its own in 3 of 16
   *     Chromium page loads; made after, the browser hands the finished picture over (one request
   *     in 11 of 12 runs, four engines). A rare repeat costs nothing live: the media host marks
   *     pictures `max-age=604800`, so the browser answers it from its own cache. The test server
   *     marks nothing, which is how the repeats showed (`e2e/print.spec.ts` asks the page
   *     whether the copy came after the poster, which a request count cannot hold).
   *   - Any other colour: `lazy`, so a hidden picture never downloads.
   *
   * While the page prints (`usePrinting`) every case turns eager: Chrome has loaded lazy pictures
   * for print since January 2022, and Safari does only after that switch (WebKit bug 224547,
   * still open at its last update 2024-11-08).
   */
  const printPicture = fallback ? null : placeholderAsset(selected, product)
  const [heldPosters, setHeldPosters] = useState<ReadonlySet<string>>(() => new Set())
  const holdPoster = useCallback((url: string) => {
    setHeldPosters((held) => (held.has(url) ? held : new Set(held).add(url)))
  }, [])
  const printing = usePrinting()

  /*
   * The HD picture changes colour with the same dye (one colour change everywhere, 2026-10-26). React
   * swaps the picture's address in place, so the old pixels are gone by the time an effect runs: a
   * copy is kept each time a picture loads, and laid over the new one, on the rectangle the picture
   * is drawn in (`object-fit: contain`), held until the new one has decoded, then soaked away from
   * its dot. Not when the picture first opens (D9's view transition does that), only between colours.
   */
  const keepHdCopy = useCallback(() => {
    const picture = hdRef.current
    if (!picture?.naturalWidth) return
    const copy = document.createElement('canvas')
    copy.width = picture.naturalWidth
    copy.height = picture.naturalHeight
    copy.getContext('2d')?.drawImage(picture, 0, 0)
    hdCopyRef.current = copy
  }, [])
  const hdUrl = showHd ? (hdPicture?.url ?? null) : null
  useLayoutEffect(() => {
    const before = hdShownRef.current
    hdShownRef.current = hdUrl
    const picture = hdRef.current
    const layer = hdDyeRef.current
    const old = hdCopyRef.current
    if (!hdUrl || !before || before === hdUrl || !picture || !layer || !old) return
    const style = getComputedStyle(picture)
    const drawn = containedBox(
      { width: picture.offsetWidth, height: picture.offsetHeight },
      {
        top: Number.parseFloat(style.paddingTop) || 0,
        right: Number.parseFloat(style.paddingRight) || 0,
        bottom: Number.parseFloat(style.paddingBottom) || 0,
        left: Number.parseFloat(style.paddingLeft) || 0,
      },
      { width: old.width, height: old.height },
    )
    if (!drawn) return
    Object.assign(layer.style, {
      left: `${picture.offsetLeft + drawn.x}px`,
      top: `${picture.offsetTop + drawn.y}px`,
      width: `${drawn.width}px`,
      height: `${drawn.height}px`,
    })
    const run = playDye({
      layer,
      old,
      point: dotIn(layer, selected.slug),
      swatch: selected.hexSwatch || null,
      kind: 'full',
      timing: readDyeTiming((token) => getComputedStyle(layer).getPropertyValue(token)),
      // `Promise.resolve`: a stand-in `decode` can return nothing (VIEWER-N, 20 Nov 2026).
      after: Promise.resolve(picture.decode()).catch(() => undefined),
    })
    return () => run.cancel()
  }, [hdUrl, selected.slug, selected.hexSwatch])
  // F14 (above): eager once held or printing; no copy at all while the same picture is still
  // arriving for the download placeholder (which is painted only while the HD picture is not).
  const printHeld = printPicture !== null && heldPosters.has(printPicture.url)
  const printWaits =
    !printing &&
    !printHeld &&
    showPlaceholder &&
    !showHd &&
    placeholder !== null &&
    placeholder.url === printPicture?.url
  // A colour with no render has nothing to show: back to the 3D (the button leaves with it).
  useEffect(() => {
    if (!selected.render) setHdShown(false)
  }, [selected.render])
  /*
   * ⚠️ THE GARMENT STAYS UNTIL THE PICTURE CAN BE DRAWN (owner's choice, 2 Dec 2026). `data-hd` hides
   * the garment, and it used to go on the moment HD IMAGE was pressed: a picture still on its way
   * left the 3D window empty until it arrived. Measured on the live garment page with a phone-sized
   * window, a first tap showed nothing for about 0.5 s on Wi-Fi in Chrome, 0.15-0.25 s in WebKit and
   * about 1.7 s on Lighthouse's "Slow 4G" (3 of 3 runs each). So it waits for the picture's
   * `decode()`, which settles once the picture has arrived and can be drawn; until then the picture
   * lies over the garment, still transparent. HdImageButton fetches it once the garment is in, so the
   * wait is usually nil. If the picture fails to load or decode, keep the working 3D garment visible,
   * revert the toggle to HD IMAGE, report the failure, and announce the localized notice.
   */
  const [hdDrawable, setHdDrawable] = useState(false)
  const hdFailedRef = useRef(false)
  const handleHdPictureError = useCallback(() => {
    if (hdFailedRef.current) return
    hdFailedRef.current = true
    setHdDrawable(false)
    setHdShown(false)
    setNotice(words().pictureFailed)
    diagnostic('hd-picture-load-failed', {
      product: product.productCode,
      variant: selected.slug,
    })
  }, [product.productCode, selected.slug])

  // Clear an in-window HD failure notice when the visitor picks another colourway.
  // biome-ignore lint/correctness/useExhaustiveDependencies: clear notice whenever the selected colourway changes
  useEffect(() => {
    setNotice((current) => (current === words().pictureFailed ? null : current))
  }, [selected.slug])

  useEffect(() => {
    const picture = hdRef.current
    if (!showHd || !hdUrl || !picture) {
      setHdDrawable(false)
      return
    }
    hdFailedRef.current = false
    let current = true
    // `Promise.resolve`: a stand-in `decode` can return nothing (VIEWER-N, 20 Nov 2026).
    Promise.resolve(picture.decode?.()).then(
      () => {
        if (current) setHdDrawable(true)
      },
      () => {
        if (current) handleHdPictureError()
      },
    )
    return () => {
      current = false
    }
  }, [showHd, hdUrl, handleHdPictureError])
  /*
   * A cross-fade between the garment and the picture, with the browser's own view transition
   * (modern-web-guidance "same-document-transitions", read 2026-10-04: Baseline since
   * 2025-10-14, Chrome 111, Safari 18, Firefox 144). Where it is missing, or the visitor
   * asked for less motion, the switch is instant. `flushSync`, so React has drawn the new
   * state before the browser takes its second snapshot. The switch button is the same element
   * in both states, so keyboard focus stays on it (the guide's focus rule).
   */
  const onHdShownChange = useCallback((next: boolean) => {
    if (next) hdFailedRef.current = false
    const swap = () =>
      flushSync(() => {
        if (next) setNotice((current) => (current === words().pictureFailed ? null : current))
        setHdShown(next)
      })
    if (typeof document.startViewTransition === 'function' && !prefersReducedMotion()) {
      // A skipped transition (two quick presses, a tab sent to the back) rejects `ready`, which
      // reached Sentry as an uncaught error from the theme switch (VIEWER-9, lib/theme.ts says
      // more); the swap itself has already happened, so it is not one.
      // Optional links, as lib/theme.ts has them: a stand-in can return nothing (VIEWER-N, 20 Nov).
      void document.startViewTransition(swap)?.ready?.catch(() => {})
    } else {
      swap()
    }
  }, [])

  // Update the placeholder image's blur radius directly from the progress store so
  // 10 Hz progress ticks do not re-render `Stage`, while keeping `placeholderRef.current`
  // populated on initial mount for `pictureHeadStart(placeholderRef.current, ...)`.
  useLayoutEffect(() => {
    if (!showPlaceholder || !placeholder || showHd) return
    let lastBlur: number | null = null
    const applyBlur = () => {
      const el = placeholderRef.current
      if (!el) return
      const snapshot = progressStore.getSnapshot()
      const load = describeLoad({
        bytesLoaded: snapshot.bytesLoaded,
        bytesTotal: snapshot.bytesTotal,
        modelLoaded: modelLoaded && !swapping,
        bytesPerSecond: snapshot.rate,
      })
      const nextBlur = quantizedPlaceholderBlurPx(load.phase, load.percent)
      if (lastBlur === nextBlur) return
      lastBlur = nextBlur
      el.style.filter = `blur(${nextBlur}px)`
    }
    applyBlur()
    return progressStore.subscribe(applyBlur)
  }, [showPlaceholder, placeholder, showHd, modelLoaded, swapping, progressStore])
  return (
    // The name claimed "Interactive" in every fallback state — no GLB, no WebGL,
    // Save-Data, module load failure, lost context — where nothing in the section
    // can be interacted with.
    //
    // ⚠️ It then claimed "photograph" until 2026-08-21, which outlived the picture:
    // the poster image was removed from the stage in that change and this name was
    // not, so a screen-reader user was told the region held a photograph of the
    // garment while a sighted user saw an empty stage. The accessible name is copy
    // like any other and goes stale the same way — see the LOAD_NOTICE note above,
    // which lost the identical clause in the identical way on the same day.
    <section
      className="stage"
      aria-label={
        fallback
          ? words().productReference
          : showHd
            ? words().productPicture
            : words().interactiveReference
      }
    >
      <div className="stage__inner">
        <div
          className="stage__canvas"
          data-lenis-prevent
          ref={canvasRef}
          // D9: the HD picture is showing, and can be drawn (`hdDrawable`); page.css hides the
          // model under it, still loaded.
          data-hd={showHd && hdDrawable ? '' : undefined}
        >
          <svg
            className="stage__contours"
            aria-hidden="true"
            viewBox="0 0 1200 640"
            preserveAspectRatio="xMidYMid slice"
          >
            <g fill="none" stroke="currentColor" strokeWidth="1">
              <path d="M-40 520 C 220 430, 420 610, 700 520 S 1120 430, 1260 500" />
              <path d="M-40 560 C 240 480, 460 640, 740 560 S 1140 470, 1260 540" />
              <path d="M-40 130 C 180 60, 420 190, 660 110 S 1060 40, 1260 120" />
              <path d="M-40 90 C 200 20, 440 150, 680 70 S 1080 0, 1260 80" />
            </g>
          </svg>

          {libReady && !fallback && (
            <model-viewer
              ref={attachRef}
              className="stage__model"
              style={!modelLoaded ? INACTIVE_MODEL_STYLE : undefined}
              src={resolvedSrc ?? undefined}
              alt={
                (!russian() && selected.altText) ||
                words().garmentInColour(product.productName, selected.displayName)
              }
              camera-controls=""
              camera-orbit={product.camera.frontCameraOrbit}
              camera-target={product.camera.cameraTarget}
              field-of-view={product.camera.defaultFieldOfView}
              min-camera-orbit="auto 20deg auto"
              max-camera-orbit="auto 160deg 200%"
              min-field-of-view={MIN_FIELD_OF_VIEW}
              interaction-prompt="none"
              interpolation-decay={reduceMotion ? 1 : CAMERA_DECAY_MS}
              touch-action={TOUCH_ACTION}
              disable-tap={DISABLE_TAP}
              pan-sensitivity={PAN_SENSITIVITY}
              shadow-intensity="0.6"
              shadow-softness="0.8"
              environment-image={environmentSrc}
              tone-mapping="neutral"
              exposure="1"
              loading="eager"
              reveal="auto"
              /**
               * AR — iOS Quick Look only. docs/DECISION-AR-SCOPE.md has the full
               * reasoning; the two facts that matter here:
               *
               *   - NO USDZ FILE IS NEEDED. model-viewer 4.3.1 exports one in the
               *     browser from the loaded GLB, so the pipeline is untouched and
               *     this costs zero new bytes — the AR code already ships inside
               *     the model-viewer chunk every build emits.
               *   - ANDROID IS DELIBERATELY EXCLUDED. Scene Viewer cannot read a
               *     `blob:` URL, and `src` here is a blob because we fetch the GLB
               *     ourselves to drive the byte-accurate progress readout. Listing
               *     `scene-viewer` would crash or silently fail rather than
               *     degrade, so it is left out and Android simply sees no button.
               *
               * `ar-scale="fixed"` is the point of the feature — a buyer judging
               * fit needs real size, not a scalable toy. Verified 2026-09-05 that
               * the exports are authored in metres: rxps 0.60x0.76x0.24,
               * r-xmp 0.37x0.92x0.27, r-afp 0.55x0.73x0.28.
               */
              ar
              ar-modes="quick-look"
              ar-placement="floor"
              ar-scale="fixed"
            >
              {/*
                OUR button, not model-viewer's, and in the slot from the first render.
                ⚠️ The default `#default-ar-button` is placed inside the shadow root,
                over the canvas — the exact geometry StageControls.tsx measured and
                moved OUT of `.stage__canvas` in August, when it covered 26px of
                garment at 1440x900 and 38px at 390x844.
                ⚠️ ALWAYS SLOTTED (visual audit VA-49, found by the owner on an
                iPhone). Anything in this slot replaces the default, and model-viewer
                shows the slot only where AR may work (modelviewer.dev, "Slots ›
                ar-button") — on desktop and Android it is `display: none`, out of
                layout and out of the tab order. Ours used to be rendered only after
                `load`, which left the slot EMPTY while an iPhone parsed the model:
                the default showed bottom-right all that time, then vanished as ours
                appeared top-right — two buttons, two corners. And the worded pill
                (162x44) covered the garment in 6 of 9 measured iPhone cases; the
                cube (44x44) covered none.
              */}
              <button
                type="button"
                slot="ar-button"
                className="stage__ar"
                aria-label={words().viewInYourSpace}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path
                    d="M12 3 4 7.5v9l8 4.5 8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              {/* The pan dot, which lets a wheel at the garment's centre zoom (PAN_TARGET_STYLE). */}
              <div slot="pan-target" aria-hidden="true" style={PAN_TARGET_STYLE} />
            </model-viewer>
          )}

          {/* The dye: the old colour's frame soaking away while the new one is applied
              (packages/shared/src/dyePlayer.ts). A copy of what is already on screen, so hidden
              from screen readers; it never takes a pointer, so a drag during it turns the garment. */}
          {libReady && resolvedSrc && !fallback && (
            // biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas has no tabindex and takes no focus (the website's globe canvas carries the same note).
            <canvas ref={dyeRef} className="dye-layer stage__dye" aria-hidden="true" />
          )}

          {/* D9: the colour's studio render in the window, the screen-sized copy (F16). A real
              picture with a real description, unlike the decorative download placeholder. */}
          {showHd && hdPicture && (
            <img
              ref={hdRef}
              className="stage__hd"
              onLoad={keepHdCopy}
              onError={handleHdPictureError}
              src={hdPicture.url}
              alt={
                (!russian() && hdPicture.alt) ||
                words().studioRenderAlt(product.productName, selected.displayName)
              }
              decoding="async"
              draggable={false}
              {...(hdPicture.width && hdPicture.height
                ? { width: hdPicture.width, height: hdPicture.height }
                : {})}
            />
          )}

          {showHd && hdPicture && (
            // The HD picture's colour change (keepHdCopy, above): a copy of what is already on
            // screen, so hidden from screen readers.
            // biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas has no tabindex and takes no focus (as the dye's canvas above).
            <canvas ref={hdDyeRef} className="dye-layer stage__hd-dye" aria-hidden="true" />
          )}

          {showPlaceholder && placeholder && !showHd && (
            <img
              key={placeholder.url}
              ref={placeholderRef}
              onError={(event) => {
                event.currentTarget.style.visibility = 'hidden'
              }}
              className={`stage__placeholder${
                placeholderStage === 'leaving' ? ' stage__placeholder--leaving' : ''
              }`}
              // The seam's address with crossOrigin: one download for both (posterPicture).
              {...posterPicture(placeholder.url)}
              alt=""
              aria-hidden="true"
              decoding="async"
              // The page's main picture while the model downloads, and the model waits for it
              // (polish F13, lib/pictureFirst.ts): an image otherwise starts at "Low".
              fetchPriority="high"
              draggable={false}
              /*
               * The payload has carried these since the CMS started storing them,
               * and this element ignored them until 2026-09-04. They do NOT affect
               * layout here — `.stage__placeholder` is `position: absolute; inset: 0`
               * with `width/height: 100%` and `object-fit: contain`, so CSS wins —
               * which is why their absence never showed up as layout shift and why
               * nothing caught it.
               *
               * What they buy is the intrinsic ratio BEFORE the bytes arrive, so the
               * browser can plan the decode instead of discovering the dimensions
               * from the file. This is the first thing a phone visitor sees and it
               * holds the screen for the whole model download.
               *
               * Guarded because both are `number | null` on ViewerMediaAsset: a
               * product whose poster predates the dimension fields still renders.
               * Emitting `width="0"` would be worse than emitting nothing.
               */
              {...(placeholder.width && placeholder.height
                ? { width: placeholder.width, height: placeholder.height }
                : {})}
              onLoad={() => holdPoster(placeholder.url)}
            />
          )}

          {showPlaceholder && placeholder && !showHd && !swapping && (
            <StageGarmentSeam
              key={`seam-${placeholder.url}`}
              store={progressStore}
              url={placeholder.url}
              hex={selected.hexSwatch ?? null}
              done={!loading}
              reduceMotion={reduceMotion}
            />
          )}
          {/* F14: paper only (page.css). `loading` before `src`, so it is lazy from the start. */}
          {printPicture && !printWaits && (
            <img
              className="stage__print"
              loading={printing || printHeld ? 'eager' : 'lazy'}
              {...posterPicture(printPicture.url)}
              // A Russian page names the picture from the word table, not the CMS's English (29 Nov 2026).
              alt={
                (!russian() && printPicture.alt) ||
                words().garmentInColour(product.productName, selected.displayName)
              }
              draggable={false}
              {...(printPicture.width && printPicture.height
                ? { width: printPicture.width, height: printPicture.height }
                : {})}
            />
          )}

          {/*
           * THE POSTER IMAGE WAS REMOVED 2026-08-21 by owner decision — the stage
           * showed no photograph of the garment, either as a pre-3D placeholder or as a
           * failure fallback.
           *
           * SINCE 2026-09-03 (fix plan Rank 6) the colourway's photo is painted DURING
           * THE DOWNLOAD — `.stage__placeholder` above, aria-hidden, blurred by the bytes
           * still to come, cross-fading into the 3D on `load`. Measured 2026-08-30, a
           * customer on 2 Mbit looked at an empty stage for 45–62 s. SINCE 2026-10-02
           * (VA-03) every failure state draws it too, sharp and described, as
           * `.stage__picture` above.
           *
           * The explanatory MESSAGE is deliberately KEPT (see `LOAD_NOTICE`
           * above): when 3D genuinely cannot run, the visitor is still told why and
           * still gets the colour, fabric, specs and the enquiry buttons, now under
           * the colour's picture.
           *
           * The CMS side matches: `publishGating.ts` no longer demands a photo per
           * colour, and its photo-DESCRIPTION rule now applies only where a photo
           * actually exists. `colourways.posterPreview` still exists and is still
           * served by the API when set, so nothing breaks for a product that has
           * one — it is simply never painted here.
           */}

          {/*
            The garment's facts in the four corners (polish D10): on a computer they are the
            ONLY copy, so they are real content, not the `aria-hidden` decoration the four
            `.callout`s were. Only around a garment (LA-16): in a failure state the window holds
            the picture and the notice, and App.tsx draws the facts under the stage instead;
            measured 2026-09-25 with Save-Data, the old callouts sat over that notice at every
            width from 1000 to 1920px.
          */}
          {cornerSpecs && !fallback && <SpecGroups product={product} placement="corners" />}

          {/* Only once there is something to drag. It used to show throughout the
              download, inviting the visitor to rotate a garment that had not
              arrived — on a 4G phone that is 22.6 s of instructions for an empty
              stage. */}
          {/* Pointer-conditional: the two devices need different words, because
              scroll-to-zoom and pinch-to-zoom are not the same gesture.
              `useCoarsePointer()` gates the same class of decision in
              ColourwayTabs.tsx, and is a HOOK rather than the plain
              `isCoarsePointer()` for the reason recorded there: the function is
              read during render and never re-checked, so detaching an iPad's
              keyboard mid-visit left this line saying "PINCH TO ZOOM" on a
              device that now had a mouse.

              ⚠️ THIS COMMENT USED TO EXPLAIN THAT A VERTICAL SWIPE WAS HANDED TO
              THE DOCUMENT, which was true under `touch-action="pan-y"` and is
              the exact behaviour the owner reported as a bug on 2026-08-17. See
              TOUCH_ACTION above: a one-finger drag now turns the garment, in any
              direction, and the page is scrolled from outside the canvas. */}
          {!fallback && !showHd && modelLoaded && !swapping && cueVisible && (
            /*
             * ⚠️ STILL `aria-hidden`, AND DELIBERATELY SO. A `visually-hidden`
             * paragraph below already tells a screen reader how to rotate and
             * zoom, INCLUDING the keyboard route this line cannot describe.
             * Un-hiding this would restore the triple-description the comment
             * down there records consolidating.
             *
             * The ICON is not decoration. Baymard's gesture research says to pair
             * the word "Pinch" with one when selling internationally, because the
             * term is not understood by all non-native speakers — and this
             * catalogue is aimed at buyers in North America, South America,
             * Europe, the GCC and Oceania.
             */
            <p className="stage__hint" aria-hidden="true">
              <svg className="stage__hint-icon" viewBox="0 0 24 24" focusable="false">
                <title>{words().rotate}</title>
                {/* An arc with an arrowhead: "this turns". Stroked, not filled,
                    so it inherits the hint's colour and weight. */}
                <path
                  d="M4.5 12a7.5 7.5 0 0 1 12.8-5.3M19.5 12a7.5 7.5 0 0 1-12.8 5.3"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
                <path
                  d="M17.3 3.4v3.3h-3.3M6.7 20.6v-3.3h3.3"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              {coarsePointer ? words().hintTouch : words().hintPointer}
            </p>
          )}

          {/*
            The honest readout and pattern-piece seam, isolated into their own progress subscriber
            so 10 Hz byte ticks never re-render the main Stage tree.
          */}
          {loading && !showHd && (
            <StageWorkingBlock
              store={progressStore}
              modelReady={modelLoaded && !swapping}
              reduceMotion={reduceMotion}
              tapCue={loadingTapCue}
              exitReasonRef={workingExitReasonRef}
            />
          )}

          {/* Visual-only error box: keeps `hidden` for layout collapse (`.stage__failure` stays
              empty while hidden) and existing `.stage__error:not([hidden])` E2E selectors.
              Assistive technology hears the error from the always-mounted, non-hidden
              `.visually-hidden[role="status"]` live region below, avoiding F103 on iOS VoiceOver. */}
          {/* The note and TRY 3D AGAIN stack in ONE positioned box, so the button can
              never overlap a note that wraps to four lines on a 328px phone stage. */}
          <div className="stage__failure">
            {/* Inside the note's box, first: the picture takes the height the note and
                TRY 3D AGAIN leave, so neither ever covers the garment (VA-03). */}
            {fallback && (
              <RecoverablePicture
                key={selected.slug}
                pictures={[fallbackPicture, selected.poster]}
                description={words().garmentInColour(product.productName, selected.displayName)}
                className="stage__picture"
              />
            )}
            <p className="stage__error" hidden={!(notice ?? (fallback ? failureNotice : null))}>
              {notice ?? (fallback ? failureNotice : '')}
            </p>
            {/*
            TRY 3D AGAIN: a stall, temporary connection failure, or lost WebGL context. Device
            limits without WebGL, malformed files and permanent responses remain terminal. A
            visitor's press starts a fresh, bounded download (or reuses the cached GLB after
            context loss) and restores focus to the stage.

            ⚠️ FOCUS: the press unmounts the button, which would drop a keyboard
            visitor's focus to <body>. It goes to the stage instead — where the model
            is about to appear — with `preventScroll`, because a `focus()` call is a
            scroll call (apps/viewer/CLAUDE.md). The stage is made focusable only for
            that moment (tabindex -1, removed on blur), so it never joins the tab order.
          */}
            {(stalled || connectionFailed || contextLost || moduleFailed) && (
              <button
                type="button"
                className="stage__retry"
                onClick={() => {
                  // #872: a retry after anything but a lost GPU context re-downloads the model.
                  if (!contextLost) {
                    cachedGlbRef.current = null
                  }
                  retryThreeD()
                  const canvas = canvasRef.current
                  if (!canvas) return
                  canvas.tabIndex = -1
                  canvas.focus({ preventScroll: true })
                  canvas.addEventListener('blur', () => canvas.removeAttribute('tabindex'), {
                    once: true,
                  })
                }}
              >
                {words().try3dAgain}
              </button>
            )}
          </div>
        </div>

        {/*
          The camera controls, in a row under the garment.

          ⚠️ `.stage__caption` — the garment's name repeated directly under the
          garment — WAS REMOVED FROM THIS ROW ON 2026-08-21, owner decision. Do
          not put it back without reading why it existed.

          It was a desktop-only, `aria-hidden` echo of the page's <h1>, which sat
          below the fold in `.content`. Once <ProductIdentity> moved that <h1>
          into `.stage__aside` — beside the garment, on exactly the screens where
          this caption rendered — the caption became a third printing of the same
          name on one screen. It was decoration justified entirely by the distance
          to the real heading, and that distance is gone.

          What survives is the ROW, and the reason it is one row: the caption and
          the controls were two stacked rows for about an hour and it cost 37px of
          garment on a 900px-tall window — measured, and that band has no 37px to
          give (see `.stage__canvas`'s budget).

          OUTSIDE `.stage__canvas`, which is the fix for the owner's "the buttons
          are on top of the 3D product" — see StageControls.tsx for the numbers.
        */}
        <div className="stage__plinth">
          {/* `!fallback` because the poster branch has no camera to point;
              `disabled` rather than unmounted while the model downloads, so the
              row cannot shove the page around 23 seconds late. */}
          {/* The HD IMAGE button rides in the same pill, and keeps the row alive
              in the poster branch: a device that cannot draw 3D is the one the
              studio render helps most (2026-09-27). */}
          <StageControls
            activeView={activeView}
            onSelect={applyView}
            disabled={!modelLoaded || swapping}
            // D9: no camera to point while the window shows the (front) picture.
            showCameras={!fallback && !showHd}
            inspection={{
              onZoomIn: () => stepZoom('in'),
              onZoomOut: () => stepZoom('out'),
              onReset: resetView,
              onRotate: stepRotate,
              onPan: stepPan,
              canZoomIn: zoomBounds.canZoomIn,
              canZoomOut: zoomBounds.canZoomOut,
              canRotateUp: rotateBounds.canRotateUp,
              canRotateDown: rotateBounds.canRotateDown,
              canPanLeft: panBounds.canPanLeft,
              canPanRight: panBounds.canPanRight,
              canPanUp: panBounds.canPanUp,
              canPanDown: panBounds.canPanDown,
              moveOpen,
              onToggleMove: () => setMoveOpen((open) => !open),
            }}
            extra={
              selected.render ? (
                <HdImageButton
                  productName={product.productName}
                  colourways={data.colourways}
                  selected={selected}
                  onSelectColourway={onSelectColourway}
                  {...(fallback
                    ? {}
                    : {
                        shown: showHd,
                        onShownChange: onHdShownChange,
                        // The window's picture comes early, once the garment is in (2 Dec 2026).
                        warmEarly: modelLoaded && !swapping,
                      })}
                />
              ) : null
            }
          />
        </div>

        {/* Coarse on purpose — see `StageStatusLiveRegion`. This string changes at most
            four times during a download, where the visible readout changes
            several times a second. */}
        <StageStatusLiveRegion
          store={progressStore}
          showHd={showHd}
          hdDrawable={hdDrawable}
          loading={loading}
          modelLoaded={modelLoaded}
          swapping={swapping}
          productName={product.productName}
          colourDisplayName={selected.displayName}
        />
        {/* Always mounted and never `hidden`, so iOS VoiceOver and desktop screen readers reliably
            announce 3D fallback and download failures without F103 `hidden`-toggle loss. */}
        <p className="visually-hidden" role="status" data-stage-error-live="">
          {notice ?? (fallback ? failureNotice : '')}
        </p>
        {/* Always mounted and never `hidden`, so repeated camera actions (rotate, pan, zoom, reset)
            announce independently without blocking colourway updates in the primary status region
            or suffering F103 `hidden`-toggle loss on iOS VoiceOver. */}
        <StatusLiveRegion message={actionStatus} data-stage-action-live="" />
        {/* ONE instruction, and it names the keyboard.
            Three overlapping strings described this object — this one, the
            sentence that used to be appended to the live region above, and the
            visible hint — and both authored here described only pointer
            gestures. The model IS keyboard-operable: model-viewer orbits with
            the arrow keys and zooms with Page Up / Page Down. A keyboard-only
            visitor was told to drag. Gated on the same condition as the visible
            hint, so it is absent when there is nothing to operate. */}
        {!fallback && modelLoaded && <p className="visually-hidden">{words().keyboardHelp}</p>}
      </div>
    </section>
  )
}

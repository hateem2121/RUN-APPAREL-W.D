'use client'

import {
  applyDecalDepthBias,
  askForFrame,
  boundingRadius,
  copyModelFrame,
  correlatedThreeMaterials,
  createPressHoldController,
  DEFAULT_MAX_FOV_DEG,
  DEFAULT_ORBIT_STEP_DEG,
  fieldOfViewBounds,
  followPinch,
  installAdaptiveNearPlane,
  internalCamera,
  isMotionReduced,
  parseFieldOfViewDeg,
  playDye,
  readDyeTiming,
  stepCameraOrbit,
  stepFieldOfView,
  subscribeMotion,
} from '@run-apparel/shared'
import { downloadWithRetries } from '@run-apparel/shared/download'
import { createElement, useCallback, useEffect, useRef, useState } from 'react'
import {
  autoLoadAllowed,
  type ConnectionHint,
  garmentTouchAction,
  mergeZoomBounds,
  type ZoomBounds,
} from '../../lib/liveGarment'
import { uploadPercent } from '../../lib/inquiryForm'
import { aimAt, type OpenedModel, openTo } from '../../lib/openedBallViews'
import type { LiveModel } from '../../lib/projectPublic'
import { compileFirst, pauseRendering } from '../../lib/render/firstFrame'
import { LIVE_RENDER } from '../../lib/render/liveRender'
import { webglAvailable } from '../../lib/webglAvailable'
import { KEEP_WHEEL_ATTRIBUTE } from './SmoothScroll'
import { RU_PROOF_WORDS } from '../../lib/i18n/islandWords'
import { useLocale } from '../../lib/i18n/uiClient'

/**
 * №03's garment, turning in real 3D (owner, 2026-09-29: "Live 3D on scroll"; decision D24,
 * which reverses 2026-09-07's "a still, not a live model").
 *
 * ⚠️ THE STILL IS STILL THERE, AND IT IS THE FALLBACK FOR EVERYTHING. The server renders the
 * poster figure exactly as before; this island lays a model OVER its picture and never removes
 * it. No JavaScript, no WebGL, a 404, a lost GPU context, automation — every one of them leaves
 * the poster, which is what the page showed before this existed.
 *
 * ⚠️ IT LOADS LATE AND ONLY WHERE IT IS KIND. Nothing is fetched until the section is within a
 * screen of view (the model is megabytes; the first screen must not pay for it), and on a
 * data-saving or 2G connection nothing is fetched until the visitor presses "Turn it in 3D".
 *
 * ⚠️ IT RENDERS AS THE VIEWER RENDERS, and three of the viewer's measured traps are why:
 *   - the draco and KTX2 decoder locations are read from a GLOBAL when model-viewer's module
 *     EVALUATES, so they are seeded BEFORE the import (`.claude/rules/viewer-model-viewer.md`);
 *   - the adaptive near plane and the decal depth bias, from verbatim copies of the viewer's
 *     files (`lib/render/viewerParity.test.ts`), or the print blinks out at this distance;
 *   - no `poster` attribute: model-viewer 4.x paints it and nothing can hide it
 *     (`viewer-layout.md`), so the page's own picture underneath is the poster.
 *
 * ⚠️ THE GARMENT WINS A SWIPE ONLY WHERE THERE IS ROOM TO SCROLL PAST IT (polish M3, 2026-10-04).
 * `touch-action: none`, the garment pages' setting, while the frame fits within about two-thirds
 * of the screen's height (every upright phone); `pan-y` where it does not (a phone held sideways,
 * an upright tablet), so nobody is trapped on it. `lib/liveGarment.ts` has the measurements. Pan
 * is off — this is a showcase, and the link beneath opens the full viewer.
 *
 * ⚠️ AND WHILE IT WINS, A STRIP DOWN EACH SIDE STILL SCROLLS THE PAGE (home page audit,
 * 2026-10-17; the owner: "leave a scroll strip"). A thumb that landed on the garment to scroll the
 * page turned it instead, and the page felt stuck. Each strip is 44px wide, lies over the
 * garment's edge and lets the browser scroll (`touch-action: pan-y`): model-viewer 4.3.1 decides
 * a touch on its own element (SmoothControls.ts), so a touch that starts on the strip never
 * reaches it. On touch screens only (site.css), and gone while zoom is on, which wants every finger.
 *
 * ⚠️ ZOOM WAITS FOR A CLICK (owner, 2026-10-17, after the home page audit: "you cannot zoom into
 * №03"). Zoom was off since PR #94 because a garment that zooms SWALLOWS the wheel and the pinch
 * (model-viewer's docs: `disable-zoom` has "the secondary effect of not swallowing mouse wheel
 * events"), and a visitor scrolling down the page would be stopped on it. Now a click or tap on the
 * garment (or Enter on it) switches zoom on, with the wheel kept from our smooth scroll
 * (`KEEP_WHEEL_ATTRIBUTE`) and a one-finger drag kept for the garment; moving the pointer off
 * it, pressing Escape, tapping elsewhere or scrolling it off the screen switches zoom off again, so
 * the page scrolls as before. A drag never counts as the click.
 * 🟡 AND ONLY WHERE A FRAME IS DRAWN (2026-10-25). Without WebGL the poster shows and there is
 * nothing to zoom, so a click leaves zoom off and the wheel the page's. model-viewer 4.3.1 did
 * that by accident: with no WebGL its camera-target sync threw ("arRenderer is null") on every
 * update, so `disable-zoom` never came off. 4.4.0 fixed the throw, and its zoom then held a
 * no-WebGL page still under the wheel (CI's Firefox, PR #245; reproduced on the Mac's Firefox with
 * `webgl.disabled`: 4.3.1 moved the page 300px, 4.4.0 held it).
 *
 * ⚠️ THE PAN TARGET IS REPLACED BY AN EMPTY ONE, OR THE GARMENT'S CENTRE SCROLLS THE PAGE (PR #200,
 * 2026-10-18). model-viewer 4.3.1 draws an 8px dot, `#default-pan-target`, at the exact centre of
 * the garment (template.js): see-through, but it still takes the pointer, and it lies outside the
 * element its controls listen on. A wheel there, with zoom on, reached no zoom handler and scrolled
 * the page 300px: CI's Chromium failed the zoom test so on two tries, and in CI's own Playwright
 * image the wheel's innermost target was that dot in 1 try of 8 and the controls' layer in the 7
 * that passed. Panning is off here, so the dot is never needed; an empty element in its
 * `pan-target` slot takes its place and takes no pointer at all.
 *
 * ⚠️ A NEW COLOUR SOAKS INTO THE GARMENT FROM THE DOT THAT CHOSE IT, LIKE DYE (owner, 2026-10-19,
 * option A of two recorded on the live hoodie; the 2026-10-17 cross-fade "just changes"; one dye
 * everywhere a garment changes colour since 2026-10-26, packages/shared/src/dyePlayer.ts). The garment's
 * current frame is copied from model-viewer's canvas (`copyModelFrame`, a synchronous `drawImage` of
 * the preserved buffer), laid over it on a canvas, the new colour applied under it, and the copy erased
 * from the chosen dot outwards along a noisy front with a darker wet edge. The copy replaced a
 * `toBlob` picture that encoded and decoded a WebP first: a pick took 283 ms median to show anything
 * at the reference machine's speed (measured 2026-10-26, e2e/liveGarment.spec.ts), against the owner's
 * 100 ms. While the garment still turns by itself it turns a little further with the pick; once a
 * visitor has turned it, it stays where they left it. Under reduced motion, or with no frame to copy,
 * the colour simply changes.
 *
 * ⚠️ IT TURNS UNTIL TOUCHED, THEN STAYS STILL (polish F7, the owner's answer Q20). The first
 * press, drag or arrow key stops the turning for the rest of the visit: model-viewer's own
 * `auto-rotate-delay` would start it again (staging.js, 4.3.1), so the attribute itself goes.
 * A "Drag to turn" hint shows until then. Under reduced motion it never turns at all.
 */
type Phase = 'waiting' | 'offer' | 'preparing' | 'loading' | 'shown' | 'failed'

type ModelViewerElement = HTMLElement & {
  variantName: string | null
  availableVariants?: string[]
  model?: { materials?: readonly { name?: string; isLoaded?: boolean }[] }
  getDimensions?: () => { x: number; y: number; z: number }
  getCameraOrbit?: () => { theta: number; phi: number; radius: number }
  getFieldOfView?: () => number
  cameraOrbit?: string
  cameraTarget?: string
  fieldOfView?: string
  jumpCameraToGoal?: () => void
  currentTime?: number
  play?: () => void
  pause?: () => void
}

/** Where a pick came from: the chosen dot's centre on the screen, and its colour. */
export type PickedFrom = { x: number; y: number; swatch: string }

/** How far the dye opens, as a share of its trip, before model-viewer has drawn the new colour. */
const DYE_GATE = 0.2

/** How far an untouched, turning garment turns with a pick (about 29°). */
const PICK_TURN_RAD = 0.5

/** A press that moves further than this is a drag that turned the garment, not a click. */
const CLICK_SLOP_PX = 6

/** The longest the first frame waits for its shaders to compile in parallel (lib/render/firstFrame.ts). */
const COMPILE_HOLD_MS = 3000

/** The longest a downloaded model may take to appear, as on the garment pages (`DECODE_TIMEOUT_MS`). */
const DECODE_LIMIT_MS = 15_000

/** Settles once `element` is on screen at all. */
function onScreen(element: Element): Promise<void> {
  return new Promise((done) => {
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      seen.disconnect()
      done()
    })
    seen.observe(element)
  })
}

/** A pick's dot, in px from the top-left of `element`'s box; `null` when there is none to read. */
export function pointIn(
  element: { getBoundingClientRect(): { left: number; top: number } },
  picked: PickedFrom | null,
): { x: number; y: number } | null {
  if (!picked) return null
  const box = element.getBoundingClientRect()
  return { x: picked.x - box.left, y: picked.y - box.top }
}

let libraryLoading: Promise<void> | null = null

/** Seed the decoder globals, THEN import, once per page. */
function loadLibrary(): Promise<void> {
  // Never true in a browser. It lets the server build drop the import below: without it both Workers
  // carried the whole 3D engine, 1,123 KiB no server code runs (2 Jan 2027, modelViewerQuiet.test.ts).
  if (typeof window === 'undefined') return Promise.reject(new Error('The 3D needs a browser'))
  if (!libraryLoading) {
    const global = self as unknown as {
      ModelViewerElement?: { dracoDecoderLocation?: string; ktx2TranscoderLocation?: string }
    }
    global.ModelViewerElement = global.ModelViewerElement ?? {}
    global.ModelViewerElement.dracoDecoderLocation = LIVE_RENDER.dracoDecoderUrl
    global.ModelViewerElement.ktx2TranscoderLocation = LIVE_RENDER.ktx2TranscoderUrl
    libraryLoading = import('@google/model-viewer')
      .then(({ ModelViewerElement }) => {
        const element = ModelViewerElement as unknown as { meshoptDecoderLocation?: string }
        element.meshoptDecoderLocation = LIVE_RENDER.meshoptDecoderUrl
      })
      .catch((error: unknown) => {
        libraryLoading = null
        throw error
      })
  }
  return libraryLoading
}

export function LiveGarment({
  model,
  label,
  variant = null,
  from,
  autoStartOnMount = false,
  opened,
}: {
  model: LiveModel
  label: string
  /**
   * The colour №03's dots chose (polish D2): its variant inside the one GLB, applied as the model
   * loads and the moment it changes after. `null` keeps the default colour's.
   */
  variant?: string | null
  /** Where the chosen dot is, read as the new colour lands, so the wipe opens from it. */
  from?: () => PickedFrom | null
  /** Start immediately on mount when the visitor already tapped an explicit 3D trigger. */
  autoStartOnMount?: boolean
  /**
   * A model that opens into its layers (`openedBallViews.ts`): it never turns by itself, and moves only
   * when its `view` changes. The camera follows the view and the frame's shape.
   */
  opened?: OpenedModel
}) {
  // Russian section (2026-11-15): the page's language from its address, no words as props.
  const ru = useLocale() === 'ru'
  const [phase, setPhase] = useState<Phase>('waiting')
  // The visitor has touched, dragged or keyed the garment: it stops turning for good (F7).
  const [touched, setTouched] = useState(false)
  const [touchAction, setTouchAction] = useState<'none' | 'pan-y'>('pan-y')
  // Zoom is on only after a click on the garment (owner, 2026-10-17); see the header.
  const [zoom, setZoom] = useState(false)
  const [zoomBounds, setZoomBounds] = useState<ZoomBounds>({ canZoomIn: true, canZoomOut: false })
  const zoomBoundsRef = useRef(zoomBounds)
  zoomBoundsRef.current = zoomBounds
  const pressHoldRef = useRef(createPressHoldController({ stopPropagation: true }))
  const [zoomAnnouncement, setZoomAnnouncement] = useState('')
  const prevZoom = useRef(false)
  const layer = useRef<HTMLDivElement>(null)
  const resetButton = useRef<HTMLButtonElement>(null)
  // The canvas the dye is drawn on, laid over the garment.
  const dye = useRef<HTMLCanvasElement>(null)
  // The visitor's reduced-motion setting, followed live (see the effect below). The state draws
  // the model's attributes; the ref is the same value for the colour swap's callback.
  const [reducedMotion, setReducedMotion] = useState(false)
  const reduced = useRef(false)
  reduced.current = reducedMotion
  const viewer = useRef<ModelViewerElement | null>(null)
  // Read at load, so a colour chosen while the model was still on its way is the one it opens in.
  const chosen = useRef(variant ?? model.variantId)
  chosen.current = variant ?? model.variantId
  const pickedFrom = useRef(from)
  pickedFrom.current = from
  const turning = useRef(true)
  turning.current = !touched
  const openedNow = useRef(opened)
  openedNow.current = opened
  const view = opened?.view

  // A colour chosen once the model is up switches it in place: model-viewer 4.4.0 applies a
  // `variantName` set at any time, and fires `variant-applied`, which re-applies the depth bias.
  // The old colour's frame lies over the swap and soaks away from the dot (see the header).
  useEffect(() => {
    const mv = viewer.current
    const name = variant ?? model.variantId
    if (phase !== 'shown' || !mv || !name || !mv.availableVariants?.includes(name)) return
    if (mv.variantName === name) return
    const canvas = dye.current
    const old = document.createElement('canvas')
    const picked = pickedFrom.current?.() ?? null
    /*
     * ⚠️ THE FRONT WAITS AT THE DOT UNTIL model-viewer HAS DRAWN THE NEW COLOUR (whole-branch review,
     * 2026-10-26): the old path waited for `variant-applied` before wiping, and without that a heavy
     * garment's dye could sweep over cloth still in the old colour, then snap. And a pick mid-dye
     * starts from what is on screen (the player's takeover), never from a cleared garment.
     */
    const applied = new Promise((done) =>
      mv.addEventListener('variant-applied', done, { once: true }),
    )
    const run =
      !reduced.current && canvas && copyModelFrame(mv, old)
        ? playDye({
            layer: canvas,
            old,
            point: pointIn(canvas, picked),
            swatch: picked?.swatch || null,
            kind: 'full',
            timing: readDyeTiming((token) => getComputedStyle(canvas).getPropertyValue(token)),
            gate: { until: applied, at: DYE_GATE },
          })
        : null
    /*
     * ⚠️ THE NEW COLOUR GOES ON ONE FRAME AFTER THE DYE'S FIRST FRAME, NOT WITH IT (2026-10-26). The
     * first render of a new variant is model-viewer's heaviest frame, and drawn together with the
     * dye's first opening it held the visitor's first change back: 160-178 ms from the press at the
     * reference machine's speed (e2e/liveGarment.spec.ts). The dye's wet front shows at the dot first;
     * the colour is applied under the overlay a frame later, while the dye spreads.
     */
    let alive = true
    const apply = () => {
      if (!alive) return
      mv.variantName = name
      const orbit = mv.getCameraOrbit?.()
      if (run && turning.current && orbit) {
        mv.cameraOrbit = `${orbit.theta + PICK_TURN_RAD}rad ${orbit.phi}rad ${orbit.radius}m`
      }
    }
    if (run) run.firstFrame.then(() => requestAnimationFrame(apply))
    else apply()
    // A newer pick, or the garment leaving: clear this pick's dye at once.
    return () => {
      alive = false
      run?.cancel()
    }
  }, [phase, variant, model.variantId])

  // A chosen view: the layers and the camera go there, and the camera again when the frame changes shape.
  useEffect(() => {
    const mv = viewer.current
    if (phase !== 'shown' || !mv || !view) return
    const stop = openTo(mv, view, reduced.current)
    let width = mv.clientWidth
    const resize = new ResizeObserver(() => {
      if (mv.clientWidth === width) return
      width = mv.clientWidth
      aimAt(mv, view)
    })
    resize.observe(mv)
    return () => {
      stop()
      resize.disconnect()
    }
  }, [phase, view])

  useEffect(() => {
    if (prevZoom.current === zoom) return
    prevZoom.current = zoom
    setZoomAnnouncement(
      zoom
        ? ru
          ? RU_PROOF_WORDS.zoomOn
          : 'Wheel and pinch zoom on.'
        : ru
          ? RU_PROOF_WORDS.zoomOff
          : 'Wheel and pinch zoom off.',
    )
  }, [zoom, ru])

  /*
   * Zoom off again when the garment leaves the screen, when a press lands anywhere else on the
   * page, and on Escape (the pointer leaving is in `attach`, below, with the press that switches
   * it on).
   */
  useEffect(() => {
    if (!zoom) return
    const element = layer.current
    if (!element) return
    const off = () => setZoom(false)
    const pressElsewhere = (event: PointerEvent) => {
      if (!element.contains(event.target as Node)) off()
    }
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
      const wasInside = Boolean(active && element.contains(active))
      off()
      if (wasInside) {
        requestAnimationFrame(() => {
          if (!layer.current?.isConnected) return
          if (active?.isConnected) {
            if (document.activeElement !== active) active.focus()
          } else if (
            !document.activeElement ||
            document.activeElement === document.body ||
            !document.activeElement.isConnected
          ) {
            resetButton.current?.focus()
          }
        })
      }
    }
    const away = new IntersectionObserver((entries) => {
      if (entries.every((entry) => !entry.isIntersecting)) off()
    })
    away.observe(element)
    document.addEventListener('pointerdown', pressElsewhere)
    document.addEventListener('keydown', onEscape)
    return () => {
      away.disconnect()
      document.removeEventListener('pointerdown', pressElsewhere)
      document.removeEventListener('keydown', onEscape)
    }
  }, [zoom])

  // Re-decided whenever the frame or the screen changes size: turning a phone sideways is the case.
  useEffect(() => {
    const element = layer.current
    if (!element) return
    const decide = () => {
      const screen = Math.min(window.innerHeight, window.visualViewport?.height ?? Infinity)
      setTouchAction(garmentTouchAction(element.getBoundingClientRect().height, screen))
    }
    decide()
    const resize = new ResizeObserver(decide)
    resize.observe(element)
    window.addEventListener('resize', decide)
    return () => {
      resize.disconnect()
      window.removeEventListener('resize', decide)
    }
  }, [])

  /*
   * ⚠️ THE ELEMENT IS RENDERED ONLY AFTER THE LIBRARY HAS LOADED, NOT WHILE IT LOADS. Rendered
   * any earlier, `<model-viewer src>` sits in the page as an unknown tag; model-viewer's module
   * defines the element as it evaluates, the waiting tag upgrades on the spot and fetches its
   * model — all before `loadLibrary`'s `.then` sets `meshoptDecoderLocation`. Every production
   * GLB is Meshopt-compressed, so every one failed ("setMeshoptDecoder must be called before
   * loading compressed files") and the home page showed only the picture. Found 2026-09-29
   * against a copy of production; `e2e/liveGarment.spec.ts` now loads a real compressed model.
   */
  /*
   * ⚠️ COUNTED, AND NEVER WITHOUT AN END (24 Dec 2026). model-viewer fetched the file itself, so the
   * page could only say "Loading 3D…": 8 s on a phone on a fast line, about 28 s on Slow 4G for a
   * middling garment, and for ever when the bytes stopped. It is the garment pages' own download now
   * (`downloadWithRetries`): real percent, three tries, then "Try again". It starts beside the
   * library, not after it. A `blob:` address is new each time, so model-viewer never answers a retry
   * from the failure it keeps for an address (CachingGLTFLoader.preload, 4.4.0).
   */
  const [percent, setPercent] = useState<number | null>(null)
  const [src, setSrc] = useState<string>()
  const run = useRef<AbortController | null>(null)
  const decodeLimit = useRef(0)

  const start = useCallback(() => {
    run.current?.abort()
    const controller = new AbortController()
    run.current = controller
    const { signal } = controller
    setPercent(null)
    setPhase('preparing')
    const file = downloadWithRetries(model.url, {
      signal,
      progressIntervalMs: 250,
      onAttempt: () => setPercent(null),
      onProgress: ({ loaded, total }) => setPercent(total ? uploadPercent(loaded, total) : null),
    })
    Promise.all([file, loadLibrary()]).then(
      ([blob]) => {
        if (signal.aborted) return
        setSrc(URL.createObjectURL(blob))
        setPhase('loading')
      },
      () => {
        if (signal.aborted) return
        controller.abort()
        setPhase('failed')
      },
    )
  }, [model.url])

  useEffect(() => () => run.current?.abort(), [])
  useEffect(() => {
    if (!src) return
    return () => URL.revokeObjectURL(src)
  }, [src])

  // A model that never appears ends in "Try again". Hidden tabs draw nothing, so they do not count.
  useEffect(() => {
    if (phase !== 'loading') return
    let left = DECODE_LIMIT_MS
    decodeLimit.current = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return
      left -= 1000
      if (left <= 0) setPhase('failed')
    }, 1000)
    return () => window.clearInterval(decodeLimit.current)
  }, [phase])

  // The signal came back: try again by itself, as the garment pages do (Stage.tsx).
  useEffect(() => {
    if (phase !== 'failed') return
    window.addEventListener('online', start)
    return () => window.removeEventListener('online', start)
  }, [phase, start])

  // The pressed button leaves the page, and the keyboard's place with it, so the frame takes it:
  // the next Tab goes into the garment (Stitch, 23 Dec 2026: focus fell back to the page's top).
  const startFromButton = () => {
    layer.current?.focus({ preventScroll: true })
    start()
  }

  /*
   * ⚠️ REDUCED MOTION IS FOLLOWED LIVE, NOT READ ONCE (site check-up, 2026-10-22). It was read when
   * the model was prepared, so switching "Reduce motion" on mid-visit left the garment turning until
   * a reload; `OrderStagesList` and `ProductsFilm` already listen for `change`. A state, not just the
   * ref, so the model's `auto-rotate` attribute is drawn again the moment the setting flips (back
   * too). Declared before the loading effect, so the first read still comes first.
   */
  useEffect(() => {
    if (navigator.webdriver) return
    setReducedMotion(isMotionReduced())
    return subscribeMotion(setReducedMotion)
  }, [])

  useEffect(() => {
    if (navigator.webdriver) return
    if (autoStartOnMount) {
      start()
      return
    }
    const connection = (navigator as Navigator & { connection?: ConnectionHint }).connection
    const coarse =
      typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
    if (!autoLoadAllowed(connection) || coarse) {
      setPhase('offer')
      return
    }
    const element = layer.current
    if (!element) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        start()
      },
      { rootMargin: '100% 0px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [autoStartOnMount, start])

  const { fieldOfView } = model.camera
  const parsedFov = parseFieldOfViewDeg(fieldOfView)
  const maxFovRef = useRef(parsedFov ?? DEFAULT_MAX_FOV_DEG)
  useEffect(() => {
    maxFovRef.current = parsedFov ?? DEFAULT_MAX_FOV_DEG
  }, [parsedFov])

  const syncZoomBounds = useCallback((mv: ModelViewerElement | null) => {
    if (!mv) return
    const current = mv.getFieldOfView?.()
    if (typeof current !== 'number' || !Number.isFinite(current)) return
    if (current > maxFovRef.current) maxFovRef.current = current
    const nextBounds = fieldOfViewBounds(current, { maxDeg: maxFovRef.current })
    setZoomBounds((prev) => mergeZoomBounds(prev, nextBounds))
  }, [])

  const stepTurn = useCallback((direction: -1 | 1) => {
    const mv = viewer.current
    if (!mv) return
    setTouched(true)
    const orbit = mv.getCameraOrbit?.()
    if (!orbit) return
    mv.cameraOrbit = stepCameraOrbit(orbit, direction * DEFAULT_ORBIT_STEP_DEG, 0).orbit
    if (reduced.current) mv.jumpCameraToGoal?.()
  }, [])

  const stepZoom = useCallback((direction: 'in' | 'out') => {
    const mv = viewer.current
    if (!mv) return
    setTouched(true)
    const current = mv.getFieldOfView?.() ?? maxFovRef.current
    if (current > maxFovRef.current) maxFovRef.current = current
    const next = stepFieldOfView(current, direction, { maxDeg: maxFovRef.current })
    mv.fieldOfView = next.fieldOfView
    const nextBounds = fieldOfViewBounds(next.fovDeg, { maxDeg: maxFovRef.current })
    setZoomBounds((prev) => mergeZoomBounds(prev, nextBounds))
    if (reduced.current) mv.jumpCameraToGoal?.()
  }, [])

  const resetView = useCallback(() => {
    const mv = viewer.current
    if (!mv) return
    setTouched(true)
    if (view) {
      aimAt(mv, view)
    } else {
      mv.cameraOrbit = model.camera.orbit
      mv.cameraTarget = model.camera.target
      mv.fieldOfView = model.camera.fieldOfView
    }
    const nextBounds = fieldOfViewBounds(maxFovRef.current, { maxDeg: maxFovRef.current })
    setZoomBounds((prev) => mergeZoomBounds(prev, nextBounds))
    if (reduced.current) mv.jumpCameraToGoal?.()
  }, [model.camera.fieldOfView, model.camera.orbit, model.camera.target, view])

  const attach = useCallback(
    (element: HTMLElement | null) => {
      if (!element) return
      const mv = element as ModelViewerElement
      viewer.current = mv
      const bias = () => {
        const materials = mv.model?.materials
        if (!materials) return
        applyDecalDepthBias(materials, (m) => correlatedThreeMaterials(m))
        askForFrame(materials)
      }
      // model-viewer's paused draw loop, from `before-render` until the first frame may be drawn.
      let resume: (() => void) | null = null
      const onLoad = () => {
        window.clearInterval(decodeLimit.current)
        const name = chosen.current
        if (name && mv.availableVariants?.includes(name)) {
          mv.variantName = name
        }
        const dimensions = mv.getDimensions?.()
        if (dimensions) {
          installAdaptiveNearPlane(
            internalCamera(mv),
            () => mv.getCameraOrbit?.().radius ?? 0,
            openedNow.current?.reach ?? boundingRadius(dimensions),
          )
        }
        if (openedNow.current) {
          // Loaded, then held still at the chosen view: the movement runs only when a view is chosen.
          mv.play?.()
          mv.pause?.()
          openTo(mv, openedNow.current.view, true)
        }
        syncZoomBounds(mv)
        bias()
        /*
         * ⚠️ THE FIRST FRAME IS DRAWN ON SCREEN, ITS SHADERS COMPILED FIRST (audit of 28 Nov 2026: a
         * task of about 1.2 s mid-scroll as this started). `before-render` paused model-viewer's loop;
         * it starts again once the shaders have compiled in parallel (at most `COMPILE_HOLD_MS`) and the
         * block is on screen, so model-viewer draws straight into its canvas instead of drawing off
         * screen and copying the frame, which held the page while every shader compiled.
         * lib/render/firstFrame.ts has the profile. The still stays until the garment is drawn.
         */
        const show = () => {
          resume?.()
          resume = null
          setPhase('shown')
        }
        const box = layer.current
        if (!resume || !box) return show()
        const compiled = Promise.race([
          compileFirst(mv),
          new Promise<void>((done) => setTimeout(done, COMPILE_HOLD_MS)),
        ])
        Promise.all([compiled, onScreen(box)]).then(show)
      }
      // Before model-viewer's first draw (`load` comes after it): hold the draw (see `onLoad`).
      const onBeforeRender = () => {
        resume ??= pauseRendering(mv)
      }
      const onError = () => setPhase('failed')
      // A press is a touch even before it moves anything; the arrow keys report as a camera change.
      let pressedAt: { x: number; y: number } | null = null
      const onPress = (event: PointerEvent) => {
        setTouched(true)
        pressedAt = { x: event.clientX, y: event.clientY }
      }
      // A click that did not turn the garment switches zoom on, where a frame is drawn (the header).
      // Probed at the first click, not on load, and once.
      let draws: boolean | undefined
      const zoomOn = () => {
        draws ??= webglAvailable()
        if (draws) setZoom(true)
      }
      const onClick = (event: MouseEvent) => {
        const moved = pressedAt
          ? Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y)
          : 0
        pressedAt = null
        if (moved <= CLICK_SLOP_PX) zoomOn()
      }
      const onKey = (event: KeyboardEvent) => {
        if (event.key === 'Enter') zoomOn()
      }
      // A mouse leaving the garment hands the wheel back to the page; a finger never "leaves".
      // Moving onto the embedded controls pill inside `.live-garment` keeps zoom on.
      const onLeave = (event: PointerEvent) => {
        if (
          event.pointerType === 'mouse' &&
          !layer.current?.contains(event.relatedTarget as Node | null)
        ) {
          setZoom(false)
        }
      }
      const onCameraChange = (event: Event) => {
        if ((event as CustomEvent<{ source?: string }>).detail?.source === 'user-interaction') {
          setTouched(true)
        }
        syncZoomBounds(mv)
      }
      mv.addEventListener('before-render', onBeforeRender)
      mv.addEventListener('load', onLoad)
      mv.addEventListener('variant-applied', bias)
      mv.addEventListener('error', onError)
      mv.addEventListener('pointerdown', onPress)
      mv.addEventListener('click', onClick)
      mv.addEventListener('keydown', onKey)
      mv.addEventListener('pointerleave', onLeave)
      mv.addEventListener('camera-change', onCameraChange)
      const stopPinch = followPinch(mv, { home: fieldOfView, onZoom: () => setTouched(true) })
      return () => {
        stopPinch()
        mv.removeEventListener('before-render', onBeforeRender)
        resume?.()
        mv.removeEventListener('load', onLoad)
        mv.removeEventListener('variant-applied', bias)
        mv.removeEventListener('error', onError)
        mv.removeEventListener('pointerdown', onPress)
        mv.removeEventListener('click', onClick)
        mv.removeEventListener('keydown', onKey)
        mv.removeEventListener('pointerleave', onLeave)
        mv.removeEventListener('camera-change', onCameraChange)
        viewer.current = null
      }
    },
    [syncZoomBounds, fieldOfView],
  )

  useEffect(() => {
    if (phase !== 'shown') pressHoldRef.current.cancel()
  }, [phase])

  useEffect(() => () => pressHoldRef.current.cancel(), [])

  const turnLeftHandlers = pressHoldRef.current.bind(() => stepTurn(-1))
  const turnRightHandlers = pressHoldRef.current.bind(() => stepTurn(1))
  const zoomOutHandlers = pressHoldRef.current.bind(
    () => stepZoom('out'),
    () => zoomBoundsRef.current.canZoomOut,
  )
  const zoomInHandlers = pressHoldRef.current.bind(
    () => stepZoom('in'),
    () => zoomBoundsRef.current.canZoomIn,
  )

  const live = phase === 'loading' || phase === 'shown'
  return (
    <div
      className="live-garment"
      ref={layer}
      tabIndex={-1}
      data-phase={phase}
      data-zoom={zoom ? '' : undefined}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') setZoom(false)
      }}
      // Our smooth scroll leaves the wheel to the garment while zoom is on (SmoothScroll.tsx).
      {...(zoom ? { [KEEP_WHEEL_ATTRIBUTE]: '' } : {})}
    >
      {live
        ? createElement(
            'model-viewer',
            {
              ref: attach,
              className: 'live-garment__model',
              src,
              alt: ru ? RU_PROOF_WORDS.modelAlt(label) : `${label}, a 3D model you can turn`,
              'camera-controls': '',
              'camera-orbit': model.camera.orbit,
              'camera-target': model.camera.target,
              'field-of-view': model.camera.fieldOfView,
              // The garment pages' limit, and the one the + button already counts to
              // (`fieldOfViewBounds`); model-viewer's own 12deg stopped a zoom at 2.5x.
              'min-field-of-view': '1deg',
              ...(zoom ? {} : { 'disable-zoom': '' }),
              'disable-pan': '',
              'disable-tap': '',
              'interaction-prompt': 'none',
              // A pinch needs every finger once zoom is on; until then the page keeps its swipe.
              'touch-action': zoom ? 'none' : touchAction,
              ...(opened
                ? {
                    'animation-name': opened.animation,
                    // Past the closed ball's own frame, which is model-viewer's limit.
                    'max-camera-orbit': 'auto auto 6m',
                  }
                : {}),
              ...(reducedMotion || touched || opened
                ? {}
                : { 'auto-rotate': '', 'auto-rotate-delay': '0', 'rotation-per-second': '12deg' }),
              'interpolation-decay': reducedMotion ? 1 : LIVE_RENDER.cameraDecayMs,
              'shadow-intensity': LIVE_RENDER.shadowIntensity,
              'shadow-softness': LIVE_RENDER.shadowSoftness,
              'environment-image': LIVE_RENDER.environmentImage,
              'tone-mapping': LIVE_RENDER.toneMapping,
              exposure: LIVE_RENDER.exposure,
              loading: 'eager',
              reveal: 'auto',
            },
            // Empty, so the centre of the garment is the garment's own (the header).
            createElement('span', { slot: 'pan-target' }),
          )
        : null}
      {phase === 'shown' && !zoom && touchAction === 'none' ? (
        <>
          <span className="live-garment__scroll live-garment__scroll--start" aria-hidden="true" />
          <span className="live-garment__scroll live-garment__scroll--end" aria-hidden="true" />
        </>
      ) : null}
      {live ? (
        // The dye's canvas (dyePlayer.ts): a copy of what is already on screen, so hidden from screen
        // readers; it never takes the pointer, so a drag during a change turns the garment.
        // biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas has no tabindex and takes no focus (the garment pages' colour canvas and the website's globe carry the same note).
        <canvas className="dye-layer" ref={dye} aria-hidden="true" />
      ) : null}
      {phase === 'shown' && !touched ? (
        // The garment pages' hint (`.stage__hint` in apps/viewer), in this page's words. Hidden from
        // screen readers as that one is: the model's own label already says it can be turned.
        <p className="live-garment__hint" aria-hidden="true">
          <svg viewBox="0 0 24 24" focusable="false">
            <title>{ru ? RU_PROOF_WORDS.turn : 'Turn'}</title>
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
          {ru ? RU_PROOF_WORDS.dragToTurn : 'Drag to turn'}
        </p>
      ) : null}
      {phase === 'shown' ? (
        <div
          className="viewer-ctrl-pill viewer-ctrl-pill--embedded live-garment__controls"
          role="group"
          aria-label={ru ? RU_PROOF_WORDS.controls : '3D garment controls'}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            className="viewer-ctrl-btn"
            aria-label={ru ? RU_PROOF_WORDS.turnLeft : 'Turn garment left'}
            {...turnLeftHandlers}
          >
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
              <path
                d="M10 3.5L5.5 8l4.5 4.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <button
            type="button"
            className="viewer-ctrl-btn"
            aria-label={ru ? RU_PROOF_WORDS.turnRight : 'Turn garment right'}
            {...turnRightHandlers}
          >
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
              <path
                d="M6 3.5L10.5 8 6 12.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <button
            ref={resetButton}
            type="button"
            className="viewer-ctrl-btn"
            aria-label={ru ? RU_PROOF_WORDS.resetView : 'Reset garment view'}
            onClick={(event) => {
              event.stopPropagation()
              resetView()
            }}
          >
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
              <path
                d="M3.5 8a4.5 4.5 0 1 1 1.3 3.2M3.5 11.5v-3h3"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <button
            type="button"
            className="viewer-ctrl-btn"
            aria-label={ru ? RU_PROOF_WORDS.zoomOut : 'Zoom out'}
            aria-disabled={!zoomBounds.canZoomOut || undefined}
            {...zoomOutHandlers}
          >
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
              <path
                d="M3.5 8h9"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
          <button
            type="button"
            className="viewer-ctrl-btn"
            aria-label={ru ? RU_PROOF_WORDS.zoomIn : 'Zoom in'}
            aria-disabled={!zoomBounds.canZoomIn || undefined}
            {...zoomInHandlers}
          >
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
              <path
                d="M8 3.5v9M3.5 8h9"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      ) : null}
      <span className="visually-hidden" role="status" aria-live="polite">
        {zoomAnnouncement}
      </span>
      {phase === 'offer' ? (
        <button
          type="button"
          className="btn btn--ghost live-garment__offer"
          onClick={startFromButton}
        >
          {ru ? RU_PROOF_WORDS.turnIn3d : 'Turn it in 3D'}
        </button>
      ) : null}
      {/* Always in the page: a message area that arrives with its words already in it is often not read out. */}
      <div role="status">
        {phase === 'preparing' || phase === 'loading' ? (
          <div className="live-garment__status">
            <span>
              {phase === 'preparing'
                ? ru
                  ? RU_PROOF_WORDS.loading3d
                  : 'Loading 3D…'
                : ru
                  ? RU_PROOF_WORDS.preparing3d
                  : 'Preparing 3D…'}
            </span>
            {/* For the eye: a screen reader would be read every step of it. */}
            {phase === 'preparing' && percent !== null ? (
              <span className="live-garment__percent" aria-hidden="true">{`${percent}%`}</span>
            ) : null}
            <span
              className="live-garment__bar"
              aria-hidden="true"
              style={{ scale: `${phase === 'preparing' ? (percent ?? 0) / 100 : 1} 1` }}
            />
          </div>
        ) : null}
        {phase === 'failed' ? (
          <div className="live-garment__status live-garment__status--error">
            <span>{ru ? RU_PROOF_WORDS.loadFailed : '3D view could not load.'}</span>
            <button
              type="button"
              className="btn btn--ghost live-garment__retry"
              onClick={startFromButton}
            >
              {ru ? RU_PROOF_WORDS.tryAgain : 'Try again'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  )
}

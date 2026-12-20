import { Dialog } from '@base-ui/react/dialog'
import { containedBox, playDye, readDyeTiming, type ViewerColourway } from '@run-apparel/shared'
import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { posterPicture } from '../lib/garmentContour'
import {
  type Box,
  IDENTITY,
  MAX_SCALE,
  panBy,
  swipeStepDirection,
  toggleZoomAt,
  type View,
  zoomAt,
} from '../lib/zoomPan'
import { russian } from '../lib/locale'
import { useStatusAnnouncement } from '../lib/useStatusAnnouncement'
import { words } from '../lib/words'
import { StatusLiveRegion } from './StatusLiveRegion'
// Loaded with this lazy chunk only — see the header of hd-image.css.
import '../styles/hd-image.css'

interface HdImageDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  productName: string
  colourways: ViewerColourway[]
  selected: ViewerColourway
  onSelectColourway?: (colourway: ViewerColourway) => void
  returnFocusTo: RefObject<HTMLButtonElement | null>
}

/** A second tap within this long, and this close, is a double-tap. */
const DOUBLE_TAP_MS = 300
const DOUBLE_TAP_SLOP_PX = 30
/** A press that moves further than this is a drag, never a tap. */
const TAP_SLOP_PX = 10
/** One wheel notch (deltaY 100) zooms ~16%. */
const WHEEL_ZOOM_RATE = 0.0015
/** Invalidate the cached viewport origin after a wheel burst settles. */
const WHEEL_IDLE_MS = 150
const KEY_ZOOM = 1.5
const KEY_PAN_PX = 48

interface ControlBounds {
  zoomed: boolean
  atMaxZoom: boolean
  canPanLeft: boolean
  canPanRight: boolean
  canPanUp: boolean
  canPanDown: boolean
}

function computeControlBounds(view: View, box: Box, failed: boolean): ControlBounds {
  const zoomed = !failed && view.scale > 1
  const atMaxZoom = failed || view.scale >= MAX_SCALE
  const minX = box.width - box.width * view.scale
  const minY = box.height - box.height * view.scale
  return {
    zoomed,
    atMaxZoom,
    canPanLeft: zoomed && view.x < -0.01,
    canPanRight: zoomed && view.x > minX + 0.01,
    canPanUp: zoomed && view.y < -0.01,
    canPanDown: zoomed && view.y > minY + 0.01,
  }
}

function sameControlBounds(a: ControlBounds, b: ControlBounds): boolean {
  return (
    a.zoomed === b.zoomed &&
    a.atMaxZoom === b.atMaxZoom &&
    a.canPanLeft === b.canPanLeft &&
    a.canPanRight === b.canPanRight &&
    a.canPanUp === b.canPanUp &&
    a.canPanDown === b.canPanDown
  )
}

/** Fit a w×h picture inside a frame, keeping its shape. */
function fitInside(width: number, height: number, frame: Box): Box {
  if (width <= 0 || height <= 0 || frame.width <= 0 || frame.height <= 0)
    return { width: 0, height: 0 }
  const scale = Math.min(frame.width / width, frame.height / height)
  return { width: Math.floor(width * scale), height: Math.floor(height * scale) }
}

/**
 * The HD studio render, full screen, with pinch / double-tap / wheel zoom and pan
 * (2026-09-27). Loaded lazily by `HdImageButton` — nothing here is in the entry chunk.
 *
 * Built on base-ui's Dialog (docs/DECISION-UI-LIBRARIES.md: "a dialog that traps
 * focus" is exactly what that decision reserves it for): Escape, the focus trap, the
 * scroll lock and the screen-reader announcement come from it. The gestures are ours.
 *
 * ⚠️ THE PICTURE ARRIVES IN TWO LAYERS. The colour's poster, already in the browser's
 * cache from the page, is drawn blurred at once; the render fades in over it when it
 * has decoded. Both sit in a box sized from the render's own width and height, so
 * nothing moves when the sharp one lands.
 */
export default function HdImageDialog({
  open,
  onOpenChange,
  productName,
  colourways,
  selected,
  onSelectColourway,
  returnFocusTo,
}: HdImageDialogProps) {
  const render = selected.render
  const withRenders = colourways.filter((c) => c.render !== null)
  const index = withRenders.findIndex((c) => c.slug === selected.slug)
  const canStep = onSelectColourway !== undefined && withRenders.length > 1 && index >= 0

  /*
   * ⚠️ STATE, NOT A REF. base-ui's Portal mounts its children a render AFTER this
   * component commits, and re-renders only its own subtree when it does — so an effect
   * reading `ref.current` ran once, found null, and never ran again: the frame measured
   * 0×0 and the picture never drew (caught by hd-image.spec.ts on all four engines).
   * A state setter as the ref re-renders THIS component the moment the node exists.
   */
  const [frameEl, setFrameEl] = useState<HTMLDivElement | null>(null)
  const [frame, setFrame] = useState<Box>({ width: 0, height: 0 })
  const [controlBounds, setControlBounds] = useState<ControlBounds>(() =>
    computeControlBounds(IDENTITY, { width: 0, height: 0 }, false),
  )
  const controlBoundsRef = useRef<ControlBounds>(controlBounds)
  controlBoundsRef.current = controlBounds
  const [loaded, setLoaded] = useState(false)
  const {
    message: actionStatus,
    announce: announceAction,
    clear: clearActionStatus,
  } = useStatusAnnouncement()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const closeRef = useRef<HTMLButtonElement | null>(null)
  const viewRef = useRef<View>(IDENTITY)
  // True only for a discrete jump (double-tap, a key), so a finger drag is never eased.
  const animateRef = useRef(false)
  const failedRef = useRef(failed)
  failedRef.current = failed
  const transformLayerRef = useRef<HTMLDivElement | null>(null)
  const viewportRectRef = useRef<{ left: number; top: number } | null>(null)
  const wheelIdleTimerRef = useRef<number | null>(null)

  const renderWidth = render?.width ?? 0
  const renderHeight = render?.height ?? 0
  const box = useMemo(
    () => fitInside(renderWidth, renderHeight, { width: frame.width, height: frame.height }),
    [renderWidth, renderHeight, frame.width, frame.height],
  )
  const boxRef = useRef<Box>(box)
  boxRef.current = box

  const syncControlBounds = useCallback(
    (nextView: View, nextFailed: boolean, nextBox: Box = boxRef.current) => {
      const nextBounds = computeControlBounds(nextView, nextBox, nextFailed)
      if (sameControlBounds(controlBoundsRef.current, nextBounds)) return
      controlBoundsRef.current = nextBounds
      setControlBounds(nextBounds)
    },
    [],
  )

  const writeLayerStyle = useCallback((next: View, shouldAnimate: boolean) => {
    const layer = transformLayerRef.current
    if (!layer) return
    if (shouldAnimate) {
      layer.dataset.animate = 'true'
    } else {
      delete layer.dataset.animate
    }
    layer.style.transform = `translate(${next.x}px, ${next.y}px) scale(${next.scale})`
  }, [])

  const applyView = useCallback(
    (next: View, shouldAnimate: boolean) => {
      const current = viewRef.current
      const viewUnchanged =
        next.scale === current.scale && next.x === current.x && next.y === current.y
      const animateUnchanged = shouldAnimate === animateRef.current
      if (viewUnchanged && animateUnchanged) return
      viewRef.current = next
      animateRef.current = shouldAnimate
      writeLayerStyle(next, shouldAnimate)
      syncControlBounds(next, failedRef.current)
    },
    [writeLayerStyle, syncControlBounds],
  )

  const readViewportOrigin = useCallback((el: HTMLDivElement | null) => {
    if (viewportRectRef.current) return viewportRectRef.current
    if (!el) return { left: 0, top: 0 }
    const rect = el.getBoundingClientRect()
    const origin = { left: rect.left, top: rect.top }
    viewportRectRef.current = origin
    return origin
  }, [])

  // A new colour starts fitted and un-loaded.
  const renderUrl = render?.url
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset whenever the picture changes
  useEffect(() => {
    failedRef.current = false
    applyView(IDENTITY, false)
    syncControlBounds(IDENTITY, false)
    setLoaded(false)
    setFailed(false)
    setAttempt(0)
  }, [renderUrl, applyView, syncControlBounds])

  useLayoutEffect(() => {
    const el = frameEl
    if (!el) return
    const measure = () => {
      // The frame's padding is not room for the picture.
      viewportRectRef.current = null
      const style = getComputedStyle(el)
      const padX = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight)
      const padY = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom)
      setFrame({ width: el.clientWidth - padX, height: el.clientHeight - padY })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [frameEl])

  useLayoutEffect(() => {
    viewportRectRef.current = null
    syncControlBounds(viewRef.current, failed, box)
  }, [box, failed, syncControlBounds])

  // ── The colour change ───────────────────────────────────────────────────
  /*
   * The full-screen view changes colour with the same dye as everywhere else (owner, 2026-10-26:
   * "Dye it too"), the way the HD picture in the 3D window does (Stage.tsx, `keepHdCopy`): React
   * swaps the render's address in place, so a copy is kept each time one loads, laid over the new
   * one, held until it has decoded, then soaked away from the arrow that asked for it.
   *
   * ⚠️ THE COPY IS SCREEN-SIZED, not the render's own: renders run to several thousand pixels a side,
   * and a full-size copy would hold tens of MB per colour on a phone for a picture drawn fitted.
   * That is also why a change while zoomed in swaps at once: the copy only holds the fitted picture,
   * and the view resets to fitted on every colour, so a dye there would start with a jump.
   */
  const renderRef = useRef<HTMLImageElement | null>(null)
  const dyeRef = useRef<HTMLCanvasElement | null>(null)
  const copyRef = useRef<{ url: string; canvas: HTMLCanvasElement } | null>(null)
  const shownRef = useRef<string | null>(null)
  /** Which arrow asked for the change (-1, 1), so the dye opens from it; `null` for none. */
  const stepRef = useRef<number | null>(null)

  const keepCopy = () => {
    failedRef.current = false
    setFailed(false)
    setLoaded(true)
    syncControlBounds(viewRef.current, false)
    const picture = renderRef.current
    const currentBox = boxRef.current
    if (!picture?.naturalWidth || !renderUrl || currentBox.width <= 0) return
    const scale = Math.min(1, (currentBox.width * window.devicePixelRatio) / picture.naturalWidth)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(picture.naturalWidth * scale)
    canvas.height = Math.round(picture.naturalHeight * scale)
    canvas.getContext('2d')?.drawImage(picture, 0, 0, canvas.width, canvas.height)
    copyRef.current = { url: renderUrl, canvas }
  }

  useLayoutEffect(() => {
    const before = shownRef.current
    shownRef.current = open ? (renderUrl ?? null) : null
    const delta = stepRef.current
    stepRef.current = null
    const picture = renderRef.current
    const layer = dyeRef.current
    const old = copyRef.current
    // Not when the view opens, and only from a copy of the picture that was actually showing.
    if (!open || !renderUrl || !before || before === renderUrl || !picture || !layer) return
    if (!old || old.url !== before || viewRef.current.scale !== 1) return
    const fitted = containedBox(
      { width: picture.offsetWidth, height: picture.offsetHeight },
      { top: 0, right: 0, bottom: 0, left: 0 },
      { width: old.canvas.width, height: old.canvas.height },
    )
    if (!fitted) return
    Object.assign(layer.style, {
      left: `${fitted.x}px`,
      top: `${fitted.y}px`,
      width: `${fitted.width}px`,
      height: `${fitted.height}px`,
    })
    const arrow =
      delta === null
        ? null
        : layer
            .closest('.hd-image')
            ?.querySelector(`[data-step="${delta}"]`)
            ?.getBoundingClientRect()
    const at = layer.getBoundingClientRect()
    // The new render must not fade in under the dye as well: it is decoded before the front opens.
    picture.setAttribute('data-dyeing', '')
    const run = playDye({
      layer,
      old: old.canvas,
      point: arrow
        ? { x: arrow.left + arrow.width / 2 - at.left, y: arrow.top + arrow.height / 2 - at.top }
        : null,
      swatch: selected.hexSwatch || null,
      kind: 'full',
      timing: readDyeTiming((token) => getComputedStyle(layer).getPropertyValue(token)),
      // `Promise.resolve`: a stand-in `decode` can return nothing (VIEWER-N, 20 Nov 2026).
      after: Promise.resolve(picture.decode()).catch(() => undefined),
    })
    run.finished.then(() => picture.removeAttribute('data-dyeing'))
    return () => {
      run.cancel()
      picture.removeAttribute('data-dyeing')
    }
  }, [open, renderUrl, selected.hexSwatch])

  const step = useCallback(
    (delta: number) => {
      if (!canStep || !onSelectColourway) return
      const nextIndex = (index + delta + withRenders.length) % withRenders.length
      const next = withRenders[nextIndex]
      if (!next) return
      stepRef.current = delta
      onSelectColourway(next)
      announceAction(words().announceHdColour(next.displayName, nextIndex + 1, withRenders.length))
    },
    [canStep, onSelectColourway, withRenders, index, announceAction],
  )

  // ── Gestures ────────────────────────────────────────────────────────────
  const [layerEl, setLayerEl] = useState<HTMLDivElement | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pressStart = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null)
  /**
   * ⚠️ WHICH KIND OF POINTER PRESSED LAST. iOS Safari can follow a touch double-tap with
   * its OWN `dblclick` once the page has turned off double-tap-to-zoom (touch-action:
   * none does). Handled by both paths, the pointer path zooms in and the dblclick zooms
   * straight back out — a double-tap that visibly does nothing. Playwright's phone
   * emulation never sends that dblclick, so only a guard written for it can hold; the
   * double-click path therefore answers to a mouse only.
   */
  const lastPointerType = useRef<string>('mouse')

  const local = (clientX: number, clientY: number) => {
    if (!layerEl) return { x: 0, y: 0 }
    const origin = readViewportOrigin(layerEl)
    return { x: clientX - origin.left, y: clientY - origin.top }
  }

  const pinchState = () => {
    const [a, b] = [...pointers.current.values()]
    if (!a || !b) return null
    return {
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    }
  }

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Firefox throws NotFoundError if pointerId is synthetic or already released.
    }
    if (pointers.current.size === 0 || !viewportRectRef.current) {
      const rect = event.currentTarget.getBoundingClientRect()
      viewportRectRef.current = { left: rect.left, top: rect.top }
    }
    lastPointerType.current = event.pointerType
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    pressStart.current =
      pointers.current.size === 1 ? { x: event.clientX, y: event.clientY, moved: false } : null
    applyView(viewRef.current, false)
  }

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const previous = pointers.current.get(event.pointerId)
    if (!previous) return
    const before = pinchState()
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const start = pressStart.current
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > TAP_SLOP_PX) {
      start.moved = true
    }
    const currentBox = boxRef.current
    if (pointers.current.size >= 2 && before) {
      const after = pinchState()
      if (!after || before.distance === 0) return
      const mid = local(after.mid.x, after.mid.y)
      const zoomed = zoomAt(viewRef.current, after.distance / before.distance, mid, currentBox)
      applyView(
        panBy(zoomed, after.mid.x - before.mid.x, after.mid.y - before.mid.y, currentBox),
        false,
      )
      return
    }
    applyView(
      panBy(viewRef.current, event.clientX - previous.x, event.clientY - previous.y, currentBox),
      false,
    )
  }

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const wasOnly = pointers.current.size === 1
    pointers.current.delete(event.pointerId)
    const start = pressStart.current
    pressStart.current = null
    if (!wasOnly || !start) return
    if (start.moved) {
      if (canStep) {
        const direction = swipeStepDirection(
          event.clientX - start.x,
          event.clientY - start.y,
          viewRef.current.scale,
        )
        if (direction !== 0) {
          lastTap.current = null
          step(direction)
        }
      }
      return
    }
    // Mouse double-clicks come through onDoubleClick; this is the touch and pen path.
    if (event.pointerType === 'mouse') return
    const now = event.timeStamp
    const tap = lastTap.current
    if (
      tap &&
      now - tap.t < DOUBLE_TAP_MS &&
      Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < DOUBLE_TAP_SLOP_PX
    ) {
      lastTap.current = null
      applyView(
        toggleZoomAt(viewRef.current, local(event.clientX, event.clientY), boxRef.current),
        true,
      )
      return
    }
    lastTap.current = { t: now, x: event.clientX, y: event.clientY }
  }

  const onPointerCancel = (event: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId)
    pressStart.current = null
  }

  useLayoutEffect(() => {
    if (!layerEl) return
    writeLayerStyle(viewRef.current, animateRef.current)
  }, [layerEl, writeLayerStyle])

  // A native listener, because React's wheel handler is passive and cannot stop the
  // browser's own page zoom on a trackpad pinch (which arrives as ctrl+wheel).
  useEffect(() => {
    const el = layerEl
    if (!el) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const origin = readViewportOrigin(el)
      if (wheelIdleTimerRef.current !== null) {
        window.clearTimeout(wheelIdleTimerRef.current)
      }
      wheelIdleTimerRef.current = window.setTimeout(() => {
        wheelIdleTimerRef.current = null
        viewportRectRef.current = null
      }, WHEEL_IDLE_MS)
      const point = { x: event.clientX - origin.left, y: event.clientY - origin.top }
      applyView(
        zoomAt(viewRef.current, Math.exp(-event.deltaY * WHEEL_ZOOM_RATE), point, boxRef.current),
        false,
      )
    }
    const invalidateRect = () => {
      viewportRectRef.current = null
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('resize', invalidateRect)
    return () => {
      el.removeEventListener('wheel', onWheel)
      window.removeEventListener('resize', invalidateRect)
      if (wheelIdleTimerRef.current !== null) {
        window.clearTimeout(wheelIdleTimerRef.current)
        wheelIdleTimerRef.current = null
      }
      viewportRectRef.current = null
    }
  }, [layerEl, applyView, readViewportOrigin])

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const currentView = viewRef.current
    const currentBox = boxRef.current
    const isZoomed = currentView.scale > 1
    const act = (next: View, announcement: string) => {
      event.preventDefault()
      applyView(next, true)
      announceAction(announcement)
    }
    switch (event.key) {
      case 'ArrowLeft':
        if (isZoomed) {
          return act(panBy(currentView, KEY_PAN_PX, 0, currentBox), words().announcePannedLeft)
        }
        event.preventDefault()
        return step(-1)
      case 'ArrowRight':
        if (isZoomed) {
          return act(panBy(currentView, -KEY_PAN_PX, 0, currentBox), words().announcePannedRight)
        }
        event.preventDefault()
        return step(1)
      case 'ArrowUp':
        if (isZoomed) {
          return act(panBy(currentView, 0, KEY_PAN_PX, currentBox), words().announcePannedUp)
        }
        return
      case 'ArrowDown':
        if (isZoomed) {
          return act(panBy(currentView, 0, -KEY_PAN_PX, currentBox), words().announcePannedDown)
        }
        return
    }
  }

  /*
   * ⚠️ THE KEYS ARE HEARD ON THE DOCUMENT, ON THE WAY DOWN, NOT ON THE POPUP. base-ui moves focus
   * into the view a frame after it opens (a microtask, then a frame: FloatingFocusManager.tsx), and
   * a key pressed in that frame lands on the button behind it. A handler on the popup never heard
   * it: an arrow pressed at once after opening was lost in 40 of 40 runs across the four engines
   * (2026-10-26), the same race that blocked a deploy on the factory viewer (#270). Capture,
   * because a key pressed inside the view does not bubble back to the document. The latest
   * handler sits in a ref, so the listener is added once per opening.
   */
  const keyHandler = useRef(onKeyDown)
  keyHandler.current = onKeyDown
  // Only while the view is drawn: with no render this component draws nothing (below).
  const drawn = open && render != null
  useEffect(() => {
    if (!drawn) {
      clearActionStatus()
      return
    }
    const onKey = (event: KeyboardEvent) => keyHandler.current(event)
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [drawn, clearActionStatus])

  if (!render) return null
  const poster = selected.poster
  // From the word table since 29 Nov 2026: this line typed its own English, so a Russian page's
  // dialog said "Studio render: … in …" while words().dialogName already held the Russian.
  const title = words().dialogName(productName, selected.displayName)
  const previous = canStep
    ? withRenders[(index - 1 + withRenders.length) % withRenders.length]
    : null
  const next = canStep ? withRenders[(index + 1) % withRenders.length] : null

  // Single-pointer zoom, reset, and four-way pan controls (WCAG 2.5.1 & 2.5.7).
  // Uses `aria-disabled="true"` with guarded handlers rather than HTML `disabled`: a focused
  // button that becomes `disabled` (e.g. Reset when pressed, or Zoom In / Pan at its edge)
  // drops browser focus to `document.body`, escaping the dialog's focus trap.
  const centre = { x: box.width / 2, y: box.height / 2 }
  const zoomed = !failed && controlBounds.zoomed
  const atMaxZoom = failed || controlBounds.atMaxZoom
  const canPanLeft = !failed && controlBounds.canPanLeft
  const canPanRight = !failed && controlBounds.canPanRight
  const canPanUp = !failed && controlBounds.canPanUp
  const canPanDown = !failed && controlBounds.canPanDown

  const retryPicture = () => {
    // Move focus before unmounting the retry button so focus never drops to <body> outside the trap.
    closeRef.current?.focus({ preventScroll: true })
    failedRef.current = false
    setFailed(false)
    setLoaded(false)
    setAttempt((previous) => previous + 1)
    syncControlBounds(viewRef.current, false)
  }

  const zoomIn = () => {
    if (atMaxZoom) return
    applyView(zoomAt(viewRef.current, KEY_ZOOM, centre, boxRef.current), true)
    announceAction(words().announceZoomedIn)
  }
  const zoomOut = () => {
    if (!zoomed) return
    applyView(zoomAt(viewRef.current, 1 / KEY_ZOOM, centre, boxRef.current), true)
    announceAction(words().announceZoomedOut)
  }
  const resetZoom = () => {
    if (!zoomed) return
    applyView(IDENTITY, true)
    announceAction(words().announceZoomReset)
  }
  const pan = (dx: number, dy: number, allowed: boolean, announcement: string) => {
    if (!allowed) return
    applyView(panBy(viewRef.current, dx, dy, boxRef.current), true)
    announceAction(announcement)
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="hd-image__backdrop" />
        <Dialog.Popup className="hd-image" finalFocus={returnFocusTo}>
          <div className="hd-image__bar">
            <Dialog.Title className="hd-image__title">{title}</Dialog.Title>
            <Dialog.Close
              ref={closeRef}
              className="hd-image__close"
              aria-label={words().closeRender}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
                <path
                  d="M3 3l10 10M13 3L3 13"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
              </svg>
            </Dialog.Close>
          </div>
          <Dialog.Description className="visually-hidden">
            {words().renderHelp}
            {canStep ? words().useArrows : ''}
          </Dialog.Description>

          {/* A tap on the empty space around the picture closes, as a tap on a
              backdrop would: the popup covers the whole screen, so base-ui's own
              outside-press never fires. `target === currentTarget` keeps a tap ON
              the picture (a zoom or a drag) from closing it. */}
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape and the close button are the keyboard route */}
          {/* biome-ignore lint/a11y/noStaticElementInteractions: a pointer convenience only */}
          <div
            className="hd-image__frame"
            ref={setFrameEl}
            onClick={(event) => {
              if (event.target === event.currentTarget) onOpenChange(false)
            }}
          >
            {failed ? (
              <div className="stage__picture-recovery">
                <p role="status">{words().pictureFailed}</p>
                <button type="button" className="stage__retry" onClick={retryPicture}>
                  {words().tryPictureAgain}
                </button>
              </div>
            ) : (
              box.width > 0 && (
                // biome-ignore lint/a11y/noStaticElementInteractions: a pinch/pan surface; the keyboard route is the footer zoom/pan buttons and arrow keys
                <div
                  ref={setLayerEl}
                  className="hd-image__viewport"
                  // The ring grows here, the cue that replaces its hidden `zoom-in` pointer once the
                  // dot and ring are drawn: a double-click zooms and a drag pans (polish F4).
                  data-cursor="pointer"
                  style={{ width: box.width, height: box.height }}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerCancel}
                  onDoubleClick={(event) => {
                    if (lastPointerType.current !== 'mouse') return
                    applyView(
                      toggleZoomAt(
                        viewRef.current,
                        local(event.clientX, event.clientY),
                        boxRef.current,
                      ),
                      true,
                    )
                  }}
                >
                  <div ref={transformLayerRef} className="hd-image__layer">
                    {poster && (
                      <img
                        className="hd-image__poster"
                        {...posterPicture(poster.url)}
                        alt=""
                        aria-hidden="true"
                        draggable={false}
                      />
                    )}
                    <img
                      key={`${render.url}:${attempt}`}
                      ref={renderRef}
                      className="hd-image__render"
                      data-loaded={loaded ? 'true' : undefined}
                      src={render.url}
                      // The CMS types a render's alt in English: a Russian page says it from the word
                      // table instead (29 Nov 2026); an English page keeps the typed one.
                      alt={
                        (!russian() && render.alt) ||
                        words().studioRenderAlt(productName, selected.displayName)
                      }
                      width={render.width ?? undefined}
                      height={render.height ?? undefined}
                      decoding="async"
                      draggable={false}
                      onLoad={keepCopy}
                      onError={() => {
                        failedRef.current = true
                        setLoaded(false)
                        setFailed(true)
                        applyView(IDENTITY, false)
                        syncControlBounds(IDENTITY, true)
                      }}
                    />
                    {/* The colour change (keepCopy, above): a copy of what is already on screen. */}
                    {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas has no tabindex and takes no focus (as the stage's dye canvas). */}
                    <canvas ref={dyeRef} className="dye-layer hd-image__dye" aria-hidden="true" />
                  </div>
                </div>
              )
            )}
            <p className="hd-image__status" role="status">
              {loaded || failed ? '' : words().loadingHd}
            </p>
          </div>

          <div className="hd-image__footer">
            {canStep && previous && next && (
              <div className="hd-image__steps">
                <button
                  type="button"
                  className="hd-image__step"
                  data-step="-1"
                  aria-label={words().previousColour(previous.displayName)}
                  onClick={() => step(-1)}
                >
                  <svg
                    viewBox="0 0 16 16"
                    width="16"
                    height="16"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                  </svg>
                </button>
                <span className="hd-image__count" aria-hidden="true">
                  {`${index + 1} / ${withRenders.length}`}
                </span>
                <button
                  type="button"
                  className="hd-image__step"
                  data-step="1"
                  aria-label={words().nextColour(next.displayName)}
                  onClick={() => step(1)}
                >
                  <svg
                    viewBox="0 0 16 16"
                    width="16"
                    height="16"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                  </svg>
                </button>
              </div>
            )}

            <div className="hd-image__controls" role="group" aria-label={words().zoomPanControls}>
              <div className="hd-image__control-group">
                <button
                  type="button"
                  className="hd-image__control"
                  aria-label={words().zoomIn}
                  aria-disabled={atMaxZoom ? 'true' : undefined}
                  onClick={zoomIn}
                >
                  <svg
                    viewBox="0 0 16 16"
                    width="16"
                    height="16"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" strokeWidth="1.5" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="hd-image__control"
                  aria-label={words().zoomOut}
                  aria-disabled={!zoomed ? 'true' : undefined}
                  onClick={zoomOut}
                >
                  <svg
                    viewBox="0 0 16 16"
                    width="16"
                    height="16"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path d="M3 8h10" fill="none" stroke="currentColor" strokeWidth="1.5" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="hd-image__control"
                  aria-label={words().zoomReset}
                  aria-disabled={!zoomed ? 'true' : undefined}
                  onClick={resetZoom}
                >
                  <svg
                    viewBox="0 0 16 16"
                    width="16"
                    height="16"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path
                      d="M3.5 8a4.5 4.5 0 1 0 1.3-3.2L3 6.5M3 3v3.5h3.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    />
                  </svg>
                </button>
              </div>
              <div className="hd-image__control-group">
                <button
                  type="button"
                  className="hd-image__control"
                  aria-label={words().panLeft}
                  aria-disabled={!canPanLeft ? 'true' : undefined}
                  onClick={() => pan(KEY_PAN_PX, 0, canPanLeft, words().announcePannedLeft)}
                >
                  <svg
                    viewBox="0 0 16 16"
                    width="16"
                    height="16"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path
                      d="M13 8H3M7.5 3.5L3 8l4.5 4.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  className="hd-image__control"
                  aria-label={words().panUp}
                  aria-disabled={!canPanUp ? 'true' : undefined}
                  onClick={() => pan(0, KEY_PAN_PX, canPanUp, words().announcePannedUp)}
                >
                  <svg
                    viewBox="0 0 16 16"
                    width="16"
                    height="16"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path
                      d="M8 13V3M3.5 7.5L8 3l4.5 4.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  className="hd-image__control"
                  aria-label={words().panDown}
                  aria-disabled={!canPanDown ? 'true' : undefined}
                  onClick={() => pan(0, -KEY_PAN_PX, canPanDown, words().announcePannedDown)}
                >
                  <svg
                    viewBox="0 0 16 16"
                    width="16"
                    height="16"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path
                      d="M8 3v10M3.5 8.5L8 13l4.5-4.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  className="hd-image__control"
                  aria-label={words().panRight}
                  aria-disabled={!canPanRight ? 'true' : undefined}
                  onClick={() => pan(-KEY_PAN_PX, 0, canPanRight, words().announcePannedRight)}
                >
                  <svg
                    viewBox="0 0 16 16"
                    width="16"
                    height="16"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path
                      d="M3 8h10M8.5 3.5L13 8l-4.5 4.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    />
                  </svg>
                </button>
              </div>
            </div>
          </div>
          {/* Always mounted inside Dialog.Popup so assistive technology inside the modal focus
              scope hears zoom, pan, reset, and colourway announcements without writing into the
              visible `.hd-image__status` loading indicator. */}
          <StatusLiveRegion message={actionStatus} data-hd-action-live="" />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

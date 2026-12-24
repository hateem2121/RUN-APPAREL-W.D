import { MIN_FOV_DEG, parseFieldOfViewDeg, scaleFieldOfView } from './viewerCamera.ts'

/**
 * Zoom that follows the fingers, for every garment drawn in `<model-viewer>` and for the full-screen
 * HD picture (owner, 24 Dec 2026: pinch zoom "feels too slow").
 *
 * WHY model-viewer's OWN ZOOM IS SWITCHED OFF. Measured on the live site that day, fingers asking for
 * 2.00x (model-viewer 4.4.0, `lib/three-components/SmoothControls.js`):
 *
 *     trackpad, 1440x900 .......... 1.12x   a wheel moves the view by `deltaY * 0.04 / 30`, but browsers
 *                                           send a pinch as `deltaY = -100 * ln(scale)`: 7.5x too little
 *     phone, 320 / 390 / 834 px ... 3.21x / 1.72x / 1.58x   it counts pixels over the stage's height,
 *                                           so the same pinch means something else on every screen
 *     pinch in, then back ......... 0.50x   zooming in moves the camera nearer, zooming out sends it to
 *                                           `max-camera-orbit`, not back to where it was
 *
 * No single `zoom-sensitivity` can put those right (a trackpad needs about 6.4, that phone about 1.3), so
 * it is 0: the library still claims the gesture, stops the page's own zoom and pans, and adds no zoom
 * of its own. The zoom is written to `field-of-view`, as the + and − buttons do. The camera stays where
 * it is, so the way back ends exactly where the way in began.
 */

/** The browsers' law for a trackpad pinch: `scale = exp(-deltaY / 100)` (Chromium's `touchpad_pinch_event_queue.cc`; Firefox copies it on a Mac). */
const PINCH_WHEEL_UNIT = 100

/** The most one Ctrl + wheel event may zoom, as Chromium's own PDF viewer: a mouse notch is deltaY 100, or 2.7x by the law above. */
const PINCH_EVENT_MAX = 1.25

/** Every other zooming wheel (⌘ + wheel, a plain one over the HD picture): one notch is 16%. */
const WHEEL_ZOOM_RATE = 0.0015

/** One Page Up or Page Down press: model-viewer's own step, 4% of the view angle, as size. */
const KEY_ZOOM = 1.05

/** model-viewer's own `field-of-view` when the page says `auto`. */
const AUTO_FOV_DEG = 30

/** How many times larger this wheel event asks the picture to be. */
export function wheelZoomScale(event: { deltaY: number; ctrlKey: boolean }): number {
  if (!event.ctrlKey) return Math.exp(-event.deltaY * WHEEL_ZOOM_RATE)
  const asked = Math.exp(-event.deltaY / PINCH_WHEEL_UNIT)
  return Math.min(PINCH_EVENT_MAX, Math.max(1 / PINCH_EVENT_MAX, asked))
}

/** What is read off a wheel, a key or a pointer event. No DOM lib here: Workers use this package too. */
type InputEvent = {
  defaultPrevented: boolean
  deltaY: number
  ctrlKey: boolean
  key: string
  pointerId: number
  pointerType: string
  isPrimary: boolean
  clientX: number
  clientY: number
}

/** As much of `<model-viewer>` as this touches. */
type ZoomableModel = {
  fieldOfView?: string
  zoomSensitivity?: number
  disableZoom?: boolean
  addEventListener(type: string, listener: (event: InputEvent) => void): void
  removeEventListener(type: string, listener: (event: InputEvent) => void): void
}

/**
 * Zoom `mv` with the fingers until the returned function is called. `home` is the opening
 * `field-of-view`, the furthest out a visitor can go (where the − button stops too); `onZoom` runs
 * after each step, because the library now reports the move as the page's, not the visitor's.
 */
export function followPinch(
  mv: ZoomableModel,
  { home, onZoom }: { home: string; onZoom: () => void },
): () => void {
  mv.zoomSensitivity = 0
  const homeDeg = parseFieldOfViewDeg(home, AUTO_FOV_DEG)

  const zoomBy = (scale: number) => {
    // The property is where the zoom is heading; `getFieldOfView()` is the glide on its way there.
    const from = parseFieldOfViewDeg(mv.fieldOfView, homeDeg)
    const to = scaleFieldOfView(from, scale, { minDeg: MIN_FOV_DEG, maxDeg: homeDeg })
    if (to === from) return
    mv.fieldOfView = `${to}deg`
    onZoom()
  }

  // `defaultPrevented` says model-viewer took the event as its own: with `disable-zoom` it leaves
  // the wheel to the page, and a key pressed on a button inside the element is not a zoom.
  const onWheel = (event: InputEvent) => {
    if (event.defaultPrevented) zoomBy(wheelZoomScale(event))
  }
  const onKey = (event: InputEvent) => {
    if (!event.defaultPrevented) return
    if (event.key === 'PageDown') zoomBy(KEY_ZOOM)
    if (event.key === 'PageUp') zoomBy(1 / KEY_ZOOM)
  }

  const fingers = new Map<number, { x: number; y: number }>()
  const gap = () => {
    const [a, b] = [...fingers.values()]
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }
  const onDown = (event: InputEvent) => {
    if (event.pointerType !== 'touch') return
    // The first finger of a new touch: whatever is still listed never reported its end.
    if (event.isPrimary) fingers.clear()
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  }
  const onMove = (event: InputEvent) => {
    if (!fingers.has(event.pointerId)) return
    const before = gap()
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const after = gap()
    if (fingers.size === 2 && before > 0 && after > 0 && !mv.disableZoom) zoomBy(after / before)
  }
  const onUp = (event: InputEvent) => {
    fingers.delete(event.pointerId)
  }

  const listeners = {
    wheel: onWheel,
    keydown: onKey,
    pointerdown: onDown,
    pointermove: onMove,
    pointerup: onUp,
    pointercancel: onUp,
  }
  for (const [type, listener] of Object.entries(listeners)) mv.addEventListener(type, listener)
  return () => {
    for (const [type, listener] of Object.entries(listeners)) mv.removeEventListener(type, listener)
  }
}

import { LIVE_RENDER } from './render/liveRender'

/**
 * The ORBX ball taken apart: its 3D file, the moments of its one movement the page stops at, and where
 * the camera stands for each (owner's package of 1 January 2027; the numbers are the designer's).
 *
 * ⚠️ model-viewer FRAMES ONLY THE CLOSED BALL. In a line the seven layers are 86 cm wide, so a camera left
 * at the closed ball's distance cuts them off on every screen. `orbitFor` moves it back for the view and
 * for the frame's own shape.
 */
export type OpenedView = {
  /** The second of the movement this view stops at. */
  readonly at: number
  /** The point the camera looks at, and its two angles in degrees. */
  readonly target: string
  readonly theta: number
  readonly phi: number
  /** How wide and how high the picture must be, in meters. */
  readonly width: number
  readonly height: number
}

/** What the live 3D needs to open a model instead of turning it. */
export type OpenedModel = {
  readonly animation: string
  /** How far a layer reaches from the camera's target, in meters, so none is cut off up close. */
  readonly reach: number
  readonly view: OpenedView
}

export const OPENED_VIEW_NAMES = ['closed', 'side', 'line'] as const
export type OpenedViewName = (typeof OPENED_VIEW_NAMES)[number]

export const OPENED_VIEWS: Readonly<Record<OpenedViewName, OpenedView>> = {
  closed: { at: 0, target: '0m 0m 0m', theta: 0, phi: 82, width: 0.27, height: 0.25 },
  side: {
    at: 2.4,
    target: '0.045m 0.015m -0.035m',
    theta: 36,
    phi: 80,
    width: 0.5,
    height: 0.44,
  },
  line: { at: 8, target: '-0.188m 0m 0.146m', theta: 20, phi: 79, width: 0.82, height: 0.33 },
}

export const OPENED_BALL_ANIMATION = 'Open'
export const OPENED_BALL_REACH = 0.55
export const OPENED_BALL_URL = 'https://media.wear-run.com/orbx-2026-12-25-open.glb'
export const OPENED_FIELD_OF_VIEW = 30

/** The camera's orbit that shows the whole view in a frame `aspect` times as wide as it is high. */
export function orbitFor(view: OpenedView, aspect: number): string {
  const half = Math.tan(((OPENED_FIELD_OF_VIEW / 2) * Math.PI) / 180)
  // 0.12 m more: the ball's near side stands in front of the plane the two sizes are measured in.
  const radius = Math.max(view.height / 2 / half, view.width / 2 / half / aspect) + 0.12
  return `${view.theta}deg ${view.phi}deg ${radius.toFixed(3)}m`
}

/**
 * model-viewer draws a shadow only as far as the closed ball's own size allows, so in a line three layers of
 * six had one. It fades as the layers leave that place, and is gone in the line.
 */
export function shadowAt(second: number): number {
  const { side, line } = OPENED_VIEWS
  const spread = (second - side.at) / (line.at - side.at)
  return Number(LIVE_RENDER.shadowIntensity) * (1 - Math.min(1, Math.max(0, spread)))
}

function standAt(mv: OpenedElement, second: number): void {
  mv.currentTime = second
  mv.shadowIntensity = shadowAt(second)
}

/** The movement plays at the designer's one and a half times its own speed. */
const SPEED = 1.5

type OpenedElement = HTMLElement & {
  currentTime?: number
  cameraOrbit?: string
  cameraTarget?: string
  fieldOfView?: string
  shadowIntensity?: number
  jumpCameraToGoal?: () => void
}

export function aimAt(mv: OpenedElement, view: OpenedView): void {
  mv.cameraTarget = view.target
  mv.cameraOrbit = orbitFor(view, mv.clientWidth / (mv.clientHeight || 1))
  mv.fieldOfView = `${OPENED_FIELD_OF_VIEW}deg`
}

/** Moves the layers and the camera to a view; at once where the visitor asked for less motion. */
export function openTo(mv: OpenedElement, view: OpenedView, atOnce: boolean): () => void {
  aimAt(mv, view)
  if (atOnce) {
    standAt(mv, view.at)
    mv.jumpCameraToGoal?.()
    return () => undefined
  }
  let last = performance.now()
  let frame = requestAnimationFrame(function step(now) {
    const by = (Math.max(0, now - last) / 1000) * SPEED
    last = now
    const from = mv.currentTime ?? view.at
    const next = from < view.at ? Math.min(view.at, from + by) : Math.max(view.at, from - by)
    standAt(mv, next)
    if (next !== view.at) frame = requestAnimationFrame(step)
  })
  return () => cancelAnimationFrame(frame)
}

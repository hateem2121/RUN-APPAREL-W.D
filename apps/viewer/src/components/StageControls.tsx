import type { ReactNode } from 'react'
import { words } from '../lib/words'

export type CameraView = 'front' | 'back' | 'side'

const CAMERA_VIEWS = ['front', 'back', 'side'] as const

interface StageControlsProps {
  /** The view currently framed, or null once the visitor has orbited by hand. */
  activeView: CameraView | null
  onSelect: (view: CameraView) => void
  onZoom: (direction: 'in' | 'out') => void
  /**
   * True while there is no model to point a camera at — the whole download. That
   * was ~23s on 4G when garments were ~27 MB; live GLBs measure 1.8-7.8 MB since
   * 2026-09-04, so it is shorter, not gone. See rendering-while-disabled below.
   */
  disabled: boolean
  /**
   * False in the poster branch, where there is no camera to point. The row still
   * renders when `extra` is set: a device that cannot draw 3D is exactly the one the
   * HD studio render helps most (2026-09-27).
   */
  showCameras?: boolean
  /**
   * The HD IMAGE button, when the colour has a render. It sits in the same row but
   * OUTSIDE the "Camera positions" group, because it is not a camera position — a
   * screen reader would otherwise announce it as the fourth view.
   */
  extra?: ReactNode
}

/** − and +, in the order a visitor reads them; drawn as text, named for a screen reader. */
const ZOOM_STEPS = [
  ['out', '−'],
  ['in', '+'],
] as const

/**
 * FRONT / BACK / SIDE, − / + and HD IMAGE in a row BENEATH the canvas rather than a pill on top of
 * the garment.
 *
 * ⚠️ ONLY − AND + CAME BACK (owner, 22 Dec 2026). Zoom, reset and a ✥ Move tray of rotate and pan
 * pads sat here from #877 until 17 Dec (theme B of the visual audit): PostHog showed angry taps,
 * because one tap turned the garment about a third of what a visitor expected. Turning has
 * FRONT / BACK / SIDE; zooming had no way without a pinch or Ctrl and a wheel, which WCAG 2.2
 * SC 2.5.1 asks for. Do not add the rotate or pan pads again without asking him.
 *
 * ⚠️ WHY IT MOVED, measured on the live site 2026-08-17. This was
 * `position: absolute; bottom: 16px` inside `.stage__canvas`, and the garment
 * fills 86.3% of that canvas at every viewport — so the pill sat ON the product.
 *
 * ⚠️ IT RENDERS WHILE DISABLED, and that is deliberate rather than lazy. Reserving
 * the space and disabling the controls prevents a late layout shift when the GLB finishes
 * loading.
 */
export function StageControls({
  activeView,
  onSelect,
  onZoom,
  disabled,
  showCameras = true,
  extra = null,
}: StageControlsProps) {
  if (!showCameras && extra === null) return null
  const w = words()

  return (
    <div className="stage__controls">
      {showCameras && (
        <div className="stage__views" role="group" aria-label={w.cameraPositions}>
          {CAMERA_VIEWS.map((view) => (
            <button
              key={view}
              type="button"
              className="camera-btn"
              // Kept unconditional, as it was: this is real state, not a hover hint.
              aria-pressed={activeView === view}
              disabled={disabled}
              onClick={() => onSelect(view)}
            >
              {w.cameraViews[view]}
            </button>
          ))}
        </div>
      )}
      {showCameras && (
        <div className="stage__views" role="group" aria-label={w.zoomControls}>
          {ZOOM_STEPS.map(([direction, sign]) => (
            <button
              key={direction}
              type="button"
              className="camera-btn camera-btn--zoom"
              aria-label={direction === 'in' ? w.zoomIn : w.zoomOut}
              disabled={disabled}
              onClick={() => onZoom(direction)}
            >
              <span aria-hidden="true">{sign}</span>
            </button>
          ))}
        </div>
      )}
      {extra}
    </div>
  )
}

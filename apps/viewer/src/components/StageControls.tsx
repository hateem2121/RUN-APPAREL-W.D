import type { ReactNode } from 'react'
import { words } from '../lib/words'

export type CameraView = 'front' | 'back' | 'side'

export const CAMERA_VIEWS = ['front', 'back', 'side'] as const

interface StageControlsProps {
  /** The view currently framed, or null once the visitor has orbited by hand. */
  activeView: CameraView | null
  onSelect: (view: CameraView) => void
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

/**
 * FRONT / BACK / SIDE and HD IMAGE in a row BENEATH the canvas rather than a pill on top of
 * the garment.
 *
 * ⚠️ NO STEP BUTTONS (owner, 17 Dec 2026, theme B of the visual audit). Zoom −/+, reset and a
 * ✥ Move tray of "Hold to rotate" and pan pads sat here from #877; PostHog showed angry taps on
 * them, because one tap turned the garment about a third of what a visitor expected. The
 * one-finger route WCAG 2.2 SC 2.5.1 and 2.5.7 ask for is FRONT / BACK / SIDE here and the HD
 * IMAGE view's own zoom and pan buttons (`HdImageDialog.tsx`).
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
      {extra}
    </div>
  )
}

import type { StepDirection } from '@run-apparel/shared'
import type { ReactNode } from 'react'
import { words } from '../lib/words'

export type CameraView = 'front' | 'back' | 'side'

export const CAMERA_VIEWS = ['front', 'back', 'side'] as const

export interface StageInspectionControls {
  onZoomIn: () => void
  onZoomOut: () => void
  onReset: () => void
  onRotate: (direction: StepDirection) => void
  onPan: (direction: StepDirection) => void
  canZoomIn: boolean
  canZoomOut: boolean
  moveOpen: boolean
  onToggleMove: () => void
}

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
  /** Single-pointer zoom, reset, rotate, and pan controls (WCAG 2.5.1 & 2.5.7). */
  inspection?: StageInspectionControls
  /**
   * The HD IMAGE button, when the colour has a render. It sits in the same row but
   * OUTSIDE the "Camera positions" group, because it is not a camera position — a
   * screen reader would otherwise announce it as the fourth view.
   */
  extra?: ReactNode
}

function ArrowIcon({ direction }: { direction: StepDirection }) {
  const path =
    direction === 'up'
      ? 'M8 13V3M3.5 7.5L8 3l4.5 4.5'
      : direction === 'down'
        ? 'M8 3v10M3.5 8.5L8 13l4.5-4.5'
        : direction === 'left'
          ? 'M13 8H3M7.5 3.5L3 8l4.5 4.5'
          : 'M3 8h10M8.5 3.5L13 8l-4.5 4.5'
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

function ResetIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <path
        d="M3.5 8a4.5 4.5 0 1 0 1.3-3.2L3 6.5M3 3v3.5h3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  )
}

function MoveIcon() {
  return (
    <svg
      className="stage__move-icon"
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M8 2v12M2 8h12M6 4l2-2 2 2M6 12l2 2 2-2M4 6L2 8l2 2M12 6l2 2-2 2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
      />
    </svg>
  )
}

const MOVE_TRAY_ID = 'stage-move-tray'

/**
 * FRONT / BACK / SIDE, single-pointer inspection controls, and HD IMAGE in a row
 * BENEATH the canvas rather than a pill on top of the garment.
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
  inspection,
  extra = null,
}: StageControlsProps) {
  if (!showCameras && extra === null) return null
  const w = words()

  return (
    <>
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
        {showCameras && inspection && (
          <div
            className="viewer-ctrl-pill stage__inspect"
            role="group"
            aria-label={w.inspectionControls}
          >
            <button
              type="button"
              className="viewer-ctrl-btn stage__inspect-quick"
              aria-label={w.zoomOut}
              disabled={disabled}
              aria-disabled={!inspection.canZoomOut || undefined}
              onClick={() => {
                if (inspection.canZoomOut) inspection.onZoomOut()
              }}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
                <path d="M3 8h10" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
            <button
              type="button"
              className="viewer-ctrl-btn stage__inspect-quick"
              aria-label={w.zoomIn}
              disabled={disabled}
              aria-disabled={!inspection.canZoomIn || undefined}
              onClick={() => {
                if (inspection.canZoomIn) inspection.onZoomIn()
              }}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
                <path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
            <button
              type="button"
              className="viewer-ctrl-btn stage__inspect-quick"
              aria-label={w.resetView}
              disabled={disabled}
              onClick={inspection.onReset}
            >
              <ResetIcon />
            </button>
            <button
              type="button"
              className="viewer-ctrl-toggle stage__move-toggle"
              aria-expanded={inspection.moveOpen}
              aria-controls={MOVE_TRAY_ID}
              aria-label={w.move}
              disabled={disabled}
              onClick={inspection.onToggleMove}
            >
              <MoveIcon />
              <span className="stage__move-label">{w.move}</span>
            </button>
          </div>
        )}
        {extra}
      </div>

      {showCameras && inspection?.moveOpen && (
        <div
          id={MOVE_TRAY_ID}
          className="viewer-ctrl-tray stage__move-tray"
          role="group"
          aria-label={w.moveControls}
        >
          {/* Compact phone zoom/reset row: shown only when the narrow plinth hides the quick buttons. */}
          <div className="viewer-ctrl-tray__zoom" role="group" aria-label={w.inspectionControls}>
            <button
              type="button"
              className="viewer-ctrl-btn"
              aria-label={w.zoomOut}
              disabled={disabled}
              aria-disabled={!inspection.canZoomOut || undefined}
              onClick={() => {
                if (inspection.canZoomOut) inspection.onZoomOut()
              }}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
                <path d="M3 8h10" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
            <button
              type="button"
              className="viewer-ctrl-btn"
              aria-label={w.zoomIn}
              disabled={disabled}
              aria-disabled={!inspection.canZoomIn || undefined}
              onClick={() => {
                if (inspection.canZoomIn) inspection.onZoomIn()
              }}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
                <path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
            <button
              type="button"
              className="viewer-ctrl-btn"
              aria-label={w.resetView}
              disabled={disabled}
              onClick={inspection.onReset}
            >
              <ResetIcon />
            </button>
          </div>

          <div className="viewer-ctrl-pad" role="group" aria-label={w.rotateControls}>
            <div className="viewer-ctrl-pad__head">
              <span className="viewer-ctrl-pad__title">{w.rotateControls}</span>
              <span className="viewer-ctrl-pad__sub">{w.rotateSubtitle}</span>
            </div>
            <div className="viewer-ctrl-dpad">
              <button
                type="button"
                className="viewer-ctrl-btn viewer-ctrl-dpad__up"
                aria-label={w.rotateUp}
                disabled={disabled}
                onClick={() => inspection.onRotate('up')}
              >
                <ArrowIcon direction="up" />
              </button>
              <button
                type="button"
                className="viewer-ctrl-btn viewer-ctrl-dpad__left"
                aria-label={w.rotateLeft}
                disabled={disabled}
                onClick={() => inspection.onRotate('left')}
              >
                <ArrowIcon direction="left" />
              </button>
              <button
                type="button"
                className="viewer-ctrl-btn viewer-ctrl-dpad__down"
                aria-label={w.rotateDown}
                disabled={disabled}
                onClick={() => inspection.onRotate('down')}
              >
                <ArrowIcon direction="down" />
              </button>
              <button
                type="button"
                className="viewer-ctrl-btn viewer-ctrl-dpad__right"
                aria-label={w.rotateRight}
                disabled={disabled}
                onClick={() => inspection.onRotate('right')}
              >
                <ArrowIcon direction="right" />
              </button>
            </div>
          </div>

          <div className="viewer-ctrl-pad" role="group" aria-label={w.panControls}>
            <div className="viewer-ctrl-pad__head">
              <span className="viewer-ctrl-pad__title">{w.panControls}</span>
              <span className="viewer-ctrl-pad__sub">{w.panSubtitle}</span>
            </div>
            <div className="viewer-ctrl-dpad">
              <button
                type="button"
                className="viewer-ctrl-btn viewer-ctrl-dpad__up"
                aria-label={w.panUp}
                disabled={disabled}
                onClick={() => inspection.onPan('up')}
              >
                <ArrowIcon direction="up" />
              </button>
              <button
                type="button"
                className="viewer-ctrl-btn viewer-ctrl-dpad__left"
                aria-label={w.panLeft}
                disabled={disabled}
                onClick={() => inspection.onPan('left')}
              >
                <ArrowIcon direction="left" />
              </button>
              <button
                type="button"
                className="viewer-ctrl-btn viewer-ctrl-dpad__down"
                aria-label={w.panDown}
                disabled={disabled}
                onClick={() => inspection.onPan('down')}
              >
                <ArrowIcon direction="down" />
              </button>
              <button
                type="button"
                className="viewer-ctrl-btn viewer-ctrl-dpad__right"
                aria-label={w.panRight}
                disabled={disabled}
                onClick={() => inspection.onPan('right')}
              >
                <ArrowIcon direction="right" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

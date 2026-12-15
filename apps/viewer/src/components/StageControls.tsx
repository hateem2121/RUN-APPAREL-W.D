import {
  createPressHoldController,
  type PressHoldController,
  type StepDirection,
} from '@run-apparel/shared'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { words } from '../lib/words'

export type CameraView = 'front' | 'back' | 'side'

export const CAMERA_VIEWS = ['front', 'back', 'side'] as const

export interface StageInspectionControls {
  onZoomIn: (repeat?: boolean) => void
  onZoomOut: (repeat?: boolean) => void
  onReset: () => void
  onRotate: (direction: StepDirection, repeat?: boolean) => void
  onPan: (direction: StepDirection, repeat?: boolean) => void
  canZoomIn: boolean
  canZoomOut: boolean
  moveOpen: boolean
  onToggleMove: () => void
  /** Light-DOM camera status readout updated on every step so WebGL updates never look like dead clicks. */
  statusReadout?: string
  /** Optional live angle indicator (e.g. "30°") shown in the Rotate pad header. */
  rotateReadout?: string
}

interface HoldControlButtonProps {
  className: string
  ariaLabel: string
  disabled: boolean
  ariaDisabled?: boolean
  onStep: (repeat: boolean) => void
  children: ReactNode
}

function HoldControlButton({
  className,
  ariaLabel,
  disabled,
  ariaDisabled = false,
  onStep,
  children,
}: HoldControlButtonProps) {
  const [pressing, setPressing] = useState(false)
  const onStepRef = useRef(onStep)
  onStepRef.current = onStep
  const inactiveRef = useRef(disabled || ariaDisabled)
  inactiveRef.current = disabled || ariaDisabled
  const controllerRef = useRef<PressHoldController | null>(null)

  if (controllerRef.current === null) {
    controllerRef.current = createPressHoldController({
      onStep: ({ repeat }) => onStepRef.current(repeat),
      onPressingChange: setPressing,
      isDisabled: () => inactiveRef.current,
    })
  }

  useEffect(() => {
    if (disabled || ariaDisabled) {
      controllerRef.current?.stop()
    }
  }, [disabled, ariaDisabled])

  useEffect(() => () => controllerRef.current?.dispose(), [])

  const ctrl = controllerRef.current
  return (
    <button
      type="button"
      className={className}
      aria-label={ariaLabel}
      disabled={disabled}
      aria-disabled={ariaDisabled || undefined}
      data-pressing={pressing ? 'true' : undefined}
      onPointerDown={(event) => ctrl.onPointerDown(event)}
      onPointerUp={() => ctrl.onPointerUp()}
      onPointerCancel={() => ctrl.onPointerCancel()}
      onPointerLeave={() => ctrl.onPointerLeave()}
      onBlur={() => ctrl.onBlur()}
      onClick={(event) => ctrl.onClick(event)}
    >
      {children}
    </button>
  )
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
            data-camera-status={inspection.statusReadout || undefined}
          >
            <HoldControlButton
              className="viewer-ctrl-btn stage__inspect-quick"
              ariaLabel={w.zoomOut}
              disabled={disabled}
              ariaDisabled={!inspection.canZoomOut}
              onStep={(repeat) => {
                if (inspection.canZoomOut) inspection.onZoomOut(repeat)
              }}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
                <path d="M3 8h10" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </HoldControlButton>
            <HoldControlButton
              className="viewer-ctrl-btn stage__inspect-quick"
              ariaLabel={w.zoomIn}
              disabled={disabled}
              ariaDisabled={!inspection.canZoomIn}
              onStep={(repeat) => {
                if (inspection.canZoomIn) inspection.onZoomIn(repeat)
              }}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
                <path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </HoldControlButton>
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
          data-camera-status={inspection.statusReadout || undefined}
        >
          {/* Compact phone zoom/reset row: shown only when the narrow plinth hides the quick buttons. */}
          <div className="viewer-ctrl-tray__zoom" role="group" aria-label={w.inspectionControls}>
            <HoldControlButton
              className="viewer-ctrl-btn"
              ariaLabel={w.zoomOut}
              disabled={disabled}
              ariaDisabled={!inspection.canZoomOut}
              onStep={(repeat) => {
                if (inspection.canZoomOut) inspection.onZoomOut(repeat)
              }}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
                <path d="M3 8h10" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </HoldControlButton>
            <HoldControlButton
              className="viewer-ctrl-btn"
              ariaLabel={w.zoomIn}
              disabled={disabled}
              ariaDisabled={!inspection.canZoomIn}
              onStep={(repeat) => {
                if (inspection.canZoomIn) inspection.onZoomIn(repeat)
              }}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
                <path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </HoldControlButton>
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
              <span className="viewer-ctrl-pad__sub" aria-live="polite">
                {inspection.rotateReadout ?? w.rotateSubtitle}
              </span>
            </div>
            <div className="viewer-ctrl-dpad">
              <HoldControlButton
                className="viewer-ctrl-btn viewer-ctrl-dpad__up"
                ariaLabel={w.rotateUp}
                disabled={disabled}
                onStep={(repeat) => inspection.onRotate('up', repeat)}
              >
                <ArrowIcon direction="up" />
              </HoldControlButton>
              <HoldControlButton
                className="viewer-ctrl-btn viewer-ctrl-dpad__left"
                ariaLabel={w.rotateLeft}
                disabled={disabled}
                onStep={(repeat) => inspection.onRotate('left', repeat)}
              >
                <ArrowIcon direction="left" />
              </HoldControlButton>
              <HoldControlButton
                className="viewer-ctrl-btn viewer-ctrl-dpad__down"
                ariaLabel={w.rotateDown}
                disabled={disabled}
                onStep={(repeat) => inspection.onRotate('down', repeat)}
              >
                <ArrowIcon direction="down" />
              </HoldControlButton>
              <HoldControlButton
                className="viewer-ctrl-btn viewer-ctrl-dpad__right"
                ariaLabel={w.rotateRight}
                disabled={disabled}
                onStep={(repeat) => inspection.onRotate('right', repeat)}
              >
                <ArrowIcon direction="right" />
              </HoldControlButton>
            </div>
          </div>

          <div className="viewer-ctrl-pad" role="group" aria-label={w.panControls}>
            <div className="viewer-ctrl-pad__head">
              <span className="viewer-ctrl-pad__title">{w.panControls}</span>
              <span className="viewer-ctrl-pad__sub">{w.panSubtitle}</span>
            </div>
            <div className="viewer-ctrl-dpad">
              <HoldControlButton
                className="viewer-ctrl-btn viewer-ctrl-dpad__up"
                ariaLabel={w.panUp}
                disabled={disabled}
                onStep={(repeat) => inspection.onPan('up', repeat)}
              >
                <ArrowIcon direction="up" />
              </HoldControlButton>
              <HoldControlButton
                className="viewer-ctrl-btn viewer-ctrl-dpad__left"
                ariaLabel={w.panLeft}
                disabled={disabled}
                onStep={(repeat) => inspection.onPan('left', repeat)}
              >
                <ArrowIcon direction="left" />
              </HoldControlButton>
              <HoldControlButton
                className="viewer-ctrl-btn viewer-ctrl-dpad__down"
                ariaLabel={w.panDown}
                disabled={disabled}
                onStep={(repeat) => inspection.onPan('down', repeat)}
              >
                <ArrowIcon direction="down" />
              </HoldControlButton>
              <HoldControlButton
                className="viewer-ctrl-btn viewer-ctrl-dpad__right"
                ariaLabel={w.panRight}
                disabled={disabled}
                onStep={(repeat) => inspection.onPan('right', repeat)}
              >
                <ArrowIcon direction="right" />
              </HoldControlButton>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

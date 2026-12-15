import type { StepDirection } from '@run-apparel/shared'
import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { usePrefersReducedMotion } from '../lib/usePrefersReducedMotion'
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
   * Short status note shown directly under the disabled controls while the 3D model
   * downloads or swaps colourways. Keeps `aria-live="off"` because StageStatusLiveRegion
   * already announces download progress.
   */
  loadingHint?: string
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
const LOADING_HINT_ID = 'stage-controls-loading-hint'

/**
 * Press-and-hold repeat cadence for 3D camera stepping (20 deg orbit / 0.8x FOV / 12% pan).
 * Reduced-motion users get a slower discrete cadence paired with `jumpCameraToGoal()` in Stage.
 */
const HOLD_INITIAL_DELAY_MS = 280
const HOLD_REPEAT_INTERVAL_MS = 100
const HOLD_REDUCED_MOTION_INTERVAL_MS = 250

/** Prevent touch long-press selection/callout on repeat buttons without adding CSS bytes. */
const REPEAT_BTN_STYLE: CSSProperties = {
  userSelect: 'none',
  WebkitUserSelect: 'none',
  WebkitTouchCallout: 'none',
}

/** Held-button highlight reusing the locked primary button tokens (0 B stylesheet overhead). */
const REPEAT_BTN_HELD_STYLE: CSSProperties = {
  ...REPEAT_BTN_STYLE,
  background: 'var(--btn-primary-bg)',
  color: 'var(--btn-primary-text)',
  borderColor: 'var(--btn-primary-bg)',
}

interface RepeatActionEntry {
  action: () => void
  enabled: boolean
}

interface ActiveHold {
  id: string
  pointerId: number
  target: HTMLButtonElement
  delayTimer: ReturnType<typeof setTimeout> | null
  repeatTimer: ReturnType<typeof setInterval> | null
}

/**
 * Press-and-hold repeat helper for camera step buttons (zoom, rotate, pan).
 * Fires once on primary `pointerdown`, then repeats after a short delay while suppressing the
 * trailing synthetic `click` so single taps never double-fire. Keyboard `Space` and `Enter`
 * step cleanly through native key repeat with `preventDefault()` to avoid duplicate clicks.
 */
function useHoldRepeat(reducedMotion: boolean) {
  const [heldId, setHeldId] = useState<string | null>(null)
  const actionsRef = useRef<Map<string, RepeatActionEntry>>(new Map())
  const activeRef = useRef<ActiveHold | null>(null)
  const suppressClickRef = useRef<{ id: string; seq: number } | null>(null)
  const suppressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const holdSeqRef = useRef(0)
  const lastKeyStepAtRef = useRef(0)
  const reducedMotionRef = useRef(reducedMotion)
  reducedMotionRef.current = reducedMotion

  const clearSuppressTimer = useCallback(() => {
    if (suppressTimerRef.current !== null) {
      clearTimeout(suppressTimerRef.current)
      suppressTimerRef.current = null
    }
  }, [])

  const stopHold = useCallback(
    (scheduleClickClear = true) => {
      const current = activeRef.current
      if (!current) return
      activeRef.current = null
      if (current.delayTimer !== null) clearTimeout(current.delayTimer)
      if (current.repeatTimer !== null) clearInterval(current.repeatTimer)
      try {
        if (current.target.hasPointerCapture?.(current.pointerId)) {
          current.target.releasePointerCapture?.(current.pointerId)
        }
      } catch {
        // Synthetic or detached pointer events may not hold capture.
      }
      setHeldId(null)
      if (scheduleClickClear) {
        const seq = holdSeqRef.current
        clearSuppressTimer()
        suppressTimerRef.current = setTimeout(() => {
          if (suppressClickRef.current?.seq === seq) {
            suppressClickRef.current = null
          }
          suppressTimerRef.current = null
        }, 0)
      }
    },
    [clearSuppressTimer],
  )

  useEffect(() => {
    const onWindowBlur = () => stopHold(true)
    window.addEventListener('blur', onWindowBlur)
    return () => {
      window.removeEventListener('blur', onWindowBlur)
      stopHold(false)
      clearSuppressTimer()
    }
  }, [stopHold, clearSuppressTimer])

  // Clear any active hold immediately if the held control becomes disabled or hits a zoom bound.
  const syncEnabledState = () => {
    const current = activeRef.current
    if (!current) return
    const entry = actionsRef.current.get(current.id)
    if (!entry || !entry.enabled) {
      stopHold(false)
      suppressClickRef.current = null
      clearSuppressTimer()
    }
  }

  const bindRepeatButton = (id: string, enabled: boolean, action: () => void) => {
    actionsRef.current.set(id, { action, enabled })

    const runStep = () => {
      const entry = actionsRef.current.get(id)
      if (!entry || !entry.enabled) {
        stopHold(false)
        suppressClickRef.current = null
        clearSuppressTimer()
        return false
      }
      entry.action()
      return true
    }

    return {
      'data-holding': heldId === id ? 'true' : undefined,
      style: heldId === id ? REPEAT_BTN_HELD_STYLE : REPEAT_BTN_STYLE,
      onContextMenu: (e: MouseEvent<HTMLButtonElement>) => {
        e.preventDefault()
      },
      onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
        if (e.button !== 0) return
        const entry = actionsRef.current.get(id)
        if (!entry || !entry.enabled) return

        stopHold(false)
        clearSuppressTimer()

        const seq = ++holdSeqRef.current
        suppressClickRef.current = { id, seq }

        try {
          e.currentTarget.setPointerCapture?.(e.pointerId)
        } catch {
          // Synthetic or detached pointer events may throw NotFoundError.
        }

        const hold: ActiveHold = {
          id,
          pointerId: e.pointerId,
          target: e.currentTarget,
          delayTimer: null,
          repeatTimer: null,
        }
        activeRef.current = hold
        setHeldId(id)

        entry.action()

        hold.delayTimer = setTimeout(() => {
          if (activeRef.current !== hold) return
          hold.delayTimer = null
          if (!runStep()) return
          const intervalMs = reducedMotionRef.current
            ? HOLD_REDUCED_MOTION_INTERVAL_MS
            : HOLD_REPEAT_INTERVAL_MS
          hold.repeatTimer = setInterval(() => {
            if (activeRef.current !== hold) return
            runStep()
          }, intervalMs)
        }, HOLD_INITIAL_DELAY_MS)
      },
      onPointerUp: () => stopHold(true),
      onPointerCancel: () => stopHold(true),
      onLostPointerCapture: () => stopHold(true),
      onBlur: () => stopHold(true),
      onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
        if (e.key !== ' ' && e.key !== 'Enter') return
        if (e.altKey || e.ctrlKey || e.metaKey) return
        e.preventDefault()
        suppressClickRef.current = null
        clearSuppressTimer()
        const entry = actionsRef.current.get(id)
        if (!entry || !entry.enabled) return
        if (e.repeat && reducedMotionRef.current) {
          const now = Date.now()
          if (now - lastKeyStepAtRef.current < HOLD_REDUCED_MOTION_INTERVAL_MS) return
          lastKeyStepAtRef.current = now
        } else {
          lastKeyStepAtRef.current = Date.now()
        }
        entry.action()
      },
      onClick: () => {
        if (suppressClickRef.current?.id === id) {
          suppressClickRef.current = null
          clearSuppressTimer()
          return
        }
        const entry = actionsRef.current.get(id)
        if (entry?.enabled) entry.action()
      },
    }
  }

  return {
    actionsRef,
    bindRepeatButton,
    syncEnabledState,
  }
}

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
  loadingHint,
  showCameras = true,
  inspection,
  extra = null,
}: StageControlsProps) {
  const reducedMotion = usePrefersReducedMotion()
  const { actionsRef, bindRepeatButton, syncEnabledState } = useHoldRepeat(reducedMotion)

  // Clear action registry before populating the current render's active buttons so closed
  // tray controls are treated as unavailable if the tray closes mid-hold.
  actionsRef.current.clear()

  const zoomOutEnabled = Boolean(showCameras && inspection && !disabled && inspection.canZoomOut)
  const zoomInEnabled = Boolean(showCameras && inspection && !disabled && inspection.canZoomIn)
  const moveButtonsEnabled = Boolean(showCameras && inspection?.moveOpen && !disabled)

  const toolbarZoomOutProps = inspection
    ? bindRepeatButton('toolbar-zoom-out', zoomOutEnabled, inspection.onZoomOut)
    : undefined
  const toolbarZoomInProps = inspection
    ? bindRepeatButton('toolbar-zoom-in', zoomInEnabled, inspection.onZoomIn)
    : undefined
  const trayZoomOutProps =
    inspection && inspection.moveOpen
      ? bindRepeatButton('tray-zoom-out', zoomOutEnabled, inspection.onZoomOut)
      : undefined
  const trayZoomInProps =
    inspection && inspection.moveOpen
      ? bindRepeatButton('tray-zoom-in', zoomInEnabled, inspection.onZoomIn)
      : undefined

  const rotateUpProps =
    inspection && inspection.moveOpen
      ? bindRepeatButton('rotate-up', moveButtonsEnabled, () => inspection.onRotate('up'))
      : undefined
  const rotateLeftProps =
    inspection && inspection.moveOpen
      ? bindRepeatButton('rotate-left', moveButtonsEnabled, () => inspection.onRotate('left'))
      : undefined
  const rotateDownProps =
    inspection && inspection.moveOpen
      ? bindRepeatButton('rotate-down', moveButtonsEnabled, () => inspection.onRotate('down'))
      : undefined
  const rotateRightProps =
    inspection && inspection.moveOpen
      ? bindRepeatButton('rotate-right', moveButtonsEnabled, () => inspection.onRotate('right'))
      : undefined

  const panUpProps =
    inspection && inspection.moveOpen
      ? bindRepeatButton('pan-up', moveButtonsEnabled, () => inspection.onPan('up'))
      : undefined
  const panLeftProps =
    inspection && inspection.moveOpen
      ? bindRepeatButton('pan-left', moveButtonsEnabled, () => inspection.onPan('left'))
      : undefined
  const panDownProps =
    inspection && inspection.moveOpen
      ? bindRepeatButton('pan-down', moveButtonsEnabled, () => inspection.onPan('down'))
      : undefined
  const panRightProps =
    inspection && inspection.moveOpen
      ? bindRepeatButton('pan-right', moveButtonsEnabled, () => inspection.onPan('right'))
      : undefined

  // Cancel any active hold immediately when disabled, zoom bounds, or tray state changes.
  useEffect(() => {
    syncEnabledState()
  })

  if (!showCameras && extra === null) return null
  const w = words()
  const showLoadingHint = disabled && showCameras && Boolean(loadingHint)
  const loadingDescribedBy = showLoadingHint ? LOADING_HINT_ID : undefined

  return (
    <>
      <div className="stage__controls">
        {showCameras && (
          <div
            className="stage__views"
            role="group"
            aria-label={w.cameraPositions}
            aria-describedby={loadingDescribedBy}
          >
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
            aria-describedby={loadingDescribedBy}
          >
            <button
              type="button"
              className="viewer-ctrl-btn stage__inspect-quick"
              aria-label={w.zoomOut}
              disabled={disabled}
              aria-disabled={!inspection.canZoomOut || undefined}
              {...toolbarZoomOutProps}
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
              {...toolbarZoomInProps}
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

      {showLoadingHint && (
        <p id={LOADING_HINT_ID} className="viewer-ctrl-pad__sub" aria-live="off">
          {loadingHint}
        </p>
      )}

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
              {...trayZoomOutProps}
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
              {...trayZoomInProps}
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
                {...rotateUpProps}
              >
                <ArrowIcon direction="up" />
              </button>
              <button
                type="button"
                className="viewer-ctrl-btn viewer-ctrl-dpad__left"
                aria-label={w.rotateLeft}
                disabled={disabled}
                {...rotateLeftProps}
              >
                <ArrowIcon direction="left" />
              </button>
              <button
                type="button"
                className="viewer-ctrl-btn viewer-ctrl-dpad__down"
                aria-label={w.rotateDown}
                disabled={disabled}
                {...rotateDownProps}
              >
                <ArrowIcon direction="down" />
              </button>
              <button
                type="button"
                className="viewer-ctrl-btn viewer-ctrl-dpad__right"
                aria-label={w.rotateRight}
                disabled={disabled}
                {...rotateRightProps}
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
                {...panUpProps}
              >
                <ArrowIcon direction="up" />
              </button>
              <button
                type="button"
                className="viewer-ctrl-btn viewer-ctrl-dpad__left"
                aria-label={w.panLeft}
                disabled={disabled}
                {...panLeftProps}
              >
                <ArrowIcon direction="left" />
              </button>
              <button
                type="button"
                className="viewer-ctrl-btn viewer-ctrl-dpad__down"
                aria-label={w.panDown}
                disabled={disabled}
                {...panDownProps}
              >
                <ArrowIcon direction="down" />
              </button>
              <button
                type="button"
                className="viewer-ctrl-btn viewer-ctrl-dpad__right"
                aria-label={w.panRight}
                disabled={disabled}
                {...panRightProps}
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

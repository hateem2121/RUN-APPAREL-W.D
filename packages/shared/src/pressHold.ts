/**
 * Shared press-and-hold pointer controller for single-pointer 3D camera controls.
 *
 * Used by both `apps/viewer` (`StageControls`) and `apps/cms` (`LiveGarment`) so visitors can
 * tap once for a single step, press and hold to step continuously until release or boundary,
 * and activate via keyboard (`Enter`/`Space`) without duplicate firing.
 *
 * Written without DOM lib types so `packages/shared` stays runtime-agnostic under strict
 * `exactOptionalPropertyTypes`.
 */

import { isMotionReduced } from './motion.ts'

/** Delay before a held press begins repeating (ms). */
export const PRESS_HOLD_DELAY_MS = 260
/** Repeat cadence while held under normal motion (ms). */
export const PRESS_HOLD_INTERVAL_MS = 90
/** Repeat cadence while held under `prefers-reduced-motion` (ms): discrete, unhurried steps. */
export const PRESS_HOLD_REDUCED_INTERVAL_MS = 120

export interface PressHoldPointerEvent {
  readonly button?: number
  readonly pointerType?: string
  readonly pointerId?: number
  readonly currentTarget?: {
    setPointerCapture?: (pointerId: number) => void
    releasePointerCapture?: (pointerId: number) => void
    hasPointerCapture?: (pointerId: number) => boolean
  } | null
  stopPropagation?: () => void
}

export interface PressHoldClickEvent {
  readonly detail?: number
  stopPropagation?: () => void
}

export interface PressHoldTimers {
  setTimeout(callback: () => void, ms: number): unknown
  clearTimeout(id: unknown): void
}

export interface PressHoldOptions {
  /** Initial delay before repeat ticks start (defaults to `PRESS_HOLD_DELAY_MS`). */
  delayMs?: number
  /** Repeat interval once held (defaults to `PRESS_HOLD_INTERVAL_MS`, or reduced-motion cadence). */
  intervalMs?: number
  /** Stop propagation on pointerdown and click (used by embedded `LiveGarment` controls). */
  stopPropagation?: boolean
  /** Override reduced-motion detection (primarily for deterministic tests). */
  reducedMotion?: () => boolean
  /** Override timer functions (primarily for deterministic tests). */
  timers?: PressHoldTimers
}

export interface PressHoldBinding {
  onPointerDown: (event: PressHoldPointerEvent) => void
  onPointerUp: () => void
  onPointerCancel: () => void
  onPointerLeave: () => void
  onLostPointerCapture: () => void
  onBlur: () => void
  onClick: (event: PressHoldClickEvent) => void
}

export interface PressHoldController {
  /** Create React-compatible pointer/click handlers for a single repeat button. */
  bind: (step: () => void, canStep?: () => boolean) => PressHoldBinding
  /** Cancel any active hold timer immediately (call on unmount or mode change). */
  cancel: () => void
}

interface GlobalTimers {
  setTimeout?: (callback: () => void, ms: number) => unknown
  clearTimeout?: (id: unknown) => void
}

function defaultTimers(): PressHoldTimers {
  const g = globalThis as unknown as GlobalTimers
  return {
    setTimeout: (cb, ms) => (typeof g.setTimeout === 'function' ? g.setTimeout(cb, ms) : null),
    clearTimeout: (id) => {
      if (id !== null && id !== undefined && typeof g.clearTimeout === 'function') {
        g.clearTimeout(id)
      }
    },
  }
}

/**
 * Create a press-and-hold controller that manages at most one active hold sequence at a time.
 *
 * A primary pointer press applies one immediate step and schedules discrete repeat steps until
 * `pointerup`, `pointercancel`, `pointerleave`, `lostpointercapture`, `blur`, `cancel()`, or
 * `canStep()` returning `false`. A trailing browser `click` from that pointer press is suppressed
 * so a quick tap applies exactly one step, while keyboard activation (`detail === 0`) and
 * synthetic `.click()` calls still execute one step.
 */
export function createPressHoldController(options: PressHoldOptions = {}): PressHoldController {
  const timers = options.timers ?? defaultTimers()
  const delayMs = options.delayMs ?? PRESS_HOLD_DELAY_MS
  const reducedMotion = options.reducedMotion ?? isMotionReduced
  const shouldStopPropagation = options.stopPropagation ?? false

  let timerId: unknown = null
  let active = false
  let suppressNextPointerClick = false

  const clearTimer = () => {
    if (timerId !== null) {
      timers.clearTimeout(timerId)
      timerId = null
    }
  }

  const stopHold = (clearClickSuppression: boolean) => {
    clearTimer()
    active = false
    if (clearClickSuppression) {
      suppressNextPointerClick = false
    }
  }

  const cancel = () => {
    stopHold(true)
  }

  const bind = (step: () => void, canStep?: () => boolean): PressHoldBinding => {
    const allowed = () => (canStep ? canStep() : true)

    const scheduleRepeat = () => {
      const interval =
        options.intervalMs ??
        (reducedMotion() ? PRESS_HOLD_REDUCED_INTERVAL_MS : PRESS_HOLD_INTERVAL_MS)
      timerId = timers.setTimeout(() => {
        timerId = null
        if (!active || !allowed()) {
          stopHold(false)
          return
        }
        step()
        if (active && allowed()) {
          scheduleRepeat()
        } else {
          stopHold(false)
        }
      }, interval)
    }

    const onPointerDown = (event: PressHoldPointerEvent) => {
      if (shouldStopPropagation) event.stopPropagation?.()
      // Ignore secondary mouse buttons (right/middle click).
      if (event.pointerType === 'mouse' && typeof event.button === 'number' && event.button !== 0) {
        return
      }
      if (!allowed()) {
        stopHold(true)
        return
      }

      stopHold(true)
      active = true
      suppressNextPointerClick = true

      // Apply the first step immediately so a single tap feels instant.
      step()

      if (!active || !allowed()) {
        stopHold(false)
        return
      }

      timerId = timers.setTimeout(() => {
        timerId = null
        if (!active || !allowed()) {
          stopHold(false)
          return
        }
        step()
        if (active && allowed()) {
          scheduleRepeat()
        } else {
          stopHold(false)
        }
      }, delayMs)
    }

    const onClick = (event: PressHoldClickEvent) => {
      if (shouldStopPropagation) event.stopPropagation?.()
      // Keyboard activation (Enter/Space) fires click with detail === 0 and no pointerdown.
      const isKeyboard = event.detail === 0
      if (!isKeyboard && suppressNextPointerClick) {
        suppressNextPointerClick = false
        return
      }
      suppressNextPointerClick = false
      if (!allowed()) return
      step()
    }

    return {
      onPointerDown,
      // On pointerup, keep suppressNextPointerClick true for the immediately following click event.
      onPointerUp: () => stopHold(false),
      // On cancel/leave/blur, no click will follow so clear suppression immediately.
      onPointerCancel: () => stopHold(true),
      onPointerLeave: () => stopHold(true),
      onLostPointerCapture: () => stopHold(true),
      onBlur: () => stopHold(true),
      onClick,
    }
  }

  return { bind, cancel }
}

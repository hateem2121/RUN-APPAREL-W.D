/**
 * Shared press-and-hold repeat controller for single-pointer 3D camera controls
 * (`apps/viewer` StageControls and `apps/cms` LiveGarment).
 *
 * Fires an immediate single step on `pointerdown`, repeats on a steady 120 ms interval while held,
 * stops on `pointerup`, `pointercancel`, `pointerleave`, or `blur`, and preserves standard
 * single-step keyboard activation on `Enter` and `Space` (via `click`).
 */

export const PRESS_HOLD_INTERVAL_MS = 120

export interface PressHoldStepInfo {
  /** False for the initial tap/press or keyboard activation; true for continuous hold ticks. */
  repeat: boolean
}

export interface PressHoldPointerEventLike {
  button?: number
  pointerType?: string
  preventDefault?: () => void
  stopPropagation?: () => void
}

export interface PressHoldClickEventLike {
  stopPropagation?: () => void
}

export interface PressHoldOptions {
  /** Called on initial press, every hold interval tick, and keyboard/synthetic click. */
  onStep: (info: PressHoldStepInfo) => void
  /** Optional callback reflecting active hold state for light-DOM feedback (`data-pressing`). */
  onPressingChange?: (pressing: boolean) => void
  /** Returns true when the control should ignore pointer/click activation. */
  isDisabled?: () => boolean
  /** Repeat interval in milliseconds (defaults to 120 ms). */
  intervalMs?: number
  /** When true, stops click/pointer propagation to parent garment containers. */
  stopPropagation?: boolean
}

export interface PressHoldController {
  onPointerDown: (event: PressHoldPointerEventLike) => void
  onPointerUp: () => void
  onPointerCancel: () => void
  onPointerLeave: () => void
  onBlur: () => void
  onClick: (event?: PressHoldClickEventLike) => void
  stop: () => void
  dispose: () => void
}

type TimerHandle = unknown

interface TimerHost {
  setInterval: (fn: () => void, ms: number) => TimerHandle
  clearInterval: (id: TimerHandle) => void
  setTimeout: (fn: () => void, ms: number) => TimerHandle
  clearTimeout: (id: TimerHandle) => void
}

export function createPressHoldController(options: PressHoldOptions): PressHoldController {
  const timers = globalThis as unknown as TimerHost
  const intervalMs = options.intervalMs ?? PRESS_HOLD_INTERVAL_MS
  let repeatTimer: TimerHandle | null = null
  let clearPointerFlagTimer: TimerHandle | null = null
  let pressing = false
  let handledByPointer = false

  const setPressing = (next: boolean) => {
    if (pressing === next) return
    pressing = next
    options.onPressingChange?.(next)
  }

  const clearRepeat = () => {
    if (repeatTimer !== null) {
      timers.clearInterval(repeatTimer)
      repeatTimer = null
    }
  }

  const schedulePointerFlagReset = () => {
    if (clearPointerFlagTimer !== null) {
      timers.clearTimeout(clearPointerFlagTimer)
    }
    clearPointerFlagTimer = timers.setTimeout(() => {
      clearPointerFlagTimer = null
      handledByPointer = false
    }, 0)
  }

  const stop = () => {
    clearRepeat()
    setPressing(false)
    if (handledByPointer) {
      schedulePointerFlagReset()
    }
  }

  const dispose = () => {
    clearRepeat()
    if (clearPointerFlagTimer !== null) {
      timers.clearTimeout(clearPointerFlagTimer)
      clearPointerFlagTimer = null
    }
    handledByPointer = false
    setPressing(false)
  }

  const onPointerDown = (event: PressHoldPointerEventLike) => {
    if (options.stopPropagation) event.stopPropagation?.()
    if (options.isDisabled?.()) return
    // Ignore secondary/context mouse clicks; touch and pen report button 0 or undefined.
    if (event.pointerType === 'mouse' && event.button !== undefined && event.button !== 0) return

    clearRepeat()
    if (clearPointerFlagTimer !== null) {
      timers.clearTimeout(clearPointerFlagTimer)
      clearPointerFlagTimer = null
    }

    handledByPointer = true
    setPressing(true)
    options.onStep({ repeat: false })

    repeatTimer = timers.setInterval(() => {
      if (options.isDisabled?.()) {
        stop()
        return
      }
      options.onStep({ repeat: true })
    }, intervalMs)
  }

  const onClick = (event?: PressHoldClickEventLike) => {
    if (options.stopPropagation) event?.stopPropagation?.()
    if (handledByPointer) {
      handledByPointer = false
      if (clearPointerFlagTimer !== null) {
        timers.clearTimeout(clearPointerFlagTimer)
        clearPointerFlagTimer = null
      }
      return
    }
    if (options.isDisabled?.()) return
    options.onStep({ repeat: false })
  }

  return {
    onPointerDown,
    onPointerUp: stop,
    onPointerCancel: stop,
    onPointerLeave: stop,
    onBlur: stop,
    onClick,
    stop,
    dispose,
  }
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPressHoldController, PRESS_HOLD_INTERVAL_MS } from './pressHold.ts'

describe('createPressHoldController', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('fires immediately on pointerdown, repeats every 120ms, and suppresses trailing click', () => {
    const steps: boolean[] = []
    const pressingStates: boolean[] = []
    const controller = createPressHoldController({
      onStep: ({ repeat }) => steps.push(repeat),
      onPressingChange: (pressing) => pressingStates.push(pressing),
    })

    controller.onPointerDown({ button: 0, pointerType: 'touch' })
    expect(steps).toEqual([false])
    expect(pressingStates).toEqual([true])

    vi.advanceTimersByTime(PRESS_HOLD_INTERVAL_MS * 3)
    expect(steps).toEqual([false, true, true, true])

    controller.onPointerUp()
    expect(pressingStates).toEqual([true, false])

    // Trailing synthetic click after pointerup must not double-fire.
    controller.onClick()
    expect(steps).toEqual([false, true, true, true])

    // No further ticks after release.
    vi.advanceTimersByTime(PRESS_HOLD_INTERVAL_MS * 2)
    expect(steps).toEqual([false, true, true, true])
  })

  it.each(['onPointerCancel', 'onPointerLeave', 'onBlur'] as const)(
    'stops repeating on %s and re-enables keyboard click afterwards',
    (stopEvent) => {
      const steps: boolean[] = []
      const pressingStates: boolean[] = []
      const controller = createPressHoldController({
        onStep: ({ repeat }) => steps.push(repeat),
        onPressingChange: (pressing) => pressingStates.push(pressing),
      })

      controller.onPointerDown({ button: 0, pointerType: 'mouse' })
      vi.advanceTimersByTime(PRESS_HOLD_INTERVAL_MS)
      expect(steps).toEqual([false, true])

      controller[stopEvent]()
      expect(pressingStates).toEqual([true, false])

      vi.advanceTimersByTime(PRESS_HOLD_INTERVAL_MS * 2)
      expect(steps).toEqual([false, true])

      // Subsequent keyboard Enter/Space triggers click and fires a single step.
      controller.onClick()
      expect(steps).toEqual([false, true, false])
    },
  )

  it('supports single-step keyboard activation via click without pointerdown', () => {
    const steps: boolean[] = []
    const controller = createPressHoldController({
      onStep: ({ repeat }) => steps.push(repeat),
    })

    controller.onClick()
    expect(steps).toEqual([false])
  })

  it('ignores non-primary mouse buttons and disabled state', () => {
    let disabled = false
    const steps: boolean[] = []
    const controller = createPressHoldController({
      onStep: ({ repeat }) => steps.push(repeat),
      isDisabled: () => disabled,
    })

    controller.onPointerDown({ button: 2, pointerType: 'mouse' })
    expect(steps).toEqual([])

    disabled = true
    controller.onPointerDown({ button: 0, pointerType: 'mouse' })
    controller.onClick()
    expect(steps).toEqual([])

    disabled = false
    controller.onPointerDown({ button: 0, pointerType: 'mouse' })
    expect(steps).toEqual([false])

    // Becoming disabled mid-hold stops the repeat loop cleanly.
    disabled = true
    vi.advanceTimersByTime(PRESS_HOLD_INTERVAL_MS * 2)
    expect(steps).toEqual([false])
  })
})

import { describe, expect, it, vi } from 'vitest'
import {
  createPressHoldController,
  PRESS_HOLD_DELAY_MS,
  PRESS_HOLD_INTERVAL_MS,
  PRESS_HOLD_REDUCED_INTERVAL_MS,
  type PressHoldTimers,
} from './pressHold.ts'

function createFakeClock() {
  let now = 0
  let nextId = 1
  const pending = new Map<number, { at: number; cb: () => void }>()

  const timers: PressHoldTimers = {
    setTimeout(callback, ms) {
      const id = nextId++
      pending.set(id, { at: now + ms, cb: callback })
      return id
    },
    clearTimeout(id) {
      pending.delete(id as number)
    },
  }

  const advance = (ms: number) => {
    const target = now + ms
    while (true) {
      let earliestId: number | null = null
      let earliestAt = Infinity
      for (const [id, entry] of pending) {
        if (entry.at <= target && entry.at < earliestAt) {
          earliestAt = entry.at
          earliestId = id
        }
      }
      if (earliestId === null) break
      const entry = pending.get(earliestId)
      pending.delete(earliestId)
      now = earliestAt
      entry?.cb()
    }
    now = target
  }

  return { timers, advance, pendingCount: () => pending.size }
}

describe('createPressHoldController', () => {
  it('applies one step on a quick pointer tap and suppresses the trailing pointer click', () => {
    const clock = createFakeClock()
    const ctrl = createPressHoldController({ timers: clock.timers, reducedMotion: () => false })
    const step = vi.fn()
    const handlers = ctrl.bind(step)

    handlers.onPointerDown({ button: 0, pointerType: 'touch' })
    clock.advance(80)
    handlers.onPointerUp()
    handlers.onClick({ detail: 1 })

    expect(step).toHaveBeenCalledTimes(1)
    expect(clock.pendingCount()).toBe(0)
  })

  it('repeats steps continuously while held and stops on pointerup, pointercancel, or pointerleave', () => {
    const clock = createFakeClock()
    const ctrl = createPressHoldController({ timers: clock.timers, reducedMotion: () => false })
    const step = vi.fn()
    const handlers = ctrl.bind(step)

    handlers.onPointerDown({ button: 0, pointerType: 'touch' })
    expect(step).toHaveBeenCalledTimes(1)

    clock.advance(PRESS_HOLD_DELAY_MS)
    expect(step).toHaveBeenCalledTimes(2)

    clock.advance(PRESS_HOLD_INTERVAL_MS * 3)
    expect(step).toHaveBeenCalledTimes(5)

    handlers.onPointerLeave()
    clock.advance(PRESS_HOLD_INTERVAL_MS * 5)
    expect(step).toHaveBeenCalledTimes(5)
    expect(clock.pendingCount()).toBe(0)

    // pointercancel also stops repeating
    handlers.onPointerDown({ button: 0, pointerType: 'touch' })
    expect(step).toHaveBeenCalledTimes(6)
    handlers.onPointerCancel()
    clock.advance(PRESS_HOLD_DELAY_MS + PRESS_HOLD_INTERVAL_MS * 3)
    expect(step).toHaveBeenCalledTimes(6)
  })

  it('uses the reduced-motion repeat cadence when reduced motion is enabled', () => {
    const clock = createFakeClock()
    const ctrl = createPressHoldController({ timers: clock.timers, reducedMotion: () => true })
    const step = vi.fn()
    const handlers = ctrl.bind(step)

    handlers.onPointerDown({ button: 0, pointerType: 'mouse' })
    expect(step).toHaveBeenCalledTimes(1)

    clock.advance(PRESS_HOLD_DELAY_MS)
    expect(step).toHaveBeenCalledTimes(2)

    // Has not fired yet at normal interval
    clock.advance(PRESS_HOLD_INTERVAL_MS)
    expect(step).toHaveBeenCalledTimes(2)

    // Fires at reduced-motion cadence
    clock.advance(PRESS_HOLD_REDUCED_INTERVAL_MS - PRESS_HOLD_INTERVAL_MS)
    expect(step).toHaveBeenCalledTimes(3)

    ctrl.cancel()
    expect(clock.pendingCount()).toBe(0)
  })

  it('stops repeating automatically when canStep becomes false mid-hold', () => {
    const clock = createFakeClock()
    const ctrl = createPressHoldController({ timers: clock.timers, reducedMotion: () => false })
    let remaining = 3
    const step = vi.fn(() => {
      remaining -= 1
    })
    const handlers = ctrl.bind(step, () => remaining > 0)

    handlers.onPointerDown({ button: 0, pointerType: 'touch' })
    clock.advance(PRESS_HOLD_DELAY_MS + PRESS_HOLD_INTERVAL_MS * 10)

    expect(step).toHaveBeenCalledTimes(3)
    expect(clock.pendingCount()).toBe(0)
  })

  it('supports keyboard Enter/Space clicks (detail === 0) and synthetic clicks without pointerdown', () => {
    const clock = createFakeClock()
    const ctrl = createPressHoldController({ timers: clock.timers, reducedMotion: () => false })
    const step = vi.fn()
    const handlers = ctrl.bind(step)

    handlers.onClick({ detail: 0 })
    handlers.onClick({})
    expect(step).toHaveBeenCalledTimes(2)
  })

  it('ignores non-primary mouse buttons and forwards stopPropagation when enabled', () => {
    const clock = createFakeClock()
    const ctrl = createPressHoldController({
      timers: clock.timers,
      reducedMotion: () => false,
      stopPropagation: true,
    })
    const step = vi.fn()
    const stopPropagation = vi.fn()
    const handlers = ctrl.bind(step)

    handlers.onPointerDown({ button: 2, pointerType: 'mouse', stopPropagation })
    expect(stopPropagation).toHaveBeenCalledTimes(1)
    expect(step).not.toHaveBeenCalled()

    handlers.onClick({ detail: 0, stopPropagation })
    expect(stopPropagation).toHaveBeenCalledTimes(2)
    expect(step).toHaveBeenCalledTimes(1)
  })
})

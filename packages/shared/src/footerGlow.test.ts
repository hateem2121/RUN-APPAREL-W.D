import { afterEach, describe, expect, it, vi } from 'vitest'
import { publishCursor, resetCursorBus } from './cursorBus'
import { type FooterGlowSlab, watchFooterGlow } from './footerGlow'

declare const performance: { now(): number }

interface FakeHit {
  matched: boolean
  insideSlab: boolean
  closest(selector: string): unknown
}

function fakeSlab({
  slabRect = { left: 10, top: 20, right: 210, bottom: 220 },
  markRect = { left: 20, top: 140, right: 200, bottom: 200 },
  withMark = true,
  events,
}: {
  slabRect?: { left: number; top: number; right: number; bottom: number }
  markRect?: { left: number; top: number; right: number; bottom: number }
  withMark?: boolean
  events?: string[]
} = {}) {
  let hit: FakeHit | null = null
  const slabProps = new Map<string, string>()
  const litProps = new Map<string, string>()
  const slabDatasetRaw: { glow?: string | undefined; over?: string | undefined } = {}
  const markDatasetRaw: { lit?: string | undefined } = { lit: 'false' }

  const slabDataset = new Proxy(slabDatasetRaw, {
    set(target, prop, value) {
      events?.push(`write:slabDataset:${String(prop)}`)
      ;(target as Record<string, string | undefined>)[String(prop)] = value as string
      return true
    },
  })

  const markDataset = new Proxy(markDatasetRaw, {
    set(target, prop, value) {
      events?.push(`write:markDataset:${String(prop)}`)
      ;(target as Record<string, string | undefined>)[String(prop)] = value as string
      return true
    },
  })

  const mark = {
    dataset: markDataset,
    getBoundingClientRect: vi.fn(() => {
      events?.push('read:markRect')
      return markRect
    }),
  }

  const lit = {
    style: {
      setProperty: vi.fn((name: string, value: string) => {
        events?.push(`write:litStyle:${name}`)
        litProps.set(name, value)
      }),
    },
  }

  const slab: FooterGlowSlab = {
    dataset: slabDataset,
    style: {
      setProperty: vi.fn((name: string, value: string) => {
        events?.push(`write:slabStyle:${name}`)
        slabProps.set(name, value)
      }),
    },
    ownerDocument: {
      elementFromPoint: vi.fn(() => {
        events?.push('read:elementFromPoint')
        return hit
      }),
    },
    getBoundingClientRect: vi.fn(() => {
      events?.push('read:slabRect')
      return slabRect
    }),
    contains: vi.fn((other) => Boolean(other && (other as FakeHit).insideSlab)),
    querySelector: (selector: string) => {
      if (!withMark) return null
      if (selector === '.footer-mark') return mark
      if (selector === '.footer-mark__layer--lit') return lit
      return null
    },
  }

  return {
    slab,
    mark,
    lit,
    slabProps,
    litProps,
    slabDataset: slabDatasetRaw,
    markDataset: markDatasetRaw,
    setHit(matched: boolean, insideSlab = true) {
      hit = {
        matched,
        insideSlab,
        closest: () => (matched ? {} : null),
      }
    },
    clearHit() {
      hit = null
    },
  }
}

function stubObserver() {
  const observed: unknown[] = []
  let notify: ((entries: readonly { isIntersecting: boolean }[]) => void) | null = null
  let disconnected = false

  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: readonly { isIntersecting: boolean }[]) => void) {
        notify = callback
      }
      observe(target: unknown) {
        observed.push(target)
      }
      disconnect() {
        disconnected = true
      }
    },
  )

  return {
    observed,
    see: (isIntersecting: boolean) => notify?.([{ isIntersecting }]),
    seeBatch: (reports: boolean[]) =>
      notify?.(reports.map((isIntersecting) => ({ isIntersecting }))),
    disconnected: () => disconnected,
  }
}

describe('watchFooterGlow', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    resetCursorBus()
  })

  it('batches all DOM geometry reads before any style or dataset writes', () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    const events: string[] = []
    const f = fakeSlab({ events })
    f.setHit(true)
    const cleanup = watchFooterGlow(f.slab)

    publishCursor({ x: 60, y: 160, placed: true, now: 1000 })

    const lastReadIndex = Math.max(
      events.lastIndexOf('read:slabRect'),
      events.lastIndexOf('read:elementFromPoint'),
      events.lastIndexOf('read:markRect'),
    )
    const firstWriteIndex = events.findIndex((e) => e.startsWith('write:'))

    expect(events.filter((e) => e.startsWith('read:'))).toEqual([
      'read:slabRect',
      'read:elementFromPoint',
      'read:markRect',
    ])
    expect(firstWriteIndex).toBeGreaterThan(-1)
    expect(lastReadIndex).toBeLessThan(firstWriteIndex)
    expect(f.slabProps.get('--gx')).toBe('50px')
    expect(f.slabProps.get('--gy')).toBe('140px')
    expect(f.litProps.get('--mx')).toBe('40px')
    expect(f.litProps.get('--my')).toBe('20px')
    expect(f.slabDataset.glow).toBe('true')
    expect(f.slabDataset.over).toBe('true')
    expect(f.markDataset.lit).toBe('true')
    cleanup()
  })

  it('lingers for 300ms from the first frame seen off content and settles without further moves', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1000)
    vi.stubGlobal('IntersectionObserver', undefined)
    const f = fakeSlab()
    const cleanup = watchFooterGlow(f.slab)

    // Parked on content at t=1000.
    f.setHit(true)
    publishCursor({ x: 50, y: 50, placed: true, now: performance.now() })
    expect(f.slabDataset.over).toBe('true')

    // Large frame gap (e.g. parked cursor or slow Firefox frame at +500ms) before leaving content.
    // The 300ms linger must start from this first off-content frame, not the last on-content frame.
    vi.advanceTimersByTime(500)
    f.clearHit()
    publishCursor({ x: 50, y: 50, placed: true, now: performance.now() })
    expect(f.slabDataset.over).toBe('true')

    // Still lingering at +250ms (would have dropped under the old 180ms window).
    vi.advanceTimersByTime(250)
    expect(f.slabDataset.over).toBe('true')

    // Settle timer fires right after 300ms and releases data-over without another cursor event.
    vi.advanceTimersByTime(55)
    expect(f.slabDataset.over).toBe('false')
    cleanup()
  })

  it('resets linger and wordmark state when leaving the slab so re-entry onto empty ground does not linger', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1000)
    vi.stubGlobal('IntersectionObserver', undefined)
    const f = fakeSlab()
    const cleanup = watchFooterGlow(f.slab)

    // Over content and wordmark.
    f.setHit(true)
    publishCursor({ x: 60, y: 160, placed: true, now: performance.now() })
    expect(f.slabDataset.glow).toBe('true')
    expect(f.slabDataset.over).toBe('true')
    expect(f.markDataset.lit).toBe('true')

    // Leave the slab completely.
    vi.advanceTimersByTime(16)
    publishCursor({ x: 0, y: 0, placed: true, now: performance.now() })
    expect(f.slabDataset.glow).toBe('false')
    expect(f.markDataset.lit).toBe('false')

    // Re-enter onto empty ground: must NOT linger from the prior content visit.
    f.clearHit()
    vi.advanceTimersByTime(16)
    publishCursor({ x: 60, y: 50, placed: true, now: performance.now() })
    expect(f.slabDataset.glow).toBe('true')
    expect(f.slabDataset.over).toBe('false')
    expect(f.markDataset.lit).toBe('false')
    cleanup()
  })

  it('pauses off-screen via IntersectionObserver, respects batched entries, and cleans up', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1000)
    const obs = stubObserver()
    const f = fakeSlab()
    f.setHit(true)
    const cleanup = watchFooterGlow(f.slab)

    expect(obs.observed).toEqual([f.slab])

    // Off-screen cursor frames cause zero layout reads.
    publishCursor({ x: 60, y: 160, placed: true, now: performance.now() })
    expect(f.slab.getBoundingClientRect).not.toHaveBeenCalled()
    expect(f.slabDataset.glow).toBeUndefined()

    // Batched [true, false] (fast scroll in and out): must stay paused and do no layout reads.
    obs.seeBatch([true, false])
    expect(f.slab.getBoundingClientRect).not.toHaveBeenCalled()
    expect(f.slabDataset.glow).toBeUndefined()

    // Batched [false, true]: subscribes and replays the latest cursor point.
    obs.seeBatch([false, true])
    expect(f.slab.getBoundingClientRect).toHaveBeenCalledTimes(1)
    expect(f.slabDataset.glow).toBe('true')
    expect(f.slabDataset.over).toBe('true')
    expect(f.markDataset.lit).toBe('true')

    // Start linger, then leave viewport: resets glow, over, lit, and cancels linger timer.
    f.clearHit()
    vi.advanceTimersByTime(16)
    publishCursor({ x: 60, y: 160, placed: true, now: performance.now() })
    expect(f.slabDataset.over).toBe('true')

    vi.mocked(f.slab.getBoundingClientRect).mockClear()
    obs.see(false)
    expect(f.slabDataset.glow).toBe('false')
    expect(f.slabDataset.over).toBe('false')
    expect(f.markDataset.lit).toBe('false')

    // Advancing past the 300ms linger window and publishing more points does nothing off-screen.
    vi.advanceTimersByTime(400)
    publishCursor({ x: 60, y: 160, placed: true, now: performance.now() })
    expect(f.slab.getBoundingClientRect).not.toHaveBeenCalled()

    // Re-enter viewport onto empty ground: must NOT linger from before leaving viewport.
    obs.see(true)
    expect(f.slabDataset.glow).toBe('true')
    expect(f.slabDataset.over).toBe('false')

    // Cleanup disconnects observer and unsubscribes.
    vi.mocked(f.slab.getBoundingClientRect).mockClear()
    cleanup()
    expect(obs.disconnected()).toBe(true)
    publishCursor({ x: 60, y: 160, placed: true, now: performance.now() })
    expect(f.slab.getBoundingClientRect).not.toHaveBeenCalled()
  })

  it('switches wordmark lit off when pointer moves off the wordmark inside the slab', () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    const f = fakeSlab()
    f.setHit(false)
    const cleanup = watchFooterGlow(f.slab)

    publishCursor({ x: 60, y: 160, placed: true, now: 1000 })
    expect(f.markDataset.lit).toBe('true')

    publishCursor({ x: 60, y: 50, placed: true, now: 1016 })
    expect(f.markDataset.lit).toBe('false')
    cleanup()
  })
})

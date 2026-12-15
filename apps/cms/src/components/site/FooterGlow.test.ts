import { publishCursor, resetCursorBus } from '@run-apparel/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { attachFooterGlow } from './FooterGlow'

interface FakeElement {
  dataset: Record<string, string | undefined>
  style: {
    props: Record<string, string>
    setProperty: (prop: string, value: string) => void
    getPropertyValue: (prop: string) => string
  }
  getBoundingClientRect: () => DOMRect
  querySelector: (selector: string) => FakeElement | null
  contains: (node: unknown) => boolean
  closest: (selector: string) => FakeElement | null
}

function makeRect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect
}

function createSlabFixture(options?: {
  slabRect?: DOMRect
  markRect?: DOMRect
  onEvent?: (event: string) => void
}) {
  const events: string[] = []
  const record = (event: string) => {
    events.push(event)
    options?.onEvent?.(event)
  }

  const makeTrackedDataset = (label: string, initial: Record<string, string | undefined> = {}) =>
    new Proxy(initial, {
      set(target, prop, value) {
        record(`write:${label}Dataset:${String(prop)}`)
        target[String(prop)] = String(value)
        return true
      },
    })

  const makeTrackedStyle = (label: string) => {
    const props: Record<string, string> = {}
    return {
      props,
      setProperty(prop: string, value: string) {
        record(`write:${label}Style:${prop}`)
        props[prop] = value
      },
      getPropertyValue(prop: string) {
        return props[prop] ?? ''
      },
    }
  }

  const slabRect = options?.slabRect ?? makeRect(0, 0, 200, 200)
  const markRect = options?.markRect ?? makeRect(0, 0, 200, 200)

  const contentNode: FakeElement = {
    dataset: {},
    style: makeTrackedStyle('content'),
    getBoundingClientRect: () => slabRect,
    querySelector: () => null,
    contains: () => false,
    closest: (selector: string) => (selector.includes('.footer-q') ? contentNode : null),
  }

  const emptyNode: FakeElement = {
    dataset: {},
    style: makeTrackedStyle('empty'),
    getBoundingClientRect: () => slabRect,
    querySelector: () => null,
    contains: () => false,
    closest: () => null,
  }

  const lit: FakeElement = {
    dataset: {},
    style: makeTrackedStyle('lit'),
    getBoundingClientRect: () => markRect,
    querySelector: () => null,
    contains: () => false,
    closest: () => null,
  }

  const mark: FakeElement = {
    dataset: makeTrackedDataset('mark', { lit: 'false' }),
    style: makeTrackedStyle('mark'),
    getBoundingClientRect: vi.fn(() => {
      record('read:markRect')
      return markRect
    }),
    querySelector: () => null,
    contains: () => false,
    closest: (selector: string) => (selector.includes('.footer-mark') ? mark : null),
  }

  const slab: FakeElement = {
    dataset: makeTrackedDataset('slab'),
    style: makeTrackedStyle('slab'),
    getBoundingClientRect: vi.fn(() => {
      record('read:slabRect')
      return slabRect
    }),
    querySelector: (selector: string) => {
      if (selector === '.footer-mark') return mark
      if (selector === '.footer-mark__layer--lit') return lit
      return null
    },
    contains: (node: unknown) => node === contentNode || node === emptyNode || node === mark,
    closest: () => null,
  }

  return { slab, mark, lit, contentNode, emptyNode, events }
}

describe('attachFooterGlow', () => {
  let underElement: FakeElement | null = null
  let elementFromPointSpy: ReturnType<typeof vi.fn>

  beforeEach(() => {
    underElement = null
    elementFromPointSpy = vi.fn(() => underElement)
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('document', {
      elementFromPoint: elementFromPointSpy,
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    resetCursorBus()
  })

  it('skips layout reads while off-screen, replays on viewport entry, and resets on exit', () => {
    vi.useFakeTimers()
    const observed: Element[] = []
    let notify: ((entries: IntersectionObserverEntry[]) => void) | undefined
    let disconnected = false
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: IntersectionObserverCallback) {
          notify = (entries) => callback(entries, this as unknown as IntersectionObserver)
        }
        observe(el: Element) {
          observed.push(el)
        }
        disconnect() {
          disconnected = true
        }
      },
    )

    const { slab, mark, contentNode, emptyNode } = createSlabFixture()
    underElement = contentNode
    const detach = attachFooterGlow(slab as unknown as HTMLElement)

    expect(observed).toEqual([slab])

    // Pointer moves while footer is off-screen: zero layout reads and no glow writes.
    publishCursor({ x: 50, y: 60, placed: true, now: 1000 })
    publishCursor({ x: 55, y: 65, placed: true, now: 1016 })
    expect(slab.getBoundingClientRect).not.toHaveBeenCalled()
    expect(mark.getBoundingClientRect).not.toHaveBeenCalled()
    expect(elementFromPointSpy).not.toHaveBeenCalled()
    expect(slab.dataset.glow).toBeUndefined()

    // Footer enters viewport: cursorBus replays the last point and activates glow + wordmark.
    notify?.([{ isIntersecting: true } as IntersectionObserverEntry])
    expect(slab.getBoundingClientRect).toHaveBeenCalledTimes(1)
    expect(elementFromPointSpy).toHaveBeenCalledTimes(1)
    expect(mark.getBoundingClientRect).toHaveBeenCalledTimes(1)
    expect(slab.dataset.glow).toBe('true')
    expect(slab.dataset.over).toBe('true')
    expect(mark.dataset.lit).toBe('true')

    // Move off content to start the 300ms linger timer, then scroll footer off-screen.
    underElement = emptyNode
    publishCursor({ x: 55, y: 65, placed: true, now: 1050 })
    expect(slab.dataset.over).toBe('true')

    vi.mocked(slab.getBoundingClientRect).mockClear()
    vi.mocked(mark.getBoundingClientRect).mockClear()
    elementFromPointSpy.mockClear()

    notify?.([{ isIntersecting: false } as IntersectionObserverEntry])
    expect(slab.dataset.glow).toBe('false')
    expect(slab.dataset.over).toBe('false')
    expect(mark.dataset.lit).toBe('false')

    // Advancing past the 300ms linger window and publishing more cursor frames does nothing off-screen.
    vi.advanceTimersByTime(400)
    publishCursor({ x: 55, y: 65, placed: true, now: 1500 })
    expect(slab.getBoundingClientRect).not.toHaveBeenCalled()
    expect(mark.getBoundingClientRect).not.toHaveBeenCalled()
    expect(elementFromPointSpy).not.toHaveBeenCalled()
    expect(slab.dataset.glow).toBe('false')

    // Re-entering over empty ground must not carry stale wasOver/leftAt linger state.
    notify?.([{ isIntersecting: true } as IntersectionObserverEntry])
    expect(slab.dataset.glow).toBe('true')
    expect(slab.dataset.over).toBe('false')

    detach()
    expect(disconnected).toBe(true)
  })

  it('batches all DOM geometry reads before style and dataset writes inside light()', () => {
    const { slab, mark, lit, contentNode, events } = createSlabFixture()
    elementFromPointSpy.mockImplementation(() => {
      events.push('read:elementFromPoint')
      return contentNode
    })

    // Without IntersectionObserver, attaches immediately as a fallback.
    vi.stubGlobal('IntersectionObserver', undefined)
    const detach = attachFooterGlow(slab as unknown as HTMLElement)

    publishCursor({ x: 50, y: 60, placed: true, now: 1000 })

    const readIndices = [
      events.lastIndexOf('read:slabRect'),
      events.lastIndexOf('read:elementFromPoint'),
      events.lastIndexOf('read:markRect'),
    ]
    const lastReadIndex = Math.max(...readIndices)
    const firstWriteIndex = events.findIndex((e) => e.startsWith('write:'))

    expect(events.filter((e) => e.startsWith('read:'))).toEqual([
      'read:slabRect',
      'read:elementFromPoint',
      'read:markRect',
    ])
    expect(firstWriteIndex).toBeGreaterThan(-1)
    expect(lastReadIndex).toBeLessThan(firstWriteIndex)
    expect(slab.style.getPropertyValue('--gx')).toBe('50px')
    expect(slab.style.getPropertyValue('--gy')).toBe('60px')
    expect(lit.style.getPropertyValue('--mx')).toBe('50px')
    expect(lit.style.getPropertyValue('--my')).toBe('60px')
    expect(mark.dataset.lit).toBe('true')

    detach()
  })

  it('holds data-over for 300ms from the first frame off content, then releases via settle timer', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    vi.stubGlobal('IntersectionObserver', undefined)

    const { slab, contentNode, emptyNode } = createSlabFixture()
    const detach = attachFooterGlow(slab as unknown as HTMLElement)

    // Land on content at t=100, then stay parked for 500ms before leaving.
    underElement = contentNode
    publishCursor({ x: 40, y: 40, placed: true, now: 100 })
    expect(slab.dataset.glow).toBe('true')
    expect(slab.dataset.over).toBe('true')

    // First frame seen off content at t=600 starts the 300ms linger window (not t=100).
    vi.advanceTimersByTime(600)
    underElement = emptyNode
    publishCursor({ x: 80, y: 80, placed: true, now: performance.now() })
    expect(slab.dataset.over).toBe('true')

    // Still lingering at +250ms with no further cursor movement.
    vi.advanceTimersByTime(250)
    expect(slab.dataset.over).toBe('true')

    // Settle timer fires just after 300ms and releases data-over without further movement.
    vi.advanceTimersByTime(60)
    expect(slab.dataset.over).toBe('false')

    // Leaving the slab clears glow and wordmark without lingering.
    publishCursor({ x: 40, y: 40, placed: false, now: performance.now() })
    expect(slab.dataset.glow).toBe('false')

    detach()
  })
})

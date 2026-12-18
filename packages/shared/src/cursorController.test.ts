import { afterEach, describe, expect, it, vi } from 'vitest'
import { type CursorPoint, resetCursorBus, subscribeToCursor } from './cursorBus'
import {
  CURSOR_RING_INFLATED_SCALE,
  CURSOR_TRAIL_FACTOR,
  mountSharedCursor,
  type SharedCursorDocument,
  type SharedCursorElement,
  type SharedCursorMouseEvent,
  type SharedCursorPointerEvent,
  type SharedCursorWindow,
} from './cursorController'

interface FakeElement extends SharedCursorElement {
  readonly tagName: 'span' | 'div'
  readonly attributes: Map<string, string>
  readonly children: FakeElement[]
  removed: boolean
}

function createFakeEnvironment() {
  const classes = new Set<string>()
  const bodyChildren: FakeElement[] = []
  const winListeners = {
    mousemove: new Set<(event: SharedCursorMouseEvent) => void>(),
    scroll: new Set<() => void>(),
  }
  const docListeners = {
    pointerover: new Set<(event: SharedCursorPointerEvent) => void>(),
    mouseleave: new Set<() => void>(),
    toggle: new Set<(event: { readonly target: unknown; readonly newState?: string }) => void>(),
  }
  const topLayer: FakeElement[] = []

  const makeElement = (tagName: 'span' | 'div'): FakeElement => {
    const el: FakeElement = {
      tagName,
      id: '',
      className: '',
      attributes: new Map(),
      children: [],
      removed: false,
      dataset: {},
      style: { transform: '' },
      popover: null,
      setAttribute(name: string, value: string) {
        this.attributes.set(name, value)
      },
      appendChild(child: SharedCursorElement) {
        this.children.push(child as FakeElement)
        return child
      },
      remove() {
        this.removed = true
        const idx = bodyChildren.indexOf(this)
        if (idx >= 0) bodyChildren.splice(idx, 1)
      },
      matches(selectors: string) {
        return selectors === ':popover-open' && topLayer.includes(this)
      },
      showPopover() {
        topLayer.push(this)
      },
      hidePopover() {
        const idx = topLayer.indexOf(this)
        if (idx >= 0) topLayer.splice(idx, 1)
      },
    }
    return el
  }

  const doc: SharedCursorDocument = {
    body: {
      appendChild(child: SharedCursorElement) {
        bodyChildren.push(child as FakeElement)
        return child
      },
    },
    documentElement: {
      classList: {
        add(token: string) {
          classes.add(token)
        },
        remove(token: string) {
          classes.delete(token)
        },
      },
    },
    createElement: makeElement,
    querySelectorAll: () => topLayer.slice(),
    addEventListener(type: string, listener: unknown) {
      if (type === 'pointerover') {
        docListeners.pointerover.add(listener as (event: SharedCursorPointerEvent) => void)
      } else if (type === 'mouseleave') {
        docListeners.mouseleave.add(listener as () => void)
      } else if (type === 'toggle') {
        docListeners.toggle.add(
          listener as (event: { readonly target: unknown; readonly newState?: string }) => void,
        )
      }
    },
    removeEventListener(type: string, listener: unknown) {
      if (type === 'pointerover') {
        docListeners.pointerover.delete(listener as (event: SharedCursorPointerEvent) => void)
      } else if (type === 'mouseleave') {
        docListeners.mouseleave.delete(listener as () => void)
      } else if (type === 'toggle') {
        docListeners.toggle.delete(
          listener as (event: { readonly target: unknown; readonly newState?: string }) => void,
        )
      }
    },
  }

  const win: SharedCursorWindow = {
    addEventListener(type: string, listener: unknown) {
      if (type === 'mousemove') {
        winListeners.mousemove.add(listener as (event: SharedCursorMouseEvent) => void)
      } else if (type === 'scroll') {
        winListeners.scroll.add(listener as () => void)
      }
    },
    removeEventListener(type: string, listener: unknown) {
      if (type === 'mousemove') {
        winListeners.mousemove.delete(listener as (event: SharedCursorMouseEvent) => void)
      } else if (type === 'scroll') {
        winListeners.scroll.delete(listener as () => void)
      }
    },
  }

  const frames = new Map<number, (time: number) => void>()
  let nextFrameId = 1
  const raf = vi.fn((cb: (time: number) => void) => {
    const id = nextFrameId
    nextFrameId += 1
    frames.set(id, cb)
    return id
  })
  const caf = vi.fn((id: number) => {
    frames.delete(id)
  })
  vi.stubGlobal('requestAnimationFrame', raf)
  vi.stubGlobal('cancelAnimationFrame', caf)
  let perfNow = 100
  vi.stubGlobal('performance', { now: () => perfNow })

  const flushFrame = (now: number) => {
    const entries = [...frames.entries()]
    frames.clear()
    for (const [, cb] of entries) cb(now)
  }

  const emitMove = (clientX: number, clientY: number, target: unknown = null) => {
    for (const fn of winListeners.mousemove) fn({ clientX, clientY, target })
  }
  const emitOver = (target: unknown) => {
    for (const fn of docListeners.pointerover) fn({ target })
  }
  const emitScroll = () => {
    for (const fn of winListeners.scroll) fn()
  }
  const emitLeave = () => {
    for (const fn of docListeners.mouseleave) fn()
  }

  return {
    doc,
    win,
    classes,
    bodyChildren,
    winListeners,
    docListeners,
    frames,
    raf,
    caf,
    setNow: (value: number) => {
      perfNow = value
    },
    flushFrame,
    emitMove,
    emitOver,
    emitScroll,
    emitLeave,
  }
}

describe('mountSharedCursor', () => {
  afterEach(() => {
    resetCursorBus()
    vi.unstubAllGlobals()
  })

  it('exports the shared scale and trail constants', () => {
    expect(CURSOR_RING_INFLATED_SCALE).toBe(1.53)
    expect(CURSOR_TRAIL_FACTOR).toBe(0.22)
  })

  it('mounts dot and ring inside a wrapper div when hostId is provided and removes host on teardown', () => {
    const env = createFakeEnvironment()
    const stop = mountSharedCursor({ doc: env.doc, win: env.win, hostId: 'polish-cursor-root' })

    expect(env.bodyChildren).toHaveLength(1)
    const host = env.bodyChildren[0]!
    expect(host.tagName).toBe('div')
    expect(host.id).toBe('polish-cursor-root')
    expect(host.children.map((c) => c.className)).toEqual(['cursor-dot', 'cursor-ring'])
    expect(host.children[0]!.attributes.get('aria-hidden')).toBe('true')
    expect(host.children[0]!.dataset.hidden).toBe('true')
    expect(host.children[1]!.dataset.hidden).toBe('true')
    expect(host.children[1]!.dataset.pointer).toBe('false')

    stop()
    expect(host.removed).toBe(true)
    expect(env.bodyChildren).toHaveLength(0)
  })

  it('mounts dot and ring directly on body without hostId and cleans up listeners, rAF, and classes', () => {
    const env = createFakeEnvironment()
    const stop = mountSharedCursor({ doc: env.doc, win: env.win })

    expect(env.bodyChildren.map((c) => c.className)).toEqual(['cursor-dot', 'cursor-ring'])
    const [dot, ring] = env.bodyChildren

    env.emitMove(120, 80)
    expect(env.classes.has('has-custom-cursor')).toBe(true)
    expect(env.frames.size).toBe(1)

    stop()
    expect(env.caf).toHaveBeenCalledTimes(1)
    expect(env.frames.size).toBe(0)
    expect(env.classes.has('has-custom-cursor')).toBe(false)
    expect(env.winListeners.mousemove.size).toBe(0)
    expect(env.winListeners.scroll.size).toBe(0)
    expect(env.docListeners.pointerover.size).toBe(0)
    expect(env.docListeners.mouseleave.size).toBe(0)
    expect(env.docListeners.toggle.size).toBe(0)
    expect(dot!.removed).toBe(true)
    expect(ring!.removed).toBe(true)
  })

  it('updates interactive and 3D state on pointerover under a stationary pointer, ignoring it before placement', () => {
    const env = createFakeEnvironment()
    const stop = mountSharedCursor({ doc: env.doc, win: env.win })
    const [dot, ring] = env.bodyChildren

    const button = { closest: () => ({}) }
    const threeD = { localName: 'model-viewer', closest: () => null }
    const plain = { closest: () => null }

    // Before first mousemove, pointerover is ignored.
    env.emitOver(button)
    expect(ring!.dataset.pointer).toBe('false')
    expect(env.classes.has('has-custom-cursor')).toBe(false)

    // Place pointer over plain content and settle.
    env.emitMove(200, 150, plain)
    env.flushFrame(16)
    expect(ring!.dataset.pointer).toBe('false')
    expect(dot!.dataset.hidden).toBe('false')
    expect(env.frames.size).toBe(0)

    // Stationary pointerover onto a button schedules scale inflation.
    env.emitOver(button)
    expect(ring!.dataset.pointer).toBe('true')
    expect(env.frames.size).toBe(1)
    env.flushFrame(32)
    expect(ring!.style.transform).toContain('translate3d(200px, 150px, 0) scale(')
    expect(ring!.style.transform).not.toBe('translate3d(200px, 150px, 0) scale(1)')

    // Stationary pointerover onto model-viewer hides both spans.
    env.emitOver(threeD)
    expect(dot!.dataset.hidden).toBe('true')
    expect(ring!.dataset.hidden).toBe('true')

    stop()
  })

  it('caches lastTarget to skip redundant closest() scans and clears cache on mouseleave', () => {
    const env = createFakeEnvironment()
    const stop = mountSharedCursor({ doc: env.doc, win: env.win })
    const closest = vi.fn(() => ({}))
    const button = { closest }

    env.emitMove(10, 10, button)
    env.emitMove(12, 14, button)
    env.emitMove(16, 18, button)
    expect(closest).toHaveBeenCalledTimes(1)

    env.emitLeave()
    env.emitMove(20, 20, button)
    expect(closest).toHaveBeenCalledTimes(2)

    stop()
  })

  it('re-publishes cursor coordinates on scroll for watchFooterGlow only when placed', () => {
    const env = createFakeEnvironment()
    const seen: CursorPoint[] = []
    const unsub = subscribeToCursor((point) => seen.push(point))
    const stop = mountSharedCursor({ doc: env.doc, win: env.win })

    // Scroll before placement does not schedule paint or publish.
    env.emitScroll()
    expect(env.frames.size).toBe(0)
    expect(seen).toHaveLength(0)

    // Place and settle.
    env.emitMove(300, 400)
    env.flushFrame(16)
    expect(seen).toHaveLength(1)
    expect(env.frames.size).toBe(0)

    // Scroll under stationary pointer schedules one rAF and re-publishes.
    env.emitScroll()
    expect(env.frames.size).toBe(1)
    env.flushFrame(64)
    expect(seen).toHaveLength(2)
    expect(seen[1]).toEqual({ x: 300, y: 400, placed: true, now: 64 })

    unsub()
    stop()
  })

  it('cancels pending rAF and resets last = 0 on mouseleave', () => {
    const env = createFakeEnvironment()
    const seen: CursorPoint[] = []
    const unsub = subscribeToCursor((point) => seen.push(point))
    const stop = mountSharedCursor({ doc: env.doc, win: env.win })
    const [dot, ring] = env.bodyChildren

    // Start moving so a trailing rAF is pending.
    env.emitMove(100, 100)
    env.flushFrame(100)
    env.emitMove(400, 100)
    env.flushFrame(116)
    expect(env.frames.size).toBe(1)

    // Leave cancels pending frame, hides spans, removes class, and publishes placed: false.
    env.setNow(250)
    env.emitLeave()
    expect(env.caf).toHaveBeenCalledTimes(1)
    expect(env.frames.size).toBe(0)
    expect(env.classes.has('has-custom-cursor')).toBe(false)
    expect(dot!.dataset.hidden).toBe('true')
    expect(ring!.dataset.hidden).toBe('true')
    expect(seen.at(-1)?.placed).toBe(false)
    expect(seen.at(-1)?.now).toBe(250)

    // Re-entering much later snaps to new coordinates and uses a single 60Hz frame dt (last = 0),
    // rather than computing dt = 5000 - 116.
    env.emitMove(50, 50)
    env.flushFrame(5000)
    expect(ring!.style.transform).toBe('translate3d(50px, 50px, 0) scale(1)')

    unsub()
    stop()
  })
})

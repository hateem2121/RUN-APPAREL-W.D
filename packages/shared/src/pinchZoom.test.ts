import { describe, expect, it, vi } from 'vitest'
import { followPinch, wheelZoomScale } from './pinchZoom.ts'
import { scaleFieldOfView } from './viewerCamera.ts'

/**
 * The arithmetic and the bookkeeping. That real fingers and a real wheel move a real garment by this
 * much is `apps/viewer/e2e/pinch-zoom-webgl.spec.ts`, which drives the browser's own input.
 */

type Listener = (event: never) => void

/** A stand-in `<model-viewer>`: it only keeps the property and hands events to the listeners. */
function fakeModel(fieldOfView = '30deg') {
  const listeners = new Map<string, Listener>()
  return {
    fieldOfView,
    zoomSensitivity: 1,
    disableZoom: false,
    addEventListener: (type: string, listener: Listener) => void listeners.set(type, listener),
    removeEventListener: (type: string, listener: Listener) => {
      if (listeners.get(type) === listener) listeners.delete(type)
    },
    send: (type: string, event: object) =>
      listeners.get(type)?.({ defaultPrevented: true, ...event } as never),
    listening: () => listeners.size,
  }
}

/** How many times larger than at `30deg` the garment is drawn now. */
const grown = (mv: { fieldOfView: string }) =>
  Math.tan((15 * Math.PI) / 180) / Math.tan((Number.parseFloat(mv.fieldOfView) * Math.PI) / 360)

const finger = (pointerId: number, clientX: number, clientY = 0) => ({
  pointerId,
  clientX,
  clientY,
  pointerType: 'touch',
  isPrimary: pointerId === 0,
})

/** Two fingers from `from` to `to` pixels apart, moved one at a time as a browser reports them. */
function pinch(mv: ReturnType<typeof fakeModel>, from: number, to: number, steps = 12) {
  mv.send('pointerdown', finger(0, -from / 2))
  mv.send('pointerdown', finger(1, from / 2))
  for (let i = 1; i <= steps; i++) {
    const gap = from + ((to - from) * i) / steps
    mv.send('pointermove', finger(0, -gap / 2))
    mv.send('pointermove', finger(1, gap / 2))
  }
  mv.send('pointerup', finger(0, -to / 2))
  mv.send('pointerup', finger(1, to / 2))
}

const follow = (mv: ReturnType<typeof fakeModel>, onZoom = vi.fn()) => ({
  stop: followPinch(mv, { home: '30deg', onZoom }),
  onZoom,
})

describe('wheelZoomScale', () => {
  it('reads a trackpad pinch by the browsers’ own law, however many events it comes in', () => {
    // deltaY = -100 ln(2) = -69.3, in 12 events: the pinch measured on the live site.
    const step = wheelZoomScale({ deltaY: (-100 * Math.LN2) / 12, ctrlKey: true })
    expect(step ** 12).toBeCloseTo(2, 5)
  })

  it('holds one Ctrl + mouse notch to 1.25x, the same both ways', () => {
    expect(wheelZoomScale({ deltaY: -100, ctrlKey: true })).toBe(1.25)
    expect(wheelZoomScale({ deltaY: 100, ctrlKey: true })).toBe(1 / 1.25)
  })

  it('keeps a wheel without Ctrl at 16% a notch', () => {
    expect(wheelZoomScale({ deltaY: -100, ctrlKey: false })).toBeCloseTo(1.162, 3)
  })
})

describe('scaleFieldOfView', () => {
  it('scales the size, not the angle, and stops at both ends', () => {
    const bounds = { minDeg: 1, maxDeg: 30 }
    expect(scaleFieldOfView(30, 2, bounds)).toBeCloseTo(15.26, 2)
    expect(scaleFieldOfView(30, 0.5, bounds)).toBe(30)
    expect(scaleFieldOfView(2, 50, bounds)).toBe(1)
  })
})

describe('followPinch', () => {
  it('switches off the library’s own zoom', () => {
    const mv = fakeModel()
    follow(mv)
    expect(mv.zoomSensitivity).toBe(0)
  })

  it('grows the garment as far as the fingers part, from any starting gap, and back again', () => {
    for (const [from, to] of [
      [100, 200],
      [40, 80],
      [150, 300],
    ] as const) {
      const mv = fakeModel()
      follow(mv)
      pinch(mv, from, to)
      expect(grown(mv), `${from} to ${to} px`).toBeCloseTo(2, 2)
      pinch(mv, to, from)
      expect(grown(mv), `${to} back to ${from} px`).toBeCloseTo(1, 2)
    }
  })

  it('reports each step, and stays silent when the garment is already as far out as it goes', () => {
    const mv = fakeModel()
    const { onZoom } = follow(mv)
    pinch(mv, 200, 100)
    expect(mv.fieldOfView).toBe('30deg')
    expect(onZoom).not.toHaveBeenCalled()
    mv.send('wheel', { deltaY: -5, ctrlKey: true })
    expect(onZoom).toHaveBeenCalledTimes(1)
  })

  it('leaves the wheel and the fingers to the page while zoom is off', () => {
    const mv = fakeModel()
    follow(mv)
    mv.disableZoom = true
    // model-viewer drops its wheel listener under `disable-zoom`, so nothing cancels the event.
    mv.send('wheel', { deltaY: -100, ctrlKey: true, defaultPrevented: false })
    pinch(mv, 100, 200)
    expect(mv.fieldOfView).toBe('30deg')
  })

  it('zooms with Page Down and Page Up, only when the model has the keys', () => {
    const mv = fakeModel()
    follow(mv)
    mv.send('keydown', { key: 'PageDown', defaultPrevented: false })
    mv.send('keydown', { key: 'ArrowLeft' })
    expect(mv.fieldOfView).toBe('30deg')
    mv.send('keydown', { key: 'PageDown' })
    expect(grown(mv)).toBeCloseTo(1.05, 3)
    mv.send('keydown', { key: 'PageUp' })
    expect(grown(mv)).toBeCloseTo(1, 3)
  })

  it('ignores a mouse drag, a third finger, and a finger whose end was never reported', () => {
    const mv = fakeModel()
    follow(mv)
    mv.send('pointerdown', { ...finger(0, 0), pointerType: 'mouse' })
    mv.send('pointermove', { ...finger(0, 90), pointerType: 'mouse' })
    expect(mv.fieldOfView).toBe('30deg')

    for (const id of [0, 1, 2]) mv.send('pointerdown', finger(id, id * 50))
    mv.send('pointermove', finger(2, 400))
    expect(mv.fieldOfView).toBe('30deg')

    // Fingers 0 to 2 are still listed; a new first finger starts over, or no pinch would ever work.
    pinch(mv, 100, 200)
    expect(grown(mv)).toBeCloseTo(2, 2)
  })

  it('stops listening when the garment leaves the page', () => {
    const mv = fakeModel()
    const { stop } = follow(mv)
    expect(mv.listening()).toBe(6)
    stop()
    expect(mv.listening()).toBe(0)
  })
})

import { describe, expect, it } from 'vitest'
import {
  CURSOR_INTERACTIVE,
  cursorGrows,
  cursorOverThreeD,
  FRAME_MS,
  keepAboveTopLayer,
  ringTransform,
  type TopLayerDocument,
  type TopLayerElement,
  trail,
} from './cursorRules'

/**
 * Polish F4 and F5 (2026-10-04). What would have to break for these to fail: the ring not
 * growing over a form box, the dot and ring staying over the 3D window, or the pointer falling
 * back under the open menu. The browser half (what the visitor sees) is in both e2e suites.
 */

/**
 * A stand-in top layer, ordered as the spec orders it: showing appends, hiding removes, and the
 * LAST element is drawn on top. The browser fires `toggle` after each change; so does this.
 */
function topLayer() {
  const layer: TopLayerElement[] = []
  const listeners = new Set<(event: { target: unknown; newState?: string }) => void>()
  const element = (): TopLayerElement => {
    const self: TopLayerElement = {
      popover: null,
      matches: (selectors) => selectors === ':popover-open' && layer.includes(self),
      showPopover() {
        if (layer.includes(self)) throw new Error('InvalidStateError: already showing')
        layer.push(self)
      },
      hidePopover() {
        const at = layer.indexOf(self)
        if (at >= 0) layer.splice(at, 1)
      },
    }
    return self
  }
  const doc: TopLayerDocument = {
    querySelectorAll: () => layer.slice(),
    addEventListener: (_type, listener) => void listeners.add(listener),
    removeEventListener: (_type, listener) => void listeners.delete(listener),
  }
  const fire = (target: TopLayerElement, newState: 'open' | 'closed') => {
    for (const listener of listeners) listener({ target, newState })
  }
  const open = (target: TopLayerElement) => {
    target.showPopover()
    fire(target, 'open')
  }
  const close = (target: TopLayerElement) => {
    target.hidePopover()
    fire(target, 'closed')
  }
  return { layer, element, doc, open, close, fire, listening: () => listeners.size }
}

describe('where the ring grows (F4)', () => {
  it('names every kind of control a visitor can click, type in or pick from', () => {
    for (const kind of [
      'a[href]',
      'button',
      'input',
      'select',
      'textarea',
      'label',
      '[role="tab"]',
    ]) {
      expect(CURSOR_INTERACTIVE).toContain(kind)
    }
  })

  it('asks the target itself, and copes with no target', () => {
    const asked: string[] = []
    const target = {
      closest: (selectors: string) => {
        asked.push(selectors)
        return {}
      },
    }
    expect(cursorGrows(target)).toBe(true)
    expect(asked).toEqual([CURSOR_INTERACTIVE])
    expect(cursorGrows({ closest: () => null })).toBe(false)
    expect(cursorGrows(null)).toBe(false)
  })
})

describe('the 3D window (F4, Q19)', () => {
  it('is the model-viewer host, which every event from inside it is retargeted to', () => {
    expect(cursorOverThreeD({ localName: 'model-viewer' })).toBe(true)
  })

  it('is not a control laid over the model, nor anything else', () => {
    expect(cursorOverThreeD({ localName: 'button' })).toBe(false)
    expect(cursorOverThreeD({ localName: 'canvas' })).toBe(false)
    expect(cursorOverThreeD(null)).toBe(false)
  })
})

describe('the dot and ring stay above the open menu (F5)', () => {
  it('counts a modal dialog as open too, which matches another selector', () => {
    const asked: string[] = []
    const { element, doc, open } = topLayer()
    const all = doc.querySelectorAll
    doc.querySelectorAll = (selectors) => {
      asked.push(selectors)
      return all(selectors)
    }
    keepAboveTopLayer([element()], doc)
    open(element())
    expect(asked[0]).toContain(':popover-open')
    expect(asked[0]).toContain('dialog:modal')
  })

  it('join the top layer after the menu, so they are drawn on top of it', () => {
    const { layer, element, doc, open } = topLayer()
    const [dot, ring, menu] = [element(), element(), element()]
    keepAboveTopLayer([dot, ring], doc)
    expect(layer).toEqual([])
    open(menu)
    expect(layer).toEqual([menu, dot, ring])
    expect([dot.popover, ring.popover]).toEqual(['manual', 'manual'])
  })

  it('are re-added after each newcomer, so they stay last', () => {
    const { layer, element, doc, open } = topLayer()
    const [dot, ring, menu, other] = [element(), element(), element(), element()]
    keepAboveTopLayer([dot, ring], doc)
    open(menu)
    open(other)
    expect(layer).toEqual([menu, other, dot, ring])
  })

  it('leave once nothing else is in the top layer, back to their place in the page', () => {
    const { layer, element, doc, open, close } = topLayer()
    const [dot, ring, menu, other] = [element(), element(), element(), element()]
    keepAboveTopLayer([dot, ring], doc)
    open(menu)
    open(other)
    close(other)
    expect(layer, 'they left while the menu was still open').toEqual([menu, dot, ring])
    close(menu)
    expect(layer).toEqual([])
    expect([dot.popover, ring.popover]).toEqual([null, null])
  })

  it('a <details> opening is not the top layer, so nothing moves', () => {
    const { layer, element, doc, fire } = topLayer()
    const [dot, ring, details] = [element(), element(), element()]
    keepAboveTopLayer([dot, ring], doc)
    fire(details, 'open')
    expect(layer).toEqual([])
  })

  it('join at once if the menu is already open, and stop listening on clean-up', () => {
    const { layer, element, doc, open, listening } = topLayer()
    const [dot, ring, menu] = [element(), element(), element()]
    open(menu)
    const cleanUp = keepAboveTopLayer([dot, ring], doc)
    expect(layer).toEqual([menu, dot, ring])
    cleanUp()
    expect(layer).toEqual([menu])
    expect(listening()).toBe(0)
  })

  it('does nothing in a browser without the Popover API', () => {
    const { element, doc, open, listening } = topLayer()
    const old = { ...element(), showPopover: undefined } as unknown as TopLayerElement
    keepAboveTopLayer([old], doc)
    expect(listening()).toBe(0)
    open(element())
  })

  it('never throws out of a refused show: the pointer just keeps its old place', () => {
    const { element, doc, open } = topLayer()
    const dot = {
      ...element(),
      showPopover() {
        throw new Error('NotSupportedError')
      },
    }
    keepAboveTopLayer([dot], doc)
    expect(() => open(element())).not.toThrow()
  })
})

describe('shared cursor trailing math', () => {
  it('closes a fixed fraction of the remaining gap at default 60Hz frame time', () => {
    expect(trail(0, 100, 0.22)).toBeCloseTo(22)
    expect(trail(22, 100, 0.22)).toBeCloseTo(39.16)
    expect(trail(100, 100, 0.22)).toBe(100)
  })

  /**
   * ⚠️ THE FRAME-RATE CORRECTION, ASSERTED AS THE THING IT IS FOR: two displays running
   * for the same WALL-CLOCK time must land the ring in the same place (audit FA-H-03).
   * The negative control proves the uncorrected two-argument form diverges at 120Hz.
   */
  describe('trail is frame-rate independent', () => {
    const advance = (steps: number, dt: number) => {
      let value = 0
      for (let i = 0; i < steps; i += 1) value = trail(value, 100, 0.22, dt)
      return value
    }

    it('reduces to k exactly at one 60Hz frame', () => {
      expect(trail(0, 100, 0.22, FRAME_MS)).toBeCloseTo(22, 10)
    })

    it('lands in the same place at 60Hz and at 120Hz over the same 100ms', () => {
      const at60 = advance(6, FRAME_MS) // 6 frames x 16.67ms
      const at120 = advance(12, FRAME_MS / 2) // 12 frames x 8.33ms
      expect(at120).toBeCloseTo(at60, 6)
    })

    it('the uncorrected behaviour it replaces would NOT agree', () => {
      const uncorrected = (steps: number) => {
        let value = 0
        for (let i = 0; i < steps; i += 1) value += (100 - value) * 0.22
        return value
      }
      expect(uncorrected(12)).not.toBeCloseTo(uncorrected(6), 1)
      expect(uncorrected(12)).toBeGreaterThan(advance(12, FRAME_MS / 2) + 5)
    })

    it('a long gap lands on the pointer rather than crawling', () => {
      expect(trail(0, 100, 0.22, 5000)).toBeCloseTo(100, 3)
    })

    it('treats a non-positive dt as no elapsed time', () => {
      expect(trail(40, 100, 0.22, 0)).toBe(40)
      expect(trail(40, 100, 0.22, -8)).toBe(40)
    })
  })

  it('writes translate3d before scale in one transform string with no -50% offset', () => {
    const transform = ringTransform(800, 400, 1.53)
    expect(transform).toBe('translate3d(800px, 400px, 0) scale(1.53)')
    expect(transform.indexOf('translate3d(')).toBeLessThan(transform.indexOf('scale('))
    expect(transform).not.toContain('-50%')
    expect(ringTransform(800, 400, 1)).not.toContain('-50%')
  })
})

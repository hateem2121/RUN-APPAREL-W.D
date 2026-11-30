import { describe, expect, it, vi } from 'vitest'
import { sharedRenderCanvas, watchContextRestore } from './contextRestore'

/**
 * A stand-in shaped like model-viewer 4.4.0: the renderer is reached through a getter keyed by
 * `Symbol('renderer')` on a class in the element's PROTOTYPE chain (model-viewer-base.js), never
 * an own property — the case an `Object.getOwnPropertySymbols(element)` alone would miss.
 */
function fakeElement(canvas: EventTarget | undefined) {
  const $renderer = Symbol('renderer')
  class Base {
    get [$renderer]() {
      return { canvas3D: canvas }
    }
  }
  class Element extends Base {}
  return new Element()
}

describe('sharedRenderCanvas', () => {
  it('finds the shared canvas through the prototype chain', () => {
    const canvas = new EventTarget()
    expect(sharedRenderCanvas(fakeElement(canvas))).toBe(canvas)
  })

  it('returns null when the internals moved (renamed symbol, no canvas, no element)', () => {
    const other = Symbol('somethingElse')
    expect(sharedRenderCanvas({ [other]: { canvas3D: new EventTarget() } })).toBeNull()
    expect(sharedRenderCanvas(fakeElement(undefined))).toBeNull()
    expect(sharedRenderCanvas(null)).toBeNull()
  })
})

describe('watchContextRestore', () => {
  it('calls back once when the context is restored, and not on loss', () => {
    const canvas = new EventTarget()
    const onRestored = vi.fn()
    expect(watchContextRestore(fakeElement(canvas), onRestored)).toBeTypeOf('function')
    canvas.dispatchEvent(new Event('webglcontextlost'))
    expect(onRestored).not.toHaveBeenCalled()
    canvas.dispatchEvent(new Event('webglcontextrestored'))
    canvas.dispatchEvent(new Event('webglcontextrestored'))
    expect(onRestored).toHaveBeenCalledTimes(1)
  })

  it('stops listening when cleaned up (the stage unmounted first)', () => {
    const canvas = new EventTarget()
    const onRestored = vi.fn()
    watchContextRestore(fakeElement(canvas), onRestored)?.()
    canvas.dispatchEvent(new Event('webglcontextrestored'))
    expect(onRestored).not.toHaveBeenCalled()
  })

  it('says it cannot watch rather than pretending to', () => {
    expect(watchContextRestore({}, vi.fn())).toBeNull()
  })
})

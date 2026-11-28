import { describe, expect, it, vi } from 'vitest'
import { compileFirst, pauseRendering } from './firstFrame'

/*
 * №03's first frame (audit of 28 Nov 2026): a long task of about 1.2 s mid-scroll as the live garment
 * started. model-viewer draws a model's first frame the moment it has loaded, still off screen (we load
 * a screen early), and copies that frame to a 2D canvas, which makes the page wait for every shader
 * to compile. These are the two levers, against a model-viewer built the way 4.4.0 is: its scene an
 * own symbol property, its renderer a getter on the class.
 */
const fakeViewer = (options: { parallel?: boolean; scenes?: number } = {}) => {
  const loop: { current: ((t: number) => void) | null } = { current: () => {} }
  const three = {
    setAnimationLoop: vi.fn((callback: ((t: number) => void) | null) => {
      loop.current = callback
    }),
    compileAsync:
      options.parallel === false
        ? undefined
        : vi.fn((_scene: object, _camera: object) => Promise.resolve()),
  }
  const renderer = {
    threeRenderer: three,
    scenes: new Set(Array.from({ length: options.scenes ?? 1 }, (_, i) => i)),
    render: vi.fn(),
  }
  const sceneKey = Symbol('scene')
  const rendererKey = Symbol('renderer')
  class Base {
    get [rendererKey]() {
      return renderer
    }
  }
  const element = new Base() as unknown as Record<symbol, unknown>
  const camera = { isCamera: true }
  element[sceneKey] = { isObject3D: true, camera }
  return { element, three, renderer, loop, camera }
}

describe('pauseRendering', () => {
  it('stops model-viewer’s draw loop, and its resume draws through model-viewer’s own render again', () => {
    const { element, three, renderer, loop } = fakeViewer()
    const resume = pauseRendering(element)
    expect(three.setAnimationLoop).toHaveBeenLastCalledWith(null)
    expect(loop.current).toBeNull()
    resume?.()
    loop.current?.(16)
    expect(renderer.render).toHaveBeenCalledWith(16, undefined)
  })

  it('resumes once only, and not at all once no model is left to draw (the visitor moved on)', () => {
    const { element, three, renderer } = fakeViewer()
    const resume = pauseRendering(element)
    resume?.()
    resume?.()
    expect(three.setAnimationLoop).toHaveBeenCalledTimes(2)
    const gone = fakeViewer()
    const resumeGone = pauseRendering(gone.element)
    gone.renderer.scenes.clear()
    resumeGone?.()
    expect(gone.three.setAnimationLoop).toHaveBeenCalledTimes(1)
    expect(renderer.render).not.toHaveBeenCalled()
  })

  // NEGATIVE CONTROL: a model-viewer whose insides moved (an upgrade) is left alone, never half-paused.
  it('does nothing to an element without model-viewer’s insides', () => {
    expect(pauseRendering({})).toBeNull()
    expect(pauseRendering(null)).toBeNull()
  })
})

describe('compileFirst', () => {
  it('compiles the scene’s shaders in parallel with its own camera', async () => {
    const { element, three, camera } = fakeViewer()
    await compileFirst(element)
    expect(three.compileAsync).toHaveBeenCalledWith(
      element[Object.getOwnPropertySymbols(element)[0] as symbol],
      camera,
    )
  })

  // A browser without parallel compiling, or a failed compile, still draws: it settles either way.
  it('settles without compiling where it cannot, and when compiling fails', async () => {
    await expect(compileFirst(fakeViewer({ parallel: false }).element)).resolves.toBeUndefined()
    const failing = fakeViewer()
    failing.three.compileAsync = vi.fn(() => Promise.reject(new Error('lost context')))
    await expect(compileFirst(failing.element)).resolves.toBeUndefined()
    await expect(compileFirst({})).resolves.toBeUndefined()
  })
})

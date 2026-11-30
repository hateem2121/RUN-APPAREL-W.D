/**
 * Hear the GPU hand a lost WebGL context back, so the 3D can return without a reload.
 *
 * ⚠️ WHY (audit VWR-05, 29 Nov 2026, evidence E-059). On a lost context the stage falls back to
 * the garment's picture (Stage.tsx, `webglcontextlost`), which is right. But it never came back:
 * eight seconds after `restoreContext()` on the live page, `<model-viewer>` was still absent, so
 * a buyer whose phone dropped the context once — the commonest way the 3D dies on an iPhone —
 * kept a picture until they reloaded.
 *
 * WHERE THE SIGNAL IS. Not on `<model-viewer>`: it fires `error {type: 'webglcontextlost'}` on
 * loss and NOTHING on restore, and the element is unmounted by then anyway. model-viewer 4.x
 * draws every element through one shared renderer whose `canvas3D` is an offscreen canvas
 * (`three-components/Renderer.js`, which itself listens for `webglcontextrestored` there to
 * rebuild its lighting). The element reaches that renderer through an internal symbol getter,
 * `Symbol(renderer)` on its prototype (`model-viewer-base.js`). Same internal-API caveat as
 * `internalCamera` (camera-near-plane.ts): found by the symbol's description, and `null` rather
 * than a throw if a future model-viewer renames it, so the caller can report that and the stage
 * keeps today's behaviour (the picture until a reload).
 */

interface RendererLike {
  canvas3D?: EventTarget
}

/** The shared offscreen canvas model-viewer draws with, or null if its internals moved. */
export function sharedRenderCanvas(element: object | null | undefined): EventTarget | null {
  let source: object | null = element ?? null
  // The getter is on a class in the prototype chain, never on the element itself.
  while (source) {
    for (const symbol of Object.getOwnPropertySymbols(source)) {
      if (symbol.description !== 'renderer') continue
      const renderer = (element as Record<symbol, unknown>)[symbol] as RendererLike | undefined
      const canvas = renderer?.canvas3D
      if (canvas && typeof canvas.addEventListener === 'function') return canvas
    }
    source = Object.getPrototypeOf(source)
  }
  return null
}

/**
 * Call `onRestored` once, when the context comes back. Returns the cleanup, or null when the
 * shared canvas cannot be found (then nothing will call back).
 */
export function watchContextRestore(
  element: object | null | undefined,
  onRestored: () => void,
): (() => void) | null {
  const canvas = sharedRenderCanvas(element)
  if (!canvas) return null
  const handler = () => {
    canvas.removeEventListener('webglcontextrestored', handler)
    onRestored()
  }
  canvas.addEventListener('webglcontextrestored', handler)
  return () => canvas.removeEventListener('webglcontextrestored', handler)
}

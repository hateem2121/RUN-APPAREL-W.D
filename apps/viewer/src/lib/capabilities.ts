import { isMotionReduced, subscribeMotion } from '@run-apparel/shared'

/**
 * Decide whether interactive 3D should even be attempted. When it
 * shouldn't, the page keeps the full experience (poster, specs, colourway
 * tabs, contacts, catalogue link) minus the live model.
 */
/** The visitor has asked the browser to save data (Save-Data / Data Saver / Lite mode). */
export function savesData(): boolean {
  return Boolean((navigator as { connection?: { saveData?: boolean } }).connection?.saveData)
}

export function canRender3D(): boolean {
  // Respect reduced-data mode.
  if (savesData()) return false
  // WebGL capability check.
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
  } catch {
    return false
  }
}

export function prefersReducedMotion(): boolean {
  return isMotionReduced()
}

/**
 * Call `callback` with the new answer each time the visitor turns reduced motion on or off
 * (either via OS `prefers-reduced-motion` or the header motion toggle), until the returned
 * function is called (visual audit VA-20, 2026-10-02).
 *
 * Plain on purpose, with no React: the polish modules import this file and must stay React-free
 * (the comment at the top of `polish/index.ts`).
 */
export function onReducedMotionChange(callback: (reduce: boolean) => void): () => void {
  return subscribeMotion(callback)
}

/**
 * True only when the device has NO fine pointer at all.
 *
 * ⚠️ It asked `(pointer: coarse)` alone until 2026-08-13, and that describes only
 * the PRIMARY pointer. On a touchscreen laptop the primary pointer can be
 * reported as coarse while a mouse is attached and hovering works perfectly — so
 * `canPreview = !isCoarsePointer()` in <ColourwayTabs> switched the colourway
 * hover preview off entirely, permanently, on exactly the machines most likely
 * to be used to review a garment. It is also computed once per render, so it
 * never re-checked.
 *
 * The pair of queries is deliberate. `(any-pointer: fine)` alone would report
 * "coarse" on any browser that does not support the query — including older
 * desktops, where hover is real — because an unsupported media query simply
 * does not match. Requiring `(pointer: coarse)` to be true as well means the
 * unsupported case falls through to "fine", which is the safe default here: a
 * preview that appears on a device without hover is invisible, whereas one that
 * is suppressed on a device WITH hover is the bug being fixed.
 */
export function isCoarsePointer(): boolean {
  const primaryIsCoarse = window.matchMedia('(pointer: coarse)').matches
  const hasFinePointer = window.matchMedia('(any-pointer: fine)').matches
  return primaryIsCoarse && !hasFinePointer
}

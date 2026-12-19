/**
 * Reduced motion for the public site and the 3D viewer: the system's setting
 * (`prefers-reduced-motion: reduce`) and nothing else.
 *
 * ⚠️ NO STORED CHOICE (owner, 18 Dec 2026; docs/DECISIONS-BETA-WEBSITE.md D60). From 12 Dec (#728)
 * a "Pause motion" button in the bar wrote `run-motion` to the device and set `data-motion` on
 * <html>, and these two functions obeyed both. The owner had the button removed, so a visitor who
 * once pressed it could never press it again: the stored choice is not read, and nothing here
 * writes. Do not bring a stored choice back without a control that can undo it.
 */

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

interface MotionMediaQueryList {
  readonly matches: boolean
  addEventListener(type: 'change', listener: () => void): void
  removeEventListener(type: 'change', listener: () => void): void
}

interface MotionWindow {
  matchMedia?(query: string): MotionMediaQueryList
}

const motionQuery = (): MotionMediaQueryList | null => {
  const win = (globalThis as { window?: MotionWindow }).window
  return win && typeof win.matchMedia === 'function' ? win.matchMedia(REDUCED_MOTION_QUERY) : null
}

/** True when the visitor's system asks for reduced motion. */
export function isMotionReduced(): boolean {
  return motionQuery()?.matches === true
}

/**
 * Call `listener` with the new answer each time the system setting changes, until the returned
 * function is called (VA-20: a visitor who turns reduced motion on mid-visit is heard at once).
 */
export function subscribeMotion(listener: (reduced: boolean) => void): () => void {
  const media = motionQuery()
  if (!media) return () => {}
  const notify = () => listener(media.matches)
  media.addEventListener('change', notify)
  return () => media.removeEventListener('change', notify)
}

/**
 * Shared reduced-motion preference contract for the public site and the 3D viewer.
 *
 * Combines the OS setting (`prefers-reduced-motion: reduce`) with an explicit visitor choice
 * stored on `<html>` as `data-motion="reduced"` and persisted in `localStorage` under
 * `MOTION_STORAGE_KEY` only when the visitor presses the header toggle.
 *
 * Plain visits never write to storage; pre-paint boot scripts in `apps/cms/src/lib/themeBoot.ts`
 * and `apps/viewer/index.html` read `MOTION_STORAGE_KEY` and set `data-motion="reduced"` before
 * first paint so returning visitors never see a motion flash on load.
 */

export const MOTION_STORAGE_KEY = 'run-motion'
export const MOTION_ATTRIBUTE = 'data-motion'
export const MOTION_REDUCED_VALUE = 'reduced'
export const MOTION_CHANGE_EVENT = 'run:motionchange'
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

interface MotionStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

interface MotionDocument {
  documentElement?: {
    getAttribute(name: string): string | null
    setAttribute(name: string, value: string): void
    removeAttribute(name: string): void
  } | null
}

interface MotionMediaQueryList {
  readonly matches: boolean
  addEventListener(type: 'change', listener: () => void): void
  removeEventListener(type: 'change', listener: () => void): void
}

interface MotionWindow {
  matchMedia?(query: string): MotionMediaQueryList
  addEventListener(type: string, listener: () => void): void
  removeEventListener(type: string, listener: () => void): void
  dispatchEvent?(event: unknown): boolean
}

interface MotionGlobal {
  localStorage?: MotionStorage
  document?: MotionDocument
  window?: MotionWindow
  CustomEvent?: new (type: string, init?: { detail?: unknown }) => unknown
  Event?: new (type: string) => unknown
}

const host = (): MotionGlobal => globalThis as unknown as MotionGlobal

/** The persisted manual choice, if the visitor toggled reduced motion on. */
export function storedMotion(): typeof MOTION_REDUCED_VALUE | null {
  try {
    const storage = host().localStorage
    return storage && storage.getItem(MOTION_STORAGE_KEY) === MOTION_REDUCED_VALUE
      ? MOTION_REDUCED_VALUE
      : null
  } catch {
    return null
  }
}

/** True when either the visitor toggled reduced motion on OR the OS prefers reduced motion. */
export function isMotionReduced(): boolean {
  const { document: doc, window: win } = host()
  if (doc?.documentElement?.getAttribute(MOTION_ATTRIBUTE) === MOTION_REDUCED_VALUE) {
    return true
  }
  if (win && typeof win.matchMedia === 'function') {
    return win.matchMedia(REDUCED_MOTION_QUERY).matches
  }
  return false
}

/**
 * Apply an explicit motion choice to `<html>`, persist it (or clear it when resuming), and notify
 * all subscribers in this window. Storage errors never block the in-page attribute or event.
 */
export function setMotionReduced(reduced: boolean): boolean {
  const {
    document: doc,
    localStorage: storage,
    window: win,
    CustomEvent: CustomEv,
    Event: Ev,
  } = host()
  if (doc?.documentElement) {
    if (reduced) {
      doc.documentElement.setAttribute(MOTION_ATTRIBUTE, MOTION_REDUCED_VALUE)
    } else {
      doc.documentElement.removeAttribute(MOTION_ATTRIBUTE)
    }
  }
  try {
    if (storage) {
      if (reduced) {
        storage.setItem(MOTION_STORAGE_KEY, MOTION_REDUCED_VALUE)
      } else {
        storage.removeItem(MOTION_STORAGE_KEY)
      }
    }
  } catch {
    /* storage unavailable — the attribute still applies for this visit */
  }
  const effective = isMotionReduced()
  if (win && typeof win.dispatchEvent === 'function') {
    const event =
      typeof CustomEv === 'function'
        ? new CustomEv(MOTION_CHANGE_EVENT, { detail: { reduced: effective } })
        : typeof Ev === 'function'
          ? new Ev(MOTION_CHANGE_EVENT)
          : { type: MOTION_CHANGE_EVENT }
    win.dispatchEvent(event)
  }
  return effective
}

/** Toggle the explicit reduced-motion choice and return the resulting effective state. */
export function toggleMotion(): boolean {
  return setMotionReduced(!isMotionReduced())
}

/**
 * Subscribe to changes in either the OS `prefers-reduced-motion` media query or the explicit
 * header motion toggle. Returns an unsubscribe cleanup function.
 */
export function subscribeMotion(listener: (reduced: boolean) => void): () => void {
  const win = host().window
  if (!win) return () => {}
  const notify = () => listener(isMotionReduced())
  const media = typeof win.matchMedia === 'function' ? win.matchMedia(REDUCED_MOTION_QUERY) : null
  media?.addEventListener('change', notify)
  win.addEventListener(MOTION_CHANGE_EVENT, notify)
  return () => {
    media?.removeEventListener('change', notify)
    win.removeEventListener(MOTION_CHANGE_EVENT, notify)
  }
}

import { type CursorPoint, subscribeToCursor } from './cursorBus.ts'

/** Anything under the light that should carry it instead of the halo. */
const CONTENT =
  'a, .footer-q, .footer-eyebrow, .footer-derisk, .footer-dim, .footer-block, .footer-clock, .footer-status, .footer-legal, .footer-mark'

/**
 * How long the content keeps the light after the point leaves it.
 *
 * 300 since 2026-10-05 (180 before): long enough for a slow, deliberate pointer (100 px/s) to cross
 * the 24px gap between two facts blocks in the one-row footer (polish X23) without the halo dimming,
 * with 60ms (about four frames) to spare. Measured in CI's image on Playwright's fake clock, so every
 * frame is 16ms: at 100 px/s the light is off content for ~240ms (24px at 100 px/s; at 180ms both
 * engines dimmed for 59ms), at 50 px/s for ~480ms. Covering that would leave the light on a block
 * for half a second after the pointer had gone to empty ground. `e2e/footer.spec.ts` sweeps the gap.
 */
const LINGER_MS = 300

// Narrow browser contracts: shared also runs in Workers and deliberately has no DOM or Node types.
interface FooterGlowRect {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

interface FooterGlowHit {
  closest(selector: string): unknown
}

interface FooterGlowMark {
  readonly dataset: { lit?: string | undefined }
  getBoundingClientRect(): FooterGlowRect
}

interface FooterGlowLit {
  readonly style: {
    setProperty(name: string, value: string): void
  }
}

interface FooterGlowIntersectionEntry {
  readonly isIntersecting: boolean
}

interface FooterGlowObserver {
  observe(target: unknown): void
  disconnect(): void
}

export interface FooterGlowSlab<Hit extends FooterGlowHit = FooterGlowHit> {
  readonly dataset: {
    glow?: string | undefined
    over?: string | undefined
  }
  readonly style: {
    setProperty(name: string, value: string): void
  }
  readonly ownerDocument: {
    elementFromPoint(x: number, y: number): Hit | null
  }
  getBoundingClientRect(): FooterGlowRect
  contains(other: NoInfer<Hit> | null): boolean
  querySelector(selector: string): unknown
}

type TimerHandle = unknown
declare function setTimeout(callback: () => void, delayMs: number): TimerHandle
declare function clearTimeout(handle: TimerHandle): void
declare const performance: { now(): number }
declare const IntersectionObserver:
  | (new (
      callback: (entries: readonly FooterGlowIntersectionEntry[]) => void,
    ) => FooterGlowObserver)
  | undefined

function inside(r: FooterGlowRect, x: number, y: number): boolean {
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
}

function asMark(el: unknown): FooterGlowMark | null {
  if (
    el &&
    typeof el === 'object' &&
    'dataset' in el &&
    el.dataset !== null &&
    typeof el.dataset === 'object' &&
    'getBoundingClientRect' in el &&
    typeof el.getBoundingClientRect === 'function'
  ) {
    return el as FooterGlowMark
  }
  return null
}

function asLit(el: unknown): FooterGlowLit | null {
  if (
    el &&
    typeof el === 'object' &&
    'style' in el &&
    el.style !== null &&
    typeof el.style === 'object' &&
    'setProperty' in el.style &&
    typeof el.style.setProperty === 'function'
  ) {
    return el as FooterGlowLit
  }
  return null
}

/**
 * Drives the footer slab's light and wordmark spotlight from the cursor bus.
 *
 * Shared by both the website (`apps/cms/src/components/site/FooterGlow.tsx`) and the garment
 * pages (`apps/viewer/src/components/FooterLive.tsx`) so layout batching, off-screen pausing,
 * and the 300ms linger timing stay identical.
 *
 * Returns the clean-up function for a React effect.
 */
export function watchFooterGlow<Hit extends FooterGlowHit>(slab: FooterGlowSlab<Hit>): () => void {
  const mark = asMark(slab.querySelector('.footer-mark'))
  const lit = asLit(slab.querySelector('.footer-mark__layer--lit'))
  let glowOn = false
  let wasOver = false
  let leftAt = Number.NEGATIVE_INFINITY
  let lastPoint: CursorPoint | null = null
  let settle: TimerHandle | undefined
  let unsubscribe: (() => void) | null = null

  const clearSettle = () => {
    if (settle !== undefined) {
      clearTimeout(settle)
      settle = undefined
    }
  }

  const light = (point: CursorPoint) => {
    lastPoint = point
    clearSettle()

    // Read phase: measure geometry and hit-test before any style or dataset writes
    // so the browser does not run forced synchronous layouts mid-frame.
    const r = slab.getBoundingClientRect()
    const on = point.placed && inside(r, point.x, point.y)
    // The cursor spans and the glow layers are pointer-events:none, so the element
    // under the point is real content or the slab itself.
    const under = on ? slab.ownerDocument.elementFromPoint(point.x, point.y) : null
    const markRect = on && mark && lit ? mark.getBoundingClientRect() : null

    // Write phase: apply all attribute and CSS custom property mutations together.
    if (on !== glowOn) {
      glowOn = on
      slab.dataset.glow = String(on)
    }
    if (!on) {
      // Off the slab is not "just left content": coming back onto empty ground must not linger.
      wasOver = false
      leftAt = Number.NEGATIVE_INFINITY
      if (mark?.dataset.lit === 'true') mark.dataset.lit = 'false'
      return
    }
    slab.style.setProperty('--gx', `${point.x - r.left}px`)
    slab.style.setProperty('--gy', `${point.y - r.top}px`)

    const overNow = Boolean(under && slab.contains(under) && under.closest(CONTENT))
    /*
     * ⚠️ THE LINGER STARTS AT THE FIRST FRAME SEEN OFF CONTENT, NOT THE LAST ONE SEEN ON IT.
     * Counted from the last "on" frame until 2026-10-05, it was spent before the light had left
     * whenever frames came far apart: in CI's Firefox (one frame every ~130ms) the ring was last
     * seen on the contact block at 19ms, first seen off it at 152ms, and the light let go at
     * 194ms, 42ms after leaving. The same happened after the ring had parked on a block: its last
     * "on" frame was from before the move. MO-08 failed its first try on every CI run in Firefox
     * (83-141ms against at least 150) and both tries on main after PR #128.
     */
    if (overNow) {
      wasOver = true
    } else if (wasOver) {
      wasOver = false
      leftAt = point.now
    }
    const lingering = !overNow && point.now - leftAt < LINGER_MS
    slab.dataset.over = String(overNow || lingering)
    /*
     * ⚠️ THE LINGER NEEDS ITS OWN TICK. The bus publishes only while the ring moves;
     * once it lands, nothing calls this again — so a hand-off that was still inside
     * the linger window at the last frame stayed `data-over="true"` over empty ground
     * for good. Caught by the browser suite on the first run (one engine, one hover).
     * Re-evaluate once, at the same point, the moment the window closes.
     */
    if (lingering) {
      settle = setTimeout(
        () => {
          settle = undefined
          if (lastPoint) light({ ...lastPoint, now: performance.now() })
        },
        LINGER_MS - (point.now - leftAt) + 1,
      )
    }

    if (mark && lit && markRect) {
      if (inside(markRect, point.x, point.y)) {
        lit.style.setProperty('--mx', `${point.x - markRect.left}px`)
        lit.style.setProperty('--my', `${point.y - markRect.top}px`)
        mark.dataset.lit = 'true'
      } else if (mark.dataset.lit === 'true') {
        mark.dataset.lit = 'false'
      }
    }
  }

  const start = () => {
    if (!unsubscribe) unsubscribe = subscribeToCursor(light)
  }

  const stop = () => {
    if (unsubscribe) {
      unsubscribe()
      unsubscribe = null
    }
    clearSettle()
    glowOn = false
    wasOver = false
    leftAt = Number.NEGATIVE_INFINITY
    if (slab.dataset.glow === 'true') slab.dataset.glow = 'false'
    if (slab.dataset.over === 'true') slab.dataset.over = 'false'
    if (mark?.dataset.lit === 'true') mark.dataset.lit = 'false'
  }

  let observer: FooterGlowObserver | null = null
  if (typeof IntersectionObserver === 'undefined') {
    start()
  } else {
    observer = new IntersectionObserver((entries) => {
      // Read the last report in a batch (oldest first) so a fast scroll in and out
      // does not leave the subscription active (same pattern as footerInView.ts).
      if (entries.at(-1)?.isIntersecting) start()
      else stop()
    })
    observer.observe(slab)
  }

  return () => {
    observer?.disconnect()
    clearSettle()
    unsubscribe?.()
    unsubscribe = null
  }
}

'use client'

import { type CursorPoint, subscribeToCursor } from '@run-apparel/shared'
import { useEffect, useRef } from 'react'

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

/**
 * Attaches the slab light controller to a footer slab element. Exported so Node-environment unit
 * tests can exercise viewport gating, read-before-write batching, and the 300ms leave linger
 * directly without jsdom.
 */
export function attachFooterGlow(slab: HTMLElement): () => void {
  const mark = slab.querySelector<HTMLElement>('.footer-mark')
  const lit = slab.querySelector<HTMLElement>('.footer-mark__layer--lit')
  const inside = (r: DOMRect, x: number, y: number) =>
    x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  let glowOn = false
  let wasOver = false
  let leftAt = Number.NEGATIVE_INFINITY
  let lastPoint: CursorPoint | null = null
  let settle = 0
  let unsubscribe: (() => void) | null = null

  const light = (point: CursorPoint) => {
    lastPoint = point
    window.clearTimeout(settle)
    settle = 0

    // Read phase: measure geometry and hit-test before any style or dataset writes
    // so the browser does not run forced synchronous layouts mid-frame.
    const r = slab.getBoundingClientRect()
    const on = point.placed && inside(r, point.x, point.y)
    // The cursor spans and the glow layers are pointer-events:none, so the element
    // under the point is real content or the slab itself.
    const under = on ? document.elementFromPoint(point.x, point.y) : null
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
    if (overNow) wasOver = true
    else if (wasOver) {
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
      settle = window.setTimeout(
        () => {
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
    window.clearTimeout(settle)
    settle = 0
    glowOn = false
    wasOver = false
    leftAt = Number.NEGATIVE_INFINITY
    if (slab.dataset.glow === 'true') slab.dataset.glow = 'false'
    if (slab.dataset.over === 'true') slab.dataset.over = 'false'
    if (mark?.dataset.lit === 'true') mark.dataset.lit = 'false'
  }

  let observer: IntersectionObserver | null = null
  if (typeof IntersectionObserver === 'undefined') {
    start()
  } else {
    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) start()
        else stop()
      }
    })
    observer.observe(slab)
  }

  return () => {
    observer?.disconnect()
    window.clearTimeout(settle)
    unsubscribe?.()
    unsubscribe = null
  }
}

/**
 * ONE light for the whole slab, positioned from the cursor ring's TRAILED point via
 * the cursor bus — never from the raw pointer. Three layers ride with it: a soft volt
 * halo on the ground (`screen`), a transfer disc in full volt through `multiply` — so
 * anything lighter than the slab under it takes the colour and the ground barely
 * changes — and the blueprint grid drawn again in volt, masked to the point and to the
 * base grid's own bottom fade. The wordmark's spotlight is driven from here too.
 *
 * Over content the halo drops to a third and the content carries the light. Entering
 * content is immediate; LEAVING it waits LINGER_MS, so crossing the gap between two
 * rows of the 2×2 does not dim-and-relight the halo — measured 2026-09-05: four toggles
 * per crossing without it, one with it.
 *
 * Attaches to its PARENT (the slab) so the footer stays server-rendered. Runs only
 * while the cursor publishes, which is only on fine pointers with motion allowed and
 * outside automation — so the glow is exactly as present as the cursor it belongs to.
 * The CSS hides the layers in the same cases.
 */
export function FooterGlow() {
  const first = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const slab = first.current?.parentElement
    if (!slab) return
    return attachFooterGlow(slab)
  }, [])

  return (
    <>
      <div className="footer-glow footer-glow--grid" aria-hidden="true" ref={first} />
      <div className="footer-glow footer-glow--transfer" aria-hidden="true" />
      <div className="footer-glow footer-glow--halo" aria-hidden="true" />
    </>
  )
}

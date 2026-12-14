import { type CursorPoint, watchWordmarkFit, subscribeToCursor } from '@run-apparel/shared'
import { useEffect, useRef } from 'react'

/**
 * The footer's two live parts on the garment pages: the wordmark's fit and the light. The website
 * has the same two as separate client islands (apps/cms/src/components/site/FooterWordmark.tsx,
 * FooterGlow.tsx), and these follow them line for line; the reasoning lives there. Two
 * implementations, the arrangement the custom cursor already uses (FA-Q-03): the rules they
 * compute from are shared (@run-apparel/shared wordmarkFit, cursorBus), and so is the stylesheet.
 *
 * The website's third, its Sialkot clock, sits beside the footer's question, and a garment page's
 * footer has no question since polish Q42 (2026-10-04, `Footer.tsx` says why), so it left here.
 */

/** The company's name at the slab's width, fitted after the fonts arrive and on every resize. */
export function FooterWordmark({ text }: { text: string }) {
  const wrap = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = wrap.current
    if (!el || !text) return
    return watchWordmarkFit(el)
  }, [text])

  return (
    <div className="footer-mark" ref={wrap} data-lit="false" translate="no">
      <div className="footer-mark__layer" aria-hidden="true">
        {text}
      </div>
      <div className="footer-mark__layer footer-mark__layer--lit" aria-hidden="true">
        {text}
      </div>
    </div>
  )
}

/** Anything under the light that should carry it instead of the halo. */
const CONTENT =
  'a, .footer-q, .footer-eyebrow, .footer-derisk, .footer-dim, .footer-block, .footer-clock, .footer-status, .footer-legal, .footer-mark'

/** How long the content keeps the light after the point leaves it. */
const LINGER_MS = 180

/**
 * ONE light for the whole slab, from the cursor ring's TRAILED point (the cursor bus), never the
 * raw pointer. It runs only while the cursor publishes — fine pointers, motion allowed, outside
 * automation — so it is exactly as present as the cursor, which polish/Cursor.tsx mounts under
 * the same three conditions.
 */
export function FooterGlow() {
  const first = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const slab = first.current?.parentElement
    if (!slab) return
    const mark = slab.querySelector<HTMLElement>('.footer-mark')
    const lit = slab.querySelector<HTMLElement>('.footer-mark__layer--lit')
    const inside = (r: DOMRect, x: number, y: number) =>
      x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
    let glowOn = false
    let lastOverAt = Number.NEGATIVE_INFINITY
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
      const under = on ? document.elementFromPoint(point.x, point.y) : null
      const markRect = on && mark && lit ? mark.getBoundingClientRect() : null

      // Write phase: apply all attribute and CSS custom property mutations together.
      if (on !== glowOn) {
        glowOn = on
        slab.dataset.glow = String(on)
      }
      if (!on) {
        if (mark?.dataset.lit === 'true') mark.dataset.lit = 'false'
        return
      }
      slab.style.setProperty('--gx', `${point.x - r.left}px`)
      slab.style.setProperty('--gy', `${point.y - r.top}px`)

      const overNow = Boolean(under && slab.contains(under) && under.closest(CONTENT))
      if (overNow) lastOverAt = point.now
      const lingering = !overNow && point.now - lastOverAt < LINGER_MS
      slab.dataset.over = String(overNow || lingering)
      // The linger needs its own tick: the bus publishes only while the ring moves.
      if (lingering) {
        settle = window.setTimeout(
          () => {
            if (lastPoint) light({ ...lastPoint, now: performance.now() })
          },
          LINGER_MS - (point.now - lastOverAt) + 1,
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
      lastOverAt = Number.NEGATIVE_INFINITY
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
  }, [])

  return (
    <>
      <div className="footer-glow footer-glow--grid" aria-hidden="true" ref={first} />
      <div className="footer-glow footer-glow--transfer" aria-hidden="true" />
      <div className="footer-glow footer-glow--halo" aria-hidden="true" />
    </>
  )
}

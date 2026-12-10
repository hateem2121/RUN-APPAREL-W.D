'use client'

import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { cssTimeMs } from '../../lib/cssTime'
import { isMotionKind, keyframesFor, MAX_STEPS } from '../../lib/diagramMotion'

/**
 * One diagram panel that shows how its stitch, seam or print is made, step by step, the first time it
 * comes into view, and again when the visitor presses its replay button (owner, 10 Dec 2026). The
 * steps are written on the drawing itself (`data-step`, `data-motion`; `lib/diagramMotion.ts`).
 *
 * ⚠️ THE DRAWING IS THE SERVER'S AND STAYS WHOLE. This only enhances it after it mounts, as the site's
 * other showpieces do (`CountUp.tsx`): every animation ends on the drawn state and is cancelled when it
 * ends, so nothing is left behind on the element. No button and no motion under
 * `prefers-reduced-motion: reduce` (DESIGN.md §5, "a hard stop") or under `navigator.webdriver`, so a
 * test measures the drawing, not a frame of it.
 *
 * ⚠️ ONE STEP IS `--slow` (800ms), READ FROM THE TOKENS, never `--showpiece`: the owner kept that one
 * for the counting numbers and the globe's routes (D26, 29 Sep 2026).
 */
function stepMs(): number {
  // The served stylesheet writes `.8s`, not `800ms`: `cssTimeMs` reads the unit (lib/cssTime.ts).
  return cssTimeMs(getComputedStyle(document.documentElement).getPropertyValue('--slow'), 800)
}

function easing(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--ease').trim() || 'ease-out'
}

/** Plays every stepped element of one panel; returns the animations so a replay can stop them. */
function play(root: Element): Animation[] {
  const step = stepMs()
  const ease = easing()
  const plainYarn = root.querySelector('.gd__yarn:not(.gd__yarn--dyed)')
  const animations: Animation[] = []
  for (const element of root.querySelectorAll<SVGGraphicsElement>('[data-step]')) {
    const kind = element.dataset.motion
    if (!isMotionKind(kind)) continue
    const at = Math.min(Number(element.dataset.step) || 1, MAX_STEPS)
    const span = Number(element.dataset.span) || 1
    const length =
      kind === 'draw' && element instanceof SVGGeometryElement ? element.getTotalLength() : 0
    const from = plainYarn ? getComputedStyle(plainYarn).fill : ''
    const to = getComputedStyle(element).fill
    const animation = element.animate(keyframesFor(kind, { length, from, to }), {
      delay: (at - 1) * step,
      duration: span * step,
      easing: kind === 'stamp' ? 'ease-in-out' : ease,
      // Hold the first frame through the delay, so a later step is not seen before its turn.
      fill: 'backwards',
    })
    animation.finished.then(() => animation.cancel()).catch(() => {})
    animations.push(animation)
  }
  return animations
}

export function DiagramMotion({
  children,
  replayLabel,
}: {
  children: ReactNode
  replayLabel: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const running = useRef<Animation[]>([])
  const [allowed, setAllowed] = useState(false)

  const start = useCallback(() => {
    const root = ref.current
    if (!root) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    for (const animation of running.current) animation.cancel()
    running.current = play(root)
    root.dataset.motionPlayed = ''
  }, [])

  useEffect(() => {
    const root = ref.current
    if (!root) return
    if (navigator.webdriver) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (typeof root.animate !== 'function') return
    setAllowed(true)
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        start()
      },
      { threshold: 0.6 },
    )
    observer.observe(root)
    return () => {
      observer.disconnect()
      for (const animation of running.current) animation.cancel()
    }
  }, [start])

  return (
    <div className="guide-diagram__motion" ref={ref}>
      {children}
      {allowed ? (
        <button
          type="button"
          className="guide-diagram__replay"
          aria-label={replayLabel}
          title={replayLabel}
          onClick={start}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M20 12a8 8 0 1 1-2.34-5.66" />
            <path d="M20 4v4h-4" />
          </svg>
        </button>
      ) : null}
    </div>
  )
}

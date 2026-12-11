'use client'

import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { cssTimeMs } from '../../lib/cssTime'
import { HOLD_STEPS, isMotionKind, keyframesFor, MAX_STEPS } from '../../lib/diagramMotion'

/**
 * One diagram panel that shows how its stitch, seam or print is made, step by step, in a loop while
 * the panel is on screen, with a button that pauses it (owner, 10 Dec 2026: "play in loop"). The
 * steps are written on the drawing itself (`data-step`, `data-motion`; `lib/diagramMotion.ts`).
 *
 * ⚠️ A LOOP MUST BE ABLE TO STOP. Motion that starts by itself and lasts more than five seconds needs a
 * way to pause it (WCAG 2.2, 2.2.2 "Pause, Stop, Hide", Understanding page updated 16 Nov 2026), so
 * every looping panel has its own pause button; paused, the panel shows the whole drawing. The loop
 * also stops while the panel is off screen, so nothing is drawn that nobody sees.
 *
 * ⚠️ THE DRAWING IS THE SERVER'S AND STAYS WHOLE. This only enhances it after it mounts, as the site's
 * other showpieces do (`CountUp.tsx`): every animation ends on the drawn state and is cancelled when it
 * ends, and between two runs the whole drawing holds for `HOLD_STEPS` steps. No button and no motion
 * under `prefers-reduced-motion: reduce` (DESIGN.md §5, "a hard stop") or under `navigator.webdriver`,
 * so a test measures the drawing, not a frame of it.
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

/** Plays every stepped element of one panel once; returns the animations and when the last ends. */
function play(root: Element): { animations: Animation[]; endsAt: number } {
  const step = stepMs()
  const ease = easing()
  const plainYarn = root.querySelector('.gd__yarn:not(.gd__yarn--dyed)')
  const animations: Animation[] = []
  let endsAt = 0
  for (const element of root.querySelectorAll<SVGGraphicsElement>('[data-step]')) {
    const kind = element.dataset.motion
    if (!isMotionKind(kind)) continue
    const at = Math.min(Number(element.dataset.step) || 1, MAX_STEPS)
    const span = Number(element.dataset.span) || 1
    const length =
      kind === 'draw' && element instanceof SVGGeometryElement ? element.getTotalLength() : 0
    const from = plainYarn ? getComputedStyle(plainYarn).fill : ''
    const to = getComputedStyle(element).fill
    const delay = (at - 1) * step
    const duration = span * step
    endsAt = Math.max(endsAt, delay + duration)
    const animation = element.animate(keyframesFor(kind, { length, from, to }), {
      delay,
      duration,
      easing: kind === 'stamp' ? 'ease-in-out' : ease,
      // Hold the first frame through the delay, so a later step is not seen before its turn.
      fill: 'backwards',
    })
    animation.finished.then(() => animation.cancel()).catch(() => {})
    animations.push(animation)
  }
  return { animations, endsAt }
}

export function DiagramMotion({
  children,
  pauseLabel,
  playLabel,
}: {
  children: ReactNode
  /** The button's name while the panel moves ("Pause: Lockstitch"). */
  pauseLabel: string
  /** Its name while the panel is paused ("Play: Lockstitch"). */
  playLabel: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const running = useRef<Animation[]>([])
  const next = useRef<number | undefined>(undefined)
  const onScreen = useRef(false)
  const pausedRef = useRef(false)
  const [allowed, setAllowed] = useState(false)
  const [paused, setPaused] = useState(false)

  const stop = useCallback(() => {
    window.clearTimeout(next.current)
    next.current = undefined
    for (const animation of running.current) animation.cancel()
    running.current = []
  }, [])

  const loop = useCallback(() => {
    const root = ref.current
    if (!root || pausedRef.current || !onScreen.current) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    stop()
    const { animations, endsAt } = play(root)
    running.current = animations
    root.dataset.motionPlayed = ''
    next.current = window.setTimeout(loop, endsAt + HOLD_STEPS * stepMs())
  }, [stop])

  useEffect(() => {
    const root = ref.current
    if (!root) return
    if (navigator.webdriver) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (typeof root.animate !== 'function') return
    setAllowed(true)
    const observer = new IntersectionObserver(
      (entries) => {
        const seen = entries.some((entry) => entry.isIntersecting)
        if (seen === onScreen.current) return
        onScreen.current = seen
        if (seen) loop()
        else stop()
      },
      { threshold: 0.6 },
    )
    observer.observe(root)
    return () => {
      observer.disconnect()
      stop()
      // ⚠️ Forget the panel was seen: a remount (React runs effects twice in development) gets a new
      // observer whose first report must start the loop, and with this left true it changed nothing
      // and the panel never moved (browser check, 10 Dec 2026).
      onScreen.current = false
    }
  }, [loop, stop])

  const toggle = useCallback(() => {
    const pause = !pausedRef.current
    pausedRef.current = pause
    setPaused(pause)
    if (pause) stop()
    else loop()
  }, [loop, stop])

  const label = paused ? playLabel : pauseLabel
  return (
    <div
      className="guide-diagram__motion"
      ref={ref}
      data-motion-state={allowed ? (paused ? 'paused' : 'playing') : undefined}
    >
      {children}
      {allowed ? (
        <button
          type="button"
          className="guide-diagram__toggle"
          aria-label={label}
          title={label}
          onClick={toggle}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            {paused ? <path d="M8 5.5v13l11-6.5z" /> : <path d="M8.5 5v14M15.5 5v14" />}
          </svg>
        </button>
      ) : null}
    </div>
  )
}

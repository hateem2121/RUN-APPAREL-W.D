'use client'

import NumberFlow from '@number-flow/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { cssTimeMs } from '../../lib/cssTime'
import { type FactPart, parseFactValue } from '../../lib/factValue'

/**
 * A figure in №05 that counts up the first time it comes into view (owner, 2026-09-29:
 * "the numbers should animate and count up to their specified values").
 *
 * ⚠️ THE FINAL NUMBER IS WHAT THE SERVER SENDS, AND WHAT STAYS WITHOUT SCRIPTING. Until this
 * element is on screen it renders the value as plain text — identical to the server's — so a
 * visitor with JavaScript off, a crawler, `/llms.txt`'s parity test and a screen reader all
 * get the real figure. The animation only starts once the number is seen, which is the only
 * moment it means anything.
 *
 * ⚠️ NEVER UNDER REDUCED MOTION, AND NEVER UNDER AUTOMATION. `prefers-reduced-motion: reduce`
 * keeps the static figure (DESIGN.md §5: "a hard stop, not a slowdown"). `navigator.webdriver`
 * does the same, as the site's cursor does, so a test measures the page rather than a frame of
 * an animation; `e2e/motion.spec.ts` lifts the flag to watch it run.
 *
 * The digits roll for `--showpiece` (1400ms, D26) on `--ease-out-expo`, both read from the
 * tokens. A screen reader is given the final figure once, in visually hidden text, while the
 * rolling digits are hidden from it — otherwise it could announce a number mid-roll.
 *
 * ⚠️ THE FINAL FIGURE HOLDS ITS ROOM WHILE THE DIGITS ROLL OVER IT (home page audit, 2026-10-17).
 * The roll starts at "0", one digit, and the rolling digits are a box of their own height, so the
 * figure changed size as it counted and pushed №05's slab down: a layout shift of 0.057 on a
 * 390px phone and 0.021 at 1440px (measured, Chromium). Reserving the space is web.dev's advice
 * ("Optimize Cumulative Layout Shift", updated 7 February 2025). So the final figure stays,
 * invisible, and holds exactly the box the server's text had; the roll is drawn on top of it.
 */
function motionTokens(): { duration: number; easing: string } {
  const root = getComputedStyle(document.documentElement)
  // ⚠️ The served stylesheet writes "1.4s", not "1400ms": until 10 Dec 2026 this read it with
  // parseFloat as 1.4, and the roll ran for 1.4ms on the live site. `cssTimeMs` reads the unit.
  return {
    duration: cssTimeMs(root.getPropertyValue('--showpiece'), 1400),
    easing: root.getPropertyValue('--ease-out-expo').trim() || 'ease-out',
  }
}

export function CountUp({
  value: english,
  locale = 'en',
}: {
  value: string
  /**
   * Russian section (2026-11-15): the figure in Russian print, «100 000» (a comma is a decimal mark
   * in Russian, so "100,000" would read as one hundred), and rolled in ru-RU grouping.
   */
  locale?: 'en' | 'ru'
}) {
  const value = locale === 'ru' ? english.replace(/(\d),(?=\d{3}\b)/g, '$1\u00a0') : english
  const parts = useMemo(() => parseFactValue(english), [english])
  const ref = useRef<HTMLSpanElement>(null)
  const [shown, setShown] = useState<FactPart[] | null>(null)
  const [timing, setTiming] = useState({ duration: 1400, easing: 'ease-out' })

  useEffect(() => {
    const element = ref.current
    if (!element || !parts) return
    if (navigator.webdriver) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        setTiming(motionTokens())
        // Start at zero; the effect below moves to the figure once the zero is drawn.
        setShown(parts.map((part) => ('n' in part ? { n: 0 } : part)))
      },
      { threshold: 0.6 },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [parts])

  /*
   * ⚠️ THE REAL FIGURE IS ASKED FOR ONLY AFTER THE ZERO IS ON THE PAGE (11 Dec 2026). Until then the
   * observer above set the zero and, in the same breath, asked for the figure on the next frame. React
   * draws an update made outside its own events in a scheduler task, and on a busy machine the next
   * frame came first: both states landed in one render, number-flow was created at 100,000, and it
   * never animates the first number it is given, so the figure appeared without rolling. Chromium with
   * its CPU slowed 4x did that on 8 of 8 loads, and CI's browser test read no animation at all on two
   * runs (48709579051, 48711053188). An effect runs only after its render is committed, so the zero is
   * number-flow's first number every time and the figure is an update it animates.
   */
  useEffect(() => {
    if (!parts || !shown || shown === parts) return
    const frame = requestAnimationFrame(() => setShown(parts))
    return () => cancelAnimationFrame(frame)
  }, [parts, shown])

  if (!parts || !shown) {
    return (
      <span className="count-up" ref={ref}>
        {value}
      </span>
    )
  }

  return (
    <span className="count-up" ref={ref}>
      <span className="visually-hidden">{value}</span>
      <span className="count-up__room" aria-hidden="true">
        {value}
      </span>
      <span className="count-up__roll" aria-hidden="true">
        {shown.map((part, index) =>
          'n' in part ? (
            <NumberFlow
              // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one figure never reorder.
              key={index}
              value={part.n}
              locales={locale === 'ru' ? 'ru-RU' : 'en-US'}
              format={{ useGrouping: true }}
              transformTiming={timing}
              spinTiming={timing}
            />
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: as above.
            <span key={index}>{part.sep}</span>
          ),
        )}
      </span>
    </span>
  )
}

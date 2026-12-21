'use client'

import {
  CHROME_EN,
  type FooterHours,
  isOpenAt,
  nextOpening,
  SITE_FOOTER_WORDS,
  watchFooterGlow,
  watchFooterInView,
  watchWordmarkFit,
  worksClock,
} from '@run-apparel/shared'
import { useEffect, useRef, useState } from 'react'

/**
 * Marks the page while the footer is on screen, so a phone's colour beyond the page is the
 * footer's only then (home page audit, 2026-10-17: iPhone Safari drew a dark band under its bar on
 * a pale page). The why is in packages/ui/src/footer.css and packages/shared/src/footerInView.ts.
 */
export function FooterInView() {
  useEffect(() => watchFooterInView(document), [])
  return null
}

/**
 * The company's name at the width of the slab, cropped by its bottom edge. Two
 * identical layers: the base outline is always there; the lit layer is masked to a
 * point and fades out. THIS ISLAND ONLY FITS THE TEXT — the spotlight's position and
 * `data-lit` are driven by FooterGlow's light controller, so the wordmark, the halo
 * and the grid are lit from ONE point, the cursor ring's.
 *
 * FIT AFTER FONTS: Archivo's metrics differ from the fallback, so measuring before
 * `document.fonts.ready` fits the wrong face. Re-fit on resize.
 */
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

/**
 * ONE light for the whole slab, positioned from the cursor ring's TRAILED point via
 * the cursor bus — never from the raw pointer. Three layers ride with it: a soft volt
 * halo on the ground (`screen`), a transfer disc in full volt through `multiply` — so
 * anything lighter than the slab under it takes the colour and the ground barely
 * changes — and the blueprint grid drawn again in volt, masked to the point and to the
 * base grid's own bottom fade. The wordmark's spotlight is driven from here too.
 *
 * Over content the halo drops to a third and the content carries the light. Entering
 * content is immediate; LEAVING it waits 300ms (watchFooterGlow in @run-apparel/shared),
 * so crossing the gap between two rows of the 2×2 does not dim-and-relight the halo —
 * measured 2026-09-05: four toggles per crossing without it, one with it.
 *
 * Attaches to its PARENT (the slab) so the footer stays server-rendered. Runs only
 * while the cursor publishes, which is only on fine pointers with motion allowed and
 * outside automation — so the glow is exactly as present as the cursor it belongs to.
 */
export function FooterGlow() {
  const first = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const slab = first.current?.parentElement
    if (!slab) return
    return watchFooterGlow(slab)
  }, [])

  return (
    <>
      <div className="footer-glow footer-glow--grid" aria-hidden="true" ref={first} />
      <div className="footer-glow footer-glow--transfer" aria-hidden="true" />
      <div className="footer-glow footer-glow--halo" aria-hidden="true" />
    </>
  )
}

/**
 * Plain serializable clock copy computed from `chrome.opensAt` (via `footerClockLabels`),
 * so Next.js Server Components pass no functions across the client boundary and English
 * viewer bundles never import `siteChrome.ru.ts`.
 */
export type FooterClockLabels = {
  readonly clockCity: string
  readonly clockZone: string
  readonly openNow: string
  readonly opensToday: string
  readonly opensByDay: Readonly<Record<string, string>>
}

/**
 * Live `Date` updated every 30 seconds on the client. Returns `null` on the server and on the
 * first client render so SSR markup hydrates without a mismatch.
 */
export function useNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null)

  useEffect(() => {
    setNow(new Date())
    const id = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  return now
}

/**
 * A live Sialkot clock and, when the owner has set hours, an open/closed light derived
 * from them. Renders `--:--` and no light on the server and on the first client render,
 * so the markup hydrates without a mismatch and JavaScript-off readers see an honest
 * placeholder rather than a frozen time.
 */
export function FooterClock({
  hours,
  labels,
}: {
  hours: FooterHours | null
  labels?: FooterClockLabels
}) {
  const now = useNow()

  const open = now && hours ? isOpenAt(hours, now) : null
  const closedText = (() => {
    if (!hours || !now) return ''
    const next = nextOpening(hours, now)
    if (next.daysAhead === 0) {
      return labels?.opensToday || CHROME_EN.opensAt(hours.open)
    }
    return labels?.opensByDay[next.day] || CHROME_EN.opensAt(hours.open, next.day)
  })()

  return (
    <>
      <span className="footer-clock">
        <i aria-hidden="true" />
        <span className="footer-clock__city">
          {labels?.clockCity ?? SITE_FOOTER_WORDS.clockCity}
        </span>
        <span className="footer-clock__time">
          <span>{now ? worksClock(now) : '--:--'}</span>
          <small>{labels?.clockZone ?? SITE_FOOTER_WORDS.clockZone}</small>
        </span>
      </span>
      {open === null || !hours || !now ? null : (
        // `data-state`, NOT `data-open`: publicSite.test.ts forbids `data-open` in the
        // site's CSS so a state attribute can never hide the nav links again.
        <span className="footer-status" data-state={open ? 'open' : 'closed'}>
          {open ? (labels?.openNow ?? SITE_FOOTER_WORDS.openNow) : closedText}
        </span>
      )}
    </>
  )
}

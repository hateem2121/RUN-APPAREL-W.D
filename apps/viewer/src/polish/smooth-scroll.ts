import { pageHeld } from '@run-apparel/shared'
import Lenis from 'lenis'
import { isCoarsePointer, prefersReducedMotion } from '../lib/capabilities'
import { SCROLL_DURATION_S } from '../lib/motion'

/**
 * Buttery editorial smooth-scroll. Disabled entirely on coarse-pointer (touch-only) devices,
 * under reduced-motion, and under automation. `data-lenis-prevent-wheel` marks the 3D stage:
 * a plain wheel there is handed to the glide below, a Ctrl/⌘ one zooms the garment
 * (`Stage.tsx`). Returns a teardown.
 */
let instance: Lenis | null = null

export function startSmoothScroll(): () => void {
  if (instance || typeof window === 'undefined') return () => {}
  if (isCoarsePointer() || navigator.webdriver || prefersReducedMotion()) return () => {}

  const lenis = new Lenis({
    autoRaf: true,
    duration: SCROLL_DURATION_S,
    // Gentle ease-out — calm, not springy.
    easing: (t: number) => 1 - (1 - t) ** 3,
    /**
     * ⚠️ MATCH THE BROWSER: a wheel event nobody rolled must not scroll the page.
     *
     * Audit FA-F-12. Lenis 1.3.26 contains no `isTrusted` anywhere in `dist/`, so it
     * acts on any `wheel` event that reaches `window` — and the browser's own wheel
     * handling does not. Measured 2026-09-07 on the built app, same page, same event
     * (`new WheelEvent('wheel', { deltaY: 4000 })` dispatched from page script):
     *
     *     Lenis running   scrollY 0 → 1090
     *     Lenis absent    scrollY 0 →    0
     *
     * **This is untidiness, not a vulnerability, and the same measurement is what
     * says so.** Dispatching an untrusted event requires script execution in this
     * origin, and `window.scrollTo(0, 500)` in that second page moved the document
     * to 500 — so the capability a synthetic wheel would "gain" is one any such
     * script already has. There is no cross-origin path either: a document cannot
     * dispatch events into another document. Do not re-file this as a security fix.
     *
     * It is closed anyway because the cost is one predicate and the benefit is that
     * the smooth layer stops being a behavioural difference from the platform it is
     * decorating. `virtualScroll` returning false cancels that event only.
     *
     * ⚠️ REAL SCROLLING IS UNTOUCHED, and each branch was checked rather than
     * assumed. Lenis passes only `WheelEvent | TouchEvent` here (the package's own
     * `dist/lenis.d.ts`), both of which are trusted when a person makes them;
     * Playwright's `page.mouse.wheel()` is trusted too (driver-injected), which is
     * the positive control in the guard. KEYBOARD scrolling never reaches this —
     * Lenis binds no key listener, which is why `audit-guards.spec.ts` → FA-F-10
     * passes with the smooth layer running. Touch is already native (audit FA-F-09).
     *
     * The one thing this DOES cost: a browser extension that scrolls by dispatching
     * synthetic wheel events stops working here. It already did not work on any page
     * without a smooth-scroll layer, which is the whole basis of this change, so the
     * page now behaves the same way as the rest of the web rather than better than it
     * for that one case.
     *
     * ⚠️ AND A HELD PAGE IS NOT SCROLLED (polish F2, 2026-10-04). The HD picture's dialog holds
     * the page with `overflow: hidden`, which stops a person but not Lenis's `scrollTo`: the
     * page slid 1,200px behind the open picture. `false` hands the wheel to the browser, which
     * honours the hold (packages/shared/src/pageHold.ts).
     */
    virtualScroll: ({ event }) => event.isTrusted && !pageHeld(document),
  })
  instance = lenis

  /*
   * ⚠️ ANY OTHER WAY OF MOVING THE PAGE ENDS THE GLIDE (2026-09-25). Lenis ignores native
   * scroll while it glides and writes its own position every frame, so End pressed mid-glide
   * was pulled back up: measured on this fixture, 817px short of the bottom in Chromium and
   * Firefox (`audit-guards.spec.ts` -> FA-F-10 mid-glide case). Found building the site's
   * copy (apps/cms/src/components/site/SmoothScroll.tsx, which also has to survive
   * client-side navigation). stop() + start() is Lenis's public reset: its target snaps to
   * wherever the page really is.
   */
  const endGlide = () => {
    if (lenis.isScrolling !== 'smooth') return
    lenis.stop()
    lenis.start()
  }
  const onKey = (event: KeyboardEvent) => {
    if (SCROLL_KEYS.has(event.key)) endGlide()
  }
  /*
   * ⚠️ A PLAIN WHEEL OVER THE GARMENT GLIDES LIKE ANY OTHER (owner, 17 Dec 2026, theme B).
   * `Stage.tsx` stops it at the stage so model-viewer cannot zoom on it, which hides it from Lenis
   * too. Left to the browser it was lost mid-glide, measured on this fixture: WebKit and Firefox
   * go on cancelling the page's own scroll for the rest of a wheel burst whose first tick Lenis
   * cancelled, so a 600px wheel on the garment moved the page 0px (stuck at 137-168px; Chromium
   * let it through, 773px). Ending the glide first did not help. So it is handed to Lenis here,
   * in the capture phase before the stage stops it, the way Lenis's own `onVirtualScroll` takes
   * a wheel (lenis 1.3.29: a line is 100/6 px, a page the window's height). Ctrl/⌘ wheels zoom
   * the garment and pass by; a held page is the browser's, as above.
   */
  const onStageWheel = (event: WheelEvent) => {
    if (event.ctrlKey || event.metaKey || event.deltaY === 0) return
    if (!event.isTrusted || pageHeld(document)) return
    if (!(event.target instanceof Element && event.target.closest('[data-lenis-prevent-wheel]'))) {
      return
    }
    // Facts taller than the window scroll themselves (`.spec-groups--corners`).
    const facts = event.target.closest('.spec-groups--corners')
    if (facts && facts.scrollHeight > facts.clientHeight) return
    event.preventDefault()
    const unit = event.deltaMode === 1 ? 100 / 6 : event.deltaMode === 2 ? window.innerHeight : 1
    const { lerp, duration, easing } = lenis.options
    lenis.scrollTo(lenis.targetScroll + event.deltaY * unit, {
      programmatic: false,
      lerp,
      duration,
      easing,
    })
  }
  window.addEventListener('pointerdown', endGlide, { capture: true })
  window.addEventListener('keydown', onKey, { capture: true })
  window.addEventListener('wheel', onStageWheel, { capture: true, passive: false })

  return () => {
    window.removeEventListener('pointerdown', endGlide, { capture: true })
    window.removeEventListener('keydown', onKey, { capture: true })
    window.removeEventListener('wheel', onStageWheel, { capture: true })
    lenis.destroy()
    instance = null
  }
}

/** Keys whose default action scrolls the page; the browser performs it, never Lenis. */
const SCROLL_KEYS = new Set(['End', 'Home', 'PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', ' '])

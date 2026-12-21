import { isCoarsePointer, onReducedMotionChange, prefersReducedMotion } from '../lib/capabilities'
import { reloadOnChunkFailure } from '../lib/staleChunkReload'
import { startReveals } from './reveal'

/**
 * The refined-motion layer, dynamically imported after first paint so its
 * dependencies (Motion + Lenis) stay in lazy chunks. Idempotent.
 *
 * ⚠️ THIS MODULE IMPORTS NO REACT, AND THAT IS DELIBERATE.
 *
 * It used to call `createRoot`/`createElement` here to host the cursor. That put
 * React in this module's static graph, and the bundler — grouping shared
 * dependencies with whichever named chunk already needed them — resolved
 * `createElement` out of the MOTION chunk. The result was a static
 * `import … from "./motion-*.js"` in the polish chunk, so every visitor
 * downloaded Motion (150 kB raw) no matter what the pointer gate below decided.
 *
 * The config looked correct while doing the opposite of its intent, and the only
 * way to see it was to read the built chunk's own import statements. Mounting is
 * now owned by ./Cursor, which is the only module that needs React for this and
 * is already behind the dynamic import. Do not reintroduce a React import here.
 */
let started = false
let stopCursor: (() => void) | null = null
let stopScroll: (() => void) | null = null
let stopWatchingMotion: (() => void) | null = null

export function startPolish(): void {
  if (started || typeof document === 'undefined') return
  started = true
  startReveals()

  /**
   * ⚠️ STOP WHAT MOVES THE MOMENT REDUCED MOTION TURNS ON (visual audit VA-20, 2026-10-02).
   *
   * Both layers below decide ONCE, here, at startup. A visitor who turned reduced motion on
   * during the visit kept a scroller that glides and a cursor that chases the pointer until the
   * next page — the motion they had just asked to stop. CSS already followed the setting (a media
   * query is live), so the page's own transitions went still and these two did not.
   *
   * One direction on purpose. Stopping motion is the half that matters, and turning the setting
   * back OFF mid-visit does not restart them: the next page picks it up from the start, and a
   * restart would be new code that nobody asked for. `started` stays true, so `startPolish()`
   * cannot be called again either.
   *
   * Registered BEFORE the two imports below resolve, so a flip while they are still loading is
   * not missed: the stop finds nothing to stop yet, and the late start declines by itself —
   * `startSmoothScroll()` and `<Cursor>` each ask the setting again when they run.
   */
  stopWatchingMotion = onReducedMotionChange((reduce) => {
    if (reduce) stopPolish()
  })

  /**
   * Lenis is gated BEFORE its import, for the same reason Motion is below.
   *
   * ⚠️ IT WAS NOT, UNTIL 2026-09-04, AND THE MODULE READ AS THOUGH IT WERE.
   * `./smooth-scroll` was a STATIC import at the top of this file and it statically
   * imports `lenis`, while the `navigator.webdriver || prefersReducedMotion()`
   * refusal lived INSIDE `startSmoothScroll`. So a visitor who has asked for
   * reduced motion downloaded and parsed 18.6 kB of scroll-physics and then the
   * function declined to use it. The check was correct, in the wrong place.
   *
   * This is the identical shape to the Motion trap documented below — the one that
   * cost a rebuild of the chunking config — at roughly a seventh of the size. The
   * right pattern already existed one function down; this makes the two match.
   *
   * `smooth-scroll.ts` keeps its own internal guard. That is defence in depth, not
   * duplication: this call site can be reached from a test, and the module must
   * refuse on its own terms as well.
   *
   * Touch-only devices (`isCoarsePointer()`) are gated here too: Lenis keeps touch
   * scrolling native (`syncTouch` is off), yet `lenis@1.3.30` still attaches non-passive
   * `touchstart`/`touchmove`/`touchend` listeners on `window` and adds 22,161 B minified
   * (6,241 B gzipped) to mobile garment loads. Hybrid touchscreen laptops keep
   * `(any-pointer: fine)` so `isCoarsePointer()` returns false and wheel glide stays active.
   */
  if (!isCoarsePointer() && !navigator.webdriver && !prefersReducedMotion()) {
    // Both dynamic imports here go through `reloadOnChunkFailure` (owner, 2026-10-22): a chunk a
    // deploy deleted asks for the page's one automatic reload, then fails quietly as before.
    void reloadOnChunkFailure('polish-smooth-scroll', import('./smooth-scroll'))
      .then(({ startSmoothScroll }) => {
        stopScroll = startSmoothScroll()
      })
      .catch(() => {
        // Smooth scroll is decorative; the page scrolls natively without it.
      })
  }

  /**
   * The gate runs BEFORE the import, which is the whole point.
   *
   * `motion` is imported by exactly one module — ./Cursor — and Cursor renders
   * null on any touch device, under reduced motion, and under automation. A
   * static import meant the phone that scans a QR tag downloaded a spring-physics
   * library for a crosshair it can never show, on the connection already
   * carrying a 1.9-8.2 MB model. The component performs this same check itself;
   * performing it before the import is what turns a wasted download into no
   * download.
   *
   * Owner decision 2026-08-14: keep the cursor, make it cost what it should.
   */
  if (isCoarsePointer() || prefersReducedMotion() || navigator.webdriver) return

  void reloadOnChunkFailure('polish-cursor', import('./Cursor'))
    .then(({ mountCursor }) => {
      stopCursor = mountCursor()
    })
    .catch(() => {
      // A decorative cursor is the one thing on this page that may simply fail
      // to arrive. Nothing else depends on it.
    })
}

/**
 * Stops the smooth scroll and the cursor, and stops listening for the setting. Called when reduced
 * motion is turned on mid-visit (see `startPolish`), and by tests.
 */
export function stopPolish(): void {
  stopWatchingMotion?.()
  stopWatchingMotion = null
  stopCursor?.()
  stopCursor = null
  stopScroll?.()
  stopScroll = null
}

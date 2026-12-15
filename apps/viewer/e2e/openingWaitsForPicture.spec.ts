import { type Page, expect, test } from '@playwright/test'
import { PRELOADER_PICTURE_WAIT_MS } from '../src/lib/motion'

/**
 * The opening screen leaves only once the stage has its picture (12 Nov 2026, loader fix B2).
 * Live, on a slowed phone, the screen wiped away at 3.9 s and the picture painted at 5.1 s: 1.2 s of
 * empty stage. Here the poster is held back on purpose, then broken, then removed from the payload,
 * so the wait is proved to happen, to give up on a broken picture, and never to wait for nothing.
 */
/*
 * Every test here holds back or rewrites a request with `page.route`, and the production build installs
 * `/sw.js`. In WebKit a page the worker controls stops reaching `page.route` (fontSwap.spec.ts has the
 * probe, 23 Sep 2026). CI's mobile Safari showed it here on PR #386 (13 Nov 2026): one request for the
 * poster came back in 5 ms, never held, while the held one took 1,337 ms, so the screen rightly left
 * once that picture was in and the test read "left before the picture". Same fix as the other specs.
 */
test.use({ serviceWorkers: 'block' })

const POSTER = (url: URL) => url.pathname.endsWith('/n001-wine-poster.webp')
const SCREEN_COPY = (url: URL) => url.pathname.endsWith('/n001-wine-screen.png')

async function watch(page: Page) {
  // Under automation the screen leaves before its first frame (Preloader.tsx), so act like a person.
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false })
    const w = window as unknown as { __gone?: number; __pictured?: number; __asked?: number }
    /*
     * Recorded when the page CHANGES, not once a frame. Each reading used to be taken in a
     * requestAnimationFrame loop, and a frame runs only before a repaint. On main run 43688095997
     * (15 Nov 2026, viewer-webkit, both tries) CI's WebKit painted nothing from 1.9 s to 5.1 s while
     * the 3D engine started: the trace's screen recording has no frame in that stretch, and
     * model-viewer itself logged "rAF timed out in updateSource" at 2.7 s. The screen did its job
     * (the picture was in at 1,851 ms, the trace's copy of the page at 1,994 ms carries
     * "preloader preloader--exit", and by 3,014 ms the screen is gone), but its 800 ms wipe began
     * and ended between two frames, so no frame saw it and "gone" stayed empty for 10 s. Timers and
     * scripts kept running, so a MutationObserver (called in a microtask right after the change,
     * DOM Standard) and the picture's own load event see every step whether or not the browser
     * paints. Same recorder as motion-and-layout.spec.ts's MO-10.
     */
    let seen = false
    const check = () => {
      const preloader = document.querySelector('.preloader')
      if (preloader) seen = true
      // "gone" is when the wipe STARTS (desktop) or when the preloader unmounts immediately
      // on coarse-pointer mobile (instant handoff once the picture is decoded).
      if (
        w.__gone === undefined &&
        (document.querySelector('.preloader--exit') || (seen && !preloader))
      ) {
        w.__gone = performance.now()
      }
      // Whichever picture the stage draws first: the blurred one while the 3D downloads, or the
      // sharp one when there is no 3D (PR #383: CI's Firefox has no WebGL and drew only that).
      const picture = document.querySelector<HTMLImageElement>(
        '.stage__placeholder, .stage__picture',
      )
      // The stage's picture is drawn in the same render that starts the wait (App.tsx), so the
      // moment it enters the page is when the 1.5 s allowance began.
      if (picture && w.__asked === undefined) w.__asked = performance.now()
      if (picture?.complete && picture.naturalWidth > 0 && w.__pictured === undefined) {
        w.__pictured = performance.now()
      }
    }
    new MutationObserver(check).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
    })
    // A picture that finishes loading changes no markup, so its load event says it is in. That event
    // does not bubble, hence the capture listener on the document.
    document.addEventListener('load', check, true)
  })
}

const read = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __gone?: number; __pictured?: number; __asked?: number }
    return { gone: w.__gone ?? null, pictured: w.__pictured ?? null, asked: w.__asked ?? null }
  })

test.describe('the opening screen waits for the garment picture', () => {
  /*
   * The rule: the screen leaves once the picture is in, or once the 1.5 s allowance has run out,
   * and never before both. CI's Firefox (PR #383, 12 Nov 2026) took longer than the allowance to
   * deliver a picture held back 1 s, so the screen rightly left first and the old check, which
   * expected the picture to win, read that as a failure. Here the picture is held 1.3 s: later than
   * a screen that does not wait leaves (0.44-0.57 s, measured with the wait taken out: it failed
   * 6 of 6, Chromium and Firefox), and either honest ending passes.
   */
  test('a slow picture holds the screen until it is in, or until the allowance runs out', async ({
    page,
  }) => {
    await watch(page)
    await page.route(POSTER, async (route) => {
      await new Promise((r) => setTimeout(r, 1300))
      await route.continue()
    })
    await page.goto('/n001/wine')
    await expect.poll(async () => (await read(page)).gone, { timeout: 10_000 }).not.toBe(null)
    await expect
      .poll(async () => (await read(page)).pictured, {
        message: 'the picture never arrived, so nothing was measured',
        timeout: 10_000,
      })
      .not.toBe(null)
    const { gone, pictured, asked } = await read(page)
    expect(asked, 'the stage never drew its picture, so the wait has no start').not.toBe(null)
    // One frame either side for each of the three reads (rAF), 34 ms.
    const allowanceEnds = (asked as number) + PRELOADER_PICTURE_WAIT_MS
    expect(
      gone as number,
      `left at ${Math.round(gone as number)} ms: before the picture (${Math.round(pictured as number)}) and before the allowance ran out (${Math.round(allowanceEnds)})`,
    ).toBeGreaterThanOrEqual(Math.min(pictured as number, allowanceEnds) - 34)
  })

  /*
   * With no 3D the stage draws the screen-sized HD copy, not the poster (Stage.tsx, polish D9), and
   * the screen waited for the poster: it left onto a stage still fetching the copy. Found on PR
   * #383 by CI's Firefox, which has no WebGL. 3D is switched off here the way such a browser is.
   */
  test('with no 3D, the screen waits for the picture the stage draws instead', async ({ page }) => {
    await watch(page)
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (
        this: HTMLCanvasElement,
        kind: string,
        ...rest: unknown[]
      ) {
        if (kind === 'webgl' || kind === 'webgl2') return null
        return (real as (...a: unknown[]) => unknown).call(this, kind, ...rest)
      } as typeof real
    })
    let held = 0
    await page.route(SCREEN_COPY, async (route) => {
      held += 1
      await new Promise((r) => setTimeout(r, 1300))
      await route.continue()
    })
    await page.goto('/n001/wine')
    await expect.poll(async () => (await read(page)).gone, { timeout: 10_000 }).not.toBe(null)
    await expect
      .poll(async () => (await read(page)).pictured, {
        message: 'the picture never arrived, so nothing was measured',
        timeout: 10_000,
      })
      .not.toBe(null)
    expect(
      held,
      'the stage never asked for its HD copy, so this measured the poster',
    ).toBeGreaterThan(0)
    await expect(page.locator('.stage__picture')).toHaveCount(1)
    const { gone, pictured, asked } = await read(page)
    const allowanceEnds = (asked as number) + PRELOADER_PICTURE_WAIT_MS
    expect(
      gone as number,
      `left at ${Math.round(gone as number)} ms: before the picture (${Math.round(pictured as number)}) and before the allowance ran out (${Math.round(allowanceEnds)})`,
    ).toBeGreaterThanOrEqual(Math.min(pictured as number, allowanceEnds) - 34)
  })

  /*
   * Under automation every loading screen gets out of the way (.claude/rules/tests-and-fixtures.md),
   * so the rest of the suite sees the bare page. The picture wait broke that: the paper-coloured
   * screen stayed up for the picture, and on a busy run a WebKit footer test sampled it instead of
   * the footer (PR #383). A robot gets no wait; a person still does (the tests above).
   */
  test('under automation the screen never waits for the picture', async ({ page }) => {
    await page.route(POSTER, async (route) => {
      await new Promise((r) => setTimeout(r, 2000))
      await route.continue()
    })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('.preloader')).toHaveCount(0, { timeout: 1000 })
  })

  test('a broken picture does not hold the screen', async ({ page }) => {
    await watch(page)
    await page.route(POSTER, (route) => route.abort())
    const started = Date.now()
    await page.goto('/n001/wine')
    await expect.poll(async () => (await read(page)).gone, { timeout: 10_000 }).not.toBe(null)
    expect(Date.now() - started).toBeLessThan(PRELOADER_PICTURE_WAIT_MS + 5000)
  })

  test('a garment with no picture is never waited for', async ({ page }) => {
    await watch(page)
    await page.route('**/api/public/viewer/**', async (route) => {
      const response = await route.fetch()
      const body = await response.json()
      for (const colourway of body.colourways ?? []) colourway.poster = null
      if (body.product) body.product.posterFallback = null
      await route.fulfill({ response, json: body })
    })
    await page.goto('/n001/wine')
    await expect
      .poll(async () => (await read(page)).gone, { timeout: PRELOADER_PICTURE_WAIT_MS + 5000 })
      .not.toBe(null)
  })
})

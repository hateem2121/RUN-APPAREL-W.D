import { expect, test } from '@playwright/test'
import {
  contrastOf,
  measureContrastInPage,
  parseCssColour,
  relativeLuminance,
  toHex,
  worstRatio,
} from '../../../scripts/contrast-rules.mjs'
import { stageFallsBack } from './stage'

/**
 * Guards for the things the 2026-09-06 whole-site audit found ALREADY CORRECT.
 *
 * Sixty checks scored 8 or 9 out of ten. None of them scored ten, and every one
 * lost its last point for the same reason: the measurement was taken once and
 * nothing stopped the next change undoing it. A number measured on a Sunday is a
 * fact about Sunday. This file turns the viewer's share of those measurements
 * into assertions, one `describe` per finding, each naming its audit id.
 *
 * ⚠️ ONE EXCEPTION, ADDED 2026-09-07: FA-F-12 scored 7 and was a real defect. It is
 * here rather than elsewhere because it belongs with the audit ids, and its own
 * comment says so — do not read the paragraph above as covering it.
 *
 * ⚠️ THREE OF THESE NEED `navigator.webdriver` LIFTED, and that is not a trick —
 * it is the only way to reach the code at all. `polish/index.ts` refuses to start
 * Lenis or the cursor under automation, and `polish/reveal.ts` reveals everything
 * immediately, so a Playwright page is a page with no scroll layer and no cursor.
 * Asserting anything about either without the spoof measures the refusal, not the
 * feature — the same "the harness reported clean while measuring nothing" shape
 * this repo has hit four times (see docs/HARDENING-LOG.md). Every one of those
 * tests therefore asserts the feature is RUNNING before it asserts anything about
 * how it behaves.
 *
 * ⚠️ And `reducedMotion: 'reduce'` in playwright.config.ts DID NOT REACH THE
 * PAGE on 1.62.1 (all four engines); since 1.63.0 it does (measured 2026-09-26).
 * Every test here that cares about the media state sets it explicitly with
 * `emulateMedia`, per `motion-and-layout.spec.ts` — which is why only CR-05, in
 * `loading.spec.ts`, broke when the setting started working.
 */

/** Lift the automation flag before any app code runs. */
const asAHuman = `Object.defineProperty(Navigator.prototype, 'webdriver', {
  get: () => false,
  configurable: true,
})`

/* ══ FA-E-61 — the colourway rail seats five swatches on every phone width ══ */

/**
 * Measured across 320–430 px on five products: five in a row, every time.
 *
 * ⚠️ THE EXISTING GUARD CANNOT SEE THIS. `motion-and-layout.spec.ts` → "never
 * strands a single swatch" visits these same widths and asserts only that the
 * LAST row does not hold exactly one tab. A rail that wrapped 3 + 2 — or 2 + 2 + 1
 * at some future floor — satisfies it completely. Five colourways in two rows is
 * not a stranded swatch; it is the picker taking a second row of the garment's
 * height on the screen where there is least of it, which is the whole reason
 * `page.css` traded the "01/02/03" prefix away to get the required width from
 * 368 px down to 290.5 px against a 320 px phone's 300.8 px.
 *
 * That trade bought 10.3 px of headroom. This asserts it is still there.
 *
 * ⚠️ AND WRITING IT DOWN FOUND THAT THE CLAIM IS NOT TRUE IN SAFARI AT 320 px.
 * Measured 2026-09-07, all three engines, no code changed:
 *
 *     viewport   .colourways content box   Chromium   Firefox   WebKit
 *       320px            300.80px          5 (1 row)  5 (1 row)  3 + 2
 *       321px            301.74px          5 (1 row)  5 (1 row)  5 (1 row)
 *
 * The rail was a container query then, `@container colourrail (max-width: 300px)`
 * dropping it to three columns, and at a 320px viewport the container's own content
 * box lands on **300.8px**: Chromium and Firefox read that as above the threshold,
 * WebKit did not. The threshold later moved to 280px, out of that pixel's way.
 *
 * Since VA-32 (2026-10-02) the colours are 44px dots, five in 252px, and the only
 * query left is for a side column narrower than that (`width < 252px`, page.css), which
 * no phone reaches: the 300.8px rail clears it by 48.8px in every engine.
 */
test.describe('the colourway rail seats five swatches in one row (FA-E-61)', () => {
  const PHONE_WIDTHS = [320, 360, 375, 390, 393, 402, 414, 430] as const

  for (const width of PHONE_WIDTHS) {
    test(`one row of five at ${width}px`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.setViewportSize({ width, height: 812 })
      await page.goto('/n001/wine')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

      const rail = await page.evaluate(() => {
        const list = document.querySelector('.colourways__list')
        if (!list) return null
        const tabs = [...list.querySelectorAll('.colourway-tab')]
        // Rounded: sub-pixel grid positions differ by ~0.01px between engines and
        // are not two rows.
        const tops = tabs.map((tab) => Math.round(tab.getBoundingClientRect().top))
        const rows = [...new Set(tops)].sort((a, b) => a - b)
        return {
          total: tabs.length,
          counts: rows.map((top) => tops.filter((t) => t === top).length),
        }
      })

      expect(rail, 'no .colourways__list on the page').not.toBeNull()
      const { total, counts } = rail as { total: number; counts: number[] }

      // Positive control: five is what the fixture ships and what production
      // ships. Against four this assertion would be about a different rail.
      expect(total, 'the fixture no longer serves five colourways').toBe(5)
      expect(
        counts,
        `the rail wrapped to ${counts.join(' + ')} at ${width}px. Five 44px dots and ` +
          "four 8px gaps are 252px against a 320px phone's 300.8px rail (VA-32): see " +
          '.colourways__list and its narrow-column rule in page.css; do not relax ' +
          'this. See audit FA-E-61.',
      ).toEqual([5])
    })
  }
})

/* ══ FA-E-09 — a colour control holds its content in its middle ══════════════ */

/**
 * The finding, measured on r-ajm (2026-09-06): five-across tabs carried names of one, two and
 * three lines in IDENTICAL 77.5px boxes, and the short names had to sit in the middle of the
 * height the longest imposed, not hang from its top.
 *
 * Since VA-32 (2026-10-02) those boxes are gone. The colours are dots, a 28px swatch in a 44px
 * circle; beside the garment on a laptop (polish D8, 2026-10-04), each dot has its name under it,
 * in a grid whose cells are each as tall as their own name (`align-items: start`). What survives
 * is the property: every control's content sits in its middle. `.colourway-tab` is `align-items:
 * center; justify-content: center` (the dot, both ways, and the grid cell's dot and name) and
 * nothing else in the suite reads it. A `flex-start` "tidy-up" hangs the swatch from the top of
 * its circle, or a one-line name's dot and name from the top of a 44px cell.
 */
test.describe('a colour control holds its content in its middle (FA-E-09)', () => {
  for (const { width, height, layout } of [
    { width: 320, height: 812, layout: 'dots' },
    { width: 768, height: 1024, layout: 'dots' },
    { width: 1440, height: 900, layout: 'names' },
  ] as const) {
    test(`the ${layout} at ${width}x${height}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.setViewportSize({ width, height })
      await page.goto('/n001/wine')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

      const tabs = await page.evaluate(() =>
        [...document.querySelectorAll('.colourway-tab')].map((tab) => {
          const style = getComputedStyle(tab)
          const box = tab.getBoundingClientRect()
          const inset = (side: 'Top' | 'Right' | 'Bottom' | 'Left') =>
            Number.parseFloat(style.getPropertyValue(`padding-${side.toLowerCase()}`)) +
            Number.parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`))
          // The union of what the control draws: the swatch, and the name where it shows.
          const drawn = [...tab.children]
            .filter((child) => child.getClientRects().length > 0)
            .map((child) => child.getBoundingClientRect())
          const top = Math.min(...drawn.map((r) => r.top))
          const bottom = Math.max(...drawn.map((r) => r.bottom))
          const left = Math.min(...drawn.map((r) => r.left))
          const right = Math.max(...drawn.map((r) => r.right))
          return {
            name: tab.getAttribute('aria-label') ?? '?',
            nameShown:
              (tab.querySelector('.colourway-tab__label')?.getClientRects().length ?? 0) > 0,
            above: top - (box.top + inset('Top')),
            below: box.bottom - inset('Bottom') - bottom,
            before: left - (box.left + inset('Left')),
            after: box.right - inset('Right') - right,
          }
        }),
      )

      expect(tabs.length, 'no colourway tabs on the page').toBe(5)
      // The control: the layout under test is the one drawn. A dot carries no name; a cell does.
      expect(
        tabs.map((tab) => tab.nameShown),
        `this is not the ${layout} at ${width}x${height}`,
      ).toEqual(tabs.map(() => layout === 'names'))

      for (const tab of tabs) {
        expect(
          Math.abs(tab.above - tab.below),
          `"${tab.name}" hangs off-centre: ${tab.above.toFixed(1)}px above, ` +
            `${tab.below.toFixed(1)}px below. See audit FA-E-09.`,
        ).toBeLessThanOrEqual(1)
        expect(
          Math.abs(tab.before - tab.after),
          `"${tab.name}" sits off-centre across its control: ${tab.before.toFixed(1)}px ` +
            `before, ${tab.after.toFixed(1)}px after.`,
        ).toBeLessThanOrEqual(1)
      }
    })
  }
})

/* ══ FA-D-09 — the camera pill is centred on the stage ═══════════════════════ */

/**
 * Measured to 0.0 px at 1440, 834, 768 and 390 on all six products — and the
 * audit records that reading the same thing off a SCREENSHOT suggested an 8 px
 * miss. The screenshot was wrong.
 *
 * `.stage__controls` is `width: fit-content; margin-inline: auto`, so the
 * centring is a consequence of two declarations that read as layout housekeeping
 * and would survive most reviews if one of them went. `motion-and-layout.spec.ts`
 * already asserts the pill sits BELOW the canvas; nothing asserts where it sits
 * across it.
 */
test.describe('the camera pill is centred on the stage (FA-D-09)', () => {
  for (const { width, height } of [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 834, height: 1194 },
    { width: 1440, height: 900 },
  ]) {
    test(`centred at ${width}x${height}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.setViewportSize({ width, height })
      await page.goto('/n001/wine')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

      const measured = await page.evaluate(() => {
        const centre = (selector: string) => {
          const el = document.querySelector(selector)
          if (!el) return null
          const r = el.getBoundingClientRect()
          return Math.round((r.left + r.width / 2) * 10) / 10
        }
        return {
          stage: centre('.stage'),
          controls: centre('.stage__controls'),
          /*
           * The stage's poster branch renders no camera controls — there is no
           * camera to point — and that branch is real on any engine without
           * WebGL, which is Firefox here and can be WebKit on CI. Absence is
           * accepted ONLY when the visible notice says the stage is in fallback,
           * copied from the same escape hatch in motion-and-layout.spec.ts so a
           * removed control cannot make this vacuous.
           */
          inFallback: (() => {
            const notice = document.querySelector('.stage__error')
            return notice !== null && !notice.hasAttribute('hidden')
          })(),
        }
      })

      expect(measured.stage, 'no .stage on the page').not.toBeNull()

      if (measured.controls === null) {
        expect(
          measured.inFallback,
          'the camera controls are missing and the stage is not in its fallback',
        ).toBe(true)
        return
      }

      expect(
        Math.abs((measured.controls as number) - (measured.stage as number)),
        `the camera pill's centre is at ${measured.controls} against the stage's ` +
          `${measured.stage}. It is centred by \`width: fit-content\` plus ` +
          '`margin-inline: auto` — losing either offsets the one control cluster ' +
          'painted over the garment. See audit FA-D-09.',
      ).toBeLessThanOrEqual(0.6)
    })
  }
})

/* ══ FA-P-07 — a slow API shows a loading state ═════════════════════════════ */

/**
 * With the API delayed 12 s the audit read, at t = 3 s: "Loading the product
 * reference. [ 3D PRODUCT REFERENCE ] PREPARING…" — an announcement plus a
 * visible label. No spinner-forever, no blank.
 *
 * ⚠️ THE FAILURE MODE IS A BLANK SCREEN THAT NO OTHER TEST CAN REACH. `App.tsx`'s
 * loading branch renders the preloader beside `<div className="page"
 * aria-hidden="true" />` — an empty div, hidden from assistive technology. If the
 * preloader ever stops rendering there (it returned `null` under reduced motion
 * once, which is exactly this bug and is recorded in Preloader.tsx), a
 * reduced-motion visitor gets a blank white page and TOTAL SILENCE for the
 * 1.77–2.27 s the CMS fetch takes. Every other test in this suite races past that
 * window because the fixture answers instantly.
 *
 * Asserted in BOTH media branches, because the branch is where the bug lived.
 */
test.describe('a slow API shows a loading state (FA-P-07)', () => {
  for (const reducedMotion of ['reduce', 'no-preference'] as const) {
    test(`the wait is explained under prefers-reduced-motion: ${reducedMotion}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion })

      let release = () => {}
      const held = new Promise<void>((resolve) => {
        release = resolve
      })
      await page.route('**/api/public/viewer/**', async (route) => {
        await held
        return route.continue()
      })

      await page.goto('/n001/wine', { waitUntil: 'commit' })

      const preloader = page.locator('.preloader')
      await expect(preloader).toBeVisible()

      // The words, not the element: a preloader rendering an empty box is the
      // same blank screen with a class on it.
      await expect(preloader).toContainText('3D PRODUCT REFERENCE')
      await expect(preloader).toContainText('PREPARING')
      expect(
        await preloader.locator('.visually-hidden').textContent(),
        'the loading overlay says nothing a screen reader can hear, and the page ' +
          'behind it is aria-hidden — that is silence, not a loading state',
      ).toContain('Loading the product reference')

      // Nothing that would tell a buyer holding the garment that it is gone.
      await expect(page.getByText(/not on our site|has no page here/i)).toHaveCount(0)

      release()
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    })
  }
})

/* ══ FA-T-10 — the e2e fixture is genuinely production-shaped ════════════════ */

/**
 * The audit called `serve.mjs` "the best fixture in the repository" and could not
 * find a way to make it green on a defect it should catch. Every one of the
 * properties below was added because its ABSENCE had already hidden a real
 * production bug, and each is recorded in a comment beside the data — which is
 * to say, in a place a refactor is free to disagree with.
 *
 * ⚠️ THIS IS A GUARD ON A TEST FIXTURE, WHICH IS THE POINT. Root CLAUDE.md's
 * opening pattern is three production bugs that were invisible because the
 * fixtures could not exhibit the failure; four separate fixture gaps have been
 * closed here since (four colourways vs five, one variant id shared by three
 * slugs, single-word names only, no model-less product). Nothing notices when one
 * is quietly reopened — a fixture that has drifted still renders a plausible
 * page, and every test keyed on it goes green faster.
 *
 * Read over HTTP from the running fixture, not by parsing serve.mjs: what matters
 * is the payload the app receives.
 */
test.describe('the e2e fixture stays production-shaped (FA-T-10)', () => {
  test('the payload carries the five shapes that four real bugs needed', async ({ request }) => {
    const payload = await (await request.get('/api/public/viewer/n001/wine')).json()
    const colourways: Array<{
      slug: string
      displayName: string
      variantId: string
      hexSwatch: string
    }> = payload.colourways

    // FIVE, not four. A four-column rail gives 71.2px per tab at 320px against
    // production's 55.4px, so the label-overflow gate could not fail (2026-08-30).
    expect(colourways, 'production ships five colourways per garment').toHaveLength(5)

    // ONE SLUG, ONE VARIANT. Until 2026-08-31 three slugs shared N001-CRIMSON, so
    // a swap that had to reach the 4th or 5th variant could not be expressed —
    // which is the exact bug that shipped on 2026-08-27, four of five colourways
    // flickering, because model-viewer builds only the arriving colourway's
    // materials.
    expect(new Set(colourways.map((c) => c.variantId)).size, 'two colourways share a variant').toBe(
      5,
    )

    // A TWO-WORD NAME, and a long one. Six of eleven live products ship them;
    // 'Pebble / Optic White' is the longest production actually ships. Against
    // five short words the rail wraps 4 + 1 in production and never in the
    // fixture (2026-09-04).
    const longest = colourways
      .map((c) => c.displayName)
      .sort((a, b) => b.length - a.length)[0] as string
    expect(
      { longest, length: longest.length, hasSpace: longest.includes(' ') },
      'no multi-word colourway name in the fixture — the rail can no longer be ' +
        'measured against the names production actually ships',
    ).toEqual({ longest, length: 20, hasSpace: true })

    // A NEAR-WHITE SWATCH. `.colourway-tab__swatch` draws an inset ring so a pale
    // colour does not vanish into the panel; without one no test can exhibit the
    // ring being wrong, which it was in production until 2026-08-13 (`page.css`
    // read an undefined `var(--paper)`).
    //
    // Luminance, not a per-channel threshold: `butter` is #FDFDC8, whose blue
    // channel is 0xC8. A naive "every channel above 0xE0" rejects the very swatch
    // this exists for. Measured on the five fixture colours — wine 0.36, blush
    // 0.84, lime 0.89, black 0.15, butter 0.98 — so 0.93 sits in a wide gap.
    const luminance = (hexSwatch: string) => {
      const hex = hexSwatch.replace('#', '')
      const [r = 0, g = 0, b = 0] = [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
      return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
    }
    const nearWhite = colourways.filter((c) => luminance(c.hexSwatch) > 0.93)
    expect(
      nearWhite.length,
      'no near-white colourway left in the fixture, so the swatch ring that stops a ' +
        'pale colour vanishing into the panel is untestable. Luminances: ' +
        colourways.map((c) => `${c.slug} ${luminance(c.hexSwatch).toFixed(2)}`).join(', '),
    ).toBeGreaterThan(0)
  })

  test('it serves the two product states the catalogue is really in', async ({ request }) => {
    const withModel = await (await request.get('/api/public/viewer/n001/wine')).json()
    const withoutModel = await (await request.get('/api/public/viewer/n002/wine')).json()

    // A PUBLISHED PRODUCT WITH NO GLB is a real state — it is what every product
    // is between publication and the robot finishing — and it is the only way to
    // reach the poster-fallback branch and its diagnostic.
    expect(typeof withModel.product.glbUrl, 'n001 lost its model').toBe('string')
    expect(withoutModel.product.glbUrl, 'n002 gained a model, closing the fallback branch').toBe(
      null,
    )

    // shortDescription PRESENT on one and ABSENT on the other. Every product
    // older than 2026-08-17 has none, so the fallback paragraph is what the live
    // catalogue renders; a fixture with a description everywhere can only ever
    // test the other branch.
    expect(withModel.product.shortDescription.length, 'n001 lost its description').toBeGreaterThan(
      0,
    )
    expect(withoutModel.product.shortDescription, 'n002 gained a description').toBe('')
  })

  test('the retired-colourway slug is genuinely absent, so that path is real', async ({
    request,
  }) => {
    // `a11y.spec.ts` and `viewer.spec.ts` reach the retired notice through a slug
    // this fixture must not serve. Adding it turns both into a second scan of a
    // healthy page — silently, and in the direction that passes.
    const payload = await (await request.get('/api/public/viewer/n001/navy')).json()

    expect(
      payload.requestedColourwayUnavailable,
      'the retired-colourway URL now resolves to a real colourway, so every test ' +
        'that uses it is measuring the happy path',
    ).toBe(true)
    expect(payload.fallbackMessage).toBeTruthy()
    expect(payload.selectedColourway.slug, 'the fallback is not the default colourway').toBe('wine')
  })
})

/* ══ FA-F-10 — keyboard scrolling survives Lenis ════════════════════════════ */

/**
 * End → the true bottom (1094 at 1280x900 on 2026-09-26: scrollHeight 1994 − viewport
 * 900; it was 1413 before the page got shorter), Home → 0, PageDown → past 100.
 *
 * ⚠️ THIS IS THE TEST THAT MOST EASILY MEASURES NOTHING, and the reason is in
 * `polish/index.ts`: Lenis is not merely disabled under automation, it is never
 * IMPORTED. So a Playwright page scrolls natively, "keyboard scrolling works"
 * is trivially true, and the finding — that it works *with a smooth-scroll layer
 * installed* — has not been touched. The spoof is what makes the question exist,
 * and `documentElement.classList` carrying `lenis` is the proof it worked.
 *
 * Reduced motion must be `no-preference` for the same reason: `startSmoothScroll`
 * refuses under `reduce` as well.
 */
test.describe('keyboard scrolling survives Lenis (FA-F-10)', () => {
  test('End, Home and PageDown all move the document', async ({ page, isMobile }) => {
    const requestedLenis: string[] = []
    if (isMobile) {
      page.on('request', (request) => {
        const file = request.url().split('/').pop() ?? ''
        if (/^lenis-.*\.js$/.test(file)) requestedLenis.push(file)
      })
    }
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.addInitScript(asAHuman)
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    if (isMobile) {
      // Touch-only phones gate Lenis before import so scrolling stays native.
      await expect
        .poll(() => page.locator('[data-reveal].is-inview').count(), {
          message: 'the polish layer never ran on mobile, so the absence of Lenis proves nothing',
          timeout: 10_000,
        })
        .toBeGreaterThan(0)
      await page.waitForTimeout(1500)
      expect(
        requestedLenis,
        `mobile Safari requested Lenis (${requestedLenis.join(', ')})`,
      ).toEqual([])
      expect(
        await page.evaluate(() => document.documentElement.classList.contains('lenis')),
        'html.lenis was added on mobile Safari',
      ).toBe(false)
      return
    }

    // POSITIVE CONTROL, and the whole basis of this test: Lenis really started.
    // It adds `lenis` to <html> in its constructor.
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains('lenis')), {
        message:
          'Lenis never started, so this test would be measuring native scrolling ' +
          'and would pass however badly the smooth-scroll layer behaved. Check ' +
          'the webdriver spoof and the reduced-motion emulation.',
        timeout: 10_000,
      })
      .toBe(true)

    expect(
      await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
      'the page is not tall enough to scroll',
    ).toBeGreaterThan(200)

    /*
     * 🟡 A FLIGHT RECORDER, BECAUSE THIS TEST'S REMAINING FAILURE COULD NOT BE REPRODUCED
     * (2026-09-26). CI failed it twice in ~13 runs, each time passing on the retry — Home
     * stopping at 1095 on mobile Safari, PageDown moving nothing on Chromium — and 105 tries in
     * CI's own image here never did. So the evidence has to come from CI: every change of scroll
     * position, page height, Lenis state and focused element, and every key with whether any
     * handler prevented its default, goes into the failure message. The owner chose to keep
     * investigating rather than retry a lost key (2026-09-26). The Home cause was then found
     * the same day (see `waitForStill` below); the recorder stays so the next failure, if
     * any, arrives explained. Read that log before changing the test.
     */
    await page.evaluate(() => {
      const w = window as unknown as { __fl: string[] }
      w.__fl = []
      const t0 = performance.now()
      const at = () => `${Math.round(performance.now() - t0)}ms`
      const focusName = () => {
        const a = document.activeElement
        return a
          ? `${a.tagName.toLowerCase()}${a.className ? `.${String(a.className).split(' ')[0]}` : ''}`
          : 'none'
      }
      let last = ''
      const tick = () => {
        const lenis = [...document.documentElement.classList]
          .filter((c) => c.startsWith('lenis'))
          .join('+')
        const state = `y=${Math.round(scrollY)} h=${document.documentElement.scrollHeight} ${lenis} focus=${focusName()}`
        if (state !== last) w.__fl.push(`${at()} ${state}`)
        last = state
        if (w.__fl.length < 2000) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
      window.addEventListener(
        'keydown',
        (e) => w.__fl.push(`${at()} keydown ${e.key} target=${focusName()}`),
        {
          capture: true,
        },
      )
      window.addEventListener('keydown', (e) =>
        w.__fl.push(`${at()} keydown ${e.key} defaultPrevented=${e.defaultPrevented}`),
      )
    })
    const withFlightLog = async (label: string, step: () => Promise<void>) => {
      try {
        await step()
      } catch (error) {
        const log = await page.evaluate(() =>
          (window as unknown as { __fl: string[] }).__fl.slice(-150),
        )
        throw new Error(
          `${(error as Error).message}\n--- flight log, ${label} (last ${log.length}) ---\n${log.join('\n')}`,
        )
      }
    }

    /*
     * ⚠️ NO KEY WHILE THE PRELOADER IS UP (2026-09-26, Playwright 1.63). Its Firefox 155
     * drops End pressed over the preloader: y stayed 0 at 0/300/600ms after the <h1>, and
     * reached the bottom from 900ms, when App.tsx hands focus to the page. Chromium and
     * WebKit scroll either way, and so did 1.62.1's Firefox 153 (10/10 here; the same run
     * on 155 failed 10/10). A visitor meets the page after the wipe, so the test does too.
     */
    await expect(page.locator('.preloader')).toHaveCount(0, { timeout: 10_000 })
    await page.locator('body').click({ position: { x: 5, y: 5 } })

    /*
     * ⚠️ LET EACH KEY'S SCROLL FINISH BEFORE THE NEXT KEY. Measured 2026-09-25: the
     * browser ANIMATES keyboard scrolling itself, and a key pressed while that animation is
     * still running can be lost. Home pressed right after End ended at the BOTTOM on WebKit
     * 3/3, and 100ms into the glide it stopped ~50px short, WITH OR WITHOUT Lenis (a control
     * run with the smooth layer never imported gave the same numbers). So it is the
     * platform, not a keyboard-swallowing smooth layer. The End check passes within 1px of
     * the bottom, before the animation has formally ended, which is how 'Home did not return
     * to the top' failed on CI's WebKit (both attempts, main run 36079665099; 1 in 20 here).
     *
     * 🔴 AND A STILL scrollY IS NOT A STILL PAGE — this was the flake's root cause (found
     * 2026-09-26 from CI's 'Home did not return to the top', Received 1094/1095 three times,
     * which is the BOTTOM: Home had done nothing). End brings the contact block and footer
     * into view, their `[data-reveal]` slide starts 24px low, and that offset makes the
     * document 24px LONGER until it lands. WebKit scrolls to that longer bottom (1118) and
     * then HOLDS scrollY frozen for the whole 0.8s slide, so three equal reads 100ms apart
     * pass mid-slide. When the slide lands WebKit trims the page and snaps to 1094 — and
     * that snap CANCELS a keyboard scroll that has just started. Measured in CI's image by
     * pressing Home at fixed delays after End: lost 5 of 28 around 775–890ms (Home
     * elsewhere: 0 lost), and 7 of 28 with Lenis's chunk refused by the network, so it is
     * the platform, not the smooth layer. Chromium instead follows the shrinking page frame
     * by frame. So "still" now also means: page height unchanged across the reads, and no
     * reveal transition running.
     */
    const waitForStill = async () => {
      let last = ''
      let same = 0
      for (let i = 0; i < 50 && same < 3; i++) {
        await page.waitForTimeout(100)
        const now = await page.evaluate(() => {
          const sliding = [...document.querySelectorAll('[data-reveal]')].some((el) =>
            el.getAnimations().some((a) => a.playState === 'running'),
          )
          if (sliding || document.documentElement.classList.contains('lenis-scrolling')) return ''
          return `${Math.round(window.scrollY)}/${document.documentElement.scrollHeight}`
        })
        same = now !== '' && now === last ? same + 1 : 0
        last = now
      }
      if (same < 3) throw new Error('the page never came to rest within 5s')
    }

    /**
     * ⚠️ THE BOTTOM IS COMPUTED AT READ TIME, NOT BEFORE THE KEY PRESS, and that
     * is not fussiness — a first draft that captured it beforehand failed by
     * exactly 24 px.
     *
     * Under `no-preference` the reveal layer is live, and every un-arrived
     * `[data-reveal]` carrier sits under `transform: translateY(24px)`. Scrolling
     * to the bottom reveals them, the transforms go, and the document gets 24 px
     * SHORTER than it was when the target was taken. Comparing a position read
     * after the scroll against a height read before it is the same class of error
     * as the layout assertion that measured its own scroll (see
     * `apps/viewer/CLAUDE.md`). Both terms have to come from the same frame.
     */
    await page.keyboard.press('End')
    await withFlightLog('End', () =>
      expect
        .poll(
          () =>
            page.evaluate(() => {
              const bottom = document.documentElement.scrollHeight - window.innerHeight
              return Math.round(bottom - window.scrollY)
            }),
          {
            message:
              'End did not reach the bottom of the document — a smooth-scroll layer ' +
              'that swallows the keyboard leaves a keyboard-only visitor unable to ' +
              'reach the enquiry buttons at all. See audit FA-F-10.',
            timeout: 5_000,
          },
        )
        .toBeLessThanOrEqual(1),
    )
    await waitForStill()

    await page.keyboard.press('Home')
    await withFlightLog('Home', () =>
      expect
        .poll(() => page.evaluate(() => Math.round(window.scrollY)), {
          message: 'Home did not return to the top of the document',
          timeout: 5_000,
        })
        .toBe(0),
    )
    await waitForStill()

    await page.keyboard.press('PageDown')
    await withFlightLog('PageDown', () =>
      expect
        .poll(() => page.evaluate(() => Math.round(window.scrollY)), {
          message: 'PageDown moved the document nowhere',
          timeout: 5_000,
        })
        .toBeGreaterThan(100),
    )
  })
})

/* ══ FA-O-13 — no cookies, no storage ═══════════════════════════════════════ */

/**
 * Nine seconds in a real browser on the live viewer: 0 cookies, 0 localStorage
 * keys, 0 sessionStorage keys. Most sites cannot say that, and it is the entire
 * reason this product needs no consent banner — the trigger for one is storage on
 * the visitor's device, and there is none.
 *
 * ⚠️ IT IS ONE `setItem` AWAY FROM BEING FALSE, and the likeliest source is
 * already in the tree: `lib/theme.ts` READS `localStorage` on load and WRITES only
 * on an explicit toggle. Moving that write into the read path — "remember what we
 * resolved so the next load is faster" — is a one-line change that reads as a
 * performance improvement and quietly puts the site inside the ePrivacy consent
 * rules. Nothing else would go red.
 *
 * ⚠️ SINCE 2026-09-30 THERE IS A CHOICE, AND THIS TEST IS THE HALF OF IT THAT MUST NOT
 * MOVE. The owner added Google Analytics and Apollo behind a cookie question
 * (`components/ConsentBanner.tsx`), so "needs no consent banner" above is history. What is
 * still promised, in the privacy page's words, is that nothing is stored unless the visitor
 * chooses it — and a visit with no interaction is exactly this test. `e2e/consent.spec.ts`
 * covers the other states with the question on screen.
 *
 * Asserted with no interaction at all, which is the state the claim is about; the
 * toggle's deliberate write is covered by viewer.spec.ts.
 */
test.describe('the viewer stores nothing on the visitor’s device (FA-O-13)', () => {
  test('a plain visit writes no cookie and no storage key', async ({ page, context }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    const stored = await page.evaluate(() => ({
      local: Object.keys(localStorage),
      session: Object.keys(sessionStorage),
      cookie: document.cookie,
    }))

    expect(
      stored.local,
      'the viewer wrote a localStorage key on a plain visit. Zero storage is why ' +
        'nothing may be stored before the visitor chooses — see audit FA-O-13 and consent.spec.ts.',
    ).toEqual([])
    expect(stored.session, 'the viewer wrote a sessionStorage key on a plain visit').toEqual([])
    expect(stored.cookie, 'the viewer set a cookie').toBe('')
    expect(
      (await context.cookies()).map((c) => c.name),
      'a cookie was set on the browsing context',
    ).toEqual([])
  })
})

/* ══ FA-Q-03 — the custom cursor ════════════════════════════════════════════ */

/**
 * With `navigator.webdriver` lifted and real mouse moves: dot 6 px, ring 34 px,
 * both in the same accent colour, `has-custom-cursor` on `<html>` and
 * `cursor: none` on `html` and `body` — identical on both surfaces.
 *
 * ⚠️ `has-custom-cursor` IS APPLIED ONLY ONCE THE REPLACEMENT IS DRAWN, and that
 * ordering is the guarded property. The class sets `cursor: none` on the root and
 * on every link, button and tab; it used to be added on MOUNT, while the dot and
 * ring stayed at `opacity: 0` until the first `mousemove`. Between those two
 * moments the real cursor was hidden and the replacement was invisible: no cursor
 * at all. That window is not theoretical — `startPolish()` runs while the model
 * downloads, which is exactly when a visitor has parked the pointer and is
 * waiting. It was reported as "the cursor seems broken on the buttons".
 *
 * So the sequence is asserted, not just the end state: no class before the first
 * move, class and a visible dot after it.
 *
 * `motion-and-layout.spec.ts` covers the ring's POSITION over a button, which is
 * a different defect (transform composition) and is measured on a synthetic
 * element. This is the real component, mounted by the real app.
 */
test.describe('the custom cursor mounts as documented (FA-Q-03)', () => {
  test('it hides the real pointer only once it has drawn a replacement', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'the cursor never mounts on a coarse pointer, by design')

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.addInitScript(asAHuman)
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    /*
     * ⚠️ WAIT FOR THE COMPONENT BEFORE MOVING THE MOUSE. `startPolish()` imports
     * ./Cursor dynamically, so the `mousemove` listener does not exist for the
     * first frames of the page. A first draft moved the pointer immediately, the
     * moves landed before the listener was bound, no further move ever came, and
     * the test reported "the cursor never mounted" against a perfectly healthy
     * page — a false failure that would have been read as a false negative
     * control.
     */
    await page.locator('.cursor-dot').waitFor({ state: 'attached' })

    // Mounted but not yet drawn: the page must still own a normal cursor. The
    // class used to be added here, while the dot and ring were still at
    // `opacity: 0`, which is the "no cursor at all" window.
    expect(
      await page.evaluate(() => document.documentElement.classList.contains('has-custom-cursor')),
      'the real cursor was hidden before a replacement had been drawn — that is ' +
        'the "no cursor at all" window this ordering exists to close',
    ).toBe(false)

    // Over the heading, taken from the page: (640, 450) was the 3D model, where the dot and
    // ring now step aside for the browser's grab hand (polish F4, the test after this one).
    const heading = await page.getByRole('heading', { level: 1 }).boundingBox()
    const hx = (heading?.x ?? 0) + Math.min(40, (heading?.width ?? 80) / 2)
    const hy = (heading?.y ?? 0) + (heading?.height ?? 40) / 2
    await page.mouse.move(hx, hy)
    await page.mouse.move(hx + 6, hy + 2, { steps: 4 })

    await expect
      .poll(
        () => page.evaluate(() => document.documentElement.classList.contains('has-custom-cursor')),
        {
          message:
            'the custom cursor never mounted. Either the webdriver spoof stopped ' +
            'working — in which case this test measures nothing — or polish/index.ts ' +
            'stopped mounting it.',
          timeout: 10_000,
        },
      )
      .toBe(true)

    const measured = await page.evaluate(() => {
      const read = (selector: string) => {
        const el = document.querySelector(selector)
        if (!el) return null
        const box = el.getBoundingClientRect()
        const style = getComputedStyle(el)
        return {
          size: Math.round(box.width),
          // The dot is filled and the ring is stroked, so they carry the accent
          // on different properties.
          colour: selector.includes('dot') ? style.backgroundColor : style.borderTopColor,
          hidden: el.getAttribute('data-hidden'),
        }
      }
      return {
        dot: read('.cursor-dot'),
        ring: read('.cursor-ring'),
        rootCursor: getComputedStyle(document.documentElement).cursor,
        bodyCursor: getComputedStyle(document.body).cursor,
      }
    })

    expect(measured.dot, 'no .cursor-dot in the document').not.toBeNull()
    expect(measured.ring, 'no .cursor-ring in the document').not.toBeNull()

    expect(measured.rootCursor, 'the real cursor is still showing through on <html>').toBe('none')
    expect(measured.bodyCursor, 'the real cursor is still showing through on <body>').toBe('none')

    // Geometry and colour, as measured in the audit. The ring's INFLATED size is
    // pinned separately in motion-and-layout.spec.ts.
    expect(measured.dot?.size, 'the cursor dot is not 6px').toBe(6)
    expect(measured.ring?.size, 'the resting cursor ring is not 34px').toBe(34)
    expect(
      measured.ring?.colour,
      'the dot and the ring are drawn in different colours — they are one crosshair',
    ).toBe(measured.dot?.colour)

    // And it must actually be drawn: a mounted-but-hidden pair is the failure
    // state above wearing the right class.
    expect(measured.dot?.hidden, 'the dot is mounted but hidden').not.toBe('true')
  })

  /**
   * MO-06 — the third leg. The mount test above SKIPS on a coarse pointer rather
   * than asserting anything, and the automation-refusal test below only proves
   * the webdriver leg in isolation. Neither exercises `polish/index.ts:72`'s
   * `isCoarsePointer()` check with the OTHER two conditions satisfied (human,
   * motion allowed) — which is exactly the gap a planted fault removing that one
   * `||` clause would slip through undetected.
   */
  test('a coarse pointer refuses the cursor even as a human with motion allowed', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'this project is not a coarse-pointer device')

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.addInitScript(asAHuman)
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    // Same "the layer actually ran" proof the automation test uses, so an absent
    // cursor cannot be mistaken for a page that never executed the polish layer.
    await expect
      .poll(() => page.locator('[data-reveal].is-inview').count(), {
        message: 'the polish layer never ran, so the absence of a cursor proves nothing',
        timeout: 10_000,
      })
      .toBeGreaterThan(0)

    const state = await page.evaluate(() => ({
      dot: document.querySelectorAll('.cursor-dot').length,
      classed: document.documentElement.classList.contains('has-custom-cursor'),
    }))
    expect(state.dot, 'a cursor dot mounted on a coarse pointer').toBe(0)
    expect(state.classed, 'has-custom-cursor was applied on a coarse pointer').toBe(false)
  })

  /**
   * Visual audit, 17 Dec 2026 (theme D): 3 of 5 printouts of a garment page made after using the
   * mouse carried the ring on the sheet. The website's print rule hid it; the garment page had
   * none. The rule lives in packages/ui/src/base.css now, so both pages get it.
   */
  test('the dot and ring stay off paper after the mouse has moved', async ({ page, isMobile }) => {
    test.skip(isMobile, 'the cursor never mounts on a coarse pointer, by design')

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.addInitScript(asAHuman)
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/products/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.locator('.cursor-dot').waitFor({ state: 'attached' })

    const heading = await page.getByRole('heading', { level: 1 }).boundingBox()
    const hx = (heading?.x ?? 0) + Math.min(40, (heading?.width ?? 80) / 2)
    const hy = (heading?.y ?? 0) + (heading?.height ?? 40) / 2
    await page.mouse.move(hx, hy)
    await page.mouse.move(hx + 6, hy + 2, { steps: 4 })

    const shown = () =>
      page.evaluate(() =>
        ['.cursor-dot', '.cursor-ring'].map(
          (selector) => getComputedStyle(document.querySelector(selector) as Element).display,
        ),
      )
    // Drawn on screen first, or "hidden on paper" would be measuring a cursor that never mounted.
    await expect
      .poll(
        () => page.evaluate(() => document.documentElement.classList.contains('has-custom-cursor')),
        { message: 'the custom cursor never drew, so this would measure nothing', timeout: 10_000 },
      )
      .toBe(true)
    expect(await shown(), 'the dot and ring are not drawn on screen').toEqual(['block', 'block'])

    await page.emulateMedia({ media: 'print' })
    expect(await shown(), 'the cursor prints on the sheet').toEqual(['none', 'none'])
    await page.emulateMedia({ media: 'screen' })
  })
})

/* ══ FA-H-17 — rapid colourway switching settles correctly ══════════════════ */

/**
 * Tab 2 clicked, tab 4 clicked ~60 ms later: no stuck state, no double-fade, the
 * correct label. The unit half of this finding — that `.product-info__colour`
 * REMOUNTS, which is what restarts the entrance — is in
 * `src/components/ProductIdentity.test.tsx`, because jsdom is the only place the
 * key is observable. This is the settling half, in a real browser, where the URL,
 * the tablist state and the label all have to agree afterwards.
 */
test.describe('rapid colourway switching settles correctly (FA-H-17)', () => {
  test('two clicks 60ms apart leave the second one selected, everywhere', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    const tabs = page.locator('.colourway-tab')
    await expect(tabs).toHaveCount(5)

    /**
     * ⚠️ BOTH PRESSES ARE DISPATCHED IN THE PAGE, IN ONE TASK, and getting that
     * wrong made this test unable to fail — twice.
     *
     * Draft 1 used `tabs.nth(1).click()` / `waitForTimeout(60)` /
     * `tabs.nth(3).click()`. Playwright's click runs actionability checks and
     * re-resolves the locator after the first press re-renders the tablist, so
     * the gap was several hundred milliseconds — two ordinary clicks, not a rapid
     * switch.
     *
     * Draft 2 moved both into the page with a 60 ms timer, matching the audit's
     * wording. INSTRUMENTED: the two handler invocations were **1168 ms** apart.
     * The first swap blocks the main thread — `apps/viewer/CLAUDE.md` measured
     * 121–131 ms for the material rebinding alone — so a timer set for 60 ms does
     * not fire until long after the work it was meant to interrupt has finished.
     * A deliberate 300 ms "coalesce rapid taps" debounce in `onSelectColourway`
     * passed both drafts.
     *
     * One task is the honest model of the real thing: a visitor's second tap
     * arrives while the first swap still owns the thread, so the browser queues
     * it and delivers it immediately afterwards — exactly this interleaving. It
     * is also the tightest case, which is the one worth pinning.
     *
     * Re-queried on each press rather than held as handles: the tablist
     * re-renders in between.
     */
    await page.evaluate(() => {
      const press = (index: number) => {
        const tab = document.querySelectorAll<HTMLElement>('.colourway-tab')[index]
        tab?.click()
      }
      press(1)
      press(3)
    })

    // One selected tab, and it is the last one clicked.
    await expect(tabs.nth(3)).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('.colourway-tab[aria-selected="true"]')).toHaveCount(1)

    // The colour note settled on the same colourway rather than on the one that
    // was interrupted.
    await expect(page.locator('.product-info__colour').first()).toContainText(/LIME/i)

    // And the URL, which is what a reprinted QR tag would be based on.
    await expect(page).toHaveURL(/\/n001\/lime$/)

    // The interrupted tab is genuinely deselected, not merely outnumbered: a
    // count of one proves nothing about WHICH one if the second click had been
    // dropped and the first had stuck.
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'false')
  })
})

test.describe('keyboard scrolling survives a glide in progress (FA-F-10, mid-glide)', () => {
  test('End pressed while a wheel glide is running still reaches the bottom', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a phone has no mouse wheel')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.addInitScript(asAHuman)
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains('lenis')), {
        timeout: 10_000,
      })
      .toBe(true)
    // Let the stage decide (its no-3D notice changes the page's height, which would move the
    // bottom mid-measurement — e2e/stage.ts), then the preloader hand-off and first layout.
    await stageFallsBack(page)
    await page.waitForTimeout(1500)
    // Over the header, never the 3D stage, whose wheel skips the smooth layer (SC-08).
    const header = await page.locator('header.notch-shell').boundingBox()
    if (!header) throw new Error('no header to wheel over')
    await page.mouse.move(header.x + header.width / 2, header.y + header.height / 2)
    await page.mouse.wheel(0, 300)
    await page.waitForTimeout(120)
    expect(
      await page.evaluate(() => document.documentElement.classList.contains('lenis-smooth')),
      'no glide was running when End was pressed, so this case tests nothing',
    ).toBe(true)
    await page.keyboard.press('End')
    // Measured 2026-09-25 before the fix: 817px short, in Chromium and Firefox alike.
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Math.round(document.documentElement.scrollHeight - window.innerHeight - window.scrollY),
          ),
        { message: 'End pressed mid-glide was pulled back by the glide', timeout: 5_000 },
      )
      .toBeLessThanOrEqual(1)
    await page.waitForTimeout(1500)
    expect(
      await page.evaluate(() =>
        Math.round(document.documentElement.scrollHeight - window.innerHeight - window.scrollY),
      ),
      'the page reached the bottom and then the glide dragged it back',
    ).toBeLessThanOrEqual(1)
  })
})

test.describe('a wheel over the garment survives a glide in progress (theme B, 17 Dec 2026)', () => {
  /*
   * A plain wheel over the 3D stage is the browser's own scroll since 17 Dec 2026 (`Stage.tsx`
   * keeps it from model-viewer and from Lenis). Lenis ignores native scroll while it glides, so a
   * wheel that lands on the garment mid-glide (the garment slides under a resting pointer as
   * the page moves) was pulled back to the glide's end, as End was above.
   */
  test('the wheel over the garment adds to the page, not lost to the glide', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a phone has no mouse wheel')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.addInitScript(asAHuman)
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains('lenis')), {
        timeout: 10_000,
      })
      .toBe(true)
    await stageFallsBack(page)
    await page.waitForTimeout(1500)
    const header = await page.locator('header.notch-shell').boundingBox()
    if (!header) throw new Error('no header to wheel over')
    await page.mouse.move(header.x + header.width / 2, header.y + header.height / 2)
    await page.mouse.wheel(0, 300)
    await page.waitForTimeout(120)
    expect(
      await page.evaluate(() => document.documentElement.classList.contains('lenis-smooth')),
      'no glide was running when the garment was wheeled, so this case tests nothing',
    ).toBe(true)
    const canvas = await page.locator('.stage__canvas').boundingBox()
    if (!canvas) throw new Error('no .stage__canvas to wheel over')
    await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height * 0.8)
    await page.mouse.wheel(0, 600)
    await page.waitForTimeout(1500)
    // The glide's own end is 300px; the wheel on the garment must have added most of its 600.
    expect(
      await page.evaluate(() => Math.round(window.scrollY)),
      'the wheel over the garment was pulled back by the glide',
    ).toBeGreaterThan(600)
  })
})

/* ══ FA-F-12 — the smooth layer refuses a wheel event nobody rolled ══════════ */

/**
 * ⚠️ THIS ONE IS A FIX, NOT A CONFIRMATION — the only entry in this file that is.
 * FA-F-12 scored 7 and was true when it was written; `smooth-scroll.ts` gained a
 * `virtualScroll` predicate on 2026-09-07 and this pins it.
 *
 * ⚠️ AND IT IS UNTIDINESS, NOT A VULNERABILITY. Measured on the built app before
 * the fix, one page each, same synthetic event:
 *
 *     Lenis running   scrollY 0 → 1090
 *     Lenis absent    scrollY 0 →    0     (window.scrollTo(0, 500) → 500)
 *
 * Dispatching an untrusted event needs script execution in this origin, and the
 * third number is the point: such a script already has `window.scrollTo`. Nothing
 * is gained, and a document cannot dispatch events into another document, so there
 * is no cross-origin path either. What the predicate buys is that the decorative
 * scroll layer stops differing in behaviour from the platform underneath it.
 *
 * BOTH HALVES OR NEITHER. "The page did not scroll" is the trivial result on a page
 * where Lenis never started — which is every Playwright page by default, because
 * `polish/index.ts` refuses under automation. So Lenis is proven running first, and
 * a TRUSTED wheel is proven to still scroll afterwards. Without that second half
 * this test would pass just as happily against a smooth-scroll layer that had been
 * deleted.
 */
test.describe('a synthetic wheel event does not scroll the page (FA-F-12)', () => {
  test('the untrusted one is refused and the real one still works', async ({ page, isMobile }) => {
    test.skip(isMobile, 'wheel events are not how a phone scrolls; FA-F-09 covers touch')

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.addInitScript(asAHuman)
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    // POSITIVE CONTROL 1: Lenis is actually running. It adds `lenis` to <html> in
    // its constructor; without it every assertion below is about native scrolling.
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains('lenis')), {
        message:
          'Lenis never started, so this test measures the platform rather than the ' +
          'smooth-scroll layer and would pass with smooth-scroll.ts deleted. Check ' +
          'the webdriver spoof and the reduced-motion emulation.',
        timeout: 10_000,
      })
      .toBe(true)

    expect(
      await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
      'the page is not tall enough to scroll, so neither half of this means anything',
    ).toBeGreaterThan(400)

    // The synthetic event: deltaY 4000 moved the document 1090px before the fix.
    const afterSynthetic = await page.evaluate(async () => {
      window.scrollTo(0, 0)
      document.body.dispatchEvent(
        new WheelEvent('wheel', { deltaY: 4000, bubbles: true, cancelable: true }),
      )
      // Longer than --scroll-duration, so a slow glide cannot hide inside the wait.
      await new Promise((resolve) => setTimeout(resolve, 1500))
      /*
       * AND ten drawn frames after it. Lenis moves the page only inside its animation frames
       * (`autoRaf`), and a frame runs only before a repaint: CI's software WebKit can paint nothing
       * for seconds while the 3D engine starts (main run 43688095997, 15 Nov 2026: no frame from
       * 1.9 s to 5.1 s), and this test does not wait for the 3D. A glide accepted inside such a stall
       * has not moved the page when the timer ends, so a predicate that let the untrusted wheel
       * through would read 0 and pass. The frames give a glide its chance to show, whatever the timer.
       */
      await new Promise((resolve) => {
        let frames = 0
        const next = () => (++frames >= 10 ? resolve(null) : requestAnimationFrame(next))
        requestAnimationFrame(next)
      })
      return Math.round(window.scrollY)
    })
    expect(
      afterSynthetic,
      'an untrusted wheel event scrolled the page. The browser ignores these and the ' +
        'smooth layer must not differ — see the virtualScroll predicate in ' +
        'src/polish/smooth-scroll.ts and audit FA-F-12.',
    ).toBe(0)

    /**
     * POSITIVE CONTROL 2: a REAL wheel still scrolls. Playwright's `mouse.wheel` is
     * driver-injected, so `isTrusted` is true — which is exactly the distinction the
     * predicate draws, and without this half the test passes against a smooth-scroll
     * layer that rejects everything.
     *
     * ⚠️ THE POINTER MUST NOT BE OVER THE GARMENT, and a first draft put it there.
     * `(640, 450)` on a 1280x900 screen is inside `.stage__canvas`, which carries
     * `data-lenis-prevent` so that model-viewer kept scroll-to-zoom (since 17 Dec 2026
     * `data-lenis-prevent-wheel`, and a plain wheel there scrolls natively, which is not
     * the smooth layer this measures). Instrumented then:
     * the event arrived `isTrusted: true` on `target: "stage__model"` with
     * `defaultPrevented: true`, the page did not move, and the assertion read that
     * as "the fix broke scrolling" against a working fix. The point is therefore
     * TAKEN FROM THE PAGE and proven to be outside the prevent region, rather than
     * typed as a coordinate that a layout change can quietly move onto the stage.
     */
    const point = await page.evaluate(() => {
      const aside =
        document.querySelector('.product-info__statement') ?? document.querySelector('h1')
      if (!aside) return null
      const box = aside.getBoundingClientRect()
      const x = Math.round(box.left + box.width / 2)
      const y = Math.round(box.top + box.height / 2)
      const under = document.elementFromPoint(x, y)
      return {
        x,
        y,
        prevented: !!under?.closest('[data-lenis-prevent], [data-lenis-prevent-wheel]'),
      }
    })
    expect(point, 'no element to aim the wheel at').not.toBeNull()
    expect(
      (point as { prevented: boolean }).prevented,
      'the chosen wheel point is inside [data-lenis-prevent], which the smooth layer ' +
        'leaves to the browser by design — pick a point off the garment',
    ).toBe(false)

    await page.mouse.move((point as { x: number }).x, (point as { y: number }).y)
    await page.mouse.wheel(0, 800)
    await expect
      .poll(() => page.evaluate(() => Math.round(window.scrollY)), {
        message:
          'a real wheel event no longer scrolls the page — the FA-F-12 predicate is ' +
          'rejecting trusted input, which breaks scrolling for every visitor',
        timeout: 5_000,
      })
      .toBeGreaterThan(100)
  })
})

/* ══ FA-H-13 / FA-R-11 — the cursor's honest default under automation ═══════ */

/**
 * ⚠️ FA-H-13 AND FA-R-11 ARE ONE PROPERTY, and this is one guard for both. The
 * audit lists them separately — FA-H-13 under "Motion & feel", FA-R-11 under
 * "Craft details" with "(honest default recorded)" — but they name the same
 * behaviour: `Cursor` refuses to mount when `navigator.webdriver` is set. Writing
 * two tests would double the runtime and halve the chance that both stay true.
 *
 * ⚠️ WHY IT IS WORTH A TEST AT ALL, given the refusal is what makes the cursor
 * invisible to every tool: BECAUSE it is. `apps/viewer/CLAUDE.md` records four
 * defects that shipped in this component at once — including a ring that flew
 * 1.53x away from the pointer — and the reason all four survived is that no test
 * and no browser agent ever rendered it. The refusal is the right default and it
 * is also the thing that hid the bugs, so it is worth pinning that it is a
 * DELIBERATE refusal and not an accident of the gate order.
 *
 * The default is asserted first, from a page with NO spoof — which is what a
 * crawler, a screenshot service and every other automated visitor gets.
 * FA-Q-03 above covers what happens once the flag is lifted; the second half here
 * is only the positive control that proves this page could have had a cursor.
 */
test.describe('the custom cursor refuses to mount under automation (FA-H-13, FA-R-11)', () => {
  test('no cursor by default, and one the moment the flag is lifted', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a coarse pointer refuses for a second reason; this is about webdriver')

    // ── The honest default. No addInitScript: navigator.webdriver is true. ──
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    // The polish layer has to have RUN, or "no cursor" is just "nothing happened
    // yet". `startPolish()` calls startReveals() unconditionally, so `.is-inview`
    // arriving is the proof that the module executed and reached the cursor gate.
    await expect
      .poll(() => page.locator('[data-reveal].is-inview').count(), {
        message:
          'the polish layer never ran, so the absence of a cursor below proves ' +
          'nothing about the automation gate',
        timeout: 10_000,
      })
      .toBeGreaterThan(0)

    const defaultState = await page.evaluate(() => ({
      webdriver: navigator.webdriver,
      dot: document.querySelectorAll('.cursor-dot').length,
      ring: document.querySelectorAll('.cursor-ring').length,
      classed: document.documentElement.classList.contains('has-custom-cursor'),
      rootCursor: getComputedStyle(document.documentElement).cursor,
    }))

    expect(
      defaultState.webdriver,
      'Playwright is not reporting navigator.webdriver, so there is no automation to refuse',
    ).toBe(true)
    expect(defaultState.dot, 'a cursor dot mounted under automation').toBe(0)
    expect(defaultState.ring, 'a cursor ring mounted under automation').toBe(0)
    expect(
      defaultState.classed,
      'has-custom-cursor was applied under automation — that rule sets `cursor: none` ' +
        'on the root and on every link, button and tab, so an automated visitor would ' +
        'have no pointer at all and no replacement drawn',
    ).toBe(false)
    expect(defaultState.rootCursor, 'the real pointer was suppressed under automation').not.toBe(
      'none',
    )

    // ── POSITIVE CONTROL: this page CAN have a cursor. Without it the four
    // assertions above are satisfied by a page where the cursor was deleted,
    // where the polish chunk 404s, or where the fine-pointer gate is broken. ──
    const human = await page.context().newPage()
    await human.emulateMedia({ reducedMotion: 'no-preference' })
    await human.addInitScript(asAHuman)
    await human.setViewportSize({ width: 1280, height: 900 })
    await human.goto('/n001/wine')
    await expect(human.getByRole('heading', { level: 1 })).toBeVisible()
    await human.locator('.cursor-dot').waitFor({ state: 'attached', timeout: 10_000 })
    expect(
      await human.evaluate(() => document.querySelectorAll('.cursor-ring').length),
      'lifting the automation flag did not produce a cursor either, so the refusal ' +
        'above is not a refusal — it is a cursor that no longer works at all',
    ).toBe(1)
    await human.close()
  })
})

/* ══ FA-C-54 — the tracking and leading curves are correct by class ═════════ */

/**
 * The claim is a RELATIONSHIP, so it is asserted as one. The absolute values are
 * already pinned by `src/styles/tokens.test.ts` — the `--tracking-*` scale, the
 * `--text-*` scale, and the rule that no stylesheet may write either as a literal.
 * What nothing checked is that those numbers still form the curve
 * `docs/DESIGN.md` §3 describes: "Large display type wants tighter tracking and
 * small type wants looser; that relationship is what optical sizing IS."
 *
 * ⚠️ THE CURVE IS BY RENDERED SIZE, NOT BY CLASS NAME, and writing it the other
 * way round produced a test that failed against correct code. Measured on
 * `/n001/wine`, 2026-09-07:
 *
 *              360px viewport            1440px viewport
 *   hero       34.0px  -0.0169em         34.2px  -0.0200em
 *   section    26.0px  -0.0138em         46.0px  -0.0300em
 *
 * At 1440 the hero is SMALLER than the section, because `.product-info--aside
 * .display--hero` re-sizes the product name in `cqi` for the 360px column it
 * moves into and re-tracks it with `--tracking-wordmark` — deliberately, with the
 * reasoning in `page.css`. A guard asserting "hero is bigger and tighter than
 * section" therefore fails on a page that is right. What holds at both widths, and
 * is the actual design rule, is that the LARGER rendered size is tracked tighter,
 * whichever class produced it.
 *
 * ⚠️ IN EM, NOT PX. `letter-spacing` computes to px and these sizes differ by up
 * to 1.8x, so the larger element is the more negative in px even when the tracking
 * has been flattened to ONE em value across the register — which is exactly the
 * flat `-0.02em` that DESIGN.md records replacing on 2026-08-15. Dividing by the
 * computed font-size is what makes this able to fail. Equal em values fail: the
 * comparison is strict.
 */
test.describe('the tracking and leading curves are correct by class (FA-C-54)', () => {
  const WIDTHS = [360, 1440] as const
  /** Two rendered sizes closer than this are one size for the purposes of the curve. */
  const SAME_SIZE_PX = 0.5

  type Metric = { label: string; size: number; trackingEm: number; leadingRatio: number }

  test('tracking tightens as display type grows, and display leads tighter than body', async ({
    page,
  }) => {
    // `reduce` so no `[data-reveal]` carrier is mid-transition. Opacity does not
    // change computed type metrics, but a settled page is one less variable.
    await page.emulateMedia({ reducedMotion: 'reduce' })

    const read = async (width: number) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/n001/wine')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      return page.evaluate(() => {
        const metric = (el: Element, label: string) => {
          const style = getComputedStyle(el)
          const size = Number.parseFloat(style.fontSize)
          const spacing =
            style.letterSpacing === 'normal' ? 0 : Number.parseFloat(style.letterSpacing)
          const leading =
            style.lineHeight === 'normal' ? Number.NaN : Number.parseFloat(style.lineHeight)
          return { label, size, trackingEm: spacing / size, leadingRatio: leading / size }
        }
        const display = [...document.querySelectorAll('.display')].map((el, index) =>
          metric(el, `${el.className}[${index}]`),
        )
        const bodyEl =
          document.querySelector('.product-info__statement') ??
          document.querySelector('.product-info__desc') ??
          document.body
        return { display, body: metric(bodyEl, bodyEl.className || 'body') }
      })
    }

    for (const width of WIDTHS) {
      const { display, body } = await read(width)

      // Positive control. One display element on the page makes every pairwise
      // claim below vacuous, and two at the same size makes the curve unobservable.
      expect(display.length, `fewer than two .display elements at ${width}px`).toBeGreaterThan(1)
      const distinctSizes = new Set(display.map((m: Metric) => Math.round(m.size * 2)))
      expect(
        distinctSizes.size,
        `every .display element renders at the same size at ${width}px (${display
          .map((m: Metric) => `${m.label} ${m.size}px`)
          .join(', ')}), so there is no optical range for the tracking to follow`,
      ).toBeGreaterThan(1)

      for (const m of display as Metric[]) {
        expect(
          m.trackingEm,
          `${m.label} is tracked at ${m.trackingEm.toFixed(4)}em at ${width}px. Display ` +
            'type here is set at font-stretch 122%, which narrows the counters, so it ' +
            'is tracked negative at every size — see docs/DESIGN.md §3.',
        ).toBeLessThan(0)
        expect(
          m.leadingRatio,
          `${m.label} leads at ${m.leadingRatio.toFixed(3)} of its size at ${width}px; ` +
            'the display face is set at 0.92 so the caps stack as a block',
        ).toBeLessThan(1)
        expect(
          m.leadingRatio,
          `${m.label} leads no tighter than the body copy at ${width}px — large type ` +
            'needs less air between its lines, not the same amount',
        ).toBeLessThan(body.leadingRatio)
      }

      // THE CURVE: every pair of genuinely different sizes, larger tracked tighter.
      for (const a of display as Metric[]) {
        for (const b of display as Metric[]) {
          if (a.size - b.size <= SAME_SIZE_PX) continue
          expect(
            a.trackingEm,
            `at ${width}px, ${a.label} renders at ${a.size}px tracked ` +
              `${a.trackingEm.toFixed(4)}em while ${b.label} renders at ${b.size}px tracked ` +
              `${b.trackingEm.toFixed(4)}em. The larger optical size must be tracked ` +
              'TIGHTER; equal values are one tracking doing two jobs across the range, ' +
              'which is the flat -0.02em docs/DESIGN.md §3 records replacing on ' +
              '2026-08-15. See audit FA-C-54.',
          ).toBeLessThan(b.trackingEm)
        }
      }

      // The body register: 17px / 1.55, which is what the 60ch measure is set for.
      expect(
        body.leadingRatio,
        `body copy leads at ${body.leadingRatio.toFixed(3)} of its size at ${width}px, ` +
          'against the 1.55 docs/DESIGN.md §3 sets',
      ).toBeCloseTo(1.55, 2)
      expect(
        body.trackingEm,
        'body copy carries tracking. It is set at 0 on purpose — tracked lowercase ' +
          'text at a 60ch measure reads as spaced-out, not as refined.',
      ).toBeCloseTo(0, 3)
    }

    /**
     * The optical curve ACROSS widths, on the one class that is viewport-clamped at
     * both: `.display--section` is `clamp(26px, 4vw, 46px)` with
     * `--tracking-display-sm`. `.display--hero` cannot be used here — above 1100px
     * it moves into the aside and takes that block's `cqi` sizing instead.
     */
    const sectionAt = async (width: number) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/n001/wine')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      return page.evaluate(() => {
        const el = document.querySelector('.display--section')
        if (!el) return null
        const style = getComputedStyle(el)
        const size = Number.parseFloat(style.fontSize)
        return { size, trackingEm: Number.parseFloat(style.letterSpacing) / size }
      })
    }
    const narrow = await sectionAt(360)
    const wide = await sectionAt(1440)
    expect(narrow, 'no .display--section at 360px').not.toBeNull()
    expect(wide, 'no .display--section at 1440px').not.toBeNull()
    if (!narrow || !wide) return

    expect(
      wide.size,
      'the section heading does not grow between 360px and 1440px, so its clamp has ' +
        'been flattened and the curve below cannot be observed',
    ).toBeGreaterThan(narrow.size)
    expect(
      wide.trackingEm,
      `.display--section is tracked at ${narrow.trackingEm.toFixed(4)}em at 360px and ` +
        `${wide.trackingEm.toFixed(4)}em at 1440px. It must TIGHTEN as it grows — that ` +
        'is what --tracking-display-sm being a clamp against vw is for.',
    ).toBeLessThan(narrow.trackingEm)
  })
})

/* ══ CO-12 — every colour swatch keeps a 3:1 ring against its tab ═══════════ */

/**
 * Measured live 2026-09-17 with `scripts/contrast-rules.mjs` on all 400 swatches (80 pages x
 * 5, both themes): the ring `color-mix(in srgb, var(--ink) 22%, transparent)` left 180 of 320
 * unselected swatches under 3:1 in light and 88 in dark. It was a THEME-FLAT ink tone, so a
 * pale swatch vanished into the light page and a dark one into the dark page.
 * `--line-control` flips with the theme: 0 of 320 under 3:1, worst 3.39 light and 4.94 dark.
 * On the dots (VA-32, 2026-10-02) the chosen swatch sits on the page like the other four, so
 * `--line-control` serves all five. Beside the garment on a laptop (polish D8, 2026-10-04) each
 * dot has its name under it and nothing is filled: the chosen dot gets an outer ring (a shadow,
 * graded by AC-16 below) and keeps this border, so `--line-control` serves all five there too.
 * (VA-32's list, which inverted the chosen row's fill, is gone with D8.) Both layouts are graded.
 *
 * ⚠️ ONLY THE OUTER PAIR IS GRADED, ON PURPOSE. For a border, `measureContrastInPage` returns
 * the ring against the swatch's OWN fill (`pairs[0]`) and against what the swatch sits on
 * (`pairs[1]`). A 1px ring inside a coloured disc cannot contrast with every fill at once —
 * 400 of 400 were under 3:1 on that pair before AND after the fix — and it does not need to:
 * its job is to separate the swatch from the tab. `worstRatio` over both pairs would fail
 * every swatch forever and prove nothing.
 *
 * The fixture carries a near-white swatch (butter) and a near-black one (black), which is what
 * lets the light and the dark half fail at all; FA-T-10 above guards the first.
 */
test.describe('every colour swatch keeps a 3:1 ring against its tab (CO-12)', () => {
  for (const [scheme, layout, width, height] of [
    ['light', 'dots', 1024, 768],
    ['dark', 'dots', 1024, 768],
    ['light', 'names', 1440, 900],
    ['dark', 'names', 1440, 900],
  ] as const) {
    test(`${scheme}, ${layout}: all five rings, the selected one included`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      // Navigate BEFORE emulating — Firefox drops emulation set on about:blank (measured
      // 2026-09-07, apps/cms/e2e/legibility.spec.ts) — then again so it applies.
      await page.goto('/n001/wine')
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await page.goto('/n001/wine')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

      const state = await page.evaluate(() => ({
        reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
        listed: (document.querySelector('.colourway-tab__label')?.getClientRects().length ?? 0) > 0,
        ground: getComputedStyle(document.body).backgroundColor,
        selected: [...document.querySelectorAll('.colourway-tab__swatch')]
          .filter((element) => element.getClientRects().length > 0)
          .map(
            (element) =>
              element.closest('.colourway-tab')?.getAttribute('aria-selected') === 'true',
          ),
      }))
      // The controls. An un-revealed rail is opacity 0 and grades 1:1 whatever the ring is,
      // and a scheme that never applied would grade the other theme twice.
      expect(state.reduced, 'reduced motion never reached the page').toBe(true)
      expect(state.listed, `this is not the ${layout}`).toBe(layout === 'names')
      const groundLuminance = relativeLuminance(parseCssColour(state.ground).rgb)
      if (scheme === 'dark') {
        expect(groundLuminance, `the page ground is ${state.ground}, not dark`).toBeLessThan(0.2)
      } else {
        expect(groundLuminance, `the page ground is ${state.ground}, not light`).toBeGreaterThan(
          0.5,
        )
      }

      const rows = await page.evaluate(measureContrastInPage, {
        selector: '.colourway-tab__swatch',
        part: 'border' as const,
      })
      expect(rows, 'the fixture no longer draws five swatches').toHaveLength(5)
      expect(state.selected.filter(Boolean), 'exactly one tab should be selected').toHaveLength(1)

      const failing = rows.flatMap((row, index) => {
        const outer = row.pairs[1]
        if (!outer) return [`swatch ${index + 1}: no outer pair was measured`]
        const ratio = worstRatio({ label: row.label, pairs: [outer] })
        if (ratio >= 3) return []
        const which = state.selected[index] ? 'selected' : 'unselected'
        return [
          `${which} swatch ${index + 1}: ring ${toHex(outer[0])} on ${toHex(outer[1])} is ${ratio.toFixed(2)}:1`,
        ]
      })
      expect(
        failing,
        `${scheme}: a swatch ring under 3:1 lets the colour vanish into its tab (WCAG 1.4.11). ` +
          'Rings use --line-control. See .colourway-tab__swatch in apps/viewer/src/styles/page.css.',
      ).toEqual([])
    })
  }
})

/**
 * AC-08 — the colourway rail is a real tablist, and the two ARIA states arrive
 * together. `ColourwayTabs.tsx:130-158` already implements the arrow-key roving
 * tabindex (Right/Left/Up/Down/Home/End) — unit-proven in `ColourwayTabs.test.tsx`
 * ("moves focus with Right/Left and wraps at both ends" and its four siblings);
 * PROVE ONLY there, not rebuilt as an e2e test. This is the one new e2e assertion:
 * `role="tablist"` and `aria-selected` must both be present, not just one — a tab
 * with `role="tab"` but no `aria-selected` anywhere would be valid-looking ARIA
 * that tells a screen reader nothing about which colourway is active.
 */
test.describe('the colourway rail is a real tablist with a selected state (AC-08)', () => {
  test('role="tablist"/"tab" and aria-selected are both present together', async ({ page }) => {
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    const structure = await page.evaluate(() => {
      const tablist = document.querySelector('[role="tablist"]')
      const tabs = [...document.querySelectorAll('[role="tab"]')]
      return {
        hasTablist: Boolean(tablist),
        tabCount: tabs.length,
        withAriaSelected: tabs.filter((t) => t.hasAttribute('aria-selected')).length,
      }
    })
    expect(structure.hasTablist, 'no [role="tablist"] on the page').toBe(true)
    expect(structure.tabCount, 'no [role="tab"] elements on the page').toBeGreaterThan(0)
    expect(
      structure.withAriaSelected,
      'a tab role exists without aria-selected — the tablist role alone tells a ' +
        'screen reader nothing about which colourway is active',
    ).toBe(structure.tabCount)
  })
})

/**
 * VA-61 — after arrowing through the colours, Tab LEAVES the list (APG tabs pattern: "Tab: moves
 * focus to the next element in the tab sequence outside the tablist"). Measured 2026-10-02 in all
 * three engines before the fix: arrowed from Black, the last tab and the chosen one, round to
 * Wine, the one tab stop stayed on Black, so Tab landed on Black, still inside the list. The unit
 * test pins the tabindex that decides it; only a real browser moves focus on a real Tab.
 */
test.describe('Tab leaves the colour list from the tab the visitor arrowed to (VA-61)', () => {
  test('arrowed from the last colour round to the first, Tab lands outside the list', async ({
    page,
    browserName,
  }) => {
    await page.goto('/n001/black')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const black = page.getByRole('tab', { name: 'Black' })
    await expect(black, 'the fixture no longer opens on Black').toHaveAttribute(
      'aria-selected',
      'true',
    )
    await black.focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('tab', { name: 'Wine' })).toBeFocused()
    // WebKit skips buttons on a plain Tab; Option-Tab walks them (a11y.spec.ts, AC-05).
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
    const landed = await page.evaluate(() => {
      const el = document.activeElement
      return {
        role: el?.getAttribute('role') ?? el?.tagName ?? '',
        inList: Boolean(el?.closest('[role="tablist"]')),
      }
    })
    expect(landed.inList, `Tab stayed in the colour list, on a ${landed.role}`).toBe(false)
  })
})

/**
 * AC-16 — the chosen colourway is never shown by colour alone: `aria-selected="true"` carries
 * the state for assistive technology, AND the chosen control differs by more than a hue. On the
 * dots (VA-32, 2026-10-02) that is a ring only the chosen dot wears: every other dot's border is
 * transparent, so a ring APPEARS rather than changing colour. Beside the garment on a laptop
 * (polish D8, 2026-10-04), with each name under its dot, it is a 4px ring round the chosen dot's
 * swatch, drawn as a shadow in the text colour, which no other dot wears. This is a REDUNDANCY
 * check (both signals agree), separate from CO-12's ring-contrast grade above.
 */
test.describe('the selected colourway tab is never colour-only (AC-16)', () => {
  for (const { width, height, layout } of [
    { width: 390, height: 844, layout: 'dots' },
    { width: 1440, height: 900, layout: 'names' },
  ] as const) {
    test(`${layout}: aria-selected agrees with a cue that is more than a hue, on exactly one tab`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/n001/wine')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      // The ring fades in (`transition: box-shadow`, polish D8), and Firefox read the shadow before
      // the fade's first frame: no ring at all, 1 run in 5 (measured 2026-10-05). The D8 test in
      // motion-and-layout.spec.ts met the same race; as there, read the settled dots.
      await expect
        .poll(
          () =>
            page.evaluate(() =>
              [...document.querySelectorAll('.colourway-tab')].every(
                (tab) => tab.getAnimations({ subtree: true }).length === 0,
              ),
            ),
          { message: 'the colourway dots never settled' },
        )
        .toBe(true)

      const { ground, tabs } = await page.evaluate(() => ({
        ground: getComputedStyle(document.body).backgroundColor,
        tabs: [...document.querySelectorAll('.colourway-tab')].map((el) => {
          const style = getComputedStyle(el)
          // The swatch's shadows, split at the commas BETWEEN shadows (not those inside rgb()),
          // and the colour of the one with a 4px spread: the chosen dot's ring (D8). Engines
          // write a shadow's colour first (Chromium) or last (Firefox), so both are read.
          const swatch = el.querySelector('.colourway-tab__swatch')
          const shadows = swatch ? getComputedStyle(swatch).boxShadow.split(/,(?![^(]*\))/) : []
          const ring = shadows.find((shadow) => /0px 0px 0px 4px/.test(shadow))
          return {
            selected: el.getAttribute('aria-selected') === 'true',
            listed: (el.querySelector('.colourway-tab__label')?.getClientRects().length ?? 0) > 0,
            borderWidth: Number.parseFloat(style.borderTopWidth),
            borderStyle: style.borderTopStyle,
            borderColour: style.borderTopColor,
            ringColour: ring?.match(/rgba?\([^)]*\)/)?.[0] ?? null,
          }
        }),
      }))
      expect(tabs.length, 'no colourway tabs found').toBeGreaterThan(1)
      expect(
        tabs.map((t) => t.listed),
        `this is not the ${layout}`,
      ).toEqual(tabs.map(() => layout === 'names'))

      const selectedTabs = tabs.filter((t) => t.selected)
      expect(selectedTabs, 'exactly one tab should carry aria-selected="true"').toHaveLength(1)
      const chosen = selectedTabs[0] as (typeof tabs)[number]
      const others = tabs.filter((t) => !t.selected)

      if (layout === 'dots') {
        const ring = (t: (typeof tabs)[number]) =>
          t.borderStyle !== 'none' &&
          t.borderWidth >= 1 &&
          parseCssColour(t.borderColour).alpha > 0.5
        expect(ring(chosen), `the chosen dot wears no ring (${chosen.borderColour})`).toBe(true)
        expect(
          others.filter(ring).map((t) => t.borderColour),
          'an unchosen dot wears a ring too, so the ring no longer tells them apart',
        ).toEqual([])
      } else {
        expect(chosen.ringColour, 'the chosen dot wears no ring').not.toBeNull()
        expect(
          contrastOf(chosen.ringColour as string, ground),
          `the chosen dot's ring (${chosen.ringColour}) barely differs from the page (${ground}): ` +
            'aria-selected would be the ONLY signal of which colourway is active',
        ).toBeGreaterThanOrEqual(3)
        expect(
          others.filter((t) => t.ringColour !== null).map((t) => t.ringColour),
          'an unchosen dot wears the ring too, so the ring no longer tells them apart',
        ).toEqual([])
      }
    })
  }
})

/**
 * MO-14 — FRONT/BACK/SIDE each move the camera and settle. The drag-release half of
 * MO-14 is already proven in `camera-settle.spec.ts` -> "a released drag comes to rest,
 * and the tail is measured" — PROVE ONLY there, not rebuilt here. This is the missing
 * half: no existing test presses a camera preset button at all.
 *
 * ⚠️ READS `getCameraOrbit()`, NEVER THE PROPERTY OR ATTRIBUTE. Per
 * `apps/viewer/CLAUDE.md`'s camera-move trap: only the live method call reflects where
 * the camera actually IS while a damper or transition is still running.
 */
test.describe('FRONT/BACK/SIDE each move the camera and settle (MO-14)', () => {
  test('each preset changes the orbit and stabilises within the settle budget', async ({
    page,
    browserName,
  }) => {
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    const fallback = await stageFallsBack(page)
    test.skip(
      fallback,
      `${browserName}: no WebGL here, the stage is in poster fallback — no camera buttons to press`,
    )

    await page.waitForFunction(
      () => {
        const mv = document.querySelector('model-viewer') as (Element & { loaded?: boolean }) | null
        return Boolean(mv?.loaded)
      },
      undefined,
      { timeout: 40000 },
    )

    const readOrbit = () =>
      page.evaluate(() => {
        const mv = document.querySelector('model-viewer') as Element & {
          getCameraOrbit?: () => { theta: number; phi: number; radius: number }
        }
        return mv.getCameraOrbit?.() ?? null
      })

    // Count still frames INSIDE requestAnimationFrame, i.e. only frames the browser drew.
    //
    // ⚠️ NOT "two equal reads 50ms apart", which is what this was until 2026-09-25 and
    // what failed main's WebKit twice after #51 ('side: the camera did not turn to the
    // preset', delta 0.197 and 0.182). Two reads with NO FRAME BETWEEN THEM are equal
    // because nothing was drawn, not because the camera stopped. CI's WebKit renders in
    // software, so a frame can take longer than 50ms. Reproduced by delaying every frame
    // 60ms with the page idle: the old helper called BACK settled at θ 3.046 (final
    // 3.142) and SIDE at θ 2.490 (final 1.571). A BACK "settled" halfway round leaves SIDE
    // (90°) starting ~101°, only ~0.19 rad from its goal, which is the CI number. A frame
    // that never arrives cannot count as still here. Six frames, as in camera-settle.spec.ts:
    // a damper can pass through one near-zero step on its way down.
    await page.evaluate(() => {
      const w = window as Window & { __mo14Quiet?: number }
      const mv = document.querySelector('model-viewer') as Element & {
        getCameraOrbit?: () => { theta: number; phi: number }
      }
      let last = mv.getCameraOrbit?.()
      w.__mo14Quiet = 0
      const tick = () => {
        const now = mv.getCameraOrbit?.()
        if (now && last) {
          const still =
            Math.abs(now.theta - last.theta) < 0.0001 && Math.abs(now.phi - last.phi) < 0.0001
          w.__mo14Quiet = still ? (w.__mo14Quiet ?? 0) + 1 : 0
        }
        last = now
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })

    const settle = async () => {
      // Called only after the move has STARTED (the poll below), so every quiet frame it
      // counts comes after motion: the counter resets to 0 on any frame that moves.
      await expect
        .poll(
          () => page.evaluate(() => (window as Window & { __mo14Quiet?: number }).__mo14Quiet ?? 0),
          { message: 'camera never settled within 3s', timeout: 3_000, intervals: [50] },
        )
        .toBeGreaterThanOrEqual(6)
      return readOrbit()
    }

    for (const view of ['front', 'back', 'side'] as const) {
      const before = await readOrbit()
      await page.getByRole('button', { name: new RegExp(`^${view}$`, 'i') }).click()
      // WAIT FOR THE MOVE TO START before waiting for it to settle. Measured 2026-09-25:
      // settle() takes two equal reads 50ms apart as "settled", and on a slower engine the
      // camera had not STARTED moving yet, so it returned the pre-click orbit ('back: the
      // camera orbit did not change at all', flaky on CI's WebKit). With the click delayed
      // 300ms on purpose, the old order failed every run. FRONT is already active at load,
      // so it is a legitimate no-op and has nothing to wait for.
      if (view !== 'front' && before) {
        await expect
          .poll(
            async () => {
              const now = await readOrbit()
              return now ? Math.abs(now.theta - before.theta) + Math.abs(now.phi - before.phi) : 0
            },
            { message: `${view}: the camera never moved to the preset`, timeout: 5_000 },
          )
          // 0.5 rad, not "any change": the idle interaction cue (CUE_SWEEP_DEGREES, 14°,
          // ~0.24 rad) moves the camera by itself, and with the preset buttons planted dead
          // it satisfied a 0.001 threshold (2026-09-25). BACK and SIDE turn 90-180°.
          .toBeGreaterThan(0.5)
      }
      const after = await settle()
      expect(after, `${view}: getCameraOrbit() returned null after settling`).not.toBeNull()
      if (before && after) {
        const delta = Math.abs(after.theta - before.theta) + Math.abs(after.phi - before.phi)
        // FRONT while already on FRONT is a legitimate no-op; only assert movement when
        // the preset is not the one already active (first iteration is 'front' from
        // load, so this correctly allows that single case to move zero).
        if (view !== 'front') {
          expect(delta, `${view}: the camera did not turn to the preset`).toBeGreaterThan(0.5)
        }
      }
      await expect(
        page.getByRole('button', { name: new RegExp(`^${view}$`, 'i') }),
      ).toHaveAttribute('aria-pressed', 'true')
    }
  })
})

/**
 * AC-14 — an arrow key rotates the garment. There is no app-level keyboard handler for
 * this (confirmed by reading Stage.tsx: no `ArrowLeft`/`ArrowRight` case anywhere) — it
 * is `<model-viewer camera-controls="">`'s OWN built-in keyboard support, reachable once
 * the element has focus. So the mechanism under test, and the planted fault below, is
 * that attribute, not an app key handler.
 *
 * ⚠️ ADAPTED FROM THE PLAN'S "12 deep-pass product pages": this e2e fixture serves only
 * n001 (5 colourways) and n002 (no GLB, so no camera at all) — there is no 12-page set
 * reachable in CI. This sweeps all 5 of n001's colourways, the full set this harness can
 * reach, rather than inventing pages that do not exist here. r-xmp's single unresolved
 * press (SPEC-100 §4.4) is a live-site page not in this fixture either way, so it was
 * never reachable from CI regardless of this adaptation.
 *
 * ⚠️ `page.keyboard.press` dispatches TRUSTED input (via CDP), unlike
 * `dispatchEvent(new KeyboardEvent(...))` — the same trusted-input requirement
 * `apps/viewer/CLAUDE.md` documents for pointer/wheel gestures applies to keyboard too.
 */
test.describe('an arrow key rotates the garment, on every colourway this fixture serves (AC-14)', () => {
  for (const slug of ['wine', 'blush', 'butter', 'lime', 'black']) {
    test(`${slug}: ArrowLeft moves the camera`, async ({ page, browserName }) => {
      await page.goto(`/n001/${slug}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

      const fallback = await stageFallsBack(page)
      test.skip(
        fallback,
        `${browserName}: no WebGL here, the stage is in poster fallback — no camera to rotate`,
      )

      await page.waitForFunction(
        () => {
          const mv = document.querySelector('model-viewer') as
            | (Element & { loaded?: boolean })
            | null
          return Boolean(mv?.loaded)
        },
        undefined,
        { timeout: 40000 },
      )

      const readOrbit = () =>
        page.evaluate(() => {
          const mv = document.querySelector('model-viewer') as Element & {
            getCameraOrbit?: () => { theta: number; phi: number; radius: number }
          }
          return mv.getCameraOrbit?.() ?? null
        })

      /*
       * ⚠️ `.focus()` ON THE HOST ELEMENT DOES NOT WORK, MEASURED WHILE WRITING THIS
       * TEST. `<model-viewer>` carries no `tabindex` attribute and its shadow root is
       * not `delegatesFocus`, so a plain `.focus()` call is a silent no-op —
       * `document.activeElement` stays wherever it already was. A real trusted CLICK on
       * the canvas is what model-viewer's own pointer handler uses to focus itself
       * (confirmed: `document.activeElement === modelViewerElement` only after a
       * `page.mouse.click`, never after `.focus()`), which is also the one path that
       * matches how a visitor would actually reach this — nobody reaches a 3D stage by
       * Tab alone today.
       */
      const canvasBox = await page.locator('.stage__canvas').boundingBox()
      if (!canvasBox) throw new Error(`${slug}: no .stage__canvas to click`)
      const centre = { x: canvasBox.x + canvasBox.width / 2, y: canvasBox.y + canvasBox.height / 2 }
      /*
       * ⚠️ `loaded` IS NOT "TAKES A CLICK" (18 Dec 2026). model-viewer sets `loaded` before its
       * `load` event, and the stage keeps it `pointer-events: none` (INACTIVE_MODEL_STYLE) until
       * React has applied that event. A click in between passes through to the colour panel
       * (`div[role=tabpanel][tabindex=-1]`), which takes the focus for good: CI's "Received:
       * DIV" (main run 50027932048, lime, retry too). Delaying the stage's `loaded` by 1.5 s
       * failed this test 3 of 3 that way. So click once the point is the garment's.
       */
      await expect
        .poll(() => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, centre), {
          message: `${slug}: the stage's centre never became the garment's to click`,
        })
        .toBe('MODEL-VIEWER')
      await page.mouse.click(centre.x, centre.y)
      await expect
        .poll(() => page.evaluate(() => document.activeElement?.tagName), {
          message: `${slug}: the canvas click never focused <model-viewer>`,
        })
        .toBe('MODEL-VIEWER')

      const before = await readOrbit()

      let cameraChangeFired = false
      await page.exposeFunction('__acFourteenMark', () => {
        cameraChangeFired = true
      })
      await page.evaluate(() => {
        document.querySelector('model-viewer')?.addEventListener(
          'camera-change',
          () =>
            (
              window as unknown as {
                __acFourteenMark: () => void
              }
            ).__acFourteenMark(),
          { once: true },
        )
      })

      expect(before, `${slug}: getCameraOrbit() returned null before the press`).not.toBeNull()

      await page.keyboard.press('ArrowLeft')

      // Poll rather than a fixed 400ms sleep: under concurrent workers (--workers=3), headless
      // WebKit's software-rendered rAF tick after keydown was measured at 493–779ms across the
      // colourways, so a 400ms sleep read the pre-frame orbit (delta 0) before camera-change fired.
      await expect
        .poll(
          async () => {
            const now = await readOrbit()
            if (!before || !now) return 0
            return Math.abs(now.theta - before.theta) + Math.abs(now.phi - before.phi)
          },
          { message: `${slug}: ArrowLeft did not move the camera at all`, timeout: 5_000 },
        )
        .toBeGreaterThan(0.0001)

      const after = await readOrbit()
      expect(after, `${slug}: getCameraOrbit() returned null after the press`).not.toBeNull()
      await expect
        .poll(() => cameraChangeFired, {
          message: `${slug}: no camera-change event fired for the arrow press`,
          timeout: 2_000,
        })
        .toBe(true)
    })
  }
})

/*
 * ══ forced-colors substitutes real colour, on the viewer too (CO-09) ══
 *
 * `apps/cms/e2e/motion.spec.ts` -> "the browser substitutes, and the underline survives
 * it" already proves this mechanism on the site; `page.css:2382`'s own
 * `@media (forced-colors: active)` block is written from the specification rather than
 * measured (its own comment says so), so this is the viewer's first browser-run proof
 * of it. Same recipe as the CMS test, mirrored deliberately: the
 * `test.skip(!active, …)` engine guard, and an injected probe as the POSITIVE control —
 * without it, an engine that silently ignores the emulation would pass this test for
 * measuring nothing, exactly the "harness reports clean while measuring nothing" shape
 * this repo has hit before (root CLAUDE.md).
 *
 * ⚠️ MEASURED IN CI, 2026-09-24: `viewer-firefox` (headless Firefox has no WebGL context
 * on this runner — `camera-settle.spec.ts`, `viewer.spec.ts` and `motion-and-layout.spec.ts`
 * all document the same gap) failed on "no active camera button to measure", both
 * attempts, not a fluke — `<StageControls>` is gated on `!fallback` in Stage.tsx, which
 * `canRender3D()`'s real WebGL check drives, so no wait makes the row appear there. The
 * colourway tab and swatch do not depend on WebGL and are checked as hard requirements
 * regardless; only the camera-button half is skipped, with the measured evidence, the
 * same `.stage__error:not([hidden])` signal `camera-settle.spec.ts` already uses.
 */
test.describe('forced-colors substitutes real colour, on the viewer too (CO-09)', () => {
  test('the selected colourway tab and the active camera button keep a visible outline', async ({
    page,
    browserName,
  }) => {
    await page.emulateMedia({ forcedColors: 'active' })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    const fallback = await stageFallsBack(page)

    const active = await page.evaluate(() => window.matchMedia('(forced-colors: active)').matches)
    test.skip(!active, `${browserName} does not emulate forced-colors`)

    const measured = await page.evaluate(() => {
      // The positive control: an element styled with colours no theme uses, read back
      // AFTER forced-colors has had a chance to apply. If these come back unchanged,
      // nothing below is a measurement of substitution — it is a measurement of CSS
      // that would look identical whether or not the browser is honouring the request.
      const probe = document.createElement('div')
      probe.textContent = 'probe'
      probe.style.color = 'rgb(1, 2, 3)'
      probe.style.backgroundColor = 'rgb(4, 5, 6)'
      document.body.appendChild(probe)
      const probeStyle = getComputedStyle(probe)
      const control = { color: probeStyle.color, background: probeStyle.backgroundColor }
      probe.remove()

      const tab = document.querySelector('.colourway-tab[aria-selected="true"]') as HTMLElement
      const cameraBtn = document.querySelector('.camera-btn[aria-pressed="true"]') as HTMLElement
      const swatch = document.querySelector('.colourway-tab__swatch') as HTMLElement
      const tabStyle = tab && getComputedStyle(tab)
      const btnStyle = cameraBtn && getComputedStyle(cameraBtn)
      return {
        control,
        foundTab: Boolean(tab),
        foundBtn: Boolean(cameraBtn),
        foundSwatch: Boolean(swatch),
        tabOutline: tabStyle && [tabStyle.outlineWidth, tabStyle.outlineStyle],
        btnOutline: btnStyle && [btnStyle.outlineWidth, btnStyle.outlineStyle],
        swatchAdjust: swatch && getComputedStyle(swatch).forcedColorAdjust,
      }
    })

    // ⚠️ MEASURED 2026-09-24: WebKit and its mobile variant report `matches: true` for the
    // forced-colors media query under Playwright's emulation WITHOUT actually substituting
    // any colour — the `active` skip above is necessary but not sufficient. Skip on the
    // STRONGER signal (the probe itself failed to recolour), rather than fail these two
    // engines for a gap in what Playwright can emulate on them, which has nothing to do
    // with this file's CSS. Chromium and Firefox both substitute for real.
    const reallySubstituting = measured.control.color !== 'rgb(1, 2, 3)'
    test.skip(
      !reallySubstituting,
      `${browserName} reports forced-colors active but does not substitute colour`,
    )
    expect(measured.control.background).not.toBe('rgb(4, 5, 6)')

    // Neither depends on WebGL, so both are hard requirements regardless of engine.
    expect(measured.foundTab, 'no selected colourway tab to measure').toBe(true)
    expect(measured.foundSwatch, 'no colourway swatch to measure').toBe(true)
    // page.css:2382 — 3px solid Highlight, offset -3px, on the two states colour alone
    // would otherwise mark.
    expect(
      measured.tabOutline,
      'the selected colourway tab lost its outline under high contrast',
    ).toEqual(['3px', 'solid'])
    expect(
      measured.swatchAdjust,
      'the swatch is being recoloured by the browser instead of keeping its own paint',
    ).toBe('none')

    test.skip(
      fallback,
      `${browserName}: no WebGL here, the stage is in poster fallback — <StageControls> ` +
        'never mounts, so there is no camera button to measure',
    )

    expect(measured.foundBtn, 'no active camera button to measure').toBe(true)
    expect(
      measured.btnOutline,
      'the active camera button lost its outline under high contrast',
    ).toEqual(['3px', 'solid'])
  })
})

/*
 * ══ prefers-contrast: more raises viewer ratios too (CO-10) ══
 *
 * `apps/cms/e2e/legibility.spec.ts` -> "FA-H-09" already proves this mechanism on the
 * site; this is the viewer's own proof, against two rules under the same media query:
 * `page.css`'s `@media (prefers-contrast: more)` block, which raises `--line`'s alpha
 * (docs/DESIGN.md §1), and `packages/ui/src/notch.css`'s own block on `.notch`, which
 * raises `--notch-muted` to full opacity so the nav links stop losing contrast to the
 * bar. Since 2026-09-24 the bar (`.notch`) is the shared, always-opaque header for both
 * hosts and carries no blur to drop, so the bar's own half of this proof is the nav
 * link's contrast against it, not a border or a backdrop-filter.
 *
 * ⚠️ `sample()` NAVIGATES AFTER EVERY EMULATION, the same shape FA-H-09's own `sample()`
 * does (`legibility.spec.ts:196,199`) — call it once per `emulateMedia`, not once per
 * test. A Firefox emulation set on about:blank is dropped, and reading computed style
 * after a mid-page change with no reload is the CI-WebKit stale-computed-style shape
 * `.github/CLAUDE.md` warns about; a fresh load after the emulation is already set
 * sidesteps both rather than trusting either engine to re-cascade a live page.
 *
 * ⚠️ AN INJECTED PROBE IS THE POSITIVE CONTROL (matching CO-09 above): `matches` alone
 * proves the media query was recognised, not that this page's CSS re-cascaded — a probe
 * rule under the identical `@media (prefers-contrast: more)` condition, read back before
 * and after, tells the two apart. Without one, an engine that reports `matches: true`
 * while silently not applying the override would pass this test for measuring nothing.
 *
 * MEASURED after both fixes above: all four engines pass outright, Firefox included — the
 * earlier Firefox skip was masking the missing per-emulation navigation, not a genuine
 * engine limitation. The probe stays as the general-purpose evidence-gated skip should
 * this recur on a future engine or page, rather than being removed as unneeded.
 */
test.describe('prefers-contrast: more raises viewer ratios too (CO-10)', () => {
  const sample = async (page: import('@playwright/test').Page) => {
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    return page.evaluate(() => {
      const bar = document.querySelector('.notch') as HTMLElement
      // A link that is NOT marked current: since VA-37 the garment page marks Products at full
      // contrast, so it has no muted alpha for prefers-contrast: more to raise.
      const navLink = document.querySelector('.nav-link:not([aria-current])') as HTMLElement
      return {
        matches: matchMedia('(prefers-contrast: more)').matches,
        line: getComputedStyle(document.documentElement).getPropertyValue('--line').trim(),
        navLinkColour: getComputedStyle(navLink).color,
        barBg: getComputedStyle(bar).backgroundColor,
        barBackdropFilter: getComputedStyle(bar).backdropFilter,
        probe: getComputedStyle(document.documentElement)
          .getPropertyValue('--contrast-probe')
          .trim(),
      }
    })
  }

  test('the bar (shared with the site) gains real nav-link separation and never blurs', async ({
    page,
    browserName,
  }) => {
    // The probe rule itself: a name no production stylesheet defines, under the exact
    // condition this test relies on. `addInitScript` (not `addStyleTag`) so it survives
    // `sample()`'s own navigation on every subsequent load, present from first paint.
    // `document.head` does not exist yet at the point an init script runs, so the
    // insert is deferred to DOMContentLoaded when it is not there already.
    await page.addInitScript(() => {
      const inject = () => {
        const style = document.createElement('style')
        style.textContent = '@media (prefers-contrast: more) { :root { --contrast-probe: 1; } }'
        document.head.appendChild(style)
      }
      if (document.head) inject()
      else document.addEventListener('DOMContentLoaded', inject)
    })

    await page.emulateMedia({ contrast: 'no-preference' })
    const before = await sample(page)
    test.skip(before.matches, `${browserName} cannot emulate prefers-contrast: no-preference here`)

    await page.emulateMedia({ contrast: 'more' })
    const after = await sample(page)

    // The control: without this the whole test compares a page to itself.
    expect(after.matches, `${browserName} did not apply prefers-contrast: more`).toBe(true)

    // The positive control itself: skip, with the measured values, rather than fail an
    // engine that matched the query but never re-cascaded this page's CSS for it — the
    // same "confirm the setup took effect before asserting on it" rule
    // `.github/CLAUDE.md`'s CI-WebKit trap states, applied generally rather than
    // hardcoded to one previously-measured engine.
    test.skip(
      before.probe === after.probe,
      `${browserName} matched prefers-contrast: more but did not re-cascade: probe ` +
        `${before.probe || '(empty)'}/${after.probe || '(empty)'}`,
    )

    expect(before.line, 'the --line token did not move at all').not.toBe(after.line)

    const navContrastBefore = contrastOf(before.navLinkColour, before.barBg)
    const navContrastAfter = contrastOf(after.navLinkColour, after.barBg)
    expect(
      navContrastAfter,
      `the nav link's contrast against the bar went ` +
        `${navContrastBefore.toFixed(2)}:1 -> ${navContrastAfter.toFixed(2)}:1`,
    ).toBeGreaterThan(navContrastBefore)

    expect(
      after.barBackdropFilter,
      'the bar blurs moving content behind it under a request for more contrast',
    ).toBe('none')
  })
})

/*
 * ══ the serif accent stays within its style and its budget (TY-09, viewer half) ══
 *
 * `packages/ui/src/base.css:224-251`'s `.serif-accent` (used in `Contact.tsx`,
 * `CustomisationSection.tsx` and via the shared `headingWithAccent()` helper) is styled
 * but never asserted against a live page. `docs/DESIGN.md`'s own budget is 1-2 accented
 * words per headline; every current caller uses exactly one, so the budget check is a
 * guard against a FUTURE regression, not a fact about today's copy.
 */
test.describe('the serif accent stays within its style and its budget (TY-09)', () => {
  test('every .serif-accent is italic Instrument Serif, and no heading exceeds two', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    const measured = await page.evaluate(() => {
      const accents = [...document.querySelectorAll('.serif-accent')]
      const perAccent = accents.map((el) => {
        const style = getComputedStyle(el)
        return { fontStyle: style.fontStyle, fontFamily: style.fontFamily }
      })
      // Count siblings-under-one-heading by the nearest heading-role ancestor, the
      // same grouping docs/DESIGN.md's "per headline" budget means.
      const headingCounts = new Map<Element, number>()
      for (const el of accents) {
        const heading = el.closest('h1, h2, h3, [role="heading"]')
        if (!heading) continue
        headingCounts.set(heading, (headingCounts.get(heading) ?? 0) + 1)
      }
      return {
        total: accents.length,
        perAccent,
        counts: [...headingCounts.values()],
        unheaded: accents.length - [...headingCounts.values()].reduce((a, b) => a + b, 0),
      }
    })

    // The control: a page with zero .serif-accent elements would pass every claim below
    // vacuously.
    expect(measured.total, 'no .serif-accent element was found on the page at all').toBeGreaterThan(
      0,
    )
    expect(
      measured.unheaded,
      'a .serif-accent has no heading-role ancestor to budget against',
    ).toBe(0)

    const wrongStyle = measured.perAccent.filter((m) => m.fontStyle !== 'italic')
    expect(wrongStyle, 'a serif accent is not italic').toEqual([])
    const wrongFamily = measured.perAccent.filter((m) => !m.fontFamily.includes('Instrument Serif'))
    expect(wrongFamily, 'a serif accent does not resolve through --font-serif').toEqual([])

    const overBudget = measured.counts.filter((count) => count > 2)
    expect(
      overBudget,
      `a heading carries more than the 2-accent docs/DESIGN.md budget for serif accents (counts: ${measured.counts.join(', ')})`,
    ).toEqual([])
  })
})

/*
 * ══ the two-column stage genuinely collapses to one column at 320px (SZ-02) ══
 *
 * `apps/cms/e2e/composition.spec.ts` -> "FA-D-06 / FA-E-05" already proves the site's own
 * multi-column regions collapse at 320px. The viewer has no catalogue-style content grid
 * (it is a single-product page) — its own multi-column region is `.stage-block`, `row`
 * under `TWO_COLUMN_QUERY` (page.css:845-847) and `column` otherwise (page.css:404-405),
 * which only the no-overflow half (FA-D-06-shaped) had ever been asserted against, never
 * the reflow itself.
 *
 * ⚠️ THE COLLAPSE MECHANISM AND THE IDENTITY-PLACEMENT MECHANISM ARE TWO DIFFERENT
 * QUERIES. The product identity moves into `.stage__aside` under the narrower, JS-driven
 * `IDENTITY_IN_ASIDE_QUERY` (`useIdentityInAside.ts`, 1100px + 880px or 1280px + 800px) — checking
 * only whether the heading sits in `.stage__aside` cannot see `.stage-block` itself: if
 * the CSS `row` layout leaked all the way down to 320px, the heading would still have
 * left the aside (320px is below 1100px either way), and this test would pass while the
 * page rendered two columns squeezed into a phone screen. `.stage-block`'s own
 * `flex-direction` is what "collapses to one column" means, so that is what is read.
 */
test.describe('the two-column stage genuinely collapses to one column at 320px (SZ-02)', () => {
  test('.stage-block is row layout at 1280px and column layout at 320px', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })

    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const wide = await page.evaluate(() => ({
      flexDirection: getComputedStyle(document.querySelector('.stage-block') as HTMLElement)
        .flexDirection,
    }))
    expect(wide.flexDirection, 'at 1280x900 .stage-block is not row layout').toBe('row')

    await page.setViewportSize({ width: 320, height: 812 })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const narrow = await page.evaluate(() => ({
      flexDirection: getComputedStyle(document.querySelector('.stage-block') as HTMLElement)
        .flexDirection,
      // The control: the heading must still exist SOMEWHERE, or "column layout" is
      // trivially true because nothing rendered at all.
      headingExists: Boolean(document.querySelector('#product-heading')),
    }))
    expect(narrow.headingExists, 'the product heading did not render at 320px at all').toBe(true)
    expect(
      narrow.flexDirection,
      'at 320px .stage-block is still row layout — the two-column stage did not collapse',
    ).toBe('column')
  })
})

/*
 * ══ every interactive control clears 24px at a DESKTOP width too (SZ-04) ══
 *
 * `apps/viewer/e2e/motion-and-layout.spec.ts` -> "every interactive control meets the
 * WCAG 2.5.8 target size" already proves this at 375px (a phone). Reimplemented here
 * rather than imported, so this file stays self-contained — same detection logic (24px
 * floor, with the spacing exception WCAG 2.5.8 itself allows), a desktop width instead.
 */
test.describe('every interactive control clears 24px at a desktop width too (SZ-04)', () => {
  test('no control is under 24x24 CSS px at 1280px, with no spacing exception', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    const undersized = await page.evaluate(() => {
      const targets = [
        ...document.querySelectorAll<HTMLElement>(
          'a, button, [role="button"], [role="tab"], input, select, summary',
        ),
      ].filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.height > 0
      })

      return targets
        .filter((el) => {
          const r = el.getBoundingClientRect()
          if (r.width >= 24 && r.height >= 24) return false
          const cx = r.x + r.width / 2
          const cy = r.y + r.height / 2
          const nearest = Math.min(
            ...targets
              .filter((other) => other !== el)
              .map((other) => {
                const q = other.getBoundingClientRect()
                return Math.hypot(cx - (q.x + q.width / 2), cy - (q.y + q.height / 2))
              }),
          )
          return !(nearest >= 24)
        })
        .map((el) => {
          const r = el.getBoundingClientRect()
          const label = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)
          return `${el.tagName.toLowerCase()} "${label}" ${Math.round(r.width)}x${Math.round(r.height)}`
        })
    })

    expect(undersized, 'controls below 24x24 CSS px with no spacing exception, at 1280px').toEqual(
      [],
    )
  })
})

/*
 * ══ every rendered image carries its own dimensions (SZ-10) ══
 *
 * Only one image (`placeholder-webgl.spec.ts:109-126`) was ever checked for this. A
 * missing `width`/`height` is a Cumulative Layout Shift source the moment the image's
 * network response is slower than the surrounding layout.
 */
test.describe('every rendered image carries its own dimensions (SZ-10)', () => {
  test('no <img> is missing width or height', async ({ page }) => {
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    const missing = await page.evaluate(() =>
      [...document.querySelectorAll('img')]
        .filter((img) => !img.getAttribute('width') || !img.getAttribute('height'))
        .map(
          (img) => `${img.className || '(unclassed)'} src=${img.getAttribute('src')?.slice(0, 40)}`,
        ),
    )
    expect(missing, 'an <img> has no explicit width/height').toEqual([])
  })
})

/*
 * ══ the viewer stays usable at two short-viewport conditions (SZ-14) ══
 *
 * `apps/cms/e2e/composition.spec.ts`'s own FA-D-06 sweep already covers these two exact
 * conditions for the site (1024x600, 1280x500 are two of its ten CONDITIONS). The viewer
 * has no equivalent.
 *
 * Measured in DOCUMENT space, `elementBottom + scrollY <= documentHeight - barHeight`,
 * with NO `scrollTo` anywhere in the assertion path — `motion-and-layout.spec.ts:2316-2323`
 * and `apps/viewer/CLAUDE.md`'s "a layout assertion that scrolls first measures the
 * scroll" record a version of this shape of check that scrolled first and so measured
 * the scroll (passed locally by 1px, failed CI by up to 358px).
 */
test.describe('the viewer stays usable at two short-viewport conditions (SZ-14)', () => {
  for (const { name, width, height } of [
    { name: 'short laptop 1024x600', width: 1024, height: 600 },
    { name: 'short desktop 1280x500', width: 1280, height: 500 },
  ]) {
    test(`no overflow, and the colourway rail and the contact controls both stay reachable at ${name}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.setViewportSize({ width, height })
      await page.goto('/n001/wine')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

      const measured = await page.evaluate(() => {
        const doc = document.documentElement
        const bar = document.querySelector('.action-bar') as HTMLElement | null
        const barVisible = Boolean(bar) && getComputedStyle(bar as HTMLElement).display !== 'none'
        const barHeight = barVisible ? (bar as HTMLElement).getBoundingClientRect().height : 0
        const documentHeight = doc.scrollHeight
        // In DOCUMENT space — the element's own rect plus however far the page has
        // already scrolled — never `scrollTo` anywhere in this function.
        const bottomInDocument = (el: Element | null) =>
          el ? el.getBoundingClientRect().bottom + window.scrollY : null
        return {
          overflow: doc.scrollWidth > doc.clientWidth,
          documentHeight,
          barHeight,
          railBottom: bottomInDocument(document.querySelector('.colourways')),
          contactBottom: bottomInDocument(document.querySelector('.contact__buttons')),
        }
      })

      expect(measured.overflow, `sideways scrolling at ${name}`).toBe(false)
      expect(measured.railBottom, `no .colourways rail found at ${name}`).not.toBeNull()
      expect(measured.contactBottom, `no .contact__buttons found at ${name}`).not.toBeNull()

      const ceiling = measured.documentHeight - measured.barHeight
      expect(
        measured.railBottom,
        `the colourway rail ends past the reachable document area at ${name} ` +
          `(rail bottom ${measured.railBottom}, ceiling ${ceiling})`,
      ).toBeLessThanOrEqual(ceiling + 1)
      expect(
        measured.contactBottom,
        `the contact controls end past the reachable document area at ${name} ` +
          `(contact bottom ${measured.contactBottom}, ceiling ${ceiling})`,
      ).toBeLessThanOrEqual(ceiling + 1)
    })
  }
})

/*
 * ══ the content column stays capped at ultrawide, and the page is not (SZ-15) ══
 *
 * `site.css:358,371-382` gives the site's own container a documented cap; the viewer
 * repeats `max-width: 1200px` as a literal in five places with no test at 2560px on
 * either surface. `.notch-shell` is the full-bleed proof (its own box spans the
 * viewport; only the bar's own padding centres the pill inside it), which is the
 * full-bleed case this test guards. It replaces the old `.header`, removed 2026-09-24.
 */
test.describe('the content column stays capped at ultrawide (SZ-15)', () => {
  test('the bar shell is full-bleed and .content stays at or under 1200px at 2560px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 2560, height: 1200 })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    const measured = await page.evaluate(() => ({
      headerWidth: document.querySelector('.notch-shell')?.getBoundingClientRect().width ?? 0,
      // The WORDS' width: since 2026-10-28 the 1,200px counts the words and the gutters sit
      // outside it (page.css, the edge line-up), so the box itself is 1,296px at this width.
      contentWidth: (() => {
        const content = document.querySelector('.content')
        if (!content) return 0
        const style = getComputedStyle(content)
        return (
          content.getBoundingClientRect().width -
          Number.parseFloat(style.paddingLeft) -
          Number.parseFloat(style.paddingRight)
        )
      })(),
      // document.documentElement.clientWidth, NOT window.innerWidth: innerWidth includes a
      // classic scrollbar's track, which the full-bleed bar shell does not paint under (I5,
      // same fix as apps/cms/e2e/composition.spec.ts's SZ-15 — see that file's header for
      // the measured Firefox-scrollbar-width note).
      viewportWidth: document.documentElement.clientWidth,
    }))

    expect(
      measured.headerWidth,
      `.notch-shell is ${measured.headerWidth}px in a ${measured.viewportWidth}px viewport — it is not full-bleed`,
    ).toBeGreaterThanOrEqual(measured.viewportWidth - 1)
    expect(
      measured.contentWidth,
      `.content's words are ${measured.contentWidth}px wide at 2560px — they should stay at or under 1200px`,
    ).toBeLessThanOrEqual(1200)
    // …and reach it: a column that shrank back to 1,104px of words would also pass the cap.
    expect(measured.contentWidth).toBeGreaterThanOrEqual(1199)
  })
})

/*
 * ══ the rendered viewport meta tag is present and sane (SZ-13) ══
 *
 * `index.html:5` sets it explicitly, including `viewport-fit=cover` for the notch —
 * never asserted against a rendered page before. Not compared byte-for-byte against
 * the site's own tag (SZ-13's own live re-check found them legitimately different).
 */
test.describe('the rendered viewport meta tag is present and sane (SZ-13)', () => {
  test('content includes width=device-width', async ({ page }) => {
    await page.goto('/n001/wine')
    const content = await page.locator('meta[name="viewport"]').getAttribute('content')
    expect(content, 'no <meta name="viewport"> rendered at all').not.toBeNull()
    expect(content).toContain('width=device-width')
  })
})

/*
 * ══ nothing above the fold outsizes the product name (DS-08, viewer half) ══
 *
 * `apps/cms/e2e/composition.spec.ts` -> "FA-A-71" already proves this for the site; the
 * viewer has its own product-name heading and no equivalent.
 */
test.describe('nothing above the fold outsizes the product name (DS-08)', () => {
  test('nothing above the fold is set larger than the h1', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    const louder = await page.evaluate(() => {
      const h1 = document.querySelector('h1') as HTMLElement
      const h1Size = Number.parseFloat(getComputedStyle(h1).fontSize)
      return {
        h1Size,
        h1Top: h1.getBoundingClientRect().top,
        offenders: [...document.querySelectorAll<HTMLElement>('body *')]
          .filter((el) => el !== h1 && !h1.contains(el) && !el.contains(h1))
          .filter((el) => {
            const box = el.getBoundingClientRect()
            if (box.height === 0 || box.top >= window.innerHeight) return false
            const style = getComputedStyle(el)
            if (style.visibility === 'hidden' || style.display === 'none') return false
            const own = [...el.childNodes]
              .filter((node) => node.nodeType === Node.TEXT_NODE)
              .map((node) => node.textContent?.trim() ?? '')
              .join('')
            return own.length > 0
          })
          .filter((el) => Number.parseFloat(getComputedStyle(el).fontSize) >= h1Size)
          .map(
            (el) =>
              `${el.tagName}.${el.className} @ ${getComputedStyle(el).fontSize}: ` +
              `${(el.textContent ?? '').trim().slice(0, 24)}`,
          ),
      }
    })

    expect(louder.h1Top, 'the product name is not above the fold at all').toBeLessThan(900)
    expect(
      louder.offenders,
      'something above the fold shouts louder than the product name',
    ).toEqual([])
    expect(louder.h1Size).toBeGreaterThan(28)
  })
})

/**
 * SC-05 — one trusted wheel tick over the page settles when the design says it does
 * (SCROLL_DURATION_S, 0.8s since 2026-10-17, 1.1s before; the "~47ms" this row was drafted with is not this page's glide). Uses `page.mouse.wheel()` — TRUSTED input, per
 * this repo's own rule that a synthetic `dispatchEvent(new WheelEvent(...))` is
 * refused by Lenis's own `virtualScroll: ({event}) => event.isTrusted` predicate
 * (FA-F-12, proven above) and would prove nothing here either.
 */
test.describe('SC-05 — one wheel tick settles quickly', () => {
  test('scrollY stops moving within a few hundred ms of one wheel tick', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a phone has no mouse wheel (Playwright: not supported in mobile WebKit)')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.addInitScript(asAHuman)
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains('lenis')), {
        timeout: 10_000,
      })
      .toBe(true)

    // Over the HEADER, never the middle of the screen: at 1280x900 the middle is the 3D
    // stage, where a wheel zoomed the garment until 17 Dec 2026 and now scrolls natively,
    // without the glide this measures (SC-08). The first draft wheeled there (2026-09-25).
    const header = await page.locator('header.notch-shell').boundingBox()
    if (!header) throw new Error('no header to wheel over')
    await page.mouse.move(header.x + header.width / 2, header.y + header.height / 2)
    // Sample scrollY on EVERY animation frame, inside the page, for 3s after the tick,
    // then find when it came within 1px of where it finished. Measured 2026-09-25: the
    // first draft polled over CDP every ~50ms and called two equal reads "settled", so
    // Lenis's eased sub-pixel tail and the polling's own latency read 2,218ms on one of
    // two identical runs. The eased glide is BY DESIGN — SCROLL_DURATION_S is 0.8s in
    // src/lib/motion.ts, cubic ease-out — so "quickly" means "ends when the design says",
    // not "tens of ms".
    await page.evaluate(() => {
      const w = window as unknown as { __sc05: { t: number; y: number }[] }
      w.__sc05 = []
      const t0 = performance.now()
      const tick = () => {
        const t = performance.now() - t0
        w.__sc05.push({ t, y: window.scrollY })
        if (t < 3000) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    await page.mouse.wheel(0, 120)
    await page.waitForTimeout(3200)
    const samples = await page.evaluate(
      () => (window as unknown as { __sc05: { t: number; y: number }[] }).__sc05,
    )
    const final = samples.at(-1)?.y ?? 0
    const firstMove = samples.find((s) => s.y !== samples[0]?.y)?.t ?? 0
    let lastFar = firstMove
    // Only frames AFTER movement began: an instant (one-frame) scroll has no far sample
    // after it and settles in 0ms — the first version read -8 to -48ms here (2026-09-25).
    for (const s of samples) if (s.t >= firstMove && Math.abs(s.y - final) >= 1) lastFar = s.t
    const settleMs = Math.round(lastFar - firstMove)
    console.log(`SC-05 measured: moved ${final}px, settled ${settleMs}ms after it started`)
    expect(
      final,
      'the wheel tick moved nothing at all — the probe measured no scroll',
    ).toBeGreaterThan(0)
    expect(
      settleMs,
      `settled ${settleMs}ms after it started moving; the designed glide is 1.1s`,
    ).toBeLessThan(1500)
  })
})

/**
 * SC-08 — a plain wheel over the 3D canvas scrolls the PAGE, and Ctrl + wheel zooms the CAMERA
 * (owner, 17 Dec 2026, theme B; until then every wheel there zoomed and the page held still:
 * 0 px over 15 ticks at 1440x900). Ctrl + wheel is also what a trackpad pinch sends, in every
 * engine here. `page.mouse.wheel()` again for the trusted-input reason above. The Chromium-only
 * `stage-controls-webgl.spec.ts` adds ⌘ + wheel, ten ticks and the one-time hint.
 */
test.describe('SC-08 — a wheel over the canvas scrolls the page, Ctrl + wheel zooms', () => {
  test('a plain wheel scrolls with no camera-change; Ctrl + wheel zooms without scrolling', async ({
    page,
    browserName,
    isMobile,
  }) => {
    test.skip(isMobile, 'a phone has no mouse wheel (Playwright: not supported in mobile WebKit)')
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const fallback = await stageFallsBack(page)
    test.skip(fallback, `${browserName}: no WebGL here, the stage is in poster fallback`)

    await page.waitForFunction(
      () => {
        const mv = document.querySelector('model-viewer') as (Element & { loaded?: boolean }) | null
        return Boolean(mv?.loaded)
      },
      undefined,
      { timeout: 40000 },
    )

    let cameraChanges = 0
    await page.exposeFunction('__scEightMark', () => {
      cameraChanges++
    })
    await page.evaluate(() => {
      document
        .querySelector('model-viewer')
        ?.addEventListener('camera-change', () =>
          (window as unknown as { __scEightMark: () => void }).__scEightMark(),
        )
    })
    const fov = () =>
      page.evaluate(() =>
        (
          document.querySelector('model-viewer') as Element & { getFieldOfView: () => number }
        ).getFieldOfView(),
      )
    const aim = async () => {
      const box = await page.locator('.stage__canvas').boundingBox()
      if (!box) throw new Error('no .stage__canvas to wheel over')
      await page.mouse.move(box.x + box.width / 2 - 20, box.y + box.height / 2 - 20)
    }

    // Ctrl + wheel first, from the top, while the canvas is surely under the pointer.
    await aim()
    const fovBefore = await fov()
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, -100)
    await page.keyboard.up('Control')
    await page.waitForTimeout(400)
    expect(cameraChanges, 'Ctrl + wheel over the canvas did not move the camera').toBeGreaterThan(0)
    expect(await fov(), 'Ctrl + wheel did not zoom in').toBeLessThan(fovBefore)
    expect(await page.evaluate(() => window.scrollY), 'Ctrl + wheel scrolled the page').toBe(0)

    cameraChanges = 0
    await aim()
    await page.mouse.wheel(0, 100)
    await expect
      .poll(() => page.evaluate(() => window.scrollY), {
        message: 'a plain wheel over the canvas did not scroll the page',
      })
      .toBeGreaterThan(0)
    expect(cameraChanges, 'a plain wheel over the canvas moved the camera').toBe(0)
  })

  /*
   * A trackpad pinch is this same Ctrl + wheel in Safari, Chrome and Firefox alike, so it must draw
   * the garment as large as the fingers ask in each (owner, 24 Dec 2026; it gave 1.12x for 2x).
   * Whole numbers, because Playwright's WebKit drops a wheel's fraction (-5.775 arrives as -5). Real
   * fingers on a touch screen are `pinch-zoom-webgl.spec.ts`: only Chromium can be given two.
   */
  test('a trackpad pinch to 2x draws the garment twice as large', async ({
    page,
    browserName,
    isMobile,
  }) => {
    test.skip(isMobile, 'a phone has no mouse wheel (Playwright: not supported in mobile WebKit)')
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const fallback = await stageFallsBack(page)
    test.skip(fallback, `${browserName}: no WebGL here, the stage is in poster fallback`)
    await page.waitForFunction(
      () => (document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded,
      undefined,
      { timeout: 40000 },
    )
    const size = () =>
      page.evaluate(() => {
        const mv = document.querySelector('model-viewer') as unknown as {
          getFieldOfView: () => number
          getCameraOrbit: () => { radius: number }
        }
        const half = (mv.getFieldOfView() * Math.PI) / 360
        return 1 / (mv.getCameraOrbit().radius * Math.tan(half))
      })
    const box = await page.locator('.stage__canvas').boundingBox()
    if (!box) throw new Error('no .stage__canvas to pinch over')
    const at = { x: box.x + box.width / 2 - 20, y: box.y + box.height / 2 - 20 }
    await expect
      .poll(() => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, at))
      .toBe('MODEL-VIEWER')
    await page.mouse.move(at.x, at.y)
    const before = await size()
    await page.keyboard.down('Control')
    // exp(70 / 100) = 2.01x, by the law every browser sends a pinch with.
    for (let i = 0; i < 10; i++) await page.mouse.wheel(0, -7)
    await page.keyboard.up('Control')
    await expect
      .poll(async () => (await size()) / before, { message: 'the pinch asked for 2.01x' })
      .toBeGreaterThan(1.8)
    await page.waitForTimeout(600)
    expect((await size()) / before, 'the pinch asked for 2.01x').toBeLessThan(2.2)
  })
})

/**
 * SC-09 — no scroll cue exists, and none is needed: the tracker's own finding is
 * that the next section's heading is already visible above the fold at 390x844, so
 * this asserts that structural fact rather than a cue's contrast (there is no cue).
 */
/**
 * SC-09 — the page's own continuation cue (`.stage__more`, `App.tsx`'s own comment:
 * "The only thing on the first screen that says the page continues… it shows WHAT
 * is below") sits WITHIN the first screen, not below it. Read from the actual
 * mechanism rather than assuming "the next section's heading" is what carries this
 * — `#customise-heading` measured well below the 844px fold on first read (this
 * fixture's product-info content pushes it down), which is a fact about THAT
 * heading, not evidence a cue is missing: `.stage__more` is the cue, and it is
 * inside the stage band by construction (`App.tsx`'s own comment: "This sits
 * INSIDE the ~88px the band already reserves for the bar").
 */
test.describe('SC-09 — the page continues below the fold without needing a colour-contrast scroll cue', () => {
  test('.stage__more sits above the fold at 390x844, on arrival, unscrolled', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    const rect = await page.evaluate(() => {
      const el = document.querySelector('.stage__more')
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, scrollY: window.scrollY }
    })
    expect(rect, 'no .stage__more on the page').not.toBeNull()
    if (rect) {
      expect(rect.scrollY, 'the page had already scrolled before this measurement').toBe(0)
      expect(
        rect.bottom,
        `.stage__more bottom is at ${rect.bottom}px, below the 844px fold on arrival`,
      ).toBeLessThanOrEqual(844)
    }
  })
})

/**
 * SC-13 — the 3D canvas shares touch with the page (`touch-action: pan-y`, owner's choice on
 * 17 Dec 2026, theme B of the visual audit): a swipe that starts mostly up or down scrolls the
 * page, one that starts sideways turns the garment, and a pinch zooms it. It was `none` from
 * 2026-08-17, which held every swipe that began on the garment ("BOTTOM LIMIT REACHED" on a
 * phone; PostHog counted 56 dead swipes from 26 people). Real swipes are checked in the iOS
 * Simulator; this pins the setting model-viewer acts on.
 */
test.describe('SC-13 — touch-action is pan-y on the canvas, and nowhere else held', () => {
  test('the canvas hands vertical swipes to the page; <body> holds none', async ({
    page,
    browserName,
  }) => {
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    // No WebGL (CI's Firefox) means poster fallback and no <model-viewer> at all: the first
    // CI run waited 30s for one and timed out (2026-09-25). Chromium on CI has WebGL and
    // still runs this, as SC-08's identical guard relies on.
    const fallback = await stageFallsBack(page)
    test.skip(fallback, `${browserName}: no WebGL here, the stage is in poster fallback`)

    /*
     * ⚠️ THE ATTRIBUTE, NOT `getComputedStyle`. Measured while writing this test:
     * model-viewer 4.3.1 does not rely on the browser's own CSS `touch-action` on
     * the HOST element at all — its own source says so directly ("We implement our
     * own version of the browser's CSS touch-action, enforced by [JS]") and applies
     * the real behaviour internally, in its shadow root, from the `touch-action`
     * ATTRIBUTE. `getComputedStyle(hostElement).touchAction` reads the CSS cascade's
     * default ("auto") regardless of what the attribute says, which would make this
     * test pass on a host that CANNOT actually turn the garment via touch — the
     * same "read the mechanism the code actually uses" lesson as the
     * `camera-orbit`/`poster` traps in apps/viewer/CLAUDE.md.
     */
    const canvasTouchAction = await page
      .locator('.stage__canvas model-viewer')
      .getAttribute('touch-action')
    expect(
      canvasTouchAction,
      `the canvas's touch-action attribute is "${canvasTouchAction}", not pan-y`,
    ).toBe('pan-y')

    const bodyTouchAction = await page.evaluate(() => getComputedStyle(document.body).touchAction)
    expect(bodyTouchAction, 'the page body itself refuses touch scrolling').not.toBe('none')
  })
})

/**
 * MO-18 (viewer half) — the cursor's motion affordance inventory: exactly the
 * dot-and-ring pair, no third, wider "beam" element. A drift guard, not a judgement
 * — no removal proposed. The site half (the footer glow, scoped to its slab) is the
 * matching describe in footer.spec.ts.
 */
test.describe('MO-18 (viewer) — the cursor affordance inventory is exactly dot + ring', () => {
  test('exactly one .cursor-dot and one .cursor-ring, nothing else cursor-shaped', async ({
    page,
    context,
    isMobile,
  }) => {
    test.skip(isMobile, 'the cursor never mounts on a coarse pointer, by design')
    await page.addInitScript(asAHuman)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    // Wait for the dynamically imported cursor BEFORE moving the mouse — the same trap
    // "the custom cursor mounts as documented" above records: moves that land before
    // its listener exists never mount it.
    await page.locator('.cursor-dot').waitFor({ state: 'attached' })
    await page.mouse.move(640, 450)
    await page.mouse.move(660, 460, { steps: 4 })
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.classList.contains('has-custom-cursor')),
      )
      .toBe(true)

    const counts = await page.evaluate(() => ({
      dot: document.querySelectorAll('.cursor-dot').length,
      ring: document.querySelectorAll('.cursor-ring').length,
      // A generic sweep for anything ELSE cursor-shaped that might get added as a
      // "beam" or similar without updating this inventory.
      otherCursorLike: document.querySelectorAll(
        '[class*="cursor-"]:not(.cursor-dot):not(.cursor-ring)',
      ).length,
    }))
    expect(counts.dot, 'expected exactly one .cursor-dot').toBe(1)
    expect(counts.ring, 'expected exactly one .cursor-ring').toBe(1)
    expect(
      counts.otherCursorLike,
      `found ${counts.otherCursorLike} cursor-* element(s) beyond dot+ring — inventory drift`,
    ).toBe(0)
    void context
  })
})

/**
 * MO-23 — the five named motion affordances are all present in the built page: smooth
 * scroll (Lenis), arrival reveals, the interaction cue, the colour rail and the camera
 * buttons. A structural presence check, not a subjective "does it keep visitors
 * longer" judgement.
 */
test.describe('MO-23 — all five named motion affordances are present', () => {
  test('smooth scroll, reveals, the interaction cue, the colour rail and camera buttons all exist', async ({
    page,
    browserName,
    isMobile,
  }) => {
    const requestedLenis: string[] = []
    if (isMobile) {
      page.on('request', (request) => {
        const file = request.url().split('/').pop() ?? ''
        if (/^lenis-.*\.js$/.test(file)) requestedLenis.push(file)
      })
    }
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.addInitScript(asAHuman)
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    if (isMobile) {
      // Touch-only phones keep native scrolling and skip downloading Lenis.
      await expect
        .poll(() => page.locator('[data-reveal].is-inview').count(), {
          message: 'the polish layer never ran on mobile, so the absence of Lenis proves nothing',
          timeout: 10_000,
        })
        .toBeGreaterThan(0)
      await page.waitForTimeout(1500)
      expect(
        requestedLenis,
        `mobile Safari requested Lenis (${requestedLenis.join(', ')})`,
      ).toEqual([])
      expect(
        await page.evaluate(() => document.documentElement.classList.contains('lenis')),
        'html.lenis was added on mobile Safari',
      ).toBe(false)
    } else {
      // Smooth scroll: Lenis adds this class to <html> once it starts.
      await expect
        .poll(() => page.evaluate(() => document.documentElement.classList.contains('lenis')), {
          timeout: 10_000,
        })
        .toBe(true)
    }

    // The interaction cue renders only once the model has LOADED and the visitor has
    // been idle for CUE_IDLE_MS (Stage.tsx: `!fallback && modelLoaded && !swapping &&
    // cueVisible`), so it cannot exist on a stage in poster fallback (no WebGL on CI's
    // Firefox) and does not exist yet when the <h1> appears.
    const fallback = await stageFallsBack(page)
    test.skip(fallback, `${browserName}: no WebGL here, the stage is in poster fallback`)
    await expect(page.locator('.stage__hint')).toBeAttached({ timeout: 40_000 })

    const present = await page.evaluate(() => ({
      reveals: document.querySelectorAll('[data-reveal]').length > 0,
      interactionCue: document.querySelectorAll('.stage__hint').length > 0,
      colourRail: document.querySelectorAll('[role="tablist"]').length > 0,
      cameraButtons: document.querySelectorAll('.stage__controls .camera-btn').length > 0,
    }))
    expect(present.reveals, 'no [data-reveal] elements — arrival reveals affordance missing').toBe(
      true,
    )
    expect(present.interactionCue, 'no .stage__hint — interaction cue affordance missing').toBe(
      true,
    )
    expect(present.colourRail, 'no [role="tablist"] — colour rail affordance missing').toBe(true)
    expect(
      present.cameraButtons,
      'no .stage__controls .camera-btn — camera buttons affordance missing',
    ).toBe(true)
  })
})

/**
 * VA-46 (visual audit 2026-10-02): the garment pages' two buttons answer a mouse the way the
 * website's do (`apps/cms/e2e/motion.spec.ts` has the account): both lift 2px and invert, from
 * the shared `.btn:hover` rule in `packages/ui/src/base.css`. These are the page's own Email and
 * WhatsApp links, read as the visitor reads them.
 *
 * Reduced motion is emulated, so the transition is 0.01ms and the settled state is what is read;
 * it is polled because "settled" is a frame away. A touch phone has no hover and the rule is
 * behind `(hover: hover)`, so the iPhone project skips.
 */
test.describe('both buttons answer a mouse the same way, on a garment page too (VA-46)', () => {
  test('Email and WhatsApp each lift 2px and invert, and go back when the mouse leaves', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a touch phone has no hover')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const ground = await page.evaluate(() => {
      const style = getComputedStyle(document.body)
      return { text: style.color, page: style.backgroundColor }
    })
    for (const name of ['Ask about this garment', 'WhatsApp Us', 'Email Us']) {
      const button = page.getByRole('link', { name }).first()
      const read = () =>
        button.evaluate((element) => {
          const style = getComputedStyle(element)
          return { transform: style.transform, fill: style.backgroundColor, text: style.color }
        })
      await button.scrollIntoViewIfNeeded()
      const rest = await read()
      expect(rest.transform, `${name} is lifted at rest`).toBe('none')
      await button.hover()
      // The primary (Ask about this garment) swaps its own two colours; the outline buttons take the page's.
      const swapped =
        name === 'Ask about this garment'
          ? { fill: rest.text, text: rest.fill }
          : { fill: ground.text, text: ground.page }
      await expect
        .poll(read, { message: `${name} did not lift 2px and invert` })
        .toEqual({ transform: 'matrix(1, 0, 0, 1, 0, -2)', ...swapped })
      await page.mouse.move(0, 0)
      await expect
        .poll(read, { message: `${name} stayed lifted after the mouse left` })
        .toEqual(rest)
    }
  })
})

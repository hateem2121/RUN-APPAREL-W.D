import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, type Route, test } from '@playwright/test'

/**
 * THE GARMENT PAGE'S SHARE OF THE 28 NOVEMBER 2026 LOOK-AND-FEEL AUDIT (section 2,
 * fix-garment-pages). One `describe` per finding. Each was run against the unfixed page first and
 * failed there; the numbers in the comments are what that run measured.
 *
 * `reducedMotion` is set by hand in every test that measures layout: the config option reaches the
 * page only since Playwright 1.63, and the reveal's 24px transform would sit in every number
 * (.claude/rules/viewer-layout.md).
 */

const EN = '/products/n001/wine'
const RU = '/ru/products/n001/wine'

async function open(
  page: Page,
  path: string,
  width: number,
  height: number,
  waitUntil: 'load' | 'domcontentloaded' = 'load',
) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width, height })
  await page.goto(path, { waitUntil })
  await expect(page.locator('#product-heading')).toBeVisible()
}

/**
 * When 3D fails AND its picture fails too, the note did not stay put. PostHog named
 * `.stage__failure` as what moved, 0.05 to 0.15, eight of nine readings from one Mac on
 * 27 November, the days that Mac's Chrome had its downloads reset by the network (both the 3D and
 * the pictures). Planted here: 3D is refused (Save-Data) and every picture is held, then reset. The
 * unfixed page measured 0.119 (390px) and 0.127 (1440px) of layout shift, all of it the note's box
 * collapsing from the whole stage to its small no-picture place once the picture gave up.
 */
test.describe('the failure note keeps its place when the picture fails too', () => {
  /*
   * ⚠️ SERVICE WORKERS BLOCKED, as in every spec that holds requests back (2 Dec 2026). The production
   * build's worker claims the page during the first visit (scripts/sw.mjs: `clients.claim()`), and in
   * WebKit a page it controls stops reaching `page.route` (openingWaitsForPicture.spec.ts says how
   * that was found). Measured here in WebKit: the worker controlled the page by the reset in 16 of 16
   * runs, and the two pictures were held only because they had been asked for first. CI's WebKit lost
   * that race in both tries of run 46848615460: nothing was held, the pictures arrived, and the
   * recovery never showed ("element(s) not found").
   */
  test.use({ serviceWorkers: 'block' })
  for (const width of [390, 1440]) {
    test(`at ${width}px the note does not move when "picture failed" replaces the picture`, async ({
      page,
    }) => {
      const held: Route[] = []
      let resetting = false
      await page.route(/\.(webp|jpe?g|png|avif)(\?|$)/, async (route) => {
        if (resetting) await route.abort('connectionreset')
        else held.push(route)
      })
      // No 3D in every engine: the visitor's Save-Data, which the stage honours (capabilities.ts).
      await page.addInitScript(() =>
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } }),
      )
      await open(page, EN, width, 900, 'domcontentloaded')
      const note = page.locator('.stage__error:not([hidden])')
      await expect(note).toBeVisible({ timeout: 20_000 })
      await expect(page.locator('.stage__failure .stage__picture')).toBeAttached()
      // ⚠️ WAIT FOR THE BOX TO SETTLE BEFORE THE FIRST READING (master session, 28 Nov 2026). The note
      // is drawn one render before its picture, so for a moment the box is in its small no-picture
      // place; and under reduced motion every element carries a 0.01ms transition (base.css), whose
      // first frame still holds the old place. With the whole suite running at once the first
      // reading landed in that frame, 67 ms after the page opened, and the test failed by 56px and
      // 142.75px with the fix in place (50 of 50 passes when run alone). Measured with
      // `getAnimations()`: three transitions running on the box (bottom, left, transform) at the
      // failing reading, none at a passing one.
      const settled = () =>
        page.evaluate(async () => {
          const box = document.querySelector('.stage__failure')
          if (box) await Promise.all(box.getAnimations().map((running) => running.finished))
        })
      await settled()
      const before = await note.boundingBox()

      resetting = true
      expect(
        held.length,
        'no picture was held back: something answered them before page.route',
      ).toBeGreaterThan(0)
      for (const route of held.splice(0)) await route.abort('connectionreset')
      await expect(page.locator('.stage__picture-recovery')).toBeVisible({ timeout: 20_000 })
      // The second reading waits the same way: read in the transition's first frame, the note is
      // still in its old place and a real jump passes (the 1440px case did, on the old rule).
      await settled()
      const after = await note.boundingBox()

      expect(before, 'the note had no box before the picture failed').not.toBeNull()
      expect(after, 'the note had no box after the picture failed').not.toBeNull()
      if (!before || !after) return
      expect(Math.abs(after.y - before.y), 'the note moved up or down').toBeLessThanOrEqual(1)
      expect(Math.abs(after.x - before.x), 'the note moved sideways').toBeLessThanOrEqual(1)
    })
  }
})

/**
 * WCAG 2.5.3 on the Russian page. axe's `label-content-name-mismatch` is an experimental rule, off
 * unless named, which is why the a11y spec's tag scan never saw it: the HD button showed "HD
 * РЕНДЕР" and was named "HD-изображение, …" (47 Russian pages in the audit). The English page is
 * the control, and it passed before the fix.
 */
test.describe('every control is named with the words it shows (WCAG 2.5.3)', () => {
  for (const path of [EN, RU]) {
    test(`${path}: axe finds no label that differs from its name`, async ({ page }) => {
      await open(page, path, 1280, 900)
      await expect(page.locator('.hd-image-btn')).toBeVisible()
      const results = await new AxeBuilder({ page })
        .withRules(['label-content-name-mismatch'])
        .analyze()
      expect(
        results.passes.some((rule) => rule.id === 'label-content-name-mismatch'),
        'axe did not run the rule at all, so a pass here would mean nothing',
      ).toBe(true)
      expect(
        results.violations.flatMap((v) => v.nodes.map((n) => `${n.target.join(' ')}: ${n.html}`)),
      ).toEqual([])
    })
  }
})

/**
 * The site's 44px floor for a target (docs/DESIGN.md §4; WCAG 2.5.5's size, above 2.5.8's 24px).
 * The trail's links and the spec bullets measured 24px. Over the 3D window on a computer the
 * bullets stay at 24px by the owner's choice (28 Nov 2026): taller rows there take the garment's
 * turning area, and a drag that starts on one opens a note.
 */
test.describe('the trail and the spec bullets are 44px tall', () => {
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    test(`at ${width}px`, async ({ page }) => {
      await open(page, EN, width, height)
      const heights = async (selector: string) =>
        page
          .locator(selector)
          .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().height))

      const trail = await heights('.trail__list a')
      expect(trail.length, 'no trail links to measure').toBeGreaterThan(0)
      for (const h of trail) expect(h, 'a trail link').toBeGreaterThanOrEqual(44)

      const overWindow = await page.locator('.spec-groups--corners').count()
      const rows = await heights('summary.spec-item__row')
      expect(rows.length, 'no spec bullets to measure').toBeGreaterThan(0)
      for (const h of rows) expect(h, 'a spec bullet').toBeGreaterThanOrEqual(overWindow ? 24 : 44)
    })
  }
})

/** "Read more" had no hover response at all (the audit's hover census). */
test('"Read more" answers a pointer resting on it', async ({ page }) => {
  await open(page, EN, 1440, 900)
  const canHover = await page.evaluate(
    () => matchMedia('(hover: hover) and (pointer: fine)').matches,
  )
  test.skip(!canHover, 'this browser has no hovering pointer')
  const more = page.locator('button.product-info__more')
  await expect(more).toBeVisible()
  // And it is a whole target: it measured 24px tall after the garment-pages fixes (28 Nov 2026),
  // under the site's 44px floor.
  const box = await more.boundingBox()
  expect(box?.height ?? 0, '"Read more" is a 44px target').toBeGreaterThanOrEqual(44)
  const look = () =>
    more.evaluate((el) => {
      const s = getComputedStyle(el)
      return `${s.color} ${s.textDecorationThickness} ${s.textDecorationColor} ${s.backgroundColor}`
    })
  await page.mouse.move(0, 0)
  const rest = await look()
  await more.hover()
  await expect.poll(look, { timeout: 2_000 }).not.toBe(rest)
})

/**
 * Text doubled (the root at 200%, the audit's method) on a 320px phone: the name line over the
 * garment was cut by 247px of 415 (an ellipsis after "VELOCITY PE"), and on the Russian page the
 * bar's WhatsApp button ran 84px past the screen and the camera views 32px past its left edge. A
 * visitor who needs big text must still get every word and every control on screen (WCAG 1.4.4).
 */
test.describe('with text doubled at 320px nothing is cut or off screen', () => {
  for (const path of [EN, RU]) {
    test(path, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.setViewportSize({ width: 320, height: 640 })
      // The doubled size is on <html> from the moment it exists, as a visitor's own setting is.
      // Added after the page had parsed (a <style> at DOMContentLoaded, until 28 Nov 2026), Firefox
      // sometimes kept answering the name line's rem container query with the old size: cut by 247px
      // for a full 5 s, in two of three runs with all four engines at once, never in Firefox alone.
      await page.addInitScript(() => {
        const double = () => {
          const root = document.documentElement
          if (!root) return false
          root.style.setProperty('font-size', '200%', 'important')
          return true
        }
        if (!double()) {
          new MutationObserver((_records, watcher) => {
            if (double()) watcher.disconnect()
          }).observe(document, { childList: true })
        }
      })
      await page.goto(path)
      await expect(page.locator('#product-heading')).toBeVisible()
      expect(
        await page.evaluate(() => getComputedStyle(document.documentElement).fontSize),
        'the doubled text size never applied',
      ).toBe('32px')

      const name = page.locator('.stage-block__title-name')
      await expect(name).toBeVisible()
      // Polled, not read once: the wrap rule is a container query, answered a layout after the
      // name is drawn. The unfixed page stays cut and still fails this.
      await expect
        .poll(() => name.evaluate((el) => el.scrollWidth - el.clientWidth), {
          message: 'the name line over the garment is cut',
          timeout: 5_000,
        })
        .toBeLessThanOrEqual(1)

      const off = await page.evaluate(() => {
        const width = document.documentElement.clientWidth
        return [
          ...document.querySelectorAll<HTMLElement>('a.btn, button, .stage__views, [role=tab]'),
        ]
          .filter((el) => {
            const r = el.getBoundingClientRect()
            return r.width > 0 && getComputedStyle(el).visibility !== 'hidden'
          })
          .map((el) => {
            const r = el.getBoundingClientRect()
            return { el, left: r.left, right: r.right }
          })
          .filter(({ left, right }) => left < -1 || right > width + 1)
          .map(
            ({ el, left, right }) =>
              `${el.className || el.tagName} "${el.textContent?.trim().slice(0, 24)}" ${Math.round(left)}..${Math.round(right)}`,
          )
      })
      expect(off, 'controls past the screen edge').toEqual([])
    })
  }
})

/**
 * The new-tab arrow must not cost the narrowest phones a row of the bar: with it, "WHATSAPP US ↗"
 * wrapped at 320px in all three engines (bar 65.6px -> 84.2px). Below 360px the bar's button shows
 * its words alone, and still says "(opens in a new tab)" to a screen reader.
 */
test('at 320px the English bar keeps one line and still says the new tab', async ({ page }) => {
  await open(page, EN, 320, 700)
  const whatsapp = page.locator('.action-bar a[target="_blank"]')
  await expect(whatsapp).toBeVisible()
  const heights = await page
    .locator('.action-bar .btn')
    .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().height))
  for (const h of heights) expect(h, 'a bar button wrapped onto a second line').toBeLessThan(50)
  await expect(whatsapp.locator('.visually-hidden')).toHaveText(' (opens in a new tab)')
})

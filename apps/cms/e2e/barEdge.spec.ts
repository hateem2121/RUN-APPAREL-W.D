import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * VA-40 (visual audit, 2026-10-02), the website's half. The bar's EDGE is in the shared stylesheet
 * (packages/ui/src/notch.css), so the website's bar matches the garment pages'
 * (apps/viewer/e2e/barAutoHide.spec.ts asks them): since polish D12 (2026-10-04, the owner's choice)
 * that edge is the soft shadow alone, and VA-40's 1px hairline is gone. And since 24 Dec 2026 (owner,
 * D64: "on phones the bar hides on both") the bar LEAVES on a phone here too. The rule is one script,
 * packages/shared/src/barAutoHide.ts, whose every hold the garment pages' suite asks for; here is what
 * the website could break alone: not starting it, or a bar that is FIXED and not in the page flow.
 *
 * What would have to break for these to fail: a ring coming back or the soft shadow going on either
 * host, or the website's bar staying on a phone, not returning, leaving over its open menu, or leaving
 * on a computer.
 */

const BAR = 'header.notch-shell .notch'

async function openHome(page: Page) {
  await page.goto('/')
  await expect(page.locator(BAR)).toBeVisible()
}

test.describe('the bar’s edge is its soft shadow alone (polish D12) — the site', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${scheme}: one soft shadow, and no ring`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await openHome(page)
      const shadow = await page.locator(BAR).evaluate((bar) => getComputedStyle(bar).boxShadow)
      // The bar's own colour, pushed down as the menu opens to fill its corners (notch.css, "one
      // shape"), is a layer too: at rest it is 0px every way, so it paints nothing.
      const layers = shadow
        .split(/,(?![^(]*\))/)
        .map((layer) => layer.trim())
        .filter((layer) => !/ 0px 0px 0px 0px$/.test(layer))
      expect(layers, `the bar's shadow is not one layer: ${shadow}`).toHaveLength(1)
      expect(layers[0], 'the soft shadow is gone').toMatch(/0px 8px 24px/)
      expect(layers[0], 'a 1px ring is back').not.toMatch(/0px 0px 0px 1px/)
    })
  }
})

test.describe('on a phone the website’s bar leaves and returns, as the garment pages’ does (D64)', () => {
  const settled = (page: Page) =>
    page.evaluate(
      () =>
        new Promise<void>((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(() => done())),
          ),
        ),
    )
  const barAt = (page: Page) =>
    page.locator(BAR).evaluate((bar) => {
      const rect = bar.getBoundingClientRect()
      return { top: rect.top, bottom: rect.bottom, visibility: getComputedStyle(bar).visibility }
    })
  const scrollTo = (page: Page, y: number) => page.evaluate((to) => window.scrollTo(0, to), y)

  test.describe('on a touch phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    test.beforeEach(async ({ page, browserName }) => {
      test.skip(browserName === 'firefox', 'Firefox has no mobile emulation (isMobile)')
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await openHome(page)
      await scriptsHaveRun(page)
      expect(
        await page.evaluate(() => matchMedia('(hover: none)').matches),
        'the emulated phone reports hover — this test measures nothing',
      ).toBe(true)
    })

    test('it goes on the way down, cannot be focused while away, and is back on the way up', async ({
      page,
    }) => {
      await scrollTo(page, 700)
      await expect
        .poll(async () => (await barAt(page)).bottom, { message: 'the bar stayed on the screen' })
        .toBeLessThanOrEqual(0)
      expect((await barAt(page)).visibility).toBe('hidden')
      await scrollTo(page, 640)
      await expect
        .poll(async () => (await barAt(page)).top, { message: 'the bar did not come back' })
        .toBeGreaterThanOrEqual(0)
      expect((await barAt(page)).visibility).toBe('visible')
      await scrollTo(page, 1400)
      await expect.poll(async () => (await barAt(page)).bottom).toBeLessThanOrEqual(0)
      await scrollTo(page, 0)
      await expect
        .poll(async () => (await barAt(page)).top, { message: 'no bar at the top of the page' })
        .toBeGreaterThanOrEqual(0)
    })

    test('it never leaves over its open menu', async ({ page }) => {
      // Down and back up, one at a time: two scrolls in one frame are one scroll down to the page.
      await scrollTo(page, 400)
      await expect.poll(async () => (await barAt(page)).bottom).toBeLessThanOrEqual(0)
      await scrollTo(page, 300)
      await expect.poll(async () => (await barAt(page)).top).toBeGreaterThanOrEqual(0)
      await page.locator('.notch__menu-btn').click()
      await expect(page.locator('.notch__menu:popover-open')).toHaveCount(1)
      await scrollTo(page, 900)
      await scrollTo(page, 1400)
      await settled(page)
      expect((await barAt(page)).top, 'the bar left its open menu behind').toBeGreaterThanOrEqual(0)
    })
  })

  test('a menu still closing is not carried off by a bar that leaves', async ({ page }) => {
    // Outside Chrome's top layer the closing panel hangs from the bar if the bar has a transform.
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.setViewportSize({ width: 390, height: 844 })
    await openHome(page)
    await scriptsHaveRun(page)
    const tops = await page.evaluate(() => {
      const menu = document.querySelector('.notch__menu') as HTMLElement
      const top = () => Math.round(menu.getBoundingClientRect().top)
      menu.showPopover()
      const open = top()
      menu.hidePopover()
      document.querySelector('.notch-shell')?.setAttribute('data-bar-hidden', '')
      const closing = getComputedStyle(document.querySelector('.notch') as Element).transform
      return { open, closed: top(), closing }
    })
    expect(tops).toEqual({ open: 59, closed: 59, closing: 'none' })
  })

  test('on a computer it stays, however far the page scrolls', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openHome(page)
    await scriptsHaveRun(page)
    await scrollTo(page, 700)
    await scrollTo(page, 1400)
    await settled(page)
    await expect(page.locator('header.notch-shell')).not.toHaveAttribute('data-bar-hidden', /.*/)
    expect((await barAt(page)).top).toBeGreaterThanOrEqual(0)
  })
})

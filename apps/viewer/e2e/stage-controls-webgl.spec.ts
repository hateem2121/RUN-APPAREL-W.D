import { expect, type Page, test } from '@playwright/test'
import { waitForModel } from './faults'

/**
 * THE WHEEL BELONGS TO THE PAGE, CTRL/⌘ + WHEEL TO THE GARMENT (owner, 17 Dec 2026, theme B of
 * the visual audit). Before: a wheel over the 3D garment zoomed it and never scrolled the page,
 * 0 px over 15 ticks at 1440x900, so a visitor whose pointer rested on the garment could not
 * scroll on. Now a plain wheel or two-finger trackpad scroll moves the page, and Ctrl/⌘ + wheel,
 * or a trackpad pinch (which Chrome, Edge, Firefox and Safari on a Mac all send as a wheel with
 * `ctrlKey`, WebKit bug 230545 -> 225788), zooms. The first plain wheel shows a one-time hint.
 *
 * Real wheels only: `page.mouse.wheel` is a trusted, driver-made event that reaches model-viewer's
 * own listener, which is exactly what took the page's wheel before. Each test asserts the control
 * RESPONDED (the page moved, or the field of view changed), never only that nothing broke.
 */

async function readFov(page: Page): Promise<number> {
  return page.evaluate(() =>
    (
      document.querySelector('model-viewer') as HTMLElement & { getFieldOfView: () => number }
    ).getFieldOfView(),
  )
}

/** The garment's middle, a little off the exact centre where model-viewer hangs its pan dot. */
async function pointAtGarment(page: Page): Promise<void> {
  const box = await page.locator('.stage__canvas model-viewer').boundingBox()
  if (!box) throw new Error('no model-viewer box')
  await page.mouse.move(box.x + box.width / 2 - 20, box.y + box.height / 2 - 20)
}

test.describe('Garment page — the wheel scrolls the page, Ctrl/⌘ + wheel zooms (theme B)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await page.goto('/n001/wine')
    await waitForModel(page)
    // The stage must sit inside the window for the wheel to land on it.
    const top = await page
      .locator('.stage__canvas')
      .evaluate((el) => el.getBoundingClientRect().top)
    expect(top, 'the stage starts below the window').toBeLessThan(900)
  })

  test('ten wheel ticks over the garment scroll the page and leave the zoom alone', async ({
    page,
  }) => {
    await pointAtGarment(page)
    const fovBefore = await readFov(page)
    for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 100)
    await expect
      .poll(() => page.evaluate(() => window.scrollY), { message: 'the page did not scroll' })
      .toBeGreaterThan(0)
    // Long enough for a zoom to have started (model-viewer eases the camera over ~400 ms).
    await page.waitForTimeout(600)
    expect(await readFov(page), 'a plain wheel zoomed the garment').toBeCloseTo(fovBefore, 3)
  })

  for (const key of ['Control', 'Meta'] as const) {
    test(`${key} + wheel over the garment zooms it and does not scroll the page`, async ({
      page,
    }) => {
      await pointAtGarment(page)
      const fovBefore = await readFov(page)
      await page.keyboard.down(key)
      for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -100)
      await page.keyboard.up(key)
      await expect
        .poll(() => readFov(page), { message: `${key} + wheel did not zoom in` })
        .toBeLessThan(fovBefore - 0.5)
      expect(await page.evaluate(() => window.scrollY), `${key} + wheel scrolled the page`).toBe(0)
    })
  }

  test('the first plain wheel shows the zoom hint once, and a later wheel does not bring it back', async ({
    page,
  }) => {
    // Exactly these words: the page's idle hint ("DRAG TO ROTATE · ⌘/CTRL + SCROLL TO ZOOM") may
    // show later in the same spot, and is not this one coming back.
    const hint = page.locator('.stage__hint', { hasText: /^PINCH OR ⌘\/CTRL \+ SCROLL TO ZOOM$/ })
    await pointAtGarment(page)
    await page.mouse.wheel(0, 40)
    await expect(hint).toHaveText('PINCH OR ⌘/CTRL + SCROLL TO ZOOM')
    await expect(hint).toBeHidden({ timeout: 8_000 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await pointAtGarment(page)
    await page.mouse.wheel(0, 40)
    await page.waitForTimeout(500)
    await expect(hint).toBeHidden()
  })
})

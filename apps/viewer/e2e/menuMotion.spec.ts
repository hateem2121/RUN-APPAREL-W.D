import { expect, test } from '@playwright/test'
import { menuMotionFaults, sweepMenu } from '../../../scripts/menu-motion-probe.mjs'

/**
 * D64 (owner, 24 Dec 2026): the menu opens and closes as one shape, on the garment pages as on the
 * website (apps/cms/e2e/menuMotion.spec.ts has what was wrong and the rest of the cases: the stylesheet
 * is one, packages/ui/src/notch.css). What only this app can break is the bar IN THE PAGE FLOW: its
 * shell is sticky, not fixed, and the page beneath it must not move while the menu does.
 */
test.describe('the menu opens and closes as one shape (D64) — the garment pages', () => {
  for (const width of [320, 390, 834, 1440, 1920]) {
    test(`at ${width}px: one width, one direction, no row lost, every row in time`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/n001/wine')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.locator('.preloader')).toHaveCount(0)
      const stage = () =>
        page.locator('.stage-block').evaluate((band) => band.getBoundingClientRect().top)
      const top = await stage()
      const opening = await page.evaluate(sweepMenu, { opening: true })
      expect(menuMotionFaults(opening, { opening: true })).toEqual([])
      expect(await stage(), 'opening the menu moved the page').toBe(top)
      const closing = await page.evaluate(sweepMenu, { opening: false })
      expect(menuMotionFaults(closing, { opening: false })).toEqual([])
      expect(closing.after.seen, 'the menu is still on screen').toBe(false)
      expect(await stage(), 'closing the menu moved the page').toBe(top)
    })
  }
})

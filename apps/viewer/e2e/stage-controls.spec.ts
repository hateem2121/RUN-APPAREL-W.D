import { expect, test } from '@playwright/test'

/**
 * THE STEP-BUTTON TRAY IS GONE (owner, 17 Dec 2026, theme B of the visual audit). The ✥ Move
 * button opened rotate and pan pads ("Hold to rotate") beside zoom −, + and reset; PostHog showed
 * angry taps on them, because one tap turned the garment about a third of what a visitor
 * expected. FRONT, BACK and SIDE stay, and so does HD IMAGE, whose full-screen picture keeps its
 * own zoom and pan buttons: that is the one-finger route WCAG 2.2 SC 2.5.1 and 2.5.7 ask for.
 *
 * Runs in every engine: the row renders (disabled) during the download and in the poster branch's
 * HD-only form, so no WebGL is needed to see what it holds.
 */
test('the garment controls are FRONT, BACK, SIDE and HD IMAGE, with no step buttons', async ({
  page,
}) => {
  await page.goto('/n001/wine')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const plinth = page.locator('.stage__plinth')
  await expect(plinth.getByRole('button', { name: /^HD image/ })).toBeVisible()

  const names = await plinth
    .getByRole('button')
    .evaluateAll((buttons) =>
      buttons.map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim()),
    )
  const stepButton = /zoom|rotate|pan|move|reset/i
  expect(
    names.filter((n) => stepButton.test(n)),
    `step buttons are still there: ${names.join(' | ')}`,
  ).toEqual([])
  await expect(page.locator('#stage-move-tray')).toHaveCount(0)

  // FRONT / BACK / SIDE are there unless the stage fell back to a picture, which has no camera.
  const fallback = await page.locator('.stage__error:not([hidden])').count()
  if (!fallback) {
    for (const view of ['front', 'back', 'side']) {
      await expect(plinth.getByRole('button', { name: view, exact: true })).toBeVisible()
    }
  }
})

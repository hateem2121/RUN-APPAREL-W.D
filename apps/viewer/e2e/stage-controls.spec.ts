import { expect, test } from '@playwright/test'

/**
 * ONLY − AND + CAME BACK (owner, 22 Dec 2026). The step-button tray went on 17 Dec (theme B of the
 * visual audit): the ✥ Move button opened rotate and pan pads ("Hold to rotate") beside zoom and
 * reset; PostHog showed angry taps on them, because one tap turned the garment about a third of what
 * a visitor expected. FRONT, BACK and SIDE turn it; zooming had no way without a gesture, which WCAG
 * 2.2 SC 2.5.1 asks for. webgl.spec.ts holds that the two buttons really zoom.
 *
 * Runs in every engine: the row renders (disabled) during the download and in the poster branch's
 * HD-only form, so no WebGL is needed to see what it holds.
 */
test('the garment controls are FRONT, BACK, SIDE, − and +, and HD IMAGE, with no rotate or pan pad', async ({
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
  const stepButton = /rotate|pan|move|reset/i
  expect(
    names.filter((n) => stepButton.test(n)),
    `step buttons are still there: ${names.join(' | ')}`,
  ).toEqual([])
  await expect(page.locator('#stage-move-tray')).toHaveCount(0)

  // FRONT / BACK / SIDE are there unless the stage fell back to a picture, which has no camera.
  const fallback = await page.locator('.stage__error:not([hidden])').count()
  if (!fallback) {
    for (const view of ['front', 'back', 'side', 'Zoom out', 'Zoom in']) {
      await expect(plinth.getByRole('button', { name: view, exact: true })).toBeVisible()
    }
  }
})

/** Measured before the row was made to fit (22 Dec 2026): a second line cost the garment 50px. */
for (const [width, path] of [
  [320, '/n001/wine'],
  [375, '/n001/wine'],
  [390, '/n001/wine'],
  [390, '/ru/products/n001/wine'],
  [430, '/n001/wine'],
] as const) {
  test(`at ${width}px the controls stay on one line (${path})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto(path)
    const row = page.locator('.stage__controls')
    await expect(row).toBeVisible()
    test.skip((await row.locator('.stage__views').count()) === 0, 'no camera: HD IMAGE alone')
    await expect
      .poll(() =>
        row.evaluate(
          (el) =>
            new Set([...el.children].map((c) => Math.round(c.getBoundingClientRect().top))).size,
        ),
      )
      .toBe(1)
    const heights = await row
      .getByRole('button')
      .evaluateAll((buttons) => buttons.map((b) => Math.round(b.getBoundingClientRect().height)))
    expect(Math.min(...heights), 'a button is under the 44px target').toBeGreaterThanOrEqual(44)
  })
}

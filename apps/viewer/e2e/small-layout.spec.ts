import { expect, test } from '@playwright/test'

/**
 * Two small layout points of the visual audit of 17 Dec 2026 on a garment page, measured with
 * reduced motion on (the colours' reveal moves them 24px until it has run: viewer-layout rule).
 */
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
})

/** The arrow, the dots, and how far their boxes overlap, as the page stands. Runs in the page. */
const measureArrow = () => {
  const more = document.querySelector('.stage__more')?.getBoundingClientRect()
  const tabs = [...document.querySelectorAll('.colourway-tab')].map((tab) =>
    tab.getBoundingClientRect(),
  )
  if (!more) return null
  const overlap = Math.max(
    0,
    ...tabs.map(
      (tab) =>
        Math.max(0, Math.min(more.right, tab.right) - Math.max(more.left, tab.left)) &&
        Math.max(0, Math.min(more.bottom, tab.bottom) - Math.max(more.top, tab.top)),
    ),
  )
  return {
    overlap,
    more: { w: more.width, h: more.height },
    smallestTab: Math.min(...tabs.map((tab) => Math.min(tab.width, tab.height))),
  }
}

/*
 * The "More below" arrow sits in the band's reserve under the colours, 2px above the action bar.
 * With a 24px reserve its 44px tap area reached 10px up into the colour dots' 44px tap areas at
 * 320-520px, so a tap on a dot's lower edge could scroll the page instead. Owner's fix (17 Dec
 * 2026): 12px more reserve. Both stay 44px; neither box may touch the other.
 */
for (const width of [320, 390, 430, 520]) {
  test(`the "More below" arrow and the colour dots do not share a pixel at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 })
    // Every frame counts: with reduced motion the arrow once followed the bar's height a frame after
    // the dots did, 9px over them at 520px (23 Dec 2026).
    await page.addInitScript(`{
      const measure = ${measureArrow}
      window.__worst = 0
      const everyFrame = () => {
        window.__worst = Math.max(window.__worst, measure()?.overlap ?? 0)
        requestAnimationFrame(everyFrame)
      }
      requestAnimationFrame(everyFrame)
    }`)
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const m = await page.evaluate(measureArrow)
    expect(m, 'no "More below" arrow on the page').not.toBeNull()
    if (!m) return
    expect(m.overlap, 'the arrow’s tap area runs into a colour dot’s').toBe(0)
    expect(
      await page.evaluate(() => (window as unknown as { __worst: number }).__worst),
      'the arrow was painted over a colour dot for a moment',
    ).toBe(0)
    expect(Math.min(m.more.w, m.more.h)).toBeGreaterThanOrEqual(44)
    expect(m.smallestTab).toBeGreaterThanOrEqual(44)
  })
}

/*
 * One button, one size: "Ask about this garment" beside the garment and again in the contact section
 * lower down measured 44 and 48.6px (17 Dec 2026). The side column's 10px padding is the one its
 * height table was measured with, so the lower copy takes it.
 */
test('both "Ask about this garment" buttons are the same height on a computer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/n001/wine')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const heights = await page.evaluate(() =>
    [...document.querySelectorAll('.stage__contact .contact__ask, .contact__buttons .contact__ask')]
      .map((button) => button.getBoundingClientRect().height)
      .filter((height) => height > 0),
  )
  expect(heights, 'not both buttons were drawn').toHaveLength(2)
  expect(Math.abs((heights[0] ?? 0) - (heights[1] ?? 0)), heights.join(' vs ')).toBeLessThan(0.5)
  for (const height of heights) expect(height).toBeGreaterThanOrEqual(44)
})

/**
 * 25 Dec 2026: under 500px of height the band keeps no room for the scroll arrow (the bar that needs it
 * is gone), and the arrow lay over "Side" and "−", 20x30 and 18x30px at 320x256.
 */
for (const [width, height] of [
  [320, 256],
  [390, 480],
] as const) {
  test(`${width}x${height}: the scroll arrow covers no control`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/n001/wine')
    await expect(page.locator('.colourway-tab').first()).toBeVisible()
    await expect(page.locator('.stage__more')).toBeHidden()
  })
}

test('390x844: the scroll arrow is still there', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/n001/wine')
  await expect(page.locator('.stage__more')).toBeVisible()
})

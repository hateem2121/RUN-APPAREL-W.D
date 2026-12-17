import { expect, test } from '@playwright/test'

/**
 * The garment pages' scroll reveals take 400ms (owner, 17 Dec 2026, visual audit theme H): they took
 * `--slow`, 800ms, and NN/g puts an animation between 100 and 500ms. Read off the page as a visitor
 * gets it, so a rule that loses to another, or a token that resolves to something else, fails here.
 * Reduced motion still switches them off: nothing is hidden waiting for a reveal.
 */
const asAHuman = `Object.defineProperty(Navigator.prototype, 'webdriver', {
  get: () => false,
  configurable: true,
})`

test('with motion, a section rises over 400ms, and --slow keeps 800ms for its other uses', async ({
  page,
}) => {
  await page.addInitScript(asAHuman)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/n001/wine')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const found = await page.evaluate(() => {
    const revealed = [...document.querySelectorAll('[data-reveal]')]
    return {
      count: revealed.length,
      durations: [...new Set(revealed.map((el) => getComputedStyle(el).transitionDuration))],
      slow: getComputedStyle(document.documentElement).getPropertyValue('--slow').trim(),
    }
  })
  expect(
    found.count,
    'no [data-reveal] section on the page, so nothing was measured',
  ).toBeGreaterThan(0)
  // Two transitions, opacity and transform, each 400ms.
  expect(found.durations).toEqual(['0.4s, 0.4s'])
  // In ms whatever the spelling: the built CSS writes 800ms as ".8s".
  const ms = (value: string) =>
    value.endsWith('ms') ? Number.parseFloat(value) : Number.parseFloat(value) * 1000
  expect(ms(found.slow)).toBe(800)
})

test('with reduced motion, no section waits hidden for a reveal', async ({ page }) => {
  await page.addInitScript(asAHuman)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/n001/wine')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const hidden = await page.evaluate(() =>
    [...document.querySelectorAll('[data-reveal]')]
      .filter((el) => getComputedStyle(el).opacity !== '1')
      .map((el) => el.className),
  )
  expect(hidden).toEqual([])
})

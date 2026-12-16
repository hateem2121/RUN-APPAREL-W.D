import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * The factory page's new media (owner, 2026-12-09): stage 3 shows the cutting room where a drawn
 * panel stood since 2026-10-09, and stage 4 plays the embroidery film in place of the embroidery
 * photo (`StageFilm.tsx`), under the /products film's rules (`productsFilm.spec.ts`):
 *   - with scripting off the stage is complete: the film's still, with the photo's alt text, no film;
 *   - an ordinary visit plays it, muted, once the stage is on screen;
 *   - it stops the moment reduced motion is switched on;
 *   - it pauses when scrolled away and plays again on return;
 *   - it never starts under reduced motion, on Data Saver or under automation.
 */

/** As the site's other pieces: a test that wants the film lifts the automation flag. */
const asAVisitor = (page: Page) =>
  page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false })
  })

const stage = (page: Page, n: number) => page.locator('.factory-stage').nth(n - 1)
const film = (page: Page) => stage(page, 4).locator('video')
const isPlaying = (page: Page) =>
  film(page).evaluate(
    (video: HTMLVideoElement) => video.muted && !video.paused && video.currentTime > 0.1,
  )

test.describe('the factory page stages (2026-12-09)', () => {
  test.describe('with scripting off', () => {
    test.use({ javaScriptEnabled: false })

    test('stage 3 shows the cutting room and no drawn panel; stage 4 the film’s still, no film', async ({
      page,
    }) => {
      await page.goto('/inside-the-factory')
      await expect(stage(page, 3).locator('img[src^="/factory/cutting-"]')).toHaveCount(1)
      await expect(stage(page, 3).locator('.factory-panel')).toHaveCount(0)
      const still = stage(page, 4).locator('img[src^="/film/embroidery-"]')
      await expect(still).toHaveCount(1)
      await expect(still).toHaveAttribute('alt', /embroidery machine/)
      await expect(film(page)).toHaveCount(0)
    })
  })

  test.describe('an ordinary visit', () => {
    test.use({ reducedMotion: 'no-preference' })

    test('plays the film, muted, once stage 4 is on screen', async ({ page }) => {
      await asAVisitor(page)
      await page.goto('/inside-the-factory')
      await scriptsHaveRun(page)
      await stage(page, 4).scrollIntoViewIfNeeded()
      await expect(film(page)).toHaveCount(1)
      await expect.poll(() => isPlaying(page), { timeout: 10_000 }).toBe(true)
    })

    test('it stops the moment reduced motion is switched on', async ({ page }) => {
      await asAVisitor(page)
      await page.goto('/inside-the-factory')
      await scriptsHaveRun(page)
      await stage(page, 4).scrollIntoViewIfNeeded()
      await expect(film(page)).toHaveCount(1)
      await expect.poll(() => isPlaying(page), { timeout: 10_000 }).toBe(true)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await expect
        .poll(() => film(page).evaluate((video: HTMLVideoElement) => video.paused))
        .toBe(true)
    })

    test('it pauses when scrolled away and plays again on return', async ({ page }) => {
      await asAVisitor(page)
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.goto('/inside-the-factory')
      await scriptsHaveRun(page)
      await stage(page, 4).scrollIntoViewIfNeeded()
      await expect(film(page)).toHaveCount(1)
      await expect.poll(() => isPlaying(page), { timeout: 10_000 }).toBe(true)
      await page.evaluate(() => window.scrollTo(0, 0))
      await expect
        .poll(() => film(page).evaluate((video: HTMLVideoElement) => video.paused))
        .toBe(true)
      await stage(page, 4).scrollIntoViewIfNeeded()
      await expect
        .poll(() => film(page).evaluate((video: HTMLVideoElement) => !video.paused))
        .toBe(true)
    })

    test('never starts the film on Data Saver, and keeps the still', async ({ page }) => {
      await asAVisitor(page)
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
      })
      await page.goto('/inside-the-factory')
      await scriptsHaveRun(page)
      await stage(page, 4).scrollIntoViewIfNeeded()
      await page.waitForTimeout(1000)
      await expect(film(page), 'the film loaded although Data Saver was on').toHaveCount(0)
      await expect(stage(page, 4).locator('img[src^="/film/embroidery-"]')).toBeVisible()
    })
  })

  test.describe('under reduced motion', () => {
    test.use({ reducedMotion: 'reduce' })

    test('never starts the film, and keeps the still', async ({ page }) => {
      await asAVisitor(page)
      await page.goto('/inside-the-factory')
      await scriptsHaveRun(page)
      await stage(page, 4).scrollIntoViewIfNeeded()
      await page.waitForTimeout(1000)
      await expect(film(page)).toHaveCount(0)
      await expect(stage(page, 4).locator('img[src^="/film/embroidery-"]')).toBeVisible()
    })
  })

  test('under automation the film never starts by itself', async ({ page }) => {
    await page.goto('/inside-the-factory')
    await scriptsHaveRun(page)
    await stage(page, 4).scrollIntoViewIfNeeded()
    await page.waitForTimeout(1000)
    await expect(film(page)).toHaveCount(0)
  })
})

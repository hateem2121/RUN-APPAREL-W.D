import { expect, type Page, test } from '@playwright/test'

/**
 * A garment page opened while a release is still spreading (24 Dec 2026).
 *
 * The page came from the new version and its script's address was answered by a Cloudflare location
 * still on the old one, which does not have that file and sends the page's HTML with status 200
 * (Cloudflare, "Version skew and static assets"). Three openings of the live site ended on
 * PREPARING… for good within 17 s on 23 Dec 2026. The plant below is that exact answer.
 *
 * ⚠️ What this cannot show: a browser KEEPING the bad answer. The live site sent it with
 * `max-age=31536000, immutable`, and `context.route` turns the browser's cache off. The Cloudflare
 * rule in infra/cloudflare/viewer-missing-files.wear-run.com.json is the cure for that half, and
 * scripts/zone-security-probe.mjs reads it on the live site every day.
 */
const ENTRY = /\/assets\/index-[^/]*\.js$/
const KEY = 'run:entry-reload'

test.use({ serviceWorkers: 'block' })

async function openWithBadEntry(page: Page, badAnswers: number) {
  const seen = { bad: 0, pages: 0 }
  await page.context().route(ENTRY, async (route) => {
    if (seen.bad >= badAnswers) return route.continue()
    seen.bad++
    return route.fulfill({
      response: await route.fetch({ url: new URL('/', route.request().url()).href }),
    })
  })
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) seen.pages++
  })
  await page.clock.install()
  await page.goto('/n001/wine')
  return seen
}

/** The page has counted its nth failure, so its nth reload is waiting on the clock. */
const failed = (page: Page, times: number) =>
  expect
    .poll(() => page.evaluate((key) => sessionStorage.getItem(key), KEY).catch(() => null))
    .toBe(String(times))

test('a script the release has not brought yet costs two reloads, then the garment page is there', async ({
  page,
}) => {
  const seen = await openWithBadEntry(page, 2)
  await failed(page, 1)
  await page.clock.runFor(4_000).catch(() => {})
  await failed(page, 2)
  await page.clock.runFor(8_000).catch(() => {})

  await expect(page.locator('.stage')).toBeVisible({ timeout: 20_000 })
  expect(seen).toEqual({ bad: 2, pages: 3 })
})

test('a script that never comes stops after three reloads, never a loop', async ({ page }) => {
  const seen = await openWithBadEntry(page, Number.POSITIVE_INFINITY)
  for (const [i, wait] of [4_000, 8_000, 16_000].entries()) {
    await failed(page, i + 1)
    await page.clock.runFor(wait).catch(() => {})
    await expect.poll(() => seen).toEqual({ bad: i + 2, pages: i + 2 })
  }
  await page.clock.runFor(120_000)
  expect(seen).toEqual({ bad: 4, pages: 4 })
  await expect(page.locator('.preloader')).toBeVisible()
})

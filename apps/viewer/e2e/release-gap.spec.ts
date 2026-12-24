import { expect, type Page, test } from '@playwright/test'

/**
 * A garment page opened while a release is still spreading (23 Dec 2026).
 *
 * The page came from the new version and its script's address was answered by a Cloudflare location
 * still on the old one, which does not have that file and sends the page's HTML with status 200
 * (Cloudflare, "Version skew and static assets"). Three openings of the live site never got their
 * 3D while a release switched versions. The plant below is that exact answer.
 *
 * ⚠️ What this cannot show: a browser KEEPING the bad answer. The live site sent it with
 * `max-age=31536000, immutable`, and `context.route` turns the browser's cache off. The Cloudflare
 * rule in infra/cloudflare/viewer-missing-files.wear-run.com.json is the cure for that half, and
 * scripts/zone-security-probe.mjs asks the live site for it.
 */
const ENTRY = /\/assets\/index-[^/]*\.js$/

test.use({ serviceWorkers: 'block' })

type Answer = 'bad' | 'good' | 'held'

/** `answers(n)` says what the nth request for the page's script gets. */
async function open(page: Page, answers: (n: number) => Answer) {
  const seen = { asked: 0, pages: 0 }
  // Counted in the page, so "it failed" means the browser said so, not that an answer was sent.
  await page.addInitScript(() => {
    const w = window as unknown as { scriptErrors: number }
    w.scriptErrors = 0
    addEventListener(
      'error',
      (e) => e.target instanceof HTMLScriptElement && w.scriptErrors++,
      true,
    )
  })
  await page.context().route(ENTRY, async (route) => {
    const answer = answers(++seen.asked)
    if (answer === 'good') return route.continue()
    if (answer === 'bad') {
      const response = await route.fetch({ url: new URL('/', route.request().url()).href })
      return route.fulfill({ response })
    }
  })
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) seen.pages++
  })
  await page.clock.install()
  await page.goto('/n001/wine', { waitUntil: 'commit' })
  return seen
}

/** This page's own script has failed, and it is the nth page. */
async function failed(page: Page, seen: { pages: number }, nth: number) {
  await expect
    .poll(async () => {
      const errors = await page
        .evaluate(() => (window as unknown as { scriptErrors: number }).scriptErrors)
        .catch(() => 0)
      return { errors, pages: seen.pages }
    })
    .toEqual({ errors: 1, pages: nth })
}

test('a script the release has not brought yet costs two reloads, then the garment page is there', async ({
  page,
}) => {
  const seen = await open(page, (n) => (n <= 2 ? 'bad' : 'good'))
  await failed(page, seen, 1)
  await page.clock.runFor(4_000)
  await failed(page, seen, 2)
  await page.clock.runFor(8_000)

  await expect(page.locator('.stage')).toBeVisible({ timeout: 20_000 })
  expect(seen).toEqual({ asked: 3, pages: 3 })
})

test('a script that never comes stops after three reloads, never a loop', async ({ page }) => {
  const seen = await open(page, () => 'bad')
  for (const [i, wait] of [4_000, 8_000, 16_000].entries()) {
    await failed(page, seen, i + 1)
    await page.clock.runFor(wait)
  }
  await failed(page, seen, 4)
  await page.clock.runFor(120_000)
  // Real time for a fifth page to arrive if the limit were missing.
  await page.waitForTimeout(2_000)
  expect(seen).toEqual({ asked: 4, pages: 4 })
  await expect(page.locator('.preloader')).toBeVisible()
})

for (const [name, answer] of [
  ['after its script failed', 'bad'],
  ['while its script is still coming', 'held'],
] as const) {
  test(`a visitor who leaves the page ${name} is not pulled back`, async ({ page }) => {
    let arrive!: () => void
    const arrived = new Promise<void>((resolve) => {
      arrive = resolve
    })
    let asked = false
    await page.context().route('**/next-page', async (route) => {
      asked = true
      await arrived
      await route.fulfill({ contentType: 'text/html', body: '<h1>next page</h1>' })
    })
    const seen = await open(page, () => answer)
    if (answer === 'bad') await failed(page, seen, 1)
    else await expect.poll(() => seen.asked).toBe(1)

    await page.evaluate(() => {
      setTimeout(() => location.assign('/next-page'), 0)
    })
    await expect.poll(() => asked).toBe(true)
    // Real time, past the first reload's 4 s: Chromium runs no clock command while a page change waits.
    await page.waitForTimeout(5_000)
    arrive()

    await expect(page.locator('h1')).toHaveText('next page')
    expect(seen.pages, 'the garment page, then the next page').toBe(2)
  })
}

/**
 * Playwright switches the browser's back/forward cache off, so the two events of a real return are
 * sent by hand, as staleChunkReload.test.ts does. The clock never moves: only the return can reload.
 */
test('a visitor who comes back to the broken page with Back gets it whole', async ({ page }) => {
  const seen = await open(page, (n) => (n === 1 ? 'bad' : 'good'))
  await failed(page, seen, 1)
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500)
  await page.evaluate(() => {
    dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  })
  await expect.poll(() => seen).toEqual({ asked: 2, pages: 2 })
})

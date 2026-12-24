import { expect, type Page, test } from '@playwright/test'

/**
 * A garment page opened while a release is still spreading (23 Dec 2026).
 *
 * The page came from the new version and its script's address was answered by a Cloudflare location
 * still on the old one, which does not have that file and sends the page's HTML with status 200
 * (Cloudflare, "Version skew and static assets"). Three openings of the live site never got their
 * 3D while a release switched versions. The plant below is that exact answer.
 *
 * ⚠️ What this cannot show: the browser KEEPING the bad answer, which the live site sent with
 * `max-age=31536000, immutable`; `context.route` turns the browser's cache off. That half was
 * measured by hand (docs/RUNBOOK.md, "A garment page opened while a deploy is spreading").
 */
const ENTRY = /\/assets\/index-[^/]*\.js$/

test.use({ serviceWorkers: 'block' })

type Answer = 'html' | 'none' | 'good'

/** `asTag` is the page's own `<script>`; `asked` is the page asking for the same file again. */
async function open(page: Page, answers: { asTag: () => Answer; asked: () => Answer }) {
  const seen = { pages: 0, asked: 0 }
  await page.context().route(ENTRY, async (route) => {
    const tag = route.request().resourceType() === 'script'
    if (!tag) seen.asked++
    const answer = tag ? answers.asTag() : answers.asked()
    if (answer === 'good') return route.continue()
    if (answer === 'none') return route.abort('internetdisconnected')
    const response = await route.fetch({ url: new URL('/', route.request().url()).href })
    return route.fulfill({ response })
  })
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) seen.pages++
  })
  await page.clock.install()
  await page.goto('/n001/wine', { waitUntil: 'commit' })
  return seen
}

/**
 * The page's clock, a second at a time until `done`. One big jump raced the page: it could pass before
 * the last answer was read, so before the next ask was even waiting (WebKit and Chromium, 24 Dec 2026).
 */
const passTimeUntil = (page: Page, done: () => boolean | Promise<boolean>) =>
  expect
    .poll(
      async () => {
        if (await done()) return true
        await page.clock.runFor(1_000)
        return false
      },
      { intervals: [50], timeout: 20_000 },
    )
    .toBe(true)

for (const [name, missing] of [
  ['the release has not brought yet', 'html'],
  ['a lost connection stopped', 'none'],
] as const) {
  test(`a script ${name}: the page stays, and reloads once when the script is there`, async ({
    page,
  }) => {
    let there = false
    const answer = () => (there ? 'good' : missing)
    const seen = await open(page, { asTag: answer, asked: answer })
    await passTimeUntil(page, () => seen.asked === 3)
    expect(seen.pages, 'no reload while the script is missing').toBe(1)

    there = true
    await passTimeUntil(page, () => page.locator('.stage').isVisible())
    expect(seen).toEqual({ pages: 2, asked: 4 })
  })
}

test('a script that fails although its file is good stops after three reloads, never a loop', async ({
  page,
}) => {
  const seen = await open(page, { asTag: () => 'html', asked: () => 'good' })
  await expect.poll(() => seen).toEqual({ pages: 4, asked: 3 })
  await page.clock.runFor(120_000)
  // Real time for a fifth page to arrive if the limit were missing.
  await page.waitForTimeout(2_000)
  expect(seen).toEqual({ pages: 4, asked: 3 })
})

test('a visitor who taps a link is not pulled back, even where beforeunload is never sent', async ({
  page,
}) => {
  // An iPhone may send none (src/lib/sentry.ts), so the tap alone has to be enough.
  await page.addInitScript(() => {
    addEventListener('beforeunload', (event) => event.stopImmediatePropagation(), true)
  })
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
  let there = false
  const seen = await open(page, { asTag: () => 'html', asked: () => (there ? 'good' : 'html') })
  await expect.poll(() => seen.asked).toBe(1)

  await page.evaluate(() => {
    const link = document.createElement('a')
    link.href = '/next-page'
    document.body.append(link)
    link.click()
  })
  await expect.poll(() => asked).toBe(true)
  there = true
  // Real time, past the next ask at 4 s: Chromium runs no clock command while a page change waits.
  await page.waitForTimeout(5_000)
  arrive()

  await expect(page.locator('h1')).toHaveText('next page')
  expect(seen.pages, 'the garment page, then the next page').toBe(2)
})

test('a tap that leaves nowhere, like Email, only puts the reload off', async ({ page }) => {
  let there = false
  const answer = () => (there ? 'good' : 'html')
  const seen = await open(page, { asTag: answer, asked: answer })
  await expect.poll(() => seen.asked).toBe(1)
  await page.evaluate(() => document.body.click())
  there = true
  // The second ask, 4 s on, finds the script but is within 10 s of the tap; the third is not.
  await passTimeUntil(page, () => page.locator('.stage').isVisible())
  expect(seen.pages).toBe(2)
  expect(seen.asked, 'the ask within 10 s of the tap did not reload').toBeGreaterThanOrEqual(3)
})

import { expect, type Page, test } from './offlineMedia'

/**
 * The Journal's topic filter on a phone (audit WEB-15, 30 Nov 2026). Live, `/journal` and
 * `/ru/journal` were 197 and 201 px wider than a 320 px screen, the only 2 of 229 pages that were:
 * `.journal-filter` is a fieldset, which is as wide as its content unless told otherwise, and it
 * lacked the `min-inline-size: 0` its twin `.sport-filter` carries (site.css). A second gap showed
 * once the first was fixed: each chip holds a hidden radio (`.visually-hidden`, absolutely placed),
 * and without the `position: relative` the sport chip carries, Chromium and WebKit placed the radios
 * outside the scrolling row, 475-579 px past the screen (Firefox did not). Each half has its control.
 *
 * No test could see it, because the filter is drawn only when the posts span two topics or more
 * (`JournalIndex.tsx`) and the seed had no posts. It seeds one post per topic now
 * (`src/seed/seed.ts`, `seedJournalPosts`): five chips and "All", the widest filter there is.
 * `journal.spec.ts` adds and removes a post of its own while this runs, which leaves the topics
 * the same.
 */
const HUBS = ['/journal', '/ru/journal'] as const
const WIDTHS = [320, 375] as const

/** The filter as the seed draws it: fail loudly in CI, where the seed must have drawn it. */
async function openHub(page: Page, path: string, width: number) {
  await page.setViewportSize({ width, height: 700 })
  expect((await page.goto(path))?.status()).toBe(200)
  const chips = await page.locator('.journal-filter label').count()
  if (chips < 3) {
    if (process.env.CI) {
      throw new Error(`${path} drew ${chips} topic chips; the CI seed publishes one post per topic`)
    }
    test.skip(true, 'this database has no Journal posts in two topics (run `pnpm seed:cms`)')
  }
  return chips
}

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test.describe('the Journal filter fits a phone', () => {
  for (const path of HUBS) {
    for (const width of WIDTHS) {
      test(`${path} at ${width}px does not scroll sideways`, async ({ page }) => {
        expect(await openHub(page, path, width)).toBe(6)
        expect(await sideways(page), 'px of sideways scroll').toBeLessThanOrEqual(1)
      })
    }
  }

  // 25 Dec 2026: with the system's high contrast on, the chosen topic looked exactly like the others.
  test('the chosen topic is filled in forced colours, and its focus ring is another thing', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === 'webkit', 'WebKit reports forced colours but replaces none (CO-09)')
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
    await openHub(page, '/journal', 375)
    const look = (index: number) =>
      page
        .locator('.journal-filter__chip')
        .nth(index)
        .evaluate((chip) => {
          const { backgroundColor, outlineStyle } = getComputedStyle(chip)
          return { backgroundColor, outlineStyle }
        })
    const [chosen, other] = [await look(0), await look(1)]
    expect(chosen.backgroundColor).not.toBe(other.backgroundColor)
    expect(chosen.outlineStyle).toBe('none')
    await page.keyboard.press('Tab')
    await page.locator('.journal-filter__input').first().focus()
    expect((await look(0)).outlineStyle).toBe('solid')
  })

  test('NEGATIVE CONTROL: the fieldset’s own width put back scrolls the page sideways', async ({
    page,
  }) => {
    // A fieldset's default minimum is its content's width (`min-content`): the state before the fix.
    await openHub(page, '/journal', 320)
    await page.addStyleTag({
      content: '.journal-filter { min-inline-size: min-content !important }',
    })
    expect(await sideways(page), 'the planted fault must be visible here').toBeGreaterThan(50)
  })

  test('NEGATIVE CONTROL: a chip that no longer holds its radio scrolls the page sideways', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === 'firefox', 'Firefox keeps the radios inside the row either way')
    await openHub(page, '/journal', 320)
    await page.addStyleTag({ content: '.journal-filter__chip { position: static !important }' })
    expect(await sideways(page), 'the planted fault must be visible here').toBeGreaterThan(50)
  })
})

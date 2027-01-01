import { FAMILY_PAGES } from '../src/lib/familyPages'
import { expect, type Page, test } from './offlineMedia'

/**
 * The buyer pages stay short, and their samples open (D75, owner, 31 Dec 2026: "many empty spaces that
 * just make the page longer", then "too plain, too much text").
 *
 * What would have to break for these to fail: a block of words opened out again or a new one added to all
 * twelve pages; a page wider than its screen; a sample that opens only once scripts have run, runs off a
 * small phone, or will not close.
 *
 * The garments are left out of the length: their number is the catalogue's, and CI's database holds one.
 * On 1 Jan 2027, with the 60 live garments, the clients' quotes and the fits, the rest of the longest page took
 * 6,250px on a phone and 4,473px on a computer (`main` less the garments); live that day it was 7,500 to
 * 11,000px on a phone.
 */
const LIMITS = [
  { width: 390, height: 844, most: 6400 },
  { width: 1440, height: 900, most: 4600 },
] as const

const wordsHeight = (page: Page) =>
  page.evaluate(() => {
    const height = (selector: string) =>
      document.querySelector(selector)?.getBoundingClientRect().height ?? 0
    return height('main') - height('#garments')
  })

for (const { width, height, most } of LIMITS) {
  test(`every buyer page keeps to ${most}px beside its garments at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height })
    for (const { path } of FAMILY_PAGES) {
      await page.goto(path)
      expect(await wordsHeight(page), path).toBeLessThan(most)
      const sideways = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(sideways, `${path} scrolls sideways`).toBeLessThanOrEqual(0)
    }
    // NEGATIVE CONTROL: every answer opened out, as the page stood until D75, is caught.
    await page.goto('/custom-activewear-manufacturer')
    await page.evaluate(() => {
      for (const fold of document.querySelectorAll('details')) fold.open = true
    })
    expect(await wordsHeight(page)).toBeGreaterThan(most)
  })
}

test.describe('a sample, with scripting off, on the smallest phone', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 568 } })

  test('opens on a tap inside the screen, with a way to its guide, and closes', async ({
    page,
  }) => {
    // CI's one garment is a Sportswear tee whose words name polyester and elastane.
    await page.goto('/custom-activewear-manufacturer')
    const sample = page.locator('.sample').first()
    const card = page.locator('.sample-card').first()
    await expect(card).toBeHidden()
    await sample.click()
    await expect(card).toBeVisible()
    const box = await card.boundingBox()
    expect(box?.x).toBeGreaterThanOrEqual(0)
    expect(box?.y).toBeGreaterThanOrEqual(0)
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320)
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(568)
    await expect(card.locator('a[href^="/guides/"]')).toHaveCount(1)
    await card.getByRole('button', { name: 'Close' }).click()
    await expect(card).toBeHidden()
  })
})

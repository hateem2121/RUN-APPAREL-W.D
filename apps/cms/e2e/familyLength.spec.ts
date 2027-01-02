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

/**
 * The open card left the keyboard on the page behind it: the focus stayed on the tile, and after Close, Tab
 * went to tiles the card covered (Loop, 2 Jan 2027). The browser opens it as a modal now, still with no script.
 */
test.describe('an open sample and the keyboard', () => {
  const open = async (page: Page) => {
    await page.goto('/custom-activewear-manufacturer')
    await page.locator('.sample').first().focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.sample-card').first()).toBeVisible()
  }

  test('Tab stays in the card, and Escape gives the focus back to its tile', async ({
    page,
    browserName,
  }) => {
    await open(page)
    const behind = () =>
      page.evaluate(() => {
        const at = document.activeElement
        return !!at && at !== document.body && !at.closest('.sample-card')
      })
    expect(await behind(), 'on opening').toBe(false)
    for (let press = 1; press <= 6; press++) {
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
      expect(await behind(), `after ${press} presses of Tab`).toBe(false)
    }
    await page.keyboard.press('Escape')
    await expect(page.locator('.sample-card').first()).toBeHidden()
    await expect(page.locator('.sample').first()).toBeFocused()
  })

  // The focus went to the first link, under the picture, and on a phone held sideways the card opened
  // scrolled to its foot with the picture out of sight (2 Jan 2027). It goes to the card's body now.
  test('on a phone held sideways it opens at its picture', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 })
    await open(page)
    const card = page.locator('.sample-card').first()
    await expect(card.locator('.sample-card__body')).toBeFocused()
    expect(await card.evaluate((each) => each.scrollHeight > each.clientHeight)).toBe(true)
    expect(await card.evaluate((each) => each.scrollTop)).toBe(0)
  })

  test('a press outside the card closes it', async ({ page }) => {
    await open(page)
    await page.mouse.click(4, 4)
    await expect(page.locator('.sample-card').first()).toBeHidden()
  })

  // Safari 26.2 to 27.2 opens the modal and does not know `closedby`; every browser here does (2 Jan 2027).
  test('a press outside closes it in a browser without `closedby` too, and a press inside does not', async ({
    page,
  }) => {
    await page.goto('/custom-activewear-manufacturer')
    await page.evaluate(() => {
      for (const card of document.querySelectorAll('dialog')) card.removeAttribute('closedby')
    })
    const card = page.locator('.sample-card').first()
    await page.locator('.sample').first().click()
    await card.locator('.sample-card__name').click()
    await expect(card).toBeVisible()
    await page.mouse.click(4, 4)
    await expect(card).toBeHidden()
  })

  test('a browser without the new button commands still opens and closes it', async ({ page }) => {
    await page.goto('/custom-activewear-manufacturer')
    // What such a browser sees: attributes it does not know, so only `popovertarget` is left to act.
    await page.evaluate(() => {
      for (const button of document.querySelectorAll('[commandfor]')) {
        button.removeAttribute('command')
        button.removeAttribute('commandfor')
      }
    })
    const card = page.locator('.sample-card').first()
    await page.locator('.sample').first().click()
    await expect(card).toBeVisible()
    await card.getByRole('button', { name: 'Close' }).click()
    await expect(card).toBeHidden()
  })

  test('its guide link opens the guide, and the page there answers', async ({ page }) => {
    await open(page)
    const link = page.locator('.sample-card').first().locator('a[href^="/guides/"]')
    const href = await link.getAttribute('href')
    await link.click()
    await expect(page).toHaveURL(new RegExp(`${href}$`))
    await page.locator('.notch__menu-btn').click()
    await expect(page.locator('#site-menu, [popover]:popover-open').first()).toBeVisible()
  })

  /*
   * The site draws its own pointer and hides the browser's. It rose above the phone menu, a popover (F5), but
   * not above a modal dialog, so over an open card there was no pointer at all (branch review, 2 Jan 2027).
   */
  test('the pointer is drawn above the open card', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false })
    })
    await page.goto('/custom-activewear-manufacturer')
    await page.locator('.cursor-ring').waitFor({ state: 'attached' })
    await page.locator('html:not([data-preload])').waitFor({ state: 'attached' })
    const sample = page.locator('.sample').first()
    await sample.scrollIntoViewIfNeeded()
    await sample.click()
    await expect(page.locator('.sample-card').first()).toBeVisible()
    const lifted = () =>
      page.evaluate(() =>
        ['.cursor-dot', '.cursor-ring'].map(
          (each) => document.querySelector(each)?.matches(':popover-open') ?? false,
        ),
      )
    await expect.poll(lifted).toEqual([true, true])
    await page.keyboard.press('Escape')
    await expect.poll(lifted).toEqual([false, false])
  })

  // Tab in a card soon reaches the guide's link, and focus is what makes our links fetch their whole page
  // ahead: every card opened would have drawn and sent a guide nobody asked for.
  test('opening a card does not fetch its guide', async ({ page }) => {
    await page.goto('/custom-activewear-manufacturer')
    await page.waitForLoadState('networkidle')
    const card = page.locator('.sample-card').first()
    // Only the card's own: the mouse on its way may cross another guide's link, which may fetch (CI, 2 Jan 2027).
    const guide = (await card.locator('a[href^="/guides/"]').getAttribute('href')) ?? ''
    expect(guide).toMatch(/^\/guides\//)
    const fetched: string[] = []
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === guide) fetched.push(request.url())
    })
    await page.locator('.sample').first().click()
    await expect(card).toBeVisible()
    // First the card's garment list (2 Jan 2027), then the guide's link.
    const tab = test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab'
    await page.keyboard.press(tab)
    await expect(card.locator('summary')).toBeFocused()
    await page.keyboard.press(tab)
    await expect(card.locator('a[href^="/guides/"]')).toBeFocused()
    await page.waitForTimeout(1000)
    expect(fetched).toEqual([])
  })
})

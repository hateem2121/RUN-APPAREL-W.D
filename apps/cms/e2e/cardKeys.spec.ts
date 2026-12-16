import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * A garment card is three Tab stops, and every colour is still reachable by keyboard (audit of
 * 28 Nov 2026, owner's yes the same day).
 *
 * /products took 476 Tab presses, 9 a card across 48 cards: the picture, the two arrows, the name and
 * five dots. Now the showing picture, the name, and the dots as ONE stop whose arrow keys move and
 * choose (`dotKeyTarget`, lib/cardGallery.ts); the arrows are the mouse's (`tabIndex={-1}`).
 *
 * What breaks this: the arrows or every dot back in the Tab order (the count goes up); a roving stop
 * that lands on a dot that is not the chosen one; arrow keys that move focus without choosing, or
 * choose without moving focus; Home/End ignored; a stop lost, so the name or the dots can no longer
 * be reached at all.
 */

const tabKey = (browserName: string) => (browserName === 'webkit' ? 'Alt+Tab' : 'Tab')

const multiColourCard = (page: Page) =>
  page.locator('.product-grid > .product-card', { has: page.locator('.card-gallery__dot') }).first()

async function openProducts(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/products')
  await scriptsHaveRun(page)
  if ((await multiColourCard(page).count()) === 0) {
    if (process.env.CI) throw new Error('no card with colours on /products, and CI seeds one')
    test.skip(true, 'no garment with colours in this local database')
  }
  await page.waitForFunction(() => {
    const slide = document.querySelector('.product-grid .card-gallery__slide')
    return !!slide && Object.keys(slide).some((key) => key.startsWith('__reactProps'))
  })
  await page.mouse.move(2, 2)
}

/** What the keyboard is on, named by its class, or `outside` once focus has left the card. */
const focusIn = (page: Page) =>
  multiColourCard(page).evaluate((card) => {
    const el = document.activeElement
    if (!el || !card.contains(el)) return 'outside'
    return String(el.className).split(' ')[0]
  })

test('a garment card is four Tab stops: its picture, its name, its colours and its inquiry link', async ({
  page,
  browserName,
}) => {
  await openProducts(page)
  const card = multiColourCard(page)
  // Arrives by the key: a script's `focus()` is not keyboard focus in every engine.
  await card.locator('.card-gallery__slide[tabindex="0"]').focus()
  await page.keyboard.press(`Shift+${tabKey(browserName)}`)
  await page.keyboard.press(tabKey(browserName))
  const stops = [await focusIn(page)]
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press(tabKey(browserName))
    const at = await focusIn(page)
    if (at === 'outside') break
    stops.push(at)
  }
  expect(stops).toEqual([
    'card-gallery__slide',
    'product-card__link',
    'card-gallery__dot',
    'product-card__ask',
  ])
  // The arrows are still there for the mouse, only out of the Tab order.
  await expect(card.locator('.card-gallery__arrow')).toHaveCount(2)
  for (const arrow of await card.locator('.card-gallery__arrow').all()) {
    await expect(arrow).toHaveAttribute('tabindex', '-1')
  }
})

test('the arrow keys, Home and End move between the colours and choose each one', async ({
  page,
  browserName,
}) => {
  await openProducts(page)
  const card = multiColourCard(page)
  const dots = card.locator('.card-gallery__dot')
  const count = await dots.count()
  await card.locator('.product-card__link').focus()
  await page.keyboard.press(`Shift+${tabKey(browserName)}`)
  await page.keyboard.press(tabKey(browserName))
  await page.keyboard.press(tabKey(browserName))
  // The stop lands on the chosen colour.
  await expect(dots.nth(0)).toBeFocused()
  await expect(dots.nth(0)).toHaveAttribute('aria-pressed', 'true')

  const expectChosen = async (index: number) => {
    await expect(dots.nth(index)).toBeFocused()
    await expect(dots.nth(index)).toHaveAttribute('aria-pressed', 'true')
    await expect(dots.nth(index)).toHaveAttribute('tabindex', '0')
    // Exactly one dot in the Tab order.
    await expect(card.locator('.card-gallery__dot[tabindex="0"]')).toHaveCount(1)
    // The card's viewer and inquiry links both follow the chosen colour, as a press does.
    const slug = await card.locator('.card-gallery__slide').nth(index).getAttribute('href')
    await expect(card.locator('.product-card__link')).toHaveAttribute('href', slug ?? '')
    const parts = (slug ?? '').split('/').filter(Boolean)
    const productSlug = parts[parts.length - 2] ?? ''
    const colourSlug = parts[parts.length - 1] ?? ''
    await expect(card.locator('.product-card__ask')).toHaveAttribute(
      'href',
      `/contact?garment=${encodeURIComponent(productSlug)}&colour=${encodeURIComponent(colourSlug)}#inquiry`,
    )
  }

  await page.keyboard.press('ArrowRight')
  await expectChosen(1)
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expectChosen(count - 1)
  await page.keyboard.press('Home')
  await expectChosen(0)
  await page.keyboard.press('End')
  await expectChosen(count - 1)

  // Tab moves from the dots to the card inquiry link, then leaves the card; Shift+Tab comes back.
  await page.keyboard.press(tabKey(browserName))
  expect(await focusIn(page)).toBe('product-card__ask')
  await page.keyboard.press(tabKey(browserName))
  expect(await focusIn(page)).toBe('outside')
  await page.keyboard.press(`Shift+${tabKey(browserName)}`)
  expect(await focusIn(page)).toBe('product-card__ask')
  await page.keyboard.press(`Shift+${tabKey(browserName)}`)
  await expect(dots.nth(count - 1)).toBeFocused()
})

test('arrow keys on a focused slide move focus to the visible colourway', async ({
  page,
  browserName,
}) => {
  await openProducts(page)
  const card = multiColourCard(page)
  const strip = card.locator('.card-gallery')
  const slides = card.locator('.card-gallery__slide')
  expect(await slides.count()).toBeGreaterThan(1)

  // Arrive by keyboard so focus matches a real visitor tabbing onto the showing slide.
  await card.locator('.card-gallery__slide[tabindex="0"]').focus()
  await page.keyboard.press(`Shift+${tabKey(browserName)}`)
  await page.keyboard.press(tabKey(browserName))
  await expect(slides.nth(0)).toBeFocused()

  const expectVisibleSlideFocused = async (index: number) => {
    const target = slides.nth(index)
    await expect(target).toBeFocused()
    await expect(target).toHaveAttribute('tabindex', '0')
    await expect(card.locator('.card-gallery__slide[tabindex="0"]')).toHaveCount(1)
    const href = await target.getAttribute('href')
    expect(href).toBeTruthy()
    await expect(card.locator('.product-card__link')).toHaveAttribute('href', href ?? '')
    await expect
      .poll(async () => {
        const [stripBox, slideBox] = await Promise.all([strip.boundingBox(), target.boundingBox()])
        if (!stripBox || !slideBox) return false
        return (
          slideBox.x >= stripBox.x - 1 &&
          slideBox.x + slideBox.width <= stripBox.x + stripBox.width + 1
        )
      })
      .toBe(true)
  }

  await page.keyboard.press('ArrowRight')
  await expectVisibleSlideFocused(1)
  await page.keyboard.press('ArrowLeft')
  await expectVisibleSlideFocused(0)
})

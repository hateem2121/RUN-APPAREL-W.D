import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * Loop's zoom, text-size and high-contrast findings (30 Dec 2026), each in the condition a reader has:
 * 400% zoom of a 1280 x 1024 screen is 320 x 256 CSS pixels; large text is the browser's own font size
 * (`Page.setFontSizes`: a stylesheet cannot move an `em` media query, textSize.spec.ts); high contrast
 * is `forced-colors`. Every number in a comment was measured on the live site that day.
 */
const ZOOMED = { width: 320, height: 256 }

async function bigText(page: Page, browserName: string) {
  test.skip(browserName !== 'chromium', 'Page.setFontSizes is a CDP command')
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } })
}

/**
 * The chosen pill with the live hoodie's longest colour name, in the room a phone leaves it: this
 * database's "Wine" is one short word, which no size of text can cut.
 */
const longName = (page: Page) =>
  page.locator('.proof__pill[aria-checked="true"]').evaluate((pill) => {
    const name = pill.querySelector('span')
    if (name) name.textContent = 'Black Cherry / Cranberry'
    pill.setAttribute('data-wrap', '')
    ;(pill as HTMLElement).style.setProperty('--pill', '150px')
  })

/** WebKit says it matches and repaints nothing (apps/viewer/e2e/audit-guards.spec.ts, CO-09). */
async function highContrast(page: Page, path: string) {
  await page.emulateMedia({ forcedColors: 'active' })
  await page.goto(path)
  const forced = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('div'))
    probe.style.backgroundColor = 'rgb(4, 5, 6)'
    const shown = getComputedStyle(probe).backgroundColor
    probe.remove()
    return shown !== 'rgb(4, 5, 6)'
  })
  test.skip(!forced, 'this engine does not emulate forced colours')
  await scriptsHaveRun(page)
}

test.describe('at 400% zoom', () => {
  test.use({ viewport: ZOOMED })

  test('no fade lies over the order steps, and a phone keeps its own', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('/')
    const fade = () =>
      page
        .locator('.site-section:has(> .order-stages)')
        .evaluate((section) => getComputedStyle(section, '::after').height)
    expect(await fade(), 'it was 120px of the 256').toBe('0px')
    // The control: an upright iPhone SE in Safari still has the fade the owner chose.
    await page.setViewportSize({ width: 375, height: 553 })
    expect(await fade()).toBe('120px')
  })

  for (const path of ['/', '/ru/contact'])
    test(`${path}: the certificate card stays on the screen and its last link can be reached`, async ({
      page,
    }) => {
      // A section still sliding in moves the button from under the click.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(path)
      await scriptsHaveRun(page)
      await page.locator('.cert__trigger').first().click()
      const card = page.locator('.cert__popover')
      await expect(card).toBeVisible()
      // Its height, not its place: Firefox may move the page under an open card.
      await expect
        .poll(() => card.evaluate((element) => element.getBoundingClientRect().height), 'was 336px')
        .toBeLessThan(256)
      const link = card.locator('.cert__popover-link')
      await link.scrollIntoViewIfNeeded()
      await expect(link).toBeInViewport({ ratio: 0.9 })
    })

  test('a link’s card stays on the screen', async ({ page, isMobile }) => {
    test.skip(isMobile, 'the card opens for a mouse or the keyboard')
    await page.goto('/case-studies')
    await scriptsHaveRun(page)
    await expect(page.locator('html')).toHaveAttribute('data-link-cards', 'ready')
    await page
      .locator('main a.prose__link[href="/guides/how-to-vet-a-clothing-manufacturer"]')
      .first()
      .focus()
    const card = page.locator('.link-preview')
    await expect(card).toBeVisible()
    await expect
      .poll(() => card.evaluate((element) => element.getBoundingClientRect().top), 'it was -79px')
      .toBeGreaterThanOrEqual(-1)
  })
})

test('the Russian case studies page describes a guide in Russian', async ({ page }) => {
  await page.goto('/ru/case-studies')
  await scriptsHaveRun(page)
  await expect(page.locator('html')).toHaveAttribute('data-link-cards', 'ready')
  await page.locator('main a.prose__link[href*="/guides/"]').first().focus()
  await expect(page.locator('.link-preview__title')).toHaveText(/[а-яё]/i)
})

/** Words a reader SEES in one footer block that lie on another block's; the ones for screen readers do not count. */
const wordsOnWords = () => {
  const blocks = [...document.querySelectorAll('.footer-block')].map((block) => {
    const seen: { text: string; box: DOMRect }[] = []
    const walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
    while (walk.nextNode()) {
      const text = walk.currentNode.textContent?.trim()
      if (!text || walk.currentNode.parentElement?.closest('.visually-hidden')) continue
      const range = document.createRange()
      range.selectNodeContents(walk.currentNode)
      for (const box of range.getClientRects()) seen.push({ text: text.slice(0, 24), box })
    }
    return seen
  })
  const hit = (a: DOMRect, b: DOMRect) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4
  return blocks.flatMap((block, i) =>
    block.flatMap((one) =>
      blocks
        .slice(i + 1)
        .flat()
        .filter((other) => hit(one.box, other.box))
        .map((other) => `${one.text} / ${other.text}`),
    ),
  )
}

test.describe('with the browser’s text at twice the size', () => {
  // From 1920px the footer's box used to stop growing while its words did not.
  for (const width of [768, 1024, 1280, 1440, 1920, 2560])
    test(`${width}px: no footer words lie on another block’s`, async ({ page, browserName }) => {
      await bigText(page, browserName)
      await page.setViewportSize({ width, height: 900 })
      const over: string[] = []
      for (const path of ['/contact', '/ru/contact']) {
        await page.goto(path)
        await page.evaluate(() => document.fonts.ready)
        over.push(...(await page.evaluate(wordsOnWords)))
      }
      expect(over, 'live it was up to 14').toEqual([])
    })

  /** How far an element's SEEN words run past its own top or bottom edge. */
  const spill = (page: Page, selector: string) =>
    page.locator(selector).evaluateAll((elements) =>
      elements
        .filter((element) => element.checkVisibility())
        .map((element) => {
          const box = element.getBoundingClientRect()
          const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
          let over = 0
          while (walk.nextNode()) {
            if (walk.currentNode.parentElement?.closest('.visually-hidden')) continue
            const range = document.createRange()
            range.selectNodeContents(walk.currentNode)
            const words = range.getBoundingClientRect()
            over = Math.max(over, words.bottom - box.bottom, box.top - words.top)
          }
          return Math.round(over)
        }),
    )

  for (const path of ['/', '/ru'])
    for (const width of [320, 390, 1280])
      test(`${path} at ${width}px: the chosen colour’s name is whole`, async ({
        page,
        browserName,
      }) => {
        await bigText(page, browserName)
        await page.setViewportSize({ width, height: 900 })
        await page.goto(path)
        await scriptsHaveRun(page)
        await expect(page.locator('.proof__pills')).toHaveAttribute('data-measured', '')
        await longName(page)
        for (const over of await spill(page, '.proof__pill[aria-checked="true"]'))
          expect(
            over,
            'it was cut by 9px; 2 is the font’s own room above its letters',
          ).toBeLessThanOrEqual(2)
      })

  for (const path of ['/contact', '/ru/contact'])
    test(`${path}: the form’s buttons hold their words`, async ({ page, browserName }) => {
      await bigText(page, browserName)
      await page.setViewportSize({ width: 390, height: 900 })
      await page.goto(path)
      for (const over of await spill(page, '.inquiry-form .site-actions .btn'))
        expect(over, 'they ran 11px out').toBeLessThanOrEqual(0)
    })
})

test('at twice the text size the five families are not squeezed into the wide screen’s row', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const columns = () =>
    page
      .locator('.family-grid')
      .evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').length)
  // The control: at the usual size the row is what this screen has.
  expect(await columns()).toBe(5)
  await bigText(page, browserName)
  await page.reload()
  expect(await columns(), 'the names broke into "SP / OR / TS"').toBe(2)
})

for (const path of ['/', '/ru'])
  for (const width of [320, 390])
    test(`${path} at ${width}px, twice the text size: the contact bar’s words stay in their buttons`, async ({
      page,
      browserName,
    }) => {
      await bigText(page, browserName)
      await page.setViewportSize({ width, height: 800 })
      await page.goto(path)
      const over = await page.locator('.site-action-bar .btn').evaluateAll((buttons) =>
        buttons.map((button) => {
          const box = button.getBoundingClientRect()
          const walk = document.createTreeWalker(button, NodeFilter.SHOW_TEXT)
          let most = 0
          while (walk.nextNode()) {
            if (walk.currentNode.parentElement?.closest('.visually-hidden')) continue
            const range = document.createRange()
            range.selectNodeContents(walk.currentNode)
            const words = range.getBoundingClientRect()
            most = Math.max(most, words.right - box.right, box.left - words.left)
          }
          return Math.round(most)
        }),
      )
      expect(over).toHaveLength(2)
      for (const px of over)
        expect(px, '"CONVERSATION" ran out of its button').toBeLessThanOrEqual(0)
    })

test('a reader’s own text spacing does not cut the chosen colour’s name', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await page.goto('/')
  await scriptsHaveRun(page)
  await expect(page.locator('.proof__pills')).toHaveAttribute('data-measured', '')
  await longName(page)
  // WCAG 1.4.12's own values.
  await page.addStyleTag({
    content:
      '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important }',
  })
  const pill = page.locator('.proof__pill[aria-checked="true"]')
  await expect
    .poll(() =>
      pill.evaluate((element) => {
        const name = element.querySelector('span')?.getBoundingClientRect()
        const box = element.getBoundingClientRect()
        return name ? Math.max(name.bottom - box.bottom, box.top - name.top) : Number.NaN
      }),
    )
    .toBeLessThanOrEqual(0.5)
})

test.describe('in high contrast', () => {
  for (const path of ['/', '/ru'])
    test(`${path}: the works’ link to the factory page is seen and takes the keyboard`, async ({
      page,
    }) => {
      await highContrast(page, path)
      // Drawn only from the CMS's `worksCoordinates`, which this database does not hold (worksSlab.spec.ts
      // builds it too): the markup FactsBento.tsx draws.
      await page.locator('.ship-map').evaluate((map) => {
        if (map.querySelector('.ship-map__pin')) return
        map.insertAdjacentHTML(
          'beforeend',
          '<a class="ship-map__pin" href="/inside-the-factory" style="--pin-x: 70%; --pin-y: 45%"><span class="ship-map__dot" aria-hidden="true"></span><span class="ship-map__name">Sialkot<span class="ship-map__arrow" aria-hidden="true"> →</span></span></a>',
        )
      })
      const link = page.locator('.ship-map__pin')
      await link.scrollIntoViewIfNeeded()
      await expect(link).toBeVisible()
      await expect(link.locator('.ship-map__name')).toBeVisible()
      await link.focus()
      await expect(link).toBeFocused()
    })

  test('the chosen colour looks different while the keyboard is on it', async ({ page }) => {
    await highContrast(page, '/')
    const pill = page.locator('.proof__pill[aria-checked="true"]')
    await pill.scrollIntoViewIfNeeded()
    const ring = () => pill.evaluate((element) => getComputedStyle(element).outlineStyle)
    expect(await ring(), 'the choice itself is a fill, never a ring').toBe('none')
    await pill.focus()
    await page.keyboard.press('ArrowRight')
    await expect.poll(ring).toBe('solid')
  })
})

test.describe('the picker’s search', () => {
  for (const forced of [false, true])
    test(`the option the arrows are on wears a ring${forced ? ', in high contrast too' : ''}`, async ({
      page,
    }) => {
      if (forced) await highContrast(page, '/contact')
      else {
        await page.goto('/contact')
        await scriptsHaveRun(page)
      }
      const search = page.getByRole('combobox', { name: /garment/i }).first()
      await search.fill('n0')
      await search.press('ArrowDown')
      const on = page.locator('.garment-picker__popup--search [aria-selected="true"]')
      await expect(on).toHaveCount(1)
      expect(await on.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('solid')
    })
})

/** Lime on paper is 1.11 to 1, so a chosen button's edge has to carry the choice (WCAG 1.4.11: 3 to 1). */
test('a chosen subject has an edge that can be seen on paper', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/contact')
  await scriptsHaveRun(page)
  await page.locator('.inquiry-form__more-summary').click()
  const answer = page.locator('.inquiry-form__answer').first()
  await answer.locator('input').check()
  // The colour change is over, or the edge read is the one it is leaving.
  await expect(answer).toHaveCSS('background-color', 'rgb(205, 243, 69)')
  await page.waitForTimeout(400)
  const ratio = () =>
    answer.evaluate((element) => {
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) return 0
      const light = (colour: string) => {
        context.fillStyle = colour
        context.fillRect(0, 0, 1, 1)
        const [r = 0, g = 0, b = 0] = [...context.getImageData(0, 0, 1, 1).data].map((value) => {
          const c = value / 255
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const a = light(getComputedStyle(element).borderTopColor)
      const b = light(getComputedStyle(document.body).backgroundColor)
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    })
  await expect.poll(ratio, 'it was 1.11').toBeGreaterThanOrEqual(3)
})

import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * The access-and-polish findings of the look-and-feel audit of 28 Nov 2026 (section 8), each read
 * the way a visitor meets it. What breaks each test:
 * - forced colours (Windows High Contrast): a colour dot painted the system colour again, so five
 *   dots look alike (measured live: 40 of 40 card dots `rgb(255, 255, 255)`);
 * - the climate badge in the footer and the press downloads doing nothing under a resting pointer;
 * - the five "More →" links on /faq named "More" alike in a screen reader's list of links;
 * - a control without `touch-action: manipulation` (a phone waits to see if a tap is a double tap);
 * - the home page's colour pill cutting its name on a 320px phone ("Bay Leaf / Matcha" read
 *   "LEAF / MATCH").
 */

const swatchesOf = (page: Page, selector: string, pseudo: string | null) =>
  page
    .locator(selector)
    .evaluateAll(
      (all, which) => all.map((el) => getComputedStyle(el, which).backgroundColor),
      pseudo,
    )

test.describe('forced colours keep each colour dot its own colour', () => {
  test.use({ forcedColors: 'active' })

  test('the product cards’ dots', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit does not emulate forced colours')
    await page.goto('/products')
    await scriptsHaveRun(page)
    const dots = page.locator('.card-gallery__dot')
    if ((await dots.count()) < 2) test.skip(true, 'no card with more than one colour here')
    expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true)
    const painted = await swatchesOf(page, '.card-gallery__dot', '::before')
    const wanted = await dots.evaluateAll((all) =>
      all.map((el) => (el as HTMLElement).style.getPropertyValue('--swatch').trim()),
    )
    // Each dot is drawn in the colour its button carries, so two different colours never match.
    const distinctWanted = new Set(wanted.filter(Boolean).map((hex) => hex.toLowerCase())).size
    expect(new Set(painted).size).toBeGreaterThanOrEqual(Math.min(distinctWanted, 2))
  })

  test('the home page’s colour pills', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit does not emulate forced colours')
    await page.goto('/')
    await scriptsHaveRun(page)
    const pills = page.locator('.proof__pill i')
    if ((await pills.count()) < 2) test.skip(true, 'no garment with colours on the home page here')
    const painted = await swatchesOf(page, '.proof__pill i', null)
    expect(new Set(painted).size, 'every dot drew the same system colour').toBeGreaterThan(1)
  })
})

test.describe('a resting pointer changes what it rests on', () => {
  for (const [path, selector] of [
    ['/', 'a.footer-commitment'],
    ['/press', 'a.press-photos__download'],
  ] as const) {
    test(`${selector} on ${path}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(path)
      await scriptsHaveRun(page)
      const canHover = await page.evaluate(
        () => matchMedia('(hover: hover) and (pointer: fine)').matches,
      )
      test.skip(!canHover, 'this browser has no hovering pointer')
      const target = page.locator(selector).first()
      if ((await target.count()) === 0) test.skip(true, `no ${selector} in this local database`)
      await target.scrollIntoViewIfNeeded()
      const look = () =>
        target.evaluate((el) => {
          const s = getComputedStyle(el)
          return [s.color, s.outlineColor, s.textDecorationColor, s.backgroundColor].join(' ')
        })
      await page.mouse.move(0, 0)
      const rest = await look()
      await target.hover()
      await expect.poll(look, { timeout: 2_000 }).not.toBe(rest)
    })
  }
})

test('each "More" link on /faq says which answer it opens', async ({ page }) => {
  await page.goto('/faq')
  const links = page.locator('a.faq-most__more')
  await expect(links).toHaveCount(5)
  const names = await links.evaluateAll((all) => all.map((a) => (a.textContent ?? '').trim()))
  expect(new Set(names).size, 'two links share a name').toBe(5)
  // The name still starts with the word a visitor sees and says (WCAG 2.5.3).
  for (const link of await links.all()) {
    await expect(link).toHaveAccessibleName(/^More\b/)
    await expect(link.locator('[aria-hidden="true"]')).toHaveText('→')
  }
})

test('every control answers a tap at once: touch-action is manipulation', async ({ page }) => {
  await page.goto('/contact')
  const counts = await page.evaluate(() => {
    const controls = [
      ...document.querySelectorAll('a[href], button, summary, label, select, input, textarea'),
    ]
    const slow = controls.filter((el) => getComputedStyle(el).touchAction !== 'manipulation')
    return { all: controls.length, slow: slow.map((el) => el.outerHTML.slice(0, 80)) }
  })
  expect(counts.all).toBeGreaterThan(10)
  expect(counts.slow).toEqual([])
})

test('the chosen colour pill shows its whole name on a 320px phone', async ({
  page,
  browserName,
}) => {
  test.skip(browserName === 'firefox', 'Firefox refuses a mobile context; the layout is CSS')
  await page.setViewportSize({ width: 320, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await scriptsHaveRun(page)
  const pills = page.locator('.proof__pill')
  const count = await pills.count()
  if (count < 2) {
    // CI seeds N001 with five colours, and the home page draws one pill each, so fewer than two is
    // the regression there, never an empty catalogue (audit XAP-08, 30 Nov 2026: this skipped
    // quietly in CI). A local database with no garment may skip.
    if (process.env.CI) throw new Error(`${count} colour pill(s) on the home page; CI seeds five`)
    test.skip(true, 'no garment with colours on the home page here')
  }
  // The longest names the live hoodie carries (read 28 Nov 2026), written into the first pill.
  const names = ['Black Cherry / Cranberry', 'Duck Egg / Bluebell', 'Bay Leaf / Matcha']
  await pills.first().scrollIntoViewIfNeeded()
  for (const name of names) {
    await pills
      .first()
      .locator('span')
      .evaluate((el, text) => {
        el.textContent = text
      }, name)
    await pills.first().click()
    // Measured again after the name changed (ProofShowcase.tsx watches each name's size).
    await expect(pills.first()).toHaveAttribute('aria-checked', 'true')
    await expect
      .poll(() =>
        pills.first().evaluate((pill) => {
          const span = pill.querySelector('span')
          if (!span) return 'no name'
          const box = pill.getBoundingClientRect()
          // Word by word: a space ending a wrapped line hangs past the edge and is no letter.
          const text = span.firstChild
          if (!text || text.nodeType !== Node.TEXT_NODE) return 'no text'
          const cut: string[] = []
          for (const word of (text.textContent ?? '').matchAll(/\S+/g)) {
            const range = document.createRange()
            range.setStart(text, word.index ?? 0)
            range.setEnd(text, (word.index ?? 0) + word[0].length)
            // 1.5px up and down: a range's box is the font's whole content area (about 1.3em for
            // IBM Plex Mono) where its line is 1.2em, so three lines' boxes pass 44px while their
            // letters do not. Across, the edge is exact.
            for (const r of range.getClientRects())
              if (
                r.width > 0 &&
                (r.left < box.left - 0.5 ||
                  r.right > box.right + 0.5 ||
                  r.top < box.top - 1.5 ||
                  r.bottom > box.bottom + 1.5)
              )
                cut.push(word[0])
          }
          // A word broken across two lines is cut too: it shows two pieces.
          for (const word of (text.textContent ?? '').matchAll(/\S+/g)) {
            const range = document.createRange()
            range.setStart(text, word.index ?? 0)
            range.setEnd(text, (word.index ?? 0) + word[0].length)
            if (range.getClientRects().length > 1) cut.push(`${word[0]} (broken)`)
          }
          return cut.join(', ')
        }),
      )
      .toBe('')
  }
  // And the row still fits the screen.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})

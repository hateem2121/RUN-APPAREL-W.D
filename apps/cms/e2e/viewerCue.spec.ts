import { expect, type Page, test } from './offlineMedia'
import {
  measureContrastInPage,
  parseCssColour,
  relativeLuminance,
  worstRatio,
} from '../../../scripts/contrast-rules.mjs'

/**
 * XS-09 — every link to the 3D viewer says it opens the 3D viewer, legibly, in both themes.
 *
 * A card on this site opens a different host: the viewer that printed QR tags lead to.
 * Measured live 2026-09-17, nothing on any of the 16 cards said so, although
 * docs/DECISIONS-BETA-WEBSITE.md D2 described its guard as checking exactly that. The owner
 * chose the caption "Opens the 3D viewer ↗" the same day; src/publicSite.test.ts pins the
 * source, and this pins what a visitor gets.
 *
 * The arrow is aria-hidden and followed by U+FE0E, so the rendered text is the words, a
 * space, the arrow and that selector.
 */
const CUE = 'Opens the 3D viewer \u{2197}\u{FE0E}'
// The garment folder since the domain move (2026-09-28). The listing (`/products`) and
// its family filters (`/products?family=`) have no slash after the folder, so never match.
const VIEWER_LINKS = 'a[href*="/products/"]'

/**
 * Emulate AFTER a navigation, then navigate again: Firefox drops emulation set on
 * about:blank (measured 2026-09-07, legibility.spec.ts). The ground's luminance is the
 * control that the scheme really applied: the light ground reads about 0.86, the dark 0.01.
 */
async function settle(page: Page, path: string, scheme: 'light' | 'dark') {
  await page.goto(path)
  await page.emulateMedia({
    colorScheme: scheme,
    reducedMotion: 'reduce',
    contrast: 'no-preference',
  })
  await page.goto(path)
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const ground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const luminance = relativeLuminance(parseCssColour(ground).rgb)
  if (scheme === 'dark') {
    expect(luminance, `${path} did not render dark (${ground})`).toBeLessThan(0.2)
  } else {
    expect(luminance, `${path} did not render light (${ground})`).toBeGreaterThan(0.5)
  }
}

test.describe('XS-09 — every link to the 3D viewer says so', () => {
  for (const path of ['/products', '/'] as const) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`${path} ${scheme}: the caption is on every such link, and legible`, async ({
        page,
      }) => {
        await settle(page, path, scheme)
        const links = page.locator(VIEWER_LINKS)
        const count = await links.count()
        if (count === 0) {
          if (process.env.CI) {
            throw new Error(
              `${path} links to no garment. CI seeds a published one with posters (ci.yml → ` +
                '"Seed the database the public-site suite reads"), so this is the regression, ' +
                'not an empty catalogue.',
            )
          }
          test.skip(true, 'no published garment with a poster in this local database')
        }

        for (let index = 0; index < count; index += 1) {
          const link = links.nth(index)
          const cue = link.locator('.viewer-cue')
          await expect(cue, `link ${index + 1} on ${path} does not say where it goes`).toHaveCount(
            1,
          )
          expect(await cue.innerText()).toBe(CUE)
          await expect(link).toHaveAccessibleName(/Opens the 3D viewer/)
          // The arrow is decoration: a screen reader hears the words once and no symbol.
          await expect(link).not.toHaveAccessibleName(/\u{2197}/u)
        }
        // Nothing else wears the caption; it would promise a destination it does not have.
        await expect(page.locator('.viewer-cue')).toHaveCount(count)

        /*
         * ⚠️ A PRODUCT TICKET'S OWN CAPTION SHOWS ONLY WHILE THE TICKET IS OPEN (polish D3b, X9: the
         * owner's "the rest appears when the card opens"; on a phone it is never on show, M1). Closed,
         * it is transparent, and the probe multiplies opacity up the tree into 1:1, so each ticket is
         * opened, by a resting pointer as a visitor opens it, and its caption measured then. Every
         * other caption, the pictures' hidden ones included, is measured as it stands.
         */
        const OPENING = '.product-card__more .viewer-cue'
        const rows = await page.evaluate(measureContrastInPage, {
          selector: `.viewer-cue:not(${OPENING})`,
          part: 'text' as const,
        })
        const tickets = page.locator('.product-card:has(.product-card__more)')
        for (let index = 0; index < (await tickets.count()); index += 1) {
          await tickets.nth(index).hover()
          const opened = tickets.nth(index).locator(OPENING)
          await expect.poll(() => opened.evaluate((cue) => getComputedStyle(cue).opacity)).toBe('1')
          rows.push(
            ...(await page.evaluate(measureContrastInPage, {
              selector: `.product-card:hover ${OPENING}`,
              part: 'text' as const,
            })),
          )
        }
        expect(rows).toHaveLength(count)
        const failing = rows
          .filter((row) => worstRatio(row) < 4.5)
          .map((row) => `${row.label} ${worstRatio(row).toFixed(2)}:1`)
        expect(failing, `${scheme}: the caption is text and needs 4.5:1 (WCAG 1.4.3)`).toEqual([])
      })
    }
  }

  /*
   * Two rules used `--ink`, which never flips, on grounds that do: under the mouse the garment's
   * name read 1.00:1 in dark mode, and the range box's outline 1.09:1 (live site, 23 Dec 2026).
   */
  for (const scheme of ['light', 'dark'] as const) {
    test(`/ ${scheme}: the garment's name under the mouse and the range box's outline show`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await settle(page, '/', scheme)
      const link = page.locator('.proof__link')
      if ((await link.count()) === 0) {
        if (process.env.CI) throw new Error('no garment on the home page, and CI seeds one')
        test.skip(true, 'no published garment in this local database')
      }
      const caption = link.locator('.proof__caption')
      const atRest = await caption.evaluate((el) => getComputedStyle(el).color)
      await link.hover()
      await expect(caption).not.toHaveCSS('color', atRest)
      const name = await page.evaluate(measureContrastInPage, {
        selector: '.proof__link:hover .proof__caption',
        part: 'text' as const,
      })
      const boxes = await page.evaluate(measureContrastInPage, {
        selector: '.family-card__cue',
        part: 'border' as const,
      })
      expect(name).toHaveLength(1)
      expect(boxes.length).toBeGreaterThan(0)
      for (const row of name) expect(worstRatio(row), row.label).toBeGreaterThanOrEqual(4.5)
      for (const row of boxes) expect(worstRatio(row), row.label).toBeGreaterThanOrEqual(3)
    })
  }

  test('the contrast probe fails a planted pale caption (negative control)', async ({ page }) => {
    await page.goto('/products')
    /*
     * ⚠️ PLANT UNTIL IT STAYS (2026-09-26). `goto` returns at `load`, and React can still be
     * hydrating <main> then: a node it did not render is dropped, and the probe found nothing —
     * "the planted caption was not measured" on CI's Chromium once (run 36149983039). Each poll
     * re-plants if the node is gone and measures; a planted caption that survives hydration is
     * the one the assertion below is about.
     */
    const plantAndMeasure = async () => {
      await page.evaluate(() => {
        if (document.querySelector('.planted-cue')) return
        const planted = document.createElement('span')
        planted.className = 'planted-cue'
        planted.textContent = 'planted'
        planted.style.color = '#e9e7e2'
        document.querySelector('main')?.append(planted)
      })
      const [measured] = await page.evaluate(measureContrastInPage, {
        selector: '.planted-cue',
        part: 'text' as const,
      })
      return measured
    }
    let row: Awaited<ReturnType<typeof plantAndMeasure>>
    await expect
      .poll(
        async () => {
          row = await plantAndMeasure()
          return Boolean(row)
        },
        { message: 'the planted caption was not measured', timeout: 5_000 },
      )
      .toBe(true)
    if (!row) throw new Error('the planted caption was not measured')
    expect(
      worstRatio(row),
      'a pale grey on the light ground did not read as a failure',
    ).toBeLessThan(1.5)
  })
})

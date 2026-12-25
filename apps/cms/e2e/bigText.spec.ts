import { FAMILY_PAGES } from '../src/lib/familyPages'
import { FAQ_PATHS } from '../src/lib/faqs'
import { GUIDES } from '../src/lib/guides'
import { expect, test } from './offlineMedia'

/**
 * Text at twice the size on the narrowest phone (site check-up, 2026-10-22): with the root font at
 * 200% on a 320px screen, the footer's tab, the home page's specs, the careers path and the about
 * page's people cards ran off the side, 22 to 143px of sideways scroll, in WebKit, Firefox and
 * Chromium. A reader who sets large text is reading at that size on every page, so every page that
 * carries one of those parts is held here. Text set through the root, as a browser's minimum or
 * default font size does; a page zoom changes the viewport instead.
 */
const ENGLISH = [
  '/',
  '/contact',
  '/products',
  '/about',
  '/faq',
  '/guides',
  '/careers',
  '/privacy',
  '/terms',
  '/policies',
  '/glossary',
  '/press',
]
/**
 * The Russian twins (29 Nov 2026): Russian words run longer than English ones, and at twice the
 * size `/ru/about` scrolled 18px sideways, `/ru/guides` 39px and `/ru/careers` 20px (the live site
 * 65, 39 and 39px on 28 Nov) while every English page passed, because none of them was held here.
 * Legal, policy, glossary and press routes (12 Dec 2026): `/privacy` and `/ru/privacy` scrolled
 * 166px, `/ru/terms` 29px, `/ru/policies` 36px, `/ru/glossary` 42px and `/ru/press` 42px until
 * `.legal` and `.see-also__groups` gained `minmax(0, 1fr)` bounds and long-form/lead terms gained
 * `overflow-wrap: anywhere`.
 */
const PAGES = [...ENGLISH, ...ENGLISH.map((path) => (path === '/' ? '/ru' : `/ru${path}`))]

const sideways = (page: import('@playwright/test').Page) =>
  page.evaluate(async () => {
    await document.fonts.ready
    return document.documentElement.scrollWidth - document.documentElement.clientWidth
  })

async function sidewaysAtDoubleText(
  page: import('@playwright/test').Page,
  path: string,
  plant?: string,
) {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(path)
  await page.addStyleTag({ content: `html { font-size: 200% !important } ${plant ?? ''}` })
  return sideways(page)
}

test.describe('twice-size text on a 320px phone', () => {
  for (const path of PAGES) {
    test(`${path} does not scroll sideways`, async ({ page }) => {
      expect(await sidewaysAtDoubleText(page, path), 'px of sideways scroll').toBeLessThanOrEqual(1)
    })
  }

  test('NEGATIVE CONTROL: the footer tab set back to one line scrolls the page sideways', async ({
    page,
  }) => {
    const spill = await sidewaysAtDoubleText(
      page,
      '/contact',
      // On the label: its own `text-wrap: balance` turns wrapping back on under a tab set to nowrap.
      '.site-footer__tab-label { white-space: nowrap !important }',
    )
    expect(spill, 'the check cannot see a label running off the screen').toBeGreaterThan(1)
  })
})

/**
 * Every guide, on a phone, a tablet and a small laptop (25 Dec 2026): 39 of the 60 scrolled sideways at
 * twice the size, 13 of them English, while the pages above were held at a phone's width only. The free
 * template's button ran up to 62px off at 768px, a two-column table in a half-width column up to 243px
 * at 900px, and a long name in the list of sources 21px at 320px. One load for each page, then the widths.
 *
 * The same day all 149 pages of the website were measured. The other 17 that scrolled were Russian: the
 * 12 manufacturer pages, three FAQ topics and /inside-the-factory up to 46px at 320px, each from one
 * long word in a grid, and /about up to 124px at 900px. Those pages are held here too.
 */
const HELD = [
  ...GUIDES.map((guide) => guide.path),
  ...FAMILY_PAGES.map((page) => page.path),
  ...FAQ_PATHS,
  '/about',
  '/inside-the-factory',
]
test.describe('twice-size text: every long page, phone to small laptop', () => {
  for (const path of HELD.flatMap((page) => [page, `/ru${page}`]))
    test(`${path} does not scroll sideways`, async ({ page }) => {
      expect
        .soft(await sidewaysAtDoubleText(page, path), 'px of sideways scroll at 320px')
        .toBeLessThanOrEqual(1)
      for (const width of [768, 900, 1024]) {
        await page.setViewportSize({ width, height: 900 })
        expect
          .soft(await sideways(page), `px of sideways scroll at ${width}px`)
          .toBeLessThanOrEqual(1)
      }
    })

  test('the About page’s order steps run across at the normal size, and down at twice it', async ({
    page,
  }) => {
    const columns = () =>
      page
        .locator('.about-order')
        .evaluate((steps) => getComputedStyle(steps).gridTemplateColumns.split(' ').length)
    await page.setViewportSize({ width: 900, height: 900 })
    await page.goto('/ru/about')
    expect(await columns()).toBe(4)
    await page.addStyleTag({ content: 'html { font-size: 200% !important }' })
    expect(await columns()).toBe(1)
  })

  for (const [what, width, plant] of [
    [
      'the template button held beside its words',
      768,
      '.guide-template-callout__panel { flex-wrap: nowrap !important } .guide-template-callout__action { flex-shrink: 0 }',
    ],
    [
      'a table that cannot see its own width',
      1024,
      '.guide-table-wrap { container-type: normal !important }',
    ],
  ] as const)
    test(`NEGATIVE CONTROL: ${what} scrolls the page sideways`, async ({ page }) => {
      await sidewaysAtDoubleText(page, '/ru/guides/fabric-and-garment-testing', plant)
      await page.setViewportSize({ width, height: 900 })
      expect(await sideways(page), 'the check cannot see it').toBeGreaterThan(1)
    })
})

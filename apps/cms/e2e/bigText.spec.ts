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

/** The words of a heading that stand on two lines. Runs in the page, so it uses nothing from this file. */
const splitWords = (heading: Element) => {
  const split: string[] = []
  const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    for (const word of (node.textContent ?? '').matchAll(/[^\s\u00ad-]+/g)) {
      const range = document.createRange()
      range.setStart(node, word.index)
      range.setEnd(node, word.index + word[0].length)
      const tops = [...range.getClientRects()].map((box) => Math.round(box.top))
      if (Math.max(...tops) - Math.min(...tops) > 8) split.push(word[0])
    }
  return split
}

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

/**
 * The title and the footer's question stayed 69px and 52px at 1280px while the text around them doubled
 * (Loop, 1 Jan 2027). They grow now, by nothing at the usual size, and no word is cut (D76).
 */
test.describe('the title and the footer’s question grow with the text', () => {
  const PLANT = '.site-hero .display--hero, .footer-q { font-size: 69px !important }'
  for (const path of [
    '/',
    '/ru',
    '/contact',
    '/ru/contact',
    '/custom-sports-accessories-manufacturer',
  ])
    test(path, async ({ page }) => {
      await page.goto(path)
      const read = () =>
        Promise.all(
          ['.site-hero .display--hero', '.footer-q'].map(async (selector) => ({
            size: await page
              .locator(selector)
              .first()
              .evaluate((heading) => Number.parseFloat(getComputedStyle(heading).fontSize)),
            split: await page.locator(selector).first().evaluate(splitWords),
          })),
        )
      await page.evaluate(() => document.fonts.ready)
      for (const width of [320, 390, 600, 768, 1280, 1920]) {
        await page.setViewportSize({ width, height: 900 })
        const [title, question] = await read()
        const double = await page.addStyleTag({ content: 'html { font-size: 200% !important }' })
        const [bigTitle, bigQuestion] = await read()
        expect(bigTitle?.split, `${width}: the title`).toEqual([])
        expect(bigQuestion?.split, `${width}: the question`).toEqual([])
        expect(bigTitle?.size, `${width}: the title`).toBeGreaterThanOrEqual(title?.size ?? 0)
        // 1.35x until 2 Jan 2027; the title now grows up to its column.
        if (width === 1280) expect(bigTitle?.size).toBeGreaterThan((title?.size ?? 0) * 1.4)
        if (width >= 390 && width < 1920)
          expect(bigQuestion?.size, `${width}: the question`).toBeGreaterThan(
            (question?.size ?? 0) * 1.2,
          )
        await double.evaluate((style) => (style as HTMLStyleElement).remove())
      }
    })

  // Section headings outside `SectionHeading` grew 1.25x (Loop, 2 Jan 2027). At 1440px they double,
  // and the ones fitted to a narrow box split no word there or on a phone.
  for (const [path, selector] of [
    ['/', '.fact__value'],
    ['/inside-the-factory', '.factory-run__stat'],
  ] as const)
    test(`${path} ${selector} grows with the text, and splits no word`, async ({ page }) => {
      await page.goto(path)
      await page.evaluate(() => document.fonts.ready)
      const heading = page.locator(selector).first()
      const size = () => heading.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize))
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 900 })
        const usual = await size()
        const double = await page.addStyleTag({ content: 'html { font-size: 200% !important }' })
        if (width === 1440) expect(await size()).toBeGreaterThan(usual * 1.9)
        for (const each of await page.locator(selector).all())
          expect(await each.evaluate(splitWords), `${width}px`).toEqual([])
        await double.evaluate((style) => (style as HTMLStyleElement).remove())
      }
    })

  test('NEGATIVE CONTROL: a title held at one size is seen', async ({ page }) => {
    await page.goto('/')
    await page.addStyleTag({ content: PLANT })
    const size = () =>
      page.locator('.site-hero .display--hero').evaluate((el) => getComputedStyle(el).fontSize)
    const before = await size()
    await page.addStyleTag({ content: 'html { font-size: 200% !important }' })
    expect(await size()).toBe(before)
  })
})

/**
 * At 1200px and wider a topic is one line: name, first questions, count. With the text at 200% the count
 * stood up to 62px over the questions, and "CERTIFICATIONS" lost its last letter to a second line (D77).
 */
test.describe('the FAQ topics at twice the text', () => {
  for (const path of ['/faq', '/ru/faq'])
    test(`${path}: the three columns keep apart, and no topic is split`, async ({ page }) => {
      await page.goto(path)
      await page.evaluate(() => document.fonts.ready)
      // At the usual text every row's questions start on one line down the page.
      await page.setViewportSize({ width: 1440, height: 900 })
      const starts = await page
        .locator('.faq-topics__questions')
        .evaluateAll((all) => all.map((each) => each.getBoundingClientRect().left))
      expect(Math.max(...starts) - Math.min(...starts), 'px between two rows').toBeLessThanOrEqual(
        1,
      )
      await page.addStyleTag({ content: 'html { font-size: 200% !important }' })
      for (const width of [1200, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 })
        const gaps = await page.locator('.faq-topics__link').evaluateAll((links) =>
          links.flatMap((link) => {
            const words = (selector: string) => {
              const range = document.createRange()
              range.selectNodeContents(link.querySelector(selector) as Element)
              const boxes = [...range.getClientRects()]
              return {
                left: Math.min(...boxes.map((box) => box.left)),
                right: Math.max(...boxes.map((box) => box.right)),
              }
            }
            const questions = words('.faq-topics__questions')
            return [
              words('.faq-topics__count').left - questions.right,
              questions.left - words('.faq-topics__name').right,
            ]
          }),
        )
        expect(gaps.length).toBeGreaterThan(0)
        expect(Math.min(...gaps), `${width}: px between two columns`).toBeGreaterThanOrEqual(32)
        for (const name of await page.locator('.faq-topics__name').all())
          expect(await name.evaluate(splitWords), `${width}`).toEqual([])
      }
    })
})

/**
 * A section's heading grew to 133% at 1440px and not at all at 2560px while the text beside it doubled, and
 * on a phone it split 162 words over 28 pages (Loop and the check of 2 Jan 2027). It grows now, stops where
 * its longest word fills its column, and is the same size as ever at the usual text (D76, D77).
 */
test.describe('a section heading grows with the text', () => {
  const HEADINGS = 'main .display--section.fit-heading'
  const sizes = (all: Element[]) =>
    all.map((heading) =>
      Number.parseFloat(getComputedStyle(heading.querySelector('.fit-words') ?? heading).fontSize),
    )
  for (const path of [
    '/',
    '/about',
    '/contact',
    '/glossary',
    '/custom-teamwear-manufacturer',
    '/inside-the-factory',
    '/careers',
    '/guides/stitch-and-seam-types',
  ].flatMap((page) => [page, page === '/' ? '/ru' : `/ru${page}`]))
    test(path, async ({ page }) => {
      await page.goto(path)
      await page.evaluate(() => document.fonts.ready)
      const guide = path.includes('/guides/')
      const headings = page.locator(HEADINGS)
      expect(await headings.count(), 'headings that can grow').toBeGreaterThan(0)
      for (const width of [320, 390, 768, 1280, 1440, 1920, 2560]) {
        await page.setViewportSize({ width, height: 900 })
        const usual = await headings.evaluateAll(sizes)
        // The plain rules' own sizes (base.css; site.css has none for a guide, guides.css does).
        const plain =
          width >= 1920
            ? Math.max(46, Math.min(0.023958 * width, 92))
            : Math.min(46, Math.max(26, 0.04 * width))
        // A guide's headings are smaller, and its long words shrink at the usual text too.
        if (!guide)
          for (const [index, size] of usual.entries())
            expect.soft(size, `${width}: heading ${index} at the usual text`).toBeCloseTo(plain, 0)
        const double = await page.addStyleTag({ content: 'html { font-size: 200% !important }' })
        const large = await headings.evaluateAll(sizes)
        for (const [index, heading] of (await headings.all()).entries()) {
          expect.soft(await heading.evaluate(splitWords), `${width}: heading ${index}`).toEqual([])
          expect
            .soft(large[index], `${width}: heading ${index}`)
            .toBeGreaterThanOrEqual((usual[index] ?? 0) - 0.5)
        }
        if (width === 1440) {
          const growth = large
            .map((size, index) => size / (usual[index] ?? 1))
            .sort((a, b) => a - b)
          expect
            .soft(growth[Math.floor(growth.length / 2)], 'the middle heading')
            .toBeGreaterThanOrEqual(1.5)
        }
        await double.evaluate((style) => (style as HTMLStyleElement).remove())
      }
    })

  /*
   * A heading that measures its column takes the whole of it, and on /products that pushed the button beside
   * each family's name onto a line of its own (branch review, 2 Jan 2027). Each page is held against itself
   * with the measuring switched off: at the usual text, nothing may stand anywhere else.
   */
  for (const path of [
    '/',
    '/products',
    '/about',
    '/contact',
    '/faq',
    '/glossary',
    '/policies',
    '/custom-teamwear-manufacturer',
    '/inside-the-factory',
    '/careers',
    '/guides/tech-pack-template',
  ].flatMap((page) => [page, page === '/' ? '/ru' : `/ru${page}`]))
    test(`${path}: nothing around a heading moves at the usual text`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(path)
      await page.evaluate(() => document.fonts.ready)
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 })
        const moved = await page.evaluate(() => {
          const around = [...document.querySelectorAll('main *')].filter(
            (each) => !each.closest('.fit-heading, svg, canvas'),
          )
          const places = () =>
            around.map((each) => {
              const box = each.getBoundingClientRect()
              return [box.x, box.y + scrollY, box.width, box.height]
            })
          const now = places()
          const off = document.createElement('style')
          off.textContent = `.fit-heading:not(.fit-long) { container-type: normal !important; inline-size: auto !important }
            .fit-heading:not(.fit-long) > .fit-words { font-size: 1em !important }`
          document.head.append(off)
          const plain = places()
          off.remove()
          return around
            .filter((_, at) =>
              now[at]?.some((side, k) => Math.abs(side - (plain[at]?.[k] ?? 0)) > 1),
            )
            .map((each) => `${each.tagName.toLowerCase()}.${each.className}`)
            .slice(0, 5)
        })
        expect.soft(moved, `${width}px`).toEqual([])
      }
    })

  // A Russian guide's long words were counted as if each letter were a W, so most of its headings stood still.
  test('a Russian guide’s long headings grow too, and are the size they were', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/ru/guides/sportswear-compliance-by-market')
    await page.evaluate(() => document.fonts.ready)
    const long = page.locator('main .display--section.fit-long')
    const usual = await long.evaluateAll(sizes)
    expect(usual.length).toBeGreaterThan(5)
    // The size before D77: the guide's own, or less where the longest word needs it.
    const before = await long.evaluateAll((all) =>
      all.map((heading) =>
        Math.min(
          27.36,
          heading.clientWidth /
            (Number.parseFloat(
              getComputedStyle(heading.querySelector('.fit-words') as Element).getPropertyValue(
                '--fit-before',
              ),
            ) *
              0.9),
        ),
      ),
    )
    for (const [index, size] of usual.entries())
      expect.soft(size).toBeCloseTo(before[index] ?? 0, 0)
    await page.addStyleTag({ content: 'html { font-size: 200% !important }' })
    const growth = (await long.evaluateAll(sizes))
      .map((size, index) => size / (usual[index] ?? 1))
      .sort((a, b) => a - b)
    expect(growth[Math.floor(growth.length / 2)], 'the middle heading').toBeGreaterThanOrEqual(1.4)
    for (const heading of await long.all())
      expect.soft(await heading.evaluate(splitWords)).toEqual([])
  })
})

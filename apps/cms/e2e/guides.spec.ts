import { GUIDES } from '../src/lib/guides'
import { expect, type Page, test } from './offlineMedia'
import { hintedWidth } from './sizesHint'

/**
 * Polish X22 (audit of 3 October 2026: "Guides are walls of text"), drawn. The words and the markup
 * are unit-tested (`src/components/site/GuidePage.test.ts`, `src/lib/guides.test.ts`); this measures
 * what a browser makes of them: the printing guide's table on a 320px phone, each factory photo in
 * the half beside the words, the short sections two in a row, the material samples, the links at the end,
 * and the guides index's cards.
 *
 * ⚠️ WITH REDUCED MOTION, as every layout suite here: a section's entrance moves it 24px while it
 * arrives (`data-site-reveal`), and a factory photo's drift scales it 1.12 times while it scrolls
 * (`.photo-parallax`), so a box measured with motion on is not the layout box.
 *
 * Each check is also run against a fault planted on purpose, and must fail on it.
 */

const PRINTING = '/guides/garment-printing-methods'
/**
 * Every guide that draws a table, with each table's row count in page order (the printing guide's,
 * since 2026-10-26 the fabrics guide's: its first build had three columns and ran 38px past a 320px
 * phone, and since 2026-11-05 the soccer-ball guide's two). Every table is measured, not only the
 * first: until 2026-11-05 a guide's second table was never checked.
 */
const TABLES = GUIDES.flatMap((guide) => {
  const rows = guide.sections
    .flatMap((section) => section.blocks)
    .flatMap((block) => (block.kind === 'table' ? [block.rows.length] : []))
  return rows.length > 0 ? [{ path: guide.path, rows }] : []
})
const BALLS = '/guides/how-soccer-balls-are-made'
const WITH_PHOTOS = GUIDES.filter((guide) => guide.sections.some((section) => section.photo)).map(
  (guide) => guide.path,
)
/** How many photos each of those guides shows: one until 2026-11-24, when the packaging guide got a second. */
const PHOTOS_IN = new Map(
  GUIDES.map((guide) => [guide.path, guide.sections.filter((section) => section.photo).length]),
)

async function open(page: Page, path: string, width: number, extraCss?: string) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width, height: 900 })
  await page.goto(path)
  if (extraCss) await page.addStyleTag({ content: extraCss })
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
}

/** How each of a guide's tables sits on the page, and anything in one that does not fit. */
const tableFit = (page: Page) =>
  page.evaluate(() => {
    const tables = [...document.querySelectorAll<HTMLTableElement>('main table.guide-table')]
    return {
      pageScrollsSideways:
        document.documentElement.scrollWidth > document.documentElement.clientWidth,
      tables: tables.map((table) => {
        const column = table.closest('.site-container')
        const columnBox = column?.getBoundingClientRect()
        const contentRight = columnBox
          ? columnBox.right - Number.parseFloat(getComputedStyle(column as Element).paddingRight)
          : Number.NEGATIVE_INFINITY
        const thead = table.tHead
        const theadVisuallyHidden =
          thead !== null && getComputedStyle(thead).clipPath === 'inset(50%)'
        const cells = [...table.querySelectorAll<HTMLElement>('caption, th, td')]
        const visibleCells = theadVisuallyHidden
          ? cells.filter((cell) => !cell.closest('thead'))
          : cells
        return {
          pastTheColumn: table.getBoundingClientRect().right - contentRight,
          clipped: visibleCells
            .filter((cell) => cell.scrollWidth > cell.clientWidth + 1)
            .map((cell) => cell.textContent?.trim() ?? ''),
          smallest: Math.min(
            ...cells.map((cell) => Number.parseFloat(getComputedStyle(cell).fontSize)),
          ),
          rows: table.tBodies[0]?.rows.length ?? 0,
        }
      }),
    }
  })

test.describe('X22 — every guide’s table fits a phone', () => {
  test('the printing and fabrics guides draw one, and the soccer-ball guide three', () => {
    expect(TABLES).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: PRINTING }),
        expect.objectContaining({ path: '/guides/sportswear-fabrics-and-weights' }),
        // What is inside the ORBX (D81), the match and futsal limits, and the sizes by age.
        { path: BALLS, rows: [7, 4, 3] },
      ]),
    )
  })

  for (const { path, rows } of TABLES)
    for (const width of [320, 390, 1440]) {
      test(`${path} at ${width}px: inside the column, nothing cut, no sideways scroll`, async ({
        page,
      }) => {
        await open(page, path, width)
        const fit = await tableFit(page)
        expect(
          fit.tables.map((table) => table.rows),
          'a table is missing or has lost its rows',
        ).toEqual(rows)
        expect(fit.pageScrollsSideways, 'the page scrolls sideways').toBe(false)
        for (const [index, table] of fit.tables.entries()) {
          const which = `table ${index + 1} of ${fit.tables.length}`
          expect(table.pastTheColumn, `${which} runs past the column`).toBeLessThanOrEqual(0.5)
          expect(table.clipped, `${which} has a cell cut`).toEqual([])
          // Read, so 12px or more (VA-11): the column headers are the smallest text in it.
          expect(table.smallest, `${which} has text under 12px`).toBeGreaterThanOrEqual(12)
        }
      })
    }

  /*
   * 25 Dec 2026: the Russian compliance guide's five columns need 785px, and on a tablet the page
   * scrolled 79, 55 and 7px sideways at these widths, which nothing measured: the widths above are a
   * phone's and a computer's, and English only. At 1280px the same table ran 60px past its column,
   * into the page's margin. One load for each page, then the widths, so it stays quick.
   */
  for (const path of TABLES.flatMap((guide) => [guide.path, `/ru${guide.path}`]))
    test(`${path} on a tablet and a small laptop: inside the column, no sideways scroll`, async ({
      page,
    }) => {
      await open(page, path, 744)
      for (const width of [744, 768, 820, 1280]) {
        await page.setViewportSize({ width, height: 900 })
        const fit = await tableFit(page)
        expect(fit.tables.length, 'a table is missing').toBeGreaterThan(0)
        expect.soft(fit.pageScrollsSideways, `scrolls sideways at ${width}px`).toBe(false)
        for (const [index, table] of fit.tables.entries())
          expect
            .soft(table.pastTheColumn, `table ${index + 1} runs past the column at ${width}px`)
            .toBeLessThanOrEqual(0.5)
      }
    })

  /* Stacked on a tablet is not stacked everywhere: a wide screen still shows five columns side by side. */
  for (const [width, display] of [
    [390, 'block'],
    [768, 'block'],
    [1440, 'table'],
  ] as const)
    test(`the Russian five-column table at ${width}px is drawn as a ${display}`, async ({
      page,
    }) => {
      await open(page, '/ru/guides/sportswear-compliance-by-market', width)
      const table = page.locator('main table.guide-table').first()
      await expect(table).toHaveCSS('display', display)
      await expect(table.getByRole('columnheader')).toHaveCount(5)
    })

  test('NEGATIVE CONTROL: a table wider than the phone is caught', async ({ page }) => {
    await open(page, PRINTING, 320, '.guide-table { min-width: 600px; max-width: none; }')
    expect((await tableFit(page)).tables[0]?.pastTheColumn ?? 0).toBeGreaterThan(100)
  })

  /*
   * 25 Dec 2026: on phones the left column was one syllable wide («Ми-ни-маль-ная»), because a cell that
   * may break anywhere needs no more than a letter. Its share is measured, not the line breaks: those
   * depend on each system's own hyphenation dictionary.
   */
  const leftShare = (page: Page) =>
    page.evaluate(() => {
      const table = document.querySelector<HTMLTableElement>('main table.guide-table')
      const left = table?.tBodies[0]?.rows[0]?.cells[0]
      return table && left ? left.offsetWidth / table.offsetWidth : 0
    })
  for (const path of ['/custom-soccer-ball-manufacturer', '/ru/custom-soccer-ball-manufacturer'])
    for (const width of [320, 390])
      test(`${path} at ${width}px: the left column keeps its share`, async ({ page }) => {
        await open(page, path, width)
        expect(await leftShare(page)).toBeGreaterThan(0.38)
        const fit = await tableFit(page)
        expect(fit.pageScrollsSideways, 'the page scrolls sideways').toBe(false)
        expect(fit.tables[0]?.clipped).toEqual([])
      })

  test('NEGATIVE CONTROL: without the rule the left column is squeezed', async ({ page }) => {
    const off = '.guide-table.guide-table.guide-table th:first-child { width: auto !important; }'
    await open(page, '/ru/custom-soccer-ball-manufacturer', 390, off)
    expect(await leftShare(page)).toBeLessThan(0.25)
  })

  test('NEGATIVE CONTROL: a guide’s later tables are measured too', async ({ page }) => {
    await open(page, BALLS, 320, '.guide-table { min-width: 600px; max-width: none; }')
    const { tables } = await tableFit(page)
    expect(tables).toHaveLength(3)
    for (const table of tables.slice(1)) expect(table.pastTheColumn).toBeGreaterThan(100)
  })
})

/** Where each section's photo is drawn, against its heading and the words beside it. */
const photoPlaces = (page: Page) =>
  page.evaluate(() =>
    // Factory photos only: a section can also hold a garment turning in 3D (10 Dec 2026), which is
    // not a photo and has its own checks (`GuideLiveGarment.test.ts`).
    [...document.querySelectorAll<HTMLElement>('main .spread__head')]
      .filter((head) => head.querySelector('.photo-figure'))
      .map((head) => {
        const heading = head.querySelector('h2')?.getBoundingClientRect()
        const figure = head.querySelector('.photo-figure')?.getBoundingClientRect()
        const body = head.parentElement?.querySelector('.spread__body')?.getBoundingClientRect()
        return {
          section: head.querySelector('h2')?.textContent?.trim() ?? '',
          // From 900px: the photo starts where the heading starts and stops before the words.
          alignedLeft: heading && figure ? Math.abs(figure.left - heading.left) : 99,
          roomBeforeWords: body && figure ? body.left - figure.right : -99,
          // On a phone: heading, then photo, then words, top to bottom.
          belowHeading: heading && figure ? figure.top - heading.bottom : -99,
          wordsBelowPhoto: body && figure ? body.top - figure.bottom : -99,
          drawnWidth: figure?.width ?? 0,
        }
      }),
  )

test.describe('X22 — a factory photo in the heading’s half, beside the words', () => {
  for (const path of WITH_PHOTOS) {
    test(`${path} at 1440px: under the heading, 64px clear of the words`, async ({ page }) => {
      await open(page, path, 1440)
      const places = await photoPlaces(page)
      expect(places.length, "a section's photo is missing").toBe(PHOTOS_IN.get(path))
      for (const place of places) {
        expect(place.alignedLeft, place.section).toBeLessThanOrEqual(0.5)
        expect(place.roomBeforeWords, place.section).toBeGreaterThanOrEqual(63.5)
        expect(place.belowHeading, place.section).toBeGreaterThan(0)
        expect(place.drawnWidth, place.section).toBeGreaterThan(400)
      }
    })

    test(`${path} at 390px: heading, photo, then the words`, async ({ page }) => {
      await open(page, path, 390)
      for (const place of await photoPlaces(page)) {
        expect(place.belowHeading, place.section).toBeGreaterThan(0)
        expect(place.wordsBelowPhoto, place.section).toBeGreaterThan(0)
      }
    })
  }

  test('NEGATIVE CONTROL: a photo pushed into the words’ half is caught', async ({ page }) => {
    await open(page, PRINTING, 1440, '.spread__head > .photo-figure { width: 160%; }')
    const [place] = await photoPlaces(page)
    expect(place?.roomBeforeWords ?? 99).toBeLessThan(63.5)
  })

  /*
   * A browser picks the photo's file from its `sizes` before layout, so a hint smaller than the box
   * hands a sharp screen a file to stretch (polish D1's check, `e2e/homePicture.spec.ts`).
   */
  for (const width of [390, 899, 900, 1179, 1279, 1280, 1439, 1440, 1919, 1920, 2560]) {
    test(`at ${width}px each guide photo asks for at least what it draws`, async ({ page }) => {
      /*
       * One test opens every guide with a photo, so its time grows with the list. The default 30 s
       * fitted 12 guides; with 17 (#631 and #632, 10 Dec 2026) WebKit on CI started these widths
       * about 23-25 s apart and timed out at 1440, 1919, 1920 and 2560px (PR #633, run 48522595198).
       * Four seconds a guide is about three times what each page took there.
       */
      test.setTimeout(4_000 * WITH_PHOTOS.length)
      const misses: string[] = []
      for (const path of WITH_PHOTOS) {
        await open(page, path, width)
        const pictures = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLImageElement>('main .spread__head img[sizes]')].map(
            (img) => ({ sizes: img.sizes, drawn: img.getBoundingClientRect().width }),
          ),
        )
        expect(pictures.length, `${path}: a photo has no sizes hint`).toBe(PHOTOS_IN.get(path))
        for (const picture of pictures) {
          const hinted = await hintedWidth(page, picture.sizes)
          if (!(hinted >= picture.drawn - 0.5)) {
            misses.push(`${path}: asks ${hinted.toFixed(1)}, draws ${picture.drawn.toFixed(1)}`)
          }
        }
      }
      expect(misses).toEqual([])
    })
  }
})

/** The links at the end of a guide: how many share the first row, and any under the 44px floor. */
const endLinks = (page: Page) =>
  page.evaluate(() => {
    const rows = [...document.querySelectorAll<HTMLElement>('main .guide-next > li')].map((row) =>
      row.getBoundingClientRect(),
    )
    return {
      links: rows.length,
      inFirstRow: rows.filter((row) => Math.abs(row.top - (rows[0]?.top ?? 0)) <= 0.5).length,
      // 43.95, not 44: `navbar.spec.ts` measured 3.1e-5px lost to floating point at fractional tops.
      small: [...document.querySelectorAll<HTMLElement>('main .see-also__list a')]
        .filter((link) => link.getBoundingClientRect().height < 43.95)
        .map((link) => link.textContent?.trim() ?? ''),
    }
  })

test.describe('the end of a guide: one row, and nothing the footer repeats (D75)', () => {
  test('at 1440px side by side, every link 44px tall, none of them in the footer', async ({
    page,
  }) => {
    await open(page, PRINTING, 1440)
    const end = await endLinks(page)
    expect(end.links).toBeGreaterThanOrEqual(3)
    expect(end.inFirstRow).toBe(end.links)
    expect(end.small).toEqual([])
    const twice = await page.evaluate(() => {
      const paths = (selector: string) =>
        [...document.querySelectorAll<HTMLAnchorElement>(selector)].map((link) => link.pathname)
      const footer = new Set(paths('footer a'))
      return { footer: footer.size, twice: paths('.guide-next a').filter((p) => footer.has(p)) }
    })
    expect(twice.footer, 'no footer was read').toBeGreaterThan(10)
    expect(twice.twice).toEqual([])
  })

  test('at 390px one above the other, every link 44px tall', async ({ page }) => {
    await open(page, PRINTING, 390)
    const end = await endLinks(page)
    expect(end.inFirstRow).toBe(1)
    expect(end.small).toEqual([])
  })

  test('NEGATIVE CONTROL: links without their 44px rows are caught', async ({ page }) => {
    await open(page, PRINTING, 390, '.see-also__list a { min-height: 0 !important; }')
    expect((await endLinks(page)).small.length).toBeGreaterThan(0)
  })
})

/**
 * D75 (owner, 31 Dec 2026: "many empty spaces that just make the page longer"). What would have to break: a
 * short section taking a whole row again, long words back in one narrow column, or either running off a
 * small phone. The minimum-order guide has the most short sections (19 parts), the compliance guide the
 * longest words and sources.
 */
test.describe('a guide uses its width (D75)', () => {
  const MINIMUM = '/guides/minimum-order-and-samples'
  const LONG = '/guides/sportswear-compliance-by-market'

  const pairs = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('main .guide-pairs')].map((row) => {
        const cells = [...row.children].map((cell) => cell.getBoundingClientRect())
        return {
          cells: cells.length,
          besideFirst: Math.abs((cells[1]?.top ?? 0) - (cells[0]?.top ?? 99)) <= 0.5,
          // An odd last section lies across the whole row: from the first's left to the second's right.
          lastEndsAt: Math.abs((cells.at(-1)?.right ?? 0) - (cells[1]?.right ?? 99)) <= 0.5,
        }
      }),
    )
  /** How many columns a box's own pieces really stand in, read from where they start. */
  const columnsOf = (page: Page, selector: string) =>
    page.evaluate(
      (wanted) =>
        [...document.querySelectorAll<HTMLElement>(wanted)].map(
          (box) =>
            new Set(
              // A list's words start 24px in from its column; a source's date line is no column.
              [...box.querySelectorAll(':scope > p, :scope > li, .prose__list > li')].map((el) =>
                Math.round(
                  (el.getClientRects()[0]?.left ?? 0) - (el.closest('.prose__list') ? 24 : 0),
                ),
              ),
            ).size,
        ),
      selector,
    )

  for (const path of [MINIMUM, `/ru${MINIMUM}`])
    test(`${path}: short sections stand two in a row on a computer, one on a phone`, async ({
      page,
    }) => {
      await open(page, path, 1440)
      const wide = await pairs(page)
      expect(wide.length).toBeGreaterThan(0)
      for (const row of wide) expect(row).toMatchObject({ besideFirst: true, lastEndsAt: true })
      await page.setViewportSize({ width: 320, height: 568 })
      for (const row of await pairs(page)) expect(row.besideFirst).toBe(false)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0)
    })

  test('long words and the sources run in two columns on a computer, one on a phone', async ({
    page,
  }) => {
    for (const [width, columns] of [
      [1440, 2],
      [390, 1],
    ] as const) {
      await open(page, LONG, width)
      for (const selector of ['main .guide-columns', 'main .guide-sources']) {
        const seen = await columnsOf(page, selector)
        expect(seen.length, `${selector} is not on the page`).toBeGreaterThan(0)
        expect(Math.max(...seen), `${selector} at ${width}px`).toBeGreaterThanOrEqual(columns)
        if (columns === 1) expect(Math.max(...seen), selector).toBe(1)
      }
    }
  })

  test('NEGATIVE CONTROL: sections one under another, and one column, are caught', async ({
    page,
  }) => {
    await open(page, MINIMUM, 1440, '.guide-pairs { display: block !important }')
    expect((await pairs(page)).some((row) => row.besideFirst)).toBe(false)
    await open(page, LONG, 1440, '.guide-sources { columns: 1 !important }')
    expect(await columnsOf(page, 'main .guide-sources')).toEqual([1])
  })
})

test.describe('the materials a guide names, with scripting off, on the smallest phone (D75)', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 568 } })

  for (const [path, name, close] of [
    ['/guides/sportswear-fabrics-and-weights', 'Interlock', 'Close'],
    ['/ru/guides/sportswear-fabrics-and-weights', 'Интерлок', 'Закрыть'],
  ] as const)
    test(`${path}: a sample opens inside the screen, names nobody, and closes`, async ({
      page,
    }) => {
      await page.goto(path)
      const card = page.locator('#sample-interlock')
      await expect(card).toBeHidden()
      const tile = page.locator('button.sample[popovertarget="sample-interlock"]')
      await expect(tile).toContainText(name)
      expect((await tile.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(43.95)
      await tile.click()
      await expect(card).toBeVisible()
      const box = await card.boundingBox()
      expect(box?.x).toBeGreaterThanOrEqual(0)
      expect(box?.y).toBeGreaterThanOrEqual(0)
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320)
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(568)
      // No source or credit is shown (owner, 31 Dec 2026): the card links nowhere off this site.
      await expect(card.locator('a[href^="http"]')).toHaveCount(0)
      await card.getByRole('button', { name: close }).click()
      await expect(card).toBeHidden()
    })
})

test.describe('X22 — the guides index uses the width', () => {
  /** The card grid's width against the column's content box. */
  const gridGap = (page: Page) =>
    page.evaluate(() => {
      const grid = document.querySelector<HTMLElement>('main .guide-grid')
      const column = grid?.closest('.site-container')
      if (!grid || !column) return null
      const style = getComputedStyle(column)
      const content =
        column.getBoundingClientRect().width -
        Number.parseFloat(style.paddingLeft) -
        Number.parseFloat(style.paddingRight)
      return content - grid.getBoundingClientRect().width
    })

  for (const width of [1280, 1440, 1920]) {
    test(`at ${width}px the cards fill the column, and every row to its end`, async ({ page }) => {
      await open(page, '/guides', width)
      expect(await gridGap(page), 'the cards leave part of the column empty').toBeLessThanOrEqual(
        0.5,
      )
      const short = await page.evaluate(
        () =>
          [...document.querySelectorAll<HTMLElement>('main .guide-grid')].filter((grid) => {
            const last = grid.lastElementChild?.getBoundingClientRect().right ?? 0
            return Math.abs(grid.getBoundingClientRect().right - last) > 1
          }).length,
      )
      expect(short, 'groups whose last row ends empty').toBe(0)
    })
  }

  test('NEGATIVE CONTROL: a grid held to 60% of the column is caught', async ({ page }) => {
    await open(page, '/guides', 1440, '.guide-grid { max-width: 60%; }')
    expect((await gridGap(page)) ?? 0).toBeGreaterThan(400)
  })
})

test.describe('the closing’s buttons and 3-column GSM table stacking (2026-12-12)', () => {
  const FABRICS_EN = '/guides/sportswear-fabrics-and-weights'
  const FABRICS_RU = '/ru/guides/sportswear-fabrics-and-weights'

  for (const [path, expectedLabels] of [
    [FABRICS_EN, ['GSM', 'Ounces per square yard']],
    [FABRICS_RU, ['г/м²', 'Унций на кв. ярд']],
  ] as const) {
    test(`${path}: 3-column GSM table stacks inside .guide-table-wrap with data-label and zero overflow`, async ({
      page,
    }) => {
      for (const width of [320, 390, 1440]) {
        await open(page, path, width)
        const fit = await tableFit(page)
        expect(fit.pageScrollsSideways, `${path} at ${width}px scrolls sideways`).toBe(false)
        for (const [index, table] of fit.tables.entries()) {
          expect(
            table.pastTheColumn,
            `${path} table ${index + 1} at ${width}px`,
          ).toBeLessThanOrEqual(0.5)
          expect(table.clipped, `${path} table ${index + 1} at ${width}px`).toEqual([])
        }
        const tableState = await page.evaluate(() => {
          const wraps = [...document.querySelectorAll('.guide-table-wrap')]
          const tables = wraps.flatMap((wrap) => [
            ...wrap.querySelectorAll<HTMLTableElement>('table.guide-table--stack'),
          ])
          const labels = [
            ...new Set(
              tables.flatMap((table) =>
                [...table.querySelectorAll<HTMLElement>('td[data-label]')].map(
                  (cell) => cell.getAttribute('data-label') ?? '',
                ),
              ),
            ),
          ]
          const first = tables[0]
          const thead = first?.tHead ?? null
          return {
            wraps: wraps.length,
            tables: tables.length,
            labels,
            tableDisplay: first ? getComputedStyle(first).display : null,
            theadDisplay: thead ? getComputedStyle(thead).display : null,
            theadClipPath: thead ? getComputedStyle(thead).clipPath : null,
          }
        })
        expect(
          tableState.wraps,
          `${path} at ${width}px missing .guide-table-wrap`,
        ).toBeGreaterThanOrEqual(1)
        expect(
          tableState.tables,
          `${path} at ${width}px missing .guide-table--stack`,
        ).toBeGreaterThanOrEqual(1)
        for (const label of expectedLabels) {
          expect(
            tableState.labels,
            `${path} at ${width}px missing data-label "${label}"`,
          ).toContain(label)
        }
        if (width >= 1280) {
          expect(tableState.tableDisplay, `${path} at ${width}px should be native table`).toBe(
            'table',
          )
          expect(
            tableState.theadDisplay,
            `${path} at ${width}px should show native table-header-group`,
          ).toBe('table-header-group')
          expect(
            tableState.theadClipPath,
            `${path} at ${width}px thead should not be clipped`,
          ).toBe('none')
        } else {
          expect(tableState.tableDisplay, `${path} at ${width}px should stack as block`).toBe(
            'block',
          )
          expect(
            tableState.theadDisplay,
            `${path} at ${width}px thead must not use display: none`,
          ).not.toBe('none')
          expect(
            tableState.theadClipPath,
            `${path} at ${width}px thead should be visually hidden`,
          ).toBe('inset(50%)')
        }
        // Programmatic table semantics stay intact at every viewport width (WCAG 2.2 SC 1.3.1).
        const wideTable = page.locator('.guide-table-wrap table.guide-table--stack').first()
        await expect(wideTable).toHaveAttribute('role', 'table')
        expect(await wideTable.getByRole('rowgroup').count()).toBe(2)
        expect(await wideTable.getByRole('row').count()).toBeGreaterThan(1)
        expect(await wideTable.getByRole('columnheader').count()).toBe(3)
        expect(await wideTable.getByRole('rowheader').count()).toBeGreaterThan(0)
        expect(await wideTable.getByRole('cell').count()).toBeGreaterThan(0)
      }
    })
  }

  for (const [path, primaryName, sampleName, expectedContactPath] of [
    [FABRICS_EN, 'Start a conversation', 'Request a sample', '/contact#inquiry-subject-samples'],
    [FABRICS_RU, 'Обсудить проект', 'Запросить образец', '/ru/contact#inquiry-subject-samples'],
  ] as const) {
    test(`${path}: one contact box, at the end, with 44px targets, opens Samples on contact form`, async ({
      page,
    }) => {
      await open(page, path, 390)
      const band = page.locator('main .section-head')
      await expect(band).toHaveCount(1)
      const primary = band.getByRole('link', { name: primaryName })
      const sample = band.getByRole('link', { name: sampleName })
      await expect(primary).toBeVisible()
      await expect(sample).toBeVisible()
      const primaryBox = await primary.boundingBox()
      const sampleBox = await sample.boundingBox()
      expect(primaryBox?.height ?? 0).toBeGreaterThanOrEqual(43.95)
      expect(sampleBox?.height ?? 0).toBeGreaterThanOrEqual(43.95)

      await sample.click()
      await page.waitForURL((url) => `${url.pathname}${url.hash}` === expectedContactPath)
      const samplesRadio = page.locator('#inquiry-subject-samples')
      await expect(samplesRadio).toBeChecked()
    })
  }

  for (const [path, primaryName, categoryName, expectedInquiryHref, expectedCategoryHref] of [
    [
      BALLS,
      'Start a conversation',
      'Custom soccer balls',
      '/contact#inquiry-family-sports-accessories',
      '/custom-soccer-ball-manufacturer',
    ],
    [
      `/ru${BALLS}`,
      'Обсудить проект',
      'Футбольные мячи на заказ',
      '/ru/contact#inquiry-family-sports-accessories',
      '/ru/custom-soccer-ball-manufacturer',
    ],
  ] as const) {
    test(`${path}: hero commercial actions sit above OnThisPage on mobile with 44px targets and zero overflow`, async ({
      page,
    }) => {
      for (const width of [320, 390]) {
        await open(page, path, width)
        const actionRow = page.locator('.guide-intro__action')
        const primary = actionRow.getByRole('link', { name: primaryName })
        const category = actionRow.getByRole('link', { name: categoryName })
        await expect(primary).toHaveAttribute('href', expectedInquiryHref)
        await expect(category).toHaveAttribute('href', expectedCategoryHref)

        const metrics = await page.evaluate(() => {
          const actions = document.querySelector('.guide-intro__action')?.getBoundingClientRect()
          const toc = document.querySelector('.guide-toc')?.getBoundingClientRect()
          const links = [...document.querySelectorAll<HTMLElement>('.guide-intro__action a')]
          return {
            actionsBottom: actions?.bottom ?? Number.NaN,
            tocTop: toc?.top ?? Number.NaN,
            minHeight: Math.min(...links.map((a) => a.getBoundingClientRect().height)),
            sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          }
        })
        expect(metrics.actionsBottom, `${path} at ${width}px above TOC`).toBeLessThanOrEqual(
          metrics.tocTop,
        )
        expect(metrics.minHeight, `${path} at ${width}px tap height`).toBeGreaterThanOrEqual(43.95)
        expect(metrics.sideways, `${path} at ${width}px overflow`).toBeLessThanOrEqual(0)
      }
    })
  }
})

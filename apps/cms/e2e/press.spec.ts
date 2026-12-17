import { expect, test } from './offlineMedia'

/**
 * The press page (2026-10-07), in a real browser: what a journalist would see broken.
 *
 * ⚠️ THE FACTS' COLUMNS ARE MEASURED, NOT READ FROM site.css. The first build declared five
 * columns from 1180px and drew four: `.case-facts`, whose type the facts borrow, says four from
 * 1000px further down the same file, and at equal specificity the later rule wins. Ten facts in
 * four columns left two empty cells on a wide screen, which only a picture showed.
 */
test.describe('the press page', () => {
  for (const width of [390, 768, 1180, 1440]) {
    test(`no row of quick facts is left half empty at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/press')
      const { columns, items } = await page.locator('.press-facts').evaluate((grid) => ({
        columns: getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length,
        items: grid.children.length,
      }))
      expect(items, 'no facts were drawn').toBeGreaterThan(0)
      expect(items % columns, `${items} facts in ${columns} columns`).toBe(0)
    })
  }

  /*
   * The photos end on a full row (visual audit, 17 Dec 2026: the last row three quarters full on a
   * computer, a tall photo alone on a phone). Read from the browser's own grid: its column and row
   * tracks, against the cells the photos take, so a hole anywhere fails, not only in the last row.
   */
  for (const width of [390, 768, 1180, 1440]) {
    test(`the photos fill every row of their grid at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/press')
      const grid = await page.locator('.press-photos').evaluate((list) => {
        const style = getComputedStyle(list)
        const tracks = (value: string) => value.split(' ').filter(Boolean).length
        const span = (item: Element) => {
          const own = getComputedStyle(item)
          const count = (value: string) => Number(/span (\d+)/.exec(value)?.[1] ?? 1)
          return count(own.gridColumnStart) * count(own.gridRowStart)
        }
        return {
          columns: tracks(style.gridTemplateColumns),
          rows: tracks(style.gridTemplateRows),
          cells: [...list.children].reduce((sum, item) => sum + span(item), 0),
          photos: list.children.length,
        }
      })
      expect(grid.photos, 'no photos were drawn').toBeGreaterThan(0)
      expect(grid.cells, `${grid.photos} photos in ${grid.columns} x ${grid.rows}`).toBe(
        grid.columns * grid.rows,
      )
    })
  }

  test('the quick facts stand clear of their heading', async ({ page }) => {
    // `.case-facts { margin: 0 }`, later in site.css, once cancelled the gap: the heading's
    // letters sat on the first rule.
    await page.goto('/press')
    const heading = await page.locator('#quick-facts').boundingBox()
    const facts = await page.locator('.press-facts').boundingBox()
    if (!heading || !facts) throw new Error('the heading or the facts were not drawn')
    expect(facts.y - (heading.y + heading.height)).toBeGreaterThanOrEqual(16)
  })

  test('every "Download" serves a picture', async ({ page, request }) => {
    await page.goto('/press')
    const links = page.locator('a.press-photos__download')
    const hrefs = await links.evaluateAll((all) =>
      all.map((link) => (link as HTMLAnchorElement).getAttribute('href') ?? ''),
    )
    expect(hrefs.length, 'no download links were drawn').toBeGreaterThan(0)
    for (const href of hrefs) {
      const response = await request.get(href)
      expect(response.status(), href).toBe(200)
      expect(response.headers()['content-type'], href).toMatch(/^image\//)
    }
  })

  test('the media contact is a working mail link to press@ (owner, 2026-10-11)', async ({
    page,
  }) => {
    await page.goto('/press')
    await expect(
      page.locator('#media-contact ~ * a[href="mailto:press@wear-run.com"]'),
    ).toHaveCount(1)
  })
})

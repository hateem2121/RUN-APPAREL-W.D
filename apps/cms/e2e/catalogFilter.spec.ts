import AxeBuilder from '@axe-core/playwright'
import { expect, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * Inline keyword search and quick facet filter bar on `/products` and `/ru/products`
 * (`CatalogFilterBar.tsx`, `lib/catalogFilter.ts`, `products.css`).
 *
 * Covers:
 *   - progressive enhancement: hidden under `@media (scripting: none)` while all garments and
 *     `FamilyChips` jump links remain intact;
 *   - keyword search, sport + audience facet intersection, live `aria-live="polite"` count,
 *     empty family group collapsing, empty state + reset, and clear-all restoration;
 *   - full English (`/products`) and Russian (`/ru/products`) localization;
 *   - 44px minimum touch targets, keyboard toggle behavior, and WCAG AA contrast in light & dark.
 */

test.describe('catalog filter bar on /products and /ru/products', () => {
  test('filters by keyword, sport, and audience intersection, collapses empty groups, and clears', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/products')
    await scriptsHaveRun(page)

    const filterBar = page.locator('.catalog-filter')
    await expect(filterBar).toHaveAttribute('data-ready', '')
    await expect(filterBar).toBeVisible()

    // Add realistic multi-family cards after hydration so intersection across families, sports,
    // and audiences is exercised even against CI's single-garment seed.
    await page.evaluate(() => {
      const addCard = (
        groupId: string,
        slug: string,
        search: string,
        sport: string,
        audience: string,
      ) => {
        const group = document.getElementById(groupId)
        if (!group) return
        let list = group.querySelector<HTMLUListElement>('ul.product-grid')
        if (!list) {
          list = document.createElement('ul')
          list.className = 'product-grid'
          group.appendChild(list)
        }
        const li = document.createElement('li')
        li.className = 'product-card'
        li.setAttribute('data-catalog-card', '')
        li.setAttribute('data-catalog-search', search)
        li.setAttribute('data-catalog-sport', sport)
        li.setAttribute('data-catalog-audience', audience)
        li.setAttribute('data-test-card', slug)
        li.textContent = slug
        list.appendChild(li)
      }
      addCard(
        'teamwear-uniforms',
        'r-xmp',
        "x-milo pro bib r-xmp men's cycling bib shorts teamwear compression spandex велошорты",
        'cycling',
        'mens',
      )
      addCard(
        'teamwear-uniforms',
        'rxps-w',
        "x-milo pro skinsuit rxps-w women's cycling skinsuit teamwear compression nylon",
        'cycling',
        'womens',
      )
      addCard(
        'outerwear',
        'r-atw',
        'aero wind shell r-atw windbreaker outerwear road cycling ultralight',
        'cycling',
        'unisex',
      )
      addCard(
        'teamwear-uniforms',
        'r-css',
        'classic soccer shirt r-css polo-collar soccer jersey teamwear',
        'soccer',
        'unisex',
      )
    })

    const search = page.getByRole('searchbox', { name: 'Search garments' })
    const liveCount = page.locator('.catalog-filter__count')
    await expect(liveCount).toHaveAttribute('aria-live', 'polite')

    // 1. Keyword search narrows cards and collapses non-matching family groups.
    await search.fill('cycling')
    await expect(page.locator('[data-test-card="r-xmp"]')).toBeVisible()
    await expect(page.locator('[data-test-card="rxps-w"]')).toBeVisible()
    await expect(page.locator('[data-test-card="r-atw"]')).toBeVisible()
    await expect(page.locator('[data-test-card="r-css"]')).toBeHidden()
    await expect(page.locator('#teamwear-uniforms')).toBeVisible()
    await expect(page.locator('#outerwear')).toBeVisible()
    await expect(page.locator('#casual-wear')).toBeHidden()

    // 2. Combining keyword + sport + audience intersects all active criteria.
    const cyclingChip = page.getByRole('button', { name: /^Cycling\b/ })
    const womensChip = page.getByRole('button', { name: /^Women's\b/ })
    await cyclingChip.click()
    await expect(cyclingChip).toHaveAttribute('aria-pressed', 'true')
    await womensChip.click()
    await expect(womensChip).toHaveAttribute('aria-pressed', 'true')

    await expect(page.locator('[data-test-card="rxps-w"]')).toBeVisible()
    await expect(page.locator('[data-test-card="r-xmp"]')).toBeHidden()
    await expect(page.locator('[data-test-card="r-atw"]')).toBeHidden()
    await expect(page.locator('#outerwear')).toBeHidden()
    await expect(liveCount).toContainText(/^1 of \d+/)

    // 3. Unmatched query shows empty state with reset button.
    await search.fill('zzznonexistentgarment')
    await expect(page.locator('.catalog-filter__empty')).toBeVisible()
    await expect(liveCount).toContainText(/^0 of \d+/)

    // 4. Clicking reset restores every garment and all five family sections.
    await page.getByRole('button', { name: 'Show all garments' }).click()
    await expect(search).toHaveValue('')
    await expect(cyclingChip).toHaveAttribute('aria-pressed', 'false')
    await expect(womensChip).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('.catalog-filter__empty')).toHaveCount(0)
    await expect(page.locator('section.gallery-group:not([hidden])')).toHaveCount(5)
  })

  test('renders localized Russian copy and filters on /ru/products', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/ru/products')
    await scriptsHaveRun(page)

    const search = page.getByRole('searchbox', { name: 'Поиск по каталогу' })
    await expect(search).toBeVisible()
    await expect(page.getByRole('button', { name: /^Велоспорт \d+$/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Мужское \d+$/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Женское \d+$/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Унисекс \d+$/ })).toBeVisible()

    await search.fill('несуществующееизделие')
    await expect(page.locator('.catalog-filter__empty')).toContainText(
      'По этим параметрам изделия не найдены.',
    )
    await page.getByRole('button', { name: 'Сбросить фильтры' }).click()
    await expect(search).toHaveValue('')
    await expect(page.locator('section.gallery-group:not([hidden])')).toHaveCount(5)
  })

  test('keyboard toggle works and all interactive controls meet 44px minimum height', async ({
    page,
  }) => {
    for (const [width, height] of [
      [1280, 900],
      [390, 844],
    ] as const) {
      await page.setViewportSize({ width, height })
      await page.goto('/products')
      await scriptsHaveRun(page)
      // A phone folds the bar behind one button (owner, 2026-12-16).
      if (width < 560) await page.getByRole('button', { name: 'Search & filter' }).click()

      const search = page.getByRole('searchbox', { name: 'Search garments' })
      await search.fill('x')

      const sizes = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.catalog-filter input, .catalog-filter button')]
          // Only what is drawn at this width: the phone's toggle is not on a computer.
          .filter((el) => el.checkVisibility())
          .map((el) => {
            const rect = el.getBoundingClientRect()
            return {
              label: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim(),
              height: Math.round(rect.height),
            }
          }),
      )
      expect(sizes.length).toBeGreaterThan(8)
      for (const control of sizes) {
        expect(control.height, `${width}x${height} ${control.label}`).toBeGreaterThanOrEqual(44)
      }

      // Keyboard toggle via Space on a chip.
      const soccerChip = page.getByRole('button', { name: /^Soccer\b/ })
      await soccerChip.focus()
      await page.keyboard.press('Space')
      await expect(soccerChip).toHaveAttribute('aria-pressed', 'true')
      await page.keyboard.press('Space')
      await expect(soccerChip).toHaveAttribute('aria-pressed', 'false')
    }
  })

  test('passes axe WCAG AA contrast and accessibility checks in light and dark themes', async ({
    page,
  }) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto('/products')
      await scriptsHaveRun(page)

      // Toggle a chip active so pressed state contrast (`--volt` + `--ink`) is checked too.
      await page.getByRole('button', { name: /^Cycling\b/ }).click()
      // Measured once its colour has settled: axe read the chip mid-transition (dark, 2026-12-16).
      await page
        .getByRole('button', { name: /^Cycling\b/ })
        .evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)))

      const results = await new AxeBuilder({ page })
        .include('.catalog-filter')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()

      expect(
        results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`),
        `${scheme} mode violations`,
      ).toEqual([])
    }
  })

  test.describe('with scripting off', () => {
    test.use({ javaScriptEnabled: false })

    test('hides the filter bar and keeps all garments and family chips intact', async ({
      page,
    }) => {
      for (const path of ['/products', '/ru/products'] as const) {
        await page.goto(path)
        await expect(page.locator('.catalog-filter')).toBeHidden()
        await expect(page.locator('nav.filter-bar a.filter-chip')).toHaveCount(5)
        await expect(page.locator('section.gallery-group')).toHaveCount(5)
      }
    })
  })
})

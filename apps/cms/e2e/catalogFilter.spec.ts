import { expect, test } from './offlineMedia'

test.describe('progressive /products catalog filter', () => {
  test('filters cards in place with live count, clear button, empty state, and zero URL change', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/products')

    const bar = page.locator('.catalog-filter')
    await expect(bar).toHaveAttribute('data-ready', '')
    await expect(bar).toBeVisible()

    const totalCards = await page.locator('.product-card[data-search]').count()
    expect(totalCards).toBeGreaterThan(0)

    const countEl = page.locator('.catalog-filter__count')
    await expect(countEl).toHaveAttribute('aria-live', 'polite')
    await expect(countEl).toContainText(`${totalCards} of ${totalCards}`)

    // Pick a product code from the first card to search
    const firstCode = (
      await page.locator('.product-card .product-card__meta span').first().textContent()
    )?.trim()
    expect(firstCode).toBeTruthy()

    const input = page.locator('.catalog-filter__input')
    await input.fill(firstCode ?? '')

    const visibleAfterSearch = await page.locator('.product-card:not([hidden])').count()
    expect(visibleAfterSearch).toBeGreaterThanOrEqual(1)
    expect(visibleAfterSearch).toBeLessThanOrEqual(totalCards)
    await expect(countEl).toContainText(`${visibleAfterSearch} of ${totalCards}`)
    expect(new URL(page.url()).pathname).toBe('/products')
    expect(new URL(page.url()).search).toBe('')

    // Clear button restores all cards
    await page.locator('.catalog-filter__clear').click()
    await expect(input).toHaveValue('')
    await expect(page.locator('.product-card:not([hidden])')).toHaveCount(totalCards)

    // Non-matching search shows empty state with working reset
    await input.fill('zzzz-no-such-garment-999')
    await expect(page.locator('.product-card:not([hidden])')).toHaveCount(0)
    await expect(page.locator('.gallery-group:not([hidden])')).toHaveCount(0)
    const empty = page.locator('.catalog-filter__empty')
    await expect(empty).toBeVisible()
    await empty.getByRole('button', { name: 'Reset filters' }).click()
    await expect(page.locator('.product-card:not([hidden])')).toHaveCount(totalCards)
  })

  test('quick filter chips toggle aria-pressed and filter in place', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/products')
    await expect(page.locator('.catalog-filter')).toHaveAttribute('data-ready', '')

    const chips = page.locator('.catalog-filter__chip')
    const chipCount = await chips.count()
    test.skip(chipCount < 2, 'needs at least one attribute chip besides All')

    const totalCards = await page.locator('.product-card[data-search]').count()
    const secondChip = chips.nth(1)
    await secondChip.click()
    await expect(secondChip).toHaveAttribute('aria-pressed', 'true')
    const filtered = await page.locator('.product-card:not([hidden])').count()
    expect(filtered).toBeGreaterThan(0)
    expect(filtered).toBeLessThanOrEqual(totalCards)

    // Clicking the active chip again resets to All
    await secondChip.click()
    await expect(chips.first()).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.product-card:not([hidden])')).toHaveCount(totalCards)
  })

  test('incurs zero CLS during hydration at 390x844', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.addInitScript(() => {
      ;(window as unknown as { __cls: number }).__cls = 0
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & { hadRecentInput?: boolean; value?: number }
          if (!shift.hadRecentInput) {
            ;(window as unknown as { __cls: number }).__cls += shift.value ?? 0
          }
        }
      }).observe({ type: 'layout-shift', buffered: true })
    })
    await page.goto('/products')
    await expect(page.locator('.catalog-filter')).toHaveAttribute('data-ready', '')
    await page.waitForTimeout(300)
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls)
    expect(cls).toBe(0)
  })

  test('renders Russian labels on /ru/products', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/ru/products')
    await expect(page.locator('.catalog-filter')).toHaveAttribute('data-ready', '')
    await expect(page.locator('.catalog-filter__label')).toContainText('Фильтр изделий')
    await expect(page.locator('.catalog-filter__chip').first()).toContainText('Все')
  })

  test('hides .catalog-filter and preserves all cards when JavaScript is disabled', async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false })
    try {
      const page = await context.newPage()
      await page.goto(`${baseURL}/products`)
      const display = await page
        .locator('.catalog-filter')
        .evaluate((el) => getComputedStyle(el).display)
      expect(display).toBe('none')
      expect(await page.locator('.product-card').count()).toBeGreaterThan(0)
    } finally {
      await context.close()
    }
  })
})

test.describe('mobile swatch switching updates colour name immediately', () => {
  test('at 390x844 tapping a second colour dot updates .card-gallery__colour', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/products')

    const multiColourCard = page
      .locator('.product-card')
      .filter({ has: page.locator('.card-gallery__dot >> nth=1') })
      .first()
    test.skip((await multiColourCard.count()) === 0, 'no multi-colour card seeded')

    const colourLabel = multiColourCard.locator('.card-gallery__colour')
    const before = (await colourLabel.textContent())?.trim()
    await multiColourCard.locator('.card-gallery__dot').nth(1).click()
    await expect(colourLabel).not.toHaveText(before ?? '')
  })
})

test.describe('family landing .makes-link vs .makes-plain affordances', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${scheme}: linked rows show trailing arrow and plain rows stay plain text`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme })
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto('/custom-sports-accessories-manufacturer')

      const linked = page.locator('.makes-link').first()
      await expect(linked).toBeVisible()
      const arrow = linked.locator('.makes-link__arrow')
      await expect(arrow).toBeVisible()
      await expect(arrow).toHaveAttribute('aria-hidden', 'true')
      expect((await arrow.textContent())?.trim()).toMatch(/^(→|↗︎)$/)

      const plain = page.locator('.makes-plain').first()
      await expect(plain).toBeVisible()
      await expect(plain.locator('a')).toHaveCount(0)
      await expect(plain.locator('.makes-link__arrow')).toHaveCount(0)
      const decoration = await plain
        .locator('p')
        .evaluate((el) => getComputedStyle(el).textDecorationLine)
      expect(decoration).toBe('none')
    })
  }
})

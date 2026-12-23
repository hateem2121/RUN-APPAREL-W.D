import { expect, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/*
 * The quote list on /products (owner, 23 Dec 2026): pick garments, then open the form with all of
 * them. The list lives in the page's address and never on the device (`src/lib/quoteList.ts`).
 */
for (const { path, width, contact, add, added, request, none } of [
  {
    path: '/products',
    width: 1280,
    contact: '/contact',
    add: 'Add to quote',
    added: 'In your quote',
    request: 'Request a quote',
    none: 'Nothing in your quote',
  },
  {
    path: '/ru/products',
    width: 390,
    contact: '/ru/contact',
    add: 'Добавить в запрос',
    added: 'В запросе',
    request: 'Запросить расчёт',
    none: 'В запросе ничего нет',
  },
]) {
  test(`${path} at ${width}px: two colours picked open the form with both, and Back brings the list back`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto(path)
    await scriptsHaveRun(page)
    const card = page.locator('.product-card').first()
    const pick = card.locator('.product-card__ask')
    const bar = page.locator('.quote-bar')
    await expect(pick).toContainText(add)
    await expect(bar.getByRole('link')).toHaveCount(0)

    await pick.click()
    await expect(pick).toContainText(added)
    await card.locator('.card-gallery__dot').nth(1).click()
    await expect(pick).toContainText(add)
    await pick.click()
    const open = bar.getByRole('link', { name: `${request} (2)` })
    await expect(open).toBeInViewport()

    const stored = await page.evaluate(() => [localStorage.length, sessionStorage.length])
    expect(stored, 'the list must not be kept on the device').toEqual([0, 0])

    await open.click()
    await expect(page).toHaveURL(new RegExp(`${contact}\\?garments=[^,]+,[^,]+#inquiry$`))
    await expect(page.locator('.garment-picker__row')).toHaveCount(2)

    await page.goBack()
    await expect(open).toBeVisible()
    // A reload cannot come from the browser's kept copy: the address alone brings it back.
    await page.reload()
    await expect(open).toBeVisible()
    await card.locator('.product-card__ask').click()
    await expect(bar.getByRole('link', { name: `${request} (1)` })).toBeVisible()
    // Emptied, the status still has words: with none, a screen reader hears nothing (23 Dec 2026).
    await card.locator('.card-gallery__dot').nth(1).click()
    await card.locator('.product-card__ask').click()
    await expect(bar.getByRole('link')).toHaveCount(0)
    await expect(bar).toHaveText(none)
  })
}

// A family chip is a `#` link, and took the list's place in the address: a reload, or Back from the
// form, then opened an empty list (live, 23 Dec 2026).
test('a family chip keeps the list, through a reload and Back from the form', async ({ page }) => {
  await page.goto('/products')
  await scriptsHaveRun(page)
  await page.locator('.product-card__ask').first().click()
  const open = page.locator('.quote-bar').getByRole('link', { name: 'Request a quote (1)' })
  const chip = page.locator('nav.filter-bar a.filter-chip:not([data-empty])').first()
  const family = (await chip.getAttribute('href')) ?? ''
  await chip.click()
  await expect(page.locator(family)).toBeInViewport()
  await expect(page).toHaveURL(/#quote=/)
  await page.reload()
  await expect(open).toBeVisible()
  await chip.click()
  await expect(page).toHaveURL(/#quote=/)
  await open.click()
  await expect(page).toHaveURL(/\/contact\?garments=/)
  await page.goBack()
  await expect(open).toBeVisible()
})

for (const [path, words] of [
  ['/products', 'Your quote is full (10)'],
  ['/ru/products', 'В запросе уже 10 изделий'],
] as const) {
  test(`${path}: a full list says why nothing more can be added`, async ({ page }) => {
    const ten = Array.from({ length: 10 }, (_, i) => `g${i}:wine`).join(',')
    await page.goto(`${path}#quote=${ten}`)
    await scriptsHaveRun(page)
    const pick = page.locator('.product-card__ask').first()
    await expect(pick).toContainText(words)
    await expect(pick).toBeDisabled()
    await expect(pick).not.toContainText('+')
  })
}

// On a phone the site's contact bar stands at the foot too, and covered the button whole. A click
// did not notice: Playwright scrolls until a covered link comes free, and a person does not.
test('on a phone the contact bar steps aside for the quote button', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/products')
  await scriptsHaveRun(page)
  const contactBar = page.locator('.site-action-bar')
  const pick = page.locator('.product-card__ask').first()
  await pick.evaluate((row) => row.scrollIntoView({ block: 'center' }))
  await expect(contactBar).toBeVisible()
  await pick.click()
  await expect(contactBar).toBeHidden()
  const onTop = () =>
    page.locator('.quote-bar a').evaluate((link) => {
      const box = link.getBoundingClientRect()
      return link.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    })
  await expect.poll(onTop).toBe(true)
  await pick.click()
  await expect(contactBar).toBeVisible()
})

test('without scripts a card keeps its own link to the form', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('/products')
  await expect(page.locator('.product-card__ask').first()).toHaveAttribute(
    'href',
    /^\/contact\?garment=/,
  )
  await context.close()
})

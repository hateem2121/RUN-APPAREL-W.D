import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * Multi-garment quote picker inside the single-step contact form (/contact and /ru/contact).
 *
 * Uses TEST-NET-2 (198.51.100.0/24, RFC 5737) for POSTs so rate-limit buckets never collide
 * with inquiry.spec.ts (TEST-NET-1) or inquirySecurity.spec.ts.
 */
function ownAddress(seed: number) {
  return `198.51.100.${10 + (seed % 200)}`
}

async function fillRequired(page: Page) {
  await page.fill('.inquiry-form [name="name"]', 'Dana Okafor')
  await page.fill('.inquiry-form [name="email"]', 'dana@northfield.example')
  await page.fill('.inquiry-form [name="phone"]', '+44 7700 900123')
  const msg = page.locator('.inquiry-form [name="message"]')
  if ((await msg.inputValue()).trim() === '') {
    await msg.fill('Quote for our autumn team kit.')
  }
}

test.describe('multi-garment quote picker', () => {
  test('adds multiple garments with quantities, switches colourway, and submits cleanly', async ({
    page,
    context,
  }) => {
    await page.goto('/contact')
    await scriptsHaveRun(page)

    const picker = page.locator('.garment-picker')
    await expect(picker).toBeVisible()
    await expect(picker.locator('.garment-picker__heading')).toContainText('0 of 10')
    await expect(picker.locator('.garment-picker__row')).toHaveCount(0)

    // Privacy check: zero cookies, zero localStorage, and no unexpected sessionStorage keys on plain visit.
    expect(await context.cookies()).toEqual([])
    expect(
      await page.evaluate(
        () => window.localStorage.length + Object.keys(window.sessionStorage).length,
      ),
    ).toBe(0)

    // Add first garment via the search/add row.
    const search = picker.locator('.garment-picker__search')
    await search.click()
    await search.fill('N001')
    await picker.locator('.garment-picker__add-btn').click()

    await expect(picker.locator('.garment-picker__row')).toHaveCount(1)
    await expect(picker.locator('.garment-picker__heading')).toContainText('1 of 10')

    // Add a second garment colourway via the popover list.
    await search.click()
    const secondOption = page.locator('.garment-picker__option').first()
    await expect(secondOption).toBeVisible()
    await secondOption.click()

    await expect(picker.locator('.garment-picker__row')).toHaveCount(2)
    await expect(picker.locator('.garment-picker__heading')).toContainText('2 of 10')

    // Set quantities on both rows.
    const qtyInputs = picker.locator('.garment-picker__qty')
    await qtyInputs.nth(0).fill('250')
    await qtyInputs.nth(1).fill('500')

    // Verify message textarea auto-populated with both garments and quantities.
    const messageValue = await page.locator('#inquiry-message').inputValue()
    expect(messageValue).toContain('N001')
    expect(messageValue).toContain('qty: 250')
    expect(messageValue).toContain('qty: 500')

    // Verify native <select> is still absent (X6 guard).
    await expect(page.locator('.inquiry-form select')).toHaveCount(0)

    // Submit the form with a dedicated TEST-NET-2 IP and confirm acceptance.
    await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ownAddress(1) })
    await fillRequired(page)
    await page.locator('.inquiry-form button[type="submit"]').click()

    await expect(page.locator('.inquiry-done')).toBeVisible()
  })

  test('pre-populates from ?garments= and silently ignores unknown or malformed slugs', async ({
    page,
  }) => {
    await page.goto('/contact?garments=n001:wine,bogus-slug:red,n001:black#inquiry')
    await scriptsHaveRun(page)

    const picker = page.locator('.garment-picker')
    await expect(picker.locator('.garment-picker__row')).toHaveCount(2)
    await expect(picker.locator('.garment-picker__heading')).toContainText('2 of 10')

    // Unknown slug must never be echoed into the DOM.
    const bodyText = await picker.textContent()
    expect(bodyText).not.toContain('bogus-slug')

    // Message is prefilled with both valid published colourways.
    const message = await page.locator('#inquiry-message').inputValue()
    expect(message).toContain('N001')
    expect(message).not.toContain('bogus-slug')

    // Remove one garment and confirm count drops to 1.
    await picker.locator('.garment-picker__remove').first().click()
    await expect(picker.locator('.garment-picker__row')).toHaveCount(1)
    await expect(picker.locator('.garment-picker__heading')).toContainText('1 of 10')
  })

  test('preserves legacy ?garment=&colour= handoff banner alongside the picker', async ({
    page,
  }) => {
    await page.goto('/contact?garment=n001&colour=wine#inquiry')
    await scriptsHaveRun(page)

    await expect(page.locator('.inquiry-form__about')).toBeVisible()
    await expect(page.locator('.garment-picker__row')).toHaveCount(1)
    await expect(page.locator('.garment-picker__heading')).toContainText('1 of 10')
  })

  test('renders localized Russian picker labels and prefilled kit intro on /ru/contact', async ({
    page,
  }) => {
    await page.goto('/ru/contact?garments=n001:wine,n001:black#inquiry')
    await scriptsHaveRun(page)

    const picker = page.locator('.garment-picker')
    await expect(picker).toBeVisible()
    await expect(picker.locator('.garment-picker__heading')).toContainText('Изделия в запросе')
    await expect(picker.locator('.garment-picker__heading')).toContainText('2 из 10')
    await expect(picker.locator('.garment-picker__row')).toHaveCount(2)

    const message = await page.locator('#inquiry-message').inputValue()
    expect(message).toContain('Меня интересуют 2 изделия:')
    expect(message).toContain('N001')

    // Russian words find a garment (23 Dec 2026); until then only its English name and code did.
    const search = picker.getByRole('combobox')
    await search.fill('спортивная')
    // The results open in a layer of their own, outside the picker.
    const results = page.locator('#garment-picker-listbox [role="option"]')
    await expect(results).toHaveText([/N001/])
    await search.fill('велосипед')
    await expect(results).toHaveCount(0)
  })

  // At 320px with large text the controls ran 209px past the picker and scrolled the page (Loop,
  // 2 Jan 2027; WCAG 2.2 SC 1.4.10 and 1.4.4).
  test('on a narrow phone with large text the picker stays inside its box', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 })
    await page.goto('/contact?garments=n001:wine,n001:black#inquiry')
    await scriptsHaveRun(page)
    await expect(page.locator('.garment-picker__row')).toHaveCount(2)
    // A live colour name: with one-word names this test passed while the live button was 388px wide.
    await page
      .locator('.garment-picker__colour-text')
      .first()
      .evaluate((name) => {
        name.textContent = 'Claret Red / Puck Black'
      })
    await page.addStyleTag({ content: 'html { font-size: 200% }' })
    await expect
      .poll(() =>
        page.locator('.garment-picker').evaluate((picker) => {
          const right = picker.getBoundingClientRect().right
          const held = picker.querySelectorAll(
            '.garment-picker__controls > *, .garment-picker__add-row > *',
          )
          return [...held].filter((each) => each.getBoundingClientRect().right > right + 0.5).length
        }),
      )
      .toBe(0)
  })

  // Closed, the search box named a list that was not on the page; with no match, the list held a
  // paragraph (Loop, 2 Jan 2027). WAI-ARIA 1.2: `aria-controls` points at what is there.
  test('the search box points only at a list that is on the page', async ({ page }) => {
    await page.goto('/contact?garments=n001:wine#inquiry')
    await scriptsHaveRun(page)
    const search = page.locator('.garment-picker').getByRole('combobox')
    await expect(search).not.toHaveAttribute('aria-controls')
    await search.focus()
    await expect(search).toHaveAttribute('aria-controls', 'garment-picker-listbox')
    await expect(page.locator('#garment-picker-listbox[role="listbox"]')).toBeVisible()
    await search.fill('zzzz')
    await expect(page.locator('.garment-picker__empty')).toBeVisible()
    await expect(page.locator('.garment-picker__popup[role="listbox"]')).toHaveCount(0)
    await expect(search).not.toHaveAttribute('aria-controls')
    await expect(search).toHaveAttribute('aria-expanded', 'false')
  })

  /*
   * Until 23 Dec 2026 the names were plain words: a buyer with garments in the quote had no way
   * back to any of them from the form.
   */
  for (const [path, folder, hint] of [
    ['/contact', '/products', '(opens in a new tab)'],
    ['/ru/contact', '/ru/products', '(откроется в новой вкладке)'],
  ] as const) {
    test(`${path}: each name opens its garment in the chosen colour, and the form is kept`, async ({
      page,
      context,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(`${path}?garments=n001:wine,n001:black#inquiry`)
      await scriptsHaveRun(page)
      const picker = page.locator('.garment-picker')
      const names = picker.locator('.garment-picker__name a')
      await expect(names).toHaveCount(2)
      await expect(names.nth(0)).toHaveAttribute('href', `${folder}/n001/wine`)
      await expect(names.nth(1)).toHaveAttribute('href', `${folder}/n001/black`)
      expect(await names.nth(0).getAttribute('target')).toBe('_blank')
      // The two rows are the same garment, so a screen reader hears the colour as well.
      await expect(names.nth(0)).toHaveAccessibleName(/\(N001\)\s+Wine/)
      expect(await names.nth(0).textContent()).toContain(hint)
      expect((await names.nth(0).boundingBox())?.height).toBeGreaterThanOrEqual(44)

      // Another colour in the row: the link follows it.
      await picker.locator('.garment-picker__colour-trigger').first().click()
      await page.locator('.garment-picker__popup [role="option"]:not([disabled])').last().click()
      const chosen = await picker.locator('input[name="garments"]').first().inputValue()
      expect(chosen).not.toBe('n001:wine')
      await expect(names.nth(0)).toHaveAttribute('href', `${folder}/${chosen.replace(':', '/')}`)

      await page.fill('.inquiry-form [name="name"]', 'Dana Okafor')
      const opened = context.waitForEvent('page')
      await names.nth(0).click()
      const tab = await opened
      await expect.poll(() => tab.url()).toContain(`${folder}/${chosen.replace(':', '/')}`)
      await expect(page.locator('.inquiry-form [name="name"]')).toHaveValue('Dana Okafor')
      expect(new URL(page.url()).pathname).toBe(path)
    })
  }

  test('fits desktop and mobile viewports in dark mode and high contrast without horizontal overflow', async ({
    browser,
  }) => {
    for (const opts of [
      { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' as const },
      { viewport: { width: 390, height: 844 }, colorScheme: 'light' as const },
      {
        viewport: { width: 1280, height: 800 },
        forcedColors: 'active' as const,
      },
    ]) {
      const ctx = await browser.newContext(opts)
      const page = await ctx.newPage()
      await page.goto('/contact?garments=n001:wine,n001:black#inquiry')
      await scriptsHaveRun(page)

      const picker = page.locator('.garment-picker')
      await expect(picker).toBeVisible()
      await expect(picker.locator('.garment-picker__row')).toHaveCount(2)

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(overflow).toBeLessThanOrEqual(0)
      await ctx.close()
    }
  })

  test('a colour typed in the search is the colour added, with its swatch', async ({ page }) => {
    await page.goto('/contact')
    await scriptsHaveRun(page)
    const picker = page.locator('.garment-picker')
    const search = picker.locator('.garment-picker__search')
    await search.fill('n001 black')
    await search.press('Enter')
    await expect(picker.locator('input[name="garments"]')).toHaveValue('n001:black')
    const swatch = picker.locator('.garment-picker__row .garment-picker__swatch')
    await expect(swatch).toHaveCount(1)
    expect(await swatch.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(
      'rgba(0, 0, 0, 0)',
    )
    // Taken already, and nothing else is that black: said aloud, and nothing is added.
    await search.fill('n001 black')
    await expect(picker.locator('[role="status"]')).toHaveText(
      'No published garments match your search.',
    )
  })

  // 25 Dec 2026: on the English page "shorts", "leggings" and "t-shirt" found none of the 55 garments;
  // the Russian page has searched types and categories since 23 Dec.
  test('finds a garment by its type and its category in English too', async ({ page }) => {
    await page.goto('/contact')
    await scriptsHaveRun(page)
    const search = page.locator('.garment-picker__search')
    await search.click()
    for (const words of ['training tee', 'sportswear']) {
      await search.fill(words)
      await expect(
        page.locator('.garment-picker__option').first(),
        `"${words}" finds something`,
      ).toBeVisible()
    }
    await search.fill('wetsuit')
    await expect(page.locator('.garment-picker__option')).toHaveCount(0)
  })

  // 25 Dec 2026: the inquiry reached the team under the garment the buyer had taken out of the list.
  test('a changed list takes the old garment out of the subject and the "Asking about" line', async ({
    page,
  }) => {
    await page.goto('/contact?garment=n001&colour=wine')
    await scriptsHaveRun(page)
    const subject = page.locator('.inquiry-form input[type="hidden"][name="subject"]')
    const about = page.locator('.inquiry-form__about')
    await expect(subject).toHaveValue(/N001/)
    await expect(about).toBeVisible()

    // The quantity is not another garment: nothing else changes.
    await page.locator('.garment-picker__row .garment-picker__qty').fill('400')
    await expect(about).toBeVisible()

    await page.locator('.garment-picker__remove').click()
    await expect(page.locator('.garment-picker__row')).toHaveCount(0)
    await expect(about).toBeHidden()
    // Empty, so the server names the subject from the garments that are sent (`contact/submit`).
    await expect(subject).toHaveValue('')
  })

  test('works from the keyboard: arrows choose, colours change, focus survives a removal', async ({
    page,
  }) => {
    await page.goto('/contact?garments=n001:wine,n001:black#inquiry')
    await scriptsHaveRun(page)
    const picker = page.locator('.garment-picker')
    const search = picker.locator('.garment-picker__search')
    await search.focus()
    // The local database publishes few garments, so the ends are what is checked: down is the first
    // option, and up from there wraps to the last.
    const options = page.locator('[id^="garment-option-"]')
    await search.press('ArrowDown')
    await expect(search).toHaveAttribute('aria-activedescendant', 'garment-option-0')
    await expect(options.first()).toHaveAttribute('aria-selected', 'true')
    await search.press('ArrowUp')
    const last = (await options.count()) - 1
    await expect(search).toHaveAttribute('aria-activedescendant', `garment-option-${last}`)
    await search.press('Enter')
    await expect(picker.locator('.garment-picker__row')).toHaveCount(3)
    await expect(picker.locator('[role="status"]')).toContainText('added.')
    // The typing cursor never left the search box.
    await expect(search).toBeFocused()

    // The colour menu: open, arrow, choose; the focus comes back to the same button.
    const colour = picker.locator('.garment-picker__colour-trigger').first()
    await expect(colour).toHaveAccessibleName(/Wine/)
    await colour.focus()
    await colour.press('Enter')
    const free = page.locator('.garment-picker__popup [role="option"]:not([disabled])')
    await expect(free.first()).toBeVisible()
    await page.keyboard.press('End')
    await expect(free.last()).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(colour).toBeFocused()

    // Remove the first row: the next row's button has the focus, not the top of the page.
    await picker.locator('.garment-picker__remove').first().click()
    await expect(picker.locator('.garment-picker__remove').first()).toBeFocused()
    await expect(picker.locator('[role="status"]')).toContainText(/N001 \S.* removed\./)
  })

  /*
   * 1 Jan 2027: at the tenth garment the search box and "Add" switched themselves off under the
   * keyboard, and the focus fell to the top of the page (WCAG 2.4.3). They stay focusable and do
   * nothing. This database has five pairs, so the page is handed a longer list for the limit.
   */
  const tenPairs = (page: Page) =>
    page.route(/\/contact(\?|$)/, async (route) => {
      const response = await route.fetch()
      const body = (await response.text()).replace(
        /(\\"catalog\\":\[.*?\\"colours\\":\[)(\{[^{}]*\})/,
        (_, before, one) =>
          before +
          Array.from({ length: 8 }, (_, i) =>
            one.replace(/\\"slug\\":\\"[^"\\]+/, `\\"slug\\":\\"extra-${i}`),
          ).join() +
          `,${one}`,
      )
      await route.fulfill({ response, body })
    })

  for (const way of ['Enter in the search', 'the Add button', 'an option in the list'])
    test(`the tenth garment, by ${way}, leaves the focus where it was`, async ({ page }) => {
      await tenPairs(page)
      await page.goto('/contact')
      await scriptsHaveRun(page)
      const search = page.locator('.garment-picker__search')
      const add = page.locator('.garment-picker__add-btn')
      const rows = page.locator('.garment-picker__row')
      const addOne = async () => {
        if (way === 'the Add button') {
          await add.focus()
          return page.keyboard.press('Enter')
        }
        await search.focus()
        await search.press('ArrowDown')
        if (way === 'Enter in the search') return search.press('Enter')
        return page.locator('#garment-option-0').click()
      }
      for (let count = 1; count <= 10; count += 1) {
        await addOne()
        await expect(rows).toHaveCount(count)
      }
      const kept = way === 'the Add button' ? add : search
      await expect(kept).toBeFocused()
      await expect(kept).toHaveAttribute('aria-disabled', 'true')
      // A second press, or typing, changes nothing: an eleventh is not added and the tenth stays.
      await page.keyboard.press('Enter')
      await page.keyboard.type('n')
      await expect(rows).toHaveCount(10)
      await expect(search).toHaveValue('')
      await expect(page.locator('.garment-picker__popup--search')).toHaveCount(0)
      await expect(kept).toBeFocused()

      // Taking one out opens the list again.
      await page.locator('.garment-picker__remove').first().click()
      await expect(search).not.toHaveAttribute('aria-disabled')
      await search.fill('n001')
      await expect(page.locator('#garment-option-0')).toBeVisible()
    })

  test('adding the last colour there is leaves the focus on the Add button', async ({ page }) => {
    await page.goto('/contact?garments=n001:wine,n001:blush,n001:butter,n001:lime#inquiry')
    await scriptsHaveRun(page)
    const add = page.locator('.garment-picker__add-btn')
    await add.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.garment-picker__row')).toHaveCount(5)
    await expect(add).toBeFocused()
    await expect(add).toHaveAttribute('aria-disabled', 'true')
  })

  // 30 Dec 2026: Tab closed the list and Shift+Tab left it open, over the page, in all three engines.
  for (const key of ['Tab', 'Shift+Tab'])
    test(`${key} out of the search closes its list`, async ({ page }) => {
      await page.goto('/contact')
      await scriptsHaveRun(page)
      const search = page.locator('.garment-picker__search')
      const options = page.locator('.garment-picker__popup--search')
      await search.click()
      await expect(options).toBeVisible()
      await search.press(key)
      await expect(search).not.toBeFocused()
      await expect(options).toHaveCount(0)
    })

  // Two colours of one garment both read "Remove N001": nobody listening could tell them apart (2 Jan 2027).
  for (const [path, verb, gone] of [
    ['/contact', 'Remove', 'N001 Wine removed.'],
    ['/ru/contact', 'Удалить', 'Удалено: N001 Wine.'],
  ] as const)
    test(`${path}: each remove button says which colour it removes`, async ({ page }) => {
      await page.goto(`${path}?garments=n001:wine,n001:black#inquiry`)
      await scriptsHaveRun(page)
      const picker = page.locator('.garment-picker')
      const remove = picker.locator('.garment-picker__remove')
      await expect(remove.nth(0)).toHaveAccessibleName(`${verb} N001 Wine`)
      await expect(remove.nth(1)).toHaveAccessibleName(`${verb} N001 Black`)
      await remove.nth(0).click()
      await expect(picker.locator('[role="status"]')).toContainText(gone)
    })

  test('every WhatsApp link in the page carries the list, and the footer keeps its own', async ({
    page,
  }) => {
    await page.goto('/contact?garments=n001:wine,n001:black#inquiry')
    await scriptsHaveRun(page)
    const texts = (root: string) =>
      page
        .locator(`${root} a[href^="https://wa.me/"]`)
        .evaluateAll((links) =>
          links.map(
            (link) => new URL((link as HTMLAnchorElement).href).searchParams.get('text') ?? '',
          ),
        )
    const before = await texts('main')
    expect(before.length).toBeGreaterThan(2)
    for (const text of before) expect(text).toMatch(/2 garments[\s\S]*Wine[\s\S]*Black/)

    const picker = page.locator('.garment-picker')
    await picker.locator('.garment-picker__qty').first().fill('250')
    await expect.poll(async () => (await texts('main'))[0]).toContain('qty: 250')
    await picker.locator('.garment-picker__remove').first().click()
    await picker.locator('.garment-picker__remove').first().click()
    await expect.poll(async () => (await texts('main'))[0]).toContain('visiting wear-run.com')
    for (const text of await texts('footer')) expect(text).not.toContain('garments')
  })

  test('every email link in the page carries the list too, in both languages', async ({ page }) => {
    const mails = () =>
      page.locator('main a[href^="mailto:"]').evaluateAll((links) =>
        links.map((link) => {
          const at = new URL((link as HTMLAnchorElement).href)
          return `${at.searchParams.get('subject')} | ${at.searchParams.get('body')}`
        }),
      )
    for (const [path, one, two, listed] of [
      [
        '/contact',
        'Product Inquiry:',
        'Quote for 2 garments:',
        /2 garments[\s\S]*Wine[\s\S]*Black/,
      ],
      ['/ru/contact', 'Запрос по изделию:', 'Изделия в запросе:', /Wine[\s\S]*Black/],
    ] as const) {
      await page.goto(`${path}?garments=n001:wine,n001:black#inquiry`)
      await scriptsHaveRun(page)
      const before = await mails()
      expect(before).toHaveLength(4)
      for (const mail of before) {
        expect(mail).toContain(two)
        expect(mail).toMatch(listed)
      }

      // The buyer takes one out, then the other: the links follow, then go back to a plain address.
      const remove = page.locator('.garment-picker__remove')
      await remove.first().click()
      await expect
        .poll(async () => (await mails()).every((mail) => mail.startsWith(one)))
        .toBe(true)
      await remove.first().click()
      await expect.poll(mails).toEqual(Array(4).fill('null | null'))
    }
  })

  test.describe('with scripting off', () => {
    test.use({ javaScriptEnabled: false })

    test('renders native details/checkbox fallback and submits selected garments', async ({
      page,
    }) => {
      await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ownAddress(55) })
      await page.goto('/contact?garments=n001:wine#inquiry')

      const details = page.locator('.garment-picker__noscript')
      await expect(details).toBeVisible()
      // Pre-populated from ?garments= so <details> is open and n001:wine is checked.
      await expect(details).toHaveAttribute('open', '')
      const wineCheck = details.locator('input[type="checkbox"][value="n001:wine"]')
      await expect(wineCheck).toBeChecked()

      // Check a second colourway and fill a quantity without JS.
      const blackCheck = details.locator('input[type="checkbox"][value="n001:black"]')
      await blackCheck.check()
      await details.locator('input[name="garmentQty:n001:wine"]').fill('300')
      await details.locator('input[name="garmentQty:n001:black"]').fill('150')

      await fillRequired(page)
      await page.locator('.inquiry-form button[type="submit"]').click()

      await expect(page).toHaveURL(/\/contact\?sent=1/)
      await expect(page.locator('.inquiry-done')).toBeVisible()
    })
  })
})

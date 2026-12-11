import { expect, type Page, test } from './offlineMedia'

/**
 * The tech pack guide's download form and the three guide tools (C1 and C6, owner approved every
 * word on 6 Nov 2026), in a real browser against the real route and database.
 *
 * What would have to break for these to fail: the form posting nowhere, the route handing out a file
 * (a request the owner decides since 11 Dec 2026) or not thanking a good request, the script's own
 * check letting an empty form through, a refusal's notice not reaching the page, the privacy link
 * pointing at a section that does not exist, or a tool showing a figure other than the draft's.
 * The unit tests (`route.test.ts`, `guideTools.test.ts`) hold the branches a browser cannot reach.
 */

const GUIDE = '/guides/tech-pack-template'

/**
 * The form's script has taken over: it switches the browser's own check off (`noValidate`, an effect
 * in `TemplateDownload.tsx`). Before that, the browser's required-field bubble stops a click on an
 * empty form, React never hears it, and the form's own words never appear: CI's chromium shard
 * failed that way twice on PR #656 (run 48724730826, 11 Dec 2026) while #653's own run had passed.
 * The footer clock (`scriptsHaveRun`) is no proof here: it can tick before this effect has run.
 */
async function formScriptHasRun(page: Page) {
  await expect(page.locator('form:has(#template-name)')).toHaveJSProperty('noValidate', true, {
    timeout: 15_000,
  })
}

async function fillForm(page: Page) {
  await page.locator('#template-name').fill('Test Buyer')
  await page.locator('#template-email').fill('buyer@e2e.example')
  await page.locator('#template-company').fill('E2E Club')
  await page.locator('#template-country').fill('Canada')
}

test.describe('the tech pack template request', () => {
  // A request the owner decides (11 Dec 2026): a good post is thanked, and no file is ever handed out.
  test('with scripting off, a filled form is thanked on the guide, and no file is given', async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, acceptDownloads: true })
    const page = await context.newPage()
    let downloaded = false
    page.on('download', () => {
      downloaded = true
    })
    await page.goto(GUIDE)
    await fillForm(page)
    await page.getByRole('button', { name: 'Request the template' }).click()
    await expect(page).toHaveURL(new RegExp(`${GUIDE}\\?sent=1#template-problem$`))
    // On screen, not merely on the page: the thanks once landed above the form, under the bar, where
    // a visitor without scripting would not see it and might send the form again (11 Dec 2026).
    await expect(
      page.getByText(
        'Thank you. We review each request and email the template if we can share it.',
      ),
    ).toBeInViewport()
    expect(downloaded).toBe(false)
    await context.close()
  })

  test('with scripting on, it thanks them in place, and no file is given', async ({ page }) => {
    let downloaded = false
    page.on('download', () => {
      downloaded = true
    })
    await page.goto(GUIDE)
    // The thanks in place is the form script's: a click before it runs posts the page instead.
    await formScriptHasRun(page)
    await fillForm(page)
    await page.getByRole('button', { name: 'Request the template' }).click()
    await expect(
      page.getByRole('status').filter({
        hasText: 'Thank you. We review each request and email the template if we can share it.',
      }),
    ).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`${GUIDE}$`))
    expect(downloaded).toBe(false)
  })

  test('an empty form is stopped in the page, in the form’s words, with focus on the first box', async ({
    page,
  }) => {
    await page.goto(GUIDE)
    await formScriptHasRun(page)
    let posted = false
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith(`${GUIDE}/download`)) posted = true
    })
    await page.getByRole('button', { name: 'Request the template' }).click()
    await expect(page.getByText('Enter your name.')).toBeVisible()
    await expect(page.getByText('Enter your company email address.')).toBeVisible()
    await expect(page.getByText('Enter your company’s name.')).toBeVisible()
    await expect(page.getByText('Enter your country.')).toBeVisible()
    await expect(page.locator('#template-name')).toBeFocused()
    await expect(page.locator('#template-name')).toHaveAttribute('aria-invalid', 'true')
    expect(posted, 'an empty form reached the server').toBe(false)
  })

  test('the updates box starts unticked, and the four needed boxes are required', async ({
    page,
  }) => {
    await page.goto(GUIDE)
    await expect(page.getByLabel('Send me occasional updates')).not.toBeChecked()
    // By id: a needed box's label ends in its "*", so a label locator is fragile here.
    for (const id of ['name', 'email', 'company', 'country']) {
      await expect(page.locator(`#template-${id}`)).toHaveAttribute('required', '')
    }
    await expect(page.locator('#template-job')).not.toHaveAttribute('required', '')
    await expect(page.locator('#template-whatsapp')).not.toHaveAttribute('required', '')
  })

  test('a refusal comes back as its own message, focused', async ({ page }) => {
    await page.goto(`${GUIDE}?error=too-many#template-problem`)
    const notice = page.locator('#template-problem')
    await expect(notice).toHaveText(
      'That is several requests in a short time. Please wait a few minutes and try again.',
    )
    await expect(notice).toBeFocused()
    // NEGATIVE CONTROL: with no code there is no notice at all.
    await page.goto(GUIDE)
    await expect(page.locator('#template-problem')).toHaveCount(0)
  })

  test('the line beside the button links to the privacy page’s own section', async ({ page }) => {
    await page.goto(GUIDE)
    const link = page.getByRole('link', { name: 'Privacy notice.' })
    await expect(link).toHaveAttribute('href', '/privacy#template-downloads')
    await page.goto('/privacy#template-downloads')
    await expect(page.locator('h2#template-downloads')).toHaveText('Template requests')
    await expect(page.locator('nav.legal__toc a[href="#template-downloads"]')).toHaveText(
      'Template requests',
    )
  })
})

test.describe('the guides’ small tools (C6)', () => {
  test('the GSM converter shows the draft’s figure, both ways', async ({ page }) => {
    await page.goto('/guides/sportswear-fabrics-and-weights#gsm-converter')
    const tool = page.locator('#gsm-converter')
    await tool.getByLabel('Fabric weight (grams per square meter)').fill('180')
    await expect(tool.locator('output')).toHaveText('180 GSM is 5.31 ounces per square yard.')
    await tool.getByRole('radio', { name: 'Ounces per square yard (oz/yd²)' }).check()
    await tool.getByLabel('Fabric weight (ounces per square yard)').fill('5,3')
    await expect(tool.locator('output')).toHaveText('5.3 ounces per square yard is 179.7 GSM.')
  })

  test('the carton calculator rounds once, after the total', async ({ page }) => {
    await page.goto('/guides/shipping-and-import-duties#cbm-calculator')
    const tool = page.locator('#cbm-calculator')
    await tool.getByLabel('Length, in centimeters').fill('55')
    await tool.getByLabel('Width, in centimeters').fill('35')
    await tool.getByLabel('Height, in centimeters').fill('30')
    await tool.getByLabel('Number of cartons').fill('25')
    await expect(tool.locator('output')).toHaveText(
      'One carton: 0.058 cubic meters (CBM), or 2.04 cubic feet. All 25 cartons: 1.444 cubic meters, or 50.99 cubic feet.',
    )
    await tool.getByLabel('Number of cartons').fill('2.5')
    await expect(
      tool.getByText('The number of cartons must be a whole number, 1 or more.'),
    ).toBeVisible()
  })

  test('the ball size lookup answers from the chosen country’s list', async ({ page }) => {
    await page.goto('/guides/how-soccer-balls-are-made#ball-size-lookup')
    const tool = page.locator('#ball-size-lookup')
    await tool.getByLabel('Age group, as The FA names it').selectOption('Under 12 (Year 7)')
    await expect(tool.locator('output')).toHaveText(
      'Under 12 (Year 7): size 4 (The FA’s FutureFit table).',
    )
    await tool.getByRole('radio', { name: 'United States' }).check()
    // A change of country rebuilds the list and clears the answer.
    await expect(tool.locator('output')).toHaveText('')
    await expect(
      tool.getByLabel('Age group, as US Youth Soccer names it').locator('option'),
    ).toHaveCount(13)
    await tool.getByLabel('Age group, as US Youth Soccer names it').selectOption('13 and under')
    await expect(tool.locator('output')).toHaveText(
      '13 and under: size 5 (US Youth Soccer, Rule 303).',
    )
  })
})

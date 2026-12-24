import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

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
 * in `TemplateDownload.tsx`). Before that, the browser's required-field bubble would stop a click on
 * an empty form, and React would never hear it. The footer clock (`scriptsHaveRun`) is no proof
 * here: it can tick before this effect has run.
 *
 * This wait was added for the failures on PR #656 (run 48724730826, 11 Dec 2026), but it was not
 * their cause: that run's trace has `novalidate` on the form at the moment of the press. The cause
 * was the press landing beside a button still rising into place (`pressAtRest` below).
 */
async function formScriptHasRun(page: Page) {
  await expect(page.locator('form:has(#template-name)')).toHaveJSProperty('noValidate', true, {
    timeout: 15_000,
  })
}

/** How far the element moves between now and two frames later (0 once it is at rest). */
const movesInAFrame = (element: Element) =>
  new Promise<number>((done) => {
    const top = element.getBoundingClientRect().top
    requestAnimationFrame(() =>
      requestAnimationFrame(() => done(element.getBoundingClientRect().top - top)),
    )
  })

/**
 * Press the button only once it has been scrolled to and has stopped moving.
 *
 * ⚠️ THE FORM'S SECTION RISES 24px AS IT SCROLLS IN (`site-reveal` in site.css: a scroll-driven
 * `translateY(var(--reveal-y))`, and `--reveal-y` is 24px), and the browser moves it only at its
 * next frame, not at the moment of the scroll. A plain `click()` on the button far down the page
 * scrolls to it, measures it straight away, and aims at its middle: it measures the button 24px
 * below where it comes to rest. 24px is half of the button's 48px, so the aim is the resting
 * button's bottom edge, and a fraction of a pixel decides whether the press counts. In CI it did
 * not: Playwright aimed at y 402.15 on a box measured at 378.16, and the failure screenshot shows the
 * button at rest on rows 354 to 401. Playwright 1.64.1 checks only a click's first event against
 * the button ("result === void 0" in its hit-target interceptor), so the lost press went unreported,
 * nothing was sent, and the form's words never came. The same numbers are in the failing traces of
 * PR #656 (run 48724730826), PR #664 (run 48761670232) and PR #667 (run 48822470706, job
 * 150114977237), the retry included each time. A fraction of a pixel that moves with the page's
 * layout is why the same test passes on other runs and machines. A visitor is not affected: a
 * person presses the button where it is drawn, after the frame that moves it.
 *
 * So the scroll comes first, and the press waits until two frames apart give the same place.
 * `click()` then finds the button in view and does not scroll again.
 */
async function pressAtRest(button: ReturnType<Page['locator']>) {
  await button.scrollIntoViewIfNeeded()
  await expect
    .poll(() => button.evaluate(movesInAFrame), { message: 'the button never came to rest' })
    .toBe(0)
  await button.click()
}

async function fillForm(page: Page) {
  await page.locator('#template-name').fill('Test Buyer')
  await page.locator('#template-email').fill('buyer@e2e.example')
  await page.locator('#template-company').fill('E2E Club')
  await page.locator('#template-country').fill('Canada')
}

test.describe('the tech pack template request', () => {
  // A request the owner decides (11 Dec 2026): a good post is thanked, and no file is ever handed out.
  test('with scripting off, a filled form hides the form and shows the shared confirmation with SLA, and no file is given', async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, acceptDownloads: true })
    const page = await context.newPage()
    let downloaded = false
    page.on('download', () => {
      downloaded = true
    })
    await page.goto(GUIDE)
    await expect(page.locator('.template-download__sla')).toContainText('1 working day')
    await expect(page.locator('#template-job')).not.toBeVisible()
    await page.locator('summary.template-form__more-summary').click()
    await expect(page.locator('#template-job')).toBeVisible()
    await expect(page.locator('#template-whatsapp')).toBeVisible()
    await fillForm(page)
    await page.getByRole('button', { name: 'Request the template' }).click()
    await expect(page).toHaveURL(new RegExp(`${GUIDE}\\?sent=1&proof=[^&#]+#template-problem$`))
    expect(page.url()).not.toContain('buyer@e2e.example')
    // The form is hidden and the shared confirmation panel takes its place.
    await expect(page.locator('#template-download')).toBeHidden()
    const confirmation = page.locator('#template-problem.template-download__confirmation')
    await expect(confirmation).toBeVisible()
    await expect(confirmation).toBeInViewport()
    await expect(confirmation).toContainText(
      'Thank you. We review each request and email the template within 1 working day if we can share it.',
    )
    await expect(confirmation).toContainText('tech pack template')
    await expect(confirmation).toContainText('Within 1 working day')
    await expect(
      confirmation.getByRole('link', { name: 'Request another template' }),
    ).toHaveAttribute('href', `${GUIDE}#template-download`)
    await expect(confirmation.getByRole('link', { name: /WhatsApp us/ })).toBeVisible()
    expect(downloaded).toBe(false)
    await context.close()
  })

  test('with scripting on, shows Sending… while submitting, hides the form, focuses confirmation with template, SLA and email, and lets buyer reset', async ({
    page,
  }) => {
    let downloaded = false
    page.on('download', () => {
      downloaded = true
    })
    await page.goto(GUIDE)
    // The thanks in place is the form script's: a click before it runs posts the page instead.
    await formScriptHasRun(page)
    await expect(page.locator('.template-download__sla')).toContainText('1 working day')
    await fillForm(page)

    // Hold the response briefly to assert the button switches to "Sending…" while busy.
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route(`**${GUIDE}/download`, async (route) => {
      await held
      await route.continue()
    })

    const submit = page.getByRole('button', { name: 'Request the template' })
    await pressAtRest(submit)
    await expect(page.locator('#template-download button[type="submit"]')).toHaveText('Sending…')
    await expect(page.locator('#template-download button[type="submit"]')).toHaveAttribute(
      'aria-busy',
      'true',
    )
    release()

    const confirmation = page.locator('.template-download__confirmation')
    await expect(confirmation).toBeVisible()
    await expect(confirmation).toBeFocused()
    await expect(confirmation).toBeInViewport()
    await expect(page.locator('#template-download')).toBeHidden()
    await expect(confirmation).toContainText(
      'Thank you. We review each request and email the template within 1 working day if we can share it.',
    )
    await expect(confirmation).toContainText('tech pack template')
    await expect(confirmation).toContainText('Within 1 working day')
    await expect(confirmation).toContainText('buyer@e2e.example')
    await expect(confirmation.getByRole('link', { name: /WhatsApp us/ })).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`${GUIDE}$`))
    expect(page.url()).not.toContain('buyer@e2e.example')
    expect(downloaded).toBe(false)

    // Clicking the reset link restores the empty form and focuses the first input.
    await confirmation.getByRole('link', { name: 'Request another template' }).click()
    await expect(page.locator('#template-download')).toBeVisible()
    await expect(confirmation).toHaveCount(0)
    await expect(page.locator('#template-name')).toBeFocused()
    await expect(page.locator('#template-name')).toHaveValue('')
    await page.unroute(`**${GUIDE}/download`)
  })

  test('an empty form is stopped in the page with a focused top error summary linking to each invalid box', async ({
    page,
  }) => {
    await page.goto(GUIDE)
    await formScriptHasRun(page)
    let posted = false
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith(`${GUIDE}/download`)) posted = true
    })
    // Nothing above scrolls, so this press is the first to reach the button far down the page.
    await pressAtRest(page.getByRole('button', { name: 'Request the template' }))
    const summary = page.locator('#template-download .inquiry-summary[role="alert"]')
    await expect(summary).toBeVisible()
    await expect(summary).toBeFocused()
    await expect(summary.locator('#template-summary-title')).toHaveText(
      'Check these before sending:',
    )
    await expect(summary.locator('a[href="#template-name"]')).toHaveText('Enter your name.')
    await expect(summary.locator('a[href="#template-email"]')).toHaveText(
      'Enter your company email address.',
    )
    await expect(summary.locator('a[href="#template-company"]')).toHaveText(
      'Enter your company’s name.',
    )
    await expect(summary.locator('a[href="#template-country"]')).toHaveText('Enter your country.')

    await expect(page.locator('#template-name-error')).toBeVisible()
    await expect(page.locator('#template-name-error')).toHaveText('Enter your name.')
    await expect(page.locator('#template-email-error')).toBeVisible()
    await expect(page.locator('#template-email-error')).toHaveText(
      'Enter your company email address.',
    )
    await expect(page.locator('#template-company-error')).toBeVisible()
    await expect(page.locator('#template-company-error')).toHaveText('Enter your company’s name.')
    await expect(page.locator('#template-country-error')).toBeVisible()
    await expect(page.locator('#template-country-error')).toHaveText('Enter your country.')
    await expect(page.locator('#template-name')).toHaveAttribute('aria-invalid', 'true')

    // Clicking a summary link focuses that invalid input directly.
    await summary.locator('a[href="#template-email"]').click()
    await expect(page.locator('#template-email')).toBeFocused()
    expect(posted, 'an empty form reached the server').toBe(false)
  })

  test('blurring a touched empty required field shows its inline error without shifting submit on click', async ({
    page,
  }) => {
    await page.goto(GUIDE)
    await formScriptHasRun(page)

    const name = page.locator('#template-name')
    const email = page.locator('#template-email')
    await name.focus()
    await email.focus()
    await expect(page.locator('#template-name-error')).toBeVisible()
    await expect(page.locator('#template-name-error')).toHaveText('Enter your name.')
    await expect(name).toHaveAttribute('aria-invalid', 'true')

    // Typing clears the error immediately.
    await name.fill('Hannah Lind')
    await expect(page.locator('#template-name-error')).toBeHidden()
    await expect(name).not.toHaveAttribute('aria-invalid', 'true')

    // Focusing an empty required field and clicking submit directly skips blur error shift and submits into summary.
    await email.focus()
    await pressAtRest(page.getByRole('button', { name: 'Request the template' }))
    await expect(page.locator('#template-download .inquiry-summary[role="alert"]')).toBeFocused()
  })

  test('country input provides localized datalist suggestions on English and Russian guide pages', async ({
    page,
  }) => {
    await page.goto(GUIDE)
    await expect(page.locator('#template-country')).toHaveAttribute('list', 'inquiry-countries')
    await expect(page.locator('datalist#inquiry-countries option[value="Sweden"]')).toHaveCount(1)

    await page.goto(`/ru${GUIDE}`)
    await expect(page.locator('#template-country')).toHaveAttribute('list', 'inquiry-countries')
    await expect(page.locator('datalist#inquiry-countries option[value="Швеция"]')).toHaveCount(1)
  })

  // The control for `pressAtRest`, both ways: the move it waits out is there to be seen, every
  // time, and its check sees the button still once the move is over.
  test('the control for pressAtRest: straight after the scroll the button is not yet where it rests', async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName !== 'chromium',
      'measured in Chromium, the engine that failed (PR #656, #664, #667)',
    )
    await page.goto(GUIDE)
    const rises = await page.evaluate(
      () =>
        CSS.supports('animation-timeline: view()') &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches,
    )
    expect(rises, 'the section does not rise here, so this control measures nothing').toBe(true)
    const button = page.getByRole('button', { name: 'Request the template' })
    // As a plain `click()` does it: scroll, then measure at once, before the next frame.
    const moved = await button.evaluate(async (element) => {
      element.scrollIntoView({ block: 'center', behavior: 'instant' })
      const first = element.getBoundingClientRect().top
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      return first - element.getBoundingClientRect().top
    })
    test.info().annotations.push({ type: 'moved after the scroll', description: `${moved}px` })
    expect(
      moved,
      'the button was already at rest straight after the scroll, so this control measured nothing',
    ).toBeGreaterThan(0)
    await expect.poll(() => button.evaluate(movesInAFrame)).toBe(0)
  })

  test('the updates box starts unticked, the four needed boxes are required, and optional fields stay collapsed until opened', async ({
    page,
  }) => {
    await page.goto(GUIDE)
    await expect(page.getByLabel('Send me occasional updates')).not.toBeChecked()
    // By id: a needed box's label ends in its "*", so a label locator is fragile here.
    for (const id of ['name', 'email', 'company', 'country']) {
      await expect(page.locator(`#template-${id}`)).toBeVisible()
      await expect(page.locator(`#template-${id}`)).toHaveAttribute('required', '')
    }
    await expect(page.locator('#template-job')).not.toBeVisible()
    await expect(page.locator('#template-whatsapp')).not.toBeVisible()
    await expect(page.locator('#template-job')).not.toHaveAttribute('required', '')
    await expect(page.locator('#template-whatsapp')).not.toHaveAttribute('required', '')

    const summary = page.locator('summary.template-form__more-summary')
    await expect(summary).toHaveText('Add job title or WhatsApp')
    const box = await summary.boundingBox()
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    await summary.click()
    await expect(page.locator('#template-job')).toBeVisible()
    await expect(page.locator('#template-whatsapp')).toBeVisible()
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

  test('whitespace-only fields and dotless emails are stopped on the client', async ({ page }) => {
    await page.goto(GUIDE)
    await formScriptHasRun(page)
    let posted = false
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith(`${GUIDE}/download`)) posted = true
    })
    await page.locator('#template-name').fill('   ')
    await page.locator('#template-email').fill('buyer@localhost')
    await page.locator('#template-company').fill('   ')
    await page.locator('#template-country').fill('   ')
    await pressAtRest(page.getByRole('button', { name: 'Request the template' }))

    await expect(page.locator('#template-name-error')).toHaveText('Enter your name.')
    await expect(page.locator('#template-email-error')).toHaveText(
      'Enter an email address like name@company.com.',
    )
    await expect(page.locator('#template-company-error')).toHaveText('Enter your company’s name.')
    await expect(page.locator('#template-country-error')).toHaveText('Enter your country.')
    expect(posted, 'whitespace/dotless form reached the server').toBe(false)
  })

  test('inline server refusal on EN and RU template guides focuses #template-problem and preserves all 6 fields and updates checkbox', async ({
    page,
  }) => {
    for (const { path, button, to, expectedNotice } of [
      {
        path: GUIDE,
        button: 'Request the template',
        to: `${GUIDE}?error=invalid&fields=email,country#template-problem`,
        expectedNotice:
          'Your request has not been sent. Please check your company email address and country and try again.',
      },
      {
        path: `/ru${GUIDE}`,
        button: 'Запросить шаблон',
        to: `/ru${GUIDE}?error=invalid&fields=email,country#template-problem`,
        expectedNotice:
          'Запрос не отправлен. Проверьте корпоративную почту и страну, затем попробуйте ещё раз.',
      },
    ]) {
      await page.goto(path)
      await formScriptHasRun(page)
      await page.locator('summary.template-form__more-summary').click()
      await fillForm(page)
      await page.locator('#template-job').fill('Product Manager')
      await page.locator('#template-whatsapp').fill('+44 7700 900123')
      await page.locator('#template-updates').check()

      await page.route(`**${GUIDE}/download`, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ to }),
        }),
      )

      await pressAtRest(page.getByRole('button', { name: button }))
      const notice = page.locator('#template-problem[role="alert"]')
      await expect(notice).toBeVisible()
      await expect(notice).toHaveText(expectedNotice)
      await expect(notice).toBeFocused()
      await expect(page.locator('#template-email')).toHaveAttribute('aria-invalid', 'true')
      await expect(page.locator('#template-country')).toHaveAttribute('aria-invalid', 'true')
      await expect(page.locator('#template-name')).not.toHaveAttribute('aria-invalid', 'true')
      // All 6 fields and updates checkbox stay intact without a reload.
      await expect(page).toHaveURL(new RegExp(`${path}$`))
      await expect(page.locator('#template-name')).toHaveValue('Test Buyer')
      await expect(page.locator('#template-email')).toHaveValue('buyer@e2e.example')
      await expect(page.locator('#template-company')).toHaveValue('E2E Club')
      await expect(page.locator('#template-country')).toHaveValue('Canada')
      await expect(page.locator('#template-job')).toHaveValue('Product Manager')
      await expect(page.locator('#template-whatsapp')).toHaveValue('+44 7700 900123')
      await expect(page.locator('#template-updates')).toBeChecked()
      await page.unroute(`**${GUIDE}/download`)
    }
  })

  test('with scripting off, a plain POST refusal redirects via HTTP 303 to #template-problem with field-specific notice', async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false })
    const page = await context.newPage()
    await page.goto(GUIDE)
    // Post directly without JS-only headers to verify 303 redirect and server-rendered field notice.
    const res = await page.request.post(`${GUIDE}/download`, {
      form: {
        name: 'Test Buyer',
        email: 'bad-email',
        company: 'E2E Club',
        country: '',
      },
      maxRedirects: 0,
    })
    expect(res.status()).toBe(303)
    const location = res.headers().location ?? ''
    expect(location).toContain(`${GUIDE}?error=invalid&fields=email,country#template-problem`)
    await page.goto(location)
    await expect(page.locator('#template-problem')).toHaveText(
      'Your request has not been sent. Please check your company email address and country and try again.',
    )
    await context.close()
  })

  test('a failed keyboard submit keeps focus on the button and blocks duplicate Enter submits while pending', async ({
    page,
  }) => {
    await page.goto(GUIDE)
    await formScriptHasRun(page)
    await fillForm(page)

    let postCount = 0
    let markRequestStarted!: () => void
    const requestStarted = new Promise<void>((resolve) => {
      markRequestStarted = resolve
    })
    let releaseRequest!: () => void
    const requestReleased = new Promise<void>((resolve) => {
      releaseRequest = resolve
    })

    await page.route(`**${GUIDE}/download`, async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue()
        return
      }
      postCount += 1
      markRequestStarted()
      await requestReleased
      await route.abort('failed')
    })

    // The submit button itself, not its name: #835 says "Sending…" on it while the request is out.
    const button = page.locator('#template-download button[type="submit"]')
    await expect(button).toHaveAccessibleName('Request the template')
    await button.scrollIntoViewIfNeeded()
    await button.focus()
    await expect(button).toBeFocused()

    await page.keyboard.press('Enter')
    await requestStarted

    await expect(button).toHaveAttribute('aria-disabled', 'true')
    await expect(button).toHaveAttribute('aria-busy', 'true')
    await expect(button).toHaveJSProperty('disabled', false)
    await expect(button).toBeFocused()

    // A second Enter while the request is in flight must not start a duplicate POST.
    await page.keyboard.press('Enter')
    expect(postCount).toBe(1)

    releaseRequest()

    const failure = page.locator('.template-download__status .form-notice--bad')
    await expect(failure).toBeVisible()
    await expect(failure).toHaveText(
      'Your request did not go through. Please check your connection and try again.',
    )
    await expect(button).toBeFocused()
    await expect(button).not.toHaveAttribute('aria-disabled', 'true')
    await expect(button).not.toHaveAttribute('aria-busy', 'true')
    expect(postCount).toBe(1)

    await page.unroute(`**${GUIDE}/download`)
  })

  /*
   * "Sending…" had no limit (24 Dec 2026). The limit is the browser's own `AbortSignal.timeout`, which a
   * page clock cannot move and Safari before 16 does not have: the first test ends it early, the
   * second takes it away and the request must still go out.
   */
  test('a request nobody answers ends, and gives the button back', async ({ page }) => {
    await page.addInitScript(() => {
      AbortSignal.timeout = (ms) => {
        ;(window as unknown as { __limit: number }).__limit = ms
        const early = new AbortController()
        setTimeout(() => early.abort(), 300)
        return early.signal
      }
    })
    await page.goto(GUIDE)
    await formScriptHasRun(page)
    await fillForm(page)
    await page.route(`**${GUIDE}/download`, () => {})
    await pressAtRest(page.getByRole('button', { name: 'Request the template' }))
    await expect(page.locator('.template-download__status .form-notice--bad')).toBeVisible()
    await expect(page.locator('#template-download button[type="submit"]')).toHaveText(
      'Request the template',
    )
    const limit = await page.evaluate(() => (window as unknown as { __limit: number }).__limit)
    expect(limit).toBe(30_000)
  })

  test('an iPhone without AbortSignal.timeout can still ask for the template', async ({ page }) => {
    await page.addInitScript(() => {
      ;(AbortSignal as unknown as { timeout?: unknown }).timeout = undefined
    })
    await page.goto(GUIDE)
    await formScriptHasRun(page)
    await fillForm(page)
    let posted = 0
    await page.route(`**${GUIDE}/download`, async (route) => {
      posted += 1
      await route.fulfill({ json: { to: `${GUIDE}?sent=1` } })
    })
    await pressAtRest(page.getByRole('button', { name: 'Request the template' }))
    await expect(page.locator('.template-download__confirmation')).toBeVisible()
    expect(posted).toBe(1)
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
  // Wait for hydration before typing/selecting: `templateDownload` joined WebKit on 12 Dec 2026,
  // and under load `page.goto` resolves before React attaches handlers (e.g. carton calculator
  // left `<output>` empty on PR #767's `site webkit 2/2`, matching `yarnConverter.spec.ts`).
  test('the GSM converter shows the draft’s figure, both ways', async ({ page }) => {
    await page.goto('/guides/sportswear-fabrics-and-weights#gsm-converter')
    await scriptsHaveRun(page)
    const tool = page.locator('#gsm-converter')
    await tool.getByLabel('Fabric weight (grams per square meter)').fill('180')
    await expect(tool.locator('output')).toHaveText('180 GSM is 5.31 ounces per square yard.')
    await tool.getByRole('radio', { name: 'Ounces per square yard (oz/yd²)' }).check()
    await tool.getByLabel('Fabric weight (ounces per square yard)').fill('5,3')
    await expect(tool.locator('output')).toHaveText('5.3 ounces per square yard is 179.7 GSM.')
  })

  test('the carton calculator rounds once, after the total', async ({ page }) => {
    await page.goto('/guides/shipping-and-import-duties#cbm-calculator')
    await scriptsHaveRun(page)
    const tool = page.locator('#cbm-calculator')
    await tool.getByLabel('Length, in centimeters').fill('55')
    await tool.getByLabel('Width, in centimeters').fill('35')
    await tool.getByLabel('Height, in centimeters').fill('30')
    await tool.getByLabel('Number of cartons').fill('25')
    await expect(tool.locator('output')).toHaveText(
      'One carton: 0.058 cubic meters (CBM), or 2.04 cubic feet. All 25 cartons: 1.444 cubic meters, or 50.99 cubic feet.',
    )
    await tool.getByLabel('Number of cartons').fill('2.5')
    await expect(tool.locator('#cbm-count-error')).toBeVisible()
    await expect(tool.locator('#cbm-count-error')).toHaveText(
      'The number of cartons must be a whole number, 1 or more.',
    )
  })

  test('the ball size lookup answers from the chosen country’s list', async ({ page }) => {
    await page.goto('/guides/how-soccer-balls-are-made#ball-size-lookup')
    await scriptsHaveRun(page)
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

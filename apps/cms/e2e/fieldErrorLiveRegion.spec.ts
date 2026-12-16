import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/** How far the element moves between now and two frames later (0 once it is at rest). */
const movesInAFrame = (element: Element) =>
  new Promise<number>((done) => {
    const top = element.getBoundingClientRect().top
    requestAnimationFrame(() =>
      requestAnimationFrame(() => done(element.getBoundingClientRect().top - top)),
    )
  })

/**
 * Scroll to a button inside a scroll-driven `site-reveal` section and wait until it stops rising
 * (24px `translateY(var(--reveal-y))`) before clicking. Without this wait — especially with
 * `{ force: true }`, which bypasses Playwright's stability check — Chromium can aim at the
 * pre-reveal midpoint and miss the resting button's bottom edge (CI run 49490478116, same race
 * documented in `templateDownload.spec.ts` `pressAtRest`).
 */
async function pressAtRest(button: ReturnType<Page['locator']>) {
  await button.scrollIntoViewIfNeeded()
  await expect
    .poll(() => button.evaluate(movesInAFrame), { message: 'the button never came to rest' })
    .toBe(0)
  await button.click()
}

/**
 * Accessibility live-region error announcer and post-commit focus verification across the four
 * CMS interactive components: TemplateDownload, FilePicker, CvPicker, and GuideTools.
 *
 * Verifies WCAG 2.2 SC 4.1.3 (Status Messages), SC 3.3.1 (Error Identification), and SC 4.1.2
 * (Name, Role, Value):
 * - Always-mounted, non-hidden `.visually-hidden` live regions exist before any error occurs.
 * - Visual `#...-error` paragraphs carry no live-region role/aria-live (no duplicate speech).
 * - TemplateDownload commits `aria-invalid="true"` and error text BEFORE focus moves.
 * - FilePicker exposes `#inquiry-files-error` and links `aria-invalid` + `aria-describedby`.
 * - CvPicker announces async byte refusals via its assertive live region while keeping the
 *   visual box hidden when empty.
 * - GuideTools shows visual errors immediately and announces settled errors politely (`role="status"`).
 */

const PROGRAM = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00])
const PDF = Buffer.from('%PDF-1.7\nxref\n%%EOF\n')

test.describe('shared FieldError live-region announcer and post-commit focus', () => {
  test('TemplateDownload commits aria-invalid and error text before moving focus', async ({
    page,
  }) => {
    await page.goto('/guides/tech-pack-template')
    await expect(page.locator('form:has(#template-name)')).toHaveJSProperty('noValidate', true, {
      timeout: 15_000,
    })

    // Live regions exist at initial mount, are empty, and are NOT hidden.
    for (const id of [
      'template-name-error',
      'template-email-error',
      'template-company-error',
      'template-country-error',
    ]) {
      const visual = page.locator(`#${id}`)
      const live = page.locator(`.visually-hidden[role="alert"][data-field-error-live="${id}"]`)
      await expect(visual).toBeHidden()
      await expect(visual).not.toHaveAttribute('role', /.+/)
      await expect(live).toHaveCount(1)
      await expect(live).not.toHaveAttribute('hidden', '')
      await expect(live).toHaveText('')
    }

    // Record the DOM state at the EXACT moment `#template-name` receives focus.
    await page.evaluate(() => {
      const w = window as unknown as {
        __focusSnapshot?: { invalid: string | null; errorText: string | null; errorHidden: boolean }
      }
      const input = document.getElementById('template-name')
      input?.addEventListener(
        'focus',
        () => {
          const err = document.getElementById('template-name-error')
          w.__focusSnapshot = {
            invalid: input.getAttribute('aria-invalid'),
            errorText: err?.textContent ?? null,
            errorHidden: Boolean(err?.hidden ?? true),
          }
        },
        { once: true },
      )
    })

    const button = page.getByRole('button', { name: 'Request the template' })
    await pressAtRest(button)

    await expect(page.locator('#template-name')).toBeFocused()
    const snapshot = await page.evaluate(
      () =>
        (
          window as unknown as {
            __focusSnapshot?: {
              invalid: string | null
              errorText: string | null
              errorHidden: boolean
            }
          }
        ).__focusSnapshot,
    )
    expect(snapshot, 'focus moved before React committed aria-invalid and error text').toEqual({
      invalid: 'true',
      errorText: 'Enter your name.',
      errorHidden: false,
    })

    // Assertive live region is populated with the error text.
    await expect(
      page.locator('.visually-hidden[role="alert"][data-field-error-live="template-name-error"]'),
    ).toHaveText('Enter your name.')

    // Typing clears both visual error and live region.
    await page.locator('#template-name').fill('Ada')
    await expect(page.locator('#template-name-error')).toBeHidden()
    await expect(
      page.locator('.visually-hidden[role="alert"][data-field-error-live="template-name-error"]'),
    ).toHaveText('')
  })

  test('FilePicker links aria-invalid + aria-describedby and announces errors via persistent alert', async ({
    page,
  }) => {
    await page.goto('/contact')
    await scriptsHaveRun(page)
    await expect(page.locator('#inquiry-form')).toHaveAttribute('data-enhanced', '')

    const input = page.locator('#inquiry-files')
    const visual = page.locator('#inquiry-files-error')
    const live = page.locator(
      '.visually-hidden[role="alert"][data-field-error-live="inquiry-files-error"]',
    )

    // Initial mount: visual hidden, live region mounted & non-hidden & empty.
    await expect(visual).toBeHidden()
    await expect(visual).not.toHaveAttribute('role', /.+/)
    await expect(live).toHaveCount(1)
    await expect(live).not.toHaveAttribute('hidden', '')
    await expect(live).toHaveText('')

    await input.setInputFiles({
      name: 'sketch.pdf',
      mimeType: 'application/pdf',
      buffer: PROGRAM,
    })

    await expect(visual).toBeVisible()
    await expect(visual).toContainText('sketch.pdf')
    await expect(live).toContainText('sketch.pdf')
    await expect(input).toHaveAttribute('aria-invalid', 'true')
    await expect(input).toHaveAttribute(
      'aria-describedby',
      'inquiry-files-note inquiry-files-error',
    )

    // Valid file clears ARIA linkage, visual box, and live region.
    await input.setInputFiles({
      name: 'sketch.pdf',
      mimeType: 'application/pdf',
      buffer: PDF,
    })
    await expect(visual).toBeHidden()
    await expect(live).toHaveText('')
    await expect(input).not.toHaveAttribute('aria-invalid', 'true')
    await expect(input).toHaveAttribute('aria-describedby', 'inquiry-files-note')
  })

  for (const {
    locale,
    path,
    fieldLabel,
    removeLabel,
    statusTwoLeft,
    statusOneLeft,
    statusEmpty,
  } of [
    {
      locale: 'en',
      path: '/contact',
      fieldLabel: 'Files',
      removeLabel: (name: string) => `Remove ${name}`,
      statusTwoLeft: 'Removed beta.pdf. 2 files remaining.',
      statusOneLeft: 'Removed gamma.pdf. 1 file remaining.',
      statusEmpty: 'Removed alpha.pdf. No files attached.',
    },
    {
      locale: 'ru',
      path: '/ru/contact',
      fieldLabel: 'Файлы',
      removeLabel: (name: string) => `Удалить ${name}`,
      statusTwoLeft: 'Файл beta.pdf удалён. Осталось 2 файла.',
      statusOneLeft: 'Файл gamma.pdf удалён. Остался 1 файл.',
      statusEmpty: 'Файл alpha.pdf удалён. Прикреплённых файлов нет.',
    },
  ] as const) {
    test(`FilePicker (${locale}) preserves focus order, announces removals politely, and shows localized label`, async ({
      page,
    }) => {
      await page.goto(path)
      await scriptsHaveRun(page)
      await expect(page.locator('#inquiry-form')).toHaveAttribute('data-enhanced', '')

      const field = page.locator('.inquiry-form__field:has(#inquiry-files)')
      await expect(field.locator('.inquiry-form__label')).toHaveText(fieldLabel)

      // Polite status region is mounted, non-hidden, atomic, and empty before any removal.
      const status = field.locator(
        '.visually-hidden[role="status"][aria-atomic="true"][data-file-picker-status]',
      )
      await expect(status).toHaveCount(1)
      await expect(status).not.toHaveAttribute('hidden', '')
      await expect(status).toHaveText('')

      const input = page.locator('#inquiry-files')
      await input.setInputFiles([
        { name: 'alpha.pdf', mimeType: 'application/pdf', buffer: PDF },
        { name: 'beta.pdf', mimeType: 'application/pdf', buffer: PDF },
        { name: 'gamma.pdf', mimeType: 'application/pdf', buffer: PDF },
      ])

      await expect(field.locator('.inquiry-files__remove')).toHaveCount(3)

      // Removing the middle item hands focus to the next remaining remove button (gamma.pdf).
      const removeBeta = field.getByRole('button', { name: removeLabel('beta.pdf') })
      await removeBeta.focus()
      await page.keyboard.press('Enter')
      await expect(field.getByRole('button', { name: removeLabel('gamma.pdf') })).toBeFocused()
      await expect(status).toHaveText(statusTwoLeft)

      // Removing the tail item hands focus to the previous remaining remove button (alpha.pdf).
      await page.keyboard.press('Enter')
      await expect(field.getByRole('button', { name: removeLabel('alpha.pdf') })).toBeFocused()
      await expect(status).toHaveText(statusOneLeft)

      // Removing the final item hands focus back to `#inquiry-files`.
      await page.keyboard.press('Enter')
      await expect(field.locator('.inquiry-files')).toHaveCount(0)
      await expect(input).toBeFocused()
      await expect(status).toHaveText(statusEmpty)

      // Re-attaching the same filename clears status so a subsequent removal announces cleanly.
      await input.setInputFiles({ name: 'alpha.pdf', mimeType: 'application/pdf', buffer: PDF })
      await expect(status).toHaveText('')
      const removeAlphaAgain = field.getByRole('button', { name: removeLabel('alpha.pdf') })
      await removeAlphaAgain.focus()
      await page.keyboard.press('Enter')
      await expect(input).toBeFocused()
      await expect(status).toHaveText(statusEmpty)
    })
  }

  test('CvPicker announces async refusal via persistent alert while keeping visual box hidden when empty', async ({
    page,
  }) => {
    await page.goto('/careers')
    await scriptsHaveRun(page)
    await expect(page.locator('#application-form')).toHaveAttribute('data-enhanced', '')

    const input = page.locator('#application-cv')
    const visual = page.locator('#application-cv-error')
    const live = page.locator(
      '.visually-hidden[role="alert"][data-field-error-live="application-cv-error"]',
    )

    await expect(visual).toBeHidden()
    await expect(visual).not.toHaveAttribute('role', /.+/)
    await expect(live).toHaveCount(1)
    await expect(live).not.toHaveAttribute('hidden', '')
    await expect(live).toHaveText('')

    await input.setInputFiles({
      name: 'cv.pdf',
      mimeType: 'application/pdf',
      buffer: PROGRAM,
    })

    await expect(visual).toBeVisible()
    await expect(visual).toContainText('cv.pdf')
    await expect(live).toContainText('cv.pdf')
    await expect(input).toHaveAttribute('aria-invalid', 'true')

    await input.setInputFiles({
      name: 'cv.pdf',
      mimeType: 'application/pdf',
      buffer: PDF,
    })
    await expect(visual).toBeHidden()
    await expect(live).toHaveText('')
  })

  test('GuideTools shows visual errors immediately and announces settled errors via polite status', async ({
    page,
  }) => {
    // GSM converter
    await page.goto('/guides/sportswear-fabrics-and-weights#gsm-converter')
    await scriptsHaveRun(page)
    const gsmLive = page.locator(
      '.visually-hidden[role="status"][data-field-error-live="gsm-error"]',
    )
    await expect(gsmLive).toHaveCount(1)
    await expect(gsmLive).not.toHaveAttribute('hidden', '')
    await expect(gsmLive).toHaveText('')

    await page.locator('#gsm-input').fill('0')
    await expect(page.locator('#gsm-error')).toBeVisible()
    // Settled after ~500ms
    await expect(gsmLive).not.toHaveText('', { timeout: 3000 })

    // CBM calculator
    await page.goto('/guides/shipping-and-import-duties#cbm-calculator')
    await scriptsHaveRun(page)
    const measureLive = page.locator(
      '.visually-hidden[role="status"][data-field-error-live="cbm-measure-error"]',
    )
    const countLive = page.locator(
      '.visually-hidden[role="status"][data-field-error-live="cbm-count-error"]',
    )
    await expect(measureLive).toHaveCount(1)
    await expect(countLive).toHaveCount(1)
    await page.locator('#cbm-length').fill('0')
    await page.locator('#cbm-count').fill('2.5')
    await expect(page.locator('#cbm-measure-error')).toBeVisible()
    await expect(page.locator('#cbm-count-error')).toBeVisible()
    await expect(measureLive).not.toHaveText('', { timeout: 3000 })
    await expect(countLive).toHaveText('The number of cartons must be a whole number, 1 or more.', {
      timeout: 3000,
    })

    // Yarn count converter
    await page.goto('/guides/yarn-count-and-denier#yarn-count-converter')
    await scriptsHaveRun(page)
    const yarnLive = page.locator(
      '.visually-hidden[role="status"][data-field-error-live="yarn-error"]',
    )
    await expect(yarnLive).toHaveCount(1)
    await page.locator('#yarn-input').fill('0')
    await expect(page.locator('#yarn-error')).toBeVisible()
    await expect(yarnLive).toHaveText('The yarn count must be more than 0.', { timeout: 3000 })
  })

  for (const { locale, path, emailError, phoneError, sendName } of [
    {
      locale: 'en',
      path: '/contact',
      emailError: 'Enter an email address like name@company.com.',
      phoneError: 'Enter a phone number with 7 to 15 digits, like +44 7700 900123.',
      sendName: 'Send inquiry',
    },
    {
      locale: 'ru',
      path: '/ru/contact',
      emailError: 'Укажите адрес в виде name@company.com.',
      phoneError: 'Укажите номер телефона из 7–15 цифр, например +44 7700 900123.',
      sendName: 'Отправить запрос',
    },
  ] as const) {
    test(`Contact form (${locale}) announces blur and phone-code errors without flooding on submit`, async ({
      page,
    }) => {
      await page.goto(path)
      await scriptsHaveRun(page)
      await expect(page.locator('#inquiry-form')).toHaveAttribute('data-enhanced', '')

      const errorIds = [
        'inquiry-name-error',
        'inquiry-email-error',
        'inquiry-phone-error',
        'inquiry-message-error',
      ] as const

      // Initial mount: all four visual paragraphs are hidden with no live-region attrs;
      // paired assertive alert spans are mounted, non-hidden, and empty.
      for (const id of errorIds) {
        const visual = page.locator(`#${id}`)
        const live = page.locator(
          `#inquiry-form .visually-hidden[role="alert"][data-field-error-live="${id}"]`,
        )
        await expect(visual).toBeHidden()
        await expect(visual).not.toHaveAttribute('role', /.+/)
        await expect(visual).not.toHaveAttribute('aria-live', /.+/)
        await expect(live).toHaveCount(1)
        await expect(live).not.toHaveAttribute('hidden', '')
        await expect(live).toHaveText('')
      }

      // Blur validation on invalid email populates live region without pulling focus back.
      const email = page.locator('#inquiry-email')
      const emailVisual = page.locator('#inquiry-email-error')
      const emailLive = page.locator(
        '#inquiry-form .visually-hidden[role="alert"][data-field-error-live="inquiry-email-error"]',
      )

      await email.fill('not-an-email')
      await page.locator('#inquiry-phone-code').focus()

      await expect(page.locator('#inquiry-phone-code')).toBeFocused()
      await expect(emailVisual).toBeVisible()
      await expect(emailVisual).toHaveText(emailError)
      await expect(email).toHaveAttribute('aria-invalid', 'true')
      await expect(email).toHaveAttribute('aria-describedby', 'inquiry-email-error')
      await expect(emailLive).toHaveText(emailError)

      // Re-blurring the same invalid field clears and re-sets live text on the next animation frame.
      await page.evaluate(() => {
        const w = window as unknown as { __liveHistory?: string[] }
        w.__liveHistory = []
        const node = document.querySelector(
          '#inquiry-form [data-field-error-live="inquiry-email-error"]',
        )
        if (!node) return
        const observer = new MutationObserver(() => {
          w.__liveHistory?.push(node.textContent ?? '')
        })
        observer.observe(node, { childList: true, characterData: true, subtree: true })
      })
      await email.focus()
      await page.locator('#inquiry-phone-code').focus()
      await expect(emailLive).toHaveText(emailError)
      const history = await page.evaluate(
        () => (window as unknown as { __liveHistory?: string[] }).__liveHistory ?? [],
      )
      expect(history).toEqual(['', emailError])

      // Fixing the email clears both visual error and live region immediately on input.
      await email.fill('buyer@example.com')
      await expect(emailVisual).toBeHidden()
      await expect(emailLive).toHaveText('')
      await expect(email).not.toHaveAttribute('aria-invalid', 'true')

      // Phone-code revalidation announces when a code change makes a touched phone invalid and clears when valid.
      const phone = page.locator('#inquiry-phone')
      const phoneCode = page.locator('#inquiry-phone-code')
      const phoneVisual = page.locator('#inquiry-phone-error')
      const phoneLive = page.locator(
        '#inquiry-form .visually-hidden[role="alert"][data-field-error-live="inquiry-phone-error"]',
      )
      await phoneCode.fill('+44')
      await phone.fill('12345')
      await email.focus()
      await expect(phoneVisual).toBeHidden()
      await expect(phoneLive).toHaveText('')

      // Shortening the country code drops total digits from 7 to 6, triggering phone-code revalidation.
      await phoneCode.fill('+1')
      await expect(phoneVisual).toBeVisible()
      await expect(phoneVisual).toHaveText(phoneError)
      await expect(phoneLive).toHaveText(phoneError)

      // Restoring a 2-digit country code brings total digits back to 7 and clears both visual and live error.
      await phoneCode.fill('+44')
      await expect(phoneVisual).toBeHidden()
      await expect(phoneLive).toHaveText('')

      // Fresh page: submitting empty form shows visual errors and focuses summary without
      // populating per-field blur live regions.
      await page.goto(path)
      await scriptsHaveRun(page)
      await expect(page.locator('#inquiry-form')).toHaveAttribute('data-enhanced', '')

      const submit = page.locator('#inquiry-form').getByRole('button', { name: sendName })
      await submit.scrollIntoViewIfNeeded()
      await submit.click()

      const summary = page.locator('#inquiry-form .inquiry-summary[role="alert"]')
      await expect(summary).toBeVisible()
      await expect(summary).toBeFocused()
      for (const id of errorIds) {
        await expect(page.locator(`#${id}`)).toBeVisible()
        await expect(
          page.locator(
            `#inquiry-form .visually-hidden[role="alert"][data-field-error-live="${id}"]`,
          ),
        ).toHaveText('')
      }
    })
  }

  for (const { locale, path, emailError, sendName } of [
    {
      locale: 'en',
      path: '/careers',
      emailError: 'Enter an email address like name@company.com.',
      sendName: 'Send application',
    },
    {
      locale: 'ru',
      path: '/ru/careers',
      emailError: 'Введите адрес электронной почты, например name@company.com.',
      sendName: 'Отправить заявку',
    },
  ] as const) {
    test(`Careers form (${locale}) announces blur errors without flooding on submit`, async ({
      page,
    }) => {
      await page.goto(path)
      await scriptsHaveRun(page)
      await expect(page.locator('#application-form')).toHaveAttribute('data-enhanced', '')

      const errorIds = [
        'application-name-error',
        'application-phone-error',
        'application-email-error',
        'application-role-own-error',
        'application-role-error',
      ] as const

      // Initial mount: all five visual paragraphs are hidden with no live-region attrs;
      // paired assertive alert spans are mounted, non-hidden, and empty.
      for (const id of errorIds) {
        const visual = page.locator(`#${id}`)
        const live = page.locator(
          `#application-form .visually-hidden[role="alert"][data-field-error-live="${id}"]`,
        )
        await expect(visual).toBeHidden()
        await expect(visual).not.toHaveAttribute('role', /.+/)
        await expect(visual).not.toHaveAttribute('aria-live', /.+/)
        await expect(live).toHaveCount(1)
        await expect(live).not.toHaveAttribute('hidden', '')
        await expect(live).toHaveText('')
      }

      // Blur validation on invalid email populates live region without pulling focus back.
      const email = page.locator('#application-email')
      const emailVisual = page.locator('#application-email-error')
      const emailLive = page.locator(
        '#application-form .visually-hidden[role="alert"][data-field-error-live="application-email-error"]',
      )

      await email.fill('not-an-email')
      await page.locator('#application-name').focus()

      await expect(page.locator('#application-name')).toBeFocused()
      await expect(emailVisual).toBeVisible()
      await expect(emailVisual).toHaveText(emailError)
      await expect(email).toHaveAttribute('aria-invalid', 'true')
      await expect(email).toHaveAttribute('aria-describedby', 'application-email-error')
      await expect(emailLive).toHaveText(emailError)

      // Fixing the email clears both visual error and live region immediately on input.
      await email.fill('applicant@example.com')
      await expect(emailVisual).toBeHidden()
      await expect(emailLive).toHaveText('')
      await expect(email).not.toHaveAttribute('aria-invalid', 'true')

      // Fresh page: submitting empty form shows visual errors and focuses summary without
      // populating per-field blur live regions.
      await page.goto(path)
      await scriptsHaveRun(page)
      await expect(page.locator('#application-form')).toHaveAttribute('data-enhanced', '')

      const submit = page.locator('#application-form').getByRole('button', { name: sendName })
      await submit.scrollIntoViewIfNeeded()
      await submit.click()

      const summary = page.locator('#application-form .inquiry-summary[role="alert"]')
      await expect(summary).toBeVisible()
      await expect(summary).toBeFocused()
      for (const id of [
        'application-name-error',
        'application-phone-error',
        'application-role-error',
      ]) {
        await expect(page.locator(`#${id}`)).toBeVisible()
      }
      for (const id of errorIds) {
        await expect(
          page.locator(
            `#application-form .visually-hidden[role="alert"][data-field-error-live="${id}"]`,
          ),
        ).toHaveText('')
      }
    })
  }
})

import { expect, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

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
            errorHidden: err?.hidden ?? true,
          }
        },
        { once: true },
      )
    })

    const button = page.getByRole('button', { name: 'Request the template' })
    await button.scrollIntoViewIfNeeded()
    await button.click({ force: true })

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
})

import { contrastOf } from '../../../scripts/contrast-rules.mjs'
import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * The contact and careers forms, as the look-and-feel audit of 28 Nov 2026 found them (section 7):
 * subject choices that read as disabled, a wrong file's alert drawn off the screen, a CV with no
 * extension refused, and a role list that looked tappable and was not. Each test here failed on
 * the page as it was that day and passes on the fix; localhost only (never the live forms).
 */

/** A PDF that ENDS like one (Payload's validatePDF checks `%%EOF` and `xref`). */
const PDF = Buffer.from(
  '%PDF-1.7\n1 0 obj<<>>endobj\nxref\n0 1\ntrailer<<>>\nstartxref\n9\n%%EOF\n',
  'latin1',
)
/** A Windows program's first bytes: refused under any name. */
const PROGRAM = Buffer.from([0x4d, 0x5a, 0x90, 0x00])

/** The colour actually behind an element: the first ancestor with a painted background. */
async function edgeAndText(page: Page, selector: string) {
  return page
    .locator(selector)
    .first()
    .evaluate((element) => {
      let ground = 'rgb(255, 255, 255)'
      for (let node: Element | null = element.parentElement; node; node = node.parentElement) {
        const colour = getComputedStyle(node).backgroundColor
        if (colour && colour !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(colour)) {
          ground = colour
          break
        }
      }
      const style = getComputedStyle(element)
      const probe = document.createElement('span')
      probe.style.color = 'var(--text)'
      document.body.append(probe)
      const text = getComputedStyle(probe).color
      probe.remove()
      return { edge: style.borderTopColor, colour: style.color, text, ground }
    })
}

for (const [path, selector] of [
  ['/contact', '#inquiry-form .inquiry-form__answer'],
  ['/careers', '#application-form .inquiry-form__answer'],
] as const) {
  // WCAG 1.4.11: a control's edge needs 3:1 against what is behind it. `--line` measured 1.43:1.
  test(`${path}: an unchosen subject choice has a 3:1 edge and full-strength words`, async ({
    page,
  }) => {
    for (const scheme of ['light', 'dark'] as const) {
      // The page settles its theme as it loads, so each scheme gets a fresh load.
      await page.emulateMedia({ colorScheme: scheme })
      await page.goto(path)
      const seen = await edgeAndText(page, `${selector}:not(:has(input:checked))`)
      const ratio = contrastOf(seen.edge, seen.ground)
      expect(ratio, `${scheme}: edge ${seen.edge} on ${seen.ground}`).toBeGreaterThanOrEqual(3)
      expect(seen.colour, `${scheme}: the words are muted, so the choice reads as disabled`).toBe(
        seen.text,
      )
    }
  })
}

/**
 * Is the element inside the window? Checked after the visitor's pick, with the file field at the
 * bottom of the screen, where a finger or a mouse would have pressed it.
 */
async function inView(page: Page, selector: string) {
  return page.locator(selector).evaluate((element) => {
    const box = element.getBoundingClientRect()
    // One pixel of rounding allowed: engines place a scrolled box on fractions of a pixel.
    return box.height > 0 && box.top >= 0 && box.bottom <= window.innerHeight + 1
  })
}

test.describe('a wrong file: its alert is on the screen (audit 28 Nov 2026)', () => {
  test.use({ viewport: { width: 390, height: 760 } })

  test('/contact', async ({ page }) => {
    await page.goto('/contact')
    await scriptsHaveRun(page)
    await expect(page.locator('#inquiry-form')).toHaveAttribute('data-enhanced', '')
    await page
      .locator('.inquiry-form__drop')
      .evaluate((element) => element.scrollIntoView({ block: 'end' }))
    await page.locator('#inquiry-files').setInputFiles({
      name: 'sketch.pdf',
      mimeType: 'application/pdf',
      buffer: PROGRAM,
    })
    const alert = '#inquiry-form .form-notice--bad[role="alert"]'
    await expect(page.locator(alert)).toContainText('sketch.pdf')
    await expect
      .poll(() => inView(page, alert), { message: 'the alert is off the screen' })
      .toBe(true)
  })

  test('/careers', async ({ page }) => {
    await page.goto('/careers')
    await scriptsHaveRun(page)
    await expect(page.locator('#application-form')).toHaveAttribute('data-enhanced', '')
    await page
      .locator('#application-cv')
      .evaluate((element) => element.scrollIntoView({ block: 'end' }))
    await page.locator('#application-cv').setInputFiles({
      name: 'cv.pdf',
      mimeType: 'application/pdf',
      buffer: PROGRAM,
    })
    await expect(page.locator('#application-cv-error')).toContainText('cv.pdf')
    await expect
      .poll(() => inView(page, '#application-cv-error'), { message: 'the alert is off the screen' })
      .toBe(true)
  })
})

test('/careers: a CV with no extension ("My cv", as Android names it) is taken by its contents', async ({
  page,
}) => {
  await page.goto('/careers')
  await scriptsHaveRun(page)
  await page.locator('#application-cv').setInputFiles({
    name: 'My cv',
    mimeType: 'application/pdf',
    buffer: PDF,
  })
  // The check is asynchronous: wait for it to have answered, then read what it said.
  await page.waitForTimeout(300)
  await expect(page.locator('#application-cv-error')).toBeHidden()
  expect(
    await page
      .locator('#application-cv')
      .evaluate((field: HTMLInputElement) => field.validity.valid),
  ).toBe(true)
  // CONTROL: the same name with a program inside is still refused.
  await page.locator('#application-cv').setInputFiles({
    name: 'My cv',
    mimeType: 'application/octet-stream',
    buffer: PROGRAM,
  })
  await expect(page.locator('#application-cv-error')).toContainText('My cv')
})

test.describe('/careers: the role list leads to the form (owner, 28 Nov 2026)', () => {
  test('each role is a link, and pressing one chooses it under "What you do"', async ({ page }) => {
    await page.goto('/careers')
    await scriptsHaveRun(page)
    const roles = page.locator('.careers-roles__list a')
    await expect(roles).toHaveCount(6)
    await page.locator('.careers-roles__list a', { hasText: 'Quality checkers' }).click()
    const radio = page.getByRole('radio', { name: 'Quality checking' })
    await expect(radio).toBeChecked()
    await expect(radio).toBeFocused()
    await expect(radio).toBeInViewport()
  })

  test('a role that covers two answers takes the visitor to them without choosing for them', async ({
    page,
  }) => {
    await page.goto('/careers')
    await scriptsHaveRun(page)
    await page.locator('.careers-roles__list a', { hasText: 'Cutters and printers' }).click()
    await expect(page.getByRole('radio', { name: 'Cutting' })).toBeFocused()
    await expect(page.getByRole('radio', { name: 'Cutting' })).not.toBeChecked()
    await expect(page.getByRole('radio', { name: 'Printing' })).not.toBeChecked()
  })

  test.describe('with scripting off', () => {
    test.use({ javaScriptEnabled: false })
    test('a role still jumps to the form', async ({ page }) => {
      await page.goto('/careers')
      await expect(page.locator('.careers-roles__list a').first()).toHaveAttribute(
        'href',
        '#application-role',
      )
    })
  })
})

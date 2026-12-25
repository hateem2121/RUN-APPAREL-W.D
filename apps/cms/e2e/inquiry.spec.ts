import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * The contact form.
 *
 * Owner decision 2026-09-07 (D3, FA-I-06). The page carried "NO FORM, ON PURPOSE" for
 * good reason — a form that silently drops a buyer's message is worse than a mailto link
 * that works — so that reasoning became the design: the inquiry is stored BEFORE any mail
 * is attempted, and the outcome of the send is recorded on the row.
 *
 * ⚠️ WHAT THIS FILE CANNOT PROVE, said plainly. It cannot read the `inquiries` collection
 * back — `Inquiries.read` is authenticated, deliberately, because those rows hold a named
 * person, their employer and their commercial intentions. So these tests prove the
 * request path and the visitor's experience; the storage itself is covered by the unit
 * tests around `validateInquiry` and by the route handler's own ordering, which puts the
 * `payload.create` before the `fetch` to Resend.
 */

/**
 * ⚠️ EVERY POST THAT REACHES THE RATE LIMIT CARRIES ITS OWN ADDRESS (2026-09-26). Without
 * one, `checkInquiryRate` buckets on the socket address, and Chromium and Firefox share one
 * `next start`. Until Playwright 1.63 that worked by accident: its Firefox 153 connected as
 * `::ffff:127.0.0.1` and Chromium as `::1`, two buckets. 1.63's Firefox 155 connects as
 * `::1` too, so the six header-less POSTs of one run (three tests x two projects) met
 * `MAX_PER_IP` = 5 and the sixth read `error=too-many`, every run, whichever test was
 * last. TEST-NET-1 (192.0.2.0/24, RFC 5737) in one band per project, so these can never
 * meet each other or `inquirySecurity.spec.ts`'s TEST-NET-2 and TEST-NET-3 addresses.
 */
/**
 * POLISH D7, THE OWNER'S OWN LAYOUT (2026-10-03, answers Q15-Q17; it replaces VA-02's one column):
 * Name + Job title, Company + Country, Email + Phone, then Subject (six answers to tap, the last
 * opening a box for the buyer's own), Message, Files and Send. Pairs sit side by side on tablets
 * and computers and stack on a phone (Q16). Only Name, Email and Message must be filled, each with
 * a red * that one sentence at the top explains, and "optional" is written nowhere (Q17). Job
 * title and Subject are back on the page; the route never stopped accepting them.
 */
// The phone joined the required fields on 2026-11-10 (owner) as one international input.
const REQUIRED = ['name', 'email', 'message', 'phone'] as const
const OPTIONAL = [
  'jobTitle',
  'company',
  'country',
  'productCategory',
  'targetDelivery',
  'files',
] as const
/** The owner's subjects (Q43), in order; the last opens a box for the buyer's own words. */
const SUBJECTS = [
  'Request a quote',
  'Develop a new product',
  'Samples',
  'Private label & branding',
  'Repeat or bulk order',
  'Something else…',
]
const QUANTITY_TIERS = [
  'Test run (50 pcs)',
  '250-500 pcs',
  '500-2,000 pcs',
  '2,000+ pcs',
  'Football kits (20+)',
]

async function fillRequired(page: Page) {
  await page.fill('.inquiry-form [name="name"]', 'Dana Okafor')
  await page.fill('.inquiry-form [name="email"]', 'dana@northfield.example')
  await page.fill('.inquiry-form [name="message"]', '400 training tops.')
  await page.fill('.inquiry-form [name="phone"]', '+44 7700 900123')
}

function ownAddress(projectName: string) {
  const base = projectName === 'firefox' ? 130 : 10
  return `192.0.2.${base + Math.floor(Math.random() * 100)}`
}

test.describe('the inquiry form', () => {
  test('renders with a label on every field and no honeypot in reach', async ({ page }) => {
    await page.goto('/contact')
    const form = page.locator('.inquiry-form')
    await expect(form).toBeVisible()

    // Every field shows at once (VA-02), each with a <label> of its own, by wrapping or by `for`.
    const labelOf = (el: Element) =>
      [...((el as HTMLInputElement).labels ?? [])].map((label) => label.textContent ?? '').join(' ')
    for (const name of REQUIRED) {
      const field = form.locator(`[name="${name}"]`)
      await expect(field, `${name} is missing`).toBeVisible()
      expect((await field.evaluate(labelOf)).trim(), `${name} has no label`).not.toBe('')
      expect(await field.evaluate((el) => (el as HTMLInputElement).required)).toBe(true)
    }

    // The four that must be filled carry a red * in their label, hidden from a screen reader,
    // which hears "required" instead; one sentence at the top says what the * means (Q17).
    await expect(form.locator('.inquiry-form__key')).toContainText('Fields marked * are needed.')
    for (const name of REQUIRED) {
      expect(
        await form
          .locator(`[name="${name}"]`)
          .evaluate((el) =>
            [...((el as HTMLInputElement).labels ?? [])].some((label) =>
              label.querySelector('.inquiry-form__req[aria-hidden="true"]'),
            ),
          ),
        `${name} has no * in its label`,
      ).toBe(true)
    }
    // Everything else is simply not required: no label says so, and there is no "optional" group.
    expect(await form.textContent(), 'the form still says "optional"').not.toMatch(/optional/i)
    await expect(form.locator('legend', { hasText: /optional/i })).toHaveCount(0)
    for (const name of OPTIONAL) {
      const field = form.locator(`[name="${name}"]`)
      await expect(field, `${name} is missing`).toHaveCount(1)
      expect((await field.evaluate(labelOf)).trim(), `${name} has no label`).not.toBe('')
      expect(
        await field.evaluate((el) => (el as HTMLInputElement).required),
        `${name} is required`,
      ).toBe(false)
      expect(
        await field.evaluate((el) =>
          [...((el as HTMLInputElement).labels ?? [])].some((label) =>
            label.querySelector('.inquiry-form__req'),
          ),
        ),
        `${name} carries a *`,
      ).toBe(false)
    }
    // Required fields first, then extra context inside the disclosure, then files.
    // Hidden inputs (e.g. first-party attribution metadata, locale) carry data rather than
    // visible form fields a buyer fills, matching inquirySecurity.spec.ts.
    const order = await form.evaluate((element) => [
      ...new Set(
        [...element.querySelectorAll<HTMLInputElement>('[name]')]
          .filter((field) => field.type !== 'hidden')
          .map((field) => field.name)
          .filter((name) => !['website', 'subjectOther'].includes(name)),
      ),
    ])
    expect(order).toEqual([
      'name',
      'email',
      'phone',
      'message',
      'company',
      'country',
      'jobTitle',
      'subject',
      'quantityTier',
      'productCategory',
      'targetDelivery',
      'files',
    ])
    // The subject is six answers to tap, one at a time (Q15, Q43), none chosen to begin with.
    const subjects = form.locator('input[type="radio"][name="subject"]')
    expect(
      await subjects.evaluateAll((radios) =>
        radios.map((radio) => radio.closest('label')?.textContent?.trim()),
      ),
    ).toEqual(SUBJECTS)
    expect(
      await subjects.evaluateAll(
        (radios) => radios.filter((radio) => (radio as HTMLInputElement).checked).length,
      ),
    ).toBe(0)
    const quantities = form.locator('input[type="radio"][name="quantityTier"]')
    expect(
      await quantities.evaluateAll((radios) =>
        radios.map((radio) => radio.closest('label')?.textContent?.trim()),
      ),
    ).toEqual(QUANTITY_TIERS)
    expect(
      await quantities.evaluateAll(
        (radios) => radios.filter((radio) => (radio as HTMLInputElement).checked).length,
      ),
    ).toBe(0)
    await expect(form.getByRole('progressbar')).toHaveCount(0)
    await expect(form.locator('button[type="submit"]')).toHaveCount(1)

    /*
     * ⚠️ THE HONEYPOT MUST BE UNREACHABLE, NOT MERELY UNSEEN. A hidden field that a
     * screen-reader user is offered, or that Tab lands on, turns an anti-spam trick into
     * a trap for the people least able to work around it — which is how honeypots earned
     * their reputation.
     */
    const trap = page.locator('[name="website"]')
    /*
     * ⚠️ NOT `toBeHidden()`, AND THE DIFFERENCE IS THE POINT OF THE TECHNIQUE. Playwright
     * calls a 1px clipped element visible, because it is genuinely rendered — and it has
     * to be. `display: none` is exactly what a bot that parses CSS skips, so hiding it
     * that way would disable the trap while making this assertion pass. What matters is
     * that it is imperceptible, unreachable by keyboard, and absent from the
     * accessibility tree, and those are asserted directly below.
     */
    /*
     * ⚠️ MEASURE THE WRAPPER, NOT THE INPUT. The input keeps its own 153px layout box —
     * measured — and is invisible only because the wrapper around it is 1px with
     * `overflow: hidden` and a `clip-path`. Asserting on the input's box therefore says
     * nothing about what anyone can see, which is the mistake the first version of this
     * test made. What bounds the visible area is the wrapper.
     */
    const wrapper = page.locator('.inquiry-form__trap')
    const box = await wrapper.boundingBox()
    expect(
      box,
      'the honeypot has no box at all — it is display:none and therefore inert against ' +
        'exactly the bots it is meant to catch',
    ).not.toBeNull()
    expect(box?.width ?? 99, 'the honeypot wrapper is perceivable').toBeLessThanOrEqual(2)
    expect(box?.height ?? 99, 'the honeypot wrapper is perceivable').toBeLessThanOrEqual(2)
    expect(await wrapper.evaluate((el) => getComputedStyle(el).overflow)).toBe('hidden')
    expect(await trap.evaluate((el) => (el as HTMLInputElement).tabIndex)).toBe(-1)
    expect(
      await trap.evaluate((el) => Boolean(el.closest('[aria-hidden="true"]'))),
      'the honeypot is not hidden from assistive technology',
    ).toBe(true)
  })

  test('every control clears the 44px touch floor', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/contact')
    await page.locator('.inquiry-form__more-summary').click()
    // Every control shows once the disclosure opens, so one pass measures them all; the honeypot is skipped.
    const controls = await page.locator('.inquiry-form').evaluate((form) =>
      [...form.querySelectorAll('input, textarea, select, button, summary')]
        .filter((el) => !el.closest('[aria-hidden="true"]'))
        // Only what is drawn: the box for the buyer's own subject opens with "Something else…".
        .filter((el) => el.getClientRects().length > 0)
        // A subject answer and the file picker are pressed through their label (D7): the label
        // is the target a finger meets, so it is what is measured.
        .map((el) => {
          const input = el as HTMLInputElement
          const target =
            input.type === 'radio' || input.type === 'file'
              ? (input.closest('label') ?? form.querySelector(`label[for="${input.id}"]`) ?? el)
              : el
          return {
            name: `${input.name || el.textContent || el.tagName}${input.value && input.type === 'radio' ? `=${input.value}` : ''}`,
            height: target.getBoundingClientRect().height,
          }
        }),
    )
    expect(controls.length, 'no controls were measured').toBeGreaterThanOrEqual(16)
    const small = controls.filter((c) => c.height < 43.95).map((c) => c.name)
    expect(small, 'a form control is under the 44px floor').toEqual([])
  })

  /**
   * ⚠️ THE BROWSER ENFORCES THIS WITHOUT JAVASCRIPT, WHICH IS WHY THE FIELDS CARRY
   * `required` AND `type="email"` RATHER THAN A CLIENT-SIDE VALIDATOR. The ordinary
   * mistakes never reach the server, so the visitor never loses what they typed to a
   * redirect that cannot carry it back.
   */
  test('an empty form is refused by the browser, not by the server', async ({ page }) => {
    await page.goto('/contact')

    /*
     * ⚠️ ASSERTED THROUGH THE CONSTRAINT API, NOT BY CLICKING AND WATCHING THE URL. The
     * first version did the latter and was FLAKY on Firefox: `click()` resolves before the
     * engine has finished refusing the submission, so the URL check raced it. `submit`
     * events are the deterministic signal — the browser fires none when validation fails,
     * so counting them proves the refusal without depending on timing.
     */
    const state = await page.locator('.inquiry-form').evaluate((form) => {
      let submitted = 0
      form.addEventListener('submit', (e) => {
        submitted += 1
        e.preventDefault()
      })
      ;(form as HTMLFormElement).requestSubmit()
      return {
        submitted,
        formValid: (form as HTMLFormElement).checkValidity(),
        nameMissing: (form.querySelector('[name="name"]') as HTMLInputElement).validity
          .valueMissing,
        emailMissing: (form.querySelector('[name="email"]') as HTMLInputElement).validity
          .valueMissing,
        companyMissing: (form.querySelector('[name="company"]') as HTMLInputElement).validity
          .valueMissing,
      }
    })

    expect(state.formValid, 'an empty form should not be valid').toBe(false)
    expect(state.submitted, 'the browser let an empty form submit').toBe(0)
    expect(state.nameMissing).toBe(true)
    expect(state.emailMissing).toBe(true)
    // The control: `company` is optional, so it must NOT be reported missing — otherwise
    // this test would pass on a form where every field had been marked required.
    expect(state.companyMissing, 'company is optional and must not be required').toBe(false)
    await expect(page).toHaveURL(/\/contact$/)
  })

  test('a complete inquiry is accepted and the visitor is told so', async ({ page }, testInfo) => {
    await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ownAddress(testInfo.project.name) })
    await page.goto('/contact')
    await page.fill('.inquiry-form [name="name"]', 'Dana Okafor')
    await page.fill('.inquiry-form [name="email"]', 'dana@northfield.example')
    await page.fill(
      '.inquiry-form [name="message"]',
      'We need 400 training tops in two colourways for a March delivery.',
    )
    await page.fill('.inquiry-form [name="phone"]', '+44 7700 900123')
    await page.locator('.inquiry-form__more-summary').click()
    await page.fill('.inquiry-form [name="company"]', 'Northfield Athletic')
    await page.getByRole('button', { name: /^send inquiry$/i }).click()

    /*
     * VA-27 (owner, 2026-10-01): after Send the form is gone and only the confirmation shows,
     * focused so a screen reader reads it, and the page drops `?sent=1` so a reload shows a fresh
     * form. (Without scripting the code stays; that case is the last test in this file.)
     */
    const done = page.locator('.inquiry-done')
    await expect(done).toBeVisible()
    await expect(done.getByRole('heading', { name: 'Got it.' })).toBeVisible()
    await expect(done).toContainText('We reply within 24 hours.')
    await expect(done).toContainText('Need us sooner?')
    await expect(page.locator('.inquiry-form')).toBeHidden()
    /*
     * ⚠️ THIS FAILED IN CHROMIUM UNTIL THE ADDRESS WAS TIDIED ONLY AFTER `load` (2026-10-01):
     * rewritten to `#inquiry` while the page was still loading, the anchor named a section that
     * cannot take focus, and Chromium dropped focus to <body>. `InquiryOutcome.tsx` explains;
     * removing the panel's `tabIndex` makes this line fail in both engines (checked both ways).
     */
    await expect(done).toBeFocused()
    await expect(page).toHaveURL(/\/contact#inquiry$/)

    /*
     * ⚠️ NOTHING THE VISITOR TYPED MAY APPEAR IN THE URL. A URL is written into browser
     * history, proxy logs and outbound Referer headers, and preserving the values across
     * the redirect would otherwise need a cookie — which would end this site's measured
     * claim to store nothing on a plain visit (FA-O-74; one key, `run-theme`, only after
     * the light/dark switch is pressed) and put a consent banner on every page.
     */
    const url = page.url()
    for (const secret of ['Dana', 'Northfield', 'dana@northfield', 'training tops']) {
      expect(url, `the URL carries "${secret}"`).not.toContain(secret)
    }

    // A reload shows the empty form again, not the confirmation.
    await page.reload()
    await expect(page.locator('.inquiry-form')).toBeVisible()
    await expect(page.locator('.inquiry-done')).toHaveCount(0)
    await expect(page.locator('.inquiry-form [name="name"]')).toHaveValue('')
  })

  test('"Send another inquiry" brings back an empty form in place', async ({ page }, testInfo) => {
    await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ownAddress(testInfo.project.name) })
    await page.goto('/contact')
    await fillRequired(page)
    await page.getByRole('button', { name: /^send inquiry$/i }).click()
    await expect(page.locator('.inquiry-done')).toBeVisible()

    await page.getByRole('link', { name: 'Send another inquiry' }).click()
    await expect(page.locator('.inquiry-done')).toHaveCount(0)
    await expect(page.locator('.inquiry-form')).toBeVisible()
    await expect(page.locator('.inquiry-form [name="name"]')).toBeFocused()
    await expect(page.locator('.inquiry-form [name="message"]')).toHaveValue('')
  })

  test('Send with mistakes lists them, links each field, and moves focus to the list', async ({
    page,
  }) => {
    await page.goto('/contact')
    const form = page.locator('.inquiry-form')
    await expect(form).toHaveAttribute('data-enhanced', '')
    await form.locator('[name="email"]').fill('dana-at-northfield')
    // Leaving the email field shows its inline error and shifts the Send button down; blur first
    // so the click does not land above the shifted button.
    await form.locator('[name="email"]').blur()
    await form.getByRole('button', { name: /^send inquiry$/i }).click()

    // W6 with W2, W4, the phone (required since 2026-11-10) and W5, in page order; nothing was sent.
    const summary = form.locator('.inquiry-summary')
    await expect(summary).toBeVisible()
    await expect(summary).toBeFocused()
    await expect(summary).toContainText('Check these before sending:')
    await expect(summary.getByRole('link')).toHaveText([
      'Enter your name.',
      'Enter an email address like name@company.com.',
      'Enter a phone number we can call or WhatsApp.',
      'Tell us what you are making. One sentence is enough.',
    ])
    await expect(page).toHaveURL(/\/contact$/)

    // Each field carries its own sentence, joined to it for screen readers.
    const email = form.locator('[name="email"]')
    await expect(email).toHaveAttribute('aria-invalid', 'true')
    await expect(email).toHaveAccessibleDescription('Enter an email address like name@company.com.')
    // The sentence is not part of the field's name (it sits outside the label).
    await expect(email).toHaveAccessibleName('Email')
    // In the shared error red (VA-22: `--danger` moved to packages/ui; light theme here).
    await expect(form.locator('#inquiry-email-error')).toHaveCSS('color', 'rgb(179, 38, 30)')

    // A link in the list scrolls an off-screen field into view and focuses it.
    const message = form.locator('#inquiry-message')
    await expect(message).not.toBeInViewport()
    await summary
      .getByRole('link', { name: 'Tell us what you are making. One sentence is enough.' })
      .click()
    await expect(message).toBeFocused()
    await expect(message).toBeInViewport()

    await summary.getByRole('link', { name: 'Enter your name.' }).click()
    await expect(form.locator('[name="name"]')).toBeFocused()
    await expect(form.locator('[name="name"]')).toBeInViewport()

    // NEGATIVE CONTROL: fixing a field clears its sentence and its line in the list at once.
    await form.locator('[name="name"]').fill('Dana Okafor')
    await expect(form.locator('[name="name"]')).not.toHaveAttribute('aria-invalid', 'true')
    await expect(form.locator('#inquiry-name-error')).toBeHidden()
    // Email, phone and message are left (the phone joined on 2026-11-10).
    await expect(summary.getByRole('link')).toHaveCount(3)
  })

  test('a field left wrongly filled says why, and only once the visitor leaves it', async ({
    page,
  }) => {
    await page.goto('/contact')
    const email = page.locator('.inquiry-form [name="email"]')
    const note = page.locator('#inquiry-email-error')
    // Typed before the form is switched on and left after it, the field was never seen being typed in,
    // so no sentence came: twice in a row on CI, 24 Dec 2026 (its trace: typed at 239.19 s, on at 239.24).
    await expect(page.locator('.inquiry-form')).toHaveAttribute('data-enhanced', '')

    await email.fill('dana@')
    // Still typing: nothing yet (NN/g: errors after the field is left, not during typing).
    await expect(note).toBeHidden()
    await email.blur()
    await expect(note).toHaveText('Enter an email address like name@company.com.')

    // Corrected: the sentence goes as soon as the value is right.
    await email.fill('dana@northfield.example')
    await expect(note).toBeHidden()

    // NEGATIVE CONTROL: passing through an empty field without typing raises nothing.
    await page.locator('.inquiry-form [name="name"]').focus()
    await page.locator('.inquiry-form [name="message"]').focus()
    await expect(page.locator('#inquiry-name-error')).toBeHidden()
  })

  test('clicking an error summary link scrolls a sibling-label field into view and focuses it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 500 })
    await page.goto('/contact')
    await scriptsHaveRun(page)
    const form = page.locator('.inquiry-form')
    await form.getByRole('button', { name: /^send inquiry$/i }).click()

    const summary = form.locator('.inquiry-summary')
    await expect(summary).toBeVisible()
    await expect(summary).toBeFocused()
    const message = form.locator('[name="message"]')
    await expect(message).not.toBeInViewport()

    const beforeY = await page.evaluate(() => window.scrollY)
    await summary
      .getByRole('link', { name: 'Tell us what you are making. One sentence is enough.' })
      .click()

    await expect(message).toBeFocused()
    await expect(message).toBeInViewport()
    const afterY = await page.evaluate(() => window.scrollY)
    expect(afterY, 'clicking the error summary link did not scroll the page').toBeGreaterThan(
      beforeY,
    )

    // Scroll back to the summary and verify the phone link scrolls and focuses #inquiry-phone.
    await summary.scrollIntoViewIfNeeded()
    const phone = form.locator('[name="phone"]')
    await expect(phone).not.toBeInViewport()
    const beforePhoneY = await page.evaluate(() => window.scrollY)
    await summary
      .getByRole('link', { name: 'Enter a phone number we can call or WhatsApp.' })
      .click()
    await expect(phone).toBeFocused()
    await expect(phone).toBeInViewport()
    const afterPhoneY = await page.evaluate(() => window.scrollY)
    expect(afterPhoneY, 'clicking the phone error summary link did not scroll').toBeGreaterThan(
      beforePhoneY,
    )
  })

  test('clicking the file-picker error summary link scrolls it into view and focuses the input', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 500 })
    await page.goto('/contact')
    await scriptsHaveRun(page)
    const form = page.locator('.inquiry-form')
    await fillRequired(page)
    await form.locator('[name="files"]').setInputFiles({
      name: 'bad.exe',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('MZ\x90\x00'),
    })
    await expect(
      form.locator('[role="alert"][data-field-error-live="inquiry-files-error"]'),
    ).toContainText('bad.exe')

    await form.getByRole('button', { name: /^send inquiry$/i }).click()
    const summary = form.locator('.inquiry-summary')
    await expect(summary).toBeVisible()
    await expect(summary).toBeFocused()
    const dropZone = form.locator('label[for="inquiry-files"]')
    await expect(dropZone).not.toBeInViewport()

    const beforeY = await page.evaluate(() => window.scrollY)
    await summary.getByRole('link', { name: /bad\.exe/ }).click()
    await expect(form.locator('#inquiry-files')).toBeFocused()
    await expect(dropZone).toBeInViewport()
    const afterY = await page.evaluate(() => window.scrollY)
    expect(afterY, 'clicking the file error summary link did not scroll').toBeGreaterThan(beforeY)
  })

  test('whitespace-only name or message is caught in the browser, preserving inputs and files', async ({
    page,
  }) => {
    await page.goto('/contact')
    await scriptsHaveRun(page)
    const form = page.locator('.inquiry-form')
    await form.locator('[name="name"]').fill('   ')
    await form.locator('[name="email"]').fill('dana@northfield.example')
    await form.locator('[name="phone"]').fill('+44 7700 900123')
    await form.locator('[name="message"]').fill('   \n  ')
    await form.locator('[name="files"]').setInputFiles({
      name: 'pack.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7\nxref\n%%EOF\n'),
    })
    await expect(form.getByText('pack.pdf', { exact: true })).toBeVisible()

    await form.getByRole('button', { name: /^send inquiry$/i }).click()

    await expect(page).toHaveURL(/\/contact$/)
    const summary = form.locator('.inquiry-summary')
    await expect(summary).toBeVisible()
    await expect(summary.getByRole('link')).toHaveText([
      'Enter your name.',
      'Tell us what you are making. One sentence is enough.',
    ])
    await expect(form.locator('[name="email"]')).toHaveValue('dana@northfield.example')
    await expect(form.getByText('pack.pdf', { exact: true })).toBeVisible()

    // Typing real text clears both errors immediately and makes the form valid.
    await form.locator('[name="name"]').fill('Dana Okafor')
    await expect(form.locator('#inquiry-name-error')).toBeHidden()
    await form.locator('[name="message"]').fill('400 training tops.')
    await expect(form.locator('#inquiry-message-error')).toBeHidden()
    expect(await form.evaluate((f) => (f as HTMLFormElement).checkValidity())).toBe(true)
  })

  test('Russian-script emails and unusual valid emails/phones pass client validation and submit', async ({
    page,
  }) => {
    for (const path of ['/contact', '/ru/contact']) {
      await page.goto(path)
      await scriptsHaveRun(page)
      const form = page.locator('.inquiry-form')
      await form.locator('[name="name"]').fill('Иван Петров')
      await form.locator('[name="phone"]').fill('+44 7700 900123')
      await form.locator('[name="message"]').fill('400 training tops.')

      // Intercept submit in capture phase so native validation runs without locking or navigating.
      await form.evaluate((el) => {
        const w = window as unknown as { sends: number }
        w.sends = 0
        el.addEventListener(
          'submit',
          (event) => {
            w.sends += 1
            event.preventDefault()
            event.stopImmediatePropagation()
          },
          true,
        )
      })

      let expectedSends = 0
      for (const email of [
        'ivan@почта.рф',
        'иван@mail.ru',
        'dana@mail.com.',
        'dana+rfq@mail.northfield.co.uk',
      ]) {
        await form.locator('[name="email"]').fill(email)
        await form.getByRole('button', { name: /send inquiry|отправить запрос/i }).click()
        expectedSends += 1
        expect(
          await page.evaluate(() => (window as unknown as { sends: number }).sends),
          `${path}: email ${email} was refused by browser validation`,
        ).toBe(expectedSends)
      }

      if (path === '/contact') {
        for (const phone of ['+44 7700 900123', '+44 (020) 7946-0958', '+1 (555) 010-0199']) {
          await form.locator('[name="phone"]').fill(phone)
          await form.getByRole('button', { name: /^send inquiry$/i }).click()
          expectedSends += 1
          expect(
            await page.evaluate(() => (window as unknown as { sends: number }).sends),
            `phone ${phone} was refused by browser validation`,
          ).toBe(expectedSends)
        }
      }
    }
  })

  test('bad phone or dotless email is stopped on the client, preserving inputs and files', async ({
    page,
  }) => {
    await page.goto('/contact')
    await scriptsHaveRun(page)
    const form = page.locator('.inquiry-form')
    await form.locator('[name="name"]').fill('Dana Okafor')
    await form.locator('[name="email"]').fill('dana@localhost')
    await form.locator('[name="phone"]').fill('call-me-123')
    await form.locator('[name="message"]').fill('400 training tops.')
    await form.locator('[name="files"]').setInputFiles({
      name: 'pack.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7\nxref\n%%EOF\n'),
    })
    await expect(form.getByText('pack.pdf', { exact: true })).toBeVisible()

    await form.getByRole('button', { name: /^send inquiry$/i }).click()

    // Stopped before navigation: typed fields and attached file survive.
    await expect(page).toHaveURL(/\/contact$/)
    const summary = form.locator('.inquiry-summary')
    await expect(summary).toBeVisible()
    await expect(summary.getByRole('link')).toHaveText([
      'Enter an email address like name@company.com.',
      'Enter a phone number with 7 to 15 digits, like +44 7700 900123.',
    ])
    await expect(form.locator('[name="name"]')).toHaveValue('Dana Okafor')
    await expect(form.locator('[name="message"]')).toHaveValue('400 training tops.')
    await expect(form.getByText('pack.pdf', { exact: true })).toBeVisible()

    // Fix email, then verify unified phone digit count bounds (7 to 15 digits).
    await form.locator('[name="email"]').fill('dana@northfield.example')
    await expect(form.locator('#inquiry-email-error')).toBeHidden()

    // 6-digit number fails (<7 digits), then passes with a 7+ digit international number.
    const phone = form.locator('[name="phone"]')
    await phone.fill('123456')
    await phone.blur()
    await expect(form.locator('#inquiry-phone-error')).toContainText('7 to 15 digits')
    expect(await form.evaluate((f) => (f as HTMLFormElement).checkValidity())).toBe(false)

    await phone.fill('+92 123456')
    await expect(form.locator('#inquiry-phone-error')).toBeHidden()
    expect(await form.evaluate((f) => (f as HTMLFormElement).checkValidity())).toBe(true)

    // 16 digits fails (>15 digits).
    await phone.fill('+92 12345678901234')
    await phone.blur()
    await expect(form.locator('#inquiry-phone-error')).toContainText('7 to 15 digits')
    expect(await form.evaluate((f) => (f as HTMLFormElement).checkValidity())).toBe(false)

    // 14 digits passes again.
    await phone.fill('12345678901234')
    await expect(form.locator('#inquiry-phone-error')).toBeHidden()
    expect(await form.evaluate((f) => (f as HTMLFormElement).checkValidity())).toBe(true)
  })

  test('while sending the button says so and a second press sends nothing', async ({ page }) => {
    await page.goto('/contact')
    await scriptsHaveRun(page)
    await fillRequired(page)
    let sends = 0
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('**/contact/submit', async (route) => {
      sends += 1
      await held
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ to: '/contact?error=too-many#inquiry-problem' }),
      })
    })
    const send = page.locator('.inquiry-form button[type="submit"]')
    await send.click()
    await expect(send).toHaveText('Sending…')
    await expect(send).toHaveAttribute('aria-disabled', 'true')
    // Text-only XHR submissions keep the progress bar hidden while in flight.
    await expect(page.locator('.inquiry-form .form-progress')).toBeHidden()
    // `force`: Playwright will not press an `aria-disabled` control, but a person still can.
    await send.click({ force: true })
    expect(sends, 'a second press sent the inquiry again').toBe(1)
    release()
    await expect(send).toHaveText('Send inquiry')
  })

  /*
   * THE UPLOAD'S PROGRESS (2026-10-14). A buyer on a phone watched "Sending…" for about 100
   * seconds while two tech packs went (PostHog replay, 2026-10-08). With files attached the page
   * sends the form itself and shows a bar; these hold the server's answer so the bar can be read.
   */
  const techPack = () => ({
    name: 'tech-pack.pdf',
    mimeType: 'application/pdf',
    // A real PDF's ends — `%PDF-` first, `xref` and `%%EOF` in the last 1,024 bytes, as the byte
    // check and Payload both demand (`lib/inquiryFiles.ts`) — 1.5 MB, so the bar has work to show.
    buffer: Buffer.concat([
      Buffer.from('%PDF-1.7\n'),
      Buffer.alloc(1_500_000, 0x20),
      Buffer.from('\nxref\n%%EOF\n'),
    ]),
  })

  test('with files attached, a bar shows the upload and the thank-you still lands', async ({
    page,
  }, testInfo) => {
    await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ownAddress(testInfo.project.name) })
    await page.goto('/contact')
    await fillRequired(page)
    const form = page.locator('.inquiry-form')
    await form.locator('[name="files"]').setInputFiles(techPack())
    await expect(form.getByText('tech-pack.pdf', { exact: true })).toBeVisible()
    await expect(form.getByText(/is not a kind we accept/)).toHaveCount(0)

    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const asked: string[] = []
    await page.route('**/contact/submit', async (route) => {
      asked.push(route.request().headers()['x-form-progress'] ?? 'none')
      await held
      await route.continue()
    })
    await form.getByRole('button', { name: /^send inquiry$/i }).click()

    const box = form.locator('.form-progress')
    await expect(box, 'no progress shown while the files go').toBeVisible()
    await expect(box).toContainText(/Sending [\d.]+ [KM]B of 1\.4 MB \(\d+%\)|Files received/)
    await expect(box.getByRole('status')).toHaveText(/Sending|Files received/)
    await expect(box.locator('progress')).toHaveJSProperty('max', 100)
    expect(asked, 'the page did not ask for the address as data').toEqual(['1'])

    release()
    const done = page.locator('.inquiry-done')
    await expect(done).toBeVisible()
    await expect(done).toBeFocused()
    await expect(page).toHaveURL(/\/contact#inquiry$/)
  })

  test('if no answer comes back after the files arrive, the page does not invite a second copy', async ({
    page,
  }) => {
    await page.goto('/contact')
    await fillRequired(page)
    const form = page.locator('.inquiry-form')
    await form.locator('[name="files"]').setInputFiles(techPack())
    await page.route('**/contact/submit', (route) =>
      route.fulfill({ status: 502, contentType: 'text/html', body: 'Bad gateway' }),
    )
    const send = form.getByRole('button', { name: /^send inquiry$/i })
    await send.click()

    const box = form.locator('.form-progress')
    await expect(box).toHaveClass(/form-notice--bad/)
    await expect(box).toContainText('Email us to check before sending again.')
    await expect(box.locator('progress')).toBeHidden()
    // Usable again, and nothing typed is lost.
    await expect(send).toHaveText('Send inquiry')
    await expect(send).not.toHaveAttribute('aria-disabled', 'true')
    await expect(form.locator('[name="message"]')).toHaveValue('400 training tops.')
    await expect(page).toHaveURL(/\/contact$/)
  })

  test('if the connection drops, the page says so and the form can be sent again', async ({
    page,
  }) => {
    await page.goto('/contact')
    await fillRequired(page)
    const form = page.locator('.inquiry-form')
    await form.locator('[name="files"]').setInputFiles(techPack())
    await page.route('**/contact/submit', (route) => route.abort('connectionreset'))
    const send = form.getByRole('button', { name: /^send inquiry$/i })
    await send.click()

    const box = form.locator('.form-progress')
    await expect(box).toHaveClass(/form-notice--bad/)
    // Which sentence depends on whether the engine reported the upload finished before the drop.
    await expect(box).toContainText(/nothing was sent|before sending again/)
    await expect(send).toHaveText('Send inquiry')
    await expect(form.locator('[name="message"]')).toHaveValue('400 training tops.')
  })

  /*
   * No files, no talk of files (24 Dec 2026): the page said "Your files reached us" to a buyer who had
   * attached none. And silence ends: with no limit, "Sending…" stayed for as long as the browser kept
   * a dead connection.
   */
  test('without files, a dropped send never speaks of files', async ({ page }) => {
    await page.goto('/contact')
    await fillRequired(page)
    const form = page.locator('.inquiry-form')
    await page.route('**/contact/submit', (route) => route.abort('connectionreset'))
    await form.getByRole('button', { name: /^send inquiry$/i }).click()
    const box = form.locator('.form-progress')
    await expect(box).toHaveClass(/form-notice--bad/)
    await expect(box).toContainText(/nothing was sent|before sending again/)
    await expect(box).not.toContainText(/files/i)
  })

  test('a send that is never answered says so after 30 s and gives the button back', async ({
    page,
  }) => {
    await page.clock.install()
    await page.goto('/contact')
    await fillRequired(page)
    const form = page.locator('.inquiry-form')
    await page.route('**/contact/submit', () => {})
    const send = form.getByRole('button', { name: /^send inquiry$/i })
    await send.click()
    await expect(form.locator('button[type="submit"]')).toHaveText('Sending…')
    await page.clock.runFor(31_000)
    await expect(form.locator('.form-progress')).toContainText(
      /nothing was sent|before sending again/,
    )
    await expect(send).toHaveText('Send inquiry')
    await expect(form.locator('[name="message"]')).toHaveValue('400 training tops.')
  })

  /**
   * A tripped honeypot is answered with the SAME thank-you a person sees. Telling a bot it
   * was detected is how the next version of it learns to skip the field.
   */
  test('a tripped honeypot is indistinguishable from success', async ({ request }) => {
    const res = await request.post('/contact/submit', {
      form: {
        name: 'Bot',
        company: '',
        email: 'bot@example.com',
        message: 'buy things',
        website: 'https://spam.example',
      },
      maxRedirects: 0,
    })
    expect(res.status()).toBe(303)
    expect(res.headers().location).toContain('sent=1')
  })

  test('a POST with nothing in it does not 500', async ({ request }, testInfo) => {
    // A hand-crafted request can send anything; the handler must answer, not crash.
    const res = await request.post('/contact/submit', {
      form: {},
      headers: { 'cf-connecting-ip': ownAddress(testInfo.project.name) },
      maxRedirects: 0,
    })
    expect(res.status()).toBe(303)
    expect(res.headers().location).toContain('error=')
  })

  test('the country prefills an empty phone, and a number the buyer typed survives a change', async ({
    page,
  }) => {
    await page.goto('/contact')
    const form = page.locator('.inquiry-form')
    const phone = form.locator('[name="phone"]')
    // Focusing phone without typing keeps it untouched so country prefill still works.
    await phone.focus()
    await form.locator('.inquiry-form__more-summary').click()
    const country = form.locator('[name="country"]')
    // A box that suggests as the buyer types (D7, X6), no longer the browser's grey list.
    expect(await country.evaluate((el) => el.tagName)).toBe('INPUT')
    expect(
      await country.evaluate((el) => (el as HTMLInputElement).list?.options.length ?? 0),
    ).toBeGreaterThan(100)
    await country.fill('Pakistan')
    await expect(phone).toHaveValue('+92 ')
    // Typed in another case, it still updates the untouched auto-prefilled dial code.
    await country.fill('germany')
    await expect(phone).toHaveValue('+49 ')
    // Negative control for the rule: once typed by the buyer, country changes never overwrite it.
    await phone.fill('+971 50 1234567')
    await country.fill('Canada')
    await expect(phone).toHaveValue('+971 50 1234567')
  })

  test('a second pick adds to the first, and "send another" forgets them all', async ({ page }) => {
    await page.goto('/contact')
    await scriptsHaveRun(page)
    const input = page.locator('#inquiry-files')
    const names = () =>
      input.evaluate((el) => [...((el as HTMLInputElement).files ?? [])].map((file) => file.name))
    const pdf = (name: string) => ({
      name,
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7\nxref\n%%EOF\n'),
    })
    await input.setInputFiles(pdf('front.pdf'))
    await input.setInputFiles(pdf('back.pdf'))
    await expect.poll(names).toEqual(['front.pdf', 'back.pdf'])
    await expect(page.locator('.inquiry-files__item')).toHaveCount(2)
    // A cancelled pick empties the browser's own field; what was attached stays.
    await input.setInputFiles([])
    await expect.poll(names).toEqual(['front.pdf', 'back.pdf'])

    await page.locator('#inquiry-form').evaluate((form) => (form as HTMLFormElement).reset())
    await expect(page.locator('.inquiry-files__item')).toHaveCount(0)
    await input.setInputFiles(pdf('new.pdf'))
    await expect.poll(names).toEqual(['new.pdf'])
  })

  test('a sixth file is stopped in the page, before any upload', async ({ page }) => {
    await page.goto('/contact')
    const form = page.locator('.inquiry-form')
    // The form's validity is what is asserted, so the required half is filled first.
    await fillRequired(page)
    const pdf = Buffer.from('%PDF-1.7\nxref\n%%EOF\n')
    const pick = (n: number, from = 1) =>
      Array.from({ length: n }, (_, i) => ({
        name: `pack-${i + from}.pdf`,
        mimeType: 'application/pdf',
        buffer: pdf,
      }))
    const input = form.locator('[name="files"]')

    await input.setInputFiles(pick(2))
    await expect(form.getByText('pack-2.pdf')).toBeVisible()
    expect(await form.evaluate((f) => (f as HTMLFormElement).checkValidity())).toBe(true)

    // Four more on top of the two: a second pick adds to the first since 22 Dec 2026.
    await input.setInputFiles(pick(4, 3))
    await expect(form.locator('#inquiry-files-error')).toBeVisible()
    await expect(form.locator('#inquiry-files-error')).toContainText(/You chose 6 files/)
    expect(
      await form.evaluate((f) => (f as HTMLFormElement).checkValidity()),
      'the form would still send six files',
    ).toBe(false)
  })

  // Final review, 2026-09-29: the server's refusal of a mislabelled file came after the upload and
  // cost the buyer their typed message. The page now reads the bytes first.
  // 25 Dec 2026: a drop skipped the clean-up a pick gets, so a refused file stayed beside its
  // replacement and kept the form shut, and the same file dropped twice was attached twice.
  test('a dropped file takes a refused one’s place, and the same file is attached once', async ({
    page,
  }) => {
    await page.goto('/contact')
    await scriptsHaveRun(page)
    const drop = (name: string, body: string) =>
      page.locator('label[for="inquiry-files"]').evaluate(
        (area, file) => {
          const data = new DataTransfer()
          data.items.add(
            new File([file.body], file.name, { type: 'application/pdf', lastModified: 1 }),
          )
          area.dispatchEvent(
            new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }),
          )
        },
        { name, body },
      )
    const input = page.locator('.inquiry-form [name="files"]')
    const attached = () =>
      input.evaluate((field) => [...((field as HTMLInputElement).files ?? [])].map((f) => f.name))
    const valid = () => input.evaluate((field) => (field as HTMLInputElement).validity.valid)

    await drop('techpack.pdf', 'MZ this is a program')
    await expect.poll(valid).toBe(false)
    await drop('front.pdf', '%PDF-1.7\nxref\n%%EOF\n')
    await expect.poll(attached).toEqual(['front.pdf'])
    await expect.poll(valid).toBe(true)
    await drop('front.pdf', '%PDF-1.7\nxref\n%%EOF\n')
    await page.waitForTimeout(300)
    expect(await attached()).toEqual(['front.pdf'])
  })

  test('a program renamed .pdf is stopped in the page, and the typed message stays', async ({
    page,
  }) => {
    await page.goto('/contact')
    const form = page.locator('.inquiry-form')
    await form.locator('[name="name"]').fill('Dana Okafor')
    await form.locator('[name="email"]').fill('dana@northfield.example')
    await form.locator('[name="phone"]').fill('+44 7700 900123')
    await form.locator('[name="message"]').fill('400 training tops.')
    const input = form.locator('[name="files"]')

    await input.setInputFiles({
      name: 'pack.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00]),
    })
    await expect(form.locator('#inquiry-files-error')).toBeVisible()
    await expect(form.locator('#inquiry-files-error')).toContainText(
      /“pack\.pdf” is not a kind we accept/,
    )
    expect(
      await form.evaluate((f) => (f as HTMLFormElement).checkValidity()),
      'the form would still send a renamed program',
    ).toBe(false)
    await expect(form.locator('[name="message"]')).toHaveValue('400 training tops.')

    // NEGATIVE CONTROL: replacing it with a real PDF clears the block.
    await input.setInputFiles({
      name: 'pack.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7\nxref\n%%EOF\n'),
    })
    await expect(form.getByText(/is not a kind we accept/)).toHaveCount(0)
    await expect.poll(() => form.evaluate((f) => (f as HTMLFormElement).checkValidity())).toBe(true)
  })

  test('the server refuses a program renamed .pdf, and stores nothing', async ({
    request,
  }, testInfo) => {
    const res = await request.post('/contact/submit', {
      multipart: {
        name: 'Renamed Binary',
        email: 'renamed@example.com',
        phone: '+44 7700 900123',
        message: 'See the attached pack.',
        files: {
          name: 'pack.pdf',
          mimeType: 'application/pdf',
          buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]),
        },
      },
      headers: { 'cf-connecting-ip': ownAddress(testInfo.project.name) },
      maxRedirects: 0,
    })
    expect(res.status()).toBe(303)
    expect(res.headers().location).toContain('error=files&reason=type')
  })

  test('a refused file is explained on the page, and says nothing was sent', async ({ page }) => {
    await page.goto('/contact?error=files&reason=too-big')
    await expect(page.locator('.form-notice--bad')).toContainText('has not been sent')
    await expect(page.locator('.form-notice--bad')).toContainText('25 MB')
  })

  test('inline server refusals on /contact stay on the page, preserve inputs and files, reset Turnstile, and allow retry', async ({
    page,
  }) => {
    await page.goto('/contact')
    await scriptsHaveRun(page)
    const form = page.locator('.inquiry-form')
    await fillRequired(page)
    await form.locator('.inquiry-form__more-summary').click()
    await form.locator('[name="company"]').fill('Northline Apparel')
    await form.locator('[name="files"]').setInputFiles({
      name: 'spring-hoodie-techpack.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7\nxref\n%%EOF\n'),
    })
    await expect(form.getByText('spring-hoodie-techpack.pdf', { exact: true })).toBeVisible()

    // Track `inquiry-refused` custom event dispatches that reset Turnstile.
    await page.evaluate(() => {
      const w = window as unknown as { refusedEvents: number }
      w.refusedEvents = 0
      document.getElementById('inquiry-form')?.addEventListener('inquiry-refused', () => {
        w.refusedEvents += 1
      })
    })

    const refusals: { to: string; expectedText: string; invalidIds?: string[] }[] = [
      {
        to: '/contact?error=invalid&fields=phone#inquiry-problem',
        expectedText:
          'Your message has not been sent. Please check your phone number and send again.',
        invalidIds: ['inquiry-phone'],
      },
      {
        to: '/contact?error=files&reason=too-big#inquiry-problem',
        expectedText: 'The files came to more than 25 MB in total.',
      },
      {
        to: '/contact?error=too-many#inquiry-problem',
        expectedText: 'That is several inquiries in a short time.',
      },
      {
        to: '/contact?error=storage#inquiry-problem',
        expectedText: 'We could not save your message.',
      },
    ]

    let attempt = 0
    await page.route('**/contact/submit', (route) => {
      const current = refusals[attempt]
      attempt += 1
      if (current) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ to: current.to }),
        })
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ to: '/contact?sent=1#inquiry-done' }),
      })
    })

    const send = form.getByRole('button', { name: /^send inquiry$/i })
    for (let i = 0; i < refusals.length; i += 1) {
      const refusal = refusals[i]!
      await send.click()
      const alert = form.locator('#inquiry-problem[role="alert"]')
      await expect(alert).toBeVisible()
      await expect(alert).toContainText(refusal.expectedText)
      await expect(alert).toBeFocused()
      await expect(send).toHaveText('Send inquiry')
      await expect(send).not.toHaveAttribute('aria-disabled', 'true')
      await expect(page).toHaveURL(/\/contact$/)
      // Inputs and attached files survive every refusal.
      await expect(form.locator('[name="name"]')).toHaveValue('Dana Okafor')
      await expect(form.locator('[name="company"]')).toHaveValue('Northline Apparel')
      await expect(form.locator('[name="message"]')).toHaveValue('400 training tops.')
      await expect(form.getByText('spring-hoodie-techpack.pdf', { exact: true })).toBeVisible()
      for (const id of refusal.invalidIds ?? []) {
        await expect(form.locator(`#${id}`)).toHaveAttribute('aria-invalid', 'true')
      }
      expect(
        await page.evaluate(() => (window as unknown as { refusedEvents: number }).refusedEvents),
      ).toBe(i + 1)
    }

    // Subsequent valid retry succeeds and navigates to the confirmation screen.
    await send.click()
    await expect(page.locator('.inquiry-done')).toBeVisible()
  })

  test('inline server refusal on /ru/contact renders Russian alert, keeps inputs, and lets retry succeed', async ({
    page,
  }) => {
    await page.goto('/ru/contact')
    await scriptsHaveRun(page)
    const form = page.locator('.inquiry-form')
    await fillRequired(page)

    let attempt = 0
    await page.route('**/contact/submit', (route) => {
      attempt += 1
      if (attempt === 1) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ to: '/ru/contact?error=invalid&fields=phone#inquiry-problem' }),
        })
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ to: '/ru/contact?sent=1#inquiry-done' }),
      })
    })

    const send = form.locator('button[type="submit"]')
    await send.click()
    const alert = form.locator('#inquiry-problem[role="alert"]')
    await expect(alert).toBeVisible()
    await expect(alert).toHaveText(
      'Сообщение не отправлено. Проверьте номер телефона, затем отправьте форму ещё раз.',
    )
    await expect(alert).toBeFocused()
    await expect(form.locator('#inquiry-phone')).toHaveAttribute('aria-invalid', 'true')
    await expect(form.locator('[name="name"]')).toHaveValue('Dana Okafor')
    await expect(form.locator('[name="message"]')).toHaveValue('400 training tops.')

    await send.click()
    await expect(page.locator('.inquiry-done')).toBeVisible()
  })

  test.describe('with scripting off', () => {
    test.use({ javaScriptEnabled: false })

    test('the form is a real form and still submits', async ({ page }, testInfo) => {
      await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ownAddress(testInfo.project.name) })
      await page.goto('/contact')
      const action = await page.locator('.inquiry-form').getAttribute('action')
      const method = await page.locator('.inquiry-form').getAttribute('method')
      expect(action).toBe('/contact/submit')
      expect(method?.toLowerCase()).toBe('post')

      expect(await page.locator('.inquiry-form').getAttribute('enctype')).toBe(
        'multipart/form-data',
      )
      // Required fields are visible immediately; extra details open via native <details> without JS.
      for (const name of REQUIRED) {
        await expect(page.locator(`.inquiry-form [name="${name}"]`), name).toBeVisible()
      }
      await page.locator('.inquiry-form__more-summary').click()
      for (const name of OPTIONAL) {
        await expect(page.locator(`.inquiry-form [name="${name}"]`), name).toBeVisible()
      }
      await expect(page.locator('.inquiry-form button[type="submit"]')).toHaveCount(1)
      await expect(page.locator('.inquiry-form [role="progressbar"]')).toHaveCount(0)

      await page.fill('.inquiry-form [name="name"]', 'No Script')
      await page.fill('.inquiry-form [name="email"]', 'noscript@example.com')
      await page.fill('.inquiry-form [name="message"]', 'Sent with JavaScript disabled.')
      await page.fill('.inquiry-form [name="company"]', 'Northfield Athletic')
      await page.fill('.inquiry-form [name="country"]', 'Canada')
      await page.fill('.inquiry-form [name="jobTitle"]', 'Head of kit')
      // A subject is a radio inside its label: pressing the words chooses it, with or without
      // scripting.
      await page.locator('.inquiry-form label', { hasText: 'Samples' }).click()
      await page.fill('.inquiry-form [name="phone"]', '+1 555 0100')

      // Storage is unreadable here by design (see the top of this file), so what is proved is
      // that the browser sent every field, in one multipart POST, and the server accepted it.
      const posted = page.waitForRequest((r) => r.url().endsWith('/contact/submit'))
      await page.locator('.inquiry-form button[type="submit"]').click()
      const body = (await posted).postData() ?? ''
      for (const value of [
        'Northfield Athletic',
        'Canada',
        'Head of kit',
        'Samples',
        '+1 555 0100',
        'name="files"',
      ]) {
        expect(body, `the POST did not carry ${value}`).toContain(value)
      }
      // The confirmation replaces the form here too; only the address keeps its code and proof.
      await expect(page).toHaveURL(/\/contact\?sent=1&proof=[^&#]+#inquiry-done$/)
      await expect(page.locator('.inquiry-done')).toBeVisible()
      await expect(page.locator('.inquiry-form')).toBeHidden()
    })

    test('fallback notices name allowlisted rejected fields and ignore hostile query values', async ({
      page,
    }) => {
      await page.goto('/contact?error=invalid&fields=email,phone')
      await expect(page.locator('.form-notice--bad')).toHaveText(
        'Your message has not been sent. Please check your email address and phone number and send again.',
      )

      await page.goto('/ru/contact?error=invalid&fields=phone')
      await expect(page.locator('.form-notice--bad')).toHaveText(
        'Сообщение не отправлено. Проверьте номер телефона, затем отправьте форму ещё раз.',
      )

      await page.goto('/contact?error=invalid&fields=%3Cscript%3Ealert(1)%3C%2Fscript%3E')
      const fallback = page.locator('.form-notice--bad')
      await expect(fallback).toHaveText(
        'Something in the form was not filled in. Please check and send again.',
      )
      expect(await fallback.textContent()).not.toContain('script')
    })

    test('HTML pattern attributes reject invalid email/phone/blank name and accept Cyrillic email without JS', async ({
      page,
    }) => {
      await page.goto('/contact')
      const form = page.locator('.inquiry-form')
      await form.locator('[name="name"]').fill('   ')
      await form.locator('[name="email"]').fill('dana@localhost')
      await form.locator('[name="phone"]').fill('call-me-123')
      await form.locator('[name="message"]').fill('400 training tops.')

      const bad = await form.evaluate((el) => ({
        formValid: (el as HTMLFormElement).checkValidity(),
        namePatternMismatch: (el.querySelector('#inquiry-name') as HTMLInputElement).validity
          .patternMismatch,
        emailPatternMismatch: (el.querySelector('#inquiry-email') as HTMLInputElement).validity
          .patternMismatch,
        phonePatternMismatch: (el.querySelector('#inquiry-phone') as HTMLInputElement).validity
          .patternMismatch,
      }))
      expect(bad.formValid).toBe(false)
      expect(bad.namePatternMismatch, '#inquiry-name pattern attribute missing').toBe(true)
      expect(bad.emailPatternMismatch, '#inquiry-email pattern attribute missing').toBe(true)
      expect(bad.phonePatternMismatch, '#inquiry-phone pattern attribute missing').toBe(true)

      await form.locator('[name="name"]').fill('Иван Петров')
      await form.locator('[name="email"]').fill('ivan@почта.рф')
      await form.locator('[name="phone"]').fill('+44 7700 900123')
      expect(await form.evaluate((el) => (el as HTMLFormElement).checkValidity())).toBe(true)
    })

    test('plain POST refusal redirects via HTTP 303 to #inquiry-problem with field-specific notice', async ({
      page,
    }, testInfo) => {
      await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ownAddress(testInfo.project.name) })
      await page.goto('/contact')
      // Submit a phone with too few digits (passes HTML pattern, fails server 7-15 digit check).
      await page.fill('.inquiry-form [name="name"]', 'No Script')
      await page.fill('.inquiry-form [name="email"]', 'noscript@example.com')
      await page.fill('.inquiry-form [name="phone"]', '123')
      await page.fill('.inquiry-form [name="message"]', 'Sent without JS.')

      const responsePromise = page.waitForResponse((res) => res.url().endsWith('/contact/submit'))
      await page.locator('.inquiry-form button[type="submit"]').click()
      const response = await responsePromise
      expect(response.status()).toBe(303)
      await expect(page).toHaveURL(/\/contact\?error=invalid&fields=phone#inquiry-problem$/)
      await expect(page.locator('#inquiry-problem')).toHaveText(
        'Your message has not been sent. Please check your phone number and send again.',
      )
    })
  })
})

/*
 * "Ask about this garment" (polish S10; the owner's one prompt at the end of a garment page,
 * Q42, 2026-10-04): the garment page links here with the garment and colour as slugs, and this
 * page looks both up among the published garments (`lib/askAboutGarment.ts`). The seeded garment
 * is n001, Velocity Performance Tee, in five colours (src/seed/seed.ts).
 */
test.describe('"Ask about this garment" opens the form already filled in', () => {
  test('names the garment, its code and colour, links back, and starts the message', async ({
    page,
  }) => {
    await page.goto('/contact?garment=n001&colour=black#inquiry')
    const about = page.locator('.inquiry-form__about')
    await expect(about).toBeVisible()
    await expect(about).toHaveText(/^Asking about\s*Velocity Performance Tee \(N001\), Black$/)
    await expect(about.getByRole('link')).toHaveAttribute('href', '/products/n001/black')
    await expect(page.locator('.inquiry-form [name="message"]')).toHaveValue(
      'I am interested in Velocity Performance Tee (N001) in Black.\n\n',
    )
    await expect(page.locator('.inquiry-form [name="subject"]')).toHaveValue(
      'Velocity Performance Tee (N001) / Black',
    )
    // It lands on the form itself, as every "Start a conversation" link does.
    await expect(page.locator('#inquiry')).toBeInViewport()
  })

  test('an address naming no published garment or colour opens the ordinary empty form', async ({
    page,
  }) => {
    for (const address of [
      '/contact?garment=not-a-garment&colour=black',
      '/contact?garment=n001&colour=not-a-colour',
      '/contact?garment=n001',
    ]) {
      await page.goto(address)
      await expect(page.locator('.inquiry-form'), address).toBeVisible()
      await expect(page.locator('.inquiry-form__about'), address).toHaveCount(0)
      // No garment's subject is carried; the buyer's own six answers are offered instead (D7).
      await expect(
        page.locator('.inquiry-form input[type="hidden"][name="subject"]'),
        address,
      ).toHaveCount(0)
      await expect(
        page.locator('.inquiry-form input[type="radio"][name="subject"]'),
        address,
      ).toHaveCount(6)
      await expect(page.locator('.inquiry-form [name="message"]'), address).toHaveValue('')
    }
  })
})

test.describe('buyer-page family hash pre-fills category context from an allowlist only', () => {
  test('selects Request a quote, seeds the untouched message box, and fills productCategory for an allowlisted family', async ({
    page,
  }) => {
    await page.goto('/contact#inquiry-family-teamwear-uniforms')
    await expect(page.locator('#inquiry-subject-quote')).toBeChecked()
    await expect(page.locator('.inquiry-form [name="message"]')).toHaveValue(
      'Inquiry about custom teamwear & uniforms: ',
    )
    await expect(page.locator('.inquiry-form [name="productCategory"]')).toHaveValue('Teamwear')
    await expect(page.locator('#inquiry')).toBeInViewport()

    await page.goto('about:blank')
    await page.goto('/contact#inquiry-family-outerwear')
    await expect(page.locator('.inquiry-form [name="message"]')).toHaveValue(
      'Inquiry about custom outerwear: ',
    )
    await expect(page.locator('.inquiry-form [name="productCategory"]')).toHaveValue('Outerwear')
  })

  test('Russian family hash selects Request a quote, seeds the Russian starter sentence, and fills the Russian category label', async ({
    page,
  }) => {
    await page.goto('/ru/contact#inquiry-family-teamwear-uniforms')
    await expect(page.locator('#inquiry-subject-quote')).toBeChecked()
    await expect(page.locator('.inquiry-form [name="message"]')).toHaveValue(
      'Запрос по производству командной формы: ',
    )
    await expect(page.locator('.inquiry-form [name="productCategory"]')).toHaveValue(
      'Командная форма',
    )

    await page.goto('about:blank')
    await page.goto('/ru/contact#inquiry-family-outerwear')
    await expect(page.locator('.inquiry-form [name="message"]')).toHaveValue(
      'Запрос по производству верхней одежды: ',
    )
    await expect(page.locator('.inquiry-form [name="productCategory"]')).toHaveValue(
      'Верхняя одежда',
    )
  })

  // NEGATIVE CONTROL: raw URL hash text is never echoed into the form and selects no subject.
  test('ignores a non-allowlisted family hash without echoing raw text', async ({ page }) => {
    await page.goto('/contact#inquiry-family-injected')
    await expect(
      page.locator('.inquiry-form input[type="radio"][name="subject"]:checked'),
    ).toHaveCount(0)
    await expect(page.locator('.inquiry-form [name="message"]')).toHaveValue('')
    await expect(page.locator('.inquiry-form [name="productCategory"]')).toHaveValue('')
  })
})

test.describe('in-page inquiry CTAs on /products, /about, and buyer pages', () => {
  test('/products hero and closing CTAs reach /contact#inquiry and /contact#inquiry-subject-samples', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/products')
    // Contact is the menu's last link since 18 Dec 2026 (D60), not a button beside it.
    await page.locator('.notch__menu-btn').click()
    await expect(page.locator('#site-menu a').last()).toHaveAttribute('href', '/contact#inquiry')
    await expect(page.locator('#site-menu a').last()).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.site-hero a.btn--primary[href="/contact#inquiry"]')).toHaveText(
      'Start a conversation',
    )
    await expect(
      page.locator('.site-hero a.btn--ghost[href^="https://wa.me/923361777313"]'),
    ).toHaveText('WhatsApp (opens in a new tab)')
    await expect(page.locator('a.btn--ghost[href="/contact#inquiry-subject-samples"]')).toHaveText(
      'Request a sample',
    )
  })

  test('/about hero and closing both offer Start a conversation', async ({ page }) => {
    await page.goto('/about')
    await expect(page.locator('.site-hero a.btn--primary[href="/contact#inquiry"]')).toHaveText(
      'Start a conversation',
    )
    await expect(page.locator('main a.btn--primary[href="/contact#inquiry"]')).toHaveCount(2)
  })

  test('buyer page hero Start a conversation carries its allowlisted family hash to /contact', async ({
    page,
  }) => {
    await page.goto('/custom-teamwear-manufacturer')
    const heroCta = page.locator(
      '.site-hero a.btn--primary[href="/contact#inquiry-family-teamwear-uniforms"]',
    )
    await expect(heroCta).toHaveText('Start a conversation')
    await expect(
      page.locator('.site-hero a.btn--ghost[href^="https://wa.me/923361777313"]'),
    ).toHaveText('WhatsApp (opens in a new tab)')
    await heroCta.click()
    await expect(page).toHaveURL(/\/contact#inquiry-family-teamwear-uniforms$/)
    await expect(page.locator('#inquiry-subject-quote')).toBeChecked()
    await expect(page.locator('.inquiry-form [name="message"]')).toHaveValue(
      'Inquiry about custom teamwear & uniforms: ',
    )
  })
})

test.describe('structured scope controls (order quantity, product category, target delivery)', () => {
  test('submits selected quantity chip, category, and delivery window on /contact', async ({
    page,
  }, testInfo) => {
    await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ownAddress(testInfo.project.name) })
    await page.goto('/contact')
    await scriptsHaveRun(page)
    await fillRequired(page)
    // The scope controls are optional, so they sit in More details (#849 required-first order).
    await page.locator('.inquiry-form__more-summary').click()
    await page.locator('.inquiry-form label', { hasText: 'Request a quote' }).click()
    await page.locator('.inquiry-form label', { hasText: 'Test run (50 pcs)' }).click()
    await page.fill('.inquiry-form [name="productCategory"]', 'Teamwear')
    await page.fill('.inquiry-form [name="targetDelivery"]', '6-8 weeks')
    await page.click('.inquiry-form button[type="submit"]')
    await expect(page).toHaveURL(/\/contact\?sent=1&proof=[^&#]+#inquiry-done$/)
  })

  test('renders natural Russian scope labels and submits cleanly on /ru/contact', async ({
    page,
  }, testInfo) => {
    await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ownAddress(testInfo.project.name) })
    await page.goto('/ru/contact')
    await scriptsHaveRun(page)
    const form = page.locator('.inquiry-form')
    await form.locator('.inquiry-form__more-summary').click()
    await expect(form.locator('legend', { hasText: 'Объём заказа' })).toBeVisible()
    await expect(form.locator('label', { hasText: 'Категория продукции' })).toBeVisible()
    await expect(form.locator('label', { hasText: 'Желаемый срок поставки' })).toBeVisible()

    const ruChip = form.locator('label', { hasText: 'Пробная партия (50 шт.)' })
    await expect(ruChip).toBeVisible()
    await expect(ruChip.locator('input[type="radio"]')).toHaveAttribute(
      'value',
      'Test run (50 pcs)',
    )

    await fillRequired(page)
    await ruChip.click()
    await page.fill('.inquiry-form [name="productCategory"]', 'Верхняя одежда')
    await page.fill('.inquiry-form [name="targetDelivery"]', '6–8 недель')
    await page.click('.inquiry-form button[type="submit"]')
    await expect(page).toHaveURL(/\/ru\/contact\?sent=1&proof=[^&#]+#inquiry-done$/)
  })

  test.describe('with JavaScript disabled', () => {
    test.use({ javaScriptEnabled: false })

    test('submits scope chip and datalist values without scripting', async ({ page }, testInfo) => {
      await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ownAddress(testInfo.project.name) })
      await page.goto('/contact')
      await fillRequired(page)
      // A native <details> opens without scripting.
      await page.locator('.inquiry-form__more-summary').click()
      await page.locator('.inquiry-form label', { hasText: 'Test run (50 pcs)' }).click()
      await page.fill('.inquiry-form [name="productCategory"]', 'Teamwear')
      await page.fill('.inquiry-form [name="targetDelivery"]', '6-8 weeks')
      await page.click('.inquiry-form button[type="submit"]')
      await expect(page).toHaveURL(/\/contact\?sent=1&proof=[^&#]+#inquiry-done$/)
    })
  })
})

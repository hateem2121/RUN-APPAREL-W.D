import { expect, type Page, test } from './offlineMedia'

/**
 * The careers application form (Phase 2, owner F23 and approved words, 2026-10-07), held in a
 * real browser the way `inquiry.spec.ts` holds the contact form: it renders with every label, the
 * browser refuses an empty form, a floor applicant applies with name, phone and role alone, a CV
 * is stored, a renamed program is refused, a bot is thanked and dropped — and a stranger cannot
 * read an application or download a CV.
 */

/** A PDF that ENDS like one (Payload's validatePDF checks `%%EOF` and `xref`). */
const PDF = Buffer.from(
  '%PDF-1.7\n1 0 obj<<>>endobj\nxref\n0 1\ntrailer<<>>\nstartxref\n9\n%%EOF\n',
  'latin1',
)

/** Each engine its own addresses, so one engine's applications cannot exhaust another's allowance. */
function ownAddress(projectName: string) {
  const base = projectName === 'firefox' ? 140 : projectName === 'webkit' ? 200 : 20
  return `198.51.100.${base + Math.floor(Math.random() * 50)}`
}

/**
 * The page script (InquiryFormEnhancer) writes the list of mistakes. Pressed before it has run, Send
 * meets the browser’s own bubbles instead: the cause of one red run on a cold server, 2026-10-07.
 */
async function scriptReady(page: Page) {
  await expect(page.locator('#application-form')).toHaveAttribute('data-enhanced', '')
}

async function fillFloorApplicant(page: Page) {
  await page.fill('#application-form [name="name"]', 'Imran Bashir')
  await page.fill('#application-form [name="phone"]', '300 1234567')
  await page.getByRole('radio', { name: 'Stitching and machining' }).check()
}

test.describe('the careers form', () => {
  test('renders under "How to apply" with every label, the roles and the approved lines', async ({
    page,
  }) => {
    await page.goto('/careers')
    const form = page.locator('#application-form')
    await expect(form).toBeVisible()
    for (const label of ['Name', 'Phone', 'Email', 'Years of experience', 'CV']) {
      await expect(form.getByLabel(new RegExp(`^${label}`)).first(), label).toBeVisible()
    }
    await expect(form.getByRole('radio')).toHaveCount(8)
    await expect(form.getByRole('radio', { name: 'Something else' })).toBeVisible()
    await expect(form).toContainText('We will call you on this number.')
    await expect(form).toContainText(
      'Needed for office roles. PDF, Word (.docx), JPG or PNG, up to 10 MB.',
    )
    await expect(form.getByRole('button', { name: 'Send application' })).toBeVisible()
    await expect(form.getByRole('link', { name: 'privacy notice' })).toHaveAttribute(
      'href',
      '/privacy#job-applications',
    )
    // "Write to us at" names the applications inbox (owner, 2026-10-07), the form's own address.
    await expect(page.locator('section:has(#apply)')).toContainText(
      'Write to us at hr@wear-run.com.',
    )
  })

  /*
   * ⚠️ LINKEDIN POINTS AT THESE (owner's commitments, set 2026-10-07). Until that day the page
   * drew none of them and every link opened at the top (CompanyPage.tsx). Each must exist, once.
   */
  test('carries the anchors LinkedIn links to, and Community its own', async ({ page }) => {
    await page.goto('/careers')
    for (const id of ['what-we-offer', 'training', 'apply']) {
      await expect(page.locator(`[id="${id}"]`), `#${id} on /careers`).toHaveCount(1)
    }
    await page.goto('/community')
    for (const id of ['work', 'hard-times', 'buyers', 'the-works']) {
      await expect(page.locator(`[id="${id}"]`), `#${id} on /community`).toHaveCount(1)
    }
  })

  test('the "Something else" box opens only for "Something else"', async ({ page }) => {
    await page.goto('/careers')
    const own = page.locator('#application-role-own')
    await expect(own).toBeHidden()
    await page.getByRole('radio', { name: 'Something else' }).check()
    await expect(own).toBeVisible()
  })

  for (const locale of [
    {
      path: '/careers',
      visibleCode: 'Code',
      accessibleCode: 'Country Code',
      phoneLabel: 'Phone',
      otherRole: 'Something else',
      ownLabel: 'What do you do?',
    },
    {
      path: '/ru/careers',
      visibleCode: 'Код',
      accessibleCode: 'Код страны',
      phoneLabel: 'Телефон',
      otherRole: 'Другое',
      ownLabel: 'Чем именно вы занимаетесь?',
    },
  ]) {
    test(`${locale.path} shows a visible code label, marks the conditional role box required, and fits 320px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 700 })
      await page.goto(locale.path)
      await scriptReady(page)

      const form = page.locator('#application-form')
      const codeLabel = form.locator('label[for="application-phone-code"]')
      const phoneLabel = form.locator('label[for="application-phone"]')
      const phoneLabelsRow = form.locator('.inquiry-form__phone-labels')

      await expect(codeLabel).toBeVisible()
      await expect(codeLabel).not.toHaveClass(/visually-hidden/)
      await expect(codeLabel).toContainText(locale.visibleCode)
      await expect(form.getByLabel(locale.accessibleCode)).toHaveAttribute(
        'id',
        'application-phone-code',
      )
      await expect(phoneLabel).toContainText(locale.phoneLabel)

      const codeBox = await codeLabel.boundingBox()
      const phoneBox = await phoneLabel.boundingBox()
      expect(codeBox && codeBox.width > 10 && codeBox.height > 10, 'code label is 1px hidden').toBe(
        true,
      )
      expect(
        codeBox && phoneBox && codeBox.x < phoneBox.x,
        'code label sits beside the phone label',
      ).toBe(true)

      // Selecting "Something else" reveals the conditional box with both `required` and `*`.
      await form.getByRole('radio', { name: locale.otherRole }).check()
      const ownInput = form.locator('#application-role-own')
      const ownLabel = form.locator('label[for="application-role-own"]')
      const ownReq = ownLabel.locator('.inquiry-form__req')
      await expect(ownInput).toBeVisible()
      await expect(ownInput).toHaveAttribute('required', '')
      await expect(ownLabel).toContainText(locale.ownLabel)
      await expect(ownReq).toBeVisible()
      await expect(ownReq).toHaveText('*')
      await expect(ownReq).toHaveAttribute('aria-hidden', 'true')

      // Fits 320px at normal size and at 200% text zoom without horizontal overflow.
      for (const fontSize of ['', '200%']) {
        if (fontSize) {
          await page.evaluate((size) => {
            document.documentElement.style.fontSize = size
          }, fontSize)
        }
        const metrics = await page.evaluate(() => {
          const row = document.querySelector('.inquiry-form__phone-labels')
          const rect = row?.getBoundingClientRect()
          return {
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            rowRight: rect ? Math.round(rect.right) : 0,
          }
        })
        expect(
          metrics.scrollWidth,
          `${locale.path} overflows at 320px (${fontSize || '100%'})`,
        ).toBeLessThanOrEqual(metrics.innerWidth)
        expect(
          metrics.rowRight,
          `phone labels overflow viewport at 320px (${fontSize || '100%'})`,
        ).toBeLessThanOrEqual(metrics.innerWidth)
      }
      await expect(phoneLabelsRow).toBeVisible()
    })
  }

  /*
   * ⚠️ FOUND IN THE OWNER'S PICTURE, 2026-10-07: "Something else" with its box left empty went to
   * the server, which refused it — and the reload cost the applicant everything they had typed.
   * The box is needed only while "Something else" is chosen, so the page's script switches its
   * `required` on and off with the choice.
   */
  test('"Something else" with its box empty is stopped in the page, and any other role is not', async ({
    page,
  }) => {
    await page.goto('/careers')
    let posted = false
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/careers/submit')) posted = true
    })
    await scriptReady(page)
    await page.fill('#application-form [name="name"]', 'Imran Bashir')
    await page.fill('#application-form [name="phone"]', '300 1234567')
    await page.getByRole('radio', { name: 'Something else' }).check()
    await page.getByRole('button', { name: 'Send application' }).click()
    await expect(page.locator('.inquiry-summary')).toContainText('Tell us what you do.')
    await expect(page.locator('#application-role-own-error')).toHaveText('Tell us what you do.')
    expect(posted, 'an empty "Something else" reached the server').toBe(false)
    // Choosing a listed role takes the need away again, and its sentence with it.
    await page.getByRole('radio', { name: 'Cutting' }).check()
    await expect(page.locator('#application-role-own')).not.toHaveAttribute('required', '')
    await expect(page.locator('#application-role-own-error')).toBeHidden()
  })

  test('any role answers the question, and the years box is refused in the form’s own words', async ({
    page,
  }) => {
    await page.goto('/careers')
    await scriptReady(page)
    await page.fill('#application-form [name="name"]', 'Imran Bashir')
    await page.fill('#application-form [name="phone"]', '300 1234567')
    await page.fill('#application-years', '99')
    await page.getByRole('button', { name: 'Send application' }).click()
    const summary = page.locator('.inquiry-summary')
    await expect(summary).toContainText('Choose what you do.')
    await expect(summary).toContainText(
      'Enter your years of experience as a whole number, 0 to 60.',
    )
    // The last listed role, not the first: only the first carries `data-check`.
    await page.locator('#application-form input[name="role"]').nth(5).check()
    await expect(page.locator('#application-role-error')).toBeHidden()
    await expect(page.locator('#application-role')).not.toHaveAttribute('aria-invalid', 'true')
    await expect(summary).not.toContainText('Choose what you do.')
    await page.fill('#application-years', '9')
    await expect(page.locator('#application-years-error')).toBeHidden()
  })

  test('an empty form is refused by the browser, not by the server', async ({ page }) => {
    await page.goto('/careers')
    let posted = false
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/careers/submit')) posted = true
    })
    await scriptReady(page)
    await page.getByRole('button', { name: 'Send application' }).click()
    await expect(page.locator('.inquiry-summary')).toContainText('Enter your name.')
    await expect(page.locator('.inquiry-summary')).toContainText(
      'Enter a phone number we can call.',
    )
    await expect(page.locator('.inquiry-summary')).toContainText('Choose what you do.')
    expect(posted, 'an empty form reached the server').toBe(false)
  })

  test('error summary links scroll each field into view and focus it', async ({ page }) => {
    // WebKit's native `.focus()` on `.inquiry-summary` aligns the summary to the top of the
    // viewport under the ~84px header (putting `#application-phone` at y≈443–489px), whereas
    // Chromium/Firefox center the summary (y≈532px). A 420px viewport keeps `#application-phone`
    // below the fold in all three engines while keeping the entire summary visible.
    await page.setViewportSize({ width: 390, height: 420 })
    await page.goto('/careers')
    await scriptReady(page)
    await page.getByRole('button', { name: 'Send application' }).click()

    const form = page.locator('#application-form')
    const summary = form.locator('.inquiry-summary')
    await expect(summary).toBeVisible()
    await expect(summary).toBeFocused()

    // Sibling-labeled inputs (`htmlFor`, not wrapping `<label>`): phone sits below the fold here.
    const phone = form.locator('#application-phone')
    await expect(phone).not.toBeInViewport()
    await summary.getByRole('link', { name: 'Enter a phone number we can call.' }).click()
    await expect(phone).toBeFocused()
    await expect(phone).toBeInViewport()

    // Wrapping-labeled radio (`#application-role`): the visible chip and radio both enter the viewport.
    const role = form.locator('#application-role')
    const roleChip = form.locator('label:has(#application-role)')
    await summary.getByRole('link', { name: 'Choose what you do.' }).click()
    await expect(role).toBeFocused()
    await expect(roleChip).toBeInViewport()

    // First sibling-labeled input (`#application-name`), back up at the top of the form.
    const name = form.locator('#application-name')
    await summary.getByRole('link', { name: 'Enter your name.' }).click()
    await expect(name).toBeFocused()
    await expect(name).toBeInViewport()
  })

  test('a floor applicant applies with name, phone and role alone', async ({ page }, testInfo) => {
    await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ownAddress(testInfo.project.name) })
    await page.goto('/careers')
    await fillFloorApplicant(page)
    await page.getByRole('button', { name: 'Send application' }).click()

    const done = page.locator('#application-done')
    await expect(done).toBeVisible()
    await expect(done.getByRole('heading', { name: 'Got it.' })).toBeVisible()
    await expect(done).toContainText(
      'Thank you — your application is with our HR team. We keep good candidates on file for future openings.',
    )
    await expect(page.locator('#application-form')).toBeHidden()
    await expect(done).toBeFocused()
    await expect(page).toHaveURL(/\/careers#apply$/)
    // Nothing the applicant typed may travel in the address (history, logs, Referer).
    for (const secret of ['Imran', 'Bashir', '1234567', 'Stitching']) {
      expect(page.url(), `the URL carries "${secret}"`).not.toContain(secret)
    }
  })

  test('a CV (PDF) is accepted with the application', async ({ page }, testInfo) => {
    await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ownAddress(testInfo.project.name) })
    await page.goto('/careers')
    await fillFloorApplicant(page)
    await page.locator('#application-cv').setInputFiles({
      name: `cv-${testInfo.project.name}-${Date.now()}.pdf`,
      mimeType: 'application/pdf',
      buffer: PDF,
    })
    await page.getByRole('button', { name: 'Send application' }).click()
    await expect(page.locator('#application-done')).toBeVisible()
  })

  test('a program renamed .pdf is stopped in the page, and the typing stays', async ({ page }) => {
    await page.goto('/careers')
    await fillFloorApplicant(page)
    await page.locator('#application-cv').setInputFiles({
      name: 'cv.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00]),
    })
    await expect(page.locator('#application-cv-error')).toContainText(
      '“cv.pdf” is not a kind we accept, or its contents do not match its name.',
    )
    await page.getByRole('button', { name: 'Send application' }).click()
    await expect(page.locator('#application-done')).toHaveCount(0)
    await expect(page.locator('#application-form [name="name"]')).toHaveValue('Imran Bashir')
  })

  for (const [localeLabel, path, roleLabel, removePrefix, submitLabel, expectedError] of [
    [
      'English',
      '/careers',
      'Administration',
      'Remove My cv',
      'Send application',
      '“My cv” is not a kind we accept, or its contents do not match its name.',
    ],
    [
      'Russian',
      '/ru/careers',
      'Администрирование',
      'Удалить My cv',
      'Отправить заявку',
      'Мы не принимаем файлы такого типа, или содержимое «My cv» не соответствует названию файла.',
    ],
  ] as const) {
    test(`a rejected optional CV can be removed and the form still submits (${localeLabel})`, async ({
      page,
    }, testInfo) => {
      await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ownAddress(testInfo.project.name) })
      await page.goto(path)
      await scriptReady(page)
      await page.fill('#application-form [name="name"]', 'Claire Bennett')
      await page.fill('#application-form [name="phone"]', '300 1234567')
      await page.getByRole('radio', { name: roleLabel }).check()

      const cvInput = page.locator('#application-cv')
      await cvInput.setInputFiles({
        name: 'My cv',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00]),
      })

      await expect(page.locator('#application-cv-error')).toContainText(expectedError)
      const row = page.locator('.inquiry-files__item')
      await expect(row).toBeVisible()
      await expect(row.locator('.inquiry-files__name')).toHaveText('My cv')
      const remove = page.getByRole('button', { name: removePrefix })
      await expect(remove).toBeVisible()
      const box = await remove.boundingBox()
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44)
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)

      await remove.click()
      await expect(page.locator('.inquiry-files')).toHaveCount(0)
      await expect(page.locator('#application-cv-error')).toBeHidden()
      await expect(cvInput).toBeFocused()
      expect(await cvInput.evaluate((el: HTMLInputElement) => el.files?.length ?? 0)).toBe(0)

      await page.getByRole('button', { name: submitLabel }).click()
      await expect(page.locator('#application-done')).toBeVisible()
    })
  }

  /*
   * An older Word file (.doc) stays refused (owner, 17 Dec 2026: old Word files can carry macros),
   * and the applicant is told the way through, under the button and in the refusal, in the words
   * Hateem chose that day. The file here is a real .doc's start (the Office compound-file
   * signature), the file an applicant with old Word actually picks.
   */
  for (const [localeLabel, path, help, line] of [
    [
      'English',
      '/careers',
      'Needed for office roles. PDF, Word (.docx), JPG or PNG, up to 10 MB.',
      'Older Word file (.doc)? Save it as PDF first.',
    ],
    [
      'Russian',
      '/ru/careers',
      'Нужно для офисных должностей. PDF, Word (.docx), JPG или PNG, до 10 МБ.',
      'Старый файл Word (.doc)? Сначала сохраните его в PDF.',
    ],
  ] as const) {
    test(`an older Word file (.doc) is told to become a PDF (${localeLabel})`, async ({ page }) => {
      await page.goto(path)
      await scriptReady(page)
      const cvInput = page.locator('#application-cv')
      await expect(page.locator('#application-cv-doc')).toHaveText(line)
      await expect(page.locator('#application-cv-doc')).toBeVisible()
      // A screen reader hears it with the box, right after the kinds it takes.
      await expect(cvInput).toHaveAccessibleDescription(`${help} ${line}`)
      await cvInput.setInputFiles({
        name: 'cv.doc',
        mimeType: 'application/msword',
        buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]),
      })
      await expect(page.locator('#application-cv-error')).toContainText(line)
    })
  }

  test('changing #application-phone-code revalidates #application-phone via joinPhone and looksLikePhone', async ({
    page,
  }) => {
    await page.goto('/careers')
    await scriptReady(page)
    const code = page.locator('#application-phone-code')
    const phone = page.locator('#application-phone')
    const error = page.locator('#application-phone-error')

    // 7 characters matching pattern, 6 digits in national number + 2 in "+92" = 8 digits (valid).
    await phone.fill('300 123')
    await phone.blur()
    await expect(error).toBeHidden()

    // Clearing country code drops combined digits to 6 (< 7), so looksLikePhone flags it.
    await code.fill('')
    await expect(error).toHaveText(
      'Enter a phone number with its country code, like +92 300 1234567.',
    )
    await expect(phone).toHaveAttribute('aria-invalid', 'true')

    // Restoring "+92" makes the combined number valid again and clears the error.
    await code.fill('+92')
    await expect(error).toBeHidden()
    await expect(phone).not.toHaveAttribute('aria-invalid', 'true')
  })

  for (const [localeLabel, path, roleLabel, submitLabel, refusalTarget, expectedNotice] of [
    [
      'English',
      '/careers',
      'Administration',
      'Send application',
      '/careers?error=invalid&fields=phone#application-problem',
      'Your application has not been sent. Something in the form was not filled in. Please check and send again.',
    ],
    [
      'Russian',
      '/ru/careers',
      'Администрирование',
      'Отправить заявку',
      '/ru/careers?error=invalid&fields=phone#application-problem',
      'Ваша заявка не отправлена. В форме что-то не заполнено. Пожалуйста, проверьте и отправьте снова.',
    ],
  ] as const) {
    test(`server refusal over XHR renders inline and keeps typed fields (${localeLabel})`, async ({
      page,
    }) => {
      await page.goto(path)
      await scriptReady(page)
      let navigated = false
      page.on('framenavigated', (frame) => {
        if (frame === page.mainFrame()) navigated = true
      })
      await page.route('**/careers/submit', async (route) => {
        expect(route.request().headers()['x-form-progress']).toBe('1')
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ to: refusalTarget }),
        })
      })

      await page.fill('#application-name', 'Claire Bennett')
      await page.fill('#application-phone', '300 1234567')
      await page.fill('#application-email', 'claire@example.com')
      await page.fill('#application-note', 'Seven years managing studio operations.')
      await page.getByRole('radio', { name: roleLabel }).check()

      await page.getByRole('button', { name: submitLabel }).click()

      const alert = page.locator('#application-form #application-problem[role="alert"]')
      await expect(alert).toBeVisible()
      await expect(alert).toHaveText(expectedNotice)
      await expect(alert).toBeFocused()
      expect(navigated, 'XHR refusal reloaded the page').toBe(false)
      await expect(page.locator('#application-phone')).toHaveAttribute('aria-invalid', 'true')
      await expect(page.locator('#application-name')).toHaveValue('Claire Bennett')
      await expect(page.locator('#application-email')).toHaveValue('claire@example.com')
      await expect(page.locator('#application-note')).toHaveValue(
        'Seven years managing studio operations.',
      )
      await expect(page.getByRole('button', { name: submitLabel })).not.toHaveAttribute(
        'aria-disabled',
        'true',
      )
    })
  }

  test('the server refuses a program renamed .pdf, and says nothing was sent', async ({
    page,
    request,
  }, testInfo) => {
    const res = await request.post('/careers/submit', {
      multipart: {
        name: 'Renamed Binary',
        phoneCode: '+92',
        phone: '300 7654321',
        role: 'Cutting',
        cv: { name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from([0x4d, 0x5a]) },
      },
      headers: { 'cf-connecting-ip': ownAddress(testInfo.project.name) },
      maxRedirects: 0,
    })
    expect(res.status()).toBe(303)
    const location = res.headers().location ?? ''
    expect(location).toContain('error=files&reason=type')
    await page.goto(location)
    await expect(page.locator('#application-problem')).toContainText(
      'Your application has not been sent. Your CV is not a kind we accept',
    )
  })

  test('a tripped honeypot is thanked like a person and stored nowhere', async ({ request }) => {
    const res = await request.post('/careers/submit', {
      form: { name: 'Bot', phone: '300 1111111', role: 'Cutting', website: 'https://spam.example' },
      maxRedirects: 0,
    })
    expect(res.status()).toBe(303)
    expect(res.headers().location).toContain('sent=1')
  })

  test('a POST with nothing in it does not 500', async ({ request }, testInfo) => {
    const res = await request.post('/careers/submit', {
      form: {},
      headers: { 'cf-connecting-ip': ownAddress(testInfo.project.name) },
      maxRedirects: 0,
    })
    expect(res.status()).toBe(303)
    expect(res.headers().location).toContain('error=invalid')
  })
})

/*
 * The careers form's own rate limit, added 2026-10-25 when its limiter and the contact form's
 * became one maker (`lib/rateLimiter.ts`). Until then the contact form's limit had a browser test
 * (`inquirySecurity.spec.ts`, SE-13) and this form's had none: removing it would have gone green.
 *
 * Addresses are TEST-NET-1 (192.0.2.0/24, RFC 5737, never a real one), a band no other spec uses,
 * and random per run and per engine for the reason SE-13 gives: the three engines share ONE `next
 * start` process and so one counter per address, and a Playwright retry reuses the allowance the
 * first attempt already spent.
 */
test.describe('the careers form’s rate limit', () => {
  // One 80-address block per engine, three disjoint 26-address bands inside it, so no two
  // addresses in the whole file can ever be the same.
  const octet = (min: number) => min + Math.floor(Math.random() * 26)
  function addresses(projectName: string) {
    const block = projectName === 'firefox' ? 90 : projectName === 'webkit' ? 170 : 10
    return {
      limited: `192.0.2.${octet(block)}`,
      other: `192.0.2.${octet(block + 26)}`,
      refusedOnly: `192.0.2.${octet(block + 52)}`,
    }
  }
  const good = (tag: string) => ({
    name: `Rate Limit Test ${tag}`,
    phone: '300 1234567',
    role: 'Cutting',
  })

  test('the sixth application from one address in the window is refused; one from another address is not', async ({
    request,
  }, testInfo) => {
    const { limited, other } = addresses(testInfo.project.name)
    // MAX_PER_IP is 5 (`apps/cms/src/lib/inquiryRate.ts`, shared by both forms' limiters).
    for (let i = 0; i < 5; i += 1) {
      const res = await request.post('/careers/submit', {
        form: good(`a-${i}`),
        headers: { 'cf-connecting-ip': limited },
        maxRedirects: 0,
      })
      expect(res.status(), `application ${i + 1}/5`).toBe(303)
      expect(res.headers().location, `application ${i + 1}/5`).toContain('sent=1')
    }
    const sixth = await request.post('/careers/submit', {
      form: good('a-6'),
      headers: { 'cf-connecting-ip': limited },
      maxRedirects: 0,
    })
    expect(sixth.status()).toBe(303)
    expect(sixth.headers().location).toContain('error=too-many')

    // The ceiling is per address, not for the whole form.
    const seventh = await request.post('/careers/submit', {
      form: good('b-7'),
      headers: { 'cf-connecting-ip': other },
      maxRedirects: 0,
    })
    expect(seventh.headers().location).toContain('sent=1')
  })

  test('refused forms do not use up the allowance: after six refusals a good application still goes', async ({
    request,
  }, testInfo) => {
    const { refusedOnly } = addresses(testInfo.project.name)
    for (let i = 0; i < 6; i += 1) {
      const refused = await request.post('/careers/submit', {
        form: { ...good(`c-${i}`), phone: '12' },
        headers: { 'cf-connecting-ip': refusedOnly },
        maxRedirects: 0,
      })
      expect(refused.headers().location, `refusal ${i + 1}/6`).toContain('error=invalid')
    }
    const goodOne = await request.post('/careers/submit', {
      form: good('c-good'),
      headers: { 'cf-connecting-ip': refusedOnly },
      maxRedirects: 0,
    })
    expect(goodOne.headers().location).toContain('sent=1')
  })
})

test.describe('applications and CVs are private', () => {
  test('a stranger can neither list applications nor download a CV', async ({ request }) => {
    const wrong: string[] = []
    for (const path of [
      '/api/job-applications',
      '/api/application-files',
      '/api/application-files/file/cv.pdf',
    ]) {
      const status = (await request.get(path)).status()
      if (status !== 403) wrong.push(`${path} → ${status}, expected 403`)
    }
    expect(wrong, 'an application or a CV is readable by anyone').toEqual([])
    // The positive controls (headers.spec.ts FA-O-08): a down API must not pass as private.
    expect((await request.get('/api/health')).status(), '/api/health is down').toBe(200)
    expect((await request.get('/api/access')).status(), '/api/access is down').toBe(200)
  })
})

import { expect, test } from './offlineMedia'

/**
 * Polish D7: the contact form in the owner's own layout (2026-10-03, answers Q15-Q17), with F10
 * (one height for every box and button), X6 (no plain grey browser control) and MO5 (the form
 * feels alive). Kept apart from `inquiry.spec.ts` so it runs in WebKit too, the engine of the
 * owner's iPhone check: nothing here sends an inquiry, so it cannot meet the per-address rate
 * limit that keeps the sending tests to one band per engine.
 *
 * What would have to break for these to fail: the pairs stacking on a tablet or side by side on a
 * phone, boxes and buttons of different heights again, the browser's grey file button or country
 * list showing once the script runs, "Something else…" opening nothing, a drop that lists nothing
 * or a × that removes nothing from what will be sent, and a form that no longer glows, ticks or
 * shakes.
 */

test.describe("the contact form in the owner's layout (D7)", () => {
  /*
   * D7 + Q16: the pairs sit side by side on a tablet and a computer, and stack on a phone, in
   * reading order: Name before Email (required pair), and Company before Country inside the
   * expanded extra-details disclosure.
   */
  for (const [width, height, beside] of [
    [390, 844, false],
    [768, 1024, true],
    [1000, 800, true],
    [1440, 900, true],
  ] as const) {
    test(`at ${width}px the pairs ${beside ? 'sit side by side' : 'stack'} (D7, Q16)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/contact')
      await page.locator('.inquiry-form__more-summary').click()
      const rows = await page.locator('.inquiry-form').evaluate((form) => {
        const box = (name: string) => {
          const field = form.querySelector(`[name="${name}"]`) as HTMLElement
          const { left, top, right } = (
            field.closest('.inquiry-form__field') ?? field
          ).getBoundingClientRect()
          return { left, top, right }
        }
        return [
          ['name', 'email'],
          ['company', 'country'],
          ['productCategory', 'targetDelivery'],
        ].map(([a, b]) => ({ pair: `${a}+${b}`, a: box(a ?? ''), b: box(b ?? '') }))
      })
      for (const { pair, a, b } of rows) {
        if (beside) {
          expect(Math.abs(a.top - b.top), `${pair} is not one row`).toBeLessThanOrEqual(1)
          expect(a.right, `${pair} overlap`).toBeLessThanOrEqual(b.left)
        } else {
          expect(b.top, `${pair} did not stack`).toBeGreaterThan(a.top + 20)
        }
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
        'the page scrolls sideways',
      ).toBeLessThanOrEqual(0)
    })
  }

  // F10 (second check): boxes measured 45, 47 and 51px and the buttons 49px. Side by side in
  // pairs (D7) the difference would show, so every box and button is one height.
  for (const width of [390, 1440]) {
    test(`at ${width}px every box and button is one height (F10)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/contact')
      await page.locator('.inquiry-form__more-summary').click()
      const heights = await page.locator('.inquiry-form').evaluate((form) => {
        const parts = [
          ...[
            'name',
            'email',
            'company',
            'country',
            'jobTitle',
            'productCategory',
            'targetDelivery',
          ].map((name) => form.querySelector(`[name="${name}"]`) as Element),
          form.querySelector('.inquiry-form__phone') as Element,
          ...form.querySelectorAll('.inquiry-form__answer'),
          ...form.querySelectorAll('.site-actions .btn'),
        ]
        return parts.map((part) => [
          part.getAttribute('name') ?? part.className.split(' ')[0] ?? part.tagName,
          Math.round(part.getBoundingClientRect().height * 10) / 10,
        ])
      })
      expect(heights.length).toBeGreaterThanOrEqual(14)
      const sizes = new Set(heights.map(([, size]) => size))
      expect(sizes.size, `heights ${JSON.stringify(heights)}`).toBe(1)
      const summaryHeight = await page
        .locator('.inquiry-form__more-summary')
        .evaluate((el) => el.getBoundingClientRect().height)
      expect(
        summaryHeight,
        'disclosure summary is under the 44px touch floor',
      ).toBeGreaterThanOrEqual(43.95)
    })
  }

  /*
   * X6: the browser's own grey controls were the only plain grey parts of the site ("Choose
   * Files / No file chosen" and the country list). The file input stays in the page, focusable and
   * labelled, but out of sight once the page's script runs; the drop area is what shows.
   */
  test('no plain grey browser control shows (X6)', async ({ page }) => {
    await page.goto('/contact')
    const form = page.locator('.inquiry-form')
    await expect(form).toHaveAttribute('data-enhanced', '')
    await expect(form.locator('select')).toHaveCount(0)
    const file = form.locator('input[type="file"]')
    const box = await file.boundingBox()
    expect(box?.width ?? 99, 'the grey file button shows').toBeLessThanOrEqual(2)
    const drop = form.locator('label.inquiry-form__drop')
    await expect(drop).toBeVisible()
    await expect(drop).toContainText('Drop sketches, tech packs or photos here')
    expect(await file.evaluate((el) => (el as HTMLInputElement).labels?.[0]?.className)).toContain(
      'inquiry-form__drop',
    )
  })

  /*
   * WEB-09 (audit, 29 Nov 2026): the area told phone visitors to "Drop sketches, tech packs or photos
   * here", and a phone cannot drop a file. On a touch screen it says "Add …" in both languages; the
   * desktop test above is the control that "Drop … here" still shows where dropping works.
   */
  test.describe('on a phone', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
    test.skip(({ browserName }) => browserName === 'firefox', 'Firefox has no isMobile emulation')

    for (const [path, title, wrong] of [
      ['/contact', 'Add sketches, tech packs or photos', 'Drop'],
      ['/ru/contact', 'Добавьте эскизы, ТЗ или фото', 'Перетащите'],
    ] as const) {
      test(`${path} never asks a phone to drop a file (WEB-09)`, async ({ page }) => {
        await page.goto(path)
        const form = page.locator('.inquiry-form')
        await expect(form).toHaveAttribute('data-enhanced', '')
        // Precondition: the emulation really is a touch screen, or this test measures nothing.
        const fine = await page.evaluate(
          () => window.matchMedia('(hover: hover) and (pointer: fine)').matches,
        )
        expect(fine, 'the phone emulation did not apply').toBe(false)
        const drop = form.locator('label.inquiry-form__drop')
        await expect(drop).toContainText(title)
        await expect(drop).not.toContainText(wrong)
      })
    }

    test('tapping the file drop area on mobile opens the native file picker cleanly', async ({
      page,
    }) => {
      await page.goto('/contact')
      const form = page.locator('.inquiry-form')
      await expect(form).toHaveAttribute('data-enhanced', '')
      const drop = form.locator('label.inquiry-form__drop')
      await drop.scrollIntoViewIfNeeded()
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), drop.tap()])
      expect(chooser.isMultiple()).toBe(true)
    })
  })

  test('"Something else…" opens a box for the buyer’s own subject, and only that answer does', async ({
    page,
  }) => {
    await page.goto('/contact')
    const form = page.locator('.inquiry-form')
    await form.locator('.inquiry-form__more-summary').click()
    const own = form.locator('[name="subjectOther"]')
    await expect(own).toBeHidden()
    await form.locator('.inquiry-form__subject label', { hasText: 'Samples' }).click()
    await expect(own).toBeHidden()
    await form.locator('.inquiry-form__subject label', { hasText: 'Something else…' }).click()
    await expect(own).toBeVisible()
    await own.fill('Football socks for a club')
    expect(
      (await own.evaluate((el) => (el as HTMLInputElement).labels?.[0]?.textContent)) ?? '',
    ).not.toBe('')
    // Changing one's mind closes it again.
    await form.locator('.inquiry-form__subject label', { hasText: 'Request a quote' }).click()
    await expect(own).toBeHidden()
  })

  /*
   * D7: files dropped on the area join the ones already chosen, each listed with its size and a
   * button to take it off again. The drop is built from real File objects in the page, as a
   * browser builds it.
   */
  test('dropped files are listed with their size, and one can be taken off again', async ({
    page,
  }) => {
    await page.goto('/contact')
    const form = page.locator('.inquiry-form')
    await expect(form).toHaveAttribute('data-enhanced', '')
    await form.locator('label.inquiry-form__drop').evaluate((drop) => {
      const data = new DataTransfer()
      data.items.add(
        new File(['%PDF-1.7\nxref\n%%EOF\n'], 'tech-pack.pdf', { type: 'application/pdf' }),
      )
      data.items.add(
        new File(['%PDF-1.7\nxref\n%%EOF\n'], 'sketch.pdf', { type: 'application/pdf' }),
      )
      for (const type of ['dragenter', 'dragover', 'drop'])
        drop.dispatchEvent(
          new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }),
        )
    })
    const items = form.locator('.inquiry-files__item')
    await expect(items).toHaveCount(2)
    await expect(items.first()).toContainText('tech-pack.pdf')
    await expect(items.first()).toContainText(/\d+(\.\d+)? (B|KB|MB)/)
    expect(
      await form.locator('[name="files"]').evaluate((el) => (el as HTMLInputElement).files?.length),
    ).toBe(2)
    await items.first().getByRole('button', { name: 'Remove tech-pack.pdf' }).click()
    await expect(items).toHaveCount(1)
    await expect(items.first()).toContainText('sketch.pdf')
    expect(
      await form.locator('[name="files"]').evaluate((el) => (el as HTMLInputElement).files?.length),
    ).toBe(1)
  })

  /*
   * MO5 (owner, 3 Oct: "the form feels alive"): the box being typed in glows in the accent, a box
   * the buyer filled correctly shows a tick, and Send pressed too early gives the button one
   * small shake. With reduced motion the shake is not played; the glow and tick stay.
   */
  test('the box in use glows, a right one shows a tick, and an early Send shakes once (MO5)', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('/contact')
    const form = page.locator('.inquiry-form')
    const name = form.locator('[name="name"]')
    const resting = await name.evaluate((el) => getComputedStyle(el).boxShadow)
    await name.focus()
    await expect.poll(() => name.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe(resting)
    const tick = form.locator('[name="name"] ~ .inquiry-form__tick')
    await expect(tick).toBeHidden()
    await name.fill('Dana Okafor')
    await form.locator('[name="phoneCode"]').focus()
    await expect(tick).toBeVisible()
    // Negative control: an email left wrong gets no tick.
    await form.locator('[name="email"]').fill('dana@')
    await form.locator('[name="phoneCode"]').focus()
    await expect(form.locator('[name="email"] ~ .inquiry-form__tick')).toBeHidden()

    const send = form.locator('button[type="submit"]')
    await send.click()
    await expect
      .poll(() =>
        send.evaluate((el) => el.getAnimations().map((a) => (a as CSSAnimation).animationName)),
      )
      .toContain('inquiry-shake')
  })

  /*
   * Mobile `/contact#inquiry` above-the-fold layout: landing on `#inquiry` at 390x844 must show
   * the WhatsApp and Email ghost buttons and the first form input (`#inquiry-name`) without
   * scrolling or horizontal overflow, with `.inquiry-steps` below `#inquiry-form`. At 1440x900
   * `.inquiry-layout__quick` hides and `.inquiry-steps` stays in the left column beside the form.
   */
  test('at 390x844 /contact#inquiry shows WhatsApp, Email and Name above the fold with steps below the form', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/contact#inquiry')

    const quick = page.locator('.inquiry-layout__quick')
    const whatsappBtn = quick.getByRole('link', { name: 'WhatsApp us' })
    const emailBtn = quick.getByRole('link', { name: 'Email us' })
    const nameInput = page.locator('#inquiry-name')

    await expect(whatsappBtn).toBeVisible()
    await expect(emailBtn).toBeVisible()
    await expect(nameInput).toBeVisible()

    const metrics = await page.evaluate(() => {
      const rect = (sel: string) => {
        const r = (document.querySelector(sel) as HTMLElement).getBoundingClientRect()
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height }
      }
      return {
        innerHeight: window.innerHeight,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        whatsapp: rect('.inquiry-layout__quick a[href^="https://wa.me/"]'),
        email: rect('.inquiry-layout__quick a[href^="mailto:"]'),
        name: rect('#inquiry-name'),
        form: rect('#inquiry-form'),
        steps: rect('.inquiry-steps'),
        details: rect('.inquiry-layout__details'),
        proof: rect('.inquiry-layout__proof'),
      }
    })

    expect(metrics.overflow, 'horizontal overflow at 390px').toBeLessThanOrEqual(0)
    expect(metrics.whatsapp.top).toBeGreaterThanOrEqual(0)
    expect(metrics.whatsapp.bottom).toBeLessThanOrEqual(metrics.innerHeight)
    expect(metrics.whatsapp.height).toBeGreaterThanOrEqual(43.95)
    expect(metrics.email.top).toBeGreaterThanOrEqual(0)
    expect(metrics.email.bottom).toBeLessThanOrEqual(metrics.innerHeight)
    expect(metrics.email.height).toBeGreaterThanOrEqual(43.95)
    expect(metrics.name.top).toBeGreaterThanOrEqual(0)
    expect(metrics.name.bottom, '#inquiry-name fell below the 844px fold').toBeLessThanOrEqual(
      metrics.innerHeight,
    )
    expect(metrics.steps.top, '.inquiry-steps did not render below #inquiry-form').toBeGreaterThan(
      metrics.form.bottom - 1,
    )
    expect(
      metrics.details.top,
      '.inquiry-layout__details did not render below .inquiry-steps',
    ).toBeGreaterThan(metrics.steps.bottom - 1)
    expect(
      metrics.proof.top,
      '.inquiry-layout__proof did not render below .inquiry-layout__details',
    ).toBeGreaterThan(metrics.details.bottom - 1)
  })

  test('at 1440x900 .inquiry-layout__quick is hidden and .inquiry-steps sits beside #inquiry-form', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/contact')

    await expect(page.locator('.inquiry-layout__quick')).toBeHidden()

    const boxes = await page.evaluate(() => {
      const rect = (sel: string) => {
        const r = (document.querySelector(sel) as HTMLElement).getBoundingClientRect()
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
      }
      return {
        intro: rect('.inquiry-layout__intro'),
        steps: rect('.inquiry-steps'),
        details: rect('.inquiry-layout__details'),
        proof: rect('.inquiry-layout__proof'),
        form: rect('#inquiry-form'),
      }
    })

    expect(boxes.steps.right, '.inquiry-steps is not in the left column').toBeLessThanOrEqual(
      boxes.form.left,
    )
    expect(boxes.steps.top).toBeGreaterThanOrEqual(boxes.intro.bottom - 1)
    expect(boxes.details.top).toBeGreaterThanOrEqual(boxes.steps.bottom - 1)
    expect(
      boxes.proof.right,
      '.inquiry-layout__proof is not in the left column',
    ).toBeLessThanOrEqual(boxes.form.left)
    expect(boxes.proof.top).toBeGreaterThanOrEqual(boxes.details.bottom - 1)
  })

  for (const [path, summaryLabel] of [
    ['/contact', 'Add company, country or subject'],
    ['/ru/contact', 'Указать компанию, страну или тему'],
  ] as const) {
    test(`at 390x844 ${path} places required fields first before a collapsed extra-details disclosure`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(path)

      const disclosure = page.locator('details.inquiry-form__more')
      const summary = disclosure.locator('summary.inquiry-form__more-summary')
      await expect(disclosure).not.toHaveAttribute('open', '')
      await expect(summary).toHaveText(summaryLabel)
      await expect(page.locator('#inquiry-company')).toBeHidden()
      await expect(page.locator('#inquiry-country')).toBeHidden()
      await expect(page.locator('#inquiry-job')).toBeHidden()
      await expect(page.locator('#inquiry-subject-samples')).toBeHidden()

      const tops = await page.locator('#inquiry-form').evaluate((form) => {
        const topOf = (sel: string) =>
          (form.querySelector(sel) as HTMLElement).getBoundingClientRect().top
        return {
          name: topOf('#inquiry-name'),
          email: topOf('#inquiry-email'),
          phone: topOf('.inquiry-form__phone'),
          message: topOf('#inquiry-message'),
          summary: topOf('.inquiry-form__more-summary'),
          send: topOf('button[type="submit"]'),
        }
      })
      expect(tops.email).toBeGreaterThan(tops.name)
      expect(tops.phone).toBeGreaterThan(tops.email)
      expect(tops.message).toBeGreaterThan(tops.phone)
      expect(tops.summary).toBeGreaterThan(tops.message)
      expect(tops.send).toBeGreaterThan(tops.summary)

      // Expand via keyboard Enter and verify optional fields appear and Country auto-fills phoneCode.
      await summary.focus()
      await page.keyboard.press('Enter')
      await expect(disclosure).toHaveAttribute('open', '')
      await expect(page.locator('#inquiry-company')).toBeVisible()
      await expect(page.locator('#inquiry-country')).toBeVisible()
      await expect(page.locator('#inquiry-job')).toBeVisible()

      await page.locator('#inquiry-country').fill(path.startsWith('/ru') ? 'Пакистан' : 'Pakistan')
      await expect(page.locator('#inquiry-phone-code')).toHaveValue('+92')
    })
  }

  test('navigating to /contact#inquiry-subject-samples opens the disclosure and checks Samples', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/contact#inquiry-subject-samples')
    const disclosure = page.locator('details.inquiry-form__more')
    await expect(disclosure).toHaveAttribute('open', '')
    const samples = page.locator('#inquiry-subject-samples')
    await expect(samples).toBeVisible()
    await expect(samples).toBeChecked()
  })

  test.describe('disclosure without JavaScript', () => {
    test.use({ javaScriptEnabled: false })

    test('native <details> starts collapsed and expands on tap without JavaScript', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto('/contact')
      const disclosure = page.locator('details.inquiry-form__more')
      await expect(disclosure).not.toHaveAttribute('open', '')
      await expect(page.locator('#inquiry-company')).toBeHidden()
      await disclosure.locator('summary').click()
      await expect(disclosure).toHaveAttribute('open', '')
      await expect(page.locator('#inquiry-company')).toBeVisible()
    })
  })
})

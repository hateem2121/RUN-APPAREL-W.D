import { FAQ_TOPICS, faqVisibleAnswer } from '../src/lib/faqs'
import { GLOSSARY_TERMS } from '../src/lib/glossary'
import { expect, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * The FAQ and the glossary (PLAN.md D5, D6), held in a real browser: what would have to break for
 * a buyer — or an answer engine — to read something the page does not say.
 */

test.describe('the FAQ', () => {
  test('a topic page’s question data is the page, word for word', async ({ page }) => {
    const topic = FAQ_TOPICS[1]
    if (!topic) throw new Error('no FAQ topic')
    await page.goto(topic.path)
    const data = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((all) => all.map((script) => JSON.parse(script.textContent ?? '{}')))
    const faq = data.find((entry) => entry['@type'] === 'FAQPage')
    expect(faq, 'no FAQPage data on the page').toBeDefined()
    const pairs = (faq.mainEntity as { name: string; acceptedAnswer: { text: string } }[]).map(
      (question) => [question.name, question.acceptedAnswer.text],
    )
    expect(pairs).toEqual(topic.entries.map((entry) => [entry.question, faqVisibleAnswer(entry)]))
    // …and every one of those words is on the page, the detail included while it is closed.
    const text = (await page.locator('main').textContent()) ?? ''
    for (const entry of topic.entries) expect(text).toContain(entry.answer)
  })

  test('"More detail" opens in place, and an answer link lands on its question', async ({
    page,
  }) => {
    await page.goto('/faq/quality-and-certifications#grs')
    const entry = page.locator('#grs')
    await expect(entry).toBeInViewport()
    const more = entry.locator('details')
    await expect(more.locator('p')).toBeHidden()
    await more.locator('summary').click()
    await expect(more.locator('p')).toBeVisible()
  })

  test('the hub emits no question data: each answer has one home', async ({ page }) => {
    await page.goto('/faq')
    const types = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((all) => all.map((script) => JSON.parse(script.textContent ?? '{}')['@type']))
    expect(types).not.toContain('FAQPage')
    await expect(page.locator('.faq-most__row')).toHaveCount(5)
  })
})

test.describe('the glossary', () => {
  test('every term is in the page, and the filter narrows it', async ({ page }) => {
    await page.goto('/glossary')
    await expect(page.locator('[data-glossary-term]')).toHaveCount(GLOSSARY_TERMS.length)
    const box = page.getByLabel('Filter terms')
    await box.fill('sublimation')
    await expect(page.locator('#sublimation')).toBeVisible()
    await expect(page.locator('#gsm')).toBeHidden()
    await expect(page.locator('.glossary-filter__count')).toContainText(
      `of ${GLOSSARY_TERMS.length} terms`,
    )
    await box.fill('')
    await expect(page.locator('#gsm')).toBeVisible()
  })

  // Audit of 28 Nov 2026: at 390px the page jumped 0.063 (4 of 4 runs) the moment the filter box
  // arrived, 138px tall, above every term. The box is in the server's page now, held invisible until
  // its script runs, so nothing below it moves.
  test('nothing moves when the filter box arrives, at 390px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.addInitScript(() => {
      const w = window as unknown as { __cls: number }
      w.__cls = 0
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as unknown as {
          value: number
          hadRecentInput: boolean
        }[])
          if (!entry.hadRecentInput) w.__cls += entry.value
      }).observe({ type: 'layout-shift', buffered: true })
    })
    await page.goto('/glossary')
    await scriptsHaveRun(page)
    await expect(page.getByLabel('Filter terms')).toBeEditable()
    // Two frames after the box is usable, so a shift its arrival caused has been reported.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    )
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls)
    expect(cls, 'the page moved as the filter box arrived').toBeLessThan(0.01)
  })

  test('a letter jumps to its first term', async ({ page }) => {
    await page.goto('/glossary')
    // A letter jumps to its first term in PAGE order, category by category (GlossaryPage.tsx
    // `firstOf`), not A–Z: "Dope dyeing" (Fibers) comes before DTF (Printing and decoration) since
    // the seven terms of 2026-11-06 — and before "Digital Product Passport" (Standards and audits).
    await page.locator('.glossary-letters a', { hasText: /^D$/ }).click()
    await expect(page).toHaveURL(/#dope-dyeing$/)
    await expect(page.locator('#dope-dyeing')).toBeInViewport()
  })

  for (const path of ['/glossary', '/ru/glossary'] as const) {
    for (const viewport of [
      { width: 1280, height: 800, sticky: true },
      { width: 390, height: 844, sticky: false },
    ] as const) {
      test(`${path} at ${viewport.width}x${viewport.height}: notch never covers letter links and Tab/Shift+Tab keep focused links visible`, async ({
        page,
        browserName,
      }) => {
        // Safari tabs to links only with Option held (its default setting).
        const forwardTab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
        const reverseTab = browserName === 'webkit' ? 'Shift+Alt+Tab' : 'Shift+Tab'

        await page.setViewportSize({ width: viewport.width, height: viewport.height })
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await page.goto(path)
        await scriptsHaveRun(page)

        // Check sticky vs normal-flow positioning and verify .notch-shell never covers .glossary-letters a.
        const initialCheck = await page.evaluate(() => {
          const letters = document.querySelector('.glossary-letters')
          const notch = document.querySelector('.notch-shell')
          if (!letters || !notch) return null
          const notchBottom = notch.getBoundingClientRect().bottom
          const links = Array.from(letters.querySelectorAll('a'))
          const covered = links
            .filter((link) => link.getBoundingClientRect().top < notchBottom - 1)
            .map((link) => (link.textContent ?? '').trim())
          return {
            position: getComputedStyle(letters).position,
            linkCount: links.length,
            covered,
          }
        })
        expect(initialCheck).not.toBeNull()
        expect(initialCheck?.position).toBe(viewport.sticky ? 'sticky' : 'static')
        expect(initialCheck?.linkCount ?? 0).toBeGreaterThan(5)
        expect(initialCheck?.covered, '.notch-shell covered letter links at top').toEqual([])

        // Scroll into the terms so a sticky bar engages, then re-verify .notch-shell clearance.
        await page.evaluate(() => window.scrollTo(0, 700))
        const scrolledCheck = await page.evaluate(() => {
          const letters = document.querySelector('.glossary-letters')
          const notch = document.querySelector('.notch-shell')
          if (!letters || !notch) return null
          const notchBottom = notch.getBoundingClientRect().bottom
          const lettersRect = letters.getBoundingClientRect()
          const links = Array.from(letters.querySelectorAll('a'))
          const covered = links
            .filter((link) => link.getBoundingClientRect().top < notchBottom - 1)
            .map((link) => (link.textContent ?? '').trim())
          return {
            lettersTop: lettersRect.top,
            notchBottom,
            covered,
          }
        })
        expect(scrolledCheck).not.toBeNull()
        if (viewport.sticky) {
          expect(
            scrolledCheck?.covered,
            '.notch-shell covered sticky letter links after scrolling',
          ).toEqual([])
        }

        // Scroll back to top and walk forward from the first letter link into the glossary terms,
        // then reverse-tab back up through the terms and letter bar (WCAG 2.2 SC 2.4.11).
        await page.evaluate(() => window.scrollTo(0, 0))
        const firstLetter = page.locator('.glossary-letters a').first()
        await firstLetter.focus()

        const checkActiveElement = () =>
          page.evaluate(
            () =>
              // WebKit moves `document.activeElement` before committing its focus-reveal scroll
              // on the next paint frame; under load (`--workers=3` in CI), measuring on the same
              // tick read `top=-137/-252` while 1 rAF later the same link sat at `top=396/398`.
              new Promise<{
                skipped: boolean
                inLetters?: boolean
                inTerm?: boolean
                hiddenByNotch?: boolean
                hiddenByLetters?: boolean
                coveredByNotchInLetters?: boolean
                label?: string
              } | null>((resolve) =>
                requestAnimationFrame(() =>
                  requestAnimationFrame(() => {
                    const el = document.activeElement
                    const notch = document.querySelector('.notch-shell')
                    const letters = document.querySelector('.glossary-letters')
                    if (!el || el === document.body || !notch || !letters) {
                      resolve(null)
                      return
                    }
                    if (notch.contains(el)) {
                      resolve({ skipped: true })
                      return
                    }
                    const rect = el.getBoundingClientRect()
                    const notchRect = notch.getBoundingClientRect()
                    const lettersRect = letters.getBoundingClientRect()
                    const lettersSticky = getComputedStyle(letters).position === 'sticky'
                    const inLetters = letters.contains(el)
                    const inTerm = !!el.closest('.glossary-term')
                    const hiddenByNotch = rect.bottom <= notchRect.bottom + 1
                    const hiddenByLetters =
                      lettersSticky && !inLetters && rect.bottom <= lettersRect.bottom + 1
                    const coveredByNotchInLetters = inLetters && rect.top < notchRect.bottom - 1
                    resolve({
                      skipped: false,
                      inLetters,
                      inTerm,
                      hiddenByNotch,
                      hiddenByLetters,
                      coveredByNotchInLetters,
                      label: `${el.tagName} ${(el.textContent ?? '').trim().slice(0, 30)} (top=${Math.round(rect.top)}, bottom=${Math.round(rect.bottom)}, notchBottom=${Math.round(notchRect.bottom)}, lettersBottom=${Math.round(lettersRect.bottom)})`,
                    })
                  }),
                ),
              ),
          )

        const forwardObscured: string[] = []
        let forwardTermStops = 0
        for (let step = 0; step < 50 && forwardTermStops < 12; step += 1) {
          await page.keyboard.press(forwardTab)
          const state = await checkActiveElement()
          if (!state || state.skipped) continue
          if (state.inTerm) forwardTermStops += 1
          if (state.hiddenByNotch || state.hiddenByLetters || state.coveredByNotchInLetters) {
            forwardObscured.push(`forward#${step}: ${state.label}`)
          }
        }
        expect(forwardTermStops, 'forward tab never reached glossary term links').toBeGreaterThan(5)
        expect(forwardObscured, 'focused link obscured during forward tabbing').toEqual([])

        const reverseObscured: string[] = []
        let reverseTermStops = 0
        let reverseLetterStops = 0
        for (let step = 0; step < 50 && reverseLetterStops < 3; step += 1) {
          await page.keyboard.press(reverseTab)
          const state = await checkActiveElement()
          if (!state || state.skipped) continue
          if (state.inTerm) reverseTermStops += 1
          if (state.inLetters) reverseLetterStops += 1
          if (state.hiddenByNotch || state.hiddenByLetters || state.coveredByNotchInLetters) {
            reverseObscured.push(`reverse#${step}: ${state.label}`)
          }
        }
        expect(reverseTermStops, 'reverse tab never visited glossary term links').toBeGreaterThan(3)
        expect(reverseLetterStops, 'reverse tab never returned to letter links').toBeGreaterThan(0)
        expect(reverseObscured, 'focused link obscured during reverse tabbing').toEqual([])
      })
    }
  }
})

test.describe('with scripting off', () => {
  test.use({ javaScriptEnabled: false })

  test('the glossary shows every term, and no filter box that could do nothing', async ({
    page,
  }) => {
    await page.goto('/glossary')
    await expect(page.locator('[data-glossary-term]')).toHaveCount(GLOSSARY_TERMS.length)
    // In the page's markup since 28 Nov 2026 (it holds its room), but nobody can see, reach or hear
    // it: `@media (scripting: none)` takes it out, and it is inert until its script runs.
    await expect(page.locator('.glossary-filter')).toBeHidden()
    await expect(page.getByRole('searchbox')).toHaveCount(0)
  })
})

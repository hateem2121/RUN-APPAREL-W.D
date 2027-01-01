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

  // D75 (31 Dec 2026): the answer stood under its question, beside a second list of the same questions.
  for (const path of ['/faq/orders-and-samples', '/ru/faq/orders-and-samples'] as const) {
    test(`${path}: an answer stands beside its question on a computer, under it on a phone`, async ({
      page,
    }) => {
      const places = () =>
        page.locator('.faq-entry').evaluateAll((all) =>
          all.map((entry) => {
            const question = entry.querySelector('.faq-entry__question')?.getBoundingClientRect()
            const answer = entry.querySelector('.faq-entry__answer')?.getBoundingClientRect()
            if (!question || !answer) return 'missing'
            if (answer.left >= question.right && Math.abs(answer.top - question.top) < 8)
              return 'beside'
            return answer.top >= question.bottom ? 'under' : 'overlapping'
          }),
        )
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(path)
      expect(new Set(await places())).toEqual(new Set(['beside']))
      await page.setViewportSize({ width: 390, height: 844 })
      expect(new Set(await places())).toEqual(new Set(['under']))
      // The index is folded, and still leads to every question.
      const index = page.locator('.faq-layout__index')
      await expect(index.locator('a').first()).toBeHidden()
      await index.locator('summary').click()
      await index.locator('a').last().click()
      await expect(page.locator('.faq-entry').last()).toBeInViewport()
    })
  }

  test('a printed topic page shows every detail', async ({ page }) => {
    await page.goto('/faq/quality-and-certifications')
    await page.emulateMedia({ media: 'print' })
    const heights = await page
      .locator('.faq-entry__more p')
      .evaluateAll((all) => all.map((detail) => detail.getBoundingClientRect().height))
    expect(heights.length).toBeGreaterThan(0)
    expect(Math.min(...heights)).toBeGreaterThan(10)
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

  // D75 (31 Dec 2026). A pictured term is a grid, and a `display` of ours beats the browser's own
  // `[hidden]`: without its guard the filter would leave every pictured term on the page.
  test('four terms stand in a row at 1440px, pictures square, and the filter hides a pictured one', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/glossary')
    await scriptsHaveRun(page)
    const tops = await page
      .locator('[data-glossary-group]')
      .first()
      .locator('[data-glossary-term]')
      .evaluateAll((all) => all.map((term) => Math.round(term.getBoundingClientRect().top)))
    expect(tops.filter((top) => top === tops[0])).toHaveLength(4)
    const picture = page.locator('#interlock img')
    await picture.scrollIntoViewIfNeeded()
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(320)
    const box = await picture.boundingBox()
    expect(box?.width).toBeCloseTo(box?.height ?? 0, 0)
    await page.getByLabel('Filter terms').fill('minimum order')
    await expect(page.locator('#moq')).toBeVisible()
    await expect(page.locator('#interlock')).toBeHidden()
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

  test('filtering /glossary retargets active letter links and disables unmatched letters', async ({
    page,
    browserName,
  }) => {
    const forwardTab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
    await page.goto('/glossary')
    await scriptsHaveRun(page)

    const box = page.getByLabel('Filter terms')
    const letterC = page.locator('.glossary-letters__row [data-glossary-letter-link="C"]')
    const letterA = page.locator('.glossary-letters__row [data-glossary-letter-link="A"]')
    const allLetterLinks = page.locator('.glossary-letters__row [data-glossary-letter-link]')
    const activeLetterLinks = page.locator('.glossary-letters__row a[href]')

    const initialCount = await allLetterLinks.count()
    expect(initialCount).toBeGreaterThan(10)
    await expect(letterC).toHaveAttribute('href', '#cotton')
    await expect(letterA).toHaveAttribute('href', /^#.+/)

    // Filter for "sewing": C must retarget from hidden #cotton to visible #cut-and-sew,
    // and every active letter link must point to a visible matching term. ("GSM" until 31 Dec 2026: it
    // found terms by a guide's title linked under each, and that link is at the group's head now, D75.)
    await box.fill('sewing')
    await expect(letterC).toHaveAttribute('href', '#cut-and-sew')
    await expect(letterC).not.toHaveAttribute('aria-hidden', 'true')
    await expect(letterA).not.toHaveAttribute('href')
    await expect(letterA).toHaveAttribute('aria-hidden', 'true')

    const sewingTargets = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLAnchorElement>('.glossary-letters__row a[href]'),
      ).map((link) => {
        const id = (link.getAttribute('href') ?? '').slice(1)
        const target = id ? document.getElementById(id) : null
        return {
          letter: link.dataset.glossaryLetterLink ?? '',
          id,
          visible: Boolean(target && !target.hidden),
        }
      }),
    )
    expect(sewingTargets.length).toBeGreaterThan(0)
    expect(sewingTargets.length).toBeLessThan(initialCount)
    for (const entry of sewingTargets) {
      expect(entry.visible, `letter ${entry.letter} pointed to hidden #${entry.id}`).toBe(true)
    }

    // Tabbing from the first active letter link must skip disabled letters (like A).
    await activeLetterLinks.first().focus()
    const tabbedLetters: string[] = []
    for (let step = 0; step < sewingTargets.length; step += 1) {
      const current = await page.evaluate(() => {
        const el = document.activeElement
        return el instanceof HTMLElement ? (el.dataset.glossaryLetterLink ?? null) : null
      })
      if (current) tabbedLetters.push(current)
      await page.keyboard.press(forwardTab)
    }
    expect(tabbedLetters).not.toContain('A')
    expect(tabbedLetters).toContain('C')

    // Clicking retargeted C jumps to #cut-and-sew.
    await letterC.click()
    await expect(page).toHaveURL(/#cut-and-sew$/)
    await expect(page.locator('#cut-and-sew')).toBeInViewport()

    // Zero-match query disables every letter link.
    await box.fill('zzzznonexistent')
    await expect(activeLetterLinks).toHaveCount(0)
    const hiddenCount = await page
      .locator('.glossary-letters__row [data-glossary-letter-link][aria-hidden="true"]')
      .count()
    expect(hiddenCount).toBe(initialCount)

    // Clearing the input restores all letter links and their original targets.
    await box.fill('')
    await expect(activeLetterLinks).toHaveCount(initialCount)
    await expect(letterC).toHaveAttribute('href', '#cotton')
    await expect(letterA).toHaveAttribute('href', /^#.+/)
    await expect(letterA).not.toHaveAttribute('aria-hidden', 'true')
  })

  for (const [path, words, clear] of [
    ['/glossary', 'No terms match this search.', 'Clear search'],
    ['/ru/glossary', 'По этому запросу термины не найдены.', 'Очистить поиск'],
  ] as const) {
    test(`${path}: a search with no match says so, and one press brings every term back`, async ({
      page,
    }) => {
      await page.goto(path)
      const search = page.locator('.glossary-filter__input')
      await expect(search).toBeEnabled()
      const total = await page.locator('[data-glossary-term]').count()
      await search.fill('zzzz')
      await expect(page.getByText(words)).toBeVisible()
      await page.getByRole('button', { name: clear }).click()
      await expect(page.locator('[data-glossary-term]:visible')).toHaveCount(total)
      await expect(search).toBeFocused()
      await expect(page.getByText(words)).toHaveCount(0)
    })
  }

  test('/ru/glossary finds a word typed with «е» for «ё», and one typed with two spaces', async ({
    page,
  }) => {
    await page.goto('/ru/glossary')
    await scriptsHaveRun(page)
    const search = page.locator('.glossary-filter__input')
    const shown = page.locator('[data-glossary-term]:visible')
    await search.fill('термобельё')
    await expect.poll(() => shown.count()).toBeGreaterThan(0)
    const found = await shown.count()
    for (const typed of ['термобелье', ' Термобелье  ']) {
      await search.fill('')
      await search.fill(typed)
      await expect(shown).toHaveCount(found)
    }
  })

  test('filtering /ru/glossary syncs Cyrillic letter links with visible matches', async ({
    page,
  }) => {
    await page.goto('/ru/glossary')
    await scriptsHaveRun(page)

    const box = page.getByLabel('Найти термин')
    const letterS = page.locator('.glossary-letters__row [data-glossary-letter-link="С"]')
    const letterK = page.locator('.glossary-letters__row [data-glossary-letter-link="К"]')
    const allLetterLinks = page.locator('.glossary-letters__row [data-glossary-letter-link]')
    const activeLetterLinks = page.locator('.glossary-letters__row a[href]')

    const initialCount = await allLetterLinks.count()
    expect(initialCount).toBeGreaterThan(10)
    await expect(letterS).toHaveAttribute('href', '#mesh')
    await expect(letterK).toHaveAttribute('href', /^#.+/)

    // Filter with a Cyrillic query: С retargets from hidden #mesh to visible #sublimation,
    // unmatched letters lose href and gain aria-hidden="true".
    await box.fill('печать')
    await expect(letterS).toHaveAttribute('href', '#sublimation')
    await expect(letterS).not.toHaveAttribute('aria-hidden', 'true')
    await expect(letterK).not.toHaveAttribute('href')
    await expect(letterK).toHaveAttribute('aria-hidden', 'true')

    const ruTargets = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLAnchorElement>('.glossary-letters__row a[href]'),
      ).map((link) => {
        const id = (link.getAttribute('href') ?? '').slice(1)
        const target = id ? document.getElementById(id) : null
        return {
          letter: link.dataset.glossaryLetterLink ?? '',
          id,
          visible: Boolean(target && !target.hidden),
        }
      }),
    )
    expect(ruTargets.length).toBeGreaterThan(0)
    expect(ruTargets.length).toBeLessThan(initialCount)
    for (const entry of ruTargets) {
      expect(entry.visible, `letter ${entry.letter} pointed to hidden #${entry.id}`).toBe(true)
    }

    // Zero-match query disables all letter links.
    await box.fill('яяянесуществующий')
    await expect(activeLetterLinks).toHaveCount(0)

    // Clearing the input restores every Cyrillic letter link.
    await box.fill('')
    await expect(activeLetterLinks).toHaveCount(initialCount)
    await expect(letterS).toHaveAttribute('href', '#mesh')
    await expect(letterK).toHaveAttribute('href', /^#.+/)
    await expect(letterK).not.toHaveAttribute('aria-hidden', 'true')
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
        await page.evaluate(() => document.fonts.ready)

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
          page.evaluate(async () => {
            // WebKit can resolve keyboard.press one frame before committing the focus-triggered
            // scroll (measured on /ru/glossary at 1280x800: activeElement read at scrollY=1064
            // with top=-24, bottom=20 before WebKit committed scrollY=844 -> top=196, bottom=240).
            await new Promise<void>((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
            )
            const el = document.activeElement
            const notch = document.querySelector('.notch-shell')
            const letters = document.querySelector('.glossary-letters')
            if (!el || el === document.body || !notch || !letters) return null
            if (notch.contains(el)) return { skipped: true }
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
            return {
              skipped: false,
              inLetters,
              inTerm,
              hiddenByNotch,
              hiddenByLetters,
              coveredByNotchInLetters,
              label: `${el.tagName} ${(el.textContent ?? '').trim().slice(0, 30)} (top=${Math.round(rect.top)}, bottom=${Math.round(rect.bottom)}, notchBottom=${Math.round(notchRect.bottom)}, lettersBottom=${Math.round(lettersRect.bottom)})`,
            }
          })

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

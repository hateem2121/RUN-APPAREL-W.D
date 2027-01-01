import { afterCurtain } from './curtain'
import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

const MOBILE_390 = { width: 390, height: 844 }
const MOBILE_320 = { width: 320, height: 640 }
const DESKTOP = { width: 1280, height: 800 }

const bar = (page: Page) => page.locator('aside.site-action-bar')

async function readContactClickEvents(page: Page) {
  return page.evaluate(() =>
    ((window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [])
      .map((entry) => Array.from(entry))
      .filter((args) => args[0] === 'event' && args[1] === 'contact_click')
      .map((args) => ({ name: String(args[1]), params: args[2] as Record<string, unknown> })),
  )
}

test.describe('Mobile sticky contact bar', () => {
  for (const [path, expectedContactHref] of [
    ['/', '/contact#inquiry'],
    ['/products', '/contact#inquiry'],
    ['/custom-activewear-manufacturer', '/contact#inquiry-family-sportswear'],
    ['/guides/tech-pack-template', '/contact#inquiry'],
  ] as const) {
    test(`${path}: renders >=44px WhatsApp us and Start a conversation at 390x844 and zero overflow at 320px`, async ({
      page,
    }) => {
      await page.setViewportSize(MOBILE_390)
      await page.goto(path)
      await scriptsHaveRun(page)

      const aside = bar(page)
      await expect(aside).toHaveAttribute('aria-label', 'Contact')

      const whatsapp = aside.locator('a', { hasText: 'WhatsApp us' })
      const contact = aside.locator('a', { hasText: 'Start a conversation' })
      await expect(whatsapp).toHaveAttribute('href', /^https:\/\/wa\.me\/923361777313\?text=/)
      await expect(contact).toHaveAttribute('href', expectedContactHref)

      // Measure computed heights at 390x844 (both controls must meet the 44px touch floor).
      const heights = await aside.evaluate((el) =>
        [...el.querySelectorAll('a')].map((a) => a.getBoundingClientRect().height),
      )
      expect(heights.length).toBe(2)
      for (const h of heights) {
        expect(h, `bar button height on ${path}`).toBeGreaterThanOrEqual(44)
      }

      // Check zero horizontal overflow at 320px.
      await page.setViewportSize(MOBILE_320)
      const overflow = await page.evaluate(() => {
        const asideEl = document.querySelector('aside.site-action-bar')
        const links = asideEl ? [...asideEl.querySelectorAll('a')] : []
        return {
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
          maxRight: Math.max(...links.map((a) => a.getBoundingClientRect().right)),
          minHeight: Math.min(...links.map((a) => a.getBoundingClientRect().height)),
        }
      })
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth)
      expect(overflow.maxRight).toBeLessThanOrEqual(320.5)
      expect(overflow.minHeight).toBeGreaterThanOrEqual(44)
    })
  }

  test('is hidden on desktop viewports (>= 900px)', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await page.goto('/products')
    await scriptsHaveRun(page)
    await expect(bar(page)).toBeHidden()
  })

  for (const contactPath of ['/contact', '/ru/contact']) {
    test(`${contactPath}: carries data-tucked and excludes links from keyboard tab order`, async ({
      page,
    }) => {
      await page.setViewportSize(MOBILE_390)
      await page.goto(contactPath)
      await scriptsHaveRun(page)

      const aside = bar(page)
      await expect(aside).toHaveAttribute('data-tucked', '')
      const state = await aside.evaluate((el) => ({
        visibility: getComputedStyle(el).visibility,
        pointerEvents: getComputedStyle(el).pointerEvents,
        tabIndices: [...el.querySelectorAll('a')].map((a) => a.getAttribute('tabindex')),
      }))
      expect(state.visibility).toBe('hidden')
      expect(state.pointerEvents).toBe('none')
      expect(state.tabIndices).toEqual(['-1', '-1'])
    })
  }

  test('/products: visible while browsing and tucks when SiteFooter enters view', async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE_390)
    await page.goto('/products')
    await scriptsHaveRun(page)

    // Scroll past the /products hero CTA so the sticky bar appears while browsing the catalogue.
    const aside = bar(page)
    await page.evaluate(() => window.scrollTo(0, 700))
    await expect(aside).not.toHaveAttribute('data-tucked', '')
    await expect(aside).toBeVisible()

    // Scroll to footer: bar must tuck and leave tab order.
    await page.locator('.site-footer').scrollIntoViewIfNeeded()
    await expect(aside).toHaveAttribute('data-tucked', '')
    await expect(aside.locator('a').first()).toHaveAttribute('tabindex', '-1')

    // Scroll back into the catalogue: bar returns.
    await page.evaluate(() => window.scrollTo(0, 700))
    await expect(aside).not.toHaveAttribute('data-tucked', '')
    await expect(aside).toBeVisible()
  })

  test('tucks while ConsentBanner is open and returns after closing', async ({ page }) => {
    // Lift navigator.webdriver so ConsentBanner opens as it does for a real visitor.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false })
    })
    await page.setViewportSize(MOBILE_390)
    await page.goto('/products')
    await scriptsHaveRun(page)
    await page.evaluate(() => window.scrollTo(0, 700))
    await afterCurtain(page)

    const consent = page.locator('.consent')
    await expect(consent).toBeVisible()
    const aside = bar(page)
    await expect(aside).toHaveAttribute('data-tucked', '')
    await expect(aside.locator('a').first()).toHaveAttribute('tabindex', '-1')

    await consent.getByRole('button', { name: 'Decline' }).click()
    await expect(consent).toBeHidden()
    await expect(aside).not.toHaveAttribute('data-tucked', '')
    await expect(aside).toBeVisible()
  })

  test('tucks while full-bleed stages (.about-hero and .order-stages) are on screen', async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE_390)
    await page.goto('/about')
    await scriptsHaveRun(page)
    await expect(bar(page)).toHaveAttribute('data-tucked', '')

    await page.goto('/')
    await scriptsHaveRun(page)
    await page.locator('.order-stages').scrollIntoViewIfNeeded()
    await expect(bar(page)).toHaveAttribute('data-tucked', '')
  })
})

test.describe('Contact CTA routing and in-page WhatsApp actions', () => {
  // Buyer pages and commercial buyer guides carry an allowlisted `#inquiry-family-<slug>` hash to
  // pre-select the category (`inquiry.spec.ts`); pages without a family slug route straight to
  // `/contact#inquiry`.
  for (const [path, expectedHref] of [
    ['/', '/contact#inquiry'],
    ['/products', '/contact#inquiry'],
    ['/guides/tech-pack-template', '/contact#inquiry-family-sportswear'],
  ] as const) {
    test(`${path}: primary CTA navigates to ${expectedHref} landing on the inquiry form`, async ({
      page,
    }) => {
      await page.setViewportSize(MOBILE_390)
      await page.goto(path)
      await scriptsHaveRun(page)

      const cta = page.locator(`main a.btn--primary[href="${expectedHref}"]`).first()
      await expect(cta).toHaveAttribute('href', expectedHref)
      await cta.scrollIntoViewIfNeeded()
      await cta.click()
      await expect(page).toHaveURL((url) => `${url.pathname}${url.hash}` === expectedHref, {
        timeout: 10_000,
      })
      await scriptsHaveRun(page)

      const inquirySection = page.locator('section#inquiry')
      await expect(inquirySection).toBeVisible()
      await expect(
        inquirySection.locator('.inquiry-layout__intro a.btn--ghost[href^="https://wa.me/"]'),
      ).toBeVisible()
    })
  }

  test('/products has a closing SiteClosing band with Start a conversation and WhatsApp us', async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE_390)
    await page.goto('/products')
    await scriptsHaveRun(page)

    const closing = page.locator('main .section-head').last()
    await expect(closing.locator('a.btn--primary[href="/contact#inquiry"]')).toHaveText(
      'Start a conversation',
    )
    await expect(closing.locator('a.btn--ghost[href^="https://wa.me/"]')).toHaveText(
      'WhatsApp us (opens in a new tab)',
    )
  })

  test('/contact #inquiry intro and /guides/tech-pack-template form include ghost WhatsApp us links', async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE_390)
    await page.goto('/contact')
    await scriptsHaveRun(page)
    await expect(
      page.locator('#inquiry .inquiry-layout__intro a.btn--ghost[href^="https://wa.me/"]'),
    ).toHaveText(/^WhatsApp us/)

    await page.goto('/guides/tech-pack-template')
    await scriptsHaveRun(page)
    await expect(
      page.locator('.template-form .site-actions a.btn--ghost[href^="https://wa.me/"]'),
    ).toHaveText('WhatsApp us (opens in a new tab)')
  })
})

test.describe('WhatsApp contact_click consent gating', () => {
  test('fires contact_click with method="whatsapp" only after consent is accepted', async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE_390)
    await page.goto('/products')
    await scriptsHaveRun(page)
    // Scroll past the /products hero CTA so the sticky bar is visible and interactive.
    await page.evaluate(() => window.scrollTo(0, 700))
    await expect(bar(page)).not.toHaveAttribute('data-tucked', '')

    // Prevent external navigation while letting capture-phase watchContactClicks run.
    await page.evaluate(() => {
      document.addEventListener(
        'click',
        (event) => {
          const anchor = (event.target as Element | null)?.closest('a[href^="https://wa.me/"]')
          if (anchor) event.preventDefault()
        },
        false,
      )
    })

    // Before consent: nothing fired.
    await bar(page).locator('a', { hasText: 'WhatsApp us' }).click()
    expect(await readContactClickEvents(page)).toEqual([])

    // After consent: contact_click with method: "whatsapp" and place: "mobile-bar" fires.
    await page.evaluate(() => {
      ;(window as unknown as { runTrackersStarted: boolean }).runTrackersStarted = true
    })
    await bar(page).locator('a', { hasText: 'WhatsApp us' }).click()
    expect(await readContactClickEvents(page)).toEqual([
      { name: 'contact_click', params: { method: 'whatsapp', place: 'mobile-bar' } },
    ])
  })
})

const tabKey = (browserName: string) => (browserName === 'webkit' ? 'Alt+Tab' : 'Tab')

test.describe('Mobile contact bar focus clearance (WCAG 2.2 SC 2.4.11 & 2.4.7)', () => {
  test.use({ reducedMotion: 'reduce' })

  // /faq since 23 Dec 2026: in Safari's engine the bar came back over "See products in 3D" and stayed.
  for (const path of ['/guides', '/ru/guides', '/faq', '/ru/faq']) {
    test(`${path}: Tab sweep at 390x844 never obscures focused links behind .site-action-bar`, async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize(MOBILE_390)
      await page.goto(path)
      await scriptsHaveRun(page)

      const aside = bar(page)
      await expect(aside).toBeVisible()
      await expect(aside).not.toHaveAttribute('data-tucked', '')

      const scrollPaddingEnd = await page.evaluate(
        () => getComputedStyle(document.documentElement).scrollPaddingBlockEnd,
      )
      expect(
        scrollPaddingEnd,
        `scroll-padding-block-end must be set on ${path} when bar is untucked`,
      ).not.toBe('auto')
      expect(Number.parseFloat(scrollPaddingEnd)).toBeGreaterThanOrEqual(72)

      const obscured: string[] = []
      let mainStops = 0

      for (let stop = 0; stop < 45; stop += 1) {
        await page.keyboard.press(tabKey(browserName))
        const read = () =>
          page.evaluate(() => {
            const el = document.activeElement
            const barEl = document.querySelector('aside.site-action-bar')
            if (!(el instanceof HTMLElement) || !barEl || el === document.body) {
              return { inMain: false, obscured: null }
            }
            const inMain = Boolean(el.closest('main'))
            if (barEl.contains(el)) return { inMain, obscured: null }
            const style = getComputedStyle(barEl)
            if (style.display === 'none' || style.visibility === 'hidden') {
              return { inMain, obscured: null }
            }
            const barRect = barEl.getBoundingClientRect()
            if (barRect.height <= 0) return { inMain, obscured: null }
            const elRect = el.getBoundingClientRect()
            if (elRect.height <= 0 || elRect.height > barRect.top) {
              return { inMain, obscured: null }
            }
            const overlapsBar = elRect.bottom > barRect.top + 1 && elRect.top < barRect.bottom
            if (!overlapsBar) return { inMain, obscured: null }
            const label = el.textContent?.trim().slice(0, 40) ?? ''
            return {
              inMain,
              obscured: `${el.tagName.toLowerCase()} "${label}" (bottom=${Math.round(elRect.bottom)} > bar.top=${Math.round(barRect.top)})`,
            }
          })
        // ⚠️ THE SETTLED FRAME, NOT THE ONE BETWEEN. Focus moved while the bar was tucked lands at the
        // screen's foot; the bar comes back a frame later and lifts it (attachMobileBarFocusClearance).
        // Read at once, WebKit caught that frame in 20 of 40 local runs (PR #907, 16 Dec 2026); a link
        // still covered after 500ms is the failure this test is for.
        let check = await read()
        for (let wait = 0; check.obscured && wait < 10; wait += 1) {
          await page.waitForTimeout(50)
          check = await read()
        }
        if (check.inMain) mainStops += 1
        if (check.obscured) obscured.push(check.obscured)
      }

      expect(
        mainStops,
        `Tab sweep on ${path} must reach interactive controls in <main>`,
      ).toBeGreaterThan(0)
      expect(obscured, `focused controls obscured by .site-action-bar on ${path}`).toEqual([])
    })
  }

  /*
   * The bar steps aside while the page's own button is on screen, and comes back when that button
   * scrolls off, over whatever is at the foot. The window is cut to the height that puts both there.
   */
  for (const [when, waited] of [
    ['just now', 0],
    ['a while ago', 800],
  ] as const) {
    test(`an FAQ topic: the bar comes back over a link focused ${when}`, async ({ page }) => {
      await page.setViewportSize(MOBILE_390)
      // A topic page since 31 Dec 2026: the hub ends on its buttons, with no link under them (D75).
      await page.goto('/faq/orders-and-samples')
      await scriptsHaveRun(page)
      const link = page.locator('main .faq-more a').last()
      const button = page.locator('main .site-actions .btn--primary').last()
      const place = async () => ({
        link: (await link.boundingBox()) ?? { y: 0, height: 0 },
        button: (await button.boundingBox()) ?? { y: 0, height: 0 },
      })
      const at = await place()
      const height = Math.ceil(at.link.y + at.link.height - at.button.y) + 2
      expect(height, 'the button is above the link, within one tall phone').toBeGreaterThan(500)
      await page.setViewportSize({ width: 390, height })
      await page.evaluate((top) => window.scrollTo(0, top), Math.floor(at.button.y))
      await expect(bar(page)).toHaveAttribute('data-tucked', '')

      await link.evaluate((el: HTMLElement) => el.focus({ preventScroll: true }))
      await page.waitForTimeout(waited)
      const before = await page.evaluate(() => window.scrollY)
      await page.evaluate(() => window.scrollBy(0, 12))
      await expect(bar(page)).not.toHaveAttribute('data-tucked', '')
      await page.waitForTimeout(300)
      const moved = (await page.evaluate(() => window.scrollY)) - before
      const box = (await link.boundingBox()) ?? { y: 0, height: 0 }
      const top = (await bar(page).boundingBox())?.y ?? 0
      if (waited === 0) expect(box.y + box.height, 'still behind the bar').toBeLessThanOrEqual(top)
      else expect(moved, 'the page was pulled from under someone scrolling').toBe(12)
    })
  }

  test('/guides: focusing inside .site-action-bar keeps it visible and focusable when data-tucked toggles', async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE_390)
    await page.goto('/guides')
    await scriptsHaveRun(page)

    const aside = bar(page)
    const whatsapp = aside.locator('a').first()
    await expect(aside).toBeVisible()
    await whatsapp.focus()
    await expect(whatsapp).toBeFocused()

    // Scroll footer into view so MobileContactBar sets data-tucked="" while focus is inside the bar.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await expect(aside).toHaveAttribute('data-tucked', '')

    // While focus remains inside the bar, it stays visible and its links remain focusable.
    const whileFocused = await aside.evaluate((el) => ({
      visibility: getComputedStyle(el).visibility,
      opacity: Number(getComputedStyle(el).opacity),
      tabIndices: [...el.querySelectorAll('a')].map((a) => a.getAttribute('tabindex')),
    }))
    expect(whileFocused.visibility).toBe('visible')
    expect(whileFocused.opacity).toBeGreaterThan(0.9)
    expect(whileFocused.tabIndices).toEqual([null, null])

    // Once focus leaves the bar, it tucks away and removes its links from tab order.
    await page.locator('.site-footer a').first().focus()
    await expect(whatsapp).toHaveAttribute('tabindex', '-1')
    await expect(aside).toHaveCSS('visibility', 'hidden')
    const afterBlurTabIndices = await aside.evaluate((el) =>
      [...el.querySelectorAll('a')].map((a) => a.getAttribute('tabindex')),
    )
    expect(afterBlurTabIndices).toEqual(['-1', '-1'])
  })

  for (const viewport of [
    { width: 390, height: 500 },
    { width: 844, height: 390 },
  ]) {
    test(`/guides: hides .site-action-bar and clears scroll-padding-block-end at ${viewport.width}x${viewport.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await page.goto('/guides')
      await scriptsHaveRun(page)

      const state = await page.evaluate(() => {
        const barEl = document.querySelector('aside.site-action-bar')
        return {
          display: barEl ? getComputedStyle(barEl).display : null,
          scrollPaddingEnd: getComputedStyle(document.documentElement).scrollPaddingBlockEnd,
        }
      })
      expect(state.display).toBe('none')
      expect(state.scrollPaddingEnd).toBe('auto')
    })
  }
})

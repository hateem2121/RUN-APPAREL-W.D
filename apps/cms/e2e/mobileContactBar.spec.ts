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
  for (const path of [
    '/',
    '/products',
    '/custom-activewear-manufacturer',
    '/guides/tech-pack-template',
  ]) {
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
      await expect(contact).toHaveAttribute('href', '/contact')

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

  test('tucks while full-bleed sticky stages (.about-hero and .order-stages) are on screen', async ({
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
  // Buyer pages carry an allowlisted `#inquiry-family-<slug>` hash to pre-select the category
  // (`inquiry.spec.ts`); pages without a family slug route straight to `/contact`.
  for (const path of ['/', '/products', '/guides/tech-pack-template']) {
    test(`${path}: primary CTA navigates to /contact showing hero Email us and WhatsApp us above the fold`, async ({
      page,
    }) => {
      await page.setViewportSize(MOBILE_390)
      await page.goto(path)
      await scriptsHaveRun(page)

      const cta = page.locator('main a.btn--primary[href="/contact"]').first()
      await expect(cta).toHaveAttribute('href', '/contact')
      await cta.scrollIntoViewIfNeeded()
      await cta.click()
      await expect(page).toHaveURL(/\/contact$/, { timeout: 10_000 })
      await scriptsHaveRun(page)

      const heroEmail = page.locator('.site-hero a.btn--ghost', { hasText: 'Email us' })
      const heroWhatsApp = page.locator('.site-hero a.btn--ghost', { hasText: 'WhatsApp us' })
      await expect(heroEmail).toBeVisible()
      await expect(heroWhatsApp).toBeVisible()

      const boxes = await page.evaluate(() => {
        const email = document.querySelector('.site-hero a[href^="mailto:"]')
        const wa = document.querySelector('.site-hero a[href^="https://wa.me/"]')
        return {
          emailBottom: email?.getBoundingClientRect().bottom ?? Infinity,
          waBottom: wa?.getBoundingClientRect().bottom ?? Infinity,
          vh: window.innerHeight,
        }
      })
      expect(boxes.emailBottom).toBeLessThanOrEqual(boxes.vh)
      expect(boxes.waBottom).toBeLessThanOrEqual(boxes.vh)
    })
  }

  test('/products has a closing SiteClosing band with Start a conversation and WhatsApp us', async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE_390)
    await page.goto('/products')
    await scriptsHaveRun(page)

    const closing = page.locator('main .section-head').last()
    await expect(closing.locator('a.btn--primary[href="/contact"]')).toHaveText(
      'Start a conversation',
    )
    await expect(closing.locator('a.btn--ghost[href^="https://wa.me/"]')).toHaveText('WhatsApp us')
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
    ).toHaveText('WhatsApp us')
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

    // After consent: contact_click with method: "whatsapp" fires.
    await page.evaluate(() => {
      ;(window as unknown as { runTrackersStarted: boolean }).runTrackersStarted = true
    })
    await bar(page).locator('a', { hasText: 'WhatsApp us' }).click()
    expect(await readContactClickEvents(page)).toEqual([
      { name: 'contact_click', params: { method: 'whatsapp' } },
    ])
  })
})

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from './offlineMedia'

test.describe('Mobile experience — 3D opt-in, factory strip, CLS locks, and consent bus', () => {
  test('coarse-pointer mobile does not mount model-viewer on first touch/scroll and offers explicit 3D button', async ({
    browser,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'coarse-pointer mobile check')
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    })
    const page = await context.newPage()
    const modelViewerRequests: string[] = []
    page.on('request', (req) => {
      if (req.url().includes('model-viewer')) modelViewerRequests.push(req.url())
    })
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false })
    })

    for (const path of ['/', '/custom-outerwear-manufacturer']) {
      await page.goto(path, { waitUntil: 'networkidle' })
      await page.mouse.wheel(0, 400)
      await page.waitForTimeout(300)
      expect(
        await page.locator('model-viewer').count(),
        `${path} mounted model-viewer on scroll`,
      ).toBe(0)
      expect(modelViewerRequests, `${path} fetched model-viewer on scroll`).toEqual([])
      const offer = page.locator('.live-garment__offer').first()
      if ((await offer.count()) > 0) {
        await expect(offer).toBeVisible()
        const box = await offer.boundingBox()
        expect(box && box.height >= 44, `${path} 3D opt-in button < 44px`).toBe(true)
      }
    }
    await context.close()
  })

  test('mobile /inside-the-factory multi-photo stages snap horizontally and skip scroll wipe', async ({
    browser,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'coarse-pointer mobile check')
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    })
    const page = await context.newPage()
    await page.goto('/inside-the-factory', { waitUntil: 'domcontentloaded' })
    const multi = page.locator('.factory-stage__photos[data-multi]').first()
    await multi.scrollIntoViewIfNeeded()
    const metrics = await multi.evaluate((el) => {
      const style = getComputedStyle(el)
      const wipe = el.querySelector('.photo-wipe')
      return {
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        scrollSnapType: style.scrollSnapType,
        overflowX: style.overflowX,
        wipeClip: wipe ? getComputedStyle(wipe).clipPath : 'none',
      }
    })
    expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth)
    expect(metrics.scrollSnapType).toContain('mandatory')
    expect(metrics.overflowX).toBe('auto')
    expect(metrics.wipeClip).toBe('none')
    await context.close()
  })

  for (const [path, ru] of [
    ['/inside-the-factory', false],
    ['/ru/inside-the-factory', true],
  ] as const) {
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ]) {
      test(`${path} at ${viewport.width}x${viewport.height}: multi-photo strips are keyboard-focusable, labelled, and scrollable`, async ({
        browser,
        browserName,
      }) => {
        test.skip(browserName !== 'chromium', 'coarse-pointer mobile check')
        const context = await browser.newContext({
          viewport,
          hasTouch: true,
          isMobile: true,
        })
        const page = await context.newPage()
        await page.goto(path, { waitUntil: 'domcontentloaded' })

        const axe = await new AxeBuilder({ page })
          .withRules(['scrollable-region-focusable'])
          .analyze()
        expect(axe.violations, `${path} ${viewport.width}px scrollable-region-focusable`).toEqual(
          [],
        )

        const multiStrips = page.locator('.factory-stage__photos[data-multi]')
        await expect(multiStrips).toHaveCount(3)

        const stages = await page.locator('.factory-stage').evaluateAll((rows) =>
          rows.map((row) => {
            const title = row.querySelector('.factory-stage__title')?.textContent?.trim() ?? ''
            const strip = row.querySelector('.factory-stage__photos')
            return {
              title,
              isMulti: strip?.hasAttribute('data-multi') ?? false,
              tabIndex: strip?.getAttribute('tabindex'),
              role: strip?.getAttribute('role'),
              ariaLabel: strip?.getAttribute('aria-label'),
            }
          }),
        )

        const multi = stages.filter((s) => s.isMulti)
        const single = stages.filter((s) => !s.isMulti)
        expect(multi).toHaveLength(3)
        expect(single).toHaveLength(2)

        for (const s of multi) {
          expect(s.tabIndex).toBe('0')
          expect(s.role).toBe('group')
          expect(s.ariaLabel).toBe(ru ? `Фото: ${s.title}` : `${s.title} photos`)
        }
        for (const s of single) {
          expect(s.tabIndex).toBeNull()
          expect(s.role).toBeNull()
          expect(s.ariaLabel).toBeNull()
        }

        const firstMulti = multiStrips.first()
        await firstMulti.scrollIntoViewIfNeeded()
        await page.keyboard.press('Shift')
        await firstMulti.focus()
        const initialScrollLeft = await firstMulti.evaluate((el) => el.scrollLeft)
        expect(initialScrollLeft).toBe(0)
        await page.keyboard.press('ArrowRight')
        await expect
          .poll(() => firstMulti.evaluate((el) => el.scrollLeft))
          .toBeGreaterThan(initialScrollLeft)

        await context.close()
      })
    }
  }

  test('mobile homepage locks proof pills / footer mark and tucks contact bar on consent visibility event', async ({
    browser,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'mobile layout check')
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    })
    const page = await context.newPage()
    await page.goto('/', { waitUntil: 'networkidle' })
    const pills = page.locator('.proof__pills').first()
    if ((await pills.count()) > 0) {
      await pills.scrollIntoViewIfNeeded()
      const pillsBox = await pills.boundingBox()
      expect(pillsBox && pillsBox.height <= 46, 'proof__pills wrapped onto two rows').toBe(true)
    }

    const bar = page.locator('.site-action-bar')
    await expect(bar).toBeAttached()
    // Scroll past the hero CTA so the bar is untucked before testing consent visibility.
    await page.evaluate(() => window.scrollTo(0, 900))
    await expect(bar).not.toHaveAttribute('data-tucked', '')
    await page.evaluate(() => {
      document.dispatchEvent(new CustomEvent('run:consent-visibility', { detail: { open: true } }))
    })
    await expect(bar).toHaveAttribute('data-tucked', '')
    await page.evaluate(() => {
      document.dispatchEvent(new CustomEvent('run:consent-visibility', { detail: { open: false } }))
    })
    await expect(bar).not.toHaveAttribute('data-tucked', '')
    await context.close()
  })
})

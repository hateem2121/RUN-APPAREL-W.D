import { expect, type Page, test } from '@playwright/test'

/**
 * WCAG 2.2 SC 2.4.11 (Focus Not Obscured — Minimum) and SC 2.4.12 (Enhanced) for the 3D garment
 * viewer's sticky header (`.notch-shell`) and fixed bottom action bar (`.action-bar`).
 *
 * Verifies both:
 *   1. Computed CSS `scroll-padding-block-start` / `scroll-padding-block-end` on `html` across
 *      desktop (1280x800), mobile (390x844), reflow (320x568), short-screen (390x480), tucked
 *      action bar, open `.consent`, and open `.language-note` states.
 *   2. Full forward (`Tab`) and reverse (`Shift+Tab`) keyboard sweeps on `/n001/wine` across
 *      1280x800, 390x844, and 320x568 with zero fully or partially obscured stops behind
 *      `.notch-shell` or `.action-bar`.
 */

const asAHuman = `Object.defineProperty(Navigator.prototype, 'webdriver', {
  get: () => false,
  configurable: true,
})`

interface ObscuredStop {
  readonly direction: 'forward' | 'reverse'
  readonly step: number
  readonly element: string
  readonly overlay: '.notch-shell' | '.action-bar'
  readonly targetRect: { top: number; bottom: number }
  readonly overlayRect: { top: number; bottom: number }
}

async function openGarment(page: Page, path = '/n001/wine') {
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.waitForFunction(() => document.activeElement?.id === 'viewer-top')
  await page.evaluate(() => document.fonts.ready)
}

async function measureActiveObscuration(
  page: Page,
  direction: 'forward' | 'reverse',
  step: number,
): Promise<{
  readonly tag: string
  readonly isBody: boolean
  readonly isSkipLink: boolean
  readonly obscured: ObscuredStop[]
}> {
  return page.evaluate(
    ({ dir, idx }) => {
      const el = document.activeElement
      if (!(el instanceof HTMLElement) || el === document.body || el === document.documentElement) {
        return { tag: 'BODY', isBody: true, isSkipLink: false, obscured: [] }
      }
      const label =
        `${el.tagName.toLowerCase()}` +
        (el.id ? `#${el.id}` : '') +
        (el.className && typeof el.className === 'string'
          ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`
          : '')
      const isSkipLink = el.classList.contains('skip-link')
      const a = el.getBoundingClientRect()
      if (a.width <= 0 || a.height <= 0) {
        return { tag: label, isBody: false, isSkipLink, obscured: [] }
      }

      const obscured: ObscuredStop[] = []
      const overlays: readonly ('.notch-shell' | '.action-bar')[] = ['.notch-shell', '.action-bar']
      for (const selector of overlays) {
        if (selector === '.notch-shell' && isSkipLink) continue
        const overlay = document.querySelector<HTMLElement>(selector)
        if (!overlay || overlay.contains(el)) continue
        const style = getComputedStyle(overlay)
        if (
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          Number(style.opacity) === 0 ||
          (selector === '.action-bar' &&
            overlay.hasAttribute('data-tucked') &&
            !overlay.matches(':focus-within'))
        )
          continue
        const b = overlay.getBoundingClientRect()
        if (b.width <= 0 || b.height <= 0) continue
        if (b.bottom <= 0 || b.top >= window.innerHeight) continue
        const overlapsY = a.bottom > b.top + 0.5 && a.top < b.bottom - 0.5
        const overlapsX = a.right > b.left + 0.5 && a.left < b.right - 0.5
        if (overlapsY && overlapsX) {
          obscured.push({
            direction: dir,
            step: idx,
            element: label,
            overlay: selector,
            targetRect: { top: Math.round(a.top), bottom: Math.round(a.bottom) },
            overlayRect: { top: Math.round(b.top), bottom: Math.round(b.bottom) },
          })
        }
      }
      return { tag: label, isBody: false, isSkipLink, obscured }
    },
    { dir: direction, idx: step },
  )
}

/*
 * ⚠️ THE SETTLED FRAME, NOT THE ONE BETWEEN. Tab onto the footer's first link and the bar tucks a
 * frame later (its observer reports the footer arriving): read at once, the bar still covered
 * "Privacy" in 5 of 24 runs at 390x844 and was gone 50ms later every time (16-17 Dec 2026). A stop
 * still covered after 500ms is the failure this sweep is for.
 */
async function settledObscuration(page: Page, direction: 'forward' | 'reverse', step: number) {
  let reading = await measureActiveObscuration(page, direction, step)
  for (let wait = 0; reading.obscured.length > 0 && wait < 10; wait += 1) {
    await page.waitForTimeout(50)
    reading = await measureActiveObscuration(page, direction, step)
  }
  return reading
}

test.describe('viewer scroll-padding and focus clearance (WCAG 2.2 SC 2.4.11 / 2.4.12)', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
  })

  test('computed scroll-padding-block-start and scroll-padding-block-end match visible bars and media queries', async ({
    page,
  }) => {
    for (const vp of [
      { width: 1280, height: 800, barVisible: false },
      { width: 390, height: 844, barVisible: true },
      { width: 320, height: 568, barVisible: true },
      { width: 390, height: 480, barVisible: false },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await openGarment(page)

      const metrics = await page.evaluate(() => {
        const rootStyle = getComputedStyle(document.documentElement)
        const header = document.querySelector<HTMLElement>('.notch-shell')
        const bar = document.querySelector<HTMLElement>('.action-bar')
        const barStyle = bar ? getComputedStyle(bar) : null
        return {
          padStart: rootStyle.scrollPaddingBlockStart,
          padEnd: rootStyle.scrollPaddingBlockEnd,
          headerHeight: header ? header.getBoundingClientRect().height : 0,
          barHeight: bar ? bar.getBoundingClientRect().height : 0,
          barDisplay: barStyle?.display ?? 'none',
        }
      })

      expect(
        Number.parseFloat(metrics.padStart),
        `${vp.width}x${vp.height}: scroll-padding-block-start (${metrics.padStart}) must be >= header (${metrics.headerHeight}px)`,
      ).toBeGreaterThanOrEqual(metrics.headerHeight)

      if (vp.barVisible) {
        expect(metrics.barDisplay).not.toBe('none')
        expect(
          Number.parseFloat(metrics.padEnd),
          `${vp.width}x${vp.height}: scroll-padding-block-end (${metrics.padEnd}) must be >= action bar (${metrics.barHeight}px) + 16px`,
        ).toBeGreaterThanOrEqual(metrics.barHeight + 15)
      } else {
        expect(
          metrics.padEnd,
          `${vp.width}x${vp.height}: scroll-padding-block-end must reset to auto when .action-bar is hidden`,
        ).toBe('auto')
      }
    }

    // Tucked action bar resets scroll-padding-block-end to auto on mobile
    await page.setViewportSize({ width: 390, height: 844 })
    await openGarment(page)
    await page.locator('.site-footer').scrollIntoViewIfNeeded()
    await expect(page.locator('.action-bar')).toHaveAttribute('data-tucked', '')
    const tuckedPadEnd = await page.evaluate(
      () => getComputedStyle(document.documentElement).scrollPaddingBlockEnd,
    )
    expect(tuckedPadEnd, 'tucked .action-bar must reset scroll-padding-block-end to auto').toBe(
      'auto',
    )
  })

  test('open .consent and .language-note keep their taller scroll-padding rules active', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await page.setViewportSize({ width: 390, height: 844 })
    await openGarment(page)
    await expect(page.locator('.consent')).toBeVisible()

    const consentMetrics = await page.evaluate(() => {
      const rootStyle = getComputedStyle(document.documentElement)
      const rootFontSize = Number.parseFloat(rootStyle.fontSize) || 16
      return {
        padEnd: Number.parseFloat(rootStyle.scrollPaddingBlockEnd),
        expectedMin: 10 * rootFontSize - 1,
      }
    })
    expect(
      consentMetrics.padEnd,
      'open .consent must keep --consent-reserve (10rem) active',
    ).toBeGreaterThanOrEqual(consentMetrics.expectedMin)

    // Dismiss consent and verify language note scroll-padding-block-start wins over baseline html rule
    await page.locator('.consent').getByRole('button', { name: 'Decline' }).click()
    await expect(page.locator('.consent')).toHaveCount(0)

    await page.evaluate(() => {
      const note = document.createElement('section')
      note.className = 'language-note'
      document.body.append(note)
    })
    const noteMetrics = () =>
      page.evaluate(() => {
        const rootStyle = getComputedStyle(document.documentElement)
        const headerHeight =
          document.querySelector<HTMLElement>('.notch-shell')?.getBoundingClientRect().height ?? 60
        const rootFontSize = Number.parseFloat(rootStyle.fontSize) || 16
        return {
          padStart: Number.parseFloat(rootStyle.scrollPaddingBlockStart),
          expectedMin: headerHeight + 8 * rootFontSize - 1,
        }
      })
    // Polled, not read once: Firefox re-checks `:root:has(.language-note)` up to two frames after
    // the note is added (measured 18 Dec 2026: 76px at once, 188px two frames later; Chromium at
    // once). Until then the pause button's `:root:not([data-motion])` rules happened to make it
    // re-check at once; they went with the button (D60). The note fades in over far longer.
    await expect
      .poll(
        async () => {
          const m = await noteMetrics()
          return m.padStart >= m.expectedMin
        },
        { message: 'open .language-note must keep its taller scroll-padding-block-start active' },
      )
      .toBe(true)
  })

  for (const vp of [
    { name: 'desktop 1280x800', width: 1280, height: 800 },
    { name: 'mobile 390x844', width: 390, height: 844 },
    { name: 'reflow 320x568', width: 320, height: 568 },
  ]) {
    test(`full forward Tab and reverse Shift+Tab sweep has 0 obscured stops at ${vp.name}`, async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await openGarment(page)

      const forwardKey = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
      const reverseKey = browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab'

      const obscured: ObscuredStop[] = []
      let forwardSteps = 0

      // Forward sweep down the page until we wrap back to the top or hit body
      for (let step = 1; step <= 80; step += 1) {
        await page.keyboard.press(forwardKey)
        const reading = await settledObscuration(page, 'forward', step)
        if (reading.isBody || (step > 5 && reading.isSkipLink)) break
        forwardSteps = step
        obscured.push(...reading.obscured)
      }

      expect(forwardSteps, `${vp.name}: forward Tab sweep visited too few stops`).toBeGreaterThan(8)

      // Move focus to the last focusable link in the footer, then sweep upward with Shift+Tab
      await page.evaluate(() => {
        const footerLinks = Array.from(
          document.querySelectorAll<HTMLElement>('.site-footer a, .site-footer button'),
        ).filter((el) => el.getBoundingClientRect().width > 0)
        const last = footerLinks[footerLinks.length - 1]
        last?.scrollIntoView({ block: 'end' })
        last?.focus()
      })

      let reverseSteps = 0
      for (let step = 1; step <= 80; step += 1) {
        await page.keyboard.press(reverseKey)
        const reading = await settledObscuration(page, 'reverse', step)
        if (reading.isBody || reading.isSkipLink) break
        reverseSteps = step
        obscured.push(...reading.obscured)
      }

      expect(
        reverseSteps,
        `${vp.name}: reverse Shift+Tab sweep visited too few stops`,
      ).toBeGreaterThan(8)
      expect(
        obscured,
        `${vp.name}: found obscured focus stops:\n${JSON.stringify(obscured, null, 2)}`,
      ).toEqual([])
    })
  }
})

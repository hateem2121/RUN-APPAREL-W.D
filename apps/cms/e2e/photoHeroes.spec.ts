import { expect, test } from './offlineMedia'

/**
 * /inside-the-factory, /careers, /press and /community open on their photo as the hero's whole
 * background, as the home page does (the look-and-feel audit of 28 Nov 2026: the factory photo was a
 * 590 x 737 card covering 31% of its hero; the owner chose that all four follow). `PhotoHero.tsx`.
 *
 * What would have to break for these to fail: the photo drawn as a card again (smaller than the
 * hero), a photo that never loads, the words dropping out of the dark scheme over it (ink text on a
 * photograph), or the hero moving when the photo lands.
 */
const PAGES = ['/inside-the-factory', '/careers', '/press', '/community']

for (const path of PAGES) {
  for (const width of [390, 1440]) {
    test(`${path} at ${width}px: the photo fills the whole hero, under light words`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      await page.goto(path)
      const img = page.locator('.site-hero--photo .site-hero__img')
      await expect(img).toHaveCount(1)
      await expect
        .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0), {
          message: 'the hero photo never loaded',
        })
        .toBe(true)
      const measured = await page.evaluate(() => {
        const hero = document.querySelector('.site-hero')?.getBoundingClientRect()
        const photo = document.querySelector('.site-hero__img')?.getBoundingClientRect()
        const h1 = document.querySelector('.site-hero h1')
        if (!hero || !photo || !h1) throw new Error('no hero, photo or headline')
        // The headline's colour, as rgb channels: in the dark scheme it is the volt or paper white.
        const [r = 0, g = 0, b = 0] = (getComputedStyle(h1).color.match(/\d+/g) ?? []).map(Number)
        return {
          share: (photo.width * photo.height) / (hero.width * hero.height),
          left: photo.left - hero.left,
          top: photo.top - hero.top,
          light: (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255,
        }
      })
      expect(measured.share, 'the photo does not cover the hero').toBeGreaterThan(0.99)
      expect(Math.abs(measured.left)).toBeLessThanOrEqual(1)
      expect(Math.abs(measured.top)).toBeLessThanOrEqual(1)
      expect(measured.light, 'the headline is dark ink over a photograph').toBeGreaterThan(0.6)
    })
  }

  test(`${path}: the photo causes no layout shift (Chromium)`, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chromium reports layout-shift entries')
    await page.addInitScript(() => {
      const w = window as unknown as { __shift: number }
      w.__shift = 0
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean }
          if (!shift.hadRecentInput) w.__shift += shift.value
        }
      }).observe({ type: 'layout-shift', buffered: true })
    })
    await page.goto(path)
    await page.waitForLoadState('load')
    await page.waitForTimeout(800)
    const shift = await page.evaluate(() => (window as unknown as { __shift: number }).__shift)
    expect(shift, `the page moved by ${shift}`).toBeLessThanOrEqual(0.01)
  })
}

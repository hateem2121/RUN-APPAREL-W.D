import { expect, test } from './offlineMedia'
import { scrollFaults } from './scrollFaults'

/**
 * The /about page as a visitor scrolls it (owner, 24 Dec 2026: "it looks broken while scrolling", on his
 * phone and on his computer). `scrollFaults.ts` says what counts as broken and how it is measured.
 *
 * It fails on the page of that day: 390x844 slid the headline and its only button off the screen, and
 * 1440x900 had 7 of 18 screens more than half empty and 11 lines of text cut off. To run it on the live
 * site: `ABOUT_SCROLL_ORIGIN=https://wear-run.com npx playwright test aboutScroll --project=chromium`.
 */
const ORIGIN = process.env.ABOUT_SCROLL_ORIGIN ?? ''

/** The owner's phone and computer, a tablet, and both sides of the 700px height the old page split at. */
const SCREENS = [
  ['/about', 390, 844],
  ['/about', 834, 1112],
  ['/about', 1440, 700],
  ['/about', 1512, 754],
  ['/about', 1440, 900],
  ['/ru/about', 390, 844],
  ['/ru/about', 1440, 900],
] as const

test.describe('the /about page never looks broken while it scrolls', () => {
  // About twenty pictures of the screen each, in the engine CI is slowest in.
  test.setTimeout(90_000)

  for (const [path, width, height] of SCREENS) {
    test(`${path} at ${width}x${height}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await page.setViewportSize({ width, height })
      await page.goto(`${ORIGIN}${path}`)
      const screens = await scrollFaults(page)
      expect(screens.length, 'the page was not scrolled').toBeGreaterThan(8)
      const all = (kind: 'cut' | 'edge' | 'over') => [...new Set(screens.flatMap((s) => s[kind]))]
      expect(all('cut'), 'words run off the side of the screen').toEqual([])
      expect(all('edge'), 'words lie across the edge of a picture').toEqual([])
      expect(all('over'), 'words lie on other words').toEqual([])
      expect(
        screens.filter((s) => s.empty > 50).map((s) => `${s.empty}% empty at ${s.y}px`),
        'a screen is more than half empty',
      ).toEqual([])
      // Words lie on a picture only on their own paper label, whose contrast axe can compute.
      const bare = screens.flatMap((s) => s.onPicture).filter((it) => !it.startsWith('about-note:'))
      expect(bare, 'words lie bare on a picture').toEqual([])
    })
  }

  test('NEGATIVE CONTROL: the faults of the old page are seen when they are planted', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`${ORIGIN}/about`)
    // The old hero's slide, the old headline's overlap, and the old timeline's blank lower half.
    await page.addStyleTag({
      content:
        '.about-hero__side .btn--primary { translate: 120px 0 }' +
        '.about-hero__photo { margin-block-start: -34px }' +
        '.about-intro { padding-block-end: 1400px }',
    })
    const screens = await scrollFaults(page)
    expect(screens.flatMap((s) => s.cut).length, 'the slide was not seen').toBeGreaterThan(0)
    expect(screens.flatMap((s) => s.edge).length, 'the overlap was not seen').toBeGreaterThan(0)
    expect(Math.max(...screens.map((s) => s.empty))).toBeGreaterThan(50)
  })
})

/*
 * A picture is handed a file at least as wide as it is painted. The page draws nineteen, each covering a
 * box of its own shape, so its `sizes` are arithmetic by hand (`AboutPage.tsx`): a wrong one shows
 * nothing in a layout test, only a soft photo on a sharp screen.
 */
test.describe('every /about picture is as sharp as its files allow', () => {
  for (const [width, height, density] of [
    [390, 844, 3],
    [834, 1112, 2],
    [1024, 768, 1],
    [1440, 900, 1],
    [1512, 754, 2],
    [1920, 1080, 1],
  ] as const) {
    test(`at ${width}x${height}, ${density}x`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({
        viewport: { width, height },
        deviceScaleFactor: density,
        baseURL: ORIGIN || baseURL,
      })
      const page = await context.newPage()
      await page.goto('/about')
      const pictures = await page.evaluate(async () => {
        const found = [...document.querySelectorAll<HTMLImageElement>('main img')].filter(
          (image) => image.srcset,
        )
        for (const image of found) image.loading = 'eager'
        await Promise.all(found.map((image) => image.decode().catch(() => undefined)))
        return Promise.all(
          found.map(async (image) => {
            // The file's own width: `naturalWidth` is divided by what `sizes` asked for.
            const file = new Image()
            file.src = image.currentSrc
            await file.decode()
            const box = image.getBoundingClientRect()
            const across = box.width / file.naturalWidth
            const down = box.height / file.naturalHeight
            const scale =
              getComputedStyle(image).objectFit === 'cover'
                ? Math.max(across, down)
                : Math.min(across, down)
            const widest = Math.max(
              ...[...image.srcset.matchAll(/ (\d+)w/g)].map(([, w]) => Number(w)),
            )
            return {
              file: image.currentSrc.split('/').pop() ?? '',
              stretched: scale * devicePixelRatio,
              widest: file.naturalWidth === widest,
            }
          }),
        )
      })
      await context.close()
      expect(pictures.length, 'no pictures were measured').toBeGreaterThan(15)
      expect(
        pictures.filter((p) => p.stretched > 1.03 && !p.widest),
        'a picture is stretched while a wider file exists',
      ).toEqual([])
      // Even the widest file is never stretched far enough to look soft.
      expect(pictures.filter((p) => p.stretched > 1.2)).toEqual([])
    })
  }
})

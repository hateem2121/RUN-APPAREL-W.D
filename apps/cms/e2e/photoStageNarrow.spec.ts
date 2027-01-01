import { expect, test } from './offlineMedia'

/**
 * ⚠️ A PHONE SHOWS A WHOLE-PHOTO STAGE ONCE (visual audit, 17 Dec 2026). Below 900px the blurred
 * backdrop copy (`.photo-stage__ext`) kept the shared rule's `display: block`, full width and the
 * photo's own shape, but none of the wide screen's `position: absolute` or blur: it was laid out in
 * the page as a second, sharp, tiled copy of the picture, a whole screen tall, ABOVE the real one.
 * 30 of the 250 sitemap pages (36 photos: /about, the four buyer pages and the guides, in English
 * and Russian) showed every photo twice on phones and tablets. Every earlier stage test measured
 * the `<img>` alone, so the extra box never counted.
 */
// A buyer page's tall photo and a guide's wide one. /about left on 24 Dec 2026: it draws no stage now.
const PAGES = [
  '/custom-outerwear-manufacturer',
  '/ru/custom-outerwear-manufacturer',
  '/guides/sportswear-fabrics-and-weights',
  '/ru/guides/sportswear-fabrics-and-weights',
]

test.use({ reducedMotion: 'reduce' })

for (const path of PAGES) {
  for (const width of [390, 834]) {
    test(`${path} at ${width}px: each stage shows its photo once, first in the stage`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 })
      await page.goto(path)
      const stages = page.locator('.photo-stage')
      const count = await stages.count()
      expect(count, `${path} drew no photo stage, so nothing was measured`).toBeGreaterThan(0)
      for (let i = 0; i < count; i++) {
        const stage = stages.nth(i)
        await expect(stage.locator('.photo-stage__ext')).toBeHidden()
        // Nothing takes room above the picture: it starts where its stage starts.
        const gap = await stage.evaluate(
          (el) =>
            (el.querySelector('.photo-stage__img') as HTMLElement).getBoundingClientRect().top -
            el.getBoundingClientRect().top,
        )
        expect(gap, `stage ${i + 1} has ${gap}px above its photo`).toBeCloseTo(0, 0)
      }
    })
  }
}

// The computer layout is untouched: the copy is the blurred backdrop behind the whole picture.
test('a buyer page at 1440px: the blurred copy stays behind the photo, taking no room', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/custom-outerwear-manufacturer')
  const stage = page.locator('.photo-stage').first()
  const ext = stage.locator('.photo-stage__ext')
  await expect(ext).toBeVisible()
  const drawn = await stage.evaluate((el) => {
    const copy = getComputedStyle(el.querySelector('.photo-stage__ext') as HTMLElement)
    const img = (el.querySelector('.photo-stage__img') as HTMLElement).getBoundingClientRect()
    return {
      position: copy.position,
      filter: copy.filter,
      gap: img.top - el.getBoundingClientRect().top,
    }
  })
  expect(drawn.position).toBe('absolute')
  expect(drawn.filter).toContain('blur(36px)')
  expect(drawn.gap).toBeCloseTo(0, 0)
})

/**
 * ⚠️ THE WORDS ON A STAGE ARE NEVER CUT (30 Dec 2026). From 900px the stage was exactly a screen high and
 * its panel hung from the foot, so a panel taller than the screen lost its heading above the edge, with
 * nothing to scroll: on the live fabric guide by 130px at 1280 x 720 with ordinary text, 193px in Russian.
 */
for (const [path, size] of [
  ['/guides/sportswear-fabrics-and-weights', '100%'],
  ['/ru/guides/sportswear-fabrics-and-weights', '100%'],
  ['/guides/sportswear-fabrics-and-weights', '200%'],
  ['/custom-teamwear-manufacturer', '200%'],
] as const)
  test(`${path} at 1280x720, text ${size}: a stage holds all its words, and keeps its height`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto(path)
    if (size !== '100%')
      await page.addStyleTag({ content: `html { font-size: ${size} !important }` })
    const stages = await page.locator('.photo-stage:has(.photo-stage__copy)').evaluateAll((all) =>
      all.map((stage) => {
        const box = stage.getBoundingClientRect()
        const words = (stage.querySelector('.photo-stage__copy') as Element).getBoundingClientRect()
        return {
          height: box.height,
          above: words.top - box.top,
          below: box.bottom - words.bottom,
          left: words.left - box.left,
        }
      }),
    )
    expect(stages.length).toBeGreaterThan(0)
    for (const stage of stages) {
      // A buyer page's stage is two thirds of a screen (D75): it tells one sentence.
      expect(stage.height).toBeGreaterThanOrEqual(
        path.startsWith('/guides') || path.startsWith('/ru/guides') ? 720 : 475,
      )
      expect(stage.above, 'the heading is cut').toBeGreaterThanOrEqual(28)
      // Where the panel always stood: 6% of the screen from the foot, 5% from the side.
      expect(stage.below).toBeCloseTo(43.2, 0)
      expect(stage.left).toBeCloseTo(64, 0)
    }
  })

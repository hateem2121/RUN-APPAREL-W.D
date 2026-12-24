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

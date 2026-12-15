import { expect, test } from '@playwright/test'
import { stageFallsBack } from './stage'

test.describe('Mobile viewer gestures and controls', () => {
  test('stage__more is an interactive 44px button that scrolls down to #garment-specs', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const more = page.locator('button.stage__more')
    await expect(more).toBeVisible()
    const box = await more.boundingBox()
    expect(box && box.height >= 44, 'stage__more button must be >= 44px tall').toBe(true)
    await more.click()
    await expect
      .poll(() =>
        page.evaluate(() => {
          const target = document.getElementById('garment-specs')
          if (!target) return 9999
          return target.getBoundingClientRect().top
        }),
      )
      .toBeLessThan(700)
  })

  test('HdImageDialog steps colourways on a 1x horizontal swipe', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const fallback = await stageFallsBack(page)
    await page.getByRole('button', { name: /^HD image/ }).click()
    if (!fallback) {
      await page.getByRole('button', { name: /^Full screen/ }).click()
    }
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('in Wine')
    const viewport = page.locator('.hd-image__viewport')
    const vb = await viewport.boundingBox()
    if (!vb) throw new Error('missing hd-image__viewport')
    const y = vb.y + vb.height / 2
    await viewport.evaluate(
      (el, { startX, endX, yPos }) => {
        el.dispatchEvent(
          new PointerEvent('pointerdown', {
            pointerId: 1,
            pointerType: 'touch',
            clientX: startX,
            clientY: yPos,
            bubbles: true,
          }),
        )
        el.dispatchEvent(
          new PointerEvent('pointermove', {
            pointerId: 1,
            pointerType: 'touch',
            clientX: endX,
            clientY: yPos,
            bubbles: true,
          }),
        )
        el.dispatchEvent(
          new PointerEvent('pointerup', {
            pointerId: 1,
            pointerType: 'touch',
            clientX: endX,
            clientY: yPos,
            bubbles: true,
          }),
        )
      },
      { startX: vb.x + vb.width * 0.75, endX: vb.x + vb.width * 0.25, yPos: y },
    )
    await expect(dialog).toContainText('in Pebble / Optic White')
  })
})

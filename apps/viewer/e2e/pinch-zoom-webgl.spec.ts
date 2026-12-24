import { type CDPSession, expect, type Page, test } from '@playwright/test'
import { waitForModel } from './faults'

/**
 * THE GARMENT GROWS AND SHRINKS WITH THE FINGERS (owner, 24 Dec 2026: pinch zoom "feels too slow").
 *
 * Measured on the live site that morning, fingers asking for 2.00x: a trackpad gave 1.12x, a phone
 * 3.21x at 320px, 1.72x at 390px and 1.58x at 834px, and pinching back left the garment at half its
 * opening size. `packages/shared/src/pinchZoom.ts` says why, and is what this holds.
 *
 * ⚠️ REAL INPUT ONLY, through the browser's own input layer (CDP). A scripted `PointerEvent` does
 * nothing to model-viewer (apps/viewer/CLAUDE.md), so a test built on one passes on any code. Two
 * fingers exist only in Chromium's protocol; WebKit's trackpad is `audit-guards.spec.ts` SC-08.
 */

const PINCH_STEPS = 12

interface Pose {
  /** How large the garment is drawn: 1 / (camera distance x tan(half the view angle)). */
  size: number
  /** How far off its middle the garment stands, as a share of the stage's height. */
  aside: number
}

async function pose(page: Page): Promise<Pose> {
  return page.evaluate(() => {
    const mv = document.querySelector('model-viewer') as unknown as {
      getFieldOfView: () => number
      getCameraOrbit: () => { radius: number }
      getCameraTarget: () => { x: number }
    }
    const frame = mv.getCameraOrbit().radius * Math.tan((mv.getFieldOfView() * Math.PI) / 360)
    return { size: 1 / frame, aside: Math.abs(mv.getCameraTarget().x) / (2 * frame) }
  })
}

/** The pose once the camera has stopped gliding: two readings 200 ms apart that agree. */
async function settled(page: Page): Promise<Pose> {
  let last = await pose(page)
  await expect
    .poll(
      async () => {
        const before = last
        // Wait first: read at once, the camera has not begun to move and "agrees" with itself.
        await page.waitForTimeout(200)
        last = await pose(page)
        return Math.abs(last.size / before.size - 1)
      },
      { message: 'the camera never stopped' },
    )
    .toBeLessThan(0.0005)
  return last
}

async function open(page: Page): Promise<{ cdp: CDPSession; x: number; y: number }> {
  await page.goto('/n001/wine')
  await waitForModel(page)
  const box = await page.locator('.stage__canvas model-viewer').boundingBox()
  if (!box) throw new Error('no model-viewer box')
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  // `loaded` is not "takes a finger": the stage lets touches through until React has applied `load`
  // (audit-guards.spec.ts, AC-14).
  await expect
    .poll(() => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, at))
    .toBe('MODEL-VIEWER')
  return { cdp: await page.context().newCDPSession(page), ...at }
}

/** Two fingers, `from` px apart, parted (or closed) to `to` px. `held`: the left one never moves. */
async function pinch(
  { cdp, x, y }: Awaited<ReturnType<typeof open>>,
  from: number,
  to: number,
  held = false,
): Promise<void> {
  const fingers = (gap: number) => {
    const left = held ? from / 2 : gap / 2
    return [
      { x: x - left, y, id: 0 },
      { x: x - left + gap, y, id: 1 },
    ]
  }
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: object[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints } as never)
  await send('touchStart', fingers(from).slice(0, 1))
  await send('touchStart', fingers(from))
  for (let i = 1; i <= PINCH_STEPS; i++) {
    await send('touchMove', fingers(from + ((to - from) * i) / PINCH_STEPS))
  }
  await send('touchEnd', [])
}

test.describe('Garment page — a pinch on a touch screen', () => {
  test.use({ hasTouch: true })

  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [834, 1194],
  ] as const) {
    test(`${width}px: fingers twice as far apart draw the garment twice as large, and back`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height })
      const stage = await open(page)
      const start = await settled(page)

      await pinch(stage, 100, 200)
      const near = await settled(page)
      expect(near.size / start.size, 'fingers asked for 2.00x').toBeGreaterThan(1.8)
      expect(near.size / start.size, 'fingers asked for 2.00x').toBeLessThan(2.2)

      await pinch(stage, 200, 100)
      const back = await settled(page)
      expect(Math.abs(back.size / start.size - 1), 'pinched back to the start').toBeLessThan(0.05)
    })
  }

  /*
   * A pinch is also a two-finger pan (`PAN_SENSITIVITY` in stageConfig.ts): with the thumb held still
   * the middle of the two fingers moves, and at full pan speed that pushed the garment off a phone's
   * screen (owner, 19 Aug 2026). A zoom that follows the fingers must not bring it back.
   */
  test('a pinch with the thumb held still grows the garment and keeps it on screen', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const stage = await open(page)
    const start = await settled(page)
    await pinch(stage, 100, 200, true)
    const after = await settled(page)
    expect(after.size / start.size, 'the pinch did not zoom').toBeGreaterThan(1.8)
    expect(after.aside, 'the garment slid aside by this share of the stage').toBeLessThan(0.1)
  })
})

test.describe('Garment page — a trackpad pinch and Ctrl + wheel', () => {
  for (const [width, height] of [
    [1280, 700],
    [1440, 900],
  ] as const) {
    test(`${width}px: a pinch to 2x draws the garment twice as large, and back`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height })
      const { x, y } = await open(page)
      const start = await settled(page)
      await page.mouse.move(x, y)

      // What the browser sends for a pinch to `scale`: wheels with Ctrl, adding up to -100 ln(scale).
      const trackpadPinch = async (scale: number) => {
        await page.keyboard.down('Control')
        for (let i = 0; i < PINCH_STEPS; i++) {
          await page.mouse.wheel(0, (-100 * Math.log(scale)) / PINCH_STEPS)
        }
        await page.keyboard.up('Control')
        return settled(page)
      }
      const near = await trackpadPinch(2)
      expect(near.size / start.size, 'the pinch asked for 2.00x').toBeGreaterThan(1.8)
      expect(near.size / start.size, 'the pinch asked for 2.00x').toBeLessThan(2.2)
      const back = await trackpadPinch(0.5)
      expect(Math.abs(back.size / start.size - 1), 'pinched back to the start').toBeLessThan(0.05)
    })
  }

  test('one mouse notch with Ctrl is a small step, and + goes on from where it stopped', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const { x, y } = await open(page)
    const start = await settled(page)
    await page.mouse.move(x, y)
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, -100)
    await page.keyboard.up('Control')
    const notch = await settled(page)
    expect(notch.size / start.size, 'Ctrl + one notch did not zoom').toBeGreaterThan(1.1)
    expect(notch.size / start.size, 'Ctrl + one notch jumped').toBeLessThanOrEqual(1.3)

    // The + button and the pinch write the same property, so neither undoes the other.
    await page.getByRole('button', { name: 'Zoom in' }).click()
    const pressed = await settled(page)
    expect(pressed.size / notch.size, '+ after a zoom').toBeGreaterThan(1.2)
    expect(pressed.size / notch.size, '+ after a zoom').toBeLessThan(1.32)
  })

  test('Page Down and Page Up still zoom the focused garment, and Page Up comes back', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const { x, y } = await open(page)
    const start = await settled(page)
    // A real click is what gives model-viewer the keys (audit-guards.spec.ts, AC-14).
    await page.mouse.click(x, y)
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.tagName))
      .toBe('MODEL-VIEWER')
    for (let i = 0; i < 6; i++) await page.keyboard.press('PageDown')
    const near = await settled(page)
    expect(near.size / start.size, 'Page Down did not zoom in').toBeGreaterThan(1.2)
    expect(await page.evaluate(() => window.scrollY), 'Page Down scrolled the page').toBe(0)
    for (let i = 0; i < 6; i++) await page.keyboard.press('PageUp')
    const back = await settled(page)
    expect(Math.abs(back.size / start.size - 1), 'Page Up did not come back').toBeLessThan(0.05)
  })
})

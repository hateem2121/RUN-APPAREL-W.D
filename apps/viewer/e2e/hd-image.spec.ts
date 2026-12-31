import { expect, type Page, test } from '@playwright/test'
import { slowDye } from './slowDye'
import { stageFallsBack } from './stage'

/**
 * The HD IMAGE button and its studio render (2026-09-27; in the 3D window since polish D9).
 *
 * The fixture gives THREE of five colours a render (wine, blush, lime — see
 * serve.mjs), because production has garments with renders on some colours only; a
 * fixture where every colour had one could never show the button's absence. Each render
 * has a screen-sized copy at its own `-screen.png` path (F16), so a test can tell which
 * of the two the page asked for.
 *
 * Every engine runs this, including the ones with no WebGL: the button lives in the
 * same row as the camera buttons, and in the poster branch it is the ONLY control in
 * that row — a device that cannot draw 3D is the one the picture helps most. Since D9 the
 * button does two jobs: WITH 3D it switches the window to the picture ("VIEW IN 3D" switches
 * back) and FULL SCREEN opens the full-screen view; WITHOUT 3D the window already holds the
 * picture, and the button opens the full-screen view, as before.
 */

const RENDER_PATH = '/fixtures/renders/'

const hdButton = (page: Page) => page.getByRole('button', { name: /^HD image/ })
const fullButton = (page: Page) => page.getByRole('button', { name: /^Full screen/ })
const view3d = (page: Page) => page.getByRole('button', { name: 'View in 3D' })

async function openReady(
  page: Page,
  colour = 'wine',
  waitUntil: 'load' | 'domcontentloaded' = 'load',
) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(`/n001/${colour}`, { waitUntil })
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

/**
 * The full-screen view, the way a visitor reaches it: with 3D, HD IMAGE and then FULL SCREEN
 * (D9); without, HD IMAGE opens it at once. Returns the button that opened it, which is the
 * one focus must come back to.
 */
async function openFull(page: Page) {
  const fallback = await stageFallsBack(page)
  await hdButton(page).click()
  if (fallback) return hdButton(page)
  await fullButton(page).click()
  return fullButton(page)
}

test('the button is on a colour with a render, and absent on one without', async ({ page }) => {
  await openReady(page, 'wine')
  await expect(hdButton(page)).toBeVisible()
  await expect(hdButton(page)).toBeEnabled()

  // Negative case: butter has no render, so there is nothing to offer.
  await page.goto('/n001/butter')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(hdButton(page)).toHaveCount(0)
})

/*
 * What the page downloads before anyone asks. The full render (1-3 MB) waits for intent, always.
 * With 3D, the window's screen-sized copy no longer does (owner's choice, 2 Dec 2026): it comes once
 * the garment is in, because a first tap on HD IMAGE used to find the window empty while it downloaded
 * (HdImageButton.tsx says how long). Never before the garment: the two must not compete.
 */
test('the full render waits for intent; with 3D the window’s picture comes once the garment is in', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __garmentIn: number }
    w.__garmentIn = -1
    document.addEventListener(
      'load',
      (event) => {
        if ((event.target as Element | null)?.tagName === 'MODEL-VIEWER' && w.__garmentIn < 0)
          w.__garmentIn = performance.now()
      },
      true,
    )
  })
  const renderRequests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes(RENDER_PATH)) renderRequests.push(request.url())
  })
  await openReady(page, 'wine')
  await expect(hdButton(page)).toBeVisible()
  // Without 3D the window's own picture IS the screen-sized copy (polish D9, and the "stands in
  // for the poster" test below), so it arrives with the page; there only the full render waits for
  // intent. CI's Firefox has no WebGL (e2e/stage.ts): this failed there on PR #128 and passed on a
  // Mac, whose Firefox draws 3D.
  const fallback = await stageFallsBack(page)
  const full = () => renderRequests.filter((url) => !url.endsWith('-screen.png'))
  if (!fallback) {
    await expect
      .poll(() => renderRequests.length, {
        message: 'the window’s picture was not fetched once the garment was in',
        timeout: 30_000,
      })
      .toBeGreaterThan(0)
    expect(renderRequests).toEqual([expect.stringMatching(/n001-wine-screen\.png$/)])
    const order = await page.evaluate(async () => {
      const w = window as unknown as { __garmentIn: number }
      for (let i = 0; i < 100; i++) {
        const entry = performance
          .getEntriesByType('resource')
          .find((e) => e.name.endsWith('n001-wine-screen.png'))
        if (entry) return { garmentIn: w.__garmentIn, asked: entry.startTime }
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      return { garmentIn: w.__garmentIn, asked: -1 }
    })
    expect(order.garmentIn, 'the 3D garment never loaded').toBeGreaterThan(0)
    expect(order.asked, 'the picture was fetched before the garment was in').toBeGreaterThanOrEqual(
      order.garmentIn,
    )
  }
  // Give any eager preload the chance to show itself before asserting there was none.
  await page.waitForTimeout(1000)
  expect(full(), 'the full render was fetched before anyone asked for it').toEqual([])

  if (fallback) {
    // Without 3D, intent on the button warms the full render.
    await hdButton(page).hover()
    await expect.poll(() => full().length).toBeGreaterThan(0)
    expect(full()[0]).toMatch(/n001-wine\.png$/)
  }
})

test('opens full screen, closes on Escape, and gives focus back to the button', async ({
  page,
}) => {
  await openReady(page, 'wine')
  const opener = await openFull(page)

  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Studio render: Velocity Performance Tee in Wine')
  const picture = dialog.locator('.hd-image__render')
  await expect(picture).toHaveAttribute('data-loaded', 'true')
  expect(await picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1200)

  // Full screen, not a small lightbox: the dialog covers the viewport.
  const size = page.viewportSize()
  const box = await dialog.boundingBox()
  expect(box?.width).toBeCloseTo(size?.width ?? 0, 0)
  expect(box?.height).toBeCloseTo(size?.height ?? 0, 0)

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(opener).toBeFocused()
})

test('the arrows step through the colours WITH renders and move the page with them', async ({
  page,
}) => {
  await openReady(page, 'wine')
  await openFull(page)
  const dialog = page.getByRole('dialog')

  await dialog.getByRole('button', { name: 'Next colour: Pebble / Optic White' }).click()
  await expect(dialog).toContainText('in Pebble / Optic White')
  await expect(page).toHaveURL(/\/n001\/blush$/)

  // Butter has no render, so the next step skips it.
  await dialog.getByRole('button', { name: 'Next colour: Lime' }).click()
  await expect(dialog).toContainText('in Lime')
  await expect(page).toHaveURL(/\/n001\/lime$/)

  // The keyboard route wraps round: Lime → Wine.
  await page.keyboard.press('ArrowRight')
  await expect(dialog).toContainText('in Wine')

  await dialog.getByRole('button', { name: 'Close the studio render' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(/\/n001\/wine$/)
})

/*
 * A key pressed before the view has focus. base-ui moves focus in a frame after the view opens,
 * and a key in that frame lands on the button behind it: the factory photo viewer lost such a
 * press in CI's image and blocked a deploy (#270). Here the key is sent to that button on purpose,
 * in every engine, so the test does not depend on how fast focus arrives. The button is held
 * before the view opens, because the view then hides the page from the accessibility tree.
 */
test('an arrow pressed before the view has focus still steps the colours', async ({ page }) => {
  await openReady(page, 'wine')
  const fallback = await stageFallsBack(page)
  await hdButton(page).click()
  const opener = await (fallback ? hdButton(page) : fullButton(page)).elementHandle()
  if (!fallback) await fullButton(page).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('in Wine')

  await opener?.evaluate((button) =>
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })),
  )
  await expect(dialog).toContainText('in Pebble / Optic White')
})

test('zooms with the wheel and with a double-click, and never past the frame', async ({
  page,
  isMobile,
}) => {
  // Playwright cannot turn a mouse wheel in mobile WebKit; the phone path is the
  // double-TAP test below.
  test.skip(isMobile, 'no mouse wheel on a phone')
  await openReady(page, 'wine')
  await openFull(page)
  const viewport = page.locator('.hd-image__viewport')
  const layer = page.locator('.hd-image__layer')
  await expect(page.locator('.hd-image__render')).toHaveAttribute('data-loaded', 'true')
  const scale = () =>
    layer.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a as number)

  expect(await scale()).toBe(1)
  const vb = await viewport.boundingBox()
  if (!vb) throw new Error('no picture frame')
  await page.mouse.move(vb.x + vb.width / 2, vb.y + vb.height / 3)
  await page.mouse.wheel(0, -400)
  await expect.poll(scale).toBeGreaterThan(1)

  // Zoomed out as far as it goes is the fitted picture, not smaller.
  await page.mouse.wheel(0, 4000)
  await expect.poll(scale).toBe(1)

  await viewport.dblclick({ position: { x: vb.width / 2, y: vb.height / 3 } })
  await expect.poll(scale).toBeCloseTo(2.5, 2)
  await viewport.dblclick({ position: { x: vb.width / 2, y: vb.height / 3 } })
  await expect.poll(scale).toBe(1)
})

/*
 * The same fingers, the same law as the 3D garment (packages/shared/src/pinchZoom.ts; owner, 24 Dec
 * 2026): a trackpad pinch to 2x drew the picture 1.11x before. Whole wheel numbers, because
 * Playwright's WebKit drops a fraction.
 */
test('a trackpad pinch to 2x draws the picture twice as large, and one Ctrl notch at most 1.3x', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'no mouse wheel on a phone')
  await openReady(page, 'wine')
  await openFull(page)
  await expect(page.locator('.hd-image__render')).toHaveAttribute('data-loaded', 'true')
  const scale = () =>
    page
      .locator('.hd-image__layer')
      .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a as number)
  const box = await page.locator('.hd-image__viewport').boundingBox()
  if (!box) throw new Error('no picture frame')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3)

  await page.keyboard.down('Control')
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, -7)
  await expect.poll(scale, { message: 'the pinch asked for 2.01x' }).toBeCloseTo(2.01, 1)
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 7)
  await expect.poll(scale, { message: 'pinched back' }).toBeCloseTo(1, 1)

  await page.mouse.wheel(0, 4000)
  await expect.poll(scale).toBe(1)
  await page.mouse.wheel(0, -100)
  await expect.poll(scale, { message: 'Ctrl + one mouse notch' }).toBeCloseTo(1.25, 2)
  await page.keyboard.up('Control')
})

test('a double-tap zooms in at the finger, and a second one zooms back out', async ({
  page,
  isMobile,
}) => {
  // Touch only: this is the pointer-event path, not the browser's dblclick.
  test.skip(!isMobile, 'a double-TAP needs a touch screen')
  await openReady(page, 'wine')
  await openFull(page)
  const viewport = page.locator('.hd-image__viewport')
  const layer = page.locator('.hd-image__layer')
  await expect(page.locator('.hd-image__render')).toHaveAttribute('data-loaded', 'true')
  const scale = () =>
    layer.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a as number)
  const vb = await viewport.boundingBox()
  if (!vb) throw new Error('no picture frame')
  const at = { x: vb.width / 2, y: vb.height / 3 }

  await viewport.tap({ position: at })
  await viewport.tap({ position: at })
  await expect.poll(scale).toBeCloseTo(2.5, 2)
  // iOS Safari can follow a touch double-tap with its own dblclick; Playwright never
  // sends one, so the test does. It must not undo the zoom (HdImageDialog.tsx).
  await viewport.dispatchEvent('dblclick', { clientX: vb.x + at.x, clientY: vb.y + at.y })
  await page.waitForTimeout(300)
  expect(await scale()).toBeCloseTo(2.5, 2)
  await viewport.tap({ position: at })
  await viewport.tap({ position: at })
  await expect.poll(scale).toBe(1)
})

test('a tap on the empty space round the picture closes it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openReady(page, 'wine')
  await openFull(page)
  const frame = page.locator('.hd-image__frame')
  await expect(page.locator('.hd-image__render')).toHaveAttribute('data-loaded', 'true')
  // A 4:5 picture in a wide frame leaves empty space on both sides.
  await frame.click({ position: { x: 8, y: 100 } })
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('in landscape the whole picture fits on screen', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await openReady(page, 'wine')
  await openFull(page)
  /*
   * ⚠️ WAIT FOR THE SETTLED FRAME, NOT THE FIRST ONE. The dialog is a lazy chunk with its
   * own stylesheet (hd-image.css), and its code can render before that sheet arrives. The
   * frame is then measured unstyled — 26px tall — and a ResizeObserver corrects it when
   * the sheet lands. Reading the box straight after the click raced that correction: it
   * failed once in Firefox under a full-suite run (2026-09-28, "Received: 26") and passed
   * 10/10 alone. Reproduced on every engine by holding back only that stylesheet for
   * 1.5 s (with the service worker blocked, or the delay never applies): exactly 26 again.
   * A picture that STAYS too small still fails here, when the poll times out.
   */
  const viewport = page.locator('.hd-image__viewport')
  await expect
    .poll(async () => (await viewport.boundingBox())?.height ?? 0, {
      message: 'the picture never grew to its fitted size',
    })
    .toBeGreaterThan(200)
  const picture = await viewport.boundingBox()
  expect(picture, 'no picture frame').not.toBeNull()
  if (!picture) return
  expect(picture.y).toBeGreaterThanOrEqual(0)
  expect(picture.y + picture.height).toBeLessThanOrEqual(390)
  expect(picture.height).toBeGreaterThan(200)
  // The render's own 4:5 shape, kept.
  expect(picture.width / picture.height).toBeCloseTo(1200 / 1500, 1)
})

/**
 * On narrow phones (320px, 375px), the camera views pill and HD IMAGE button share Row 1,
 * while the inline inspection pill (- / + / Reset / Move) wraps cleanly onto Row 2 without
 * overflowing the plinth or wrapping any button label.
 */
for (const width of [320, 375] as const) {
  test(`the control rows fit cleanly within the plinth at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 })
    await openReady(page, 'wine')
    await expect(hdButton(page)).toBeVisible()
    const measured = await page.evaluate(() => {
      const row = document.querySelector('.stage__controls') as HTMLElement
      const buttons = [...row.querySelectorAll('button')].map((b) => b.getBoundingClientRect())
      const plinth = (
        document.querySelector('.stage__plinth') as HTMLElement
      ).getBoundingClientRect()
      const views = row.querySelector('.stage__views')?.getBoundingClientRect()
      const hd = row.querySelector('.hd-image-btn')?.getBoundingClientRect()
      const box = [...row.children].map((c) => c.getBoundingClientRect())
      return {
        row1Tops: [views, hd].filter(Boolean).map((b) => Math.round(b!.top)),
        row1Bottoms: [views, hd].filter(Boolean).map((b) => Math.round(b!.bottom)),
        tops: [...new Set(box.map((b) => Math.round(b.top)))],
        // The PILLS against the plinth, not the row against the page: the row was
        // once 318px in a 301px plinth and still "fit the page" by the gutter.
        left: Math.min(...box.map((b) => b.left)) - plinth.left,
        right: plinth.right - Math.max(...box.map((b) => b.right)),
        docWidth: document.documentElement.clientWidth,
        labelsWrap: buttons.some((b) => b.height > 60),
      }
    })
    expect(
      [...new Set(measured.row1Tops)],
      'views and HD button sit on different rows',
    ).toHaveLength(1)
    expect(
      [...new Set(measured.row1Bottoms)],
      'views and HD button are not the same height',
    ).toHaveLength(1)
    expect(measured.tops.length, 'controls wrapped beyond 2 rows').toBeLessThanOrEqual(2)
    expect(measured.labelsWrap, 'a label wrapped inside its button').toBe(false)
    expect(measured.left, 'a pill hangs out of the plinth on the left').toBeGreaterThanOrEqual(0)
    expect(measured.right, 'a pill hangs out of the plinth on the right').toBeGreaterThanOrEqual(0)
  })
}

/*
 * Polish F2 (2026-10-04): with smooth scroll on, a wheel over the open picture slid the page from
 * 0 to 1,200px behind it, so the visitor closed the picture somewhere else. base-ui holds the page
 * with `overflow: hidden`, which stops a person but not Lenis's `scrollTo`; Lenis now hands the
 * wheel back to the browser while the page is held (packages/shared/src/pageHold.ts). Run AS A
 * HUMAN, because under automation smooth scroll is off and the page would hold still regardless.
 */
test('a wheel over the open picture leaves the page behind it where it was', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'a phone has no wheel')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(`Object.defineProperty(Navigator.prototype, 'webdriver', {
    get: () => false,
    configurable: true,
  })`)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/n001/wine')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => document.documentElement.classList.contains('lenis')), {
      message: 'Lenis never started, so this would pass with the fix deleted',
      timeout: 10_000,
    })
    .toBe(true)
  // base-ui's lock can move the page's position from <html> onto <body>, so read both.
  const scrollY = () => page.evaluate(() => Math.round(window.scrollY + document.body.scrollTop))

  await openFull(page)
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          [document.documentElement.style.overflowY, document.body.style.overflowY].some((v) =>
            /^(?:hidden|clip)$/.test(v),
          ),
        ),
      { message: 'base-ui never held the page, so there is nothing for Lenis to honour' },
    )
    .toBe(true)
  // Measured with the picture open, once the page is still: the click first scrolled the button
  // into view, and since #876's top scroll padding (the 52px header + 16px) WebKit finished that
  // scroll after a first reading: 223 then 155, 68px, with no wheel involved (PR #907's CI,
  // 16 Dec 2026). A wheel slide moves the page AFTER this, so the check below still bites.
  let settled = Number.NaN
  await expect
    .poll(
      async () => {
        const before = await scrollY()
        await page.waitForTimeout(400)
        const after = await scrollY()
        const still = after === before && after === settled
        settled = after
        return still
      },
      { message: 'the page never came to rest after the picture opened', timeout: 10_000 },
    )
    .toBe(true)
  const start = await scrollY()
  await page.mouse.move(640, 450)
  await page.mouse.wheel(0, 1200)
  // Longer than the 1.1 s glide, so a slow one cannot hide inside the wait.
  await page.waitForTimeout(1500)
  expect(await scrollY(), 'the page slid behind the open picture').toBe(start)
})

/*
 * POLISH D9 (owner-approved 2026-10-03): the picture in the 3D window. With 3D only: without it
 * the window already holds the picture (the last test below), and these are skipped there.
 */
test.describe('HD IMAGE shows the picture in the 3D window (D9)', () => {
  const picture = (page: Page) => page.locator('.stage__hd')
  const modelVisibility = (page: Page) =>
    page.locator('model-viewer').evaluate((el) => getComputedStyle(el).visibility)

  test('the window shows the picture, and VIEW IN 3D brings the garment back', async ({ page }) => {
    await openReady(page, 'wine')
    test.skip(await stageFallsBack(page), 'no 3D here: the window is the picture already')
    await expect(page.locator('model-viewer')).toHaveCount(1)

    // By keyboard: the switch is one element in both states, so focus must stay on it (WebKit
    // on a Mac does not focus a button on a mouse click, so a click could not show this).
    await hdButton(page).focus()
    await page.keyboard.press('Enter')
    await expect(picture(page)).toBeVisible()
    await expect(picture(page)).toHaveAttribute('src', /n001-wine-screen\.png$/)
    await expect(picture(page)).toHaveAttribute(
      'alt',
      'Velocity Performance Tee in Wine, studio render',
    )
    // POLLED out of caution. Under reduced motion every property carried a 0.01 ms transition (MO-03),
    // so this `visibility` landed one frame after the attribute (read the same frame, 2026-10-04):
    // a visible empty window on the way back, fixed 2 Dec 2026 (the next test reads every frame).
    await expect
      .poll(() => modelVisibility(page), { message: 'the garment still shows under the picture' })
      .toBe('hidden')
    await expect(page.getByRole('group', { name: 'Camera positions' })).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Product picture' })).toBeVisible()
    await expect(view3d(page), 'focus left the switch').toBeFocused()
    await expect(fullButton(page)).toBeVisible()

    await page.keyboard.press('Enter')
    await expect(picture(page)).toHaveCount(0)
    await expect.poll(() => modelVisibility(page)).toBe('visible')
    await expect(page.getByRole('group', { name: 'Camera positions' })).toBeVisible()
    await expect(hdButton(page), 'focus left the switch').toBeFocused()
    await expect(fullButton(page)).toHaveCount(0)
  })

  /*
   * ⚠️ THE WINDOW WAS EMPTY FOR A FRAME AFTER "VIEW IN 3D" (found 2 Dec 2026). Under reduced motion
   * base.css gives every element `transition-duration: 0.01ms`, and `transition-property` starts as
   * `all`, so the garment's `visibility` was a transition, and a `visibility` transition keeps its old
   * value for its first frame (MDN "visibility", Interpolation). The picture went, and the garment
   * came one frame later: 6 of 6 runs in every engine; Chrome's own screencast showed the empty
   * window 30 ms after the click. page.css now turns that transition off on the way back.
   * The way IN must not empty it either: the picture is decoded off the main thread and drawn a frame
   * late, and with the garment gone at once Chrome's screencast showed an empty window there instead
   * (6 of 6). So the garment may go only once the picture can be drawn: Stage.tsx waits for its
   * `decode()` (since #570), and this reads that decode for itself, from the moment the picture
   * enters the page. ⚠️ NOT "the garment is still there in the picture's first frame": that held
   * until #570, and then failed twice in CI's WebKit, where the picture, fetched early, could already
   * be drawn by its first frame, so the garment rightly went at once.
   * Read inside the page on every animation frame: a screenshot is too slow to see one frame in
   * Chromium or WebKit. What is read is what the frame paints (a transition does not move within
   * a frame).
   */
  test('the window is never empty: the garment comes back with the frame the picture goes, and goes only once the picture can be drawn', async ({
    page,
  }) => {
    await openReady(page, 'wine')
    expect(
      await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches),
      'reduced motion was not actually emulated, so the 0.01 ms transitions are not there to find',
    ).toBe(true)
    test.skip(await stageFallsBack(page), 'no 3D here: the window is the picture already')
    await expect(page.locator('model-viewer')).toHaveCount(1)

    type Frame = { picture: boolean; drawable: boolean; garment: string }
    await page.evaluate(() => {
      const w = window as unknown as { __frames: Frame[]; __drawable: boolean }
      const garment = document.querySelector('model-viewer') as HTMLElement
      w.__frames = []
      w.__drawable = false
      // The picture's own decode, asked for the moment it enters the page (a MutationObserver runs
      // in the microtask right after the change): settled means it can be drawn.
      const asked = new WeakSet<HTMLImageElement>()
      new MutationObserver(() => {
        const img = document.querySelector('img.stage__hd') as HTMLImageElement | null
        if (!img || asked.has(img)) return
        asked.add(img)
        const settled = () => {
          w.__drawable = true
        }
        img.decode().then(settled, settled)
      }).observe(document.body, { childList: true, subtree: true })
      const read = () => {
        w.__frames.push({
          picture: document.querySelector('.stage__hd') !== null,
          drawable: w.__drawable,
          garment: getComputedStyle(garment).visibility,
        })
        if (w.__frames.length < 3000) requestAnimationFrame(read)
      }
      requestAnimationFrame(read)
    })
    const frames = () => page.evaluate(() => (window as unknown as { __frames: Frame[] }).__frames)
    /** The index of the last frame read with the picture up, or -1. */
    const lastWithPicture = (all: Frame[]) => {
      for (let i = all.length - 1; i >= 0; i--) if (all[i]?.picture) return i
      return -1
    }
    /** Frames read since the last one with the picture (all of them while it never showed). */
    const framesWithout = async () => {
      const all = await frames()
      return all.length - 1 - lastWithPicture(all)
    }

    await expect
      .poll(framesWithout, { message: 'no frame was read before the press' })
      .toBeGreaterThan(3)
    await hdButton(page).click()
    await expect(picture(page)).toBeVisible()
    await expect
      .poll(async () => (await frames()).filter((frame) => frame.picture).length, {
        message: 'no frame was read with the picture up',
      })
      .toBeGreaterThan(3)
    await view3d(page).click()
    await expect(picture(page)).toHaveCount(0)
    await expect
      .poll(framesWithout, { message: 'no frame was read after VIEW IN 3D' })
      .toBeGreaterThan(3)

    const all = await frames()
    const opened = all.findIndex((frame) => frame.picture)
    const closed = lastWithPicture(all) + 1
    const garment = (from: number, to: number) => all.slice(from, to).map((frame) => frame.garment)
    expect(garment(0, opened), 'the garment was not showing before HD IMAGE').not.toContain(
      'hidden',
    )
    // Soft, so one run reports both switches. The way in: the garment goes only once the picture can
    // be drawn, then stays gone.
    const underPicture = garment(opened, closed)
    const hiddenFrom = underPicture.indexOf('hidden')
    expect
      .soft(
        all.slice(opened, closed).filter((frame) => frame.garment === 'hidden' && !frame.drawable)
          .length,
        'HD IMAGE hid the garment before the picture could be drawn: the window was empty',
      )
      .toBe(0)
    expect.soft(hiddenFrom, 'the garment never went under the picture').toBeGreaterThanOrEqual(0)
    expect
      .soft(underPicture.slice(Math.max(hiddenFrom, 0)), 'the garment came back under the picture')
      .not.toContain('visible')
    expect
      .soft(
        garment(closed, all.length),
        'VIEW IN 3D left the window empty: the picture had gone and the garment was still hidden',
      )
      .not.toContain('hidden')
  })

  /*
   * ⚠️ A PICTURE STILL ON ITS WAY LEFT THE WINDOW EMPTY (owner's choice to fix, 2 Dec 2026). HD IMAGE
   * hid the garment at once, so until the picture arrived the window showed nothing: on the live page
   * with a phone-sized window, about 0.5 s on Wi-Fi and about 1.7 s on Lighthouse's "Slow 4G" for a
   * first tap. Stage.tsx now keeps the garment until the picture can be drawn. Here the picture is
   * held back until the test lets it through, and every animation frame is read meanwhile.
   * Service workers blocked: the production build installs `/sw.js`, and in WebKit a page it controls
   * stops reaching `page.route` (as the describe block further down says).
   */
  test.describe(() => {
    test.use({ serviceWorkers: 'block' })

    test('a picture still on its way: the garment stays in the window until the picture can be drawn', async ({
      page,
    }) => {
      let letThrough = () => {}
      const held = new Promise<void>((resolve) => {
        letThrough = resolve
      })
      await page.route(/\/fixtures\/renders\/n001-wine-screen\.png$/, async (route) => {
        await held
        await route.continue()
      })
      // Not "load": without 3D (CI's Firefox) the stage draws this held picture at once, and the
      // page's load event waits for it, so the visit never "loads" (CI run 50244701184, both tries).
      await openReady(page, 'wine', 'domcontentloaded')
      test.skip(await stageFallsBack(page), 'no 3D here: the window is the picture already')
      await page.waitForFunction(
        () =>
          (document.querySelector('model-viewer') as (HTMLElement & { loaded?: boolean }) | null)
            ?.loaded === true,
        undefined,
        { timeout: 30_000 },
      )

      type Frame = { picture: boolean; arrived: boolean; garment: string }
      await page.evaluate(() => {
        const w = window as unknown as { __frames: Frame[] }
        const garment = document.querySelector('model-viewer') as HTMLElement
        w.__frames = []
        const read = () => {
          const img = document.querySelector('img.stage__hd') as HTMLImageElement | null
          w.__frames.push({
            picture: img !== null,
            arrived: img?.complete === true && img.naturalWidth > 0,
            garment: getComputedStyle(garment).visibility,
          })
          if (w.__frames.length < 3000) requestAnimationFrame(read)
        }
        requestAnimationFrame(read)
      })
      const frames = () =>
        page.evaluate(() => (window as unknown as { __frames: Frame[] }).__frames)
      const waiting = async () =>
        (await frames()).filter((frame) => frame.picture && !frame.arrived)

      await hdButton(page).click()
      await expect(picture(page)).toBeAttached()
      await expect
        .poll(async () => (await waiting()).length, { message: 'the picture never had to wait' })
        .toBeGreaterThan(10)
      letThrough()
      await expect
        .poll(async () => (await frames()).at(-1)?.garment, {
          message: 'the garment never went under the picture once it had arrived',
        })
        .toBe('hidden')
      expect(
        (await waiting()).map((frame) => frame.garment),
        'the window was empty while the picture was on its way: the garment had gone',
      ).not.toContain('hidden')
    })
  })

  /*
   * ⚠️ A TRANSLATED PAGE CRASHED HERE (PostHog replay, 2026-10-08). A buyer's iPhone had Safari
   * translate the page into Spanish ("HD IMAGEN"); the tap swapped the label's words, React went to
   * remove the English text node the translation had already replaced, the browser threw
   * NotFoundError ("The object can not be found here.") and the error boundary took the garment
   * away (facebook/react#11538). This plants what a browser's translation does — every text node in
   * the button swapped for a new one — and taps both ways.
   */
  test('a page the browser has translated still switches both ways', async ({ page }) => {
    await openReady(page, 'wine')
    test.skip(await stageFallsBack(page), 'no 3D here: the window is the picture already')
    const translate = (button: ReturnType<typeof hdButton>) =>
      button.evaluate((el) => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
        const words: Text[] = []
        while (walker.nextNode()) words.push(walker.currentNode as Text)
        for (const word of words) word.replaceWith(document.createTextNode(`${word.data}·es`))
        return words.length
      })

    expect(await translate(hdButton(page)), 'the planted translation changed nothing').toBe(2)
    await hdButton(page).click()
    await expect(picture(page), 'the switch crashed the page').toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    expect(await translate(view3d(page)), 'the planted translation changed nothing').toBe(2)
    await view3d(page).click()
    await expect(picture(page)).toHaveCount(0)
    await expect(hdButton(page), 'the way back crashed the page').toBeVisible()
  })

  test('with motion allowed, the switch runs as a view transition and still lands', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown }
      const original = doc.startViewTransition?.bind(doc)
      ;(window as unknown as { __vt: number }).__vt = 0
      if (original)
        doc.startViewTransition = (cb: () => void) => {
          ;(window as unknown as { __vt: number }).__vt++
          return original(cb)
        }
    })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    test.skip(await stageFallsBack(page), 'no 3D here: the window is the picture already')
    const supported = await page.evaluate(() => 'startViewTransition' in document)
    await hdButton(page).click()
    await expect(picture(page)).toBeVisible()
    await view3d(page).click()
    await expect(picture(page)).toHaveCount(0)
    const used = await page.evaluate(() => (window as unknown as { __vt: number }).__vt)
    // Where the browser has the API, both switches go through it; where not, they are instant.
    expect(used).toBe(supported ? 2 : 0)
  })

  test('the colour dots switch the picture, and a colour with none goes back to 3D', async ({
    page,
  }) => {
    await openReady(page, 'wine')
    test.skip(await stageFallsBack(page), 'no 3D here: the window is the picture already')
    await hdButton(page).click()
    await expect(picture(page)).toHaveAttribute('src', /n001-wine-screen\.png$/)

    await page.getByRole('tab', { name: /Lime/ }).click()
    await expect(picture(page)).toHaveAttribute('src', /n001-lime-screen\.png$/)

    // Butter has no render: no picture to show, and no button to offer one.
    await page.getByRole('tab', { name: /Butter/ }).click()
    await expect(picture(page)).toHaveCount(0)
    await expect(hdButton(page)).toHaveCount(0)
    await expect(page.getByRole('group', { name: 'Camera positions' })).toBeVisible()

    // Back on a colour with a render, the garment stays: the picture waits for the button.
    await page.getByRole('tab', { name: /Wine/ }).click()
    await expect(hdButton(page)).toBeVisible()
    await expect(picture(page)).toHaveCount(0)
  })

  test('the window asks for the screen-sized copy; only FULL SCREEN asks for the full render', async ({
    page,
  }) => {
    const asked: string[] = []
    page.on('request', (request) => {
      if (request.url().includes(RENDER_PATH)) asked.push(new URL(request.url()).pathname)
    })
    await openReady(page, 'wine')
    test.skip(await stageFallsBack(page), 'no 3D here: the window is the picture already')
    await hdButton(page).click()
    await expect(picture(page)).toBeVisible()
    await page.waitForTimeout(500)
    expect(asked, 'the window fetched the full render').not.toContain(`${RENDER_PATH}n001-wine.png`)
    expect(asked).toContain(`${RENDER_PATH}n001-wine-screen.png`)

    await fullButton(page).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect.poll(() => asked).toContain(`${RENDER_PATH}n001-wine.png`)
  })

  for (const width of [320, 375] as const) {
    test(`with the picture showing, the row stays one row at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 })
      await openReady(page, 'wine')
      test.skip(await stageFallsBack(page), 'no 3D here: the window is the picture already')
      await hdButton(page).click()
      await expect(view3d(page)).toBeVisible()
      const measure = () =>
        page.evaluate(() => {
          const row = document.querySelector('.stage__controls') as HTMLElement
          const plinth = (
            document.querySelector('.stage__plinth') as HTMLElement
          ).getBoundingClientRect()
          const box = [...row.children].map((c) => c.getBoundingClientRect())
          return {
            tops: [...new Set(box.map((b) => Math.round(b.top)))],
            left: Math.min(...box.map((b) => b.left)) - plinth.left,
            right: plinth.right - Math.max(...box.map((b) => b.right)),
            labelsWrap: box.some((b) => b.height > 60),
          }
        })
      /*
       * POLLED: the row's words are sized by a CONTAINER query (`.hd-image-btn__more`), which
       * WebKit, like Firefox, can apply a frame after the buttons change. Read in the same frame
       * as the switch, WebKit reported two rows at 375px while the settled page showed one
       * (screenshot, 2026-10-04). A row that truly wraps still fails when the poll times out.
       */
      await expect
        .poll(async () => (await measure()).tops.length, {
          message: 'FULL SCREEN and VIEW IN 3D sit on more than one row',
        })
        .toBe(1)
      const m = await measure()
      expect(m.labelsWrap, 'a label wrapped inside its button').toBe(false)
      expect(m.left).toBeGreaterThanOrEqual(0)
      expect(m.right).toBeGreaterThanOrEqual(0)
    })
  }
})

/*
 * "If the 3D can't load, the HD picture can stand in for it" (D9, second check). N002 has no
 * model, so every engine lands in the no-3D state: the window draws the colour's screen-sized
 * copy instead of its poster, except under Save-Data, which keeps the ~34 KB poster.
 */
test('without 3D the screen-sized HD copy stands in for the poster, but not under Save-Data', async ({
  page,
}) => {
  await page.goto('/n002/wine')
  await expect(page.locator('.stage__error:not([hidden])')).toBeVisible()
  await expect(page.locator('.stage__picture')).toHaveAttribute('src', /n001-wine-screen\.png$/)

  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: true },
    })
  })
  await page.goto('/n002/wine')
  await expect(page.locator('.stage__error:not([hidden])')).toBeVisible()
  await expect(page.locator('.stage__picture')).toHaveAttribute('src', /-poster\.webp$/)
})

/**
 * The full-screen view's code refused by the network (2026-10-14).
 *
 * ⚠️ MEASURED BEFORE THE FIX: this exact plant replaced the whole garment page with "This
 * reference is no longer live" — `lazy()` threw, and the page-wide ErrorBoundary drew the 404
 * screen. Patchy mobile data does it, and so does a page left open across a deploy. Since then
 * the button's own boundary catches it, the garment stays, and a note offers the reload that
 * is the only thing able to fetch that code again.
 *
 * ⚠️ THE SERVICE WORKER IS BLOCKED FOR THIS TEST, OR THE PLANT IS NOT PLANTED. The worker
 * fetches `/assets/` itself (scripts/sw.mjs), and a `page.route` never sees that request: a
 * Chromium probe logged it, blocked nothing, and passed against the broken code. Chromium's
 * `context.route` does reach the worker's requests; WebKit's and Firefox's do not (measured
 * 2026-10-14: both opened the full-screen view with the "refused" file). The worker never
 * stores this file (dynamic imports are not precached), so with it out of the way the page
 * meets the failure exactly as a phone with no signal does. `refused` below is the proof.
 */
test.describe(() => {
  test.use({ serviceWorkers: 'block' })

  test('a full-screen view whose code never arrives leaves the garment where it was', async ({
    page,
    context,
  }) => {
    const reports: string[] = []
    page.on('console', (message) => {
      if (message.text().includes('hd-image-load-failed')) reports.push(message.text())
    })
    let refused = 0
    await context.route(/\/assets\/HdImageDialog-[^/]*\.js$/, (route) => {
      refused++
      return route.abort('internetdisconnected')
    })

    await openReady(page)
    const heading = await page.getByRole('heading', { level: 1 }).textContent()
    const opener = await openFull(page)

    const note = page.getByRole('alertdialog', { name: 'The full-screen picture did not load' })
    await expect(note).toBeVisible()
    expect(
      refused,
      'the plant must actually refuse the file, or this passes vacuously',
    ).toBeGreaterThan(0)
    // The garment page is still the garment page.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading ?? '')
    await expect(page.getByText(/not on our site|has no page here/i)).toHaveCount(0)
    await expect(page.getByText('[ PAGE ERROR ]')).toHaveCount(0)
    await expect(note.getByRole('button', { name: 'Reload Page' })).toBeEnabled()
    expect(reports, 'the failure is reported, not swallowed').toHaveLength(1)

    // Close goes back to the button, and a second tap shows the note again rather than nothing.
    await note.getByRole('button', { name: 'Close' }).click()
    await expect(note).toHaveCount(0)
    await expect(opener).toBeFocused()
    await opener.click()
    await expect(note).toBeVisible()
  })

  // Live, 30 Dec 2026: at 400% zoom the note began 7px above the screen (88px in Russian) with no way
  // to scroll, and at 390 x 844 it lay over 9 of the 23 controls the Tab key reached.
  for (const [path, width, height] of [
    ['/n001/wine', 320, 256],
    ['/ru/products/n001/wine', 320, 256],
    ['/n001/wine', 390, 844],
  ] as const)
    test(`the note that it did not load, ${path} at ${width}x${height}: read whole, and nothing is focused behind it`, async ({
      page,
      context,
    }) => {
      await context.route(/\/assets\/HdImageDialog-[^/]*\.js$/, (route) =>
        route.abort('internetdisconnected'),
      )
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      const fallback = await stageFallsBack(page)
      const buttons = page.locator('.hd-image-btn')
      if (!fallback) await buttons.click()
      const opener = page.locator('.hd-image-btn[aria-haspopup="dialog"]')
      await opener.click()
      const note = page.locator('.hd-image-failed')
      await expect(note).toBeVisible()

      const box = await note.evaluate((element) => {
        const { top, bottom } = element.getBoundingClientRect()
        element.scrollTop = 0
        const first = element.firstElementChild?.getBoundingClientRect().top ?? -1
        element.scrollTop = element.scrollHeight
        const last = element.lastElementChild?.getBoundingClientRect().bottom ?? Infinity
        return { top, bottom, first, last, screen: window.innerHeight }
      })
      for (const top of [box.top, box.first])
        expect(top, 'cut at the top').toBeGreaterThanOrEqual(0)
      for (const bottom of [box.bottom, box.last]) expect(bottom).toBeLessThanOrEqual(box.screen)

      for (let i = 0; i < 8; i++) {
        await page.keyboard.press('Tab')
        expect(
          await page.evaluate(() => {
            const on = document.activeElement
            return on === document.body || !!on?.closest('.hd-image-failed')
          }),
          `Tab ${i + 1} left the note for a control behind it`,
        ).toBe(true)
      }
      // Nothing behind it answers, so it is darker (31 Dec 2026): it was clear, and looked frozen.
      expect(
        await note.evaluate((el) => getComputedStyle(el, '::backdrop').backgroundColor),
      ).toMatch(/0\.5\)$/)
      await page.keyboard.press('Escape')
      await expect(note).toHaveCount(0)
      await expect(opener).toBeFocused()

      // A press inside the note's own edge keeps it; one on the darkened page closes it.
      if (height < 800) return
      await opener.click()
      await expect(note).toBeVisible()
      const at = await note.boundingBox()
      if (!at) throw new Error('the note has no box')
      await page.mouse.click(at.x + 4, at.y + 4)
      await expect(note).toBeVisible()
      await page.mouse.click(at.x + at.width / 2, at.y / 2)
      await expect(note).toHaveCount(0)
      await expect(opener).toBeFocused()
    })
})

/*
 * The HD picture in the 3D window changes colour with the dye (one colour change everywhere,
 * 2026-10-26; Stage.tsx, `keepHdCopy`). What would have to break: the old picture cut in one frame
 * (the layer must run across many frames), a dye that never ends or is left showing, the picture
 * left on the old colour, or a dye for a visitor who asked for less motion.
 */
test('the HD picture changes colour with the dye, and leaves nothing over it', async ({ page }) => {
  await openReady(page, 'wine')
  test.skip(await stageFallsBack(page), 'without 3D, HD IMAGE opens the full-screen view instead')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await hdButton(page).click()
  const picture = page.locator('.stage__hd')
  await expect(picture).toBeVisible()
  await picture.evaluate((img: HTMLImageElement) => img.decode())
  // CI's Linux WebKit drew 2 or 3 frames of the real one (PR #274); the timing tests hold its speed.
  await slowDye(page)
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number }
    w.__frames = 0
    const tick = () => {
      if (document.querySelector('.stage__hd-dye')?.hasAttribute('data-running')) w.__frames++
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  await page.getByRole('tab', { name: 'Pebble / Optic White' }).click()
  await expect(picture).toHaveAttribute('src', /blush/)
  const layer = page.locator('.stage__hd-dye')
  await expect(layer).not.toHaveAttribute('data-running', { timeout: 15000 })
  expect(
    await page.evaluate(() => (window as unknown as { __frames: number }).__frames),
    'the old picture was cut, not soaked away',
  ).toBeGreaterThan(5)
  expect(await layer.evaluate((element) => getComputedStyle(element).visibility)).toBe('hidden')
})

test('under reduced motion the HD picture changes colour at once', async ({ page }) => {
  await openReady(page, 'wine')
  test.skip(await stageFallsBack(page), 'without 3D, HD IMAGE opens the full-screen view instead')
  await hdButton(page).click()
  await expect(page.locator('.stage__hd')).toBeVisible()
  await page.evaluate(() => {
    const w = window as unknown as { __dyed: boolean }
    w.__dyed = false
    new MutationObserver(() => {
      if (document.querySelector('.stage__hd-dye[data-running]')) w.__dyed = true
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-running'] })
  })
  await page.getByRole('tab', { name: 'Pebble / Optic White' }).click()
  await expect(page.locator('.stage__hd')).toHaveAttribute('src', /blush/)
  await page.waitForTimeout(400)
  expect(await page.evaluate(() => (window as unknown as { __dyed: boolean }).__dyed)).toBe(false)
})

/*
 * The full-screen view changes colour with the dye too (owner, 2026-10-26: "Dye it too"). What
 * would have to break: the old picture cut in one frame, a layer that runs but shows nothing (a
 * blank copy), a dye left over the picture, one when the view first opens, one while zoomed in
 * (the copy is drawn fitted, so it would jump), or one for a visitor who asked for less motion.
 */
async function watchFullDye(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number; __inked: boolean; __started: boolean }
    w.__frames = 0
    w.__inked = false
    /*
     * Whether a dye STARTED is read from the attribute itself, by a MutationObserver, not by counting
     * frames. dyePlayer.ts sets `data-running` the moment a dye begins and clears it only from a
     * frame callback, and a frame runs only before a repaint: CI's software WebKit can paint nothing
     * for seconds (main run 43688095997, 15 Nov 2026: no frame from 1.9 s to 5.1 s). A dye that wrongly
     * ran inside such a stall would draw no frame in the 400 ms the "at once" tests wait, so "0 frames"
     * would read as "no dye" and pass. The frame count stays for what it measures: how many frames a real dye
     * was drawn over. Same recorder as the 3D window's reduced-motion test above.
     */
    w.__started = document.querySelector('.hd-image__dye[data-running]') !== null
    new MutationObserver(() => {
      if (document.querySelector('.hd-image__dye[data-running]')) w.__started = true
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-running'] })
    const tick = () => {
      const layer = document.querySelector<HTMLCanvasElement>('.hd-image__dye')
      if (layer?.hasAttribute('data-running')) {
        w.__frames++
        const pixels = layer.getContext('2d')?.getImageData(0, 0, layer.width, layer.height).data
        if (pixels?.some((value, i) => i % 4 === 3 && value > 0)) w.__inked = true
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}
const fullDye = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __frames: number; __inked: boolean; __started: boolean }
    return { frames: w.__frames, inked: w.__inked, started: w.__started }
  })

test('the full-screen view changes colour with the dye, and leaves nothing over it', async ({
  page,
}) => {
  await openReady(page, 'wine')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await openFull(page)
  const dialog = page.getByRole('dialog')
  const picture = dialog.locator('.hd-image__render')
  await expect(picture).toHaveAttribute('data-loaded', 'true')
  await slowDye(page)
  await watchFullDye(page)
  expect((await fullDye(page)).started, 'opening the view is not a colour change').toBe(false)

  await dialog.getByRole('button', { name: 'Next colour: Pebble / Optic White' }).click()
  await expect(picture).toHaveAttribute('src', /blush/)
  const layer = dialog.locator('.hd-image__dye')
  await expect(layer).toHaveAttribute('data-running', '', { timeout: 2000 })
  await expect(layer).not.toHaveAttribute('data-running', { timeout: 15000 })
  const seen = await fullDye(page)
  expect(seen.frames, 'the old picture was cut, not soaked away').toBeGreaterThan(5)
  expect(seen.inked, 'the dye ran over a blank layer').toBe(true)
  expect(await layer.evaluate((element) => getComputedStyle(element).visibility)).toBe('hidden')
  await expect(picture).toHaveAttribute('data-loaded', 'true')
})

test('zoomed in, the full-screen view changes colour at once', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the mouse double-click zooms here; the phone path is the double-tap test')
  await openReady(page, 'wine')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await openFull(page)
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('.hd-image__render')).toHaveAttribute('data-loaded', 'true')
  await dialog.locator('.hd-image__viewport').dblclick()
  await expect
    .poll(() =>
      dialog
        .locator('.hd-image__layer')
        .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a as number),
    )
    .toBeGreaterThan(1)
  await watchFullDye(page)
  await dialog.getByRole('button', { name: 'Next colour: Pebble / Optic White' }).click()
  await expect(dialog.locator('.hd-image__render')).toHaveAttribute('src', /blush/)
  await page.waitForTimeout(400)
  expect((await fullDye(page)).started, 'a dye ran while zoomed in').toBe(false)
})

test('under reduced motion the full-screen view changes colour at once', async ({ page }) => {
  await openReady(page, 'wine')
  await openFull(page)
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('.hd-image__render')).toHaveAttribute('data-loaded', 'true')
  await watchFullDye(page)
  await dialog.getByRole('button', { name: 'Next colour: Pebble / Optic White' }).click()
  await expect(dialog.locator('.hd-image__render')).toHaveAttribute('src', /blush/)
  await page.waitForTimeout(400)
  expect((await fullDye(page)).started, 'a dye ran under reduced motion').toBe(false)
})

test('single-pointer zoom, pan and reset buttons work, stay at least 44×44px, and never dismiss', async ({
  page,
}) => {
  await openReady(page, 'wine')
  await openFull(page)
  const dialog = page.getByRole('dialog')
  const layer = dialog.locator('.hd-image__layer')
  await expect(dialog.locator('.hd-image__render')).toHaveAttribute('data-loaded', 'true')

  const zoomIn = dialog.getByRole('button', { name: 'Zoom in' })
  const zoomOut = dialog.getByRole('button', { name: 'Zoom out' })
  const reset = dialog.getByRole('button', { name: 'Reset zoom' })
  const panLeft = dialog.getByRole('button', { name: 'Pan left' })
  const panRight = dialog.getByRole('button', { name: 'Pan right' })
  const panUp = dialog.getByRole('button', { name: 'Pan up' })
  const panDown = dialog.getByRole('button', { name: 'Pan down' })

  // Every control meets the 44×44px target floor (43.95 matches motion-and-layout.spec.ts:641:
  // Firefox reports 43.999969482421875 when a centered flex row places a 44px button on a
  // fractional x coordinate and float32 `right - left` loses one ULP).
  for (const button of [zoomIn, zoomOut, reset, panLeft, panRight, panUp, panDown]) {
    const rect = await button.boundingBox()
    expect(rect, 'control has no box').not.toBeNull()
    expect(rect?.width ?? 0).toBeGreaterThanOrEqual(43.95)
    expect(rect?.height ?? 0).toBeGreaterThanOrEqual(43.95)
  }

  // At scale 1, only Zoom in is enabled (others use aria-disabled="true", never HTML disabled).
  await expect(zoomIn).not.toHaveAttribute('aria-disabled')
  await expect(zoomIn).not.toHaveAttribute('disabled')
  for (const button of [zoomOut, reset, panLeft, panRight, panUp, panDown]) {
    await expect(button).toHaveAttribute('aria-disabled', 'true')
    await expect(button).not.toHaveAttribute('disabled')
  }

  const readMatrix = () =>
    layer.evaluate((el) => {
      const m = new DOMMatrix(getComputedStyle(el).transform)
      return { scale: m.a, x: m.e, y: m.f }
    })

  // Zoom in enables zoom out, reset, and all four pan directions.
  await zoomIn.click()
  await expect.poll(async () => (await readMatrix()).scale).toBeCloseTo(1.5, 2)
  for (const button of [zoomOut, reset, panLeft, panRight, panUp, panDown]) {
    await expect(button).not.toHaveAttribute('aria-disabled')
  }

  // Pan in all four directions.
  const centred = await readMatrix()
  await panLeft.click()
  await expect.poll(async () => (await readMatrix()).x).toBeGreaterThan(centred.x)
  await panRight.click()
  await expect.poll(async () => (await readMatrix()).x).toBeCloseTo(centred.x, 1)
  await panUp.click()
  await expect.poll(async () => (await readMatrix()).y).toBeGreaterThan(centred.y)
  await panDown.click()
  await expect.poll(async () => (await readMatrix()).y).toBeCloseTo(centred.y, 1)

  // Reset restores scale 1 and marks zoom out, reset, and pan buttons aria-disabled without closing.
  await reset.click()
  await expect.poll(async () => (await readMatrix()).scale).toBe(1)
  await expect(dialog).toBeVisible()
  for (const button of [zoomOut, reset, panLeft, panRight, panUp, panDown]) {
    await expect(button).toHaveAttribute('aria-disabled', 'true')
  }
})

test('keyboard activation of Reset and limit buttons keeps focus inside the dialog', async ({
  page,
}) => {
  await openReady(page, 'wine')
  await openFull(page)
  const dialog = page.getByRole('dialog')
  const layer = dialog.locator('.hd-image__layer')
  await expect(dialog.locator('.hd-image__render')).toHaveAttribute('data-loaded', 'true')

  const zoomIn = dialog.getByRole('button', { name: 'Zoom in' })
  const reset = dialog.getByRole('button', { name: 'Reset zoom' })
  const panLeft = dialog.getByRole('button', { name: 'Pan left' })

  const activeInsideDialog = () =>
    page.evaluate(() => {
      const active = document.activeElement
      const dlg = document.querySelector('[role="dialog"]')
      return {
        isBody: active === document.body,
        inDialog: Boolean(active && dlg?.contains(active)),
        label: active?.getAttribute('aria-label') ?? null,
      }
    })

  // Activate Zoom in via keyboard (Enter) until it hits MAX_SCALE and becomes aria-disabled.
  await zoomIn.focus()
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Enter')
  }
  await expect(zoomIn).toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Space')
  const atCeiling = await activeInsideDialog()
  expect(atCeiling.isBody, 'focus dropped to document.body at Zoom in limit').toBe(false)
  expect(atCeiling.inDialog, 'focus escaped the dialog at Zoom in limit').toBe(true)
  expect(atCeiling.label).toBe('Zoom in')

  // Activate Pan left via keyboard (Space) until it hits the left edge.
  await panLeft.focus()
  for (let i = 0; i < 40; i++) {
    const disabled = await panLeft.getAttribute('aria-disabled')
    if (disabled === 'true') break
    await page.keyboard.press('Space')
  }
  await expect(panLeft).toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Enter')
  const atPanEdge = await activeInsideDialog()
  expect(atPanEdge.isBody, 'focus dropped to document.body at Pan left limit').toBe(false)
  expect(atPanEdge.inDialog, 'focus escaped the dialog at Pan left limit').toBe(true)
  expect(atPanEdge.label).toBe('Pan left')

  // Activate Reset zoom via keyboard (Enter): scale returns to 1 and focus stays inside dialog.
  await reset.focus()
  await page.keyboard.press('Enter')
  await expect
    .poll(() => layer.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a as number))
    .toBe(1)
  await expect(reset).toHaveAttribute('aria-disabled', 'true')
  const afterReset = await activeInsideDialog()
  expect(afterReset.isBody, 'focus dropped to document.body after pressing Reset').toBe(false)
  expect(afterReset.inDialog, 'focus escaped the dialog after pressing Reset').toBe(true)
  expect(afterReset.label).toBe('Reset zoom')
})

test('mobile viewports (320px and 375px) keep controls in-bounds, >= 44×44px, non-overlapping, and within 2 rows', async ({
  page,
  browserName,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const vp of [
    { width: 320, height: 568 },
    { width: 375, height: 667 },
  ]) {
    await page.setViewportSize(vp)
    await openReady(page, 'wine')
    await openFull(page)
    const dialog = page.getByRole('dialog')
    const frame = dialog.locator('.hd-image__frame')
    const render = dialog.locator('.hd-image__render')
    await expect(render).toHaveAttribute('data-loaded', 'true')

    const frameBox = await frame.boundingBox()
    const renderBox = await render.boundingBox()
    expect(frameBox, `${vp.width}px: missing .hd-image__frame`).not.toBeNull()
    expect(renderBox, `${vp.width}px: missing .hd-image__render`).not.toBeNull()
    expect(frameBox?.height ?? 0, `${vp.width}px: frame height`).toBeGreaterThan(200)
    expect(renderBox?.height ?? 0, `${vp.width}px: render height`).toBeGreaterThan(200)

    const controlNames = [
      'Zoom in',
      'Zoom out',
      'Reset zoom',
      'Pan left',
      'Pan up',
      'Pan down',
      'Pan right',
    ]
    for (const name of controlNames) {
      const box = await dialog.getByRole('button', { name }).boundingBox()
      expect(box, `${vp.width}px: "${name}" has no box`).not.toBeNull()
      if (!box || !frameBox || !renderBox) continue
      expect(box.x, `${vp.width}px: "${name}" left`).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width, `${vp.width}px: "${name}" right`).toBeLessThanOrEqual(
        vp.width + 0.5,
      )
      expect(box.y, `${vp.width}px: "${name}" top`).toBeGreaterThanOrEqual(0)
      expect(box.y + box.height, `${vp.width}px: "${name}" bottom`).toBeLessThanOrEqual(
        vp.height + 0.5,
      )
      expect(box.width, `${vp.width}px: "${name}" width`).toBeGreaterThanOrEqual(43.95)
      expect(box.height, `${vp.width}px: "${name}" height`).toBeGreaterThanOrEqual(43.95)
      // Controls sit in the footer below the picture and never overlap .hd-image__frame or .hd-image__render.
      expect(box.y, `${vp.width}px: "${name}" overlaps frame`).toBeGreaterThanOrEqual(
        frameBox.y + frameBox.height - 0.5,
      )
      expect(box.y, `${vp.width}px: "${name}" overlaps render`).toBeGreaterThanOrEqual(
        renderBox.y + renderBox.height - 0.5,
      )
    }

    // Count distinct button rows across the entire footer (zoom/pan + colourway stepper).
    const footerButtons = dialog.locator('.hd-image__footer button')
    const count = await footerButtons.count()
    expect(count, `${vp.width}px: expected stepper + zoom/pan buttons`).toBe(9)
    const rowTops: number[] = []
    for (let i = 0; i < count; i++) {
      const box = await footerButtons.nth(i).boundingBox()
      if (!box) continue
      if (!rowTops.some((top) => Math.abs(top - box.y) < 4)) {
        rowTops.push(box.y)
      }
    }
    expect(
      rowTops.length,
      `${vp.width}px: footer wrapped onto ${rowTops.length} rows (tops: ${rowTops.join(', ')})`,
    ).toBeLessThanOrEqual(2)

    // Tab through every footer button and assert DOM focus order matches visual order
    // (WCAG 2.2 SC 2.4.3 / SC 1.3.2): zero upward row jumps and left-to-right within each row.
    // WebKit takes Option-Tab, what a Safari keyboard user presses: with macOS keyboard
    // navigation off (AppleKeyboardUIMode 0, this Mac's default) plain Tab skips buttons, so
    // step 1 left the footer here while Linux CI passed (PRs #913-#927; a11y.spec.ts tabKey).
    const tabKey = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
    await footerButtons.first().focus()
    const tabStops: Array<{ label: string; x: number; y: number }> = []
    for (let i = 0; i < count; i++) {
      if (i > 0) await page.keyboard.press(tabKey)
      const stop = await page.evaluate(() => {
        const el = document.activeElement
        if (!(el instanceof HTMLButtonElement) || !el.closest('.hd-image__footer')) return null
        const rect = el.getBoundingClientRect()
        return {
          label: el.getAttribute('aria-label') ?? '',
          x: rect.x,
          y: rect.y,
        }
      })
      expect(stop, `${vp.width}px: Tab step ${i} left .hd-image__footer`).not.toBeNull()
      if (stop) tabStops.push(stop)
    }
    expect(
      new Set(tabStops.map((s) => s.label)).size,
      `${vp.width}px: unique footer tab stops`,
    ).toBe(count)
    for (let i = 1; i < tabStops.length; i++) {
      const prev = tabStops[i - 1]
      const next = tabStops[i]
      if (!prev || !next) continue
      expect(
        next.y,
        `${vp.width}px: focus jumped up from "${prev.label}" (y=${prev.y}) to "${next.label}" (y=${next.y})`,
      ).toBeGreaterThanOrEqual(prev.y - 4)
      if (Math.abs(next.y - prev.y) < 4) {
        expect(
          next.x,
          `${vp.width}px: focus moved right-to-left on the same row from "${prev.label}" (x=${prev.x}) to "${next.label}" (x=${next.x})`,
        ).toBeGreaterThanOrEqual(prev.x)
      }
    }

    await dialog.getByRole('button', { name: 'Close the studio render' }).click()
    await expect(dialog).toBeHidden()
  }
})

/**
 * HD studio render network failures (in-window and full-screen dialog).
 *
 * Service worker is blocked so `context.route` reliably intercepts render image requests
 * across engines (same reason as the DialogLoadBoundary test above).
 */
test.describe('HD studio render network failures', () => {
  test.use({ serviceWorkers: 'block' })

  test('in-window HD failure keeps the 3D garment visible, announces the error, and clears on colorway switch', async ({
    page,
    context,
  }) => {
    const reports: string[] = []
    page.on('console', (message) => {
      if (message.text().includes('hd-picture-load-failed')) reports.push(message.text())
    })
    let refused = 0
    await context.route(/\/fixtures\/renders\/n001-wine-screen\.png$/, (route) => {
      refused++
      return route.abort('internetdisconnected')
    })

    await openReady(page, 'wine')
    test.skip(await stageFallsBack(page), 'in-window HD switch applies only when 3D is active')

    // Wait for the 3D garment to be ready so camera controls are enabled.
    const backBtn = page.getByRole('button', { name: 'Back' })
    await expect(backBtn).toBeEnabled({ timeout: 30_000 })

    await hdButton(page).click()

    const stageError = page.locator('.stage__error:not([hidden])')
    await expect(stageError).toBeVisible()
    await expect(stageError).toHaveText('The picture could not load.')
    await expect(page.locator('[data-stage-error-live]')).toHaveText('The picture could not load.')
    expect(refused, 'route must actually abort the screen-sized render').toBeGreaterThan(0)
    expect(reports.length, 'in-window HD failure must report a diagnostic').toBeGreaterThanOrEqual(
      1,
    )

    // 3D garment remains visible (data-hd unset), camera controls stay enabled, toggle reverts to HD IMAGE.
    await expect(page.locator('.stage__canvas')).not.toHaveAttribute('data-hd', '')
    await expect(page.locator('.stage__model')).toBeVisible()
    await expect(backBtn).toBeVisible()
    await expect(backBtn).toBeEnabled()
    await expect(hdButton(page)).toBeVisible()
    await expect(hdButton(page)).toContainText('HD IMAGE')

    // Selecting another colourway clears the HD failure notice.
    await page.getByRole('tab', { name: /Lime/ }).click()
    await expect(page.locator('.stage__error:not([hidden])')).toHaveCount(0)
  })

  test('full-screen HD dialog failure shows recovery UI, keeps navigation working, and reloads on retry', async ({
    page,
    context,
  }) => {
    let blockRender = true
    let refused = 0
    await context.route(/\/fixtures\/renders\/n001-wine\.png$/, (route) => {
      if (blockRender) {
        refused++
        return route.abort('internetdisconnected')
      }
      return route.continue()
    })

    await openReady(page, 'wine')
    await openFull(page)

    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()

    const recovery = dialog.locator('.stage__picture-recovery')
    await expect(recovery).toBeVisible()
    await expect(recovery).toContainText('The picture could not load.')
    const retryBtn = recovery.getByRole('button', { name: 'TRY PICTURE AGAIN' })
    await expect(retryBtn).toBeVisible()
    expect(refused, 'route must actually abort the full render').toBeGreaterThan(0)

    // Loading status cleared and broken <img> unmounted.
    await expect(dialog.locator('.hd-image__status')).toHaveText('')
    await expect(dialog.locator('.hd-image__render')).toHaveCount(0)

    // Zoom and pan buttons are aria-disabled="true", while Close and colorway arrows stay active.
    for (const name of [
      'Zoom in',
      'Zoom out',
      'Reset zoom',
      'Pan left',
      'Pan up',
      'Pan down',
      'Pan right',
    ]) {
      await expect(dialog.getByRole('button', { name })).toHaveAttribute('aria-disabled', 'true')
    }
    await expect(dialog.getByRole('button', { name: 'Close the studio render' })).toBeEnabled()
    await expect(dialog.locator('.hd-image__step[data-step="1"]')).toBeEnabled()

    // Unblock and click TRY PICTURE AGAIN: render reloads at opacity 1 and focus stays inside dialog.
    blockRender = false
    await retryBtn.click()

    const render = dialog.locator('.hd-image__render')
    await expect(render).toHaveAttribute('data-loaded', 'true')
    await expect(render).toHaveCSS('opacity', '1')
    await expect(recovery).toHaveCount(0)
    await expect(dialog.locator('.hd-image__status')).toHaveText('')

    const focusInDialog = await page.evaluate(() => {
      const el = document.activeElement
      const dlg = document.querySelector('.hd-image')
      return el !== document.body && Boolean(dlg?.contains(el))
    })
    expect(focusInDialog, 'focus must stay inside the dialog after retry').toBe(true)

    // Escape closes the dialog cleanly.
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })
})

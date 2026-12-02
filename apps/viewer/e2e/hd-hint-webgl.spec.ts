import { expect, type Page, test } from '@playwright/test'
import { CUE_IDLE_MS, CUE_RETURN_MS } from '../src/lib/interactionCue'
import { stageFallsBack } from './stage'

/**
 * THE TURN HINT WAITS WHILE THE HD PICTURE IS UP (owner's choice, 2 Dec 2026).
 *
 * The HD picture hides the 3D garment with `visibility: hidden` (page.css), which model-viewer
 * does not count as off screen: its IntersectionObserver sees only geometry, so it keeps drawing
 * whatever moves. A resting garment draws nothing, and on this page only the idle hint's 14° turn
 * moves it (Stage.tsx). HD IMAGE did not stop that turn: pressed in the first 3 s, the turn and its
 * way back were drawn under the picture where nobody could see them. Measured 2 Dec 2026 in
 * headless Playwright on this fixture: 50 frames in Chromium and WebKit, 98 at Firefox's 120 Hz,
 * 0 once the hint had been dismissed. Now the hint waits, and plays once the garment is back.
 *
 * ⚠️ MOTION IS ALLOWED HERE. Under reduced motion the hint never turns the garment, so nothing in
 * this file could fail there.
 */

type HintLog = { draws: number; moves: number; loadedAt: number; hintAt: number; tick: number }

/**
 * From the page's first script: frames that drew anything (WebGL draws grouped per animation
 * frame, the method of apps/cms/e2e/liveGarment.spec.ts), model-viewer's camera changes, its
 * `load` event and the moment the hint enters the page (a MutationObserver, as MO-12 in
 * motion-and-layout.spec.ts says why).
 */
function record() {
  const log: HintLog = { draws: 0, moves: 0, loadedAt: -1, hintAt: -1, tick: 0 }
  ;(window as unknown as { __hint: HintLog }).__hint = log
  let drewIn = -1
  const frame = () => {
    log.tick++
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  for (const context of [globalThis.WebGLRenderingContext, globalThis.WebGL2RenderingContext]) {
    if (!context) continue
    const proto = context.prototype as unknown as Record<string, unknown>
    for (const name of [
      'drawElements',
      'drawArrays',
      'drawElementsInstanced',
      'drawArraysInstanced',
    ]) {
      const draw = proto[name]
      if (typeof draw !== 'function') continue
      proto[name] = function (this: unknown, ...args: unknown[]) {
        if (drewIn !== log.tick) {
          drewIn = log.tick
          log.draws++
        }
        return (draw as (...a: unknown[]) => unknown).apply(this, args)
      }
    }
  }
  document.addEventListener(
    'camera-change',
    () => {
      log.moves++
    },
    true,
  )
  document.addEventListener(
    'load',
    (event) => {
      if ((event.target as Element | null)?.tagName === 'MODEL-VIEWER' && log.loadedAt < 0)
        log.loadedAt = performance.now()
    },
    true,
  )
  new MutationObserver(() => {
    if (document.querySelector('.stage__hint')) {
      if (log.hintAt < 0) log.hintAt = performance.now()
    } else {
      log.hintAt = -1
    }
  }).observe(document, { subtree: true, childList: true })
}

const read = (page: Page) =>
  page.evaluate(() => ({
    ...(window as unknown as { __hint: HintLog }).__hint,
    now: performance.now(),
  }))

/** Waits until `ms` have passed since `from`, on the page's own clock. */
const waitPast = (page: Page, from: number, ms: number) =>
  page.waitForFunction((until) => performance.now() > until, from + ms)

const hdButton = (page: Page) => page.getByRole('button', { name: /^HD image/ })
const view3d = (page: Page) => page.getByRole('button', { name: 'View in 3D' })

/** How far the camera is from the front view, in degrees of azimuth: where it IS, not its goal. */
const offFront = (page: Page) =>
  page.locator('model-viewer').evaluate((el) => {
    const mv = el as HTMLElement & { getCameraOrbit: () => { theta: number } }
    const front = Number.parseFloat((mv.getAttribute('camera-orbit') ?? '').split(/\s+/)[0] ?? '')
    const theta = (mv.getCameraOrbit().theta * 180) / Math.PI
    return Math.abs(((((theta - front) % 360) + 540) % 360) - 180)
  })

/** Opens the garment with motion allowed and waits for model-viewer's `load`. */
async function openGarment(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(record)
  await page.goto('/n001/wine')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  test.skip(await stageFallsBack(page), 'no WebGL here: no 3D garment for the hint to turn')
  await expect
    .poll(async () => (await read(page)).loadedAt, {
      message: 'the 3D garment never loaded',
      timeout: 60_000,
    })
    .toBeGreaterThan(0)
}

test('HD IMAGE pressed before the hint: nothing turns under the picture, and the hint plays once the garment is back', async ({
  page,
}) => {
  await openGarment(page)
  await hdButton(page).click()
  await expect(page.locator('.stage__hd')).toBeVisible()
  const opened = await read(page)
  expect(
    opened.now - opened.loadedAt,
    'HD IMAGE opened after the hint was due, so this run cannot see the hold',
  ).toBeLessThan(CUE_IDLE_MS - 500)

  // The whole turn as it used to run under the picture: the idle pause, the dwell, the way back.
  await waitPast(page, opened.loadedAt, CUE_IDLE_MS + CUE_RETURN_MS + 1500)
  const waited = await read(page)
  expect(waited.moves - opened.moves, 'the hint turned the garment under the HD picture').toBe(0)
  expect(
    waited.draws - opened.draws,
    'the garment drew frames under the HD picture, where nobody could see them',
  ).toBe(0)

  // Back in 3D the hint has not been spent under the picture: it waits its idle pause again...
  await view3d(page).click()
  await expect(page.locator('.stage__hd')).toHaveCount(0)
  const back = await read(page)
  await expect(page.locator('.stage__hint'), 'the hint was spent under the HD picture').toHaveCount(
    0,
  )
  // ...and then turns the garment where it can be seen. This half is also the control: it proves
  // this file sees a turn and its frames, so the zeros above are not a counter that sees nothing.
  await expect
    .poll(async () => (await read(page)).moves - back.moves, {
      message: 'the hint never turned the garment once it was back',
      timeout: CUE_IDLE_MS + 15_000,
    })
    .toBeGreaterThan(0)
  await expect(page.locator('.stage__hint')).toBeVisible()
  // `back` was read a round trip after the switch, so it is late by that much: 500 ms of slack. The
  // hint spent under the picture shows the moment the picture goes, far below this.
  const played = await read(page)
  expect(
    played.hintAt - back.now,
    'the hint did not wait its idle pause after the garment came back',
  ).toBeGreaterThanOrEqual(CUE_IDLE_MS - 500)
  await expect
    .poll(async () => (await read(page)).draws - back.draws, {
      message: 'the hint turned the garment without a drawn frame: the counter sees nothing',
    })
    .toBeGreaterThan(0)
  await expect
    .poll(() => offFront(page), { message: 'the hint left the garment turned', timeout: 10_000 })
    .toBeLessThan(0.5)

  // And once per visit: the picture again and back, and the hint does not turn it a second time.
  await hdButton(page).click()
  await expect(page.locator('.stage__hd')).toBeVisible()
  await view3d(page).click()
  await expect(page.locator('.stage__hd')).toHaveCount(0)
  const again = await read(page)
  await waitPast(page, again.now, CUE_IDLE_MS + CUE_RETURN_MS + 1000)
  expect((await read(page)).moves - again.moves, 'the hint turned the garment a second time').toBe(
    0,
  )
})

test('HD IMAGE pressed while the hint turns: the garment is home at once under the picture, and home when back', async ({
  page,
}) => {
  await openGarment(page)
  // Pressed from inside the page in the frame the turn starts, so the press always lands mid-turn.
  await page.evaluate(() => {
    const mv = document.querySelector('model-viewer') as HTMLElement & { cameraOrbit: string }
    const front = mv.getAttribute('camera-orbit')
    const pressed = window as unknown as { __pressedAt: number }
    pressed.__pressedAt = -1
    const watch = () => {
      if (mv.cameraOrbit === front) {
        requestAnimationFrame(watch)
        return
      }
      const button = [...document.querySelectorAll<HTMLButtonElement>('button.hd-image-btn')].find(
        (b) => /^HD image/i.test(b.getAttribute('aria-label') ?? ''),
      )
      button?.click()
      pressed.__pressedAt = performance.now()
    }
    requestAnimationFrame(watch)
  })
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __pressedAt: number }).__pressedAt), {
      message: 'the hint never started its turn',
      timeout: CUE_IDLE_MS + 15_000,
    })
    .toBeGreaterThan(0)
  await expect(page.locator('.stage__hd')).toBeVisible()
  const opened = await read(page)
  // Past the 900 ms dwell and the way back, as the turn used to run under the picture.
  await waitPast(page, opened.now, CUE_RETURN_MS + 1000)
  // A jump draws a frame or two; the turn drew about 25 each way (measured 2 Dec 2026).
  expect(
    (await read(page)).draws - opened.draws,
    'the hint went on turning the garment under the HD picture',
  ).toBeLessThanOrEqual(3)
  expect(await offFront(page), 'the garment was left turned under the picture').toBeLessThan(0.5)

  await view3d(page).click()
  await expect(page.locator('.stage__hd')).toHaveCount(0)
  expect(await offFront(page), 'the garment came back turned').toBeLessThan(0.5)
})

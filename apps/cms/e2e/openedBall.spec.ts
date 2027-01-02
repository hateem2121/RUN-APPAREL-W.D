import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterCurtain } from './curtain'
import { expect, type Page, test } from './offlineMedia'
import { controlRows, stillsSeen } from './oneGarment'
import { scriptsHaveRun } from './pageReady'

/**
 * The ORBX ball taken apart in the soccer ball guide (owner, 2 Jan 2027), in a real browser.
 *
 * What would have to break: 3D fetched by somebody who only reads; a view that moves nothing, or leaves the
 * camera at the closed ball, which cuts the layers off; the movement gliding for somebody who asked for
 * less motion; a dead button or an empty frame where the 3D cannot run; the 3D's buttons over the layers'
 * text (they lay there on a phone, 2 Jan 2027); or a page wider than a phone.
 *
 * The model is a small one of two blocks with the same movement, "Open", compressed as production's is.
 */
const REPO = fileURLToPath(new URL('../../../', import.meta.url))
const MODEL = readFileSync(join(import.meta.dirname, 'models/opening.glb'))
const viewerRequire = createRequire(join(REPO, 'apps/viewer/package.json'))
const GUIDE = '/guides/how-soccer-balls-are-made'
const FRAME = '.opened-ball__frame'

async function open(page: Page, path = GUIDE, model: 'real' | 'missing' = 'real') {
  const fetched: string[] = []
  page.on('request', (request) => {
    if (/\.glb(\?|$)|meshopt_decoder|model-viewer|studio-soft\.hdr/.test(request.url()))
      fetched.push(request.url())
  })
  await page.route('**/meshopt_decoder.js', (route) =>
    route.fulfill({
      body: readFileSync(viewerRequire.resolve('meshoptimizer/decoder.cjs')),
      contentType: 'text/javascript',
    }),
  )
  await page.route('**/env/studio-soft.hdr', (route) =>
    route.fulfill({ body: readFileSync(join(REPO, 'apps/viewer/public/env/studio-soft.hdr')) }),
  )
  await page.route('**/*.glb', (route) =>
    route.fulfill(
      model === 'real'
        ? { body: MODEL, contentType: 'model/gltf-binary' }
        : { status: 404, body: '' },
    ),
  )
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false })
  })
  await page.goto(path)
  await scriptsHaveRun(page)
  // The opening curtain keeps the first press for itself, as it should.
  await afterCurtain(page)
  return fetched
}

const view = (page: Page, index: number) => page.locator('.opened-ball__views button').nth(index)
const still = (page: Page) => page.locator('.opened-ball__still')

async function wake(page: Page, phase: 'shown' | 'failed') {
  await page.mouse.move(200, 300)
  await page.mouse.move(260, 340)
  await page.locator('.opened-ball').scrollIntoViewIfNeeded()
  await expect(page.locator(`${FRAME} .live-garment`)).toHaveAttribute('data-phase', phase, {
    timeout: 30_000,
  })
}

const stand = (page: Page) =>
  page.locator(`${FRAME} model-viewer`).evaluate((element) => {
    const mv = element as HTMLElement & {
      currentTime: number
      cameraOrbit: string
      paused: boolean
    }
    return {
      second: mv.currentTime,
      meters: Number(/([\d.]+)m$/.exec(mv.cameraOrbit)?.[1]),
      paused: mv.paused,
    }
  })

test.describe('the ball taken apart', () => {
  // The longest way, from the line back to closed, is 5.3 seconds of movement; CI draws slowly.
  test.describe.configure({ timeout: 90_000 })

  test('the layers are words on the page, and no 3D is fetched until somebody moves', async ({
    page,
  }) => {
    const fetched = await open(page)
    await expect(page.locator('.opened-ball__layers > li')).toHaveCount(7)
    await page.waitForTimeout(1000)
    expect(fetched).toEqual([])
    await expect(view(page, 1)).toHaveAttribute('aria-pressed', 'true')
  })

  for (const path of [GUIDE, `/ru${GUIDE}`]) {
    test(`${path}: a view moves the layers, and the camera steps back to hold them`, async ({
      page,
    }) => {
      await open(page, path)
      await wake(page, 'shown')
      const frame = await page.locator(FRAME).boundingBox()
      const first = await stand(page)
      expect(first).toMatchObject({ second: 2.4, paused: true })
      await expect.poll(() => stillsSeen(page, FRAME)).toBe(0)
      await view(page, 2).focus()
      await page.keyboard.press('Enter')
      await expect(view(page, 2)).toHaveAttribute('aria-pressed', 'true')
      await expect.poll(async () => (await stand(page)).second, { timeout: 10_000 }).toBe(8)
      expect((await stand(page)).meters).toBeGreaterThan(first.meters)
      await view(page, 0).click()
      await expect.poll(async () => (await stand(page)).second, { timeout: 12_000 }).toBe(0)
      // Nothing moved when the 3D came, and its buttons stay inside the frame, on one row.
      const after = await page.locator(FRAME).boundingBox()
      expect(after?.height).toBe(frame?.height)
      const pill = await page.locator(`${FRAME} .live-garment__controls`).boundingBox()
      if (!after || !pill) throw new Error('no frame or no buttons')
      expect(pill.y + pill.height).toBeLessThanOrEqual(after.y + after.height + 1)
      expect(await controlRows(page)).toBe(1)
    })
  }

  test('with less motion asked for, the layers are there at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page)
    await wake(page, 'shown')
    await view(page, 2).click()
    // The glide from one view to the other takes 3.7 seconds.
    await expect.poll(async () => (await stand(page)).second, { timeout: 1000 }).toBe(8)
  })

  test('a 3D file that fails leaves the picture, and every view still has its own', async ({
    page,
  }) => {
    await open(page, GUIDE, 'missing')
    await wake(page, 'failed')
    expect(await stillsSeen(page, FRAME)).toBe(1)
    await view(page, 2).click()
    await expect(still(page)).toHaveAttribute('src', /orbx-line-/)
    await expect
      .poll(() => still(page).evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0)
  })

  test('on a phone the views work before the 3D is asked for, and nothing is too wide', async ({
    browser,
    browserName,
  }) => {
    test.skip(browserName === 'firefox', 'Firefox has no touch emulation in Playwright')
    for (const width of [390, 320]) {
      const context = await browser.newContext({
        viewport: { width, height: 844 },
        hasTouch: true,
        isMobile: browserName === 'chromium',
      })
      const page = await context.newPage()
      const fetched = await open(page, `/ru${GUIDE}`)
      await view(page, 2).tap()
      await expect(still(page)).toHaveAttribute('src', /orbx-line-/)
      if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) {
        expect(fetched).toEqual([])
        await expect(page.locator(`${FRAME} .live-garment__offer`)).toBeVisible()
      }
      const sideways = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(sideways).toBeLessThanOrEqual(0)
      await context.close()
    }
  })
})

test.describe('the short film on the soccer ball page', () => {
  test('has a button that pauses it, and starts by itself for nobody who asked for less motion', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, '/custom-soccer-ball-manufacturer')
    const film = page.locator('.opened-film')
    await film.scrollIntoViewIfNeeded()
    await expect(film.getByRole('button')).toHaveText('Play')
    await expect(film.locator('video')).toHaveCount(0)
    await film.getByRole('button').click()
    await expect(film.getByRole('button')).toHaveText('Pause')
    await expect(film.locator('video')).toHaveCount(1)
  })
})

import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  calibratedThrottleRate,
  cpuBenchmarkInPage,
  isReferenceClass,
  slowRunnerCeiling,
} from '@run-apparel/shared'
import { afterCurtain } from './curtain'
import { expect, type Page, test } from './offlineMedia'
import { controlRows } from './oneGarment'
import { slowDye } from './slowDye'

/**
 * №03's live garment (decision D24, 2026-09-29). What would have to break for these to fail:
 * a model that downloads on a data-saving connection, a failed model that takes the picture
 * with it, or a model that never loads at all.
 *
 * The suite's garment models are not served (serve.mjs: the seeded files are not on this
 * origin), and CI's database is the only one guaranteed to hold a published garment with a
 * model — so a local run without one skips, and a CI run without one fails.
 */
async function openWithGarment(page: Page) {
  // Playwright sets navigator.webdriver, and the live garment honours it as the cursor does.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false })
  })
  await page.goto('/')
  await afterCurtain(page)
  if ((await page.locator('.live-garment').count()) === 0) {
    if (process.env.CI) throw new Error('no live garment on the home page, and CI seeds one')
    test.skip(true, 'no published garment with a model in this local database')
  }
}

/*
 * ⚠️ A REAL, MESHOPT-COMPRESSED MODEL, BECAUSE THE TESTS ABOVE COULD NOT FAIL THE WAY PRODUCTION
 * DID. Every other test here serves a 404, and "the model failed, the picture stayed" is exactly
 * what a broken decoder set-up ALSO produces. Found 2026-09-29 against a copy of production: the
 * element was rendered before model-viewer's module had finished loading, the module upgraded it
 * on definition and it fetched its model at once — before `meshoptDecoderLocation` was set on the
 * next line — so every production GLB failed with "setMeshoptDecoder must be called before
 * loading compressed files" and the home page showed only the picture. The seeded n001.glb
 * (`pnpm seed:assets`, which CI's site shards run) carries EXT_meshopt_compression like every
 * production model; the decoder is the viewer's own source (`copy-decoders.mjs`), and the
 * lighting file is committed.
 */
const REPO = fileURLToPath(new URL('../../../', import.meta.url))
const SEEDED_MODEL = join(REPO, 'tools/asset-pipeline/output/n001.glb')
const viewerRequire = createRequire(join(REPO, 'apps/viewer/package.json'))

/**
 * The decoder and the lighting file, served as production serves them (the viewer Worker, which
 * `next start` does not run). Every test needs them: model-viewer fetches the Meshopt decoder
 * BEFORE the model, so without it the model is never even requested — which the two request-
 * counting tests below only "passed" while the bug above fetched the model too early.
 */
async function serveViewerFiles(page: Page) {
  await page.route('**/meshopt_decoder.js', (route) =>
    route.fulfill({
      body: readFileSync(viewerRequire.resolve('meshoptimizer/decoder.cjs')),
      contentType: 'text/javascript',
    }),
  )
  await page.route('**/env/studio-soft.hdr', (route) =>
    route.fulfill({ body: readFileSync(join(REPO, 'apps/viewer/public/env/studio-soft.hdr')) }),
  )
}

async function serveModel(page: Page, found: boolean) {
  await serveViewerFiles(page)
  if (!found) {
    await page.route('**/*.glb', (route) => route.fulfill({ status: 404, body: '' }))
    return
  }
  if (!existsSync(SEEDED_MODEL))
    throw new Error(`run \`pnpm seed:assets\`: ${SEEDED_MODEL} is missing`)
  await page.route('**/*.glb', (route) =>
    route.fulfill({ body: readFileSync(SEEDED_MODEL), contentType: 'model/gltf-binary' }),
  )
}

/**
 * The still under the model (VA-28): faded out while the model is shown, back otherwise. The <img>
 * itself, never its <picture>: a resized still (№03 since 18 Dec 2026) sits in a `display: contents`
 * <picture>, whose computed opacity reads 0 while the photo it wraps is still drawn.
 */
const stillOpacity = (page: Page) =>
  page.evaluate(() => {
    const still = document.querySelector('.proof__frame img')
    return still ? getComputedStyle(still).opacity : 'no still'
  })

/**
 * Counts the page's WebGL draw calls from its first script on, and returns a reader. A browser with
 * no WebGL (CI's Firefox) never draws, so the count stays 0 there.
 */
async function countDraws(page: Page) {
  await page.addInitScript(() => {
    const counted = window as unknown as { __draws: number }
    counted.__draws = 0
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
          counted.__draws++
          return draw.apply(this, args)
        }
      }
    }
  })
  return () => page.evaluate(() => (window as unknown as { __draws: number }).__draws)
}

/**
 * Settles after `count` animation frames. model-viewer draws once a frame while the garment turns,
 * so "it drew nothing" is judged over frames it would have drawn in, not over a clock a slow
 * machine stretches.
 */
const animationFrames = (page: Page, count: number) =>
  page.evaluate(
    (frames) =>
      new Promise<void>((done) => {
        let left = frames
        const tick = () => {
          left -= 1
          if (left <= 0) done()
          else requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }),
    count,
  )

/** A reset commits 5 times (measured 19 Dec 2026, every run, Mac and CI); one spare for jitter. */
const RESET_COMMIT_CEILING = 6

test.describe('№03 — the live 3D garment', () => {
  test('a real Meshopt-compressed model loads and is shown', async ({ page }) => {
    const errors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    await serveModel(page, true)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await expect(page.locator('.live-garment'), errors.join('\n')).toHaveAttribute(
      'data-phase',
      'shown',
      { timeout: 30000 },
    )
    await expect(page.locator('.live-garment model-viewer')).toHaveCount(1)
    await expect(page.locator('.live-garment model-viewer')).toHaveAttribute('auto-rotate', '')
    expect(errors.filter((e) => /setMeshoptDecoder/.test(e))).toEqual([])
    // VA-28: the still under the transparent model fades out, so the garment shows once.
    await expect.poll(() => stillOpacity(page), { timeout: 3000 }).toBe('0')
  })

  // Placed from its middle, the bar was given half the frame and broke onto two rows (2 Jan 2027).
  test('on the narrowest phone the five buttons stand on one row', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await serveModel(page, true)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
      timeout: 30000,
    })
    await expect.poll(() => controlRows(page)).toBe(1)
  })

  /*
   * WCAG 2.2 SC 2.4.11: the poster link lies UNDER the model by design (a drag turns the garment),
   * so with the model shown its focus ring was drawn beneath it — the visual audit of 2026-10-01
   * found the link entirely covered at 1440x900. While the link has keyboard focus the layer
   * steps aside (site.css), so what is on top at the link's centre must be the link itself.
   */
  test('with the model shown, a keyboard-focused poster link is not under it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveModel(page, true)
    const draws = await countDraws(page)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
      timeout: 30000,
    })
    const topmostAtLink = () =>
      page.evaluate(() => {
        const link = document.querySelector('.proof__link')
        if (!link) return 'no link'
        const box = link.getBoundingClientRect()
        const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        return top && link.contains(top) ? 'link' : (top?.tagName.toLowerCase() ?? 'nothing')
      })
    const webgl = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
    })
    // The control: before focus, the model really is on top, so the check can see it.
    expect(await topmostAtLink()).toBe('model-viewer')
    // And it draws every frame while it turns, so the count below can see a frame.
    if (webgl) {
      const turning = await draws()
      await animationFrames(page, 30)
      expect(
        await draws(),
        'the turning model drew nothing: the count proves nothing',
      ).toBeGreaterThan(turning)
    }
    await page.locator('.proof__link').focus()
    await expect(page.locator('.proof__link')).toBeFocused()
    expect(await topmostAtLink(), 'the focused link is under the 3D model').toBe('link')
    // With the model aside, the still comes back, so the focused link shows the garment.
    await expect.poll(() => stillOpacity(page), { timeout: 3000 }).toBe('1')
    /*
     * ⚠️ AND WHILE IT IS ASIDE THE MODEL DRAWS NOTHING (issue #542, 1 Dec 2026). Hidden with
     * `visibility: hidden`, it went on drawing a turning garment nobody could see, every frame.
     * In CI's software GPU those frames piled up, and closing this page held the NEXT page in this
     * browser without a frame for about 7 s. The press test below, which this browser ran next on
     * CI's three workers, then ran out of time waiting for its curtain in about half of all runs
     * (site.css has the numbers).
     */
    if (webgl) {
      const aside = await draws()
      await animationFrames(page, 30)
      expect((await draws()) - aside, 'the 3D model kept drawing while it was hidden').toBe(0)
    }
    // And it is back the moment focus moves on: on top, the still faded out again, turning again.
    // `display: none` relies on model-viewer seeing its element on screen again to start drawing.
    await page.locator('.proof__link').blur()
    await expect.poll(topmostAtLink, { timeout: 3000 }).toBe('model-viewer')
    await expect.poll(() => stillOpacity(page), { timeout: 3000 }).toBe('0')
    if (webgl) {
      const back = await draws()
      await animationFrames(page, 30)
      expect(await draws(), 'the 3D model did not start drawing again').toBeGreaterThan(back)
    }
  })

  /*
   * Polish D2: №03's colour dots change the live garment. The seeded model holds the five colours as
   * variants (`pnpm seed:assets`: N001-WINE … N001-BLACK, the colourways' `variantId`s), so a dot
   * must switch the REAL model's variant, not only the picture under it, and the link follows.
   */
  test('a colour dot switches the live garment to that colour, and the link follows', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveModel(page, true)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
      timeout: 30000,
    })
    const variant = () =>
      page.evaluate(
        () =>
          (document.querySelector('.live-garment model-viewer') as { variantName?: string } | null)
            ?.variantName ?? null,
      )
    const pills = page.locator('.proof__pill')
    expect(await pills.count(), 'the seeded garment has five colours').toBe(5)
    // The control: it starts on the default colour's variant.
    await expect.poll(variant).toBe('N001-WINE')
    // On its dot, as a person clicks it: an unchosen pill's box is wider than the dot it shows (D43).
    await pills.nth(2).click({ position: { x: 22, y: 22 } })
    await expect(pills.nth(2)).toHaveAttribute('aria-checked', 'true')
    await expect.poll(variant).toBe('N001-BUTTER')
    await expect(page.locator('.proof__link')).toHaveAttribute('href', /\/products\/[^/]+\/butter$/)
  })

  test('under reduced motion the model is shown but does not turn by itself', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await serveModel(page, true)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
      timeout: 30000,
    })
    const model = page.locator('.live-garment model-viewer')
    await expect(model).not.toHaveAttribute('auto-rotate')
    // NEGATIVE CONTROL lives in the real-model test above: without reduced motion it turns.
  })

  // Polish F7 (the owner's answer Q20): it turns until touched, then stays still for the visit,
  // and the "Drag to turn" hint (M3) goes at the same moment.
  test('a press stops the turning for good, and the hint goes with it', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await serveModel(page, true)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
      timeout: 30000,
    })
    const model = page.locator('.live-garment model-viewer')
    const yaw = () =>
      model.evaluate(
        (element) => (element as unknown as { turntableRotation: number }).turntableRotation,
      )
    // The control: before any touch it really turns by itself, and the hint is up. CI's Firefox has
    // no WebGL (e2e/stage.ts in the viewer): the model is shown but never draws a frame, so its angle
    // cannot move, and this failed there on PR #128. Without WebGL the turning is read from the switch
    // that starts it, as the real-model test above reads it.
    const draws = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
    })
    if (draws) {
      const before = await yaw()
      await expect.poll(yaw, { timeout: 3000 }).not.toBe(before)
    } else {
      await expect(model).toHaveAttribute('auto-rotate', '')
    }
    await expect(page.locator('.live-garment__hint')).toHaveText(/drag to turn/i)

    const box = await model.boundingBox()
    if (!box) throw new Error('the model has no box')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 4 })
    await page.mouse.up()

    await expect(model).not.toHaveAttribute('auto-rotate')
    await expect(page.locator('.live-garment__hint')).toHaveCount(0)
    const after = await yaw()
    await page.waitForTimeout(1500)
    expect(await yaw(), 'it started turning again after the visitor let go').toBe(after)
  })

  // Polish M3: on an upright phone a swipe on the garment turns it; held sideways the frame is
  // taller than the screen, so up-and-down stays the page's (lib/liveGarment.ts, measured).
  test('the garment wins a swipe upright, and gives it back when the phone turns sideways', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await serveModel(page, true)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
      timeout: 30000,
    })
    const model = page.locator('.live-garment model-viewer')
    await expect(model).toHaveAttribute('touch-action', 'none')
    await page.setViewportSize({ width: 844, height: 390 })
    await expect(model).toHaveAttribute('touch-action', 'pan-y')
  })

  test('a model that fails to load leaves the picture exactly as it was', async ({ page }) => {
    await serveModel(page, false)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'failed', {
      timeout: 15000,
    })
    await expect(page.locator('.live-garment model-viewer')).toHaveCount(0)
    await expect(page.locator('.proof__frame')).toBeVisible()
    // NEGATIVE CONTROL for VA-28: with no model shown, the still stays fully visible.
    expect(await stillOpacity(page)).toBe('1')
    await expect(page.locator('.proof__link')).toHaveAttribute('href', /\/products\//)
  })

  test('the model is only requested once the section is near', async ({ page }) => {
    const requested: string[] = []
    page.on('request', (request) => {
      if (request.url().endsWith('.glb')) requested.push(request.url())
    })
    await serveModel(page, false)
    await openWithGarment(page)
    await page.waitForTimeout(500)
    expect(requested, 'the model downloaded on the first screen').toEqual([])
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await expect.poll(() => requested.length, { timeout: 15000 }).toBeGreaterThan(0)
  })

  test('on a 2G connection nothing downloads until the visitor asks', async ({ page }) => {
    const requested: string[] = []
    page.on('request', (request) => {
      if (request.url().endsWith('.glb')) requested.push(request.url())
    })
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', {
        get: () => ({ saveData: false, effectiveType: '2g' }),
      })
    })
    await serveModel(page, false)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    const offer = page.getByRole('button', { name: 'Turn it in 3D' })
    await expect(offer).toBeVisible()
    await page.waitForTimeout(500)
    expect(requested).toEqual([])
    await offer.click()
    await expect.poll(() => requested.length, { timeout: 15000 }).toBeGreaterThan(0)
  })

  /*
   * The pressed button leaves the page. Until 23 Dec 2026 the keyboard's place went with it, back to
   * the top of the page, and "Loading 3D…" arrived in a message area that was itself new, which a
   * screen reader often does not read out. The area is held as an element here: the words must
   * appear in the one that was there before the press.
   */
  test('pressed with the keyboard, the garment keeps your place and says what is happening', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', {
        get: () => ({ saveData: true, effectiveType: '4g' }),
      })
    })
    await serveViewerFiles(page)
    let answer = () => {}
    const asked = new Promise<void>((resolve) => {
      answer = resolve
    })
    await page.route(
      (url) => url.pathname.endsWith('.glb'),
      async (route) => {
        await asked
        await route.fulfill({ status: 404, body: '' })
      },
    )
    await openWithGarment(page)
    const place = () => page.evaluate(() => document.activeElement?.className ?? '')
    const offer = page.locator('.live-garment__offer')
    await offer.scrollIntoViewIfNeeded()
    const area = await page.locator('.live-garment > div[role="status"]').elementHandle()
    expect(await area?.textContent()).toBe('')

    await offer.press('Enter')
    await expect(offer).toHaveCount(0)
    expect(await place()).toBe('live-garment')
    await expect.poll(() => area?.textContent()).toBe('Loading 3D…')

    answer()
    const again = page.getByRole('button', { name: 'Try again' })
    await expect(again).toBeVisible({ timeout: 30000 })
    expect(await area?.textContent()).toContain('3D view could not load.')
    await again.press('Enter')
    await expect.poll(place).toBe('live-garment')
  })

  /*
   * The wait itself (24 Dec 2026). Live, the page said "Loading 3D…" with no number for 8 s on a fast
   * line and about 28 s on Slow 4G, and for ever when the bytes stopped. The model's bytes are fed by
   * hand here: `route.fulfill` can only answer whole, and a whole answer cannot show either fault.
   */
  async function feedModel(page: Page, share: number) {
    await page.addInitScript((share) => {
      const real = window.fetch
      window.fetch = (input, init) => {
        const url = input instanceof Request ? input.url : String(input)
        if (!new URL(url, location.href).pathname.endsWith('.glb')) return real(input, init)
        const total = 1_000_000
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            // A real model's first 12 bytes: "glTF", version 2, and the whole file's length.
            const bytes = new Uint8Array(total * share)
            const header = new DataView(bytes.buffer)
            header.setUint32(0, 0x46546c67, true)
            header.setUint32(4, 2, true)
            header.setUint32(8, total, true)
            controller.enqueue(bytes)
            const signal = init?.signal ?? (input instanceof Request ? input.signal : null)
            signal?.addEventListener('abort', () => controller.error(signal.reason))
          },
        })
        // No `content-length`, as the media host sends none (it gzips models).
        return Promise.resolve(new Response(body))
      }
    }, share)
  }
  async function askFor3D(page: Page) {
    await openWithGarment(page)
    const garment = page.locator('.live-garment')
    await garment.scrollIntoViewIfNeeded()
    // A mouse screen starts by itself; a touch phone asks.
    const offer = page.locator('.live-garment__offer')
    await expect(offer.or(page.locator('.live-garment__status'))).toBeVisible({ timeout: 15_000 })
    if (await offer.isVisible()) await offer.click()
    return garment
  }

  test('the wait shows the real share of the model that has arrived', async ({ page }) => {
    await serveViewerFiles(page)
    await feedModel(page, 0.42)
    const garment = await askFor3D(page)
    await expect(garment.locator('.live-garment__percent')).toHaveText('42%', { timeout: 15_000 })
    // The words a screen reader hears stay still while the number runs.
    await expect(garment.locator('.live-garment__percent')).toHaveAttribute('aria-hidden', 'true')
  })

  test('a model that stops arriving ends in Try again, never in an endless wait', async ({
    page,
  }) => {
    await page.clock.install()
    await serveViewerFiles(page)
    await feedModel(page, 0.42)
    const garment = await askFor3D(page)
    // Three tries of 12 s of silence each, and the short pauses between them.
    await expect
      .poll(
        async () => {
          await page.clock.runFor(5_000)
          return garment.getAttribute('data-phase')
        },
        { timeout: 25_000, intervals: [50] },
      )
      .toBe('failed')
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
  })

  /*
   * The dye (owner, 2026-10-19; one dye everywhere since 2026-10-26). Read from the dye layer's own
   * pixels. What would have to break: the colour swapped bare in one frame (no layer drawn), a blank
   * copy of the garment (`toDataURL` is blank on this renderer: pipeline-evals.md; the copy is
   * `drawImage` of the preserved canvas, frameCopy.ts), a dye that opens anywhere but the chosen dot's
   * side, a layer left drawn over the garment once the colour has landed, or a garment still turning by
   * itself that does not turn with the pick. A browser without WebGL (CI's Firefox) draws no frame to
   * copy, so it simply swaps; that is asserted too.
   */
  test('a colour pick soaks in like dye from the chosen dot, and leaves nothing over the garment', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveModel(page, true)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
      timeout: 30000,
    })
    const draws = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
    })
    const theta = () =>
      page.evaluate(
        () =>
          (
            document.querySelector('.live-garment model-viewer') as unknown as {
              getCameraOrbit: () => { theta: number }
            }
          ).getCameraOrbit().theta,
      )
    const before = await theta()
    const target = page.locator('.proof__pill').nth(2)
    // Read before the press: the dye opens from where the dot was when it was pressed.
    const box = await page.locator('.live-garment').boundingBox()
    const dot = await target.locator('i').boundingBox()
    if (!box || !dot) throw new Error('no garment or dot')
    const ox = Math.min(Math.max(dot.x + dot.width / 2, box.x), box.x + box.width) - box.x
    const oy = Math.min(Math.max(dot.y + dot.height / 2, box.y), box.y + box.height) - box.y
    // Ten times longer, so a slow machine still samples the front on its way: CI's runner drew 4
    // frames of a 640 ms dye, none of them mid-way (PR #274). The timing tests hold its speed.
    await slowDye(page)
    await page.evaluate(
      ({ ox, oy }) => {
        const w = window as unknown as {
          __dye: { near: number; far: number; opaque: number; span: string }[]
        }
        w.__dye = []
        // The two points on the garment, in CSS px across the layer: read once, from the first frame.
        let points: { near: number; far: number } | null = null
        let span = 'none'
        const start = performance.now()
        const tick = () => {
          const layer = document.querySelector<HTMLCanvasElement>('.live-garment .dye-layer')
          if (layer?.hasAttribute('data-running')) {
            const { width, height } = layer.getBoundingClientRect()
            const ratio = layer.width / width
            const context = layer.getContext('2d') as CanvasRenderingContext2D
            const data = context.getImageData(0, 0, layer.width, layer.height).data
            let opaque = 0
            for (let i = 3; i < data.length; i += 256) if ((data[i] ?? 0) > 0) opaque++
            // The garment band level with the dot, near it and at the far side.
            const row = Math.floor(Math.min(Math.max(oy, 8), height - 8) * ratio)
            const at = (x: number) => data[(row * layer.width + Math.floor(x * ratio)) * 4 + 3] ?? 0
            /*
             * Where the garment is on that row, from the old picture as the dye starts: the front is
             * still at the dot. Fixed points at 30% and 70% of the frame both missed a garment that
             * had turned 45° (PR #509), so the points are read off the cloth: 8% in from each end, as
             * far apart as the garment allows. The dye's front eases out, so even slowed it crossed the
             * 133 px between points a quarter in from each end in about 300 ms (the CPU at 6x, here),
             * and CI's runner drew one frame with the near point at 2 of 255 and its next with both
             * clear (run 46224055487). Facing the front, these read at 174 and 399 of 574 px.
             */
            if (!points) {
              let left = -1
              let right = -1
              for (let x = 0; x < width; x++) {
                if (at(x) < 200) continue
                if (left < 0) left = x
                right = x
              }
              if (left >= 0 && right - left >= 40) {
                const inset = Math.max(6, (right - left) * 0.08)
                points =
                  ox < width / 2
                    ? { near: left + inset, far: right - inset }
                    : { near: right - inset, far: left + inset }
                span = `${left}–${right} of ${Math.round(width)}px, read at ${Math.round(points.near)} and ${Math.round(points.far)}`
              }
            }
            w.__dye.push({
              near: points ? at(points.near) : 0,
              far: points ? at(points.far) : 0,
              opaque,
              span,
            })
          }
          if (performance.now() - start < 9000) requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      },
      { ox, oy },
    )
    /*
     * Facing the front at the press. The garment turns by itself (12°/s), and CI's runner pressed so
     * much later than a Mac that it had turned about 45° (run 46179563673, PR #509): seen that narrow,
     * it covered neither of two points fixed at 30% and 70% of the frame, and every frame read 0/0.
     * The points are now read off the garment itself (above), and the front view keeps them far apart.
     */
    await page.evaluate(() =>
      (
        document.querySelector('.live-garment model-viewer') as unknown as {
          resetTurntableRotation(theta: number): void
        }
      ).resetTurntableRotation(0),
    )
    await target.click({ position: { x: 22, y: 22 } })
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (document.querySelector('.live-garment model-viewer') as { variantName?: string })
              .variantName,
        ),
      )
      .toBe('N001-BUTTER')
    await expect(page.locator('.live-garment .dye-layer[data-running]')).toHaveCount(0, {
      timeout: 15000,
    })
    await page.waitForTimeout(2600)
    const dye = await page.evaluate(
      () =>
        (
          window as unknown as {
            __dye: { near: number; far: number; opaque: number; span: string }[]
          }
        ).__dye,
    )
    if (draws) {
      expect(dye.length, 'the dye never ran').toBeGreaterThan(3)
      // A real picture of the garment, not a blank copy.
      expect(Math.max(...dye.map((f) => f.opaque))).toBeGreaterThan(50)
      // The dot's row crosses the garment in the old picture, so there are two points to read.
      expect(dye.at(-1)?.span, 'no garment on the dot’s row in the dye’s first frame').not.toBe(
        'none',
      )
      // The garment's near side, level with the dot, clears while its far side is still covered.
      // "Clear" leaves at most 16 of 255 (the front's soft tail): CI's one frame between read 2/255.
      expect(
        dye.some((f) => f.near <= 16 && f.far > 0),
        `garment ${dye.at(-1)?.span}; near/far alpha by frame: ${dye.map((f) => `${f.near}/${f.far}`).join(' ')}`,
      ).toBe(true)
      // Its own turning spins the garment, not the camera, so the camera moves by the pick's 0.5 rad.
      const turned = (await theta()) - before
      expect(turned, `turned ${turned.toFixed(2)} rad`).toBeGreaterThan(0.45)
    } else {
      expect(dye, 'no frame to copy, so nothing is drawn').toEqual([])
    }
    // Whatever happened, nothing is left over the garment once the change is done.
    const left = await page
      .locator('.live-garment .dye-layer')
      .evaluate((layer: HTMLCanvasElement) => {
        const context = layer.getContext('2d') as CanvasRenderingContext2D
        const data = context.getImageData(0, 0, layer.width || 1, layer.height || 1).data
        let drawn = 0
        for (let i = 3; i < data.length; i += 4) if ((data[i] ?? 0) > 0) drawn++
        return drawn
      })
    expect(left, 'pixels left drawn over the garment').toBe(0)
  })

  /*
   * A second pick mid-dye starts from what is on screen (whole-branch review, 2026-10-26). What would
   * have to break: the first dye cleared and the second started from the garment, already on the
   * first pick's colour, so the still-covered side snaps to that colour in one frame. The layer's far
   * side is read just before the second pick and just after: it must still show the original colour.
   */
  test('a second pick mid-dye starts from what is on screen, not from the first pick’s colour', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveModel(page, true)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
      timeout: 30000,
    })
    const draws = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
    })
    test.skip(!draws, 'no WebGL: no frame to copy, so a pick simply swaps')
    // Slow the dye a hundredfold, so it barely moves between the read and the second pick (a click
    // takes about 100 ms; at ten times, the front still crossed the read pixel in 3 runs of 5).
    await page.addStyleTag({
      content: ':root{--dye-min:32000ms!important;--dye-max:64000ms!important}',
    })
    /**
     * A covered pixel on the garment's far side from the dots (they stand left at 1440), then the SAME
     * pixel again: the garment turns under the copy, so a pixel found afresh could land on the new
     * copy's own edge and read a mix (a first version did, 2026-10-26).
     */
    const farSide = (at?: { x: number; y: number }) =>
      page.evaluate((spot) => {
        const layer = document.querySelector('.live-garment .dye-layer') as HTMLCanvasElement
        const context = layer.getContext('2d') as CanvasRenderingContext2D
        const read = (x: number, y: number) => [...context.getImageData(x, y, 1, 1).data]
        // As a share of the layer: it takes the model's buffer size, which a busy machine lowers between
        // the two reads (main run 41181597909, twice: a fixed pixel fell off the end and read 0,0,0,0).
        if (spot) {
          const rgba = read(Math.floor(spot.x * layer.width), Math.floor(spot.y * layer.height))
          return { ...spot, rgba }
        }
        for (let y = Math.floor(layer.height * 0.45); y < layer.height * 0.55; y += 4) {
          for (let x = Math.floor(layer.width * 0.62); x < layer.width * 0.75; x += 4) {
            const rgba = read(x, y)
            if (rgba[3] === 255) return { x: x / layer.width, y: y / layer.height, rgba }
          }
        }
        return { x: -1, y: -1, rgba: [0, 0, 0, 0] }
      }, at)
    /*
     * ⚠️ FACING THE FRONT AT THE FIRST PICK (1 Dec 2026, issue #542), as the dye test above. The garment
     * turns by itself, and a slow machine picks later: in CI's image on 2 CPUs it had turned 95-112°
     * by the read, side-on, covering 28-61% of the frame's width, so the patch read here (62-75%) held
     * no cloth and the test failed in 4 of 6 runs as "the far side was not covered" (CI: 4 runs,
     * 29 Nov-1 Dec). Facing the front, the cloth covers that patch whatever the machine's speed.
     */
    await page.evaluate(() =>
      (
        document.querySelector('.live-garment model-viewer') as unknown as {
          resetTurntableRotation(theta: number): void
        }
      ).resetTurntableRotation(0),
    )
    const pills = page.locator('.proof__pill')
    await pills.nth(1).click({ position: { x: 22, y: 22 } })
    await page.waitForTimeout(400)
    const before = await farSide()
    expect(before.rgba[3], 'the far side was not covered when read').toBe(255)
    await pills.nth(3).click({ position: { x: 22, y: 22 } })
    // Two frames: the second dye has started and drawn its first frame.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    )
    const after = await farSide(before)
    const moved = Math.max(
      ...[0, 1, 2].map((c) => Math.abs((after.rgba[c] ?? 0) - (before.rgba[c] ?? 0))),
    )
    expect(moved, `far side ${before.rgba.join()} → ${after.rgba.join()}`).toBeLessThan(24)
  })

  test('two picks in quick succession leave one dye at a time, and none once settled', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveModel(page, true)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
      timeout: 30000,
    })
    await page.evaluate(() => {
      const w = window as unknown as { __most: number }
      w.__most = 0
      const tick = () => {
        w.__most = Math.max(
          w.__most,
          document.querySelectorAll('.proof__figure .dye-layer[data-running]').length,
        )
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    const pills = page.locator('.proof__pill')
    await pills.nth(1).click({ position: { x: 22, y: 22 } })
    await page.waitForTimeout(100)
    await pills.nth(3).click({ position: { x: 22, y: 22 } })
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (document.querySelector('.live-garment model-viewer') as { variantName?: string })
              .variantName,
        ),
      )
      .toBe('N001-LIME')
    await expect(page.locator('.proof__figure .dye-layer[data-running]')).toHaveCount(0, {
      timeout: 3000,
    })
    expect(
      await page.evaluate(() => (window as unknown as { __most: number }).__most),
    ).toBeLessThanOrEqual(1)
  })

  test('under reduced motion a colour pick swaps with nothing drawn over it', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await serveModel(page, true)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
      timeout: 30000,
    })
    await page.evaluate(() => {
      const w = window as unknown as { __dyed: boolean }
      w.__dyed = false
      new MutationObserver(() => {
        if (document.querySelector('.proof__figure .dye-layer[data-running]')) w.__dyed = true
      }).observe(document.querySelector('.proof__figure') as Element, {
        subtree: true,
        attributes: true,
        childList: true,
      })
    })
    await page
      .locator('.proof__pill')
      .nth(1)
      .click({ position: { x: 22, y: 22 } })
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (document.querySelector('.live-garment model-viewer') as { variantName?: string })
              .variantName,
        ),
      )
      .not.toBe('N001-WINE')
    expect(await page.evaluate(() => (window as unknown as { __dyed: boolean }).__dyed)).toBe(false)
  })

  /*
   * How long a pick takes to SHOW (owner's target, 2026-10-26: within 100 ms of the press, at the
   * reference machine's speed). Measured 2026-10-26 before the dye player, on the toBlob → decode →
   * swap path: 349, 267, 310, 283, 188 ms, median 283, worst 349 (benchmark 532, throttle 3.67x),
   * read one frame late (see the detector). With the dye player and the colour applied a frame behind
   * its first frame, three runs read medians of 81, 86 and 74 ms; the worst, 142-170 ms, is always the
   * first pick of a visit, the first time model-viewer meets a new colour. What would have to break: a pick
   * that waits on an encode, a decode or the variant swap before anything moves. The first change is
   * the player's `dye-first-frame` mark, or, on the path it replaced, the old picture starting to go.
   * Chromium only: the throttle is CDP.
   */
  test('a colour pick starts to show within 100 ms of the press', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'CDP is only available in Chromium')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('about:blank')
    const scores: number[] = []
    for (let i = 0; i < 5; i++) scores.push(await page.evaluate(cpuBenchmarkInPage))
    const score = scores.sort((a, b) => a - b)[2] as number
    const rate = calibratedThrottleRate(score)
    await serveModel(page, true)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
      timeout: 30000,
    })
    const client = await page.context().newCDPSession(page)
    await client.send('Emulation.setCPUThrottlingRate', { rate })
    await page.evaluate(() => {
      const w = window as unknown as { __pick: { pressed: number; shown: number } }
      w.__pick = { pressed: -1, shown: -1 }
      document.addEventListener(
        'pointerdown',
        (event) => {
          if (!(event.target as Element).closest('.proof__pill')) return
          w.__pick = { pressed: event.timeStamp, shown: -1 }
          performance.clearMarks('dye-first-frame')
          // The frame AFTER the first change: its start time is when the change reached the screen.
          // Not `performance.now()` here, which also counts the 3D renderer's own work in this
          // frame (measured 2026-10-26: a whole ~85 ms frame late under the throttle).
          const look = (time: number) => {
            const started =
              performance.getEntriesByName('dye-first-frame').length > 0 ||
              document.querySelector('.live-garment__fade[data-going]') !==
                null /* the path before 2026-10-26 */
            if (started) w.__pick.shown = time
            else requestAnimationFrame(look)
          }
          requestAnimationFrame(look)
        },
        true,
      )
    })
    const waits: number[] = []
    for (const index of [1, 2, 3, 4, 0]) {
      await page
        .locator('.proof__pill')
        .nth(index)
        .click({ position: { x: 22, y: 22 } })
      await expect
        .poll(
          () =>
            page.evaluate(() => (window as unknown as { __pick: { shown: number } }).__pick.shown),
          { timeout: 10000 },
        )
        .toBeGreaterThan(0)
      const pick = await page.evaluate(
        () => (window as unknown as { __pick: { pressed: number; shown: number } }).__pick,
      )
      waits.push(pick.shown - pick.pressed)
      // Let the change finish before the next press.
      await expect(page.locator('.live-garment__fade, .dye-layer[data-running]')).toHaveCount(0, {
        timeout: 10000,
      })
    }
    const sorted = [...waits].sort((a, b) => a - b)
    const median = sorted[2] as number
    // TWO TIERS, as perfBudgets.spec.ts: the owner's 100 ms on a reference-class machine (this Mac);
    // 200 on a slower one (CI's runner), whose software 3D the throttle cannot calibrate. A run beside
    // two other engines read 117 ms here on 2026-10-26 (74-86 alone): judge the number from a run alone.
    // On a runner too slow to imitate the reference at all, the 200 grows with its slowness (owner,
    // 29 Nov 2026; `slowRunnerCeiling` has the measurements): score 91 reads 319 ms.
    const ceiling = isReferenceClass(score) ? 100 : slowRunnerCeiling(200, score)
    // Printed on a pass too, so the numbers are readable in the job log.
    console.log(
      `№03 pick → first change: ${waits.map((w) => w.toFixed(0)).join(', ')} ms; median ${median.toFixed(0)} ms, worst ${(sorted[4] as number).toFixed(0)} ms (benchmark ${score}, throttle ${rate.toFixed(2)}x, ceiling ${ceiling} ms)`,
    )
    expect(median).toBeLessThanOrEqual(ceiling)
  })

  /*
   * Zoom waits for a click (owner, 2026-10-17). What would have to break: a garment that swallows
   * the wheel of a visitor scrolling past (why zoom was off since PR #94), a click that does not
   * switch zoom on, a drag that does, or zoom left on after the pointer has gone. The wheel is a
   * trusted one, so our smooth scroll sees it as a person's (SmoothScroll.tsx). CI's Firefox has no
   * WebGL, so the camera's field of view is read only where a frame is drawn.
   */
  test('zoom waits for a click on the garment, and goes when the pointer leaves', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveModel(page, true)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
      timeout: 30000,
    })
    const layer = page.locator('.live-garment')
    const model = page.locator('.live-garment model-viewer')
    const centre = async () => {
      const box = await model.boundingBox()
      if (!box) throw new Error('the model has no box')
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    }
    const scrolled = () => page.evaluate(() => Math.round(window.scrollY))

    // Before a click: the wheel over the garment scrolls the page (the control for what follows).
    let at = await centre()
    await page.mouse.move(at.x, at.y)
    await expect(model).toHaveAttribute('disable-zoom', '')
    let before = await scrolled()
    await page.mouse.wheel(0, 300)
    await expect.poll(scrolled).not.toBe(before)

    // A drag turns the garment and does NOT switch zoom on.
    at = await centre()
    await page.mouse.move(at.x, at.y)
    await page.mouse.down()
    await page.mouse.move(at.x + 60, at.y, { steps: 5 })
    await page.mouse.up()
    await expect(layer).not.toHaveAttribute('data-zoom')

    // Where no frame is drawn (CI's Firefox) there is nothing to zoom: a click leaves zoom off and
    // the wheel the page's (LiveGarment.tsx, "AND ONLY WHERE A FRAME IS DRAWN"). Measured on PR #245,
    // 2026-10-25: with zoom on, model-viewer 4.4.0 held a no-WebGL page still under the wheel, which
    // 4.3.1 never did only because it threw on every update. The holding is checked where a frame
    // is drawn (CI's Chromium).
    const draws = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
    })
    if (!draws) {
      await page.mouse.click(at.x, at.y)
      await page.waitForTimeout(600)
      await expect(layer, 'without WebGL a click switched zoom on').not.toHaveAttribute('data-zoom')
      await expect(model).toHaveAttribute('disable-zoom', '')
      at = await centre()
      await page.mouse.move(at.x, at.y)
      before = await scrolled()
      await page.mouse.wheel(0, -300)
      await expect
        .poll(scrolled, { message: 'without WebGL the wheel should stay the page’s' })
        .not.toBe(before)
      return
    }

    // A click: zoom on, the wheel stays with the garment and the page holds still.
    await page.mouse.click(at.x, at.y)
    await expect(layer).toHaveAttribute('data-zoom', '')
    await expect(model).not.toHaveAttribute('disable-zoom')
    // The middle of the garment is the garment's, not model-viewer's 8px pan dot, which takes the
    // pointer outside its controls (LiveGarment.tsx, "THE PAN TARGET"). The dot hangs below and right
    // of the exact centre (measured: its box starts AT the centre), so the wheel above, aimed at the
    // centre, landed on it only when CI's layout rounded a fraction of a pixel inward: 1 try in 8 in
    // CI's own image. Asked of model-viewer's own tree a few pixels round the centre, the answer
    // does not depend on that rounding.
    const nearCentre = await model.evaluate((element) => {
      const box = element.getBoundingClientRect()
      const cx = box.x + box.width / 2
      const cy = box.y + box.height / 2
      return [-3, 0, 3].flatMap((dx) =>
        [-3, 0, 3].map((dy) => {
          const hit = element.shadowRoot?.elementFromPoint(cx + dx, cy + dy)
          return hit ? hit.id || hit.className || hit.tagName : 'nothing'
        }),
      )
    })
    expect(nearCentre, 'what lies round the centre of the garment').not.toContain(
      'default-pan-target',
    )
    expect(nearCentre).not.toContain('nothing')
    await page.waitForTimeout(1200)
    before = await scrolled()
    await page.mouse.wheel(0, -300)
    await page.waitForTimeout(1200)
    expect(await scrolled(), 'the page scrolled while zoom was on').toBe(before)

    // The pointer leaves: zoom off, and the wheel is the page's again.
    await page.mouse.move(8, 450)
    await expect(layer).not.toHaveAttribute('data-zoom')
    await expect(model).toHaveAttribute('disable-zoom', '')

    // Escape switches it off too.
    at = await centre()
    await page.mouse.click(at.x, at.y)
    await expect(layer).toHaveAttribute('data-zoom', '')
    await page.keyboard.press('Escape')
    await expect(layer).not.toHaveAttribute('data-zoom')
  })

  test('on a data-saving connection nothing downloads until the visitor asks', async ({ page }) => {
    const requested: string[] = []
    page.on('request', (request) => {
      if (request.url().endsWith('.glb')) requested.push(request.url())
    })
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', {
        get: () => ({ saveData: true, effectiveType: '4g' }),
      })
    })
    await serveModel(page, false)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    const offer = page.getByRole('button', { name: 'Turn it in 3D' })
    await expect(offer).toBeVisible()
    await page.waitForTimeout(500)
    expect(requested).toEqual([])
    await offer.click()
    await expect.poll(() => requested.length, { timeout: 15000 }).toBeGreaterThan(0)
  })

  test('rotation camera-change frames at unchanged FOV trigger zero React commits, while zoom boundaries still commit', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', '3D WebGL controls require Chromium SwiftShader')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(() => {
      const w = window as unknown as {
        __reactCommits: number
        __REACT_DEVTOOLS_GLOBAL_HOOK__?: {
          supportsFiber?: boolean
          renderers?: Map<number, unknown>
          inject?: (renderer: unknown) => number
          onCommitFiberRoot?: (...args: unknown[]) => void
          onCommitFiberUnmount?: (...args: unknown[]) => void
          onPostCommitFiberRoot?: (...args: unknown[]) => void
        }
      }
      w.__reactCommits = 0
      const existing = w.__REACT_DEVTOOLS_GLOBAL_HOOK__
      if (existing) {
        const prev = existing.onCommitFiberRoot
        existing.onCommitFiberRoot = (...args: unknown[]) => {
          w.__reactCommits += 1
          prev?.(...args)
        }
      } else {
        let nextId = 1
        w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
          supportsFiber: true,
          renderers: new Map(),
          inject: () => nextId++,
          onCommitFiberRoot: () => {
            w.__reactCommits += 1
          },
          onCommitFiberUnmount: () => {},
          onPostCommitFiberRoot: () => {},
        }
      }
    })
    await serveModel(page, true)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
      timeout: 30000,
    })

    const controls = page.locator('.live-garment__controls')
    await expect(controls).toBeVisible()
    const turnRight = controls.locator('button[aria-label="Turn garment right"]')
    const resetBtn = controls.locator('button[aria-label="Reset garment view"]')
    const zoomOut = controls.locator('button[aria-label="Zoom out"]')
    const zoomIn = controls.locator('button[aria-label="Zoom in"]')

    // Stop auto-rotate and dismiss the hint first so rotation below only exercises camera-change.
    await turnRight.click()
    await expect(page.locator('.live-garment model-viewer')).not.toHaveAttribute('auto-rotate')
    await expect(zoomOut).toHaveAttribute('aria-disabled', 'true')
    await animationFrames(page, 25)

    await page.evaluate(() => {
      const w = window as unknown as { __reactCommits: number; __cameraChanges: number }
      w.__reactCommits = 0
      w.__cameraChanges = 0
      const mv = document.querySelector('.live-garment model-viewer')
      mv?.addEventListener('camera-change', () => {
        w.__cameraChanges += 1
      })
    })

    await turnRight.click()
    await expect
      .poll(
        () =>
          page.evaluate(() => (window as unknown as { __cameraChanges: number }).__cameraChanges),
        { timeout: 5000 },
      )
      .toBeGreaterThanOrEqual(3)
    await animationFrames(page, 25)

    const duringTurn = await page.evaluate(() => {
      const w = window as unknown as { __reactCommits: number; __cameraChanges: number }
      return { commits: w.__reactCommits, cameraChanges: w.__cameraChanges }
    })
    expect(duringTurn.cameraChanges, 'rotation fired no camera-change frames').toBeGreaterThan(0)
    expect(
      duringTurn.commits,
      `expected 0 React commits across ${duringTurn.cameraChanges} rotation camera-change frames`,
    ).toBe(0)

    // Zooming in from max FOV enables Zoom out and commits the boundary change (far fewer than
    // the damped camera-change frames during the zoom transition).
    await page.evaluate(() => {
      const w = window as unknown as { __reactCommits: number; __cameraChanges: number }
      w.__reactCommits = 0
      w.__cameraChanges = 0
    })
    await zoomIn.click()
    await expect(zoomOut).not.toHaveAttribute('aria-disabled', 'true')
    await animationFrames(page, 25)
    const afterZoomIn = await page.evaluate(() => {
      const w = window as unknown as { __reactCommits: number; __cameraChanges: number }
      return { commits: w.__reactCommits, cameraChanges: w.__cameraChanges }
    })
    expect(
      afterZoomIn.commits,
      'zooming in from max FOV should commit the boundary change',
    ).toBeGreaterThanOrEqual(1)
    expect(
      afterZoomIn.commits,
      `zoom-in should not commit on every camera-change frame (${afterZoomIn.commits} commits / ${afterZoomIn.cameraChanges} frames)`,
    ).toBeLessThan(afterZoomIn.cameraChanges)

    // Resetting back to max FOV disables Zoom out again and commits the boundary change.
    await page.evaluate(() => {
      const w = window as unknown as { __reactCommits: number; __cameraChanges: number }
      w.__reactCommits = 0
      w.__cameraChanges = 0
    })
    await resetBtn.click()
    await expect(zoomOut).toHaveAttribute('aria-disabled', 'true')
    await animationFrames(page, 25)
    const afterReset = await page.evaluate(() => {
      const w = window as unknown as { __reactCommits: number; __cameraChanges: number }
      return { commits: w.__reactCommits, cameraChanges: w.__cameraChanges }
    })
    expect(
      afterReset.commits,
      'resetting to max FOV should commit the boundary change',
    ).toBeGreaterThanOrEqual(1)
    // ⚠️ A FIXED CEILING, NOT "FEWER COMMITS THAN FRAMES" (19 Dec 2026). A reset commits 5 times
    // on any machine (measured on main before and after #953/#955/#956/#961: 5 of 5 every run), but
    // CI's GPU-less Chromium finishes the reset in only 4-5 camera-change frames (18-20 on a Mac),
    // so "5 < 5" blocked every deploy from 18 Dec 17:14 UTC while nothing had changed. The defect
    // this guards, a commit on every frame, still lands far above the ceiling wherever the reset
    // takes more frames than that (a Mac: 18+).
    expect(
      afterReset.commits,
      `reset should not commit on every camera-change frame (${afterReset.commits} commits / ${afterReset.cameraChanges} frames)`,
    ).toBeLessThanOrEqual(RESET_COMMIT_CEILING)
  })
})

/*
 * №03 on a phone, home page audit 2026-10-17 (owner: "leave a scroll strip"). The garment wins a
 * swipe upright (`touch-action: none`, polish M3), so a visitor whose thumb landed on it to scroll
 * turned it instead, and the page felt stuck. A strip down each side edge now scrolls the page;
 * the middle still turns the garment, and "Drag to turn" sits there, clear of both strips.
 * What would have to break: no strip, a strip that does not scroll, a strip narrower than a thumb,
 * a strip on a mouse screen, or the garment losing its middle.
 */
test.describe('№03 on a touch phone: a strip down each side scrolls the page', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('the edges scroll, the middle turns, and the hint sits between them', async ({
    page,
    browserName,
    context,
  }) => {
    test.skip(
      browserName !== 'chromium',
      'only Chromium emulates a touch phone with a coarse pointer',
    )
    await serveModel(page, true)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    // Coarse-pointer mobile stays in 'offer' until the visitor taps "Turn it in 3D".
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'offer')
    await page.locator('.live-garment__offer').tap()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
      timeout: 30000,
    })
    await expect(page.locator('.live-garment model-viewer')).toHaveAttribute('touch-action', 'none')
    const at = await page.locator('.live-garment').evaluate((layer) => {
      const box = layer.getBoundingClientRect()
      const y = box.top + box.height / 2
      const hit = (x: number) => {
        const el = document.elementFromPoint(x, y)
        return {
          strip: Boolean(el?.closest('.live-garment__scroll')),
          garment: Boolean(el?.closest('model-viewer')),
          touchAction: el ? getComputedStyle(el).touchAction : '',
        }
      }
      const strips = [...layer.querySelectorAll('.live-garment__scroll')].map((strip) =>
        strip.getBoundingClientRect(),
      )
      const hint = layer.querySelector('.live-garment__hint')?.getBoundingClientRect() ?? null
      return {
        left: hit(box.left + 6),
        right: hit(box.right - 6),
        // 35% across: inside the garment, clear of the strips and of model-viewer's own 8px pan dot,
        // which sits at the exact centre and takes a touch there (live site too, measured 2026-10-17).
        middle: hit(box.left + box.width * 0.35),
        widths: strips.map((strip) => strip.width),
        hintClear: hint
          ? strips.every((strip) => hint.right <= strip.left || hint.left >= strip.right)
          : null,
        y,
        left6: box.left + 6,
      }
    })
    expect(at.left, 'the left edge is not a scroll strip').toMatchObject({
      strip: true,
      touchAction: 'pan-y',
    })
    expect(at.right, 'the right edge is not a scroll strip').toMatchObject({
      strip: true,
      touchAction: 'pan-y',
    })
    expect(at.middle, 'the middle no longer turns the garment').toMatchObject({
      garment: true,
      strip: false,
    })
    for (const width of at.widths)
      expect(width, 'a strip is narrower than a thumb').toBeGreaterThanOrEqual(44)
    expect(at.hintClear, '"Drag to turn" lies over a strip').toBe(true)

    // A real finger drag (touch down, ten moves, up) from a strip scrolls the page; one from the
    // middle does not, because the garment takes it (the control). Real touch events, not
    // `synthesizeScrollGesture`: that sends a ready-made scroll past touch-action, and scrolled the
    // page from the middle too (measured 2026-10-17), so it could not tell the two apart.
    const cdp = await context.newCDPSession(page)
    const drag = async (x: number, y: number) => {
      const before = await page.evaluate(() => scrollY)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: Math.round(x), y: Math.round(y) }],
      })
      for (let step = 1; step <= 10; step++) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: Math.round(x), y: Math.round(y - step * 25) }],
        })
        await page.waitForTimeout(16)
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await page.waitForTimeout(500)
      return (await page.evaluate(() => scrollY)) - before
    }
    expect(
      await drag(at.left6, at.y),
      'a drag from the strip did not scroll the page',
    ).toBeGreaterThan(100)
    await page
      .locator('.live-garment')
      .evaluate((layer) => layer.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(300)
    const middle = await page.locator('.live-garment').evaluate((layer) => {
      const box = layer.getBoundingClientRect()
      return { x: box.left + box.width * 0.35, y: box.top + box.height / 2 }
    })
    expect(await drag(middle.x, middle.y), 'a drag from the middle scrolled the page').toBeLessThan(
      20,
    )
  })

  /*
   * The garment grows and shrinks with the fingers, as on its own page (packages/shared/src/
   * pinchZoom.ts; owner, 24 Dec 2026). What would have to break: the pinch no longer wired to this
   * copy of the garment, model-viewer's own zoom back on top of it, or a nearest view too far away.
   */
  test('after a tap, fingers twice as far apart draw the garment twice as large, and back', async ({
    page,
    browserName,
    context,
  }) => {
    test.skip(browserName !== 'chromium', 'only Chromium can be given two real fingers')
    await serveModel(page, true)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await page.locator('.live-garment__offer').tap()
    const layer = page.locator('.live-garment')
    await expect(layer).toHaveAttribute('data-phase', 'shown', { timeout: 30000 })
    await layer.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    const box = await page.locator('.live-garment model-viewer').boundingBox()
    if (!box) throw new Error('the model has no box')
    const at = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }
    await page.touchscreen.tap(at.x, at.y)
    await expect(layer).toHaveAttribute('data-zoom', '')

    const cdp = await context.newCDPSession(page)
    const pinch = async (from: number, to: number) => {
      const fingers = (gap: number) => [
        { x: at.x - gap / 2, y: at.y, id: 0 },
        { x: at.x + gap / 2, y: at.y, id: 1 },
      ]
      const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: object[]) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints } as never)
      await send('touchStart', fingers(from).slice(0, 1))
      await send('touchStart', fingers(from))
      for (let i = 1; i <= 12; i++) await send('touchMove', fingers(from + ((to - from) * i) / 12))
      await send('touchEnd', [])
      await page.waitForTimeout(900)
    }
    /** How large the garment is drawn: 1 / (camera distance x tan(half the view angle)). */
    const size = () =>
      page.evaluate(() => {
        const mv = document.querySelector('.live-garment model-viewer') as unknown as {
          getFieldOfView: () => number
          getCameraOrbit: () => { radius: number }
        }
        const half = (mv.getFieldOfView() * Math.PI) / 360
        return 1 / (mv.getCameraOrbit().radius * Math.tan(half))
      })
    const start = await size()
    await pinch(80, 160)
    const near = (await size()) / start
    expect(near, 'fingers asked for 2.00x').toBeGreaterThan(1.8)
    expect(near, 'fingers asked for 2.00x').toBeLessThan(2.2)
    await pinch(80, 160)
    expect((await size()) / start, 'a second pinch asked for 4.00x').toBeGreaterThan(3.6)
    await pinch(160, 80)
    await pinch(160, 80)
    expect(Math.abs((await size()) / start - 1), 'pinched back to the start').toBeLessThan(0.05)
  })

  test('a mouse screen has no strips: every part of the garment turns it', async ({
    browser,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'paired with the phone case above')
    const desk = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      hasTouch: false,
      isMobile: false,
    })
    try {
      await serveModel(desk, true)
      await openWithGarment(desk)
      await desk.locator('.proof__figure').scrollIntoViewIfNeeded()
      await expect(desk.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
        timeout: 30000,
      })
      const shown = await desk
        .locator('.live-garment__scroll')
        .evaluateAll(
          (strips) => strips.filter((s) => getComputedStyle(s).display !== 'none').length,
        )
      expect(shown, 'a strip took the edge of the garment from a mouse').toBe(0)
    } finally {
      await desk.close()
    }
  })

  test('single-pointer turn, reset, and zoom controls operate without dragging (WCAG 2.5.1 & 2.5.7)', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', '3D WebGL controls require Chromium SwiftShader')
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveModel(page, true)
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    // This test inherits `isMobile: true` (coarse pointer) from the describe block, so opt in first.
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'offer')
    await page.locator('.live-garment__offer').click()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
      timeout: 30000,
    })

    const controls = page.locator('.live-garment__controls')
    await expect(controls).toBeVisible()
    const turnLeft = controls.locator('button[aria-label="Turn garment left"]')
    const turnRight = controls.locator('button[aria-label="Turn garment right"]')
    const resetBtn = controls.locator('button[aria-label="Reset garment view"]')
    const zoomOut = controls.locator('button[aria-label="Zoom out"]')
    const zoomIn = controls.locator('button[aria-label="Zoom in"]')
    await expect(turnLeft).toBeVisible()
    await expect(turnRight).toBeVisible()
    await expect(resetBtn).toBeVisible()
    await expect(zoomOut).toBeVisible()
    await expect(zoomIn).toBeVisible()

    // Every control button meets the 44x44px minimum target size.
    const sizes = await controls.locator('button').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect()
        return { label: el.getAttribute('aria-label'), width: r.width, height: r.height }
      }),
    )
    expect(sizes).toHaveLength(5)
    for (const s of sizes) {
      expect(s.width, `${s.label} width < 44px`).toBeGreaterThanOrEqual(44)
      expect(s.height, `${s.label} height < 44px`).toBeGreaterThanOrEqual(44)
    }

    const readState = () =>
      page.evaluate(() => {
        const mv = document.querySelector('.live-garment model-viewer') as HTMLElement & {
          getCameraOrbit: () => { theta: number; phi: number; radius: number }
          getFieldOfView: () => number
        }
        return {
          theta: mv.getCameraOrbit().theta,
          fov: mv.getFieldOfView(),
          autoRotate: mv.hasAttribute('auto-rotate'),
        }
      })

    const beforeTurn = await readState()
    await turnRight.click()
    await expect.poll(async () => (await readState()).autoRotate, { timeout: 5000 }).toBe(false)
    await expect
      .poll(async () => Math.abs((await readState()).theta - beforeTurn.theta), { timeout: 5000 })
      .toBeGreaterThan(0.15)

    // Zoom buttons work directly without activating wheel zoom or dropping disable-zoom.
    const initialFov = (await readState()).fov
    await zoomIn.click()
    await expect
      .poll(async () => (await readState()).fov, { timeout: 5000 })
      .toBeLessThan(initialFov - 1)
    await expect(page.locator('.live-garment')).not.toHaveAttribute('data-zoom')
    await expect(page.locator('.live-garment model-viewer')).toHaveAttribute('disable-zoom', '')
    await resetBtn.click()
    await expect
      .poll(async () => Math.abs((await readState()).fov - initialFov), { timeout: 5000 })
      .toBeLessThan(0.5)

    // Activate zoom mode by clicking the garment canvas, then move mouse to Zoom in button.
    const status = page.locator('.live-garment > span[role="status"]')
    const box = await page.locator('.live-garment model-viewer').boundingBox()
    expect(box).not.toBeNull()
    await page.mouse.click(
      (box?.x ?? 0) + (box?.width ?? 0) * 0.5,
      (box?.y ?? 0) + (box?.height ?? 0) * 0.4,
    )
    await expect(page.locator('.live-garment')).toHaveAttribute('data-zoom', '')
    await expect(status).toHaveText('Wheel and pinch zoom on.')

    // Moving mouse onto the controls pill must NOT dismiss zoom mode.
    const beforeZoom = await readState()
    await zoomIn.hover()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-zoom', '')
    await zoomIn.click()
    await expect
      .poll(async () => (await readState()).fov, { timeout: 5000 })
      .toBeLessThan(beforeZoom.fov - 1)

    // Pressing Escape while a zoom button is focused clears data-zoom without dropping focus to body.
    await zoomIn.focus()
    await page.keyboard.press('Escape')
    await expect(page.locator('.live-garment')).not.toHaveAttribute('data-zoom')
    await expect(status).toHaveText('Wheel and pinch zoom off.')
    const focusedAfterEscape = await page.evaluate(() => ({
      tag: document.activeElement?.tagName ?? null,
      label: document.activeElement?.getAttribute('aria-label') ?? null,
    }))
    expect(focusedAfterEscape).toEqual({ tag: 'BUTTON', label: 'Zoom in' })

    const zoomedIn = await readState()
    await zoomOut.click()
    await expect
      .poll(async () => (await readState()).fov, { timeout: 5000 })
      .toBeGreaterThan(zoomedIn.fov + 1)

    // Reset restores initial FOV.
    await zoomIn.click()
    await resetBtn.click()
    await expect
      .poll(async () => Math.abs((await readState()).fov - beforeZoom.fov), { timeout: 5000 })
      .toBeLessThan(0.5)

    // Holding Turn right rotates continuously across multiple steps until release.
    const beforeHold = await readState()
    const turnRightBox = await turnRight.boundingBox()
    expect(turnRightBox).not.toBeNull()
    if (turnRightBox) {
      await page.mouse.move(
        turnRightBox.x + turnRightBox.width / 2,
        turnRightBox.y + turnRightBox.height / 2,
      )
      await page.mouse.down()
      await page.waitForTimeout(550)
      await page.mouse.up()
    }
    await expect
      .poll(async () => Math.abs((await readState()).theta - beforeHold.theta), { timeout: 5000 })
      .toBeGreaterThan(0.6)
  })

  test('shows loading status while fetching and a Try again button that recovers after failure', async ({
    page,
  }) => {
    await serveViewerFiles(page)
    let failFirst = true
    await page.route(
      (url) => url.pathname.endsWith('.glb'),
      async (route) => {
        if (failFirst) {
          failFirst = false
          await new Promise((resolve) => setTimeout(resolve, 400))
          await route.fulfill({ status: 404, body: '' })
          return
        }
        if (!existsSync(SEEDED_MODEL))
          throw new Error(`run \`pnpm seed:assets\`: ${SEEDED_MODEL} is missing`)
        await route.fulfill({ body: readFileSync(SEEDED_MODEL), contentType: 'model/gltf-binary' })
      },
    )
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    // A touch phone downloads nothing until the visitor asks (#780's offer): ask, as they would.
    await page.locator('.live-garment__offer').click()

    // While loading or after failing, the visitor gets clear status feedback and a retry button.
    const errorStatus = page.locator('.live-garment__status--error')
    await expect(errorStatus).toBeVisible({ timeout: 30000 })
    const retry = errorStatus.getByRole('button', { name: 'Try again' })
    await expect(retry).toBeVisible()

    // Clicking Try again retries the load and transitions to the live 3D garment.
    await retry.click()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
      timeout: 30000,
    })
    await expect(errorStatus).toHaveCount(0)
  })

  // The garment pages did this since 25 Dec 2026; the home page's garment waited for a tap (30 Dec 2026).
  test('a garment lost with the signal comes back by itself when the signal does', async ({
    page,
  }) => {
    await serveViewerFiles(page)
    let offline = true
    let asked = 0
    await page.route(
      (url) => url.pathname.endsWith('.glb'),
      (route) => {
        asked += 1
        return offline
          ? route.fulfill({ status: 404, body: '' })
          : route.fulfill({ body: readFileSync(SEEDED_MODEL), contentType: 'model/gltf-binary' })
      },
    )
    await openWithGarment(page)
    await page.locator('.proof__figure').scrollIntoViewIfNeeded()
    await page.locator('.live-garment__offer').click()
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'failed', {
      timeout: 30000,
    })
    offline = false
    const before = asked
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(page.locator('.live-garment')).toHaveAttribute('data-phase', 'shown', {
      timeout: 30000,
    })
    expect(asked, 'one new ask').toBe(before + 1)
  })
})

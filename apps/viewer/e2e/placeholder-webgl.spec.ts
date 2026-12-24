import { type Page, expect, test } from '@playwright/test'
import { PICTURE_HEAD_START_MAX_MS } from '../src/lib/pictureFirst'

/**
 * THE BLURRED PHOTO DURING THE DOWNLOAD, AND THE PRELOADS — fix plan Rank 6, audits
 * LIVE-04, LIVE-06, LIVE-10 (2026-09-03).
 *
 * Runs in the `webgl` project only: the placeholder exists for a visitor who WILL get 3D,
 * and Chromium is the engine with a CDP session, which is how the network is throttled
 * here — the fixture model is small, so at full speed the download is over before an
 * assertion could look. Throttled to ~50 kB/s it takes several seconds, long enough to
 * see the photo, its blur, and the readout over it.
 *
 * Both ways. The last test rewrites the payload to carry NO poster and asserts the stage
 * shows no image — so the first test's assertion is keyed to the poster, not to some
 * element that happens to be an <img>.
 */

/**
 * ~300 kB/s: the 1 MB model-viewer chunk arrives in a few seconds and the seeded model
 * (its 4096² weave included) takes several more — long enough to look, short enough to
 * finish. At 50 kB/s the chunk alone took 20 s and the model never arrived inside the
 * budget (measured 2026-09-03).
 */
const SLOW = { offline: false, latency: 50, downloadThroughput: 300_000, uploadThroughput: 300_000 }

async function throttle(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', SLOW)
  return cdp
}

test.describe('the colourway photo while the model downloads', () => {
  test.setTimeout(120_000)

  test('is on the stage, blurred, under the readout — then gone within a beat of load', async ({
    page,
  }) => {
    await throttle(page)
    await page.goto('/n001/wine')

    const placeholder = page.locator('.stage__placeholder')
    const readout = page.locator('.stage__loading')
    await expect(placeholder).toBeVisible({ timeout: 20_000 })
    await expect(readout).toBeVisible()

    // Blurred by the bytes still to come: a positive radius, set on the photo itself.
    //
    // ⚠️ READ THE PHOTO'S OWN STYLE, THEN THE COMPUTED ONE ONCE THE SEAM HAS DRAWN (4 Nov 2026).
    // Two features set this filter: Stage gives the photo `blur(Npx)` from the bytes still to
    // come, and page.css drops it (`filter: none !important`) once the seam round the piece has
    // drawn, because the blur showed as a halo (#298). This test read the COMPUTED filter at an
    // arbitrary moment, so it raced the seam. It won while the seam fetched its own copy of the
    // picture (seconds later on this throttle); since #311 the seam reads the same download from
    // cache and draws as the photo lands, and `main`'s run 41793615919 read `none` twice. Proven
    // by waiting for the seam first: the old assertion then failed with that same `none`.
    const blur = await placeholder.evaluate((el) => (el as HTMLElement).style.filter)
    expect(blur).toMatch(/blur\((\d+(\.\d+)?)px\)/)
    expect(Number.parseFloat(blur.match(/blur\((\d+(\.\d+)?)px\)/)?.[1] ?? '0')).toBeGreaterThan(0)
    // The fixture poster is 82% transparent, as production's are, so the seam does draw here.
    await page.locator('.stage__seam[data-drawn]').waitFor({ state: 'attached', timeout: 20_000 })
    expect(await placeholder.evaluate((el) => getComputedStyle(el).filter)).toBe('none')
    await expect(placeholder).toHaveAttribute('src', /n001-wine-poster\.webp\?seam=1$/)
    // CORS, so the seam reads this same download (garmentContour.ts, posterPicture).
    await expect(placeholder).toHaveAttribute('crossorigin', 'anonymous')
    await expect(placeholder).toHaveAttribute('aria-hidden', 'true')
    // The page's main picture while the model downloads: asked for at high priority (F13).
    await expect(placeholder).toHaveAttribute('fetchpriority', 'high')
    // The readout paints over the photo, not under it.
    const [imgZ, readoutZ] = await page.evaluate(() => {
      const order = Array.from(document.querySelectorAll('.stage__canvas > *'))
      return [
        order.findIndex((el) => el.classList.contains('stage__placeholder')),
        order.findIndex((el) => el.classList.contains('stage__loading')),
      ]
    })
    expect(imgZ).toBeGreaterThanOrEqual(0)
    expect(readoutZ).toBeGreaterThan(imgZ)

    // Once the model is in, the photo cross-fades out (PLACEHOLDER_FADE_MS, 500 ms) and
    // is unmounted by a timer. The bound here is deliberately loose: the timer runs on
    // the main thread, and on the CI runner's software WebGL the first frame after
    // `load` — uploading the fixture's 4608-px weave — blocks it for seconds. 800 ms
    // (500 + 300) failed there on 2026-09-03 with the image still mounted, while every
    // local run passed. What this proves is that the photo LEAVES once the model is in;
    // a photo that stayed would still be here ten seconds later.
    await page.waitForFunction(
      () =>
        Boolean((document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded),
      undefined,
      { timeout: 60_000 },
    )
    await expect(placeholder).toHaveCount(0, { timeout: 10_000 })
  })

  test('the decoder and the lighting map are fetched alongside the model, not after it (LIVE-10)', async ({
    page,
  }) => {
    await throttle(page)
    const started: Record<string, number> = {}
    let glbFinished: number | null = null
    page.on('request', (request) => {
      const url = request.url()
      if (url.endsWith('/meshopt_decoder.js')) started.decoder = Date.now()
      if (url.endsWith('/env/studio-soft.hdr')) started.hdr = Date.now()
    })
    page.on('requestfinished', (request) => {
      if (request.url().endsWith('.glb')) glbFinished = Date.now()
    })
    await page.goto('/n001/wine')
    await page.waitForFunction(
      () =>
        Boolean((document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded),
      undefined,
      { timeout: 60_000 },
    )
    expect(started.decoder, 'the meshopt decoder was never requested').toBeDefined()
    expect(started.hdr, 'the lighting map was never requested').toBeDefined()
    expect(glbFinished, 'the model never finished downloading').not.toBeNull()
    // Both start while the model is still on the wire.
    expect(started.decoder!).toBeLessThan(glbFinished!)
    expect(started.hdr!).toBeLessThan(glbFinished!)
  })

  test('model-viewer mounts before the GLB finishes, with no src during download and no duplicate fetches', async ({
    page,
  }) => {
    await throttle(page)
    const glbRequests: string[] = []
    const hdrRequests: string[] = []
    let glbFinished = false
    let releaseGlb!: () => void
    const glbGate = new Promise<void>((resolve) => {
      releaseGlb = resolve
    })

    page.on('request', (request) => {
      const url = request.url()
      if (url.endsWith('.glb')) glbRequests.push(url)
      if (url.endsWith('/env/studio-soft.hdr')) hdrRequests.push(url)
    })
    page.on('requestfinished', (request) => {
      if (request.url().endsWith('.glb')) glbFinished = true
    })

    await page.route('**/*.glb', async (route) => {
      await glbGate
      await route.continue()
    })

    try {
      await page.goto('/n001/wine')

      // `<model-viewer>` mounts as soon as the module and HDR lighting are ready,
      // while the `.glb` response is still held open.
      await page.locator('model-viewer').waitFor({ state: 'attached', timeout: 20_000 })
      const duringDownload = await page.evaluate(() => {
        const mv = document.querySelector('model-viewer') as
          | (HTMLElement & { src?: string | null; loaded?: boolean })
          | null
        return {
          mounted: mv !== null,
          srcProp: mv?.src ?? null,
          srcAttr: mv?.getAttribute('src') ?? null,
          loaded: Boolean(mv?.loaded),
        }
      })
      expect(duringDownload.mounted, 'model-viewer did not mount before GLB finished').toBe(true)
      expect(
        duringDownload.srcProp,
        'model-viewer must not have a src property during download',
      ).toBeFalsy()
      expect(
        duringDownload.srcAttr,
        'model-viewer must not have a src attribute during download',
      ).toBeNull()
      expect(duringDownload.loaded, 'model-viewer reported loaded before GLB finished').toBe(false)
      expect(glbFinished, 'GLB had already finished before mount check').toBe(false)
    } finally {
      releaseGlb()
    }

    await page.waitForFunction(
      () =>
        Boolean((document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded),
      undefined,
      { timeout: 60_000 },
    )
    expect(glbRequests, 'the GLB must be fetched exactly once').toHaveLength(1)
    expect(hdrRequests, 'the HDR environment must be fetched exactly once').toHaveLength(1)
  })

  /*
   * THE PICTURE BEFORE THE MODEL (polish F13, 2026-10-04). The audit measured the live page at
   * 1.6 Mbit/s: an empty stage for 3 s and the blurred picture only at about 12 s, though the
   * garment pictures weigh 24-187 KB. It queued behind the ~4 MB model on the media host's
   * connection (src/lib/pictureFirst.ts). This plain HTTP/1.1 server cannot queue them that way,
   * so the test holds the ORDER that prevents it, read off one clock inside the page: the model
   * is not asked for until the picture is in. Throttled, so the picture takes long enough that a
   * broken order shows: without the change the model was asked for in the same moment.
   */
  test('the picture is in before the model is asked for (F13)', async ({ page }) => {
    await throttle(page)
    await page.goto('/n001/wine')
    await page.waitForFunction(
      () =>
        Boolean((document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded),
      undefined,
      { timeout: 60_000 },
    )
    const timing = await page.evaluate(() => {
      const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[]
      const picture = entries.find((entry) =>
        new URL(entry.name).pathname.endsWith('/n001-wine-poster.webp'),
      )
      const model = entries.find((entry) => entry.name.endsWith('.glb'))
      return { pictureIn: picture?.responseEnd ?? null, modelAsked: model?.startTime ?? null }
    })
    expect(timing.pictureIn, 'the picture was never fetched').not.toBeNull()
    expect(timing.modelAsked, 'the model was never fetched').not.toBeNull()
    expect(
      timing.modelAsked!,
      'the model was asked for before the picture was in',
    ).toBeGreaterThanOrEqual(timing.pictureIn!)
  })

  /*
   * ...and a picture that never comes holds the model for the head start and no longer. The
   * picture's request is left unanswered for ever here, so it has no resource timing: the two
   * requests are timed as they leave, the way the LIVE-10 test above times them. 100 ms below
   * the head start allows for the two events' delivery; without the change it measured 454 ms.
   * The upper bound is coarse on purpose (the stage's own start-up runs inside it, and runs
   * slower on CI); the unit tests hold the exact limit, with a fake clock.
   */
  test('a picture that never arrives holds the model no longer than the head start (F13)', async ({
    page,
  }) => {
    await page.route(
      (url) => url.pathname.endsWith('/n001-wine-poster.webp'),
      () => {
        // Never answered: a picture that hangs.
      },
    )
    const asked: { picture?: number; model?: number } = {}
    page.on('request', (request) => {
      const url = request.url()
      if (new URL(url).pathname.endsWith('/n001-wine-poster.webp')) asked.picture ??= Date.now()
      if (url.endsWith('.glb')) asked.model ??= Date.now()
    })
    // ⚠️ NOT THE PAGE'S `load` EVENT (16 Nov 2026). The held picture is an <img> (and the opening
    // screen's `new Image()`, lib/firstPicture.ts), and an image still being fetched delays its
    // document's `load` for as long as it is in flight: here, for ever. Both are created only once
    // the garment's data is in, so `load` fired first only when everything else the page was
    // fetching had finished before the data and the first render; when it had not, `goto`'s
    // default `waitUntil: 'load'` waited the whole 120 s (2 of 4 local runs on 15 Nov). What this
    // test measures is the model's request, which the wait below reads, so `goto` need only
    // reach the parsed document.
    await page.goto('/n001/wine', { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(
      () =>
        Boolean((document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded),
      undefined,
      { timeout: 60_000 },
    )
    expect(asked.picture, 'the picture was never asked for').toBeDefined()
    expect(asked.model, 'the model was never asked for').toBeDefined()
    const waited = asked.model! - asked.picture!
    expect(waited, 'the model did not wait for the picture').toBeGreaterThanOrEqual(
      PICTURE_HEAD_START_MAX_MS - 100,
    )
    expect(waited, 'the model waited past the head start').toBeLessThan(
      PICTURE_HEAD_START_MAX_MS + 3_000,
    )
  })

  test('carries the payload dimensions so the browser can plan the decode', async ({ page }) => {
    // The payload has carried width/height since the CMS started storing them and
    // this element ignored them until 2026-09-04. Their absence never showed as
    // layout shift — CSS sizes the element absolutely — so nothing caught it.
    await page.route('**/api/public/viewer/**', async (route) => route.continue())
    await page.goto('/n001/wine')
    const img = page.locator('.stage__placeholder')
    await img.waitFor({ state: 'attached', timeout: 30_000 })
    const dims = await img.evaluate((el: HTMLImageElement) => ({
      w: el.getAttribute('width'),
      h: el.getAttribute('height'),
    }))
    expect(
      dims,
      'the placeholder lost its intrinsic dimensions — they come from the payload ' +
        'and let the browser plan the decode before the bytes arrive',
    ).toEqual({ w: '1200', h: '1500' })
  })

  test('NEGATIVE CONTROL: a payload with no poster paints no image during the download', async ({
    page,
  }) => {
    await throttle(page)
    await page.route('**/api/public/viewer/**', async (route) => {
      const response = await route.fetch()
      const body = (await response.json()) as {
        product?: { posterFallback?: unknown }
        colourways?: { poster?: unknown }[]
        selectedColourway?: { poster?: unknown } | null
      }
      if (body.product) body.product.posterFallback = null
      for (const c of body.colourways ?? []) c.poster = null
      if (body.selectedColourway) body.selectedColourway.poster = null
      await route.fulfill({ response, json: body })
    })
    await page.goto('/n001/wine')
    await expect(page.locator('.stage__loading')).toBeVisible({ timeout: 20_000 })
    await expect(page.locator('.stage__placeholder')).toHaveCount(0)
  })

  test('mounts <model-viewer> in neutral lighting when /env/studio-soft.hdr is delayed 6 s, then upgrades without loadfailure', async ({
    page,
  }) => {
    const loadFailures: string[] = []
    page.on('console', (msg) => {
      if (msg.text().includes('loadfailure')) loadFailures.push(msg.text())
    })

    let releaseHdr!: () => void
    const hdrGate = new Promise<void>((resolve) => {
      releaseHdr = resolve
    })
    let releaseGlb!: () => void
    const glbGate = new Promise<void>((resolve) => {
      releaseGlb = resolve
    })
    await page.route('**/env/studio-soft.hdr', async (route) => {
      await hdrGate
      await route.continue()
    })
    // Hold the GLB until HDR upgrades so software WebGL uploading the 4608-px weave does not
    // block the main thread while we watch for the upgrade.
    await page.route('**/*.glb', async (route) => {
      await glbGate
      await route.continue()
    })

    // 6 s, not 3: until 24 Dec 2026 the page gave up at 4 s and kept the garment too light for the
    // whole visit, and a 3 s delay could not show it.
    const releaseTimer = setTimeout(() => releaseHdr(), 6_000)
    try {
      await page.goto('/n001/wine', { waitUntil: 'domcontentloaded' })

      // `<model-viewer>` mounts immediately with `environment-image="neutral"` before HDR arrives.
      await page.locator('model-viewer').waitFor({ state: 'attached', timeout: 10_000 })
      const initialEnv = await page.evaluate(() =>
        document.querySelector('model-viewer')?.getAttribute('environment-image'),
      )
      expect(initialEnv).toBe('neutral')

      // Once the delayed HDR arrives and validates, `environment-image` upgrades to `blob:...#studio-soft.hdr`.
      await page.waitForFunction(
        () => {
          const env = document.querySelector('model-viewer')?.getAttribute('environment-image')
          return (
            typeof env === 'string' && env.startsWith('blob:') && env.endsWith('#studio-soft.hdr')
          )
        },
        undefined,
        { timeout: 15_000 },
      )
      releaseGlb()
      await page.waitForFunction(
        () =>
          Boolean((document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded),
        undefined,
        { timeout: 60_000 },
      )
      expect(loadFailures).toEqual([])
    } finally {
      clearTimeout(releaseTimer)
      releaseHdr()
      releaseGlb()
    }
  })

  test('fetches zero 3D chunks, HDR, meshopt decoder, or GLB under Save-Data', async ({ page }) => {
    const forbidden: string[] = []
    page.on('request', (request) => {
      const url = request.url()
      if (
        /\/model-viewer-[^/]*\.js$/.test(url) ||
        url.endsWith('/env/studio-soft.hdr') ||
        url.endsWith('/meshopt_decoder.js') ||
        url.endsWith('.glb')
      ) {
        forbidden.push(url)
      }
    })

    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', {
        configurable: true,
        value: { saveData: true },
      })
    })

    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 20_000 })
    await page
      .locator('.stage__error:not([hidden])')
      .waitFor({ state: 'attached', timeout: 10_000 })
    expect(forbidden, 'Save-Data must never request 3D assets').toEqual([])
  })
})

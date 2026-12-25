import { expect, test } from '@playwright/test'

/**
 * A MODEL DOWNLOAD THAT ANSWERS AND THEN SENDS NOTHING — issue #41.
 *
 * On 2026-09-24 Cloudflare's Islamabad edge answered every fresh model request with `200` and its headers, then sent
 * 0 body bytes. Before this, the stage read "LOADING 3D MODEL · 0.0 MB" for as long as the tab stayed open.
 *
 * `e2e/serve.mjs`'s stall route reproduces that exact shape — headers, then silence — for the first three requests
 * under a key (the first after 64 KB, the others after nothing), then serves the real file. The API response is rewritten here to point the model at a key unique to
 * this run, so parallel runs never share a counter.
 *
 * `page.clock` skips the three 12 s silences instead of waiting 36 s. It is resumed before TRY 3D AGAIN, so the
 * real download and model-viewer's own frames run on real time.
 *
 * In the `webgl` project on purpose (the file name matches its `testMatch`): without a WebGL context
 * `canRender3D()` is false, the page never downloads a model, and every assertion below would be about a poster
 * path this change does not touch.
 */
test('a download that stops sending retries, then offers TRY 3D AGAIN, which loads the model', async ({
  page,
}, info) => {
  test.setTimeout(120_000)
  const key = `k${info.retry}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
  await page.route('**/api/public/viewer/**', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    json.product.glbUrl = json.product.glbUrl.replace('/fixtures/', `/fixtures/stall/${key}/3/`)
    await route.fulfill({ response, json })
  })

  await page.clock.install()
  const firstRequest = page.waitForRequest(/\/fixtures\/stall\//)
  await page.goto('/n001/wine')
  await firstRequest

  // The first attempt stalls AFTER 64 KB (the fixture sends that much, then nothing), so the readout has moved
  // off zero. That is what makes the next assertion mean something: "TRYING AGAIN" shows only once the retry has
  // reset the count to 0, and a stale 0.1 MB would keep it hidden. "0.1 / 0.1 MB" since polish F12: the garment
  // data now names the model's size (86,100 bytes here), so the readout shows a total, and both round to 0.1.
  // The time left (" · ~1S LEFT") shows only when those 64 KB arrive in more than one piece, since a rate
  // needs two readings; that varies run to run (1 run in 5 had it, 2026-10-05), so it may or may not be there.
  await expect(page.locator('.working__meta')).toContainText('0.1 MB done')
  const retryLine = page.locator('.stage__loading-detail', { hasText: 'DOWNLOAD STOPPED' })
  await expect(retryLine).toHaveCount(0)
  await page.clock.fastForward(12_500)
  await page.clock.runFor(750)
  await expect(page.getByText('DOWNLOAD STOPPED · TRYING AGAIN (2 OF 3)')).toBeVisible()
  await page.clock.fastForward(12_500)
  await page.clock.runFor(750)
  await expect(page.getByText('DOWNLOAD STOPPED · TRYING AGAIN (3 OF 3)')).toBeVisible()
  await page.clock.fastForward(12_500)

  const notice = page.locator('.stage__error:not([hidden])')
  await expect(notice).toHaveText(
    'The 3D model stopped downloading. Press TRY 3D AGAIN, or come back later. ' +
      'The colors, fabric and specifications on this page are correct, ' +
      'and you can still send an inquiry below.',
  )
  const retry = page.getByRole('button', { name: 'TRY 3D AGAIN' })
  await expect(retry).toBeVisible()
  // The blurred download-time photo leaves with the download, and the colour's picture is drawn
  // sharp in its place (VA-03, owner-approved 2026-10-01; until then no failure state drew one).
  await expect(page.locator('.stage__placeholder')).toHaveCount(0)
  await expect(page.locator('.stage__picture')).toBeVisible()
  // Stopping is not loading: the readout is gone, not frozen.
  await expect(page.locator('.stage__loading')).toHaveCount(0)

  // Request 4 under this key is served for real.
  await page.clock.resume()
  await retry.click()
  await expect(retry).toHaveCount(0)
  await expect(page.locator('.stage__error')).toBeHidden()
  await page.waitForFunction(
    () => (document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded === true,
    null,
    { timeout: 90_000 },
  )
})

test('connection failures stop at three requests and an explicit retry restores the real model', async ({
  page,
}) => {
  let requests = 0
  let broken = true
  await page.route('**/fixtures/*.glb', async (route) => {
    requests++
    if (broken) await route.abort('failed')
    else await route.continue()
  })
  await page.goto('/n001/wine')
  const retry = page.getByRole('button', { name: 'TRY 3D AGAIN' })
  await expect(retry).toBeVisible()
  expect(requests).toBe(3)
  await expect(page.locator('.stage__picture')).toBeVisible()
  broken = false
  await retry.click()
  await page.waitForFunction(
    () => (document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded === true,
  )
  expect(requests).toBe(4)
  await expect(retry).toHaveCount(0)
})

test('a missing model is requested once and failed pictures show deliberate recovery', async ({
  page,
}) => {
  let models = 0
  await page.route('**/fixtures/*.glb', async (route) => {
    models++
    await route.fulfill({ status: 404, body: 'missing' })
  })
  await page.route(/\/fixtures\/.*\.(webp|png|jpg)/, (route) =>
    route.fulfill({ status: 404, body: '' }),
  )
  await page.goto('/n001/wine')
  await expect(page.getByRole('button', { name: 'TRY PICTURE AGAIN' })).toBeVisible()
  await expect(page.locator('.stage__picture')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'TRY 3D AGAIN' })).toHaveCount(0)
  expect(models).toBe(1)
  await expect(page.getByRole('link', { name: /email/i }).first()).toBeVisible()
})

test('a hung preparing decode times out after 15,000 ms visible time and recovers on TRY 3D AGAIN', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const diagnostics: string[] = []
  page.on('console', (msg) => {
    if (msg.text().includes('[viewer:')) diagnostics.push(msg.text())
  })

  let glbRequests = 0
  await page.route('**/fixtures/*.glb', async (route) => {
    glbRequests += 1
    await route.continue()
  })

  let blockDecoder = true
  let releaseDecoder!: () => void
  const decoderHold = new Promise<void>((resolve) => {
    releaseDecoder = resolve
  })
  await page.route('**/meshopt_decoder.js', async (route) => {
    if (blockDecoder) {
      await decoderHold
      await route.continue().catch(() => {})
      return
    }
    await route.continue()
  })

  await page.clock.install()
  try {
    const glbDone = page.waitForEvent('requestfinished', (req) => req.url().endsWith('.glb'))
    // `domcontentloaded`: the page warms the decoder as a script before React
    // (`warmMeshoptDecoder`, bootstrap3d.ts), so the held decoder also holds the `load` event.
    await page.goto('/n001/wine', { waitUntil: 'domcontentloaded' })
    await glbDone
    expect(glbRequests).toBe(1)

    // Wait until `<model-viewer>` is attached and has received the blob URL (`preparing`).
    await page.waitForFunction(() => {
      const mv = document.querySelector('model-viewer') as { src?: string | null } | null
      return Boolean(mv?.src?.startsWith('blob:'))
    })
    await expect(page.locator('.stage__loading')).toBeVisible()

    // Fast-forward past the 15,000 ms decode watchdog.
    await page.clock.fastForward(15_500)

    const retry = page.getByRole('button', { name: 'TRY 3D AGAIN' })
    await expect(retry).toBeVisible()
    await expect(page.locator('.stage__picture')).toBeVisible()
    await expect(page.locator('.stage__loading')).toHaveCount(0)
    expect(diagnostics.join('\n')).toContain('[viewer:model-decode-timeout]')

    // Unblock the decoder, resume real time, and verify TRY 3D AGAIN fetches a fresh GLB and loads.
    blockDecoder = false
    releaseDecoder()
    await page.clock.resume()
    const freshGlb = page.waitForEvent('requestfinished', (req) => req.url().endsWith('.glb'))
    await retry.click()
    await freshGlb
    expect(glbRequests).toBe(2)
    await expect(retry).toHaveCount(0)
    await page.waitForFunction(
      () =>
        (document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded === true,
      null,
      { timeout: 60_000 },
    )
  } finally {
    blockDecoder = false
    releaseDecoder()
  }
})

test('a captive-portal 200 text/html GLB response requests once, offers TRY 3D AGAIN, and recovers on click', async ({
  page,
}) => {
  let requests = 0
  await page.route('**/fixtures/*.glb', async (route) => {
    requests++
    if (requests === 1) {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><html><body><h1>Sign in to Wi-Fi</h1></body></html>',
      })
      return
    }
    await route.continue()
  })

  await page.goto('/n001/wine')
  const retry = page.getByRole('button', { name: 'TRY 3D AGAIN' })
  await expect(retry).toBeVisible()
  await expect(page.locator('.stage__picture')).toBeVisible()
  expect(requests).toBe(1)

  await retry.click()
  await page.waitForFunction(
    () => (document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded === true,
    null,
    { timeout: 60_000 },
  )
  expect(requests).toBe(2)
  await expect(retry).toHaveCount(0)
})

/**
 * 25 Dec 2026, on the live site: with the 3D library loaded and the signal lost during the download,
 * the page gave up, the signal came back and nothing was asked for again. Only a lost library was.
 */
test('a 3D download lost with the signal starts again by itself when the signal returns', async ({
  page,
}) => {
  let offline = true
  let requests = 0
  await page.route('**/fixtures/*.glb', async (route) => {
    requests++
    return offline ? route.abort('internetdisconnected') : route.continue()
  })
  await page.goto('/n001/wine')
  const retry = page.getByRole('button', { name: 'TRY 3D AGAIN' })
  await expect(retry).toBeVisible({ timeout: 30_000 })
  expect(await page.evaluate(() => customElements.get('model-viewer') !== undefined)).toBe(true)

  offline = false
  const before = requests
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await page.waitForFunction(
    () => (document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded === true,
    null,
    { timeout: 60_000 },
  )
  expect(requests, 'one new ask, not one per event').toBe(before + 1)
  await expect(retry).toHaveCount(0)
})

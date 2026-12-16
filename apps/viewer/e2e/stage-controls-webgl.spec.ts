import { expect, test } from '@playwright/test'
import { waitForModel } from './faults'

type ModelViewerState = {
  theta: number
  phi: number
  radius: number
  fov: number
  target: { x: number; y: number; z: number }
}

async function readCamera(page: import('@playwright/test').Page): Promise<ModelViewerState> {
  return page.evaluate(() => {
    const mv = document.querySelector('model-viewer') as HTMLElement & {
      getCameraOrbit: () => { theta: number; phi: number; radius: number }
      getFieldOfView: () => number
      getCameraTarget: () => { x: number; y: number; z: number }
    }
    const orbit = mv.getCameraOrbit()
    const target = mv.getCameraTarget()
    return {
      theta: orbit.theta,
      phi: orbit.phi,
      radius: orbit.radius,
      fov: mv.getFieldOfView(),
      target: { x: target.x, y: target.y, z: target.z },
    }
  })
}

test.describe('Stage single-pointer controls (WCAG 2.5.1 & 2.5.7)', () => {
  test('zoom, rotate, pan, and reset work via single clicks without overlapping the garment', async ({
    page,
  }) => {
    await page.goto('/n001/wine')
    await waitForModel(page)

    const zoomIn = page.locator('.stage__inspect button[aria-label="Zoom in"]')
    const zoomOut = page.locator('.stage__inspect button[aria-label="Zoom out"]')
    const resetBtn = page.locator('.stage__inspect button[aria-label="Reset view"]')
    const moveToggle = page.locator('button[aria-controls="stage-move-tray"]')

    await expect(zoomIn).toBeVisible()
    await expect(zoomOut).toBeVisible()
    await expect(resetBtn).toBeVisible()
    await expect(moveToggle).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator('#stage-move-tray')).toHaveCount(0)

    // Controls sit below the 3D stage canvas (0px garment overlap) and meet the 44px target floor.
    const layout = await page.evaluate(() => {
      const canvas = document.querySelector('.stage__canvas')?.getBoundingClientRect()
      const controls = document.querySelector('.stage__controls')?.getBoundingClientRect()
      const buttons = [...document.querySelectorAll('.stage__inspect button')].map((b) => {
        const r = b.getBoundingClientRect()
        return { label: b.getAttribute('aria-label'), width: r.width, height: r.height }
      })
      return {
        clearOfCanvas: canvas && controls ? controls.top >= canvas.bottom - 1 : false,
        buttons,
      }
    })
    expect(layout.clearOfCanvas, 'inspection controls overlap the 3D stage canvas').toBe(true)
    for (const btn of layout.buttons) {
      expect(btn.width, `${btn.label} width < 44px`).toBeGreaterThanOrEqual(44)
      expect(btn.height, `${btn.label} height < 44px`).toBeGreaterThanOrEqual(44)
    }

    const initial = await readCamera(page)

    // Single-pointer Zoom In narrows field of view; Zoom Out widens it back.
    await zoomIn.click()
    await expect
      .poll(async () => (await readCamera(page)).fov, { timeout: 5000 })
      .toBeLessThan(initial.fov - 1)
    const zoomedIn = await readCamera(page)

    await zoomOut.click()
    await expect
      .poll(async () => (await readCamera(page)).fov, { timeout: 5000 })
      .toBeGreaterThan(zoomedIn.fov + 1)

    // Expand MOVE disclosure tray and exercise 4-way Rotate and 4-way Pan pads.
    await moveToggle.click()
    await expect(moveToggle).toHaveAttribute('aria-expanded', 'true')
    const tray = page.locator('#stage-move-tray')
    await expect(tray).toBeVisible()
    // Above 34rem the toolbar already shows Zoom/Reset, so the tray's fallback row stays hidden.
    await expect(tray.locator('.viewer-ctrl-tray__zoom')).toBeHidden()

    const trayButtons = await tray.locator('button:visible').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect()
        return { label: el.getAttribute('aria-label'), width: r.width, height: r.height }
      }),
    )
    expect(trayButtons.length).toBeGreaterThanOrEqual(8)
    for (const btn of trayButtons) {
      expect(btn.width, `${btn.label} width < 44px`).toBeGreaterThanOrEqual(44)
      expect(btn.height, `${btn.label} height < 44px`).toBeGreaterThanOrEqual(44)
    }

    const beforeRotate = await readCamera(page)
    await tray.locator('button[aria-label="Rotate right"]').click()
    await expect
      .poll(async () => Math.abs((await readCamera(page)).theta - beforeRotate.theta), {
        timeout: 5000,
      })
      .toBeGreaterThan(0.15)

    // Press-and-hold on Rotate right steps continuously (> 1 single 20deg / 0.35rad step) (#877).
    const beforeHold = await readCamera(page)
    const rotateRight = tray.locator('button[aria-label="Rotate right"]')
    const box = await rotateRight.boundingBox()
    expect(box).not.toBeNull()
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.down()
      await page.waitForTimeout(550)
      await page.mouse.up()
    }
    await expect
      .poll(async () => Math.abs((await readCamera(page)).theta - beforeHold.theta), {
        timeout: 5000,
      })
      .toBeGreaterThan(0.6)

    const beforeTilt = await readCamera(page)
    await tray.locator('button[aria-label="Rotate up"]').click()
    await expect
      .poll(async () => Math.abs((await readCamera(page)).phi - beforeTilt.phi), {
        timeout: 5000,
      })
      .toBeGreaterThan(0.1)

    const beforePan = await readCamera(page)
    await tray.locator('button[aria-label="Pan right"]').click()
    await expect
      .poll(
        async () => {
          const cur = await readCamera(page)
          return Math.hypot(
            cur.target.x - beforePan.target.x,
            cur.target.y - beforePan.target.y,
            cur.target.z - beforePan.target.z,
          )
        },
        { timeout: 5000 },
      )
      .toBeGreaterThan(0.01)

    // Reset returns orbit, target, and FOV to the initial front view.
    await resetBtn.click()
    await expect
      .poll(async () => Math.abs((await readCamera(page)).fov - initial.fov), { timeout: 5000 })
      .toBeLessThan(0.5)
    await expect
      .poll(
        async () => {
          const cur = await readCamera(page)
          return Math.hypot(
            cur.target.x - initial.target.x,
            cur.target.y - initial.target.y,
            cur.target.z - initial.target.z,
          )
        },
        { timeout: 5000 },
      )
      .toBeLessThan(0.02)
  })

  test('narrow phone plinth stays on one row at rest and exposes zoom inside the Move tray', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto('/n001/wine')
    await waitForModel(page)

    const row = await page.evaluate(() => {
      const plinth = document.querySelector('.stage__plinth')?.getBoundingClientRect()
      const children = [...document.querySelectorAll('.stage__controls > *')].map((el) =>
        el.getBoundingClientRect(),
      )
      const tops = [...new Set(children.map((r) => Math.round(r.top)))]
      const leftOverflow = plinth ? Math.min(...children.map((r) => r.left - plinth.left)) : -1
      const rightOverflow = plinth ? Math.min(...children.map((r) => plinth.right - r.right)) : -1
      return { tops: tops.length, leftOverflow, rightOverflow }
    })
    expect(row.tops, 'plinth controls wrapped onto a second row at 320px').toBe(1)
    expect(row.leftOverflow).toBeGreaterThanOrEqual(-1)
    expect(row.rightOverflow).toBeGreaterThanOrEqual(-1)

    const initial = await readCamera(page)
    await page.locator('button[aria-controls="stage-move-tray"]').click()
    const trayZoomIn = page.locator('#stage-move-tray button[aria-label="Zoom in"]')
    await expect(trayZoomIn).toBeVisible()
    await trayZoomIn.click()
    await expect
      .poll(async () => (await readCamera(page)).fov, { timeout: 5000 })
      .toBeLessThan(initial.fov - 1)
  })

  const compactPlinthCases = [
    {
      label: '570x800 viewport above the old 560px media query',
      viewport: { width: 570, height: 800 },
      rootFontSize: null,
    },
    {
      label: '844x390 landscape phone in two-column layout',
      viewport: { width: 844, height: 390 },
      rootFontSize: null,
    },
    {
      label: '1440x900 desktop at 200% root font size',
      viewport: { width: 1440, height: 900 },
      rootFontSize: '200%',
    },
  ] as const

  for (const { label, viewport, rootFontSize } of compactPlinthCases) {
    test(`tray zoom and reset stay visible and functional on ${label}`, async ({ page }) => {
      if (rootFontSize) {
        await page.addInitScript((size) => {
          const apply = () => {
            document.documentElement.style.fontSize = size
          }
          if (document.documentElement) apply()
          else window.addEventListener('DOMContentLoaded', apply, { once: true })
        }, rootFontSize)
      }
      await page.setViewportSize(viewport)
      await page.goto('/n001/wine')
      await waitForModel(page)

      // Quick toolbar zoom/reset buttons are hidden at <=34rem plinth width (no duplicates).
      for (const btn of await page.locator('.stage__inspect-quick').all()) {
        await expect(btn).toBeHidden()
      }

      const moveToggle = page.locator('button[aria-controls="stage-move-tray"]')
      await moveToggle.click()

      const tray = page.locator('#stage-move-tray')
      const trayZoom = tray.locator('.viewer-ctrl-tray__zoom')
      await expect(trayZoom).toBeVisible()

      // Read the start once the camera has settled: at 200% text the open tray shrinks the stage
      // (980 to 708px tall at 1440x900, measured 2026-12-16) and model-viewer re-frames from 34.7°
      // to 30° about a second later, which is also where Reset returns.
      let settledFov = Number.NaN
      await expect
        .poll(
          async () => {
            const before = (await readCamera(page)).fov
            await page.waitForTimeout(400)
            const after = (await readCamera(page)).fov
            const steady = Math.abs(after - settledFov) < 0.01 && Math.abs(after - before) < 0.01
            settledFov = after
            return steady
          },
          { timeout: 10_000 },
        )
        .toBe(true)
      const initial = await readCamera(page)

      const trayZoomOut = trayZoom.locator('button[aria-label="Zoom out"]')
      const trayZoomIn = trayZoom.locator('button[aria-label="Zoom in"]')
      const trayReset = trayZoom.locator('button[aria-label="Reset view"]')
      await expect(trayZoomOut).toBeVisible()
      await expect(trayZoomIn).toBeVisible()
      await expect(trayReset).toBeVisible()

      const sizes = await trayZoom.locator('button').evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect()
          return { label: el.getAttribute('aria-label'), width: r.width, height: r.height }
        }),
      )
      for (const btn of sizes) {
        expect(btn.width, `${btn.label} width < 44px`).toBeGreaterThanOrEqual(44)
        expect(btn.height, `${btn.label} height < 44px`).toBeGreaterThanOrEqual(44)
      }

      await trayZoomIn.click()
      await expect
        .poll(async () => (await readCamera(page)).fov, { timeout: 5000 })
        .toBeLessThan(initial.fov - 1)
      const zoomedIn = await readCamera(page)

      await trayZoomOut.click()
      await expect
        .poll(async () => (await readCamera(page)).fov, { timeout: 5000 })
        .toBeGreaterThan(zoomedIn.fov + 1)

      await trayZoomIn.click()
      await expect
        .poll(async () => (await readCamera(page)).fov, { timeout: 5000 })
        .toBeLessThan(initial.fov - 1)

      await trayReset.click()
      await expect
        .poll(async () => Math.abs((await readCamera(page)).fov - initial.fov), { timeout: 5000 })
        .toBeLessThan(0.5)
    })
  }

  for (const route of ['/n001/wine', '/ru/products/n001/wine'] as const) {
    for (const scenario of [
      { name: '844x390 landscape', width: 844, height: 390, textScale: 100, expectTwoCols: false },
      {
        name: '900x600 narrow desktop',
        width: 900,
        height: 600,
        textScale: 100,
        expectTwoCols: false,
      },
      { name: '320x568 mobile', width: 320, height: 568, textScale: 100, expectTwoCols: false },
      {
        name: '320x568 mobile at 200% text',
        width: 320,
        height: 568,
        textScale: 200,
        expectTwoCols: false,
      },
      { name: '1440x900 desktop', width: 1440, height: 900, textScale: 100, expectTwoCols: true },
    ] as const) {
      test(`move tray reflows without horizontal overflow on ${route} (${scenario.name})`, async ({
        page,
      }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await page.setViewportSize({ width: scenario.width, height: scenario.height })
        if (scenario.textScale === 200) {
          await page.addInitScript(() => {
            const double = () => {
              const root = document.documentElement
              if (!root) return false
              root.style.setProperty('font-size', '200%', 'important')
              return true
            }
            if (!double()) {
              new MutationObserver((_records, watcher) => {
                if (double()) watcher.disconnect()
              }).observe(document, { childList: true })
            }
          })
        }

        await page.goto(route)
        await waitForModel(page)

        if (scenario.textScale === 200) {
          expect(
            await page.evaluate(() => getComputedStyle(document.documentElement).fontSize),
            '200% root text size did not apply',
          ).toBe('32px')
        }

        await page.locator('button[aria-controls="stage-move-tray"]').click()
        const tray = page.locator('#stage-move-tray')
        await expect(tray).toBeVisible()

        const metrics = await page.evaluate(() => {
          const doc = document.documentElement
          const trayEl = document.querySelector<HTMLElement>('#stage-move-tray')
          if (!trayEl) throw new Error('missing #stage-move-tray')
          const trayRect = trayEl.getBoundingClientRect()
          const pads = [...trayEl.querySelectorAll<HTMLElement>('.viewer-ctrl-pad')].map((pad) => {
            const r = pad.getBoundingClientRect()
            const style = getComputedStyle(pad)
            return {
              scrollWidth: pad.scrollWidth,
              clientWidth: pad.clientWidth,
              left: r.left,
              right: r.right,
              top: r.top,
              borderLeftWidth: Number.parseFloat(style.borderLeftWidth),
              borderTopWidth: Number.parseFloat(style.borderTopWidth),
            }
          })
          const dpadButtons = [
            ...trayEl.querySelectorAll<HTMLElement>('.viewer-ctrl-dpad button'),
          ].map((btn) => {
            const r = btn.getBoundingClientRect()
            return {
              label: btn.getAttribute('aria-label'),
              width: r.width,
              height: r.height,
              left: r.left,
              right: r.right,
            }
          })
          return {
            docScrollWidth: doc.scrollWidth,
            docClientWidth: doc.clientWidth,
            trayScrollWidth: trayEl.scrollWidth,
            trayClientWidth: trayEl.clientWidth,
            trayLeft: trayRect.left,
            trayRight: trayRect.right,
            pads,
            dpadButtons,
          }
        })

        expect(
          metrics.docScrollWidth,
          `document overflows horizontally (${metrics.docScrollWidth} > ${metrics.docClientWidth})`,
        ).toBeLessThanOrEqual(metrics.docClientWidth)
        expect(
          metrics.trayScrollWidth,
          `#stage-move-tray overflows horizontally (${metrics.trayScrollWidth} > ${metrics.trayClientWidth})`,
        ).toBeLessThanOrEqual(metrics.trayClientWidth)

        expect(metrics.pads).toHaveLength(2)
        const [firstPad, secondPad] = metrics.pads
        expect(firstPad).toBeDefined()
        expect(secondPad).toBeDefined()
        if (!firstPad || !secondPad) return

        for (const pad of metrics.pads) {
          expect(
            pad.scrollWidth,
            `.viewer-ctrl-pad overflows horizontally (${pad.scrollWidth} > ${pad.clientWidth})`,
          ).toBeLessThanOrEqual(pad.clientWidth)
          expect(pad.left).toBeGreaterThanOrEqual(metrics.trayLeft - 1)
          expect(pad.right).toBeLessThanOrEqual(metrics.trayRight + 1)
        }

        if (scenario.expectTwoCols) {
          expect(
            Math.abs(firstPad.top - secondPad.top),
            'desktop tray pads should sit side by side',
          ).toBeLessThanOrEqual(2)
          expect(secondPad.borderLeftWidth).toBeGreaterThan(0)
          expect(secondPad.borderTopWidth).toBe(0)
        } else {
          expect(secondPad.top, 'narrow tray pads should stack vertically').toBeGreaterThan(
            firstPad.top + 20,
          )
          expect(secondPad.borderTopWidth).toBeGreaterThan(0)
          expect(secondPad.borderLeftWidth).toBe(0)
        }

        expect(metrics.dpadButtons).toHaveLength(8)
        for (const btn of metrics.dpadButtons) {
          expect(btn.width, `${btn.label} width < 44px`).toBeGreaterThanOrEqual(44)
          expect(btn.height, `${btn.label} height < 44px`).toBeGreaterThanOrEqual(44)
          expect(btn.left, `${btn.label} clipped on left`).toBeGreaterThanOrEqual(
            metrics.trayLeft - 1,
          )
          expect(btn.right, `${btn.label} clipped on right`).toBeLessThanOrEqual(
            metrics.trayRight + 1,
          )
          expect(btn.right, `${btn.label} extends past viewport`).toBeLessThanOrEqual(
            metrics.docClientWidth + 1,
          )
        }
      })
    }
  }

  test('rapid multi-tap rotate and zoom accumulate steps and auto cameraTarget pan clamps at 0.75 m', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('/n001/wine')
    await waitForModel(page)

    const zoomIn = page.locator('.stage__inspect button[aria-label="Zoom in"]')
    const moveToggle = page.locator('button[aria-controls="stage-move-tray"]')
    await moveToggle.click()
    const tray = page.locator('#stage-move-tray')
    await expect(tray).toBeVisible()

    const initial = await readCamera(page)

    // Three rapid Rotate left taps without waiting for the 396 ms damping settle window
    // should accumulate ~60deg (1.047 rad), well past a single 20deg (0.349 rad) step.
    const rotateLeft = tray.locator('button[aria-label="Rotate left"]')
    await rotateLeft.click()
    await rotateLeft.click()
    await rotateLeft.click()

    await expect
      .poll(async () => Math.abs((await readCamera(page)).theta - initial.theta), {
        timeout: 5000,
      })
      .toBeGreaterThan(0.85)

    // Three rapid Zoom in taps should accumulate three 0.8x FOV steps (~30 * 0.8^3 = 15.36deg),
    // well below a single step (~24deg).
    await zoomIn.click()
    await zoomIn.click()
    await zoomIn.click()

    await expect
      .poll(async () => (await readCamera(page)).fov, { timeout: 5000 })
      .toBeLessThan(initial.fov * 0.65)

    // Repeated Pan up clicks on /n001/wine (which configures cameraTarget: 'auto auto auto')
    // must clamp within DEFAULT_MAX_PAN_OFFSET_M (0.75 m) of the initial resolved target.
    const panUp = tray.locator('button[aria-label="Pan up"]')
    for (let i = 0; i < 15; i += 1) {
      await panUp.click()
    }

    await expect
      .poll(async () => (await readCamera(page)).target.y - initial.target.y, { timeout: 5000 })
      .toBeGreaterThan(0.5)

    // Wait briefly for camera damping to settle at its goal, then verify it stayed within 0.75 m.
    await page.waitForTimeout(600)
    const afterPan = await readCamera(page)
    expect(afterPan.target.y - initial.target.y).toBeLessThanOrEqual(0.76)
  })
})

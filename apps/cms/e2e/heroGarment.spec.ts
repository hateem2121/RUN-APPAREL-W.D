import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FAMILY_PAGES } from '../src/lib/familyPages'
import { answerCardPictures } from './cardPictures'
import { expect, type Page, test } from './offlineMedia'
import { asProductionServesIt, controlRows, stillsSeen } from './oneGarment'
import { scriptsHaveRun } from './pageReady'

/**
 * The buyer pages' garment, turning in 3D in the hero (the look-and-feel audit of 28 Nov 2026; the
 * owner: "it must feel like the garment lives in the hero section"; the 3D starts at the visitor's
 * first movement, his choice the same day). `HeroGarment.tsx` has the reasons.
 *
 * What would have to break for these to fail: the box coming back around the picture, the 3D
 * fetched before anyone moves (Lighthouse would then pay for it, and every phone that only reads),
 * a movement that never starts it, a real Meshopt model that does not render, the hero moving when
 * the 3D arrives, the still staying under the shown model (two garments at once), the garment
 * turning by itself under reduced motion, or a failed model that takes the still with it.
 *
 * Like `liveGarment.spec.ts`, the model is the seeded, Meshopt-compressed n001.glb (`pnpm
 * seed:assets`) served in place of the CMS's address, with the viewer's own decoder; CI's database
 * holds one Sportswear garment with a model, so there the activewear page must show one.
 */
const REPO = fileURLToPath(new URL('../../../', import.meta.url))
const SEEDED_MODEL = join(REPO, 'tools/asset-pipeline/output/n001.glb')
const viewerRequire = createRequire(join(REPO, 'apps/viewer/package.json'))

/** Counts every request the 3D would make: model-viewer's chunk, the decoder, the model. */
async function serve(page: Page, model: 'real' | 'missing') {
  const fetched: string[] = []
  page.on('request', (request) => {
    const url = request.url()
    if (/\.glb(\?|$)|meshopt_decoder|model-viewer|studio-soft\.hdr/.test(url)) fetched.push(url)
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
  if (model === 'missing') {
    await page.route('**/*.glb', (route) => route.fulfill({ status: 404, body: '' }))
  } else {
    if (!existsSync(SEEDED_MODEL))
      throw new Error(`run \`pnpm seed:assets\`: ${SEEDED_MODEL} is missing`)
    await page.route('**/*.glb', (route) =>
      route.fulfill({ body: readFileSync(SEEDED_MODEL), contentType: 'model/gltf-binary' }),
    )
  }
  return fetched
}

/** Opens the first buyer page whose hero has a 3D garment, acting like a person (no webdriver). */
async function openWithHeroGarment(page: Page): Promise<string> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false })
  })
  // The still is a resized card picture: answered with one of the size it asks for, as a real
  // render is (`cardPictures.ts`). The suite's 2 x 2 stand-in is a failed load to WebKit, which then
  // draws the placeholder and leaves no still to test.
  await answerCardPictures(page)
  // The seeded pictures are not served from this origin, so the hero drew the failed-picture panel
  // and never a photo: the shape the buyer pages' double garment hid behind (2 Jan 2027).
  await page.route('**/n001-*.webp', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1500"><rect width="100%" height="100%" fill="#888"/></svg>',
    }),
  )
  for (const { path } of FAMILY_PAGES) {
    await page.goto(path)
    if ((await page.locator('.hero-garment').count()) === 0) continue
    await scriptsHaveRun(page)
    await asProductionServesIt(page, '.family-hero__frame')
    await expect(page.locator('.family-hero__frame > picture > img')).toHaveCount(1)
    return path
  }
  if (process.env.CI) throw new Error('no buyer page has a 3D hero garment, and CI seeds one')
  test.skip(true, 'no published garment with a model in this local database')
  return ''
}

const heroBoxes = (page: Page) =>
  page.evaluate(() => {
    const box = (selector: string) => {
      const element = document.querySelector(selector)
      if (!element) throw new Error(`no ${selector}`)
      const { top, left, width, height } = element.getBoundingClientRect()
      return { top: Math.round(top), left: Math.round(left), width, height }
    }
    return {
      hero: box('.site-hero'),
      frame: box('.family-hero__frame'),
      lede: box('.site-hero .site-lede'),
    }
  })

test.describe('the buyer page’s garment lives in the hero', () => {
  test('no box: no border, no fill, no rounded corners around the garment', async ({ page }) => {
    await openWithHeroGarment(page)
    const frame = await page.locator('.family-hero__frame').evaluate((element) => {
      const style = getComputedStyle(element)
      return {
        border: style.borderTopWidth,
        background: style.backgroundColor,
        radius: style.borderTopLeftRadius,
        shadow: style.boxShadow,
      }
    })
    expect(frame).toEqual({
      border: '0px',
      background: 'rgba(0, 0, 0, 0)',
      radius: '0px',
      shadow: 'none',
    })
  })

  test('nothing of the 3D is fetched until the visitor moves', async ({ page }) => {
    const fetched = await serve(page, 'real')
    await openWithHeroGarment(page)
    await page.waitForLoadState('load')
    await page.waitForTimeout(1500)
    await expect(page.locator('.hero-garment')).toHaveAttribute('data-hero-garment', 'waiting')
    await expect(page.locator('.hero-garment .live-garment')).toHaveCount(0)
    expect(fetched, 'the 3D was fetched before anyone moved').toEqual([])
  })

  test('the first mouse move brings the real model in, over the still, and nothing moves', async ({
    page,
    browserName,
  }) => {
    const errors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    const fetched = await serve(page, 'real')
    await page.setViewportSize({ width: 1440, height: 900 })
    await openWithHeroGarment(page)
    await page.waitForLoadState('load')
    const before = await heroBoxes(page)
    await page.mouse.move(200, 300)
    await page.mouse.move(260, 340)
    await expect(page.locator('.hero-garment')).toHaveAttribute('data-hero-garment', 'awake')
    // A real Meshopt model, rendered: CI's WebKit and Firefox have WebGL; a run without it would
    // leave the still, which the "fails" test covers.
    await expect(page.locator('.hero-garment .live-garment'), errors.join('\n')).toHaveAttribute(
      'data-phase',
      'shown',
      { timeout: 30000 },
    )
    expect(fetched.some((url) => url.endsWith('.glb'))).toBe(true)
    await expect(page.locator('.hero-garment model-viewer')).toHaveAttribute('auto-rotate', '')
    expect(errors.filter((e) => /setMeshoptDecoder/.test(e))).toEqual([])
    // The still steps back under the shown model, so the garment shows once.
    await expect.poll(() => stillsSeen(page, '.family-hero__frame'), { timeout: 3000 }).toBe(0)
    // The 3D's five buttons stand on one row, here and on the narrowest phone.
    await expect.poll(() => controlRows(page)).toBe(1)
    // The model lies exactly over the still's frame, and the hero did not move or grow.
    const model = await page.locator('.hero-garment model-viewer').boundingBox()
    const after = await heroBoxes(page)
    expect(after).toEqual(before)
    if (!model) throw new Error('the model has no box')
    expect(Math.abs(model.width - before.frame.width), browserName).toBeLessThanOrEqual(1)
    expect(Math.abs(model.height - before.frame.height)).toBeLessThanOrEqual(1)
    await page.setViewportSize({ width: 320, height: 568 })
    await expect.poll(() => controlRows(page)).toBe(1)
  })

  test('on a phone, touch does not wake synchronously and boots once idle', async ({
    browser,
    browserName,
  }) => {
    test.skip(browserName === 'firefox', 'Firefox has no touch emulation in Playwright')
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: browserName === 'chromium',
    })
    const page = await context.newPage()
    await serve(page, 'real')
    await openWithHeroGarment(page)
    await expect(page.locator('.hero-garment')).toHaveAttribute('data-hero-garment', 'waiting')
    const isCoarse = await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches)
    if (isCoarse) {
      // On coarse-pointer mobile, arbitrary page taps do not auto-download 3D; tapping the
      // explicit "Turn it in 3D" button wakes the garment.
      await page.touchscreen.tap(40, 120)
      await expect(page.locator('.hero-garment')).toHaveAttribute('data-hero-garment', 'waiting')
      const offer = page.locator('.hero-garment .live-garment__offer')
      await expect(offer).toBeVisible()
      await offer.tap()
      // The button is gone; your place stays on the garment, and a finger's tap draws no ring there.
      const place = await page.evaluate(() => [
        document.activeElement?.className,
        document.activeElement?.matches(':focus-visible'),
      ])
      expect(place).toEqual(['hero-garment', false])
    } else {
      await page.touchscreen.tap(40, 120)
    }
    await expect(page.locator('.hero-garment')).toHaveAttribute('data-hero-garment', 'awake')
    await expect(page.locator('.hero-garment .live-garment')).toHaveCount(1)
    // On a phone the garment comes after the buttons and stays inside the screen's width.
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(sideways).toBeLessThanOrEqual(0)
    await context.close()
  })

  test('under reduced motion it never turns by itself', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await serve(page, 'real')
    await openWithHeroGarment(page)
    await page.mouse.move(200, 300)
    await expect(page.locator('.hero-garment .live-garment')).toHaveAttribute(
      'data-phase',
      'shown',
      { timeout: 30000 },
    )
    await expect(page.locator('.hero-garment model-viewer')).not.toHaveAttribute('auto-rotate', '')
  })

  test('a model that fails to load leaves the still, whole', async ({ page }) => {
    await serve(page, 'missing')
    await openWithHeroGarment(page)
    await page.mouse.move(200, 300)
    await expect(page.locator('.hero-garment .live-garment')).toHaveAttribute(
      'data-phase',
      'failed',
      { timeout: 30000 },
    )
    expect(await stillsSeen(page, '.family-hero__frame')).toBe(1)
  })
})

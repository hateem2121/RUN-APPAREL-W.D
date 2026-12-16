import { globeHarnessHtml } from './globeHarness'
import { expect, type Page, test } from './offlineMedia'

/**
 * The contact page's globe (Task 15, owner 2026-09-29).
 *
 * What would have to break for these to fail: the address and directions link leaving the
 * server's markup; a canvas that mounts blank or without its land; a globe that moves under
 * reduced motion or under automation, or never comes to rest; a pin drawn on the far side of the
 * planet or left at the rim after a drag; a line showing past the ball's rim; two country names on
 * top of each other, or names too small to read on a phone; a theme switch the picture ignores; a
 * frame loop that keeps running off screen; or a request to any host but our own. The audit of
 * 28 Nov 2026 found five of those, and the globe was rebuilt (ContactGlobe.tsx).
 *
 * ⚠️ TWO PLACES, ON PURPOSE. `/contact` shows the globe only when the CMS holds
 * `worksCoordinates`, which has no default and which this suite's database does not hold
 * (`globeHarness.ts` has the whole reason). So `/contact` is tested for what it does WITHOUT
 * coordinates, and the canvas is tested on a harness page that mounts the same component with the
 * same stylesheets, coordinates passed in.
 *
 * ⚠️ A FRAME IS READ BY SCREENSHOT, as it was when the globe was WebGL (whose buffer read blank
 * outside the frame that drew it): a screenshot captures what the compositor showed. Two blank
 * frames are "identical", which is how a reduced-motion test once passed while measuring nothing
 * (`.claude/rules/tests-and-fixtures.md`), so every comparison first asserts the frame is not
 * blank, and the same comparison is run where it DOES see a difference (the negative control).
 */

// A test value, not a claim about the works: the harness passes it in.
const COORDINATES = '32.49° N · 74.52° E'
const ADDRESS = '13 Km Daska Road, Sialkot, 51040, Pakistan'
// The company's name, as the seed and the Google listing carry it.
const NAME = 'RUN APPAREL (PVT) LTD'
// Directions to the Google listing, by name and address (polish X24, `lib/globe.ts`).
const MAPS = 'https://www.google.com/maps/dir/?api=1&destination='
const TO_THE_LISTING = `${MAPS}${encodeURIComponent(`${NAME}, ${ADDRESS}`)}`

test.describe('/contact, as the CMS is seeded here (no coordinates)', () => {
  test('the address and a directions link are there, and no canvas', async ({ page }) => {
    await page.goto('/contact')
    const globe = page.locator('.contact-globe')
    await expect(globe.locator('address')).toContainText('Sialkot')
    const link = globe.getByRole('link', { name: /Get directions/ })
    await expect(link).toHaveAttribute('href', new RegExp(`^${escapeRegExp(MAPS)}`))
    // To the listing, never to the rounded coordinates (polish X24).
    await expect(link).toHaveAttribute('href', TO_THE_LISTING)
    await expect(link).toHaveAttribute('rel', 'noopener')
    // The blank claim means no picture, and never a hard-coded one. If a future database
    // holds coordinates the canvas is expected instead.
    const hasCoordinates = (await globe.locator('.contact-globe__coords').count()) > 0
    await expect(globe.locator('canvas')).toHaveCount(hasCoordinates ? 1 : 0)
  })

  test('the directions link clears the 44px floor', async ({ page }) => {
    await page.goto('/contact')
    const box = await page.locator('.contact-globe__link').boundingBox()
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
  })

  test.describe('with scripting off', () => {
    test.use({ javaScriptEnabled: false })
    test('the address and the directions link are still on the page', async ({ page }) => {
      await page.goto('/contact')
      await expect(page.locator('.contact-globe address')).toContainText('Sialkot')
      await expect(page.locator('.contact-globe__link')).toHaveAttribute(
        'href',
        /google\.com\/maps/,
      )
      await expect(page.locator('.contact-globe canvas')).toHaveCount(0)
    })
  })
})

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

interface Options {
  /** Lift `navigator.webdriver`, as the cursor's and the counters' tests do, so it may move. */
  lift?: boolean
  coordinates?: string
  /** Runs in the page before the globe's script, to plant a fault for a control. */
  plant?: () => void
}

/**
 * Every paint clears the canvas first, so counting `clearRect` on the visible canvas counts frames.
 * (The land is drawn into a canvas of its own that is never in the document; it is not counted.)
 */
function countPaints() {
  const w = window as unknown as { __paints: number }
  w.__paints = 0
  const original = CanvasRenderingContext2D.prototype.clearRect
  CanvasRenderingContext2D.prototype.clearRect = function (
    this: CanvasRenderingContext2D,
    ...args
  ) {
    if (this.canvas.isConnected) w.__paints += 1
    return original.apply(this, args)
  }
}

async function openHarness(page: Page, options: Options = {}) {
  const html = await globeHarnessHtml()
  await page.route('**/__globe-harness', (route) =>
    route.fulfill({ contentType: 'text/html', body: html }),
  )
  await page.addInitScript(
    ({ props, lift }) => {
      ;(window as unknown as { __GLOBE_PROPS: unknown }).__GLOBE_PROPS = props
      if (lift) Object.defineProperty(navigator, 'webdriver', { get: () => false })
    },
    {
      props: { coordinates: options.coordinates ?? COORDINATES, address: ADDRESS, name: NAME },
      lift: options.lift ?? false,
    },
  )
  await page.addInitScript(countPaints)
  if (options.plant) await page.addInitScript(options.plant)
  await page.goto('/__globe-harness')
  await expect(page.locator('.contact-globe__stage')).toHaveAttribute('data-globe', 'ready', {
    timeout: 15_000,
  })
}

const canvasOf = (page: Page) => page.locator('.contact-globe__canvas')
const stageOf = (page: Page) => page.locator('.contact-globe__stage')
const paints = (page: Page) =>
  page.evaluate(() => (window as unknown as { __paints: number }).__paints)

/*
 * ⚠️ NOTHING IS BUILT UNTIL THE GLOBE IS NEAR THE SCREEN (2026-09-29). Built at page load, the old
 * globe was one long task that blocked the main thread for 175 ms while a visitor at the top of
 * /contact was toggling the theme and typing their name — e2e/perfBudgets.spec.ts PF-04 failed on
 * it every run. The contact page puts the globe last, so on arrival it is screens away.
 */
test('the globe is not built until it is near the screen', async ({ page }) => {
  const html = await globeHarnessHtml()
  await page.route('**/__globe-harness', (route) =>
    route.fulfill({ contentType: 'text/html', body: html }),
  )
  await page.addInitScript(
    (props) => {
      ;(window as unknown as { __GLOBE_PROPS: unknown }).__GLOBE_PROPS = props
      // Three screens of page above the globe, as /contact has above its last section.
      document.addEventListener('DOMContentLoaded', () => {
        document.body.style.paddingTop = '300vh'
      })
    },
    { coordinates: COORDINATES, address: ADDRESS },
  )
  await page.addInitScript(countPaints)
  await page.goto('/__globe-harness')
  await page.waitForTimeout(1000)
  expect(await paints(page)).toBe(0)
  await expect(stageOf(page)).not.toHaveAttribute('data-globe', 'ready')
  // NEGATIVE CONTROL: once it is near, it is built and drawn.
  await page.locator('.contact-globe').scrollIntoViewIfNeeded()
  await expect(stageOf(page)).toHaveAttribute('data-globe', 'ready', { timeout: 15_000 })
  expect(await paints(page)).toBeGreaterThan(0)
})

const frame = (page: Page) => canvasOf(page).screenshot()

/**
 * ⚠️ "READY" IS NOT THE LAST PAINT. The globe paints its first frame and says `ready`, then paints
 * once more when its IntersectionObserver reports it on screen (measured 28 Nov 2026: paint 2 came
 * 12-24ms after `ready`, and in one engine the count was still 1 when the test read it). Anything
 * a test draws on the canvas before that paint is wiped by it, which failed the rim control twice
 * in full local runs and never alone. So a test that draws first waits until the count holds.
 */
const quiet = (page: Page) =>
  page.evaluate(async () => {
    const w = window as unknown as { __paints: number }
    const nextFrame = () => new Promise((done) => requestAnimationFrame(() => done(null)))
    for (let tries = 0; tries < 50; tries++) {
      const before = w.__paints
      await nextFrame()
      await nextFrame()
      await nextFrame()
      if (w.__paints === before) return
    }
    throw new Error('the globe never stopped painting')
  })

/**
 * Shares of the canvas that are land dots. The WebGL globe measured 1.20% light and 0.33% dark
 * (2026-10-05); this one draws more, finer dots. The floor stays where it was, a third of the old
 * dark globe's. The country names are grey too and are counted with the land, so the control
 * below compares the same globe with and without its land rather than against zero.
 */
const LAND = 0.001

/** What a frame contains, read in the page: how much is not paper, the land, the accent. */
async function inspect(page: Page, png: Buffer, pin?: [number, number]) {
  return page.evaluate(
    async ({ base64, pin }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${base64}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) throw new Error('no 2d context to read the frame with')
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
      const swatch = document.createElement('span')
      swatch.style.color = 'var(--dimension)'
      document.body.appendChild(swatch)
      const accent = getComputedStyle(swatch)
        .color.match(/[\d.]+/g)
        ?.map(Number) ?? [0, 0, 0]
      swatch.remove()
      const corner = [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0]
      const near = (i: number, target: number[], tolerance: number) =>
        Math.abs((data[i] ?? 0) - (target[0] ?? 0)) +
          Math.abs((data[i + 1] ?? 0) - (target[1] ?? 0)) +
          Math.abs((data[i + 2] ?? 0) - (target[2] ?? 0)) <
        tolerance
      const { width, height } = canvas
      // The page behind the canvas says the theme: paper is light, the dark ground is not.
      const dark = ((corner[0] ?? 0) + (corner[1] ?? 0) + (corner[2] ?? 0)) / 3 < 100
      let ink = 0
      // A land dot is grey: dark on the light ball, light on the dark one. The lines and the pin are
      // the accent, olive or volt, never grey, so they are not counted.
      let land = 0
      // Accent outside the ball's outline (radius 40% of the square, plus 2px for antialiasing): a
      // line showing past the rim, the audit's fault. Names are drawn in the muted grey, not counted.
      let accentOutside = 0
      const radius = width * 0.4 + 2
      const accentMask = new Uint8Array(width * height)
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4
          if (!near(i, corner, 24)) ink++
          if (near(i, accent, 60)) {
            accentMask[y * width + x] = 1
            if (Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2) > radius) accentOutside++
          }
          const r = data[i] ?? 0
          const g = data[i + 1] ?? 0
          const b = data[i + 2] ?? 0
          const grey = Math.max(r, g, b) - Math.min(r, g, b) < 30
          if (grey && (dark ? Math.min(r, g, b) > 120 : Math.max(r, g, b) < 130)) land++
        }
      }
      // The pin is a filled disc of radius 4.5px at this size, drawn where the globe says it is
      // (`data-pin`): count the accent within 3px of that point, a disc of 29 pixels.
      let pinPixels = 0
      if (pin) {
        const [cx, cy] = [pin[0] * width, pin[1] * height]
        for (let y = Math.floor(cy - 3); y <= cy + 3; y++) {
          for (let x = Math.floor(cx - 3); x <= cx + 3; x++) {
            if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= 3 && accentMask[y * width + x])
              pinPixels++
          }
        }
      }
      return { width, height, dark, ink, land, accentOutside, pinPixels }
    },
    { base64: png.toString('base64'), pin },
  )
}

interface LabelBox {
  text: string
  x: number
  y: number
  w: number
  h: number
}

const labelsOf = async (page: Page): Promise<LabelBox[]> =>
  JSON.parse((await stageOf(page).getAttribute('data-labels')) ?? '[]')

const pinOf = async (page: Page): Promise<[number, number]> => {
  const [x, y] = ((await stageOf(page).getAttribute('data-pin')) ?? '').split(',').map(Number)
  return [x ?? Number.NaN, y ?? Number.NaN]
}

const clash = (a: LabelBox, b: LabelBox) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

/** Three sideways drags of nearly the whole canvas: far past where the old globe hid the pin. */
async function dragHard(page: Page) {
  const box = await canvasOf(page).boundingBox()
  if (!box) throw new Error('no canvas box')
  const y = box.y + box.height / 2
  for (let pass = 0; pass < 3; pass++) {
    await page.mouse.move(box.x + box.width - 20, y)
    await page.mouse.down()
    await page.mouse.move(box.x + 20, y, { steps: 10 })
    await page.mouse.up()
  }
}

test.describe('the globe, on a page of its own', () => {
  test('a canvas with a size, hidden from assistive technology, at a capped resolution', async ({
    page,
  }) => {
    await openHarness(page)
    const canvas = canvasOf(page)
    await expect(canvas).toHaveAttribute('aria-hidden', 'true')
    const box = await canvas.boundingBox()
    expect(box?.width ?? 0).toBeGreaterThan(0)
    expect(box?.height ?? 0).toBeGreaterThan(0)
    const backing = await canvas.evaluate((el: HTMLCanvasElement) => ({
      width: el.width,
      css: el.getBoundingClientRect().width,
    }))
    expect(backing.width).toBeGreaterThan(0)
    expect(backing.width).toBeLessThanOrEqual(Math.ceil(backing.css * 2) + 1)
    // Server-first content survives hydration, beside the picture.
    await expect(page.locator('.contact-globe__coords')).toHaveText(COORDINATES)
    await expect(page.getByRole('link', { name: /Get directions/ })).toHaveAttribute(
      'href',
      TO_THE_LISTING,
    )
  })

  /*
   * Polish F4 (owner Q19, 2026-10-04): with the dot and ring drawn, the globe shows no second
   * pointer. Its own `cursor: grab` used to win over the page's `cursor: none` by coming later;
   * base.css's rule is `!important` under `.has-custom-cursor` now. Without that class (a touch
   * screen, reduced motion, where the dot and ring never draw) the grab hand is still the pointer.
   */
  test('one pointer: no grab hand beside the dot and ring, and the grab hand without them', async ({
    page,
  }) => {
    await openHarness(page)
    const pointer = () => canvasOf(page).evaluate((element) => getComputedStyle(element).cursor)
    expect(await pointer(), 'without the dot and ring the globe lost its grab hand').toBe('grab')
    await page.evaluate(() => document.documentElement.classList.add('has-custom-cursor'))
    expect(await pointer(), 'a second pointer over the globe').toBe('none')
  })

  test('the frame is a real picture, with its land, in both themes', async ({ page }) => {
    await openHarness(page)
    const light = await inspect(page, await frame(page))
    expect(light.dark).toBe(false)
    expect(light.ink, 'the canvas is blank').toBeGreaterThan(light.width * light.height * 0.02)
    expect(light.land, `no land on the light globe (${light.land} grey pixels)`).toBeGreaterThan(
      light.width * light.height * LAND,
    )
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
    await expect.poll(async () => (await inspect(page, await frame(page))).dark).toBe(true)
    const dark = await inspect(page, await frame(page))
    expect(dark.land, `no land on the dark globe (${dark.land} grey pixels)`).toBeGreaterThan(
      dark.width * dark.height * LAND,
    )
  })

  test('CONTROL: with the land mask emptied, the same reading finds the land gone', async ({
    page,
    browser,
  }) => {
    await openHarness(page)
    const whole = await inspect(page, await frame(page))
    // The mask is 4,096 bytes of base64 (`landMask.ts`); answer it with as many zero bytes.
    const empty = await browser.newPage({ viewport: page.viewportSize() ?? undefined })
    await openHarness(empty, {
      plant: () => {
        const original = window.atob
        window.atob = (text: string) =>
          text.length > 5000 ? '\0'.repeat((text.length * 3) / 4) : original(text)
      },
    })
    const seen = await inspect(empty, await frame(empty))
    await empty.close()
    expect(seen.ink, 'the control drew nothing at all').toBeGreaterThan(
      seen.width * seen.height * 0.02,
    )
    // What is left is the names and the rim; on a whole globe the land is most of the grey
    // (measured 28 Nov 2026 in Chromium: 3,121 grey pixels whole, 870 with the land taken away).
    expect(
      seen.land,
      `land found where none was loaded (${seen.land} of ${whole.land})`,
    ).toBeLessThan(whole.land * 0.5)
  })

  // Audit, 28 Nov 2026: "lines poke past the rim".
  test('no line shows past the rim of the ball', async ({ page }) => {
    await openHarness(page)
    const seen = await inspect(page, await frame(page), await pinOf(page))
    expect(seen.pinPixels, 'no pin, so nothing was drawn to test').toBeGreaterThan(20)
    expect(seen.accentOutside, `${seen.accentOutside} accent pixels outside the ball`).toBeLessThan(
      5,
    )
  })

  test('CONTROL: a line drawn past the rim IS seen by that reading', async ({ page }) => {
    await openHarness(page)
    await quiet(page)
    await canvasOf(page).evaluate((canvas: HTMLCanvasElement) => {
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const swatch = document.createElement('span')
      swatch.style.color = 'var(--dimension)'
      document.body.append(swatch)
      ctx.strokeStyle = getComputedStyle(swatch).color
      swatch.remove()
      // Thick enough to keep its colour at any pixel ratio (WebKit's desktop is 2x).
      ctx.lineWidth = 4 * window.devicePixelRatio
      ctx.beginPath()
      ctx.moveTo(canvas.width * 0.5, canvas.height * 0.08)
      ctx.lineTo(canvas.width * 0.7, canvas.height * 0.02)
      ctx.stroke()
    })
    const seen = await inspect(page, await frame(page))
    expect(seen.accentOutside).toBeGreaterThan(20)
  })

  // Audit, 28 Nov 2026: "routes stop in mid-air with no named destinations". Owner: country names,
  // no clashes, readable on a phone.
  test('the lines end at named countries, and no two names overlap', async ({ page }) => {
    await openHarness(page)
    const labels = await labelsOf(page)
    const countries = labels.slice(1).map((label) => label.text)
    expect(labels[0]?.text, 'the works carry their town').toBe('SIALKOT')
    expect(countries.length, `only ${countries.join(', ')}`).toBeGreaterThanOrEqual(5)
    expect(new Set(countries).size).toBe(countries.length)
    for (const [i, a] of labels.entries()) {
      expect(a.x, a.text).toBeGreaterThanOrEqual(0)
      expect(a.y, a.text).toBeGreaterThanOrEqual(0)
      expect(a.x + a.w, a.text).toBeLessThanOrEqual(1)
      expect(a.y + a.h, a.text).toBeLessThanOrEqual(1)
      for (const b of labels.slice(i + 1)) expect(clash(a, b), `${a.text} on ${b.text}`).toBe(false)
    }
  })

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 375, height: 812 } })
    test('the globe fills the column and its names are at least 10px', async ({ page }) => {
      await openHarness(page)
      await canvasOf(page).scrollIntoViewIfNeeded()
      const box = await canvasOf(page).boundingBox()
      const column = await page.locator('.contact-globe').boundingBox()
      expect(box?.width ?? 0).toBeGreaterThan((column?.width ?? 0) * 0.95)
      const labels = await labelsOf(page)
      expect(labels.length).toBeGreaterThan(3)
      // A name's box is its type size plus 4px.
      for (const label of labels) {
        expect(label.h * (box?.width ?? 0), label.text).toBeGreaterThanOrEqual(14 - 0.5)
      }
    })
  })

  test('the page picks the colours up again when the theme changes', async ({ page }) => {
    await openHarness(page)
    const light = await frame(page)
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
    await expect
      .poll(async () => (await frame(page)).equals(light), {
        message: 'the picture did not change when the page went dark',
      })
      .toBe(false)
    const dark = await inspect(page, await frame(page))
    expect(dark.ink).toBeGreaterThan(0)
  })

  test('it asks for nothing outside this origin and stores nothing', async ({ page, context }) => {
    const hosts = new Set<string>()
    page.on('request', (request) => {
      const url = new URL(request.url())
      if (url.protocol.startsWith('http')) hosts.add(url.host)
    })
    await openHarness(page)
    expect([...hosts], 'a request left this origin').toEqual([new URL(page.url()).host])
    expect(await context.cookies()).toEqual([])
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0)
  })

  // Audit, 28 Nov 2026: "after a drag the Sialkot marker sits at the rim".
  test.describe('a drag', () => {
    test('turns it, but never takes the works to the rim, and it comes home', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await openHarness(page, { lift: true })
      await canvasOf(page).scrollIntoViewIfNeeded()
      const home = await pinOf(page)
      expect(Math.abs(home[0] - 0.5), 'the pin is not near the middle across').toBeLessThan(0.15)
      expect(Math.abs(home[1] - 0.5), 'the pin is not near the middle down').toBeLessThan(0.15)
      await dragHard(page)
      const dragged = await pinOf(page)
      expect(Math.abs(dragged[0] - home[0]), 'the drag did not turn it').toBeGreaterThan(0.1)
      const fromMiddle = Math.hypot(dragged[0] - 0.5, dragged[1] - 0.5)
      expect(fromMiddle, 'the works were dragged to the rim').toBeLessThan(0.4 * 0.95)
      const seen = await inspect(page, await frame(page), dragged)
      expect(seen.pinPixels, 'the pin is not drawn where the globe says').toBeGreaterThan(20)
      await expect
        .poll(
          async () => {
            const [x, y] = await pinOf(page)
            return Math.hypot(x - home[0], y - home[1])
          },
          { timeout: 6000, message: 'it did not come home after the drag' },
        )
        .toBeLessThan(0.005)
    })

    test('under reduced motion it turns, and stays where the visitor left it', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await openHarness(page, { lift: true })
      const home = await pinOf(page)
      await dragHard(page)
      const dragged = await pinOf(page)
      expect(Math.abs(dragged[0] - home[0]), 'the drag did not turn it').toBeGreaterThan(0.1)
      await page.waitForTimeout(2500)
      expect(await pinOf(page), 'it moved by itself under reduced motion').toEqual(dragged)
    })

    test('coalesces a synchronous pointermove burst into at most one paint', async ({ page }) => {
      await openHarness(page)
      await quiet(page)
      const home = await pinOf(page)
      const burstPaints = await page.evaluate(async () => {
        const w = window as unknown as { __paints: number }
        const canvas = document.querySelector('.contact-globe__canvas') as HTMLCanvasElement
        const rect = canvas.getBoundingClientRect()
        const y = rect.top + rect.height / 2
        const before = w.__paints
        canvas.dispatchEvent(
          new PointerEvent('pointerdown', {
            clientX: rect.right - 20,
            clientY: y,
            pointerId: 1,
            bubbles: true,
          }),
        )
        for (let i = 1; i <= 20; i++) {
          canvas.dispatchEvent(
            new PointerEvent('pointermove', {
              clientX: rect.right - 20 - i * 10,
              clientY: y,
              pointerId: 1,
              bubbles: true,
            }),
          )
        }
        await new Promise((done) => requestAnimationFrame(() => done(null)))
        await new Promise((done) => requestAnimationFrame(() => done(null)))
        const painted = w.__paints - before
        canvas.dispatchEvent(
          new PointerEvent('pointerup', {
            clientX: rect.right - 220,
            clientY: y,
            pointerId: 1,
            bubbles: true,
          }),
        )
        return painted
      })
      expect(
        burstPaints,
        'a 20-event pointermove burst painted more than once',
      ).toBeLessThanOrEqual(1)
      const dragged = await pinOf(page)
      expect(
        Math.abs(dragged[0] - home[0]),
        'the pointermove burst did not turn the globe',
      ).toBeGreaterThan(0.05)
    })
  })

  test.describe('motion', () => {
    /*
     * ⚠️ THE CONTROL COMES FIRST, AND IT IS THE POINT. "Two frames 300ms apart are identical" is
     * true of a blank canvas, a crashed loop and a screenshot of nothing. So the same two-frame
     * read is first run where the globe IS moving (its lines drawing in), and must see it move.
     */
    async function twoFrames(page: Page, apart = 300) {
      const first = await frame(page)
      await page.waitForTimeout(apart)
      const second = await frame(page)
      return { first, second }
    }

    test('CONTROL: allowed to move, the lines draw in, so two frames differ', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await openHarness(page, { lift: true })
      await canvasOf(page).scrollIntoViewIfNeeded()
      const { first, second } = await twoFrames(page)
      expect((await inspect(page, first)).ink).toBeGreaterThan(0)
      expect(first.equals(second), 'nothing moved, so the still tests below prove nothing').toBe(
        false,
      )
    })

    test('reduced motion: one finished frame that does not change', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      // The flag is lifted so that only the preference can be what holds it still.
      await openHarness(page, { lift: true })
      await canvasOf(page).scrollIntoViewIfNeeded()
      const { first, second } = await twoFrames(page)
      expect((await inspect(page, first)).ink, 'a blank frame proves nothing').toBeGreaterThan(0)
      expect(first.equals(second), 'the globe moved under prefers-reduced-motion').toBe(true)
      // Finished: every name is already there.
      expect((await labelsOf(page)).length).toBeGreaterThan(5)
    })

    test('under automation, with the flag left as it is, it does not move either', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await openHarness(page)
      await canvasOf(page).scrollIntoViewIfNeeded()
      const { first, second } = await twoFrames(page)
      expect((await inspect(page, first)).ink).toBeGreaterThan(0)
      expect(first.equals(second), 'the globe moved under navigator.webdriver').toBe(true)
    })

    // Owner, 28 Nov 2026: "lines draw in, then rest". The pin's pulse ends at 4.8 s (WCAG 2.2.2).
    test('it draws in and then rests: no frame is painted once it has finished', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await openHarness(page, { lift: true })
      await canvasOf(page).scrollIntoViewIfNeeded()
      await page.waitForTimeout(6500)
      const settled = await paints(page)
      const { first, second } = await twoFrames(page, 800)
      expect((await inspect(page, first)).ink, 'a blank frame proves nothing').toBeGreaterThan(0)
      expect(first.equals(second), 'it was still moving 6.5 s in').toBe(true)
      expect(await paints(page), 'the frame loop kept running at rest').toBe(settled)
    })

    test('it stops drawing while it is off screen, and starts again when seen', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      // A long showpiece, so the lines are still drawing in for the whole test.
      await page.addInitScript(() => {
        document.addEventListener('DOMContentLoaded', () =>
          document.documentElement.style.setProperty('--showpiece', '20000ms'),
        )
      })
      await openHarness(page, { lift: true })
      await canvasOf(page).scrollIntoViewIfNeeded()
      const before = await paints(page)
      await page.waitForTimeout(300)
      expect(await paints(page), 'the globe is not drawing on screen').toBeGreaterThan(before)

      await page.evaluate(() => {
        const spacer = document.createElement('div')
        spacer.style.height = '6000px'
        document.querySelector('.contact-globe__stage')?.before(spacer)
        window.scrollTo(0, 0)
      })
      await page.waitForTimeout(400)
      const parked = await paints(page)
      await page.waitForTimeout(400)
      expect(await paints(page), 'the globe kept drawing while it was off screen').toBe(parked)

      await canvasOf(page).scrollIntoViewIfNeeded()
      await expect.poll(() => paints(page)).toBeGreaterThan(parked)
    })
  })
})

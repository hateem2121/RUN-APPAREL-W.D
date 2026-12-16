import { expect, type Locator, type Page, test } from './offlineMedia'
import { HARNESS_FONTS, harnessFontFile, productsGroupsHarnessHtml } from './productsGroupsHarness'

/**
 * ⚠️ "PREVIOUS" TWICE WHILE A "NEXT" GLIDE IS UNDER HALFWAY (VA-30; main, CI run 38142934506,
 * 11 Oct 2026). VA-30's own test (`pages.spec.ts`) presses next, then previous twice, and Firefox
 * ended on the first colour instead of the last, on both tries, so nothing deployed until a re-run.
 * A smooth scroll sent somewhere new keeps its speed: the strip ran on towards the second colour,
 * past halfway, before it turned round, and the gallery took a reading made on the way out for
 * arrival. `afterScroll` in `lib/cardGallery.ts` has the rule now, and its tests replay the
 * positions, so they fail the same way every time; this checks the real gallery in each engine.
 *
 * ON THE HARNESS (`productsGroupsHarness.ts`): the page's own cards, every one with five colours,
 * and no database. CI's /products holds one garment. The clicks are the page's own (`click()`),
 * because Playwright's take tens of milliseconds each to land, and the moment of the press is the
 * thing being tested.
 */

const LAST = 4

test.beforeEach(async ({ page }) => {
  const html = await productsGroupsHarnessHtml()
  await page.route('**/__products-groups', (route) =>
    route.fulfill({ contentType: 'text/html', body: html }),
  )
  await page.route(HARNESS_FONTS, (route) => {
    const file = harnessFontFile(new URL(route.request().url()).pathname)
    return file ? route.fulfill({ path: file }) : route.fulfill({ status: 404, body: '' })
  })
})

/** The harness on a computer's screen, every card fresh on its first colour, motion welcome. */
async function open(page: Page): Promise<Locator> {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/__products-groups')
  const cards = page.locator('li.product-card:has(.card-gallery__arrow--next)')
  await expect(cards).toHaveCount(41)
  expect(
    await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches),
    'the strip must glide, as it does when motion is welcome',
  ).toBe(false)
  return cards
}

/** The colour the dots show, and the slide the strip shows. */
const showing = (card: Locator) =>
  card.evaluate((element) => {
    const strip = element.querySelector<HTMLElement>('.card-gallery')
    const dots = [...element.querySelectorAll('.card-gallery__dot')]
    return {
      dot: dots.findIndex((dot) => dot.getAttribute('aria-pressed') === 'true'),
      picture: strip ? Math.round(strip.scrollLeft / strip.clientWidth) : -1,
    }
  })

/*
 * Each card is pressed where it went wrong, timed against the strip rather than the clock: "previous"
 * once the strip is 36–44% of the way to the second colour, and again 50–70ms later. Before the fix,
 * 17 of 60 such presses on these cards in Firefox 155 ended on the first colour, and this test failed
 * on its first card. Whether a press lands in that window depends on how far one frame moves the
 * strip, which a busy machine makes coarse, so the count that did is recorded, not required: every
 * press must end on the last colour wherever it landed.
 *
 * What would have to break for this to fail: ending a glide on a reading taken while the strip is still
 * moving, or counting a press from a colour the strip is only passing.
 */
test('"previous" twice during a "next" glide ends on the last colour, and the picture with it', async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000)
  const cards = await open(page)
  const shares = [0.36, 0.38, 0.4, 0.42, 0.44]
  const gaps = [50, 60, 70]
  const underHalfway: number[] = []
  for (let index = 0; index < 15; index++) {
    const card = cards.nth(index)
    await card.scrollIntoViewIfNeeded()
    const press = await card.evaluate(
      async (element, { share, gap }) => {
        const strip = element.querySelector<HTMLElement>('.card-gallery')
        const next = element.querySelector<HTMLButtonElement>('.card-gallery__arrow--next')
        const previous = element.querySelector<HTMLButtonElement>('.card-gallery__arrow--prev')
        if (!strip || !next || !previous) throw new Error('the card has no strip or no arrows')
        const dots = [...element.querySelectorAll('.card-gallery__dot')]
        const fresh = dots[0]?.getAttribute('aria-pressed') === 'true' && strip.scrollLeft === 0
        const slide = strip.clientWidth
        const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
        next.click()
        const giveUp = performance.now() + 2000
        while (strip.scrollLeft < share * slide && performance.now() < giveUp) await frame()
        const first = strip.scrollLeft / slide
        previous.click()
        await new Promise((resolve) => setTimeout(resolve, gap))
        previous.click()
        return { fresh, first }
      },
      { share: shares[index % shares.length] ?? 0.4, gap: gaps[index % gaps.length] ?? 60 },
    )
    const where = `card ${index + 1}: the first "previous" at ${Math.round(press.first * 100)}% of the way`
    expect(press.fresh, `${where}: the card was not fresh`).toBe(true)
    if (press.first < 0.5) underHalfway.push(Math.round(press.first * 100))
    await expect
      .poll(() => showing(card), { message: where, timeout: 5000 })
      .toEqual({
        dot: LAST,
        picture: LAST,
      })
  }
  testInfo.annotations.push({
    type: 'first "previous" under halfway, where it broke',
    description: `${underHalfway.length} of 15, at ${underHalfway.join('%, ')}%`,
  })
})

/*
 * ⚠️ TWO PRESSES INSIDE ONE FRAME MUST STILL LEAVE THE STRIP ON A COLOR (11 Oct 2026). "Next" sends
 * a smooth scroll; "previous" 8ms later sends one back to 0, where the page still reads the strip
 * while the compositor has already carried it a few pixels. CSSOM View aborts the first glide and
 * performs the second, which goes nowhere: Firefox 155 left the strip 2–14px into the next picture
 * (Mozilla bug 1959811, `scroll-behavior: smooth` with `x mandatory` and `scroll-snap-stop: always`
 * "stuck"), and Chromium 153 left it 2px in and sent no `scrollend` at all. CSS Scroll Snap 1 says
 * a mandatory strip must rest on a snap position whenever nothing is scrolling it, so the gallery
 * finishes the move (`restingTarget`, and `REST_FRAMES` where no `scrollend` comes).
 *
 * What would have to break for this to fail: the gallery not correcting a strip that rests between
 * two pictures, in either engine. Both presses are the page's own `click()`, 8ms apart with the page
 * free in between. Measured 11 Oct (scratchpad sweeps): 13 of 16 Firefox tries 8ms apart and 6 of 6
 * Chromium ones stranded; in the same task, or with the main thread held instead, the page's reading
 * and the strip stay in step and nothing strands, so neither is used here.
 *
 * WebKit 26.6 never strands, so there it passes with nothing to correct; so can a machine whose
 * timing keeps the two presses in step. The "corrected" note says how many cards were really
 * tested (review of 11 Oct 2026).
 */
test('two presses inside one frame leave the strip resting on a color, with the dot', async ({
  page,
}, testInfo) => {
  const cards = await open(page)
  const stranded: string[] = []
  let corrections = 0
  for (let index = 0; index < 6; index++) {
    const card = cards.nth(index)
    await card.scrollIntoViewIfNeeded()
    const rest = await card.evaluate(async (element, gap) => {
      const strip = element.querySelector<HTMLElement>('.card-gallery')
      const next = element.querySelector<HTMLButtonElement>('.card-gallery__arrow--next')
      const previous = element.querySelector<HTMLButtonElement>('.card-gallery__arrow--prev')
      if (!strip || !next || !previous) throw new Error('the card has no strip or no arrows')
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      next.click()
      await new Promise((resolve) => setTimeout(resolve, gap))
      previous.click()
      // At rest: 20 frames without movement, after at least one second (any correction included).
      // Not `scrollend` alone: an engine that never moves the strip sends none (MDN, scrollend).
      // The strip's layout width, fractions included: `clientWidth` rounds (`restingTarget`).
      const slide = Number.parseFloat(getComputedStyle(strip).width)
      const offSnap = (left: number) => Math.abs(left - Math.round(left / slide) * slide) > 1
      const began = performance.now()
      let last = Number.NaN
      let still = 0
      // A correction: the strip stood still between two pictures, then moved again. One still frame
      // is enough because Firefox starts the correction on `scrollend` at once (with 3 it read 0–1
      // of 6 against 13 of 16 strands measured), and a glide's slow tail is not counted: with the
      // correction planted off this read 0 of 6 in every Chromium and Firefox run (12 Oct 2026).
      let stranded = false
      let corrected = false
      while (performance.now() - began < 4000) {
        await frame()
        still = strip.scrollLeft === last ? still + 1 : 0
        if (still === 0 && stranded) corrected = true
        if (still >= 1 && offSnap(strip.scrollLeft)) stranded = true
        last = strip.scrollLeft
        if (still >= 20 && performance.now() - began > 1000) break
      }
      return { left: strip.scrollLeft, slide, corrected }
    }, 8)
    if (rest.corrected) corrections++
    const off = Math.abs(rest.left - Math.round(rest.left / rest.slide) * rest.slide)
    if (off > 1)
      stranded.push(`card ${index + 1}: ${Math.round(rest.left)}px, ${off.toFixed(1)}px off`)
    await expect
      .poll(() => showing(card), { message: `card ${index + 1}` })
      .toEqual({
        dot: Math.round(rest.left / rest.slide),
        picture: Math.round(rest.left / rest.slide),
      })
  }
  testInfo.annotations.push({ type: 'stranded', description: stranded.join('; ') || 'none' })
  // A green run where nothing stranded tested nothing; this says which kind of green it was.
  testInfo.annotations.push({ type: 'corrected', description: `${corrections} of 6` })
  expect(stranded, 'the strip came to rest between two pictures').toEqual([])
})

/*
 * The glide must END, or the dots would stop following the strip after an arrow is pressed: a
 * finger, the wheel or a key releases it at once (`handOver`), but nothing else does. This scrolls
 * the strip as a script would, with none of the three, once the glide has come to rest.
 *
 * What would have to break for this to fail: the strip's `onScrollEnd` not reaching `afterScroll`
 * in an engine that reports rests (all three here), which would leave the glide under way for good.
 */
test('once an arrow’s glide comes to rest, the dots follow the strip again', async ({ page }) => {
  const cards = await open(page)
  const card = cards.first()
  await card.scrollIntoViewIfNeeded()
  await card.evaluate(async (element) => {
    const strip = element.querySelector<HTMLElement>('.card-gallery')
    const next = element.querySelector<HTMLButtonElement>('.card-gallery__arrow--next')
    if (!strip || !next) throw new Error('the card has no strip or no arrows')
    const rested = new Promise((resolve) =>
      strip.addEventListener('scrollend', resolve, { once: true }),
    )
    next.click()
    await rested
  })
  await expect.poll(() => showing(card)).toEqual({ dot: 1, picture: 1 })
  await card.evaluate((element) => {
    const strip = element.querySelector<HTMLElement>('.card-gallery')
    strip?.scrollTo({ left: 3 * strip.clientWidth, behavior: 'instant' })
  })
  await expect.poll(() => showing(card), { timeout: 5000 }).toEqual({ dot: 3, picture: 3 })
})

/** Parse a computed CSS sRGB colour (`rgb()`, `rgba()`, or `color(srgb ...)`) into [r, g, b, a] in 0..1. */
function parseSrgb(value: string): [number, number, number, number] {
  const srgb =
    /^color\(\s*srgb\s+([\d.]+)(%?)\s+([\d.]+)(%?)\s+([\d.]+)(%?)(?:\s*\/\s*([\d.]+)(%?))?\s*\)$/i.exec(
      value.trim(),
    )
  if (srgb) {
    const toUnit = (n: string, pct: string) => (pct === '%' ? Number(n) / 100 : Number(n))
    return [
      toUnit(srgb[1]!, srgb[2]!),
      toUnit(srgb[3]!, srgb[4]!),
      toUnit(srgb[5]!, srgb[6]!),
      srgb[7] !== undefined ? toUnit(srgb[7], srgb[8] ?? '') : 1,
    ]
  }
  const rgb =
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/i.exec(
      value.trim(),
    )
  if (rgb) {
    const alpha =
      rgb[4] !== undefined ? (rgb[5] === '%' ? Number(rgb[4]) / 100 : Number(rgb[4])) : 1
    return [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255, alpha]
  }
  throw new Error(`Unsupported computed colour format: ${value}`)
}

function relativeLuminance(rgb: [number, number, number]): number {
  const linear = rgb.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!
}

function compositeOver(
  fg: [number, number, number, number],
  bg: [number, number, number],
): [number, number, number] {
  const a = fg[3]
  return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a)]
}

function contrastRatio(a: [number, number, number], b: [number, number, number]): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

/*
 * Arrow chevron contrast over any photo in both themes (WCAG 2.2 SC 1.4.11, 3.0:1 minimum).
 * What would have to break for this to fail: pairing a light-only pill background (such as
 * `--paper`) with `--headline`, which renders lime `#cdf345` over light `#f1efea` in dark mode
 * (~1.14:1–1.18:1).
 */
test('arrow chevrons clear 3:1 contrast in both light and dark color schemes', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    const cards = await open(page)
    const card = cards.first()
    await card.scrollIntoViewIfNeeded()
    await card.locator('.product-card__figure').hover()

    const arrow = card.locator('.card-gallery__arrow--next')
    const styles = await arrow.evaluate((element) => {
      const computed = getComputedStyle(element)
      return { color: computed.color, backgroundColor: computed.backgroundColor }
    })

    const fg = parseSrgb(styles.color)
    const bg = parseSrgb(styles.backgroundColor)
    for (const [label, behind] of [
      ['#000000', [0, 0, 0] as [number, number, number]],
      ['#ffffff', [1, 1, 1] as [number, number, number]],
    ] as const) {
      const pill = compositeOver(bg, behind)
      const chevron = compositeOver(fg, pill)
      const ratio = contrastRatio(chevron, pill)
      expect(
        ratio,
        `${colorScheme} mode over ${label}: color=${styles.color} bg=${styles.backgroundColor} (${ratio.toFixed(2)}:1)`,
      ).toBeGreaterThanOrEqual(3)
    }
  }
})

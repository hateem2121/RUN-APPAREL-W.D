import { viewerApiPath } from '@run-apparel/shared'
import { expect, type Page, test } from '@playwright/test'
import { firstScreenMarkup } from '../worker/firstScreen'
import { personHeadMarkup } from '../worker/personPayload'

/**
 * The garment page draws its own first screen (owner, 18 Dec 2026, theme F: "Page first";
 * `worker/firstScreen.ts` has the live measurements). Served as the Worker serves a person whose
 * data the edge had in time, with the Worker's own markup functions.
 *
 * ⚠️ THE APP'S CODE IS HELD BACK, AS A SLOW LINE HOLDS IT. On the live page on Slow 4G and a 4x
 * slower processor the code finished arriving at ~3 s and the page showed only "PREPARING…" until
 * then; here the scripts wait 4 s, so a page that needs the app to show the garment cannot pass the
 * 2-second line. Then the app takes over, and must neither bring back the opening screen nor move
 * the garment, the name or the Ask button.
 *
 * `navigator.webdriver` is lifted, because the opening screen leaves at once under automation
 * (Preloader.tsx) and would hide a page that brings it back. Service workers are blocked for the
 * reason `copy.spec.ts` gives.
 */

const PAGE = '/n001/wine'
const ROUTE = { productSlug: 'n001', colourSlug: 'wine' }
const HOLD_SCRIPTS_MS = 4_000
const FIRST_SCREEN_MS = 2_000

test.use({ serviceWorkers: 'block' })

/** Where the visitor sees the garment, its name and the Ask button, or null where one is not shown. */
async function boxes(page: Page) {
  return page.evaluate(() => {
    const visible = (selector: string) => {
      for (const el of document.querySelectorAll(selector)) {
        const r = el.getBoundingClientRect()
        if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight) {
          return {
            x: Math.round(r.x),
            y: Math.round(r.y),
            w: Math.round(r.width),
            h: Math.round(r.height),
          }
        }
      }
      return null
    }
    const picture = document.querySelector<HTMLImageElement>('.stage__placeholder')
    return {
      // The name line over the garment on a phone, the heading beside it on a computer.
      name: visible('.stage-block__title-name') ?? visible('.stage__aside h1'),
      canvas: visible('.stage__canvas'),
      picture:
        picture?.complete && picture.naturalWidth > 0 ? visible('.stage__placeholder') : null,
      // Not the bar's hidden copy, which only holds the bar's room (page.css `.first-screen__bar-room`).
      ask:
        visible('.action-bar:not([aria-hidden]) .contact__ask') ??
        visible('.stage__contact .contact__ask'),
      wordmark: visible('.notch__wordmark'),
      more: visible('.product-info--aside .product-info__more'),
      openingScreen: visible('.preloader'),
    }
  })
}

/**
 * At normal text and at the larger sizes a visitor can set (the root's 16px at 125% and 150%,
 * written into the page from the start). The phone's bar wraps with the text, and until 18 Dec the
 * first screen reserved a fixed 65px for it: the garment lost 3 / 11 / 18px at the hand-over on
 * the iPhone project, so the larger sizes are what can show a reserve that does not follow the bar.
 */
for (const textSize of [100, 125, 150]) {
  test(`the page shows the garment, its name and the Ask button before the app arrives (${textSize}% text)`, async ({
    page,
    request,
  }) => {
    const payload = await (await request.get(viewerApiPath('n001', 'wine'))).json()
    const firstScreen = firstScreenMarkup(payload, 'en')
    expect(firstScreen, 'the fixture garment has no 3D file or poster to draw').not.toBe('')

    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false })
      // Whether the opening screen was ever put back into the page after the first screen.
      // And every height the garment's window was painted at: until 22 Dec 2026 the app reserved a fixed
      // 72px for the phone bar until after its first paint, so the garment lost 7px for a moment.
      const seen = { opening: false, heights: [] as number[] }
      const everyFrame = () => {
        const h = document.querySelector('.stage__canvas')?.getBoundingClientRect().height ?? 0
        if (h > 0 && !seen.heights.includes(Math.round(h))) seen.heights.push(Math.round(h))
        requestAnimationFrame(everyFrame)
      }
      requestAnimationFrame(everyFrame)
      ;(window as unknown as { __seen: typeof seen }).__seen = seen
      new MutationObserver(() => {
        if (document.querySelector('.preloader')) seen.opening = true
      }).observe(document, { childList: true, subtree: true })
    })
    await page.route(`**${PAGE}`, async (route) => {
      const res = await route.fetch()
      const html = (await res.text())
        .replace(
          '</head>',
          `<style>html{font-size:${textSize}%}</style>${personHeadMarkup(payload, ROUTE)}</head>`,
        )
        .replace(
          /<div id="root">[\s\S]*?<\/div>(\s*(?:<!--|<script|<\/body>))/,
          `<div id="root">${firstScreen}</div>$1`,
        )
      expect(html, 'the first screen never reached the page').toContain('data-first-screen')
      const headers = { ...res.headers() }
      delete headers.link
      await route.fulfill({ response: res, body: html, headers })
    })
    let release = () => {}
    const scripts = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route(/\/assets\/.+\.js$/, async (route) => {
      await scripts
      await route.continue()
    })
    setTimeout(() => release(), HOLD_SCRIPTS_MS)

    const started = Date.now()
    await page.goto(PAGE, { waitUntil: 'commit' })
    await expect
      .poll(
        async () => {
          const b = await boxes(page)
          return Boolean(b.name && b.picture && b.ask && !b.openingScreen)
        },
        { timeout: FIRST_SCREEN_MS, intervals: [50] },
      )
      .toBe(true)
    expect(Date.now() - started, 'the garment showed only once the app had arrived').toBeLessThan(
      HOLD_SCRIPTS_MS,
    )
    // Frame by frame on a phone only, where the app's bar sets the garment's height. In Firefox the text
    // beside the garment is still re-cut as the app arrives (633 -> 752px at 150% text, CI, 22 Dec 2026).
    const phone = await page.locator('.action-bar:not([aria-hidden])').isVisible()
    if (phone) {
      // Wait for in-flight webfonts to finish loading and index.html's `loadingdone` recut to settle
      // while the app's scripts are still held back. Check each FontFace rather than awaiting
      // `document.fonts.ready` or `document.fonts.status`, which stay pending/loading while the
      // held module script keeps the document unfinished in Firefox/WebKit.
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const faces = [...document.fonts]
              return (
                faces.some((f) => f.status === 'loaded') &&
                faces.every((f) => f.status !== 'loading')
              )
            }),
          { timeout: FIRST_SCREEN_MS, intervals: [50] },
        )
        .toBe(true)
      await page.evaluate(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
      )
      expect(
        await page.locator('[data-first-screen]').count(),
        'the app took over before the first-screen fonts settled',
      ).toBe(1)
      // From here only the hand-over counts: the fonts are in and the first screen has settled.
      await page.evaluate(() => {
        ;(window as unknown as { __seen: { heights: number[] } }).__seen.heights = []
      })
    }
    const before = await boxes(page)

    // The app takes over: the page is the app's from here.
    await expect(page.locator('[data-first-screen]')).toHaveCount(0, { timeout: 15_000 })
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Velocity Performance/i)
    const after = await boxes(page)
    const seen = await page.evaluate(
      () => (window as unknown as { __seen: { opening: boolean; heights: number[] } }).__seen,
    )
    expect(seen.opening, 'the opening screen came back over a page that was already showing').toBe(
      false,
    )
    if (phone)
      expect(
        Math.max(...seen.heights) - Math.min(...seen.heights),
        `the garment was painted at heights ${seen.heights.join(', ')}px`,
      ).toBeLessThanOrEqual(2)
    // Beside the garment the description ends at the same full stop with the same "Read more"
    // before the app as after it (index.html's first script; ProductIdentity.tsx), or the column
    // moves the Ask button and, past the window's height, the garment (12-13px at 150%, 18 Dec).
    expect(Boolean(before.more), '"Read more" beside the garment, before vs after').toBe(
      Boolean(after.more),
    )
    for (const part of ['canvas', 'name', 'ask', 'wordmark', 'more'] as const) {
      if (part === 'more' && !after.more) continue
      const a = before[part]
      const b = after[part]
      expect(b, `${part} is gone once the app runs`).not.toBeNull()
      if (!a || !b) continue
      expect(
        Math.abs(a.y - b.y),
        `${part} moved ${b.y - a.y}px when the app took over`,
      ).toBeLessThanOrEqual(2)
      expect(Math.abs(a.x - b.x), `${part} moved ${b.x - a.x}px sideways`).toBeLessThanOrEqual(2)
      if (part !== 'wordmark') {
        // The app reserves the phone bar's measured height, rounded up (lib/actionBarHeight.ts); the
        // first screen reserves the room of a hidden copy of the bar, so the two differ by under 1px.
        expect(Math.abs(a.h - b.h), `${part} changed height by ${b.h - a.h}px`).toBeLessThanOrEqual(
          2,
        )
      }
    }
  })
}

test('control: without the first screen the page shows only the opening screen while the code is held', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false })
  })
  await page.route(/\/assets\/.+\.js$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, HOLD_SCRIPTS_MS))
    await route.continue()
  })
  await page.goto(PAGE, { waitUntil: 'commit' })
  await page.waitForTimeout(FIRST_SCREEN_MS)
  const b = await boxes(page)
  expect(
    b.openingScreen,
    'no opening screen, so the first test could not tell the two apart',
  ).not.toBeNull()
  expect(b.ask, 'the Ask button showed without the first screen and without the app').toBeNull()
})

import { expect, type Page, test } from '@playwright/test'

/**
 * The cookie choice on a garment page, in a real browser (2026-09-30).
 *
 * The same question, words and stored answer as the website's
 * (`apps/cms/e2e/consent.spec.ts`), because both are one origin in production. This file
 * proves the garment pages' half: nothing runs before Accept, the HASH-LOCKED policy these
 * pages ship admits the trackers' hosts, and the card does not sit on the garment.
 *
 * ⚠️ THE GATE IS LIFTED, as `audit-guards.spec.ts` does for the cursor: under automation
 * the question is deliberately absent (`ConsentBanner.tsx`), so asserting anything about it
 * without the spoof measures the refusal, not the feature. The first test asserts that
 * refusal on purpose; every other one asserts the card is ON SCREEN before anything else.
 *
 * ⚠️ THE TRACKER HOSTS ARE ANSWERED LOCALLY with an empty script, so a test run is never a
 * visit in the owner's real reports. The request is still made, which is what is asserted.
 */

import {
  capturedBeacons,
  META_HOSTS,
  META_SCRIPT,
  metaCalls,
  openAsLiveSite,
  serveAsLiveSite,
} from './asLiveSite'
import { stageFallsBack } from './stage'

const TRACKER_HOSTS = [
  'www.googletagmanager.com',
  'assets.apollo.io',
  'aplo-evnt.com',
  'www.google-analytics.com',
  'region1.google-analytics.com',
  'analytics.ahrefs.com',
  // The Meta Pixel (owner, 2026-12-09): it starts only on wear-run.com, so only the live-site
  // tests at the end of this file ever ask for these.
  ...META_HOSTS,
]
/*
 * PostHog is reached through the site's own `/rw` since 26 Nov 2026 (consent.ts
 * POSTHOG_PROXY_PATH), so it is recorded by path, on whatever host serves the page. Off the
 * real site nothing answers `/rw`, so even an unanswered request could never reach PostHog.
 */
const POSTHOG_PROXY = '/rw/'
// LiveIntent's own host or a true subdomain of it, never a look-alike such as `evilliadm.com` (CodeQL
// "incomplete URL substring sanitization", PR #492).
const isLiveIntent = (host: string) => host === 'liadm.com' || host.endsWith('.liadm.com')
const isTracker = (url: URL) =>
  TRACKER_HOSTS.includes(url.host) || url.pathname.startsWith(POSTHOG_PROXY)
const GA_SCRIPT = 'www.googletagmanager.com/gtag/js'
const APOLLO_SCRIPT = 'assets.apollo.io/micro/website-tracker/tracker.iife.js'
const POSTHOG_SCRIPT = '/rw/static/array.js'
const AHREFS_SCRIPT = 'analytics.ahrefs.com/analytics.js'

const asAHuman = `Object.defineProperty(Navigator.prototype, 'webdriver', {
  get: () => false,
  configurable: true,
})`

/** Answer the trackers locally and record each request made to them. */
async function watchTrackers(page: Page) {
  const seen: string[] = []
  await page.route(isTracker, (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
  )
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname.startsWith(POSTHOG_PROXY)) seen.push(url.pathname)
    else if (TRACKER_HOSTS.includes(url.host) || isLiveIntent(url.host)) {
      seen.push(`${url.host}${url.pathname}`)
    }
  })
  return seen
}

async function openGarment(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/n001/wine')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  // ⚠️ WAIT FOR App.tsx's FOCUS HAND-OFF, or it lands mid-test. It moves focus to the page
  // wrapper once the preloader leaves, which can be after the <h1> shows: a Tab pressed
  // before it reached the skip link, then the hand-off took focus away ("inactive"). PR #110's
  // CI failed "after the skip link…" on WebKit twice that way; 1 in 40 locally.
  await page.waitForFunction(() => document.activeElement?.id === 'viewer-top')
}

const banner = (page: Page) => page.getByRole('region', { name: 'Cookie choice' })

/**
 * What a run looks like when the stand-ins are really in place: the SCRIPTS are asked for
 * and nothing else is. A real Google script sends `/g/collect`; a real Apollo script calls
 * `aplo-evnt.com`; a real PostHog sends to `/rw/` outside its code (`/rw/static/`, `/rw/array/`).
 * Any one in `seen` means a
 * stand-in was bypassed and this run has just appeared in the owner's reports.
 */
// Hosts a real tracker SENDS to. Compared whole, never by prefix: `seen` holds `host` + path,
// and a prefix match would also accept `aplo-evnt.com.example` (CodeQL, PR #127).
// Meta's real script sends every event as an image to www.facebook.com (measured 2026-12-09);
// its stand-in sends nothing, and `connect.facebook.net` is only its code.
const SENDING_HOSTS = ['aplo-evnt.com', 'www.facebook.com']
const POSTHOG_CODE = ['/rw/static/', '/rw/array/']
const postHogSends = (entry: string) =>
  entry.startsWith(POSTHOG_PROXY) && !POSTHOG_CODE.some((code) => entry.startsWith(code))

function assertNothingReal(seen: string[]) {
  const real = seen.filter(
    (entry) =>
      entry.includes('/g/collect') ||
      // Ahrefs loads and sends on ONE host, so it is told apart by path: a real script posts
      // to `/api/event` (analytics.js, read 2026-11-26); the stand-in posts nothing.
      entry.startsWith('analytics.ahrefs.com/api/') ||
      postHogSends(entry) ||
      SENDING_HOSTS.includes(entry.slice(0, entry.indexOf('/'))),
  )
  expect(real, 'a real tracker ran: the local stand-ins were bypassed').toEqual([])
}

const keys = (page: Page) =>
  page.evaluate(() => ({
    local: Object.fromEntries(Object.entries(localStorage)),
    cookie: document.cookie,
  }))

/*
 * ⚠️ SERVICE WORKERS ARE BLOCKED HERE, OR WEBKIT SENDS REAL VISITS TO THE OWNER'S REPORTS.
 * Found 2026-09-30 in Google Analytics' realtime report: page views titled with this
 * fixture's garment, from the United States (GitHub's test machines) and from this Mac.
 * The build under test is a production build, so it installs `/sw.js`; once that worker
 * controls the page, WebKit stops calling `page.route()` handlers (`fontSwap.spec.ts`
 * measured the same thing on 2026-09-17). The "answered locally" promise at the top of this
 * file was therefore false in both WebKit projects: the real 530 KB Google script loaded,
 * a real `collect` was sent, and Apollo's script ran. Chromium and Firefox were unaffected,
 * which is why every test here still passed. `assertNothingReal` below is the check that
 * can see it.
 */
test.use({ serviceWorkers: 'block' })

test.describe('the cookie choice on a garment page', () => {
  test('under automation the question is absent, so the layout suites measure the bare page', async ({
    page,
  }) => {
    await openGarment(page)
    await expect(banner(page)).toHaveCount(0)
  })

  test('NOT ANSWERED: the question shows, and no tracker is contacted or anything stored', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    const seen = await watchTrackers(page)
    await openGarment(page)
    await expect(banner(page)).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(seen, 'a tracker ran before the visitor chose').toEqual([])
    const kept = await keys(page)
    expect(kept.local).toEqual({})
    expect(kept.cookie).toBe('')
    expect((await context.cookies()).map((cookie) => cookie.name)).toEqual([])
  })

  test('DECLINE: one word is kept and no tracker ever loads, on this page or the next', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    const seen = await watchTrackers(page)
    await openGarment(page)
    await banner(page).getByRole('button', { name: 'Decline' }).click()
    await expect(banner(page)).toHaveCount(0)
    expect((await keys(page)).local).toEqual({ 'run-consent': 'declined' })

    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.waitForLoadState('networkidle')
    await expect(banner(page)).toHaveCount(0)
    expect(seen, 'a tracker ran after Decline').toEqual([])
  })

  test('ACCEPT: all four trackers load, and a returning visitor is not asked again', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    const seen = await watchTrackers(page)
    await openGarment(page)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect(banner(page)).toHaveCount(0)
    await expect.poll(() => seen).toContain(GA_SCRIPT)
    await expect.poll(() => seen).toContain(APOLLO_SCRIPT)
    await expect.poll(() => seen).toContain(POSTHOG_SCRIPT)
    await expect.poll(() => seen).toContain(AHREFS_SCRIPT)
    expect((await keys(page)).local['run-consent']).toBe('accepted')

    seen.length = 0
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(banner(page)).toHaveCount(0)
    await expect.poll(() => seen).toContain(GA_SCRIPT)
    await expect.poll(() => seen).toContain(APOLLO_SCRIPT)
    await expect.poll(() => seen).toContain(POSTHOG_SCRIPT)
    await expect.poll(() => seen).toContain(AHREFS_SCRIPT)
    // Long enough for a real script to have phoned home, had one slipped through.
    await page.waitForLoadState('networkidle')
    assertNothingReal(seen)
  })

  /*
   * ⚠️ THE SHIPPED POLICY, NOT A COPY OF IT. `e2e/serve.mjs` sends the `_headers` file the
   * build wrote, so this is the hash-locked Content-Security-Policy a visitor receives.
   * It must admit the tracker scripts WITHOUT widening inline scripts, and it must
   * refuse `d-code.liadm.com`, which Apollo would use to identify a person. The second
   * half is the control for the first: the listener that stays silent for the three
   * trackers has to fire for LiveIntent, or its silence proves nothing.
   */
  test('the shipped policy admits Google, Apollo, PostHog and Ahrefs, and refuses LiveIntent', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await context.addInitScript(() => {
      const blocked: string[] = []
      ;(window as unknown as { blockedByPolicy: string[] }).blockedByPolicy = blocked
      document.addEventListener('securitypolicyviolation', (event) => {
        blocked.push(event.blockedURI)
      })
    })
    await watchTrackers(page)
    await page.route('https://d-code.liadm.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
    )
    await openGarment(page)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await page.waitForLoadState('networkidle')
    const blockedBy = () =>
      page.evaluate(() => (window as unknown as { blockedByPolicy: string[] }).blockedByPolicy)
    const trackerBlocks = (await blockedBy()).filter((uri) =>
      /google|apollo|aplo-evnt|posthog|ahrefs|\/rw\//.test(uri),
    )
    expect(trackerBlocks, 'the policy blocked a tracker it should admit').toEqual([])

    await page.evaluate(() => {
      const script = document.createElement('script')
      script.src = 'https://d-code.liadm.com/did-0091.min.js'
      document.head.appendChild(script)
    })
    await expect.poll(blockedBy).toContain('https://d-code.liadm.com/did-0091.min.js')
  })

  /*
   * WITHDRAWING MUST BE AS EASY AS GIVING: the footer of the garment page brings the
   * question back in place. Without the spoof the question is absent, so the same link has
   * to stay an ordinary link to the notice's cookie section; that half is asserted on its
   * address only, because following it leaves this fixture for the real website.
   */
  test('the footer link reopens the question without leaving the garment', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await watchTrackers(page)
    await openGarment(page)
    await banner(page).getByRole('button', { name: 'Decline' }).click()
    await expect(banner(page)).toHaveCount(0)
    const link = page.locator('.footer-legal').getByRole('link', { name: 'Cookies' })
    await expect(link).toHaveAttribute('href', /\/privacy#cookies$/)
    await link.click()
    await expect(banner(page)).toBeVisible()
    expect(new URL(page.url()).pathname).toBe('/n001/wine')
  })

  /*
   * A buyer scanning a QR tag came to see the garment and inquire immediately. On a phone the
   * cookie card stacks directly above the fixed inquiry bar (`.action-bar`), leaving both bars
   * visible with zero overlap against each other, the garment stage, or the top bar.
   */
  test('on a phone the card stacks above the inquiry bar and leaves the garment and top bar uncovered', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await page.setViewportSize({ width: 390, height: 844 })
    await openGarment(page)
    await expect(banner(page)).toBeVisible()
    const actionBar = page.locator('.action-bar')
    await expect(actionBar).toBeVisible()
    const boxes = await page.evaluate(() => {
      const rect = (selector: string) => {
        const box = document.querySelector(selector)?.getBoundingClientRect()
        return box ? { top: box.top, bottom: box.bottom, left: box.left, right: box.right } : null
      }
      const ab = document.querySelector('.action-bar')
      return {
        card: rect('.consent__card'),
        actionBar: rect('.action-bar'),
        actionBarVisibility: ab ? getComputedStyle(ab).visibility : null,
        canvas: rect('.stage__canvas'),
        bar: rect('.notch-shell'),
      }
    })
    expect(boxes.card, 'no card on the page').not.toBeNull()
    expect(boxes.actionBar, 'no .action-bar on the page').not.toBeNull()
    expect(boxes.actionBarVisibility, '.action-bar hidden while consent is open').toBe('visible')
    expect(boxes.canvas, 'no .stage__canvas on the page').not.toBeNull()
    expect(boxes.card?.top ?? 0).toBeGreaterThanOrEqual(boxes.canvas?.bottom ?? Infinity)
    expect(boxes.card?.top ?? 0).toBeGreaterThanOrEqual(boxes.bar?.bottom ?? Infinity)
    expect(boxes.card?.bottom ?? Infinity, 'cookie card overlaps .action-bar').toBeLessThanOrEqual(
      boxes.actionBar?.top ?? 0,
    )
    expect(boxes.card?.left ?? -1).toBeGreaterThanOrEqual(0)
    expect(boxes.card?.right ?? Infinity).toBeLessThanOrEqual(390)
    expect(boxes.actionBar?.bottom ?? Infinity).toBeLessThanOrEqual(844)
    // Small, not hidden (owner, 2026-09-30): at most a fifth of the phone's height.
    expect(
      (boxes.card?.bottom ?? Infinity) - (boxes.card?.top ?? 0),
      'the question takes over a fifth of the screen',
    ).toBeLessThanOrEqual(844 * 0.2)

    for (const name of ['Accept', 'Decline']) {
      const box = await banner(page).getByRole('button', { name }).boundingBox()
      expect(box?.height ?? 0, `${name} is under the 44px touch floor`).toBeGreaterThanOrEqual(44)
    }
  })

  /*
   * THE FIRST PHONE SCREEN IS THE GARMENT'S (visual audit, 17 Dec 2026, theme C): the top bar, this
   * card and the inquiry bar under it covered 41% of a 390px iPhone's first screen, and the Russian
   * card was a line taller again. The approved two-level sentence (consent.test.ts) sets in at most
   * three lines at every common phone width, in both languages; the old one took four (English at
   * 320px) and five (Russian at 320px) in Chromium that day. Its link names who counts the visit and
   * goes to the list of the five services on the website's privacy notice, in the page's language
   * (the website's suite follows it there). Lines are counted from Range rects, never a height.
   * From 1024px up it is two lines in both languages (the 45-75 test below reads English only).
   */
  test('on a first visit the sentence sets in three lines at most (two on a computer), its link to who counts it, and the room kept clear covers it', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const { path, label, list } of [
      { path: '/n001/wine', label: 'Who counts it', list: '/privacy#cookies' },
      { path: '/ru/products/n001/wine', label: 'Кто учитывает', list: '/ru/privacy#cookies' },
    ]) {
      for (const [width, height, most] of [
        [320, 568, 3],
        [390, 659, 3],
        [402, 699, 3],
        [430, 739, 3],
        [1024, 768, 2],
      ] as const) {
        await page.setViewportSize({ width, height })
        await page.goto(path)
        await expect(page.locator('.consent__card')).toBeVisible()
        await page.evaluate(() => document.fonts.ready)
        const link = page.locator('.consent').getByRole('link', { name: label, exact: true })
        await expect(link, `${path}: the card's link`).toHaveAttribute(
          'href',
          `https://wear-run.com${list}`,
        )
        const lines = await page.evaluate(() => {
          const sentence = document.querySelector('.consent__text')
          if (!sentence) return 0
          const range = document.createRange()
          range.selectNodeContents(sentence)
          // A line's text and its link's box differ by a pixel or so; a new line is a line-height down.
          const middles = [...range.getClientRects()]
            .filter((rect) => rect.width > 0)
            .map((rect) => rect.top + rect.height / 2)
            .sort((a, b) => a - b)
          return middles.filter(
            (middle, index) => middle - (middles[index - 1] ?? Number.NEGATIVE_INFINITY) > 6,
          ).length
        })
        expect(lines, `${path} at ${width}x${height}: the sentence did not render`).toBeGreaterThan(
          0,
        )
        expect(lines, `${path} at ${width}x${height}: ${lines} lines`).toBeLessThanOrEqual(most)
        // THE LINK IS NEVER SPLIT (owner, 17 Dec 2026): on an iPhone 402px wide «Кто учитывает» broke
        // after «Кто», one word a line apart from the other, in a link a thumb must find.
        const linkLines = await page
          .locator('.consent__text a')
          .evaluate(
            (link) => new Set([...link.getClientRects()].map((rect) => Math.round(rect.top))).size,
          )
        expect(
          linkLines,
          `${path} at ${width}x${height}: the link is split over ${linkLines} lines`,
        ).toBe(1)
        // THE ROOM KEPT CLEAR MUST COVER THE CARD IT IS KEPT FOR (spec review, 17 Dec 2026): a fixed
        // figure elsewhere pins 10rem, but only this compares it with the card, and the tallest card is
        // the Russian one on a phone (126.2px in four engines). From the card's top to the screen's
        // foot, inquiry bar included where the card stacks on it.
        const room = await page.evaluate(() => ({
          kept: Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingBlockEnd),
          needed:
            window.innerHeight -
            (document.querySelector('.consent__card')?.getBoundingClientRect().top ?? 0),
        }))
        expect(
          room.kept,
          `${path} at ${width}x${height}: ${room.kept}px kept clear for a card needing ${room.needed}px`,
        ).toBeGreaterThanOrEqual(room.needed)
      }
    }
  })

  /*
   * ⚠️ AND ON A COMPUTER, WHERE THE INQUIRY BAR IS NOT DRAWN, NOTHING IS KEPT FOR IT (PR #907's CI,
   * 16 Dec 2026). The phone's stacking rules outranked the two-column block that hides the bar, so at
   * 1280x900 the card floated 72px above the screen's foot over nothing, and the room kept for the
   * card shrank by those 72px when the footer arrived and the hidden bar tucked: End, pressed at the
   * wrong moment, stopped 72px short of the page's end (audit-guards.spec.ts FA-F-10). Read at the
   * top and again at the foot, because the jump between the two was the defect.
   */
  test('on a computer the card sits at the screen foot and the page end does not move', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await page.setViewportSize({ width: 1280, height: 900 })
    await openGarment(page)
    await expect(banner(page)).toBeVisible()
    await expect(page.locator('.action-bar')).toBeHidden()
    // The stage's no-3D notice changes the page's height (e2e/stage.ts): let it decide first.
    await stageFallsBack(page)
    const read = () =>
      page.evaluate(() => ({
        gapBelowCard: Math.round(
          window.innerHeight - document.querySelector('.consent')!.getBoundingClientRect().bottom,
        ),
        pageHeight: document.documentElement.scrollHeight,
      }))
    const atTop = await read()
    expect(atTop.gapBelowCard, 'the card floats above the screen foot').toBe(0)
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect(page.locator('.action-bar')).toHaveAttribute('data-tucked')
    const atFoot = await read()
    expect(atFoot.gapBelowCard).toBe(0)
    expect(atFoot.pageHeight, 'the page end moved when the footer arrived').toBe(atTop.pageHeight)
  })

  /*
   * ⚠️ NOTHING A KEYBOARD USER IS ON MAY SIT UNDER THE CARD (WCAG 2.2 SC 2.4.11, AA). The
   * live audit of 2026-10-01 found 8 or 9 of about 20 Tab stops on each garment page entirely
   * under it. On a phone that includes the action bar's EMAIL and WHATSAPP, which are fixed
   * under the card and could not be scrolled out from under it. Since then the card stacks ABOVE
   * the bar instead (page.css), so both stay in reach. The same two buttons sit in the page under
   * the colourways.
   * The website's suite has the account of the WebKit fallback this also exercises.
   */
  /*
   * ⚠️ THE KEEP-CLEAR SCROLL ONCE THREW EVERY FIRST VISIT TO THE FOOTER. Found 2026-10-01 in
   * the iOS Simulator, never in a suite: the card is absent under automation, so the layout
   * suites' "the page opens at the very top" ran without it. `App.tsx` hands focus to the
   * 2,245px page wrapper with `preventScroll`; the fallback in `ConsentBanner.tsx` read its
   * bottom edge as "under the card" and scrolled by the overlap, landing at 1,574px of a
   * 390x844 page in Chromium and WebKit alike. A click on text focuses <main>, as tall, and
   * even capped at its top the lift moved it 60px, under the top bar; both are pinned here.
   */
  test('a first visit opens at the top, and a click on text does not move the page', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await page.setViewportSize({ width: 390, height: 844 })
    await openGarment(page)
    await expect(banner(page)).toBeVisible()
    // The hand-off is what used to move the page; asserting before it passes on broken code.
    await page.waitForFunction(() => document.activeElement?.id === 'viewer-top')
    expect(await page.evaluate(() => Math.round(window.scrollY)), 'opened scrolled down').toBe(0)

    // ⚠️ A RAW MOUSE CLICK ON TEXT ALREADY ON SCREEN. `locator.click()` scrolls its target
    // into view first, and the product's <h1> is below the fold here: the first draft
    // measured Playwright's own 621px scroll and blamed the page. `.stage-block__title` sits at
    // the top of <main> above the stage canvas and the stacked cookie card, outside the tabpanel
    // (which takes focus itself), so clicking it focuses <main>.
    const name = await page.locator('.stage-block__title').boundingBox()
    if (!name) throw new Error('the garment title line above the stage is not on the page')
    const cardTop = (await banner(page).locator('.consent__card').boundingBox())?.y ?? 844
    expect(name.y + name.height, 'the text to click is under the cookie card').toBeLessThanOrEqual(
      cardTop,
    )
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.mouse.click(name.x + name.width / 2, name.y + name.height / 2)
    // The control: the click must have focused something taller than the screen, or this
    // measured nothing. Measured 2026-10-01: it is <main>, 1,870px, starting under the bar.
    const tall = await page.evaluate(
      () => (document.activeElement?.getBoundingClientRect().height ?? 0) > window.innerHeight,
    )
    expect(tall, 'the click did not focus a page-tall container').toBe(true)
    expect(await page.evaluate(() => Math.round(window.scrollY)), 'a click moved the page').toBe(0)
  })

  /*
   * Focus-clearance on a garment page uses the shared `liftClearOfBottomOverlay` rule:
   *   1. Overlapping the card lifts the focused control clear (`after.bottom <= card.top`),
   *      while a focused in-flow control sitting strictly BELOW the stacked card at 390x844
   *      (`target.top >= card.bottom`) does not overlap `.consent__card` and must not be
   *      lifted above `card.top`.
   *   2. Lifting a tall focusable element (`a.related__card`) whose height exceeds the clear
   *      band between `.notch-shell` and `.consent__card` (yet is shorter than `card.top`)
   *      is prevented by `.notch-shell`'s `topInset`, so `keepClear` never shoves it under
   *      the fixed header.
   */
  test('focus clearance requires overlap with the card and caps lift at the .notch-shell inset', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await page.setViewportSize({ width: 390, height: 844 })
    await openGarment(page)
    await expect(banner(page)).toBeVisible()
    await expect(page.locator('.action-bar')).toBeVisible()
    // The stage's no-3D notice changes the tabpanel's height (e2e/stage.ts): let it decide first.
    await stageFallsBack(page)

    // Part 1a (positive control): a real in-flow control overlapping the card lifts clear.
    const overlapCheck = await page.evaluate(() => {
      const card = document.querySelector('.consent__card')
      const control = document.querySelector('.colourway-tab') as HTMLElement | null
      if (!card || !control) return null
      const cardRect = card.getBoundingClientRect()
      const desiredOverlapTop = cardRect.top + 8
      window.scrollTo(
        0,
        Math.max(
          0,
          Math.round(window.scrollY + (control.getBoundingClientRect().top - desiredOverlapTop)),
        ),
      )
      const before = control.getBoundingClientRect()
      const cardBefore = card.getBoundingClientRect()
      const scrollBefore = window.scrollY
      control.blur()
      control.focus({ preventScroll: true })
      const scrollAfter = window.scrollY
      const after = control.getBoundingClientRect()
      return {
        cardTop: cardBefore.top,
        cardBottom: cardBefore.bottom,
        beforeTop: before.top,
        beforeBottom: before.bottom,
        scrollDelta: scrollAfter - scrollBefore,
        afterBottom: after.bottom,
        cardTopAfter: card.getBoundingClientRect().top,
      }
    })
    expect(overlapCheck, 'missing .consent__card or .colourway-tab').not.toBeNull()
    expect(
      overlapCheck!.beforeBottom,
      'positive control did not overlap the consent card',
    ).toBeGreaterThan(overlapCheck!.cardTop)
    expect(overlapCheck!.beforeTop, 'positive control was not above the card bottom').toBeLessThan(
      overlapCheck!.cardBottom,
    )
    expect(
      overlapCheck!.scrollDelta,
      'positive control overlapping the card did not scroll',
    ).toBeGreaterThan(0)
    expect(
      overlapCheck!.afterBottom,
      'positive control was not lifted clear of the card',
    ).toBeLessThanOrEqual(overlapCheck!.cardTopAfter)

    // Part 2: .notch-shell topInset cap on a real focusable related-garment card (`a.related__card`).
    // Unlike `[role="tabpanel"]` (which scales with `svh`), `a.related__card` has a width-driven
    // 4:5 height. Sizing the viewport so `availableAbove = cardHeight - 20` puts its height
    // strictly between `availableAbove` and `card.top` (since `.notch-shell` is ~56-60px > 20px).
    // With `topInset = header.bottom`, ConsentBanner leaves it alone (`scrollDelta === 0`, top
    // stays below `.notch-shell`); with `topInset = 0` (the pre-refactor viewer formula),
    // ConsentBanner scrolls it up under `.notch-shell` and Header.tsx cannot scroll it back
    // because it exceeds `availableBelow`.
    const firstRelated = page.locator('a.related__card').first()
    await page.setViewportSize({ width: 640, height: 844 })
    await firstRelated.scrollIntoViewIfNeeded()
    await expect(firstRelated).toBeVisible()
    const sizing = await page.evaluate(() => {
      const target = document.querySelector('a.related__card')
      const header = document.querySelector('.notch-shell')
      const card = document.querySelector('.consent__card')
      if (!target || !header || !card) return null
      const targetHeight = target.getBoundingClientRect().height
      const headerBottom = header.getBoundingClientRect().bottom
      const bottomReserved = window.innerHeight - card.getBoundingClientRect().top
      return { targetHeight, headerBottom, bottomReserved }
    })
    expect(sizing, 'missing a.related__card, .notch-shell, or .consent__card').not.toBeNull()
    const targetViewportHeight = Math.ceil(
      sizing!.headerBottom + sizing!.targetHeight + sizing!.bottomReserved - 20,
    )
    await page.setViewportSize({ width: 640, height: targetViewportHeight })
    await expect(banner(page)).toBeVisible()

    const insetCheck = await page.evaluate(() => {
      const target = document.querySelector('a.related__card') as HTMLElement | null
      const header = document.querySelector('.notch-shell')
      const card = document.querySelector('.consent__card')
      if (!target || !header || !card) return null
      const headerRect = header.getBoundingClientRect()
      const targetRect = target.getBoundingClientRect()
      // Place card 10px below .notch-shell so it overlaps .consent__card by ~30px.
      const desiredTop = headerRect.bottom + 10
      window.scrollTo(0, Math.max(0, Math.round(window.scrollY + (targetRect.top - desiredTop))))
      const before = target.getBoundingClientRect()
      const cardBefore = card.getBoundingClientRect()
      const headerBefore = header.getBoundingClientRect()
      const scrollBefore = window.scrollY
      target.blur()
      target.focus({ preventScroll: true })
      const scrollAfter = window.scrollY
      const after = target.getBoundingClientRect()
      return {
        headerBottom: headerBefore.bottom,
        cardTop: cardBefore.top,
        availableAbove: cardBefore.top - headerBefore.bottom,
        targetHeight: before.height,
        beforeTop: before.top,
        beforeBottom: before.bottom,
        afterTop: after.top,
        scrollDelta: scrollAfter - scrollBefore,
      }
    })
    expect(insetCheck, 'missing elements for .notch-shell inset check').not.toBeNull()
    expect(
      insetCheck!.targetHeight,
      'related card must exceed the clear band between .notch-shell and .consent__card',
    ).toBeGreaterThan(insetCheck!.availableAbove)
    expect(
      insetCheck!.targetHeight,
      'related card must still be shorter than card.top so topInset = 0 would scroll it',
    ).toBeLessThan(insetCheck!.cardTop)
    expect(
      insetCheck!.beforeBottom,
      'related card did not overlap .consent__card before focus',
    ).toBeGreaterThan(insetCheck!.cardTop)
    expect(
      insetCheck!.scrollDelta,
      'keepClear scrolled a card taller than the clear band under .notch-shell',
    ).toBe(0)
    expect(
      insetCheck!.afterTop,
      'keepClear scrolled the focused card under .notch-shell (topInset cap broken)',
    ).toBeGreaterThanOrEqual(insetCheck!.headerBottom - 1)

    // Part 1b (no-overlap requirement): at 390x844 the stacked `.consent__card` leaves ~73px
    // below `card.bottom` inside the viewport (where `.action-bar` sits). A real in-flow control
    // in `<main>` positioned strictly below `card.bottom` (`target.top >= card.bottom &&
    // target.top < innerHeight`) does not overlap `.consent__card`: `ConsentBanner` must not
    // lift it above `card.top` (even if `.action-bar`'s own clearance nudges it clear of
    // `.action-bar`, `after.bottom` stays below `card.top`, whereas without the
    // `target.top < overlay.bottom` check `ConsentBanner` lifts it ~200px above `card.top`).
    await page.setViewportSize({ width: 390, height: 844 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(page.locator('.action-bar')).toBeVisible()
    const belowCheck = await page.evaluate(() => {
      const card = document.querySelector('.consent__card')
      const main = document.querySelector('main')
      if (!card || !main) return null
      const cardRect = card.getBoundingClientRect()
      const control = [...main.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')]
        .filter((el) => !el.closest('.action-bar') && el.getBoundingClientRect().height > 0)
        .find((el) => el.getBoundingClientRect().top + window.scrollY >= cardRect.bottom + 4)
      if (!control) return null
      const desiredBelowTop = cardRect.bottom + 4
      window.scrollTo(
        0,
        Math.max(
          0,
          Math.round(window.scrollY + (control.getBoundingClientRect().top - desiredBelowTop)),
        ),
      )
      const before = control.getBoundingClientRect()
      const cardBefore = card.getBoundingClientRect()
      control.blur()
      control.focus({ preventScroll: true })
      const after = control.getBoundingClientRect()
      const cardAfter = card.getBoundingClientRect()
      return {
        innerHeight: window.innerHeight,
        cardBottomBefore: cardBefore.bottom,
        cardTopAfter: cardAfter.top,
        beforeTop: before.top,
        afterBottom: after.bottom,
      }
    })
    expect(belowCheck, 'no below-fold control found in <main> at 390x844').not.toBeNull()
    expect(belowCheck!.beforeTop).toBeGreaterThanOrEqual(belowCheck!.cardBottomBefore)
    expect(belowCheck!.beforeTop).toBeLessThan(belowCheck!.innerHeight)
    expect(
      belowCheck!.afterBottom,
      'ConsentBanner lifted a control that sat below .consent__card (no overlap)',
    ).toBeGreaterThan(belowCheck!.cardTopAfter)
  })

  test('with the question open, no Tab stop is ever obscured by the card or inquiry bar', async ({
    page,
    context,
    browserName,
  }) => {
    await context.addInitScript(asAHuman)
    await page.setViewportSize({ width: 390, height: 844 })
    await openGarment(page)
    await expect(banner(page)).toBeVisible()

    // While at the top of the page, .action-bar is visible and focusable without triggering
    // keepClear's scroll.
    const askBarBtn = page.locator('.action-bar .contact__ask')
    await askBarBtn.focus()
    await expect(askBarBtn).toBeFocused()
    expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(0)
    await page.evaluate(() => document.getElementById('viewer-top')?.focus({ preventScroll: true }))

    const tabKey = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
    const hidden: string[] = []
    let reachedCard = false
    const readUnder = () =>
      page.evaluate(() => {
        const el = document.activeElement
        const card = document.querySelector('.consent__card')
        const actionBar = document.querySelector('.action-bar')
        if (!(el instanceof HTMLElement) || !card || el === document.body) return null
        if (card.contains(el)) return 'IN_CARD'
        if (actionBar?.contains(el)) return 'IN_ACTION_BAR'
        const a = el.getBoundingClientRect()
        const c = card.getBoundingClientRect()
        const underCard =
          a.top >= c.top && a.bottom <= c.bottom && a.left >= c.left && a.right <= c.right
        if (underCard) {
          return `card: ${el.tagName.toLowerCase()} “${el.textContent?.trim().slice(0, 30)}”`
        }
        if (actionBar && getComputedStyle(actionBar).visibility === 'visible') {
          const b = actionBar.getBoundingClientRect()
          const underBar =
            a.top >= b.top && a.bottom <= b.bottom && a.left >= b.left && a.right <= b.right
          if (underBar) {
            return `action-bar: ${el.tagName.toLowerCase()} “${el.textContent?.trim().slice(0, 30)}”`
          }
        }
        return null
      })
    for (let stop = 0; stop < 55; stop += 1) {
      await page.keyboard.press(tabKey)
      let under = await readUnder()
      // WebKit scrolls the focused control clear just AFTER the key press returns. Read at once, 12 of
      // 29 CI runs caught it mid-scroll; 44 of 44 caught stops were clear 0.5 s later (23 Dec 2026).
      for (let wait = 0; wait < 20 && /^(card|action-bar):/.test(under ?? ''); wait += 1) {
        await page.waitForTimeout(50)
        under = await readUnder()
      }
      if (under === 'IN_CARD') reachedCard = true
      else if (under && under !== 'IN_ACTION_BAR') hidden.push(under)
    }
    expect(reachedCard, 'the Tab walk never reached the question').toBe(true)
    expect(hidden, 'Tab stops obscured by the cookie card or inquiry bar').toEqual([])
  })

  test('tapping Ask about this garment while consent is open navigates and emits ask_about_garment', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    const recorded: string[] = []
    await page.exposeFunction('__recordAnalytics', (name: string) => {
      recorded.push(name)
    })
    await context.addInitScript(() => {
      document.addEventListener('run:analytics', (event) => {
        const detail = (event as CustomEvent<{ event?: string }>).detail
        if (detail?.event) {
          ;(window as unknown as { __recordAnalytics?: (n: string) => void }).__recordAnalytics?.(
            detail.event,
          )
        }
      })
    })
    await page.setViewportSize({ width: 390, height: 844 })
    for (const { path, expectedContact, askLabel } of [
      {
        path: '/n001/wine',
        expectedContact: '/contact?garment=n001&colour=wine',
        askLabel: 'Ask about this garment',
      },
      {
        path: '/ru/products/n001/wine',
        expectedContact: '/ru/contact?garment=n001&colour=wine',
        askLabel: 'Спросить об этом изделии',
      },
    ]) {
      recorded.length = 0
      await page.route(
        (url) => url.pathname === '/contact' || url.pathname === '/ru/contact',
        (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>contact</p>' }),
      )
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.locator('.consent__card')).toBeVisible()
      const askLink = page.locator('.action-bar').getByRole('link', { name: askLabel })
      await expect(askLink).toBeVisible()
      await askLink.click()
      await page.waitForURL((url) => `${url.pathname}${url.search}` === expectedContact)
      await expect.poll(() => recorded).toContain('ask_about_garment')
    }
  })

  test('dismissing consent leaves .action-bar unmoved, and tucking .action-bar drops consent to bottom: 0', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await page.setViewportSize({ width: 390, height: 844 })
    await openGarment(page)
    await expect(banner(page)).toBeVisible()
    const actionBar = page.locator('.action-bar')
    const before = await actionBar.boundingBox()
    expect(before).not.toBeNull()

    // Scroll to the closing contact CTA: .action-bar tucks and .consent drops to bottom: 0.
    await page.evaluate(() =>
      document.querySelector('.contact .contact__ask')?.scrollIntoView({ block: 'center' }),
    )
    await expect
      .poll(async () =>
        page.evaluate(() => getComputedStyle(document.querySelector('.action-bar')!).visibility),
      )
      .toBe('hidden')
    await expect
      .poll(async () =>
        page.evaluate(() => getComputedStyle(document.querySelector('.consent')!).bottom),
      )
      .toBe('0px')

    // Scroll back to top: .action-bar returns and .consent lifts back above it.
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect
      .poll(async () =>
        page.evaluate(() => getComputedStyle(document.querySelector('.action-bar')!).visibility),
      )
      .toBe('visible')
    await expect
      .poll(async () =>
        page.evaluate(() =>
          Number.parseFloat(getComputedStyle(document.querySelector('.consent')!).bottom),
        ),
      )
      .toBeGreaterThanOrEqual(60)

    // Dismissing consent removes it without shifting .action-bar.
    await banner(page).getByRole('button', { name: 'Decline' }).click()
    await expect(banner(page)).toHaveCount(0)
    const after = await actionBar.boundingBox()
    expect(after?.y).toBeCloseTo(before?.y ?? -1, 0)
    expect(after?.height).toBeCloseTo(before?.height ?? -1, 0)
  })

  test('actionGlow lights up on MobileActionBar after 8s dwell or on first colourway change while consent is open', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await page.setViewportSize({ width: 390, height: 844 })
    await openGarment(page)
    await expect(banner(page)).toBeVisible()
    const askBtn = page.locator('.action-bar .contact__ask')
    await expect(askBtn).toBeVisible()
    await expect(askBtn).not.toHaveClass(/btn--action-glow/)

    // First colourway selection triggers actionGlow immediately while the button is on screen.
    const secondTab = page.locator('.colourway-tab').nth(1)
    await secondTab.click({ force: true })
    await expect(askBtn).toHaveClass(/btn--action-glow/)
    await expect(askBtn).toBeVisible()

    // Fresh visit: 8s dwell triggers actionGlow without any click.
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(banner(page)).toBeVisible()
    await expect(askBtn).not.toHaveClass(/btn--action-glow/)
    await expect(askBtn).toHaveClass(/btn--action-glow/, { timeout: 11_000 })
    await expect(askBtn).toBeVisible()
  })

  test('after the skip link, the next Tab is the question', async ({
    page,
    context,
    browserName,
  }) => {
    await context.addInitScript(asAHuman)
    await openGarment(page)
    await expect(banner(page)).toBeVisible()
    const tabKey = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
    await page.keyboard.press(tabKey)
    await expect(page.locator('.skip-link')).toBeFocused()
    await page.keyboard.press(tabKey)
    const inCard = await page.evaluate(
      () => !!document.querySelector('.consent')?.contains(document.activeElement),
    )
    expect(inCard, 'the question is not the first stop after the skip link').toBe(true)
  })

  test('first-visit keyboard dismissal moves focus to main content without scrolling', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await watchTrackers(page)
    await openGarment(page)
    await expect(banner(page)).toBeVisible()
    await banner(page).getByRole('button', { name: 'Decline' }).focus()
    await page.keyboard.press('Enter')
    await expect(banner(page)).toHaveCount(0)
    await expect(page.locator('#main-content')).toBeFocused()
    expect(
      await page.evaluate(() => Math.round(window.scrollY)),
      'dismissing the question scrolled the page',
    ).toBe(0)
  })

  test('the footer link puts focus in the question, and answering hands it back', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await watchTrackers(page)
    await openGarment(page)
    await banner(page).getByRole('button', { name: 'Decline' }).click()
    await expect(banner(page)).toHaveCount(0)
    const link = page.locator('.footer-legal').getByRole('link', { name: 'Cookies' })
    await link.focus()
    await page.keyboard.press('Enter')
    await expect(banner(page)).toBeVisible()
    await expect
      .poll(() =>
        page.evaluate(() => !!document.querySelector('.consent')?.contains(document.activeElement)),
      )
      .toBe(true)
    await banner(page).getByRole('button', { name: 'Decline' }).focus()
    await page.keyboard.press('Enter')
    await expect(banner(page)).toHaveCount(0)
    await expect(link).toBeFocused()
  })

  // Measured live 2026-10-01: `_ga_YBY5G3HQLD` outlived Decline. The test plants the late write.
  test('DECLINED: a Google cookie written after the click is gone on the next load', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await watchTrackers(page)
    await openGarment(page)
    await banner(page).getByRole('button', { name: 'Decline' }).click()
    await expect(banner(page)).toHaveCount(0)
    await page.evaluate(() => {
      // biome-ignore lint/suspicious/noDocumentCookie: planting the late write the test is about
      document.cookie = '_ga_PLANTED=GS2.1.planted-by-the-test; path=/; max-age=3600'
    })
    const gaCookies = async () =>
      (await context.cookies())
        .map((cookie) => cookie.name)
        .filter((name) => name.startsWith('_ga'))
    // Polled, not read once: on CI's mobile Safari a page-side write was not yet in the
    // context's cookie list on one read (PR #109's last run, then passed on retry; 30/30 here).
    await expect.poll(gaCookies, 'the plant did not land').toEqual(['_ga_PLANTED'])
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect.poll(gaCookies, 'a Google cookie outlived Decline').toEqual([])
  })

  test('on a sideways phone the question stays within a fifth of the screen', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await page.setViewportSize({ width: 640, height: 360 })
    await openGarment(page)
    await expect(banner(page)).toBeVisible()
    const card = await page.locator('.consent__card').boundingBox()
    expect(
      card?.height ?? Infinity,
      'the question takes over a fifth of the screen',
    ).toBeLessThanOrEqual(360 * 0.2)
  })

  // VA-18 (visual audit 2026-10-02): the same sentence and the same shared cap as the website's
  // (`apps/cms/e2e/consent.spec.ts` has the account). Counted from Range rects, never from a
  // width, because `ch` is a zero's width and renders more characters than it names.
  test('the sentence keeps to 45-75 characters a line, in two lines, from 1024px up (VA-18)', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await page.setViewportSize({ width: 1024, height: 900 })
    await openGarment(page)
    await expect(banner(page)).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    for (const width of [1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      const lines = await page.evaluate(() => {
        const sentence = document.querySelector('.consent__text') as HTMLElement
        const rows = new Map<number, string>()
        const walker = document.createTreeWalker(sentence, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const value = node.nodeValue ?? ''
          for (let index = 0; index < value.length; index++) {
            const range = document.createRange()
            range.setStart(node, index)
            range.setEnd(node, index + 1)
            const rect = range.getBoundingClientRect()
            if (rect.width === 0 && rect.height === 0) continue
            const row = Math.round(rect.top)
            rows.set(row, (rows.get(row) ?? '') + value[index])
          }
        }
        return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, text]) => text.trim().length)
      })
      expect(
        lines.length,
        `${width}px: the sentence did not render, so nothing was measured`,
      ).toBeGreaterThan(1)
      // The last line is a ragged end, not a measure of the column.
      for (const [index, length] of lines.slice(0, -1).entries()) {
        expect(
          length,
          `${width}px: line ${index + 1} has ${length} characters`,
        ).toBeGreaterThanOrEqual(45)
        expect(
          length,
          `${width}px: line ${index + 1} has ${length} characters`,
        ).toBeLessThanOrEqual(75)
      }
      // TWO LINES SINCE 2026-12-17 (the owner's two-level sentence, 97 characters with its link):
      // measured 75 + 21 in Chromium at 1024px. The only places it can break leave 65, 71 or 75 on
      // the first line, so the ~6% wider stand-in a FIRST visit may keep (`font-display:
      // optional`) still sets two. Until then the sentence was three or four lines (owner,
      // 2026-10-05); a third line now would mean the cap had stopped holding.
      expect(
        lines.length,
        `${width}px: ${lines.join(', ')} characters; a third line is a taller card`,
      ).toBeLessThanOrEqual(2)
    }
  })

  /*
   * 400% zoom on a 1280x1024 desktop screen is 320x256 CSS px (WCAG 2.2 SC 1.4.10 Reflow and
   * SC 2.4.11 Focus Not Obscured). On short narrow viewports the banner leaves fixed positioning
   * for normal document flow, drops --consent-reserve to 0px, and wraps English and Russian copy
   * without horizontal overflow or obscured Tab stops.
   */
  test('at 320x256 CSS px (400% zoom) the question reflows in flow without overflow or obscured focus', async ({
    page,
    context,
    browserName,
  }) => {
    await context.addInitScript(asAHuman)
    await page.setViewportSize({ width: 320, height: 256 })
    const tabKey = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
    for (const { path, decline, accept, privacy } of [
      { path: '/n001/wine', decline: 'Decline', accept: 'Accept', privacy: 'Who counts it' },
      {
        path: '/ru/products/n001/wine',
        decline: 'Отклонить',
        accept: 'Принять',
        privacy: 'Кто учитывает',
      },
    ]) {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.waitForFunction(() => document.activeElement?.id === 'viewer-top')
      const region = page.locator('.consent')
      await expect(region).toBeVisible()
      await page.evaluate(() => document.fonts.ready)

      const metrics = await page.evaluate(() => {
        const root = document.documentElement
        const consent = document.querySelector('.consent') as HTMLElement
        return {
          scrollWidth: root.scrollWidth,
          clientWidth: root.clientWidth,
          position: getComputedStyle(consent).position,
          reserve: getComputedStyle(root).getPropertyValue('--consent-reserve').trim(),
        }
      })
      expect(
        metrics.scrollWidth,
        `${path}: horizontal overflow at 320x256 (${metrics.scrollWidth} > ${metrics.clientWidth})`,
      ).toBeLessThanOrEqual(metrics.clientWidth)
      expect(metrics.position, `${path}: .consent must be in normal flow at 320x256`).toBe(
        'relative',
      )
      expect(metrics.reserve, `${path}: --consent-reserve must be 0px at 320x256`).toBe('0px')

      const declineBtn = region.getByRole('button', { name: decline })
      const acceptBtn = region.getByRole('button', { name: accept })
      const privacyLink = region.getByRole('link', { name: privacy })
      const [dBox, aBox, pBox] = [
        await declineBtn.boundingBox(),
        await acceptBtn.boundingBox(),
        await privacyLink.boundingBox(),
      ]
      expect(dBox && aBox && pBox, `${path}: missing consent controls`).toBeTruthy()
      for (const [label, box] of [
        [decline, dBox],
        [accept, aBox],
        [privacy, pBox],
      ] as const) {
        expect(box?.x ?? -1, `${path}: ${label} clipped on left`).toBeGreaterThanOrEqual(0)
        expect(
          (box?.x ?? 0) + (box?.width ?? 0),
          `${path}: ${label} overflows 320px viewport`,
        ).toBeLessThanOrEqual(320)
      }
      expect(dBox?.height ?? 0, `${path}: ${decline} under 44px`).toBeGreaterThanOrEqual(44)
      expect(aBox?.height ?? 0, `${path}: ${accept} under 44px`).toBeGreaterThanOrEqual(44)
      expect(
        Math.abs((aBox?.width ?? 0) - (dBox?.width ?? 0)),
        `${path}: Accept/Decline widths diverge`,
      ).toBeLessThanOrEqual(1)

      const hidden: string[] = []
      let reachedCard = false
      for (let stop = 0; stop < 30; stop += 1) {
        await page.keyboard.press(tabKey)
        const under = await page.evaluate(() => {
          const el = document.activeElement
          const card = document.querySelector('.consent__card')
          if (!(el instanceof HTMLElement) || !card || el === document.body) return null
          if (card.contains(el)) return 'IN_CARD'
          const a = el.getBoundingClientRect()
          const c = card.getBoundingClientRect()
          if (c.bottom <= 0 || c.top >= window.innerHeight) return null
          const entirely =
            a.top >= c.top && a.bottom <= c.bottom && a.left >= c.left && a.right <= c.right
          if (!entirely) return null
          const topAtCenter = document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2)
          return topAtCenter && card.contains(topAtCenter)
            ? `${el.tagName.toLowerCase()} “${el.textContent?.trim().slice(0, 30)}”`
            : null
        })
        if (under === 'IN_CARD') reachedCard = true
        else if (under) hidden.push(under)
      }
      expect(reachedCard, `${path}: Tab walk never reached consent card`).toBe(true)
      expect(hidden, `${path}: Tab stops obscured by consent card at 320x256`).toEqual([])
    }
  })
})

/*
 * ⚠️ AS THE LIVE SITE (Meta Pixel, owner 2026-12-09). Meta starts only on wear-run.com, so these
 * tests open https://wear-run.com/<garment> answered by the local server (asLiveSite.ts: never the
 * real site, every answer marked, the server's own links rewritten to the live address). The
 * shipped policy is the one this server sends, so a Meta host missing from it shows here.
 */
test.describe('as the live site: the Meta Pixel on a garment page', () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await context.addInitScript(asAHuman)
    await serveAsLiveSite(context, baseURL ?? 'http://localhost:4173')
  })

  /*
   * The garment's own files must reach the "live" address too (the test server prints its own
   * origin into them, asLiveSite.ts rewrites it): proven by one of them, the model or its picture,
   * arriving from wear-run.com, answered locally, before anything is counted. Model OR picture:
   * CI's Firefox has no WebGL, so there the page shows the picture and never asks for the model
   * (PR #603's first CI run timed out waiting for a model in all five tests).
   */
  async function openLiveGarment(page: Page) {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const garmentFile = page.waitForResponse(
      (response) =>
        response.url().startsWith('https://wear-run.com/fixtures/') && response.status() === 200,
    )
    await openAsLiveSite(page, '/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await garmentFile
  }

  test('the tracker stubs answer before the live-site route', async ({ page }) => {
    await watchTrackers(page)
    await openLiveGarment(page)
    const answer = await page.evaluate(async () => {
      const response = await fetch('/rw/static/array.js')
      return {
        length: (await response.text()).length,
        marker: response.headers.get('x-run-local-test'),
      }
    })
    expect(answer).toEqual({ length: 0, marker: null })
  })

  test('ACCEPT: Meta starts with autoConfig off and one PageView; nothing real is sent', async ({
    page,
  }) => {
    const seen = await watchTrackers(page)
    await openLiveGarment(page)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect.poll(() => seen, { timeout: 15_000 }).toContain(META_SCRIPT)
    expect(await metaCalls(page)).toEqual([
      ['set', 'autoConfig', false, expect.any(String)],
      ['init', expect.any(String)],
      ['track', 'PageView'],
    ])
    await page.waitForLoadState('networkidle')
    assertNothingReal(seen)
  })

  test('DECLINE: nothing of Meta loads, here or after a reload', async ({ page }) => {
    const seen = await watchTrackers(page)
    await openLiveGarment(page)
    await banner(page).getByRole('button', { name: 'Decline' }).click()
    await expect(banner(page)).toHaveCount(0)
    // On the SAME page first, past the 3 s start: a Meta started by the click itself shows here.
    await page.waitForTimeout(4_000)
    expect(await page.evaluate(() => typeof (window as { fbq?: unknown }).fbq)).toBe('undefined')
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.waitForLoadState('networkidle')
    // Past the 3 s start and every quiet moment after it, had anything started.
    await page.waitForTimeout(4_000)
    expect(seen, 'a tracker ran after Decline').toEqual([])
    expect(await page.evaluate(() => typeof (window as { fbq?: unknown }).fbq)).toBe('undefined')
  })

  /*
   * Accept, then Decline before the 3 s start: nothing has started, so no reload, and the waiting
   * start must be cancelled (consent.ts cancelTrackers). If it were not, Meta would start on this
   * very page after the visitor said no. A first-time Decline cannot show this: it starts nothing.
   */
  test('Accept then Decline inside the 3 s start: Meta never starts on this page', async ({
    page,
  }) => {
    const seen = await watchTrackers(page)
    await openLiveGarment(page)
    // A marker on THIS document: a reload (Meta started, so Decline reloads) would wipe it and
    // pass with the fault in place on a slow machine, so the marker must survive.
    await page.evaluate(() => {
      ;(window as unknown as { samePage: boolean }).samePage = true
    })
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await page.locator('.footer-legal').getByRole('link', { name: 'Cookies' }).click()
    await banner(page).getByRole('button', { name: 'Decline' }).click()
    await page.waitForTimeout(5_000)
    expect(
      await page.evaluate(() => (window as unknown as { samePage?: boolean }).samePage),
      'the page reloaded: the three clicks took longer than the 3 s start, so this run proves nothing',
    ).toBe(true)
    expect(await page.evaluate(() => typeof (window as { fbq?: unknown }).fbq)).toBe('undefined')
    expect(seen.filter((entry) => entry.includes('facebook'))).toEqual([])
  })

  test("the shipped policy admits Meta's script and its image requests, and the page's own files", async ({
    page,
    context,
  }) => {
    await context.addInitScript(() => {
      const blocked: string[] = []
      ;(window as unknown as { blockedByPolicy: string[] }).blockedByPolicy = blocked
      document.addEventListener('securitypolicyviolation', (event) => {
        blocked.push(event.blockedURI)
      })
    })
    const seen = await watchTrackers(page)
    await openLiveGarment(page)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect.poll(() => seen, { timeout: 15_000 }).toContain(META_SCRIPT)
    await page.evaluate(() => {
      const image = new Image()
      image.src = 'https://www.facebook.com/tr/?id=0&ev=PolicyCheck&noscript=1'
    })
    await expect.poll(() => seen).toContain('www.facebook.com/tr/')
    await page.waitForLoadState('networkidle')
    const blocked = await page.evaluate(
      () => (window as unknown as { blockedByPolicy: string[] }).blockedByPolicy,
    )
    // Meta, the trackers, and the local files rewritten to the live address: none refused.
    expect(
      blocked.filter((uri) =>
        /facebook|google|apollo|aplo-evnt|ahrefs|\/rw\/|wear-run\.com|localhost/.test(uri),
      ),
      'the policy blocked something on the live-site garment page',
    ).toEqual([])
  })

  /**
   * The address loses its `utm_…` at the first colour tap (router.ts setColourwayUrl), so the campaign
   * lives in page memory from main.tsx's `noteLanding` until Accept. Without that call the record
   * below names the second colour and no campaign (review, 22 Dec 2026).
   */
  test('a campaign survives a colour tap made before Accept, and nothing is stored until then', async ({
    page,
  }) => {
    await watchTrackers(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openAsLiveSite(page, '/n001/wine?utm_source=chatgpt.com&utm_medium=referral')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.locator('.colourway-tab[aria-selected="false"]').first().click()
    await expect.poll(() => new URL(page.url()).search).toBe('')
    const record = () => page.evaluate(() => sessionStorage.getItem('run-attribution'))
    expect(await record(), 'stored before the question was answered').toBeNull()

    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect.poll(record).not.toBeNull()
    expect(JSON.parse((await record()) ?? '{}')).toMatchObject({
      landingPage: '/n001/wine',
      utm_source: 'chatgpt.com',
      utm_medium: 'referral',
    })
  })

  test('pagehide after garment engagement intercepts garment_3d_engaged beacon in memory without network egress', async ({
    page,
  }) => {
    const seen = await watchTrackers(page)
    await openLiveGarment(page)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect.poll(() => seen, { timeout: 15_000 }).toContain(META_SCRIPT)

    // Selecting another colourway immediately queues `garment_3d_engaged` with `beacon: true`.
    await page.locator('.colourway-tab[aria-selected="false"]').first().click()
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))

    const beacons = (await capturedBeacons(page)).filter((entry) => entry.url === '/rw/capture/')
    expect(beacons.map((entry) => entry.transport)).toContain('beacon')
    const events = beacons
      .map((entry) => (entry.body ? (JSON.parse(entry.body) as { event?: string }).event : null))
      .filter(Boolean)
    expect(events).toContain('garment_3d_engaged')
    expect(seen.filter((entry) => entry.startsWith('/rw/capture'))).toEqual([])
    assertNothingReal(seen)
  })
})

/*
 * GLOBAL PRIVACY CONTROL (owner decision, 9 Dec 2026). A browser sending it, with no stored answer,
 * is treated as having declined: no question, no tracker, nothing written (consent.ts
 * `effectiveConsent`). A stored Accept still wins and can still be withdrawn (`questionAvailable`).
 *
 * The signal is set the way the spec defines it, `navigator.globalPrivacyControl === true`, because
 * that is all the site reads: the question is drawn in the browser, so the `Sec-GPC: 1` header a real
 * GPC browser also sends never reaches a decision. (It is not added here: an extra request header
 * makes some engines send a CORS preflight the real browser would not.)
 *
 * ⚠️ EACH CLAIM IS PROVEN BOTH WAYS. The same tracker watcher that stays silent under GPC must hear
 * all four trackers under GPC with a stored Accept, or its silence proves nothing; the question that
 * stays away under GPC must show for the same browser without it.
 */
const asGpc = `Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', {
  get: () => true,
  configurable: true,
})`

test.describe('Global Privacy Control on a garment page', () => {
  test('GPC, no answer: no question, no tracker, nothing stored; without GPC the same visit is asked', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await context.addInitScript(asGpc)
    const seen = await watchTrackers(page)
    await openGarment(page)
    expect(
      await page.evaluate(
        () => (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl,
      ),
    ).toBe(true)
    await page.waitForLoadState('networkidle')
    // Past the 3 s start and its quiet moments, had anything been started.
    await page.waitForTimeout(4_000)
    await expect(banner(page)).toHaveCount(0)
    expect(seen, 'a tracker ran for a GPC browser').toEqual([])
    const kept = await keys(page)
    expect(kept.local).toEqual({})
    expect(kept.cookie).toBe('')
    expect((await context.cookies()).map((cookie) => cookie.name)).toEqual([])

    // Negative control, same page, same watcher: without the signal the question is asked.
    const plain = await context.browser()?.newContext({ baseURL: test.info().project.use.baseURL })
    if (!plain) throw new Error('no browser to open a second context')
    await plain.addInitScript(asAHuman)
    const other = await plain.newPage()
    await watchTrackers(other)
    await openGarment(other)
    await expect(banner(other)).toBeVisible()
    await plain.close()
  })

  test("GPC, no answer: the footer's Cookies link goes to the privacy notice instead of a question", async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await context.addInitScript(asGpc)
    await watchTrackers(page)
    // The privacy notice is the website's page (wear-run.com): answered here, never fetched.
    await page.route(
      (url) => url.pathname === '/privacy',
      (route) =>
        route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: '<p id="cookies">notice</p>',
        }),
    )
    await openGarment(page)
    await page.waitForLoadState('networkidle')
    const link = page.locator('.footer-legal').getByRole('link', { name: 'Cookies' })
    await link.click()
    await page.waitForURL('**/privacy#cookies')
    await expect(banner(page)).toHaveCount(0)
  })

  test('GPC with an earlier Accept: the four trackers run, the question still opens, and Decline ends them', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await context.addInitScript(asGpc)
    // An Accept from an earlier visit, kept unless something has since replaced it.
    await context.addInitScript(() => {
      if (localStorage.getItem('run-consent') === null)
        localStorage.setItem('run-consent', 'accepted')
    })
    const seen = await watchTrackers(page)
    await openGarment(page)
    await expect(banner(page)).toHaveCount(0)
    // The control for every "nothing loads" above: this watcher hears trackers in a GPC browser.
    await expect.poll(() => seen, { timeout: 15_000 }).toContain(GA_SCRIPT)
    await expect.poll(() => seen).toContain(APOLLO_SCRIPT)
    await expect.poll(() => seen).toContain(POSTHOG_SCRIPT)
    await expect.poll(() => seen).toContain(AHREFS_SCRIPT)

    // Withdrawing stays as easy as giving: the footer link opens the question.
    await page.locator('.footer-legal').getByRole('link', { name: 'Cookies' }).click()
    await expect(banner(page)).toBeVisible()
    await Promise.all([
      page.waitForEvent('load'),
      banner(page).getByRole('button', { name: 'Decline' }).click(),
    ])
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    seen.length = 0
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(4_000)
    expect(seen, 'a tracker ran after Decline').toEqual([])
    expect((await keys(page)).local).toEqual({ 'run-consent': 'declined' })
    await expect(banner(page)).toHaveCount(0)
  })

  test('GPC, no answer: what trackers stored on an earlier visit is removed on load', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await context.addInitScript(asGpc)
    await watchTrackers(page)
    await openGarment(page)
    await page.evaluate(() => {
      localStorage.setItem('apolloAnonId', 'planted-by-the-test')
      // biome-ignore lint/suspicious/noDocumentCookie: planting what an earlier Accept left behind
      document.cookie = '_ga=GA1.1.planted-by-the-test; path=/; max-age=3600'
    })
    const gaCookies = async () =>
      (await context.cookies())
        .map((cookie) => cookie.name)
        .filter((name) => name.startsWith('_ga'))
    await expect.poll(gaCookies, 'the plant did not land').toEqual(['_ga'])
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect.poll(gaCookies, 'a Google cookie outlived GPC').toEqual([])
    await expect.poll(async () => (await keys(page)).local).toEqual({})
  })
})

test.describe('as the live site: Global Privacy Control and the Meta Pixel on a garment page', () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await context.addInitScript(asAHuman)
    await serveAsLiveSite(context, baseURL ?? 'http://localhost:4173')
  })

  /*
   * The required check (task of 9 Dec 2026): on the live address, where Meta would start, a GPC
   * browser fetches NONE of the tracker hosts. The second test is its control: the same live page,
   * the same watcher, with a stored Accept, does fetch Meta's script, so the silence is real.
   */
  test('GPC: none of the tracker hosts is fetched, Meta included, and no question shows', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asGpc)
    const seen = await watchTrackers(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openAsLiveSite(page, '/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(5_000)
    await expect(banner(page)).toHaveCount(0)
    expect(seen, 'a GPC browser fetched a tracker host').toEqual([])
    expect(await page.evaluate(() => typeof (window as { fbq?: unknown }).fbq)).toBe('undefined')
    expect(await context.cookies('https://wear-run.com')).toEqual([])
  })

  test('control: the same live page with GPC and a stored Accept does load Meta', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asGpc)
    await context.addInitScript(() => localStorage.setItem('run-consent', 'accepted'))
    const seen = await watchTrackers(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openAsLiveSite(page, '/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect.poll(() => seen, { timeout: 15_000 }).toContain(META_SCRIPT)
    await page.waitForLoadState('networkidle')
    assertNothingReal(seen)
  })
})

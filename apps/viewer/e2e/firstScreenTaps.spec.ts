import { viewerApiPath } from '@run-apparel/shared'
import { expect, type Page, test } from '@playwright/test'
import { firstScreenMarkup } from '../worker/firstScreen'
import { personHeadMarkup } from '../worker/personPayload'

/**
 * A tap on the first screen's WhatsApp button, made before the app's code has arrived, reaches
 * PostHog as the same `contact_click` a tap on the app's button sends, once the app arrives, and
 * ONLY for a visitor who had already accepted (owner, 18 Dec 2026: "Yes, count them"). #926 shipped
 * the first screen with "a tap on the first screen's buttons before the app arrives is not
 * counted": nothing on the page listened until the app ran.
 *
 * Served as `firstScreen.spec.ts` serves it: the Worker's own markup, the app's code held back.
 * PostHog's script is answered locally with a stand-in whose `capture` writes to `window.__posthog`,
 * so what PostHog would receive is read without a request ever leaving the machine. The tap is kept
 * on the page as `contactClicks.spec.ts` keeps it (a bubble-phase `preventDefault`; the counting
 * listeners run in the capture phase before it).
 */

const PAGE = '/n001/wine'
const ROUTE = { productSlug: 'n001', colourSlug: 'wine' }
/** Past PostHog's start: a lead tap boots the trackers at once, then one per idle moment. */
const COUNTED_WITHIN_MS = 15_000

test.use({ serviceWorkers: 'block' })

const asAHuman = `Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true })`
const keepContactTapsOnPage = `document.addEventListener('click', (event) => {
  const link = event.target && event.target.closest && event.target.closest('a[href]')
  if (link && /^(https:\\/\\/wa\\.me\\/|mailto:)/i.test(link.getAttribute('href') || '')) event.preventDefault()
})`
const withStoredConsent = (value: 'accepted' | 'declined') =>
  `localStorage.setItem('run-consent', ${JSON.stringify(value)})`
const withGpc = `Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true, configurable: true })`
const POSTHOG_STAND_IN = `window.posthog.capture = function (name, props) {
  (window.__posthog = window.__posthog || []).push([name, props])
}`

/** Opens the garment with its first screen and the app's code held until `release()`. */
async function openFirstScreen(page: Page, scripts: string[]) {
  for (const script of [asAHuman, keepContactTapsOnPage, ...scripts]) {
    await page.addInitScript(script)
  }
  // Every tracker: PostHog through the site's own `/rw`, the rest on their own hosts.
  await page.route(
    (url) => url.pathname.startsWith('/rw/') || !['localhost', '127.0.0.1'].includes(url.hostname),
    (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body:
          new URL(route.request().url()).pathname === '/rw/static/array.js' ? POSTHOG_STAND_IN : '',
      }),
  )
  const payload = await (await page.request.get(viewerApiPath('n001', 'wine'))).json()
  const firstScreen = firstScreenMarkup(payload, 'en')
  await page.route(`**${PAGE}`, async (route) => {
    const res = await route.fetch()
    const html = (await res.text())
      .replace('</head>', `${personHeadMarkup(payload, ROUTE)}</head>`)
      .replace(
        /<div id="root">[\s\S]*?<\/div>(\s*(?:<!--|<script|<\/body>))/,
        `<div id="root">${firstScreen}</div>$1`,
      )
    const headers = { ...res.headers() }
    delete headers.link
    await route.fulfill({ response: res, body: html, headers })
  })
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(/\/assets\/.+\.js$/, async (route) => {
    await held
    await route.continue()
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(PAGE, { waitUntil: 'commit' })
  await expect(page.locator('[data-first-screen]')).toHaveCount(1)
  return {
    release,
    /** The app has replaced the first screen. */
    arrived: () => expect(page.locator('[data-first-screen]')).toHaveCount(0, { timeout: 15_000 }),
  }
}

/** The WhatsApp button a visitor sees: beside the garment on a computer, in the bar on a phone. */
const visibleWhatsApp = (page: Page) => page.locator('a[href^="https://wa.me/"]:visible').first()

/** Every `contact_click` PostHog's stand-in received. */
const posthogContactClicks = (page: Page) =>
  page.evaluate(() =>
    ((window as unknown as { __posthog?: [string, Record<string, string>][] }).__posthog ?? [])
      .filter(([name]) => name === 'contact_click')
      .map(([, props]) => props),
  )

/** Anything waiting to go to a tracker: Google's queue, PostHog's queue, the wait's queue. */
const anythingQueued = (page: Page) =>
  page.evaluate(() => {
    const win = window as unknown as {
      dataLayer?: unknown[]
      runPostHogQueue?: unknown[]
      runTrackersPending?: unknown[]
      __posthog?: unknown[]
    }
    return (
      (win.dataLayer?.length ?? 0) +
      (win.runPostHogQueue?.length ?? 0) +
      (win.runTrackersPending?.length ?? 0) +
      (win.__posthog?.length ?? 0)
    )
  })

test.describe('a tap on the first screen before the app arrives', () => {
  test('ACCEPTED: counted once in PostHog as contact_click when the app arrives', async ({
    page,
  }) => {
    const { release, arrived } = await openFirstScreen(page, [withStoredConsent('accepted')])
    await visibleWhatsApp(page).click()
    release()
    await arrived()

    await expect
      .poll(() => posthogContactClicks(page), { timeout: COUNTED_WITHIN_MS })
      .toHaveLength(1)
    const [sent] = await posthogContactClicks(page)
    expect(sent?.method).toBe('whatsapp')
    expect(['garment-top', 'garment-bar']).toContain(sent?.place)
    // No number, address or page in it: the same two fields the app's own tap sends.
    expect(Object.keys(sent ?? {}).sort()).toEqual(['method', 'place'])

    // A tap on the app's own button afterwards is one more, not two: no double count.
    await visibleWhatsApp(page).click()
    await expect
      .poll(() => posthogContactClicks(page), { timeout: COUNTED_WITHIN_MS })
      .toHaveLength(2)
    await page.waitForTimeout(1_000)
    expect(await posthogContactClicks(page)).toHaveLength(2)
  })

  for (const [label, scripts] of [
    ['NOT ANSWERED', []],
    ['DECLINED', [withStoredConsent('declined')]],
    ['GPC WITHOUT ACCEPT', [withGpc]],
  ] as const) {
    test(`${label}: nothing is queued or sent`, async ({ page }) => {
      const { release, arrived } = await openFirstScreen(page, [...scripts])
      await visibleWhatsApp(page).click()
      // Read before the app arrives, because the app empties the list when it takes it.
      expect(
        await page.evaluate(
          () => (window as unknown as { runEarlyTaps?: unknown[] }).runEarlyTaps?.length,
        ),
        'the first screen kept a tap from a visitor who had not accepted',
      ).toBe(0)
      release()
      await arrived()
      // Long enough for an accepted visitor's tap to have reached PostHog (the test above).
      await page.waitForTimeout(5_000)
      expect(await anythingQueued(page)).toBe(0)
    })
  }
})

import { expect, type Page, test } from '@playwright/test'

/**
 * A tap on the footer's WhatsApp or email link on a garment page reaches Google Analytics as
 * `contact_click` with the method and nothing else, but ONLY after the visitor pressed Accept
 * (`packages/shared/src/contactClicks.ts`; `apps/cms/e2e/contactClicks.spec.ts` proves the
 * website's half).
 *
 * Unlike the website's spec this one goes through the REAL question: the gate is lifted as
 * `consent.spec.ts` does (under automation the banner is absent), the trackers' hosts are
 * answered locally with an empty script so a run is never a visit in the owner's reports, and
 * service workers are blocked or WebKit would bypass those stand-ins.
 *
 * ⚠️ A TAP MUST NOT LEAVE THE PAGE. The page's own bubble-phase handler cancels the click for
 * a contact link only; the counting listener runs first, in the capture phase, so the count is
 * intact and the test stays on the garment.
 */

const TRACKER_HOSTS = [
  'www.googletagmanager.com',
  'assets.apollo.io',
  'aplo-evnt.com',
  'www.google-analytics.com',
  'region1.google-analytics.com',
]
// PostHog goes through the site's own `/rw` since 26 Nov 2026 (consent.ts POSTHOG_PROXY_PATH).
const isTracker = (url: URL) => TRACKER_HOSTS.includes(url.host) || url.pathname.startsWith('/rw/')

const asAHuman = `Object.defineProperty(Navigator.prototype, 'webdriver', {
  get: () => false,
  configurable: true,
})`

const keepContactTapsOnPage = `document.addEventListener('click', (event) => {
  const link = event.target && event.target.closest && event.target.closest('a[href]')
  const href = link ? link.getAttribute('href') : ''
  if (/^(https:\\/\\/wa\\.me\\/|tel:|mailto:)/i.test(href)) event.preventDefault()
})`

test.use({ serviceWorkers: 'block' })

const banner = (page: Page) => page.getByRole('region', { name: 'Cookie choice' })

async function openGarment(page: Page) {
  await page.route(isTracker, (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
  )
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/n001/wine')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  // The same focus hand-off wait as consent.spec.ts: a tap before it can be lost to it.
  await page.waitForFunction(() => document.activeElement?.id === 'viewer-top')
}

/** Every `contact_click` in Google's queue, as its parameters. */
const contactEvents = (page: Page) =>
  page.evaluate(() =>
    ((window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [])
      .map((entry) => Array.from(entry))
      .filter((args) => args[0] === 'event' && args[1] === 'contact_click')
      .map((args) => args[2]),
  )

const whatsapp = (page: Page) => page.locator('footer a[href^="https://wa.me/"]').first()
const email = (page: Page) => page.locator('footer a[href^="mailto:"]').first()

test.describe('a tap on a contact link on a garment page', () => {
  test('ACCEPT: one "contact_click" per tap, carrying only the method', async ({
    page,
    context,
  }) => {
    await context.addInitScript(asAHuman)
    await context.addInitScript(keepContactTapsOnPage)
    await openGarment(page)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect(banner(page)).toHaveCount(0)

    await whatsapp(page).click()
    await email(page).click()

    // Polled: a queued lead event now boots trackers immediately after Accept without waiting for
    // TRACKERS_DELAY_MS, and sends both taps once Google starts on the next idle slice.
    await expect
      .poll(() => contactEvents(page), { timeout: 10_000 })
      .toEqual([
        { method: 'whatsapp', place: 'footer' },
        { method: 'email', place: 'footer' },
      ])
    expect(JSON.stringify(await contactEvents(page))).not.toMatch(/\d{8}|@|wear-run/)
  })

  test('DECLINE: a tap queues nothing', async ({ page, context }) => {
    await context.addInitScript(asAHuman)
    await context.addInitScript(keepContactTapsOnPage)
    await openGarment(page)
    await banner(page).getByRole('button', { name: 'Decline' }).click()
    await expect(banner(page)).toHaveCount(0)

    await whatsapp(page).click()
    await email(page).click()

    expect(await contactEvents(page)).toEqual([])
  })

  test('NOT ANSWERED: a tap queues nothing', async ({ page, context }) => {
    await context.addInitScript(asAHuman)
    await context.addInitScript(keepContactTapsOnPage)
    await openGarment(page)
    await expect(banner(page)).toBeVisible()

    // The open question is fixed to the foot of the screen and may cover the footer's links, so
    // the tap is sent to the link itself rather than to the pixels where it lies.
    await whatsapp(page).evaluate((link) => (link as HTMLAnchorElement).click())
    await email(page).evaluate((link) => (link as HTMLAnchorElement).click())

    expect(await contactEvents(page)).toEqual([])
  })
})

const CONSENT_KEY = 'run-consent'

const withStoredConsent = (value: 'accepted' | 'declined') =>
  `localStorage.setItem(${JSON.stringify(CONSENT_KEY)}, ${JSON.stringify(value)})`

const withGpc = `Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', {
  get: () => true,
  configurable: true,
})`

const trackersBooted = (page: Page) =>
  page.evaluate(() => {
    const win = window as unknown as {
      runTrackersStarted?: boolean
      runTrackersPending?: unknown
    }
    return Boolean(win.runTrackersStarted || win.runTrackersPending)
  })

const errorEmail = (page: Page) =>
  page.locator('[data-contact-place="garment-error"] a[href^="mailto:"]').first()
const errorWhatsapp = (page: Page) =>
  page.locator('[data-contact-place="garment-error"] a[href^="https://wa.me/"]').first()

async function openErrorState(page: Page, kind: 'unavailable' | 'unreachable') {
  await page.route(isTracker, (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
  )
  await page.emulateMedia({ reducedMotion: 'reduce' })
  if (kind === 'unreachable') {
    await page.route('**/api/public/viewer/**', (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"boom"}' }),
    )
    await page.goto('/n001/wine')
    await expect(page.getByText('[ TEMPORARILY UNAVAILABLE ]')).toBeVisible({ timeout: 10_000 })
  } else {
    await page.goto('/zzz9/none')
    await expect(page.getByText('[ REFERENCE UNAVAILABLE ]')).toBeVisible()
  }
}

test.describe('a tap on a contact link on a viewer error state', () => {
  for (const kind of ['unavailable', 'unreachable'] as const) {
    test(`ACCEPTED (${kind}): boots on tap and records garment-error without showing the banner`, async ({
      page,
      context,
    }) => {
      await context.addInitScript(asAHuman)
      await context.addInitScript(keepContactTapsOnPage)
      await context.addInitScript(withStoredConsent('accepted'))

      await openErrorState(page, kind)
      await expect(banner(page)).toHaveCount(0)
      expect(await trackersBooted(page)).toBe(false)

      await errorEmail(page).click()
      await errorWhatsapp(page).click()

      await expect
        .poll(() => contactEvents(page), { timeout: 10_000 })
        .toEqual([
          { method: 'email', place: 'garment-error' },
          { method: 'whatsapp', place: 'garment-error' },
        ])
      expect(JSON.stringify(await contactEvents(page))).not.toMatch(/\d{8}|@|wear-run/)
    })
  }

  for (const [label, script] of [
    ['NOT ANSWERED', null],
    ['DECLINED', withStoredConsent('declined')],
    ['GPC WITHOUT ACCEPT', withGpc],
  ] as const) {
    test(`${label} (unavailable): starts no trackers and queues nothing`, async ({
      page,
      context,
    }) => {
      await context.addInitScript(asAHuman)
      await context.addInitScript(keepContactTapsOnPage)
      if (script) await context.addInitScript(script)

      await openErrorState(page, 'unavailable')
      await expect(banner(page)).toHaveCount(0)

      await errorEmail(page).click()
      await errorWhatsapp(page).click()

      expect(await trackersBooted(page)).toBe(false)
      expect(await contactEvents(page)).toEqual([])
    })
  }
})

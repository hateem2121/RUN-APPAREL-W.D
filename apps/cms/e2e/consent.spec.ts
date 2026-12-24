import { FAMILY_PAGE_SOURCES, GUIDE_PAGE_SOURCES } from '../publicViewerHeaders.mjs'
import {
  capturedBeacons,
  META_HOSTS,
  META_SCRIPT,
  metaCalls,
  openAsLiveSite,
  serveAsLiveSite,
} from '../../viewer/e2e/asLiveSite'
import { afterCurtain } from './curtain'
import { scriptsHaveRun } from './pageReady'
import { expect, type Page, test } from './offlineMedia'

/**
 * The cookie choice, in a real browser (2026-09-30).
 *
 * The privacy page now promises: "Nothing is stored on your device, and no tracker runs,
 * unless you choose it." Until this day the promise was "no cookies at all" and
 * `headers.spec.ts` (FA-O-13) held the site to it. That test still runs and still passes,
 * because the question is absent under automation; THIS file lifts that gate and checks the
 * three states a real visitor can be in: not answered, declined, accepted.
 *
 * ⚠️ THE TRACKER HOSTS ARE ANSWERED LOCALLY. Every request to Google, Apollo or PostHog is fulfilled
 * here with an empty script, so a test run never appears as a visit in the owner's real
 * reports and never depends on either company being up. The request is still MADE, which
 * is what the assertions read: we supply the response, never suppress the request.
 */

const TRACKER_HOSTS = [
  'www.googletagmanager.com',
  'assets.apollo.io',
  'aplo-evnt.com',
  'www.google-analytics.com',
  'region1.google-analytics.com',
  'analytics.ahrefs.com',
  // The Meta Pixel (owner, 2026-12-09): it starts only on wear-run.com, so only the live-site
  // tests below ever ask for these.
  ...META_HOSTS,
]
/*
 * PostHog is reached through the site's own `/rw` since 26 Nov 2026 (consent.ts
 * POSTHOG_PROXY_PATH): answered here like the hosts above, and recorded by path (it is the
 * site's own address, so `outside` would otherwise never see it).
 */
const POSTHOG_PROXY = '/rw/'
const POSTHOG_SCRIPT = '/rw/static/array.js'
const GA_SCRIPT = 'www.googletagmanager.com/gtag/js'
const APOLLO_SCRIPT = 'assets.apollo.io/micro/website-tracker/tracker.iife.js'
const AHREFS_SCRIPT = 'analytics.ahrefs.com/analytics.js'

/** Playwright sets navigator.webdriver; the question honours it, as the cursor does. */
const liftAutomationGate = (context: ReturnType<Page['context']>) =>
  context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false })
  })

/** Answer the trackers locally and record every request that leaves the site. */
async function watch(page: Page, { live = false } = {}) {
  const origin = new URL(test.info().project.use.baseURL ?? 'http://localhost:4174')
  const firstParty = [origin.host, 'media.wear-run.com', 'media.wear-run.help']
  // As the live site the page's own address is wear-run.com (answered locally, asLiveSite.ts).
  // Only then: anywhere else a request to the real site must stay visible as "outside".
  if (live) firstParty.push('wear-run.com')
  const outside: string[] = []
  await page.route(
    (url) => TRACKER_HOSTS.includes(url.host) || url.pathname.startsWith(POSTHOG_PROXY),
    (route) => route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
  )
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol === 'data:' || url.protocol === 'blob:') return
    if (url.pathname.startsWith(POSTHOG_PROXY)) {
      outside.push(url.pathname)
      return
    }
    if (firstParty.includes(url.host)) return
    outside.push(`${url.host}${url.pathname}`)
  })
  return outside
}

const stored = (page: Page) =>
  page.evaluate(() => ({
    local: Object.fromEntries(Object.entries(localStorage)),
    session: Object.keys(sessionStorage),
  }))

const banner = (page: Page) => page.getByRole('region', { name: 'Cookie choice' })

/** Marks this document; `expectSamePage` fails if a reload replaced it (the check would prove nothing). */
const markSamePage = (page: Page) =>
  page.evaluate(() => {
    ;(window as unknown as { samePage: boolean }).samePage = true
  })
const expectSamePage = async (page: Page) =>
  expect(
    await page.evaluate(() => (window as unknown as { samePage?: boolean }).samePage),
    'the page reloaded, so the form was refilled by the reload, not by its listener',
  ).toBe(true)

/** The rendered lines of the card's sentence, its link included, counted from Range rects. */
const sentenceLines = (page: Page) =>
  page.evaluate(() => {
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

/**
 * WebKit leaves links and buttons out of Tab by preference, as macOS Safari does; Option-Tab
 * walks the order every other engine walks with Tab (`apps/viewer/e2e/a11y.spec.ts`).
 */
const tabKey = (browserName: string) => (browserName === 'webkit' ? 'Alt+Tab' : 'Tab')

test.describe('the cookie choice', () => {
  test('under automation the question is absent, so every other suite sees the bare page', async ({
    page,
  }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    await expect(banner(page)).toHaveCount(0)
  })

  test('NOT ANSWERED: the question shows, and nothing is stored or contacted', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    const outside = await watch(page)
    const pages = [
      '/',
      '/products',
      '/contact',
      '/privacy',
      '/terms',
      ...FAMILY_PAGE_SOURCES,
      ...GUIDE_PAGE_SOURCES,
    ]
    /*
     * ⚠️ ONE VISIT, EVERY PAGE, SO THE TIME GROWS WITH THE SITE (6 Nov 2026). The default 30 s held
     * 26 pages; with the buyer library's 15 guides (41 pages) CI's Firefox and WebKit ran out of time
     * on the 30th, on retry as well (PR #331). It stays one test because "nothing is stored" is a
     * claim about the whole visit; the budget is per page instead (about 1.2 s each in CI).
     */
    test.setTimeout(10_000 + pages.length * 2_500)
    for (const path of pages) {
      await page.goto(path)
      await expect(banner(page), `no question on ${path}`).toBeVisible()
      await page.waitForLoadState('networkidle')
    }
    expect(outside, 'a tracker ran before the visitor chose').toEqual([])
    expect(await context.cookies(), 'a cookie was set before the visitor chose').toEqual([])
    const kept = await stored(page)
    expect(kept.local).toEqual({})
    expect(kept.session).toEqual([])
  })

  test('DECLINE: the question goes, one word is kept, and no tracker ever loads', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    const outside = await watch(page)
    await page.goto('/')
    await afterCurtain(page)
    await banner(page).getByRole('button', { name: 'Decline' }).click()
    await expect(banner(page)).toHaveCount(0)
    expect((await stored(page)).local).toEqual({ 'run-consent': 'declined' })

    // Remembered: another page, and a reload, ask nothing and load nothing.
    await page.goto('/products')
    await page.waitForLoadState('networkidle')
    await expect(banner(page)).toHaveCount(0)
    await page.reload()
    await page.waitForLoadState('networkidle')
    expect(outside, 'a tracker ran after Decline').toEqual([])
    expect(await context.cookies()).toEqual([])
  })

  test('ACCEPT: all four trackers load, the choice is kept, and the next page starts them again', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    const outside = await watch(page)
    await page.goto('/')
    await afterCurtain(page)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect(banner(page)).toHaveCount(0)
    await expect.poll(() => outside).toContain(GA_SCRIPT)
    await expect.poll(() => outside).toContain(APOLLO_SCRIPT)
    await expect.poll(() => outside).toContain(POSTHOG_SCRIPT)
    await expect.poll(() => outside).toContain(AHREFS_SCRIPT)
    expect((await stored(page)).local['run-consent']).toBe('accepted')

    // Google's queue carries consent BEFORE config, with every advertising use denied.
    const queue = await page.evaluate(() =>
      ((window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer ?? []).map((entry) =>
        Array.from(entry),
      ),
    )
    const names = queue.map((entry) => entry[0])
    expect(names.indexOf('consent')).toBeGreaterThanOrEqual(0)
    expect(names.indexOf('consent')).toBeLessThan(names.indexOf('config'))
    expect(queue.find((entry) => entry[0] === 'consent')?.[2]).toMatchObject({
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    })

    /*
     * PostHog's queue, as this page built it. This is not the real site, so it must be opted
     * out from the start and never record: the browser-side half of `posthogConfig`'s host
     * rule. (The stand-in script is empty, so the queue is still the page's own.)
     */
    const posthog = await page.evaluate(
      () =>
        (window as unknown as { posthog?: { _i?: [string, Record<string, unknown>, string][] } })
          .posthog?._i?.[0],
    )
    expect(posthog?.[2]).toBe('posthog')
    expect(posthog?.[1]).toMatchObject({
      api_host: '/rw',
      opt_out_capturing_by_default: true,
      disable_session_recording: true,
      session_recording: { maskAllInputs: true, recordHeaders: false, recordBody: false },
      // PRIV-01: the page itself carries the pins, so a PostHog dashboard switch cannot add
      // the console or network requests to a recording (consent.ts, posthogConfig).
      enable_recording_console_log: false,
      capture_performance: { network_timing: false, web_vitals: true },
    })

    outside.length = 0
    await page.goto('/contact')
    await expect(banner(page)).toHaveCount(0)
    await expect.poll(() => outside).toContain(GA_SCRIPT)
    await expect.poll(() => outside).toContain(APOLLO_SCRIPT)
    await expect.poll(() => outside).toContain(POSTHOG_SCRIPT)
    await expect.poll(() => outside).toContain(AHREFS_SCRIPT)
  })

  test('the inquiry form carries the visitor’s source only after Accept, and loses it on Decline', async ({
    page,
    context,
  }) => {
    // Owner, 19 Dec 2026: the inquiry-source note waits for Accept, and an answer given on the
    // contact page itself refills the form's hidden fields (an Accept brings the source in, a
    // Decline empties them before they could be sent).
    await liftAutomationGate(context)
    await page.clock.install()
    await watch(page)
    await page.goto('/contact?utm_source=check')
    await afterCurtain(page)
    const utm = page.locator('input[type="hidden"][name="utmSource"]').first()
    const landing = page.locator('input[type="hidden"][name="landingPage"]').first()
    await expect(utm).toHaveValue('')
    await expect(landing).toHaveValue('')
    expect(
      await page.evaluate(
        () =>
          sessionStorage.getItem('run-attribution') ?? sessionStorage.getItem('run:attribution'),
      ),
    ).toBeNull()
    // The clock stops before Accept, so the trackers (3 s later) never start and a Decline cannot
    // reload the page: the fields must empty in place. The marker proves no reload happened.
    await markSamePage(page)
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 60_000)

    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect(utm).toHaveValue('check')
    await expect(landing).toHaveValue('/contact')
    expect(await page.evaluate(() => sessionStorage.getItem('run-attribution'))).not.toBeNull()

    await page.locator('.footer-legal').getByRole('link', { name: 'Cookies' }).click()
    await banner(page).getByRole('button', { name: 'Decline' }).click()
    await expect(utm).toHaveValue('')
    expect(
      await page.evaluate(
        () =>
          sessionStorage.getItem('run-attribution') ?? sessionStorage.getItem('run:attribution'),
      ),
    ).toBeNull()
    await expectSamePage(page)
  })

  test('viewer-to-CMS handoff reads run-attribution on /contact after Accept', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await watch(page)
    await page.goto('/')
    await afterCurtain(page)
    await page.evaluate(() => {
      localStorage.setItem('run-consent', 'accepted')
      sessionStorage.setItem(
        'run-attribution',
        JSON.stringify({
          landingPage: '/products/rxps/wine',
          $referrer: 'https://chatgpt.com/c/thread-1',
          $referring_domain: 'chatgpt.com',
          $initial_referring_domain: 'chatgpt.com',
          utm_source: 'chatgpt.com',
        }),
      )
    })
    await page.goto('/contact')
    await afterCurtain(page)
    await expect(page.locator('input[type="hidden"][name="landingPage"]').first()).toHaveValue(
      '/products/rxps/wine',
    )
    await expect(page.locator('input[type="hidden"][name="referrerDomain"]').first()).toHaveValue(
      'chatgpt.com',
    )
    await expect(page.locator('input[type="hidden"][name="utmSource"]').first()).toHaveValue(
      'chatgpt.com',
    )
  })

  test('the inquiry names the page before the contact page, only after Accept', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await watch(page)
    const source = page.locator('input[type="hidden"][name="sourcePage"]').first()
    await page.goto('/')
    await afterCurtain(page)
    // Reached by a tap inside the site; a full page load, as from a garment page, is tested further down.
    await page.goto('/guides/aql-inspection')
    await scriptsHaveRun(page)
    await afterCurtain(page)
    await markSamePage(page)
    await page.locator('a[href^="/contact"]:visible').first().click()
    await page.waitForURL(/\/contact/)
    await expectSamePage(page)
    await expect(source).toHaveValue('/contact')

    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect(source).toHaveValue('/guides/aql-inspection')

    await page.locator('.footer-legal').getByRole('link', { name: 'Cookies' }).click()
    await banner(page).getByRole('button', { name: 'Decline' }).click()
    await expect(source).toHaveValue('/contact')
  })

  test('a visitor who accepted earlier carries the page before from the moment the form opens', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await watch(page)
    await page.goto('/')
    await page.evaluate(() => localStorage.setItem('run-consent', 'accepted'))
    await page.goto('/guides/aql-inspection')
    await scriptsHaveRun(page)
    await afterCurtain(page)
    await page.locator('a[href^="/contact"]:visible').first().click()
    await page.waitForURL(/\/contact/)
    await expect(page.locator('input[type="hidden"][name="sourcePage"]').first()).toHaveValue(
      '/guides/aql-inspection',
    )
  })

  test('delayed consent after CMS SPA navigation preserves landing UTMs without pre-consent storage', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await watch(page)
    await page.goto('/?utm_source=chatgpt.com&utm_medium=ai')
    await afterCurtain(page)
    expect(
      await page.evaluate(
        () =>
          sessionStorage.getItem('run-attribution') ?? sessionStorage.getItem('run:attribution'),
      ),
    ).toBeNull()

    // Client-side navigation to /contact before Accept (marker proves no full document reload).
    await markSamePage(page)
    await page.locator('a[href="/contact"]:visible').first().click()
    await page.waitForURL(/\/contact$/)
    await expectSamePage(page)
    const utm = page.locator('input[type="hidden"][name="utmSource"]').first()
    const landing = page.locator('input[type="hidden"][name="landingPage"]').first()
    await expect(utm).toHaveValue('')
    await expect(landing).toHaveValue('')
    expect(await page.evaluate(() => sessionStorage.getItem('run-attribution'))).toBeNull()

    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect(utm).toHaveValue('chatgpt.com')
    await expect(landing).toHaveValue('/')
  })

  test('delayed consent after a full-page internal hop to /contact leaves landingPage empty instead of Direct', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await watch(page)
    await page.goto('/privacy')
    await afterCurtain(page)
    // Simulate a full-page cross-app hop (e.g. from apps/viewer to /contact) before Accept.
    await page.evaluate(() => {
      window.location.assign('/contact')
    })
    await page.waitForURL(/\/contact$/)
    await afterCurtain(page)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect(page.locator('input[type="hidden"][name="landingPage"]').first()).toHaveValue('')
    // The page before is still known: the browser's own list holds it across a full page load.
    await expect(page.locator('input[type="hidden"][name="sourcePage"]').first()).toHaveValue(
      '/privacy',
    )
    expect(await page.evaluate(() => sessionStorage.getItem('run-attribution'))).toBeNull()
  })

  test('a Decline in another tab empties the inquiry form’s source here too', async ({
    page,
    context,
  }) => {
    // Owner, 19 Dec 2026: a Decline anywhere removes the source; the open form hears it through
    // `storage` (another tab) as well as its own question.
    await liftAutomationGate(context)
    await page.clock.install()
    await watch(page)
    await page.goto('/contact?utm_source=check')
    await afterCurtain(page)
    await markSamePage(page)
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 60_000)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    const utm = page.locator('input[type="hidden"][name="utmSource"]').first()
    await expect(utm).toHaveValue('check')

    const other = await context.newPage()
    // What reaches this tab from another tab's Decline is that tab writing the answer: the
    // browser sends `storage` only to the OTHER tabs. Written directly, because Playwright's
    // paused clock is shared by both tabs and would hold the other tab's curtain (its Decline
    // button is covered by the tests above).
    await other.goto('/privacy')
    await other.evaluate(() => localStorage.setItem('run-consent', 'declined'))

    // This tab's trackers never started (its clock is paused), so nothing reloads it: only the
    // form's `storage` listener can empty the field.
    await expect(utm).toHaveValue('')
    expect(
      await page.evaluate(
        () =>
          sessionStorage.getItem('run-attribution') ?? sessionStorage.getItem('run:attribution'),
      ),
    ).toBeNull()
    await expectSamePage(page)
  })

  test('a page brought back by Back after a Decline elsewhere sends no source', async ({
    page,
    context,
  }) => {
    // Owner, 19 Dec 2026. A real Back restore is not reliable in headless browsers, so this sets
    // what the other page wrote (Decline) and sends the same `pageshow` (persisted) a restore
    // sends; the form must empty in place, without a reload.
    await liftAutomationGate(context)
    await page.clock.install()
    await watch(page)
    await page.goto('/contact?utm_source=check')
    await afterCurtain(page)
    await markSamePage(page)
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 60_000)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    const utm = page.locator('input[type="hidden"][name="utmSource"]').first()
    await expect(utm).toHaveValue('check')

    await page.evaluate(() => {
      localStorage.setItem('run-consent', 'declined')
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
    })
    await expect(utm).toHaveValue('')
    expect(
      await page.evaluate(
        () =>
          sessionStorage.getItem('run-attribution') ?? sessionStorage.getItem('run:attribution'),
      ),
    ).toBeNull()
    await expectSamePage(page)
  })

  test('only the four named companies are contacted after Accept', async ({ page, context }) => {
    await liftAutomationGate(context)
    const outside = await watch(page)
    await page.goto('/')
    await afterCurtain(page)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect.poll(() => outside).toContain(APOLLO_SCRIPT)
    await expect.poll(() => outside).toContain(POSTHOG_SCRIPT)
    await expect.poll(() => outside).toContain(AHREFS_SCRIPT)
    await page.waitForLoadState('networkidle')
    // PostHog's entries are the site's own `/rw` paths (no host), so they are left out here.
    const hosts = [
      ...new Set(outside.filter((entry) => !entry.startsWith('/')).map((e) => e.split('/')[0])),
    ]
    for (const host of hosts) expect(TRACKER_HOSTS, `unexpected host ${host}`).toContain(host)
  })

  /*
   * ⚠️ THE PAGE POLICY MUST ADMIT THE TRACKER SCRIPTS AND REFUSE LIVEINTENT, and both halves
   * are checked in the browser because a policy string that reads right can still be wrong.
   * The second half is the negative control for the first: the same listener that stays
   * silent for the three trackers must fire for `d-code.liadm.com`, the script Apollo would
   * use to identify a person. If it ever stops firing, the privacy page's "companies, not
   * people" sentence has become untrue.
   */
  test('the page policy admits Google, Apollo, PostHog and Ahrefs, and refuses LiveIntent', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await context.addInitScript(() => {
      const blocked: string[] = []
      ;(window as unknown as { blockedByPolicy: string[] }).blockedByPolicy = blocked
      document.addEventListener('securitypolicyviolation', (event) => {
        blocked.push(event.blockedURI)
      })
    })
    await watch(page)
    await page.route('https://d-code.liadm.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
    )
    await page.goto('/')
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await page.waitForLoadState('networkidle')
    const blockedBy = () =>
      page.evaluate(() => (window as unknown as { blockedByPolicy: string[] }).blockedByPolicy)
    expect(await blockedBy(), 'the policy blocked a tracker it should admit').toEqual([])

    await page.evaluate(() => {
      const script = document.createElement('script')
      script.src = 'https://d-code.liadm.com/did-0091.min.js'
      document.head.appendChild(script)
    })
    await expect.poll(blockedBy).toContain('https://d-code.liadm.com/did-0091.min.js')
  })

  test('the privacy page brings the question back, and Decline then undoes the Accept', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    const outside = await watch(page)
    await page.goto('/privacy')
    await afterCurtain(page)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect.poll(() => outside).toContain(APOLLO_SCRIPT)
    await expect.poll(() => outside).toContain(POSTHOG_SCRIPT)
    await expect.poll(() => outside).toContain(AHREFS_SCRIPT)
    // What Apollo's and PostHog's real scripts would have stored (each response here is an
    // empty file). The token in PostHog's name does not matter: Decline clears by prefix.
    await page.evaluate(() => {
      localStorage.setItem('apolloAnonId', 'planted-by-the-test')
      localStorage.setItem('ph_phc_test_posthog', 'planted-by-the-test')
      localStorage.setItem('__ph_opt_in_out_phc_test', 'planted-by-the-test')
    })

    await page.getByRole('button', { name: 'Change your cookie choice' }).click()
    await expect(banner(page)).toBeVisible()
    outside.length = 0
    await Promise.all([
      page.waitForEvent('load'),
      banner(page).getByRole('button', { name: 'Decline' }).click(),
    ])
    await page.waitForLoadState('networkidle')
    expect((await stored(page)).local).toEqual({ 'run-consent': 'declined' })
    expect(outside, 'a tracker loaded on the page reloaded after Decline').toEqual([])
    await expect(banner(page)).toHaveCount(0)
  })

  /*
   * WITHDRAWING MUST BE AS EASY AS GIVING, so the way back is in the footer of every page
   * and opens the question where the visitor already is. The second test is the control
   * for the first and the honest fallback in one: with no question mounted to answer, the
   * same link must still go somewhere useful rather than do nothing.
   */
  test('the footer link reopens the question in place, from any page', async ({
    page,
    context,
  }) => {
    // Four pages (each loaded twice so the opening curtain is already cleared and storage is
    // empty) can sit right on the 30 s default in WebKit under 3 parallel workers.
    test.setTimeout(60_000)
    await liftAutomationGate(context)
    await watch(page)
    /*
     * ⚠️ EVERY PAGE STARTS UNANSWERED, so the question showing is the signal that the page
     * has hydrated and the banner is listening. The first version asked `isVisible()` once
     * and moved on; in CI (run 1cb7f7ca) that read "not visible" a moment BEFORE the banner
     * mounted, skipped the Decline, and then found the question on screen. Before hydration
     * the footer link is a plain link and would navigate away, which is the fallback the
     * next test checks, not what this one is about.
     */
    for (const path of ['/', '/products', '/contact', '/terms']) {
      await page.goto(path)
      await page.evaluate(() => localStorage.clear())
      await page.reload()
      await expect(banner(page), `no question on a first visit to ${path}`).toBeVisible()
      await banner(page).getByRole('button', { name: 'Decline' }).click()
      await expect(banner(page)).toHaveCount(0)
      await page.locator('.footer-legal').getByRole('link', { name: 'Cookies' }).click()
      await expect(banner(page), `no question after the footer link on ${path}`).toBeVisible()
      expect(new URL(page.url()).pathname, 'the link left the page').toBe(path)
      await banner(page).getByRole('button', { name: 'Decline' }).click()
    }
  })

  test('with no question to reopen, the footer link goes to the cookie section instead', async ({
    page,
  }) => {
    await page.goto('/products')
    await page.locator('.footer-legal').getByRole('link', { name: 'Cookies' }).click()
    await page.waitForURL('**/privacy#cookies')
    await expect(page.locator('#cookies')).toBeVisible()
  })

  /*
   * Two equal buttons, each a full touch target. A brighter Accept beside a quiet Decline
   * is the nudge regulators object to; equal size and equal style is the measurable form of
   * "neither is favoured". Checked at a phone width, where a wrapped row would show first.
   */
  test('the two buttons are equal, reachable by touch, and inside a phone screen', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/')
    const accept = banner(page).getByRole('button', { name: 'Accept' })
    const decline = banner(page).getByRole('button', { name: 'Decline' })
    const [a, d] = [await accept.boundingBox(), await decline.boundingBox()]
    expect(a && d).toBeTruthy()
    for (const box of [a, d]) {
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
      expect(box?.x ?? -1).toBeGreaterThanOrEqual(0)
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(375)
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(812)
    }
    expect(Math.abs((a?.width ?? 0) - (d?.width ?? 0))).toBeLessThanOrEqual(1)
    expect(await accept.getAttribute('class')).toBe(await decline.getAttribute('class'))
    // It asks a question; it must not cover the bar a visitor navigates with.
    const bar = await page.locator('.notch-shell').first().boundingBox()
    const card = await page.locator('.consent__card').boundingBox()
    expect((bar?.y ?? 0) + (bar?.height ?? 0)).toBeLessThanOrEqual(card?.y ?? 0)
    /*
     * SMALL, NOT HIDDEN (owner, 2026-09-30, and current regulator guidance): visible enough to
     * be a real choice, and no more than a fifth of a phone screen. The first version was 28%.
     */
    await expect(page.locator('.consent__card')).toBeVisible()
    expect(
      card?.height ?? Infinity,
      'the question takes over a fifth of the screen',
    ).toBeLessThanOrEqual(812 * 0.2)
  })

  /*
   * TWO LEVELS (owner-approved words, 17 Dec 2026): the card no longer names the five services;
   * its link does the job, so the link must land on the paragraph that names them all, in both
   * languages. CNIL, "Que dit la loi ?" (read 17 Dec 2026): the first level states each purpose,
   * the second gives the detail and the list. A link to the top of the notice, or a list missing
   * one service, would leave a visitor accepting a service named nowhere they were sent.
   */
  test('the link names who counts the visit and lands on the list of all five services', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await page.setViewportSize({ width: 390, height: 659 })
    for (const { path, label, list } of [
      { path: '/', label: 'Who counts it', list: '/privacy#cookies' },
      { path: '/ru', label: 'Кто учитывает', list: '/ru/privacy#cookies' },
    ]) {
      await page.goto(path)
      await afterCurtain(page)
      await scriptsHaveRun(page)
      const link = page.locator('.consent').getByRole('link', { name: label, exact: true })
      await expect(link, `${path}: the card's link`).toHaveAttribute('href', list)
      await link.click()
      await page.waitForURL(`**${list}`)
      const services = page.locator('#cookies')
      await expect(services, `${path}: the list is not on screen after the link`).toBeInViewport()
      for (const name of ['Google Analytics', 'Apollo', 'PostHog', 'Ahrefs', 'Meta']) {
        await expect(services, `${list} does not name ${name}`).toContainText(name)
      }
    }
  })

  /*
   * THE FIRST PHONE SCREEN IS THE GARMENT'S (visual audit, 17 Dec 2026, theme C): with the bar at
   * the top, the card covered 41% of a 390px iPhone's first screen on a garment page, and the
   * Russian card was a line taller again. The approved short sentence sets in at most three lines
   * at every common phone width, in both languages; the old one took four (English at 320px) and
   * five (Russian at 320px), measured in Chromium that day. Lines are counted from Range rects, as
   * the 1024px test below counts them, never from a height. From 1024px up it is two lines in
   * both languages, and at every size the room kept clear (`--consent-reserve`) must cover the card.
   */
  test('on a first visit the sentence sets in three lines at most (two on a computer), and the room kept clear covers it', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const path of ['/', '/ru']) {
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
        const lines = await sentenceLines(page)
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

  test('a keyboard reaches both buttons, and Enter answers', async ({ page, context }) => {
    await liftAutomationGate(context)
    await page.goto('/')
    await banner(page).getByRole('button', { name: 'Decline' }).focus()
    await page.keyboard.press('Enter')
    await expect(banner(page)).toHaveCount(0)
    expect((await stored(page)).local).toEqual({ 'run-consent': 'declined' })
  })

  /*
   * ⚠️ THE CARD MUST NEVER SIT ON WHAT A KEYBOARD USER IS ON (WCAG 2.2 SC 2.4.11, AA).
   * Measured on the live site 2026-10-01 (visual audit): with the question open, 95 of 455
   * Tab stops across ten pages were entirely under the card, including the contact form's
   * own name and email fields at 390px. The browser scrolls a newly focused element only
   * just into view, which is the bottom edge of the screen, which is where the card is.
   * W3C's Understanding page (updated 2026-06-15) names this exact case as a failure and
   * scroll padding as a way to pass.
   */
  test('with the question open, no Tab stop is ever entirely under the card', async ({
    page,
    context,
    browserName,
  }) => {
    await liftAutomationGate(context)
    await page.setViewportSize({ width: 390, height: 844 })
    for (const path of ['/contact', '/privacy']) {
      await page.goto(path)
      await expect(banner(page)).toBeVisible()
      const hidden: string[] = []
      let reachedCard = false
      for (let stop = 0; stop < 45; stop += 1) {
        await page.keyboard.press(tabKey(browserName))
        const under = await page.evaluate(() => {
          const el = document.activeElement
          const card = document.querySelector('.consent__card')
          if (!(el instanceof HTMLElement) || !card || el === document.body) return null
          if (card.contains(el)) return 'IN_CARD'
          const a = el.getBoundingClientRect()
          const c = card.getBoundingClientRect()
          const entirely =
            a.top >= c.top && a.bottom <= c.bottom && a.left >= c.left && a.right <= c.right
          return entirely
            ? `${el.tagName.toLowerCase()} “${el.textContent?.trim().slice(0, 30)}”`
            : null
        })
        if (under === 'IN_CARD') reachedCard = true
        else if (under) hidden.push(under)
      }
      // The control: a walk that never got anywhere would report nothing hidden either.
      expect(reachedCard, `the Tab walk on ${path} never reached the question`).toBe(true)
      expect(hidden, `Tab stops entirely under the card on ${path}`).toEqual([])
    }
  })

  /*
   * ⚠️ THE KEEP-CLEAR SCROLL ONCE THREW THE PAGE TO ITS FOOT. Found 2026-10-01: `<main>` is
   * focusable (`tabIndex={-1}`, for the skip link), so the skip link and any click on plain
   * text focus it, and the fallback in `ConsentBanner.tsx` read main's bottom edge as "under
   * the card" and scrolled by the overlap. On the garment pages it moved every first visit
   * to the footer (`apps/viewer/e2e/consent.spec.ts` has the measurement).
   */
  test('with the question open, the skip link and a click on text keep the page in place', async ({
    page,
    context,
    browserName,
  }) => {
    await liftAutomationGate(context)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/privacy')
    await afterCurtain(page)
    await expect(banner(page)).toBeVisible()

    await page.keyboard.press(tabKey(browserName))
    await expect(page.locator('.skip-link')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('#main')).toBeFocused()
    const mainTop = await page.evaluate(() =>
      Math.round(document.querySelector('#main')?.getBoundingClientRect().top ?? -9999),
    )
    expect(
      mainTop,
      'the skip link left the start of the content off screen',
    ).toBeGreaterThanOrEqual(-1)
    expect(mainTop).toBeLessThan(844)

    // From a fresh load at the top, as a visitor arrives: there <main> starts under the bar,
    // which is where a lift capped only at its top still moved the page (60px, 2026-10-01).
    await page.goto('/privacy')
    await afterCurtain(page)
    await expect(banner(page)).toBeVisible()
    const before = await page.evaluate(() => Math.round(window.scrollY))
    // A raw mouse click on a paragraph already on screen: `locator.click()` scrolls its
    // target into view first, which would measure Playwright's scroll, not the page's.
    const text = await page.evaluate(() => {
      for (const p of document.querySelectorAll('#main p')) {
        const r = p.getBoundingClientRect()
        if (r.top > 80 && r.bottom < innerHeight / 2)
          return { x: r.left + 8, y: r.top + r.height / 2 }
      }
      return null
    })
    if (!text) throw new Error('no paragraph in the top half of the screen to click')
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.mouse.click(text.x, text.y)
    // The control: the click must have focused <main>, or this measured nothing.
    await expect(page.locator('#main')).toBeFocused()
    expect(await page.evaluate(() => Math.round(window.scrollY)), 'a click moved the page').toBe(
      before,
    )
  })

  test('after the skip link, the next Tab is the question, not the menu bar', async ({
    page,
    context,
    browserName,
  }) => {
    await liftAutomationGate(context)
    await page.goto('/')
    await expect(banner(page)).toBeVisible()
    await page.keyboard.press(tabKey(browserName))
    await expect(page.locator('.skip-link')).toBeFocused()
    await page.keyboard.press(tabKey(browserName))
    const inCard = await page.evaluate(
      () => !!document.querySelector('.consent')?.contains(document.activeElement),
    )
    expect(inCard, 'the question is not the first stop after the skip link').toBe(true)
  })

  test('the footer link puts focus in the question, and answering hands it back', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await page.goto('/terms')
    await afterCurtain(page)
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

  test('first-visit keyboard dismissal moves focus to main without scrolling on EN and RU', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await watch(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const { path, choices } of [
      { path: '/', choices: ['Decline', 'Accept'] },
      { path: '/ru', choices: ['Отклонить', 'Принять'] },
    ]) {
      for (const name of choices) {
        await page.goto(path)
        await page.evaluate(() => localStorage.clear())
        await page.reload()
        await scriptsHaveRun(page)
        const region = page.locator('.consent')
        await expect(region, `no question on ${path} (${name})`).toBeVisible()
        await region.getByRole('button', { name }).focus()
        await page.keyboard.press('Enter')
        await expect(region, `question stayed open on ${path} (${name})`).toHaveCount(0)
        await expect(
          page.locator('#main'),
          `focus did not move to #main on ${path} (${name})`,
        ).toBeFocused()
        expect(
          await page.evaluate(() => Math.round(window.scrollY)),
          `dismissing the question scrolled ${path} (${name})`,
        ).toBe(0)
      }
    }
  })

  test('storage and pageshow dismissal moves focus to main when inside the card, and leaves external focus alone', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await watch(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })

    for (const kind of ['storage', 'pageshow'] as const) {
      // Focus inside .consent__card → moves to #main without scrolling.
      await page.goto('/')
      await page.evaluate(() => localStorage.clear())
      await page.reload()
      await scriptsHaveRun(page)
      const region = page.locator('.consent')
      await expect(region).toBeVisible()
      await region.getByRole('button', { name: 'Decline' }).focus()
      await page.evaluate((eventKind) => {
        localStorage.setItem('run-consent', 'declined')
        if (eventKind === 'storage') {
          window.dispatchEvent(
            new StorageEvent('storage', {
              key: 'run-consent',
              newValue: 'declined',
              storageArea: window.localStorage,
            }),
          )
        } else {
          window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
        }
      }, kind)
      await expect(region, `${kind} dismissal left banner open`).toHaveCount(0)
      await expect(
        page.locator('#main'),
        `${kind} dismissal did not move focus to #main`,
      ).toBeFocused()
      expect(
        await page.evaluate(() => Math.round(window.scrollY)),
        `${kind} dismissal scrolled the page`,
      ).toBe(0)

      // Focus outside .consent__card → stays untouched.
      await page.goto('/')
      await page.evaluate(() => localStorage.clear())
      await page.reload()
      await scriptsHaveRun(page)
      await expect(region).toBeVisible()
      const skipLink = page.locator('.skip-link')
      await skipLink.focus()
      await expect(skipLink).toBeFocused()
      await page.evaluate((eventKind) => {
        localStorage.setItem('run-consent', 'declined')
        if (eventKind === 'storage') {
          window.dispatchEvent(
            new StorageEvent('storage', {
              key: 'run-consent',
              newValue: 'declined',
              storageArea: window.localStorage,
            }),
          )
        } else {
          window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
        }
      }, kind)
      await expect(region, `${kind} external-focus dismissal left banner open`).toHaveCount(0)
      await expect(skipLink, `${kind} dismissal stole external focus`).toBeFocused()
    }
  })

  /*
   * ⚠️ DECLINE MUST STAY DECLINED IN THE COOKIE JAR TOO. Measured on the live site 2026-10-01:
   * after Accept, then Decline, `_ga_YBY5G3HQLD` was still stored on the next page, with a
   * timestamp from the moment of the click. Google's script was still running in the page
   * and wrote it again as the page unloaded. The clean-up therefore runs on every load
   * while the answer is Decline, not only at the click. The test plants the late write
   * itself (the trackers are answered with empty scripts here, so nothing real writes one).
   */
  test('DECLINED: a Google cookie written after the click is gone on the next page', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await watch(page)
    await page.goto('/')
    await afterCurtain(page)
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
    // The control: the planted cookie really is in the jar before the next page loads.
    expect(await gaCookies()).toEqual(['_ga_PLANTED'])
    await page.goto('/products')
    await expect.poll(gaCookies, 'a Google cookie outlived Decline').toEqual([])
  })

  /*
   * SIDEWAYS PHONES ARE SHORT (owner, 2026-10-01: compact on short screens, same words).
   * Measured live: 113px of a 360px-high screen, 31%, on top of the 60px bar, and the card
   * covered the home page's own buttons. The same fifth-of-the-screen ceiling as upright.
   */
  test('on a sideways phone the question stays within a fifth of the screen', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    for (const [width, height] of [
      [640, 360],
      [667, 375],
      [844, 390],
    ] as const) {
      await page.setViewportSize({ width, height })
      await page.goto('/')
      await expect(banner(page)).toBeVisible()
      const card = await page.locator('.consent__card').boundingBox()
      expect(card, `no card at ${width}x${height}`).not.toBeNull()
      expect(
        card?.height ?? Infinity,
        `the question takes over a fifth of a ${width}x${height} screen`,
      ).toBeLessThanOrEqual(height * 0.2)
      for (const name of ['Accept', 'Decline']) {
        const box = await banner(page).getByRole('button', { name }).boundingBox()
        expect(box?.height ?? 0, `${name} is under the 44px touch floor`).toBeGreaterThanOrEqual(44)
      }
    }
  })

  /*
   * VA-18 (visual audit 2026-10-02): from 1024px up the sentence ran 76-79 characters a line,
   * past the 45-75 that reads comfortably. `.consent__text` is capped in ch (base.css; 57ch since the PostHog sentence, 2026-10-04).
   * COUNTED from Range rects, as `legibility.spec.ts` counts the prose and never `width / one
   * character's width`: `ch` is the width of a zero, which renders more characters than it names.
   * The cap was chosen so the sentence is still THREE lines, so the card does not grow taller.
   * Since 2026-10-04 (the PostHog sentence, 214 characters) it was three in Archivo and four in the
   * wider stand-in a first visit often keeps; the owner chose to allow four (2026-10-05). Since
   * 2026-12-09 (the short Meta sentence, 180 characters with its link) it measured three, and since
   * 2026-12-17 (the two-level sentence, 97) two.
   * The card is absent under automation, so the gate is lifted here as in every test above.
   */
  test('the sentence keeps to 45-75 characters a line, in two lines, from 1024px up (VA-18)', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await page.setViewportSize({ width: 1024, height: 900 })
    await page.goto('/')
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
    await liftAutomationGate(context)
    await page.setViewportSize({ width: 320, height: 256 })
    for (const { path, decline, accept, privacy } of [
      { path: '/', decline: 'Decline', accept: 'Accept', privacy: 'Who counts it' },
      {
        path: '/ru',
        decline: 'Отклонить',
        accept: 'Принять',
        privacy: 'Кто учитывает',
      },
    ]) {
      await page.goto(path)
      await afterCurtain(page)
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
        await page.keyboard.press(tabKey(browserName))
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
 * VA-25 (owner, 2026-10-01, from an iPhone): a pale band sat under the dark footer. While the
 * question is open the page keeps 10rem of room (11rem until 17 Dec 2026) so the footer's last
 * links can scroll clear of the card, and it took the paper colour; an iPhone's bounce then showed
 * more paper below it.
 * Polish M2 (owner, 2026-10-04, from an iPhone again): painted the footer's colour, it was still an
 * empty band under the RUN APPAREL wordmark. The room is the wordmark's top margin since
 * (packages/ui/src/footer.css), so the wordmark is the last thing on the page, question or not.
 */
/** The room above the wordmark, and how far the page runs on past the footer (0: none). */
const readFoot = (page: Page) =>
  page.evaluate(() => {
    const slab = document.querySelector('.site-footer__slab') as HTMLElement
    return {
      aboveMark: getComputedStyle(document.querySelector('.footer-mark') as Element)
        .marginBlockStart,
      underFooter: Math.round(
        document.documentElement.scrollHeight -
          (slab.getBoundingClientRect().bottom + window.scrollY),
      ),
    }
  })

test.describe('the room kept for the cookie question (VA-25, polish M2)', () => {
  test('with the question open the room is above the wordmark, and the page ends at the footer', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await afterCurtain(page)
    await expect(banner(page)).toBeVisible()
    const open = await readFoot(page)
    expect(open.aboveMark, 'the room is not the 10rem the card needs').toBe('160px')
    // One pixel of rounding: `scrollHeight` is an integer and the slab's edge is not.
    expect(Math.abs(open.underFooter), 'the page runs on under the footer').toBeLessThanOrEqual(1)

    // Answered, the room goes and the footer still ends the page.
    await banner(page).getByRole('button', { name: 'Decline' }).click()
    await expect(banner(page)).toBeHidden()
    const answered = await readFoot(page)
    expect(answered.aboveMark, 'the room outlived the question').toBe('0px')
    expect(Math.abs(answered.underFooter)).toBeLessThanOrEqual(1)
  })

  test('the check sees a room under the footer (negative control: the room at the foot, as before M2)', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await expect(banner(page)).toBeVisible()
    await page.addStyleTag({
      content:
        ':root:has(.consent) body::after { content: ""; display: block; block-size: var(--consent-reserve); }',
    })
    expect(
      (await readFoot(page)).underFooter,
      'the planted room did not land',
    ).toBeGreaterThanOrEqual(159)
  })

  test.describe('on a touch phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    test("the colour beyond the page is the page's paper, and the footer's once the footer is on screen", async ({
      page,
      browserName,
    }) => {
      test.skip(browserName === 'firefox', 'Firefox has no mobile emulation (isMobile)')
      await page.goto('/')
      const look = await page.evaluate(() => {
        const probe = document.createElement('div')
        probe.style.background = 'var(--bg)'
        document.body.append(probe)
        const paper = getComputedStyle(probe).backgroundColor
        probe.remove()
        return {
          touch: matchMedia('(hover: none)').matches,
          paper,
          footer: getComputedStyle(document.querySelector('.site-footer__slab') as HTMLElement)
            .backgroundColor,
        }
      })
      expect(look.touch, 'the emulated phone reports hover — this test measures nothing').toBe(true)
      // The control: the two colours differ, so the readings below can tell them apart.
      expect(look.paper).not.toBe(look.footer)
      // Polled: the root's background has a 500ms colour transition for theme changes.
      const canvas = () =>
        page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)
      // Mid-page the colour behind Safari's bar is the page's own paper (home page audit, 2026-10-17:
      // it was the footer's all the time, a dark band under the bar on a pale page)...
      await expect.poll(canvas).toBe(look.paper)
      // ...the footer's once the footer is on screen, at the page's end, where a bounce shows it...
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await expect.poll(canvas).toBe(look.footer)
      // ...and the paper again on the way back up.
      await page.evaluate(() => window.scrollTo(0, 0))
      await expect.poll(canvas).toBe(look.paper)
    })

    /*
     * THE SAME, ON EVERY STEP OF A SCROLL (owner's iPhone, 2026-10-19: "after the footer and back up
     * the strip stays dark"). The test above jumps to the foot and the top, so it cannot see a marker
     * that is right at both ends and wrong between them. This walks the home page down in 300px steps
     * and back up and asks, at each, the two things the page can answer for itself: is the footer on
     * screen, and does the root's colour (the strip's source) agree. It cannot see Safari: on the iOS
     * 26.5 simulator the strip stayed dark with this marker off and the root paper, in a page with
     * the order steps' sticky ink cards and not in the same page without them. The garment pages
     * have the same walk (apps/viewer/e2e/siteFooter.spec.ts).
     */
    test("the root's colour follows the footer on every step of a scroll down and back up", async ({
      page,
      browserName,
    }) => {
      test.skip(browserName === 'firefox', 'Firefox has no mobile emulation (isMobile)')
      await page.goto('/')
      const colours = await page.evaluate(() => {
        const probe = document.createElement('div')
        probe.style.background = 'var(--bg)'
        document.body.append(probe)
        const paper = getComputedStyle(probe).backgroundColor
        probe.remove()
        return {
          touch: matchMedia('(hover: none)').matches,
          paper,
          footer: getComputedStyle(document.querySelector('.site-footer__slab') as HTMLElement)
            .backgroundColor,
        }
      })
      expect(colours.touch, 'the emulated phone reports hover — this test measures nothing').toBe(
        true,
      )
      const end = await page.evaluate(
        () => document.documentElement.scrollHeight - window.innerHeight,
      )
      expect(end, 'the page is too short to walk').toBeGreaterThan(1200)
      const read = () =>
        page.evaluate(() => {
          const slab = document.querySelector('.site-footer__slab') as HTMLElement
          const box = slab.getBoundingClientRect()
          return {
            // Within 2px of either edge the observer and a rounded rect may disagree: no verdict.
            edge: Math.abs(box.top - window.innerHeight) < 2 || Math.abs(box.bottom) < 2,
            onScreen: box.top < window.innerHeight && box.bottom > 0,
            marked: document.documentElement.hasAttribute('data-footer-in-view'),
            canvas: getComputedStyle(document.documentElement).backgroundColor,
          }
        })
      const down = Array.from({ length: Math.ceil(end / 300) + 1 }, (_, i) =>
        Math.min(i * 300, end),
      )
      const walk = [...down, ...[...down].reverse()]
      let sawFooter = false
      let sawPaperAfterFooter = false
      for (const [index, y] of walk.entries()) {
        await page.evaluate((to) => window.scrollTo(0, to), y)
        // Polled: the website eases the root's colour over 500ms for theme changes (site.css).
        await expect
          .poll(
            async () => {
              const now = await read()
              if (now.edge) return 'edge'
              if (now.marked !== now.onScreen) return `marker ${now.marked}, footer ${now.onScreen}`
              return now.canvas === (now.onScreen ? colours.footer : colours.paper)
                ? 'ok'
                : `colour ${now.canvas}`
            },
            { message: `step ${index} (scrollY ${y})` },
          )
          .toMatch(/^(ok|edge)$/)
        const now = await read()
        if (now.onScreen) sawFooter = true
        else if (sawFooter) sawPaperAfterFooter = true
      }
      // The walk must have gone into the footer and come out of it, or it measured nothing.
      expect(sawFooter, 'the walk never reached the footer').toBe(true)
      expect(sawPaperAfterFooter, 'the walk never came back out of the footer').toBe(true)
    })

    /*
     * ⚠️ THE CHECK ABOVE IS CHROMIUM'S RULE; SAFARI'S ADDS `body` (owner's iPhone, 2026-10-02: the
     * band was still there on every page). WebKit takes the colour beyond the page from
     * `LocalFrameView::documentBackgroundColor()`, body's background COLOUR painted over html's
     * (WebKit source, read 2026-10-03), so html's alone proved nothing about an iPhone. On a phone
     * body's colour is see-through, leaving html's, and its paper is an image layer instead.
     */
    test("Safari's colour beyond the page is the footer's too: body's own colour is see-through", async ({
      page,
      browserName,
    }) => {
      test.skip(browserName === 'firefox', 'Firefox has no mobile emulation (isMobile)')
      await page.goto('/')
      const look = await page.evaluate(() => {
        const probe = document.createElement('div')
        probe.style.background = 'var(--bg)'
        document.body.append(probe)
        const paper = getComputedStyle(probe).backgroundColor
        probe.remove()
        const body = getComputedStyle(document.body)
        return {
          touch: matchMedia('(hover: none)').matches,
          bodyColour: body.backgroundColor,
          bodyImage: body.backgroundImage,
          paper,
        }
      })
      expect(look.touch, 'the emulated phone reports hover — this test measures nothing').toBe(true)
      expect(look.bodyColour, "body's colour would be painted over the footer's").toBe(
        'rgba(0, 0, 0, 0)',
      )
      // NEGATIVE CONTROL for the change itself: the page still paints its paper, as an image.
      expect(look.bodyImage).toBe(`linear-gradient(${look.paper}, ${look.paper})`)
    })
  })
})

/*
 * ⚠️ AS THE LIVE SITE (Meta Pixel, owner 2026-12-09). Meta starts only when the page's address is
 * exactly wear-run.com, so these tests open https://wear-run.com/... answered by the local server
 * (apps/viewer/e2e/asLiveSite.ts: never the real site, every answer marked, service workers off).
 * Meta's script is answered with an empty stub like every tracker, so what is read is the queue
 * this site built: Meta's real script sends nothing to an automated browser anyway (measured).
 */
test.describe('as the live site: the Meta Pixel', () => {
  test.use({ serviceWorkers: 'block' })
  test.beforeEach(async ({ context }) => {
    await liftAutomationGate(context)
    await serveAsLiveSite(context, test.info().project.use.baseURL ?? 'http://localhost:4174')
  })
  const tracks = async (page: Page) => (await metaCalls(page)).filter((call) => call[0] === 'track')

  test('the tracker stubs answer before the live-site route, so no tracker file is forwarded', async ({
    page,
  }) => {
    await watch(page, { live: true })
    await openAsLiveSite(page, '/')
    const answer = await page.evaluate(async () => {
      const response = await fetch('/rw/static/array.js')
      return {
        length: (await response.text()).length,
        marker: response.headers.get('x-run-local-test'),
      }
    })
    expect(answer).toEqual({ length: 0, marker: null })
  })

  test('ACCEPT: Meta starts with autoConfig off, no matching data and one PageView, then loads', async ({
    page,
  }) => {
    const outside = await watch(page, { live: true })
    await openAsLiveSite(page, '/')
    await afterCurtain(page)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect.poll(() => outside, { timeout: 15_000 }).toContain(META_SCRIPT)
    expect(await metaCalls(page)).toEqual([
      ['set', 'autoConfig', false, expect.any(String)],
      ['init', expect.any(String)],
      ['track', 'PageView'],
    ])
  })

  test('DECLINE: nothing of Meta loads, on this page, the next or a reload', async ({
    page,
    context,
  }) => {
    const outside = await watch(page, { live: true })
    await openAsLiveSite(page, '/')
    await afterCurtain(page)
    await banner(page).getByRole('button', { name: 'Decline' }).click()
    await expect(banner(page)).toHaveCount(0)
    // On the SAME page first, past the 3 s start: a Meta started by the click itself shows here.
    await page.waitForTimeout(4_000)
    expect(await page.evaluate(() => typeof (window as { fbq?: unknown }).fbq)).toBe('undefined')
    await openAsLiveSite(page, '/products')
    await page.waitForLoadState('networkidle')
    await page.reload()
    await page.waitForLoadState('networkidle')
    // Past the 3 s start and every quiet moment after it, had anything started.
    await page.waitForTimeout(4_000)
    expect(outside, 'a tracker ran after Decline').toEqual([])
    expect(await page.evaluate(() => typeof (window as { fbq?: unknown }).fbq)).toBe('undefined')
    expect(await context.cookies()).toEqual([])
  })

  /*
   * Accept, then Decline before the 3 s start: nothing has started, so no reload, and the waiting
   * start must be cancelled (consent.ts cancelTrackers). If it were not, Meta would start on this
   * very page after the visitor said no. A first-time Decline cannot show this: it starts nothing.
   *
   * Uses `/privacy` with reduced motion (same as the GPC before-start test below): on `/` under
   * 3 WebKit workers, clicking the footer `Cookies` link and then `Decline` spent 3.2 s waiting
   * for WebKit's stability check (~4.1 s total), exceeding the 3 s start window in 3 of 5 runs
   * (PR #756, 2026-12-14). On `/privacy` with reduced motion, 10 of 10 WebKit runs complete
   * inside the 3 s window while still running on `wear-run.com`.
   */
  test('Accept then Decline inside the 3 s start: Meta never starts on this page', async ({
    page,
  }) => {
    // Pause the page clock around the three clicks (as navProgress.spec.ts does): under
    // --workers=3 on WebKit, Playwright's stability checks on Cookies + Decline can exceed 3 s
    // of wall-clock time and trigger the 3 s tracker start before Decline is clicked.
    await page.clock.install()
    const outside = await watch(page, { live: true })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openAsLiveSite(page, '/privacy')
    await scriptsHaveRun(page)
    // A marker on THIS document: a reload (Meta started, so Decline reloads) would wipe it and
    // pass with the fault in place on a slow machine, so the marker must survive.
    await page.evaluate(() => {
      ;(window as unknown as { samePage: boolean }).samePage = true
    })
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 5_000)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await page.locator('.footer-legal').getByRole('link', { name: 'Cookies' }).click()
    await banner(page).getByRole('button', { name: 'Decline' }).click()
    await page.clock.runFor(5_000)
    expect(
      await page.evaluate(() => (window as unknown as { samePage?: boolean }).samePage),
      'the page reloaded: the three clicks took longer than the 3 s start, so this run proves nothing',
    ).toBe(true)
    expect(await page.evaluate(() => typeof (window as { fbq?: unknown }).fbq)).toBe('undefined')
    expect(outside.filter((entry) => entry.includes('facebook'))).toEqual([])
  })

  test("the page policy admits Meta's script and its image requests", async ({ page, context }) => {
    await context.addInitScript(() => {
      const blocked: string[] = []
      ;(window as unknown as { blockedByPolicy: string[] }).blockedByPolicy = blocked
      document.addEventListener('securitypolicyviolation', (event) => {
        blocked.push(event.blockedURI)
      })
    })
    const outside = await watch(page, { live: true })
    await openAsLiveSite(page, '/')
    await afterCurtain(page)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect.poll(() => outside, { timeout: 15_000 }).toContain(META_SCRIPT)
    // Meta sends its events as images to www.facebook.com (measured): the policy must admit one.
    await page.evaluate(() => {
      const image = new Image()
      image.src = 'https://www.facebook.com/tr/?id=0&ev=PolicyCheck&noscript=1'
    })
    await expect.poll(() => outside).toContain('www.facebook.com/tr/')
    await page.waitForLoadState('networkidle')
    const blocked = await page.evaluate(
      () => (window as unknown as { blockedByPolicy: string[] }).blockedByPolicy,
    )
    expect(blocked, 'the policy blocked something on the live-site page').toEqual([])
  })

  test('a sent inquiry reaches Meta as exactly one Lead, though it fires before the trackers start', async ({
    page,
  }, testInfo) => {
    const res = await page.request.post('/contact/submit', {
      headers: {
        'x-form-progress': '1',
        'cf-connecting-ip': `198.51.100.${100 + (testInfo.workerIndex % 50) + testInfo.retry * 50}`,
      },
      multipart: {
        name: 'Meta Pixel Buyer',
        email: 'meta-lead@clubco.example',
        phoneCode: '44',
        phone: '7700 900125',
        message: 'Checking verified Meta Lead event.',
      },
    })
    expect(res.status()).toBe(200)
    const { to } = (await res.json()) as { to: string }
    const target = new URL(to, 'http://localhost')
    expect(target.searchParams.get('sent')).toBe('1')
    expect(target.searchParams.get('proof')).toBeTruthy()

    await watch(page, { live: true })
    await openAsLiveSite(page, '/')
    await afterCurtain(page)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    // The thank-you page a genuine submission lands on, with its server-signed proof.
    await openAsLiveSite(page, to)
    await expect(page).toHaveURL(/\/contact#inquiry$/)
    await expect
      .poll(() => tracks(page), { timeout: 15_000 })
      .toEqual([
        ['track', 'PageView'],
        ['track', 'Lead'],
      ])
  })

  /*
   * Meta's own script counts a move between pages without a reload (`history.pushState`) as a
   * PageView (measured 2026-12-09). Its stand-in here counts nothing, so this holds the SITE to
   * sending no PageView of its own on a move: one would be counted twice live.
   */
  test('a move to another page without a reload adds no PageView of the site’s own', async ({
    page,
  }) => {
    await watch(page, { live: true })
    await openAsLiveSite(page, '/')
    await afterCurtain(page)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect.poll(() => tracks(page), { timeout: 15_000 }).toEqual([['track', 'PageView']])
    const before = await page.evaluate(() => performance.getEntriesByType('navigation').length)
    // `:visible`: the bar's Products sits in the closed menu since 18 Dec 2026 (D60).
    await page.locator('a[href="/products"]:visible').first().click()
    await expect(page).toHaveURL(`${'https://wear-run.com'}/products`)
    // Still the same document (a client-side move), so the queue is the one Accept started.
    expect(await page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(
      before,
    )
    expect(await page.evaluate(() => typeof (window as { fbq?: unknown }).fbq)).toBe('function')
    await page.waitForTimeout(2_000)
    expect(await tracks(page)).toEqual([['track', 'PageView']])
  })

  test('a WhatsApp tap reaches Meta as one Contact', async ({ page }) => {
    await watch(page, { live: true })
    await openAsLiveSite(page, '/contact')
    await afterCurtain(page)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect.poll(() => tracks(page), { timeout: 15_000 }).toEqual([['track', 'PageView']])
    // A tap must not leave the page: wa.me is outside the test (contactClicks.spec.ts).
    await page.evaluate(() => document.addEventListener('click', (event) => event.preventDefault()))
    await page.locator('a[href^="https://wa.me/"]').first().click()
    await expect
      .poll(() => tracks(page))
      .toEqual([
        ['track', 'PageView'],
        ['track', 'Contact'],
      ])
  })

  test('pagehide after a WhatsApp tap intercepts contact_click beacon in memory without network egress', async ({
    page,
  }) => {
    const outside = await watch(page, { live: true })
    await openAsLiveSite(page, '/contact')
    await afterCurtain(page)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await expect.poll(() => tracks(page), { timeout: 15_000 }).toEqual([['track', 'PageView']])
    await page.evaluate(() => document.addEventListener('click', (event) => event.preventDefault()))
    await page.locator('a[href^="https://wa.me/"]').first().click()
    await expect
      .poll(() => tracks(page))
      .toEqual([
        ['track', 'PageView'],
        ['track', 'Contact'],
      ])

    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))

    const beacons = (await capturedBeacons(page)).filter((entry) => entry.url === '/rw/capture/')
    expect(beacons.map((entry) => entry.transport)).toContain('beacon')
    const events = beacons
      .map((entry) => (entry.body ? (JSON.parse(entry.body) as { event?: string }).event : null))
      .filter(Boolean)
    expect(events).toContain('contact_click')
    expect(outside.filter((entry) => entry.startsWith('/rw/capture'))).toEqual([])

    // Also prove the keepalive fetch fallback is caught for relative and Request inputs.
    const fallbackStatuses = await page.evaluate(async () => {
      const relative = await fetch('/rw/capture/', {
        method: 'POST',
        body: JSON.stringify({ event: 'contact_click' }),
        keepalive: true,
      })
      const req = new Request('https://wear-run.com/rw/capture/', {
        method: 'POST',
        body: JSON.stringify({ event: 'contact_click' }),
        keepalive: true,
      })
      const absolute = await fetch(req)
      return [relative.status, absolute.status]
    })
    expect(fallbackStatuses).toEqual([204, 204])
    expect(outside.filter((entry) => entry.startsWith('/rw/capture'))).toEqual([])
  })

  test('pagehide after a sent inquiry intercepts inquiry_sent beacon in memory without network egress', async ({
    page,
  }, testInfo) => {
    const res = await page.request.post('/contact/submit', {
      headers: {
        'x-form-progress': '1',
        'cf-connecting-ip': `198.51.100.${150 + (testInfo.workerIndex % 50) + testInfo.retry * 50}`,
      },
      multipart: {
        name: 'Beacon Guard Buyer',
        email: 'beacon-guard@clubco.example',
        phoneCode: '44',
        phone: '7700 900126',
        message: 'Checking teardown beacon interception for inquiry_sent.',
      },
    })
    expect(res.status()).toBe(200)
    const { to } = (await res.json()) as { to: string }

    const outside = await watch(page, { live: true })
    await openAsLiveSite(page, '/')
    await afterCurtain(page)
    await banner(page).getByRole('button', { name: 'Accept' }).click()
    await openAsLiveSite(page, to)
    await expect(page).toHaveURL(/\/contact#inquiry$/)
    await expect
      .poll(() => tracks(page), { timeout: 15_000 })
      .toEqual([
        ['track', 'PageView'],
        ['track', 'Lead'],
      ])

    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))

    const beacons = (await capturedBeacons(page)).filter((entry) => entry.url === '/rw/capture/')
    expect(beacons.map((entry) => entry.transport)).toContain('beacon')
    const events = beacons
      .map((entry) => (entry.body ? (JSON.parse(entry.body) as { event?: string }).event : null))
      .filter(Boolean)
    expect(events).toContain('inquiry_sent')
    expect(outside.filter((entry) => entry.startsWith('/rw/capture'))).toEqual([])
  })
})

/*
 * GLOBAL PRIVACY CONTROL (owner decision, 9 Dec 2026). A browser sending it, with no stored answer,
 * is treated as having declined: no question, no tracker, nothing written (consent.ts
 * `effectiveConsent`), the footer's "Cookies" link goes to the notice and the notice's button is
 * hidden. A stored Accept still wins and can still be withdrawn (`questionAvailable`).
 *
 * The signal is set as the spec defines it, `navigator.globalPrivacyControl === true`: the site reads
 * nothing else, because the question is drawn in the browser. (The `Sec-GPC: 1` header is not added:
 * an extra request header makes some engines send a CORS preflight a real browser would not.)
 *
 * ⚠️ EACH CLAIM IS PROVEN BOTH WAYS: the watcher that stays silent under GPC must hear every tracker
 * under GPC with a stored Accept, and the question that stays away must show without GPC.
 */
const sendGpc = (context: ReturnType<Page['context']>) =>
  context.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', {
      get: () => true,
      configurable: true,
    })
  })

test.describe('Global Privacy Control', () => {
  test('GPC, no answer: no question, nothing contacted or stored on any page; without GPC it is asked', async ({
    page,
    context,
    browser,
  }) => {
    await liftAutomationGate(context)
    await sendGpc(context)
    const outside = await watch(page)
    for (const path of ['/', '/products', '/contact', '/privacy']) {
      await page.goto(path)
      await scriptsHaveRun(page)
      await page.waitForLoadState('networkidle')
      await expect(banner(page), `a question on ${path}`).toHaveCount(0)
    }
    // Past the 3 s start and its quiet moments, had anything been started.
    await page.waitForTimeout(4_000)
    expect(outside, 'a tracker ran for a GPC browser').toEqual([])
    expect(await context.cookies(), 'a cookie was set for a GPC browser').toEqual([])
    const kept = await stored(page)
    expect(kept.local).toEqual({})
    expect(kept.session).toEqual([])

    // Negative control: the same browser without the signal is asked.
    const plain = await browser.newContext({ baseURL: test.info().project.use.baseURL })
    await liftAutomationGate(plain)
    const other = await plain.newPage()
    await watch(other)
    await other.goto('/')
    await expect(banner(other)).toBeVisible()
    await plain.close()
  })

  test("GPC, no answer: the footer's Cookies link goes to the notice, which says why and hides its button", async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await sendGpc(context)
    await watch(page)
    await page.goto('/products')
    await afterCurtain(page)
    // Hydrated, so the banner is listening: a click before that would navigate either way.
    await scriptsHaveRun(page)
    await page.locator('.footer-legal').getByRole('link', { name: 'Cookies' }).click()
    await page.waitForURL('**/privacy#cookies')
    await expect(banner(page)).toHaveCount(0)
    await expect(page.locator('#gpc')).toContainText('If your browser sends Global Privacy Control')
    await scriptsHaveRun(page)
    await expect(page.getByRole('button', { name: 'Change your cookie choice' })).toHaveCount(0)
  })

  test('GPC with an earlier Accept: the trackers run, the notice keeps its button, and Decline ends them', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await sendGpc(context)
    // An Accept from an earlier visit, kept unless something has since replaced it.
    await context.addInitScript(() => {
      if (localStorage.getItem('run-consent') === null)
        localStorage.setItem('run-consent', 'accepted')
    })
    const outside = await watch(page)
    await page.goto('/privacy')
    await afterCurtain(page)
    await expect(banner(page)).toHaveCount(0)
    // The control for every "nothing loads" above: this watcher hears trackers in a GPC browser.
    await expect.poll(() => outside, { timeout: 15_000 }).toContain(GA_SCRIPT)
    await expect.poll(() => outside).toContain(APOLLO_SCRIPT)
    await expect.poll(() => outside).toContain(POSTHOG_SCRIPT)
    await expect.poll(() => outside).toContain(AHREFS_SCRIPT)

    await page.getByRole('button', { name: 'Change your cookie choice' }).click()
    await expect(banner(page)).toBeVisible()
    await Promise.all([
      page.waitForEvent('load'),
      banner(page).getByRole('button', { name: 'Decline' }).click(),
    ])
    outside.length = 0
    await scriptsHaveRun(page)
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(4_000)
    expect(outside, 'a tracker loaded after Decline').toEqual([])
    expect((await stored(page)).local).toEqual({ 'run-consent': 'declined' })
    // Declined under GPC: nothing left to open, so the button goes.
    await expect(page.getByRole('button', { name: 'Change your cookie choice' })).toHaveCount(0)
  })

  /*
   * Fresh review, 9 Dec 2026: a Decline made before the trackers start (3 s after a load with a
   * stored Accept) needs no reload, so a button asked only once on load stayed, and did nothing. The
   * marker on THIS document proves no reload happened; without it a slow run (trackers started, so
   * a reload) would pass with the fault in place.
   *
   * ⚠️ REDUCED MOTION, SO NO CURTAIN (second fresh review): with the automation flag lifted, the
   * first-arrival curtain plays for about 2.2 s and swallows a tap (`lib/preloader.ts`), which would
   * eat both the click and most of the 3 s this test has.
   */
  test('GPC with an earlier Accept: a Decline before the trackers start hides the button on the same page', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await sendGpc(context)
    await context.addInitScript(() => {
      if (localStorage.getItem('run-consent') === null)
        localStorage.setItem('run-consent', 'accepted')
    })
    await watch(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/privacy')
    await scriptsHaveRun(page)
    await page.evaluate(() => {
      ;(window as unknown as { samePage: boolean }).samePage = true
    })
    const change = page.getByRole('button', { name: 'Change your cookie choice' })
    await change.click()
    await banner(page).getByRole('button', { name: 'Decline' }).click()
    await expect(banner(page)).toHaveCount(0)
    expect(
      await page.evaluate(() => (window as unknown as { samePage?: boolean }).samePage),
      'the page reloaded: the trackers had started, so this run proves nothing',
    ).toBe(true)
    await expect(change, 'a button that can no longer open anything').toHaveCount(0)
  })

  test('GPC, no answer: what trackers stored on an earlier visit is removed on load', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await sendGpc(context)
    await watch(page)
    await page.goto('/')
    await scriptsHaveRun(page)
    await page.evaluate(() => {
      localStorage.setItem('apolloAnonId', 'planted-by-the-test')
      localStorage.setItem('ph_phc_test_posthog', 'planted-by-the-test')
      // biome-ignore lint/suspicious/noDocumentCookie: planting what an earlier Accept left behind
      document.cookie = '_ga=GA1.1.planted-by-the-test; path=/; max-age=3600'
    })
    const gaCookies = async () =>
      (await context.cookies())
        .map((cookie) => cookie.name)
        .filter((name) => name.startsWith('_ga'))
    await expect.poll(gaCookies, 'the plant did not land').toEqual(['_ga'])
    await page.goto('/products')
    await scriptsHaveRun(page)
    await expect.poll(gaCookies, 'a Google cookie outlived GPC').toEqual([])
    await expect.poll(async () => (await stored(page)).local).toEqual({})
  })
})

test.describe('as the live site: Global Privacy Control and the Meta Pixel', () => {
  test.use({ serviceWorkers: 'block' })
  test.beforeEach(async ({ context }) => {
    await liftAutomationGate(context)
    await serveAsLiveSite(context, test.info().project.use.baseURL ?? 'http://localhost:4174')
  })

  /*
   * The required check (task of 9 Dec 2026): on the live address, where Meta would start, a GPC
   * browser fetches NONE of the tracker hosts. The second test is its control: the same page and
   * watcher with a stored Accept does fetch Meta's script, so the silence is real.
   */
  test('GPC: none of the tracker hosts is fetched, Meta included, on two pages and a reload', async ({
    page,
    context,
  }) => {
    await sendGpc(context)
    const outside = await watch(page, { live: true })
    await openAsLiveSite(page, '/')
    await afterCurtain(page)
    await expect(banner(page)).toHaveCount(0)
    await openAsLiveSite(page, '/products')
    await page.waitForLoadState('networkidle')
    await page.reload()
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(5_000)
    await expect(banner(page)).toHaveCount(0)
    expect(outside, 'a GPC browser fetched a tracker host').toEqual([])
    expect(await page.evaluate(() => typeof (window as { fbq?: unknown }).fbq)).toBe('undefined')
    expect(await context.cookies()).toEqual([])
  })

  test('control: the same live page with GPC and a stored Accept does load Meta', async ({
    page,
    context,
  }) => {
    await sendGpc(context)
    await context.addInitScript(() => localStorage.setItem('run-consent', 'accepted'))
    const outside = await watch(page, { live: true })
    await openAsLiveSite(page, '/')
    await expect.poll(() => outside, { timeout: 15_000 }).toContain(META_SCRIPT)
  })
})

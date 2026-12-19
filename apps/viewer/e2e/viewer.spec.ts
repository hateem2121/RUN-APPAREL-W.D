import { expect, test } from '@playwright/test'

test.describe('RUN APPAREL 3D viewer', () => {
  test('direct QR URL loads product with pre-selected colourway', async ({ page }) => {
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Velocity Performance/i)
    await expect(page.getByText('[ COLORWAY 01 / WINE ]')).toBeVisible()
    // NOT "poster-first" any more — changed deliberately on 2026-08-13.
    //
    // The poster used to cover the stage for the whole download. It could never
    // fit: every poster is an opaque WebP with its background baked in at
    // #f0efeb, which on the dark `--bg` (#1c1f18) is a near-white slab. During
    // loading the stage now shows its own blueprint ground plus a readout of real
    // bytes, which is drawn from tokens and therefore correct in both themes.
    //
    // The PROMISE underneath the old assertion is unchanged, and is what this
    // checks: the stage is never blank while the visitor waits. Which of the three
    // is showing depends on the browser — headless Firefox has no WebGL, so it
    // takes the fallback, while Chromium loads the model — and asserting any
    // single one of them makes this a test of the runner's GPU. That mistake is
    // already documented below.
    //
    // It also removes a real flake: the old locator raced the model load, and was
    // measured failing on pristine `main` roughly one run in two.
    //
    // ⚠️ The fallback arm was `.stage__poster-fallback img` until 2026-08-21, when
    // the poster image was removed from the stage — so on Firefox, the only
    // browser that actually takes that arm here, the locator matched nothing and
    // this test failed. The fallback's visible artefact is now the notice, so that
    // is what the third arm names. Prefer a signal the VISITOR gets over one the
    // implementation happens to render: the notice survives changes of medium.
    // `:not([hidden])` matters: .stage__error is mounted UNCONDITIONALLY (a live
    // region has to exist before its text changes to be announced), so a bare
    // class selector matches a hidden element and would make this assertion depend
    // on DOM order rather than on what is on screen.
    await expect(
      page.locator('.stage__loading, .stage__error:not([hidden]), model-viewer').first(),
    ).toBeVisible()

    // The camera buttons are asserted in webgl.spec.ts, NOT here.
    //
    // They only exist when <model-viewer> is mounted, which Stage.tsx gates on
    // canRender3D(). Adding Firefox to the matrix on 2026-08-03 failed this test
    // immediately: headless Firefox has no WebGL context, so the viewer correctly
    // falls back to the poster and there are no camera controls to find.
    //
    // That is the fallback working, not a bug — and this spec runs across four
    // browsers precisely to check what every visitor sees regardless of 3D
    // support. Asserting 3D-only chrome here made it a test of the runner's GPU.
    // Chromium hid that for months by shipping SwiftShader in headless mode.
  })

  test('colourway switch updates URL without a reload', async ({ page }) => {
    await page.goto('/n001/wine')
    await page.evaluate(() => {
      ;(window as unknown as { __noReload: boolean }).__noReload = true
    })
    /**
     * ⚠️ THE ACCESSIBLE NAME IS NOW JUST THE COLOUR — changed 2026-08-14.
     *
     * This used to match `/04\s*Black/i`, because the tab's ordinal was part of
     * its name. It is `aria-hidden` now: the ordinal is POSITIONAL information a
     * screen reader already supplies far better, announcing "tab, 4 of 5", so
     * including it made every tab read "04 Black, tab, 4 of 5". The selected
     * tab was worse — the state dot was `::after { content: "●" }`, and
     * generated content IS included in the accessible name, so it announced as
     * "04 Black ●" on top of `aria-selected`.
     *
     * The number is still VISIBLE, and it is still positional rather than the
     * `sequence` field. Since `lime` joined the fixture on 2026-08-30, Black is
     * both the 5th array entry and sequence 5, so the two agree today and the tab
     * displays 05 — but they are still computed differently, and inserting a
     * colourway between would split them again. The UI never shows a gap; the
     * visible label below still asserts the number.
     */
    await page.getByRole('tab', { name: /^black$/i }).click()
    await expect(page).toHaveURL(/\/n001\/black$/)
    await expect(page.getByText('[ COLORWAY 05 / BLACK ]')).toBeVisible()
    const preserved = await page.evaluate(
      () => (window as unknown as { __noReload?: boolean }).__noReload,
    )
    expect(preserved).toBe(true) // a full reload would have wiped this flag
    // back button returns to wine client-side
    await page.goBack()
    await expect(page).toHaveURL(/\/n001\/wine$/)
    await expect(page.getByText('[ COLORWAY 01 / WINE ]')).toBeVisible()
  })

  test('retired colourway falls back to default with notice and silent URL fix', async ({
    page,
  }) => {
    // `navy` never existed in production; `lime` became a REAL fixture
    // colourway on 2026-08-30, so it no longer reaches this notice.
    await page.goto('/n001/navy')
    await expect(page.getByText(/no longer active/i)).toBeVisible()
    await expect(page).toHaveURL(/\/n001\/wine$/)
    await expect(page.getByText('[ COLORWAY 01 / WINE ]')).toBeVisible()
  })

  // A tag printed with only the product code, or a buyer trimming the URL back
  // to the product, used to land on "reference unavailable" for a product that
  // was published and working.
  test('product-only URL resolves to the default colourway, with no retired notice', async ({
    page,
  }) => {
    await page.goto('/n001')
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Velocity Performance/i)
    await expect(page.getByText('[ COLORWAY 01 / WINE ]')).toBeVisible()
    // The URL is normalised so the page can be shared and bookmarked.
    await expect(page).toHaveURL(/\/n001\/wine$/)
    // Nothing was retired — claiming otherwise tells the buyer a colour has been
    // discontinued when none has.
    await expect(page.getByText(/no longer active/i)).toHaveCount(0)
  })

  // The wordmark pointed at "/", which parses to no route at all and rendered the
  // unavailable page — so the most natural click on the page broke it. It was then
  // a plain <span> from 2026-09-04, and is a link home again from 2026-09-07 (owner
  // decision D5). This test has survived all three states because it asserts the
  // OUTCOME — a click that does not dead-end — rather than the markup of the day.
  test('header wordmark leads to the site, not to the unavailable state', async ({ page }) => {
    // The destination is a different origin, so it is stubbed rather than fetched:
    // a real navigation here would make the suite depend on the live marketing site
    // being up, which is precisely the kind of test that goes red for someone else's
    // reason. The click is still real.
    await page.route('https://wear-run.com/', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><h1>RUN APPAREL</h1>' }),
    )

    await page.goto('/n001/wine')
    const wordmark = page.locator('a.notch__wordmark')
    // ⚠️ Both halves. "/" is the value that rendered UnavailableState, and it is
    // what a future "simplification" back to a same-origin home would reach for.
    await expect(wordmark).toHaveAttribute('href', 'https://wear-run.com')
    await expect(wordmark).not.toHaveAttribute('href', '/')

    await wordmark.click()
    await expect(page.getByText('[ REFERENCE UNAVAILABLE ]')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'RUN APPAREL' })).toBeVisible()
  })

  // A published product with no finished 3D file is the worst state the viewer
  // can be in — the page looks fine and the garment simply never spins. It was
  // also the ONLY failure that reported nothing, because Stage.tsx guarded its
  // diagnostic with `if (glbUrl)`. The fixture product n002 exists purely so this
  // test can fail: without a GLB-less product it could never exercise the path.
  test('a product with no 3D file explains itself AND reports it', async ({ page }) => {
    const diagnostics: string[] = []
    page.on('console', (msg) => {
      if (msg.text().includes('[viewer:')) diagnostics.push(msg.text())
    })

    await page.goto('/n002/wine')
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Sample Without Model/i)
    // The page is otherwise whole.
    //
    // This ASSERTED A POSTER IMAGE until 2026-08-21 (`.stage img` visible), which
    // is why the whole test died on that line the moment the poster was removed —
    // and, worse, why the copy assertion at the bottom was never reached while the
    // copy was wrong. Since 2026-10-02 (VA-03, owner-approved) the stage draws the
    // colour's picture again when 3D cannot run, with the notice kept underneath, and
    // the bottom of this test still proves the notice's words.
    await expect(page.locator('.stage__picture')).toBeVisible()
    // Scoped to the in-page section. Since 2026-08-14 the mobile action bar also
    // says "Email Us" — it had dropped the verb only on the device the product is
    // actually opened with, which was the wrong surface to abbreviate — so an
    // unscoped role query matches two links on a phone viewport.
    await expect(page.locator('.contact').getByRole('link', { name: /email us/i })).toBeVisible()
    // No 3D element at all, and the calm notice instead.
    //
    // The expected copy changed 2026-08-14. "The interactive 3D view could not
    // load here" was false in the commonest case that reaches this string — a
    // lost WebGL context, where the model DID load and was then taken away — and
    // it named "the static reference", which is not a thing the visitor can see.
    // The replacement names what IS on screen and what can still be trusted.
    //
    // It changed AGAIN 2026-08-21, for the same reason a second time: it ended
    // "…showing a photograph of the garment", and the photograph was removed that
    // day. Matching the FIRST clause alone would let that recur silently, so this
    // asserts the whole sentence and a negative on the word that went stale.
    await expect(page.locator('model-viewer')).toHaveCount(0)
    const notice = page.locator('.stage__error')
    await expect(notice).toBeVisible()
    await expect(notice).toHaveText(
      'The 3D view is not available. The colors, fabric and specifications on this page are correct, and you can still send an inquiry below.',
    )
    // Scoped to the stage: unrelated product copy is free to use the word.
    await expect(page.locator('.stage').getByText(/photograph/i)).toHaveCount(0)

    expect(diagnostics.join('\n')).toContain('[viewer:model-missing]')
  })

  // "3D coming soon" (owner decision 2026-10-08, Structure Polo Set): the SAME state as n002 —
  // published, no 3D file — but on purpose. The picture is the page, the note says "coming
  // soon" rather than "not available", and nothing reports a fault. The test above is this
  // one's negative control: one fixture flag apart, it must still raise the alarm.
  test('a garment marked "3D coming soon" shows its picture, a calm note and no alarm', async ({
    page,
  }) => {
    const diagnostics: string[] = []
    page.on('console', (msg) => {
      if (msg.text().includes('[viewer:')) diagnostics.push(msg.text())
    })

    await page.goto('/n003/wine')
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Sample Coming Soon/i)
    await expect(page.locator('model-viewer')).toHaveCount(0)
    // The colour's studio picture, screen-sized copy, IS the garment.
    const picture = page.locator('.stage__picture')
    await expect(picture).toBeVisible()
    await expect(picture).toHaveAttribute('src', /n001-wine-screen\.png$/)
    await expect
      .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0)
    const notice = page.locator('.stage__error')
    await expect(notice).toHaveText(
      'The 3D view of this garment is coming soon. The picture, colors, fabric and specifications on this page are correct, and you can send an inquiry below.',
    )
    await expect(page.locator('.stage').getByText(/not available/i)).toHaveCount(0)
    await expect(page.locator('.contact').getByRole('link', { name: /email us/i })).toBeVisible()
    expect(diagnostics.join('\n')).not.toContain('model-missing')
  })

  test('unknown product shows branded unavailable state', async ({ page }) => {
    await page.goto('/zzz9/none')
    await expect(page.getByText('[ REFERENCE UNAVAILABLE ]')).toBeVisible()
    // The one screen that may say this, because the API said 404. A crash has its own
    // screen since 2026-10-14 (CrashedState), and must not have taken this one's words.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/no longer live/i)
    await expect(page.getByText('[ PAGE ERROR ]')).toHaveCount(0)
    // Shared header navigation stays available on error screens.
    await expect(page.locator('header.notch-shell')).toBeVisible()
    await expect(page.locator('header .notch__wordmark')).toHaveText('RUN APPAREL')
    // One Contact, the menu's last link since 18 Dec 2026 (owner, D60): open ☰ to reach it.
    const contact = page.locator('header a[href="https://wear-run.com/contact#inquiry"]')
    await expect(contact).toHaveCount(1)
    await page.locator('header .notch__menu-btn').click()
    await expect(contact).toBeVisible()
    await page.keyboard.press('Escape')
    // Skip link moves focus to main#main-content.
    const skipLink = page.locator('a.skip-link')
    await expect(skipLink).toHaveAttribute('href', '#main-content')
    await skipLink.focus()
    await skipLink.press('Enter')
    await expect(page.locator('main#main-content')).toBeFocused()
    // The catalogue button was removed here on 2026-09-04 (owner decision). This
    // asserts the removal rather than merely dropping the old assertion. `catalogueUrl`
    // left the payload and the types on 2026-10-25, but a link written by hand would
    // still compile: nothing but this line and src/catalogueLinks.test.ts stops it.
    await expect(page.getByRole('link', { name: /catalogue/i })).toHaveCount(0)
    // Unscoped is correct HERE: the unavailable state renders no action bar, so
    // there is only ever one "Email Us" on this page.
    await expect(page.getByRole('link', { name: /email us/i })).toBeVisible()
    await expect(page.getByRole('link', { name: /whatsapp us/i })).toBeVisible()
    const browse = page.locator('main').getByRole('link', { name: /see products in 3d/i })
    await expect(browse).toBeVisible()
    await expect(browse).toHaveAttribute('href', 'https://wear-run.com/products')
    const robots = page.locator('meta[name="robots"]')
    await expect(robots).toHaveAttribute('content', /noindex/)
  })

  test('unreachable API shows shared chrome, /products recovery link, and tracks garment-error contact clicks', async ({
    page,
    context,
  }) => {
    const trackerHosts = [
      'www.googletagmanager.com',
      'assets.apollo.io',
      'aplo-evnt.com',
      'www.google-analytics.com',
      'region1.google-analytics.com',
    ]
    await context.addInitScript(`Object.defineProperty(Navigator.prototype, 'webdriver', {
      get: () => false,
      configurable: true,
    })`)
    await context.addInitScript(`document.addEventListener('click', (event) => {
      const link = event.target && event.target.closest && event.target.closest('a[href]')
      const href = link ? link.getAttribute('href') : ''
      if (/^(https:\\/\\/wa\\.me\\/|tel:|mailto:)/i.test(href)) event.preventDefault()
    })`)
    await page.route(
      (url) => trackerHosts.includes(url.host) || url.pathname.startsWith('/rw/'),
      (route) => route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
    )
    await page.route('**/api/public/viewer/**', (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"down"}' }),
    )

    await page.goto('/n001/wine')
    await expect(page.getByText('[ TEMPORARILY UNAVAILABLE ]')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/did not load/i)
    await expect(page.locator('header.notch-shell')).toBeVisible()
    await expect(page.locator('header .notch__wordmark')).toHaveText('RUN APPAREL')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)

    // Skip link focuses main#main-content.
    const skipLink = page.locator('a.skip-link')
    await skipLink.focus()
    await skipLink.press('Enter')
    await expect(page.locator('main#main-content')).toBeFocused()

    // Single primary action + secondary /products recovery link.
    await expect(page.locator('main .btn--primary')).toHaveCount(1)
    const browse = page.locator('main').getByRole('link', { name: /see products in 3d/i })
    await expect(browse).toBeVisible()
    await expect(browse).toHaveAttribute('href', 'https://wear-run.com/products')

    // Accept cookies and verify ContactClicks tracks garment-error taps.
    const banner = page.getByRole('region', { name: 'Cookie choice' })
    await expect(banner).toBeVisible()
    await banner.getByRole('button', { name: 'Accept' }).click()
    await expect(banner).toHaveCount(0)

    await page.locator('main a[href^="mailto:"]').click()
    await page.locator('main a[href^="https://wa.me/"]').click()

    await expect
      .poll(
        () =>
          page.evaluate(() =>
            ((window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [])
              .map((entry) => Array.from(entry))
              .filter((args) => args[0] === 'event' && args[1] === 'contact_click')
              .map((args) => args[2]),
          ),
        { timeout: 10_000 },
      )
      .toEqual([
        { method: 'email', place: 'garment-error' },
        { method: 'whatsapp', place: 'garment-error' },
      ])
  })

  test('email and WhatsApp links carry the locked enquiry template', async ({ page }) => {
    await page.goto('/n001/wine')
    const email = page.locator('.contact a', { hasText: 'Email Us' })
    const mailto = await email.getAttribute('href')
    expect(mailto).toContain('mailto:inquiry@wear-run.com')
    expect(mailto).toContain(encodeURIComponent('Product Inquiry: Velocity Performance Tee / Wine'))
    expect(mailto).toContain(
      encodeURIComponent('I am interested in Velocity Performance Tee (N001) in Wine.'),
    )

    const whatsapp = page.locator('.contact a', { hasText: 'WhatsApp Us' })
    const wa = await whatsapp.getAttribute('href')
    expect(wa).toContain('https://wa.me/923361777313?text=')
    expect(wa).toContain(encodeURIComponent('Hello RUN Team,'))
  })

  /**
   * ⚠️ THE TIMEOUTS BELOW WAIT ON A RENDERING OPPORTUNITY, NOT ON OUR CODE, AND
   * REMOVING THEM RE-ARMS A CI-ONLY FLAKE.
   *
   * `setTheme` (src/lib/theme.ts) passes `apply()` — which sets `data-theme` AND
   * writes localStorage — as the update callback of `document.startViewTransition`.
   * The browser runs that callback only after it has captured the outgoing snapshot,
   * so nothing is applied until the page gets a frame.
   *
   * Measured 2026-09-08: ALL FOUR engines take that branch
   * (`startViewTransition=true`, `prefers-reduced-motion=false`), so this is not a
   * WebKit capability gap. It surfaced on webkit alone because that engine, headless
   * and under CI CPU pressure, did not produce the frame inside Playwright's 5s
   * default — first as `2 flaky` (passing on retry) on run 34226292207, then as a
   * hard failure on 34231845965 once twelve jobs were sharing four runners.
   * `- unexpected value "null"` five polls running: never set, not set-then-cleared.
   *
   * This does NOT weaken the assertion. Same attribute, same value, and the reload
   * still proves persistence — only the harness's patience changes, and 5 seconds
   * was never a product requirement. A visitor on a starved machine sees the
   * cross-fade a moment late, which is what a cross-fade is.
   */
  test('theme toggle persists an explicit manual choice', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto('/n001/wine')
    // On a phone the switch is inside the menu (owner, 2026-09-23): open it first.
    // ⚠️ `isVisible()` does NOT wait. Asked before the bar painted, it said "no menu" on
    // CI's WebKit (both attempts, 2026-09-24), so the test waited 30s for a switch shut
    // inside the closed menu. Wait for the bar, then let CSS say which layout it chose —
    // the breakpoint also moves with text size, so a fixed width would be wrong.
    await expect(page.locator('.notch')).toBeVisible()
    const menu = page.getByRole('button', { name: 'Menu', exact: true })
    if (await menu.isVisible()) await menu.click()
    await page.getByRole('button', { name: /switch to dark mode/i }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark', {
      timeout: 15_000,
    })
    // Also written inside the deferred `apply()`, so read it only after the
    // attribute has landed — reading first would race the same frame.
    expect(
      await page.evaluate(() => Object.keys(localStorage)),
      'a press kept more than the one key the privacy page names',
    ).toEqual(['run-theme'])
    const stored = await page.evaluate(() => localStorage.getItem('run-theme'))
    expect(stored).toBe('dark')
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark', {
      timeout: 15_000,
    })
  })

  test('customisation section expands the four build steps', async ({ page }) => {
    await page.goto('/n001/wine')
    const toggle = page.getByRole('button', { name: /how we build your product/i })
    await toggle.click()
    await expect(page.getByText('SHARE YOUR STARTING POINT')).toBeVisible()
    await expect(page.getByText('SAMPLE, REFINE AND PRODUCE')).toBeVisible()
  })

  /**
   * The garment's own description, and the fallback for a garment without one.
   *
   * ⚠️ BOTH BRANCHES, because only one of them was reachable until 2026-08-17.
   * `shortDescription` was added to the CMS, the shared type, the projection and
   * <ProductPanel> that day — and NOTHING in this fixture set one, so every e2e
   * run, and every look at the live site (where no product has been given a
   * description yet), rendered the standard development-reference paragraph. The
   * feature could have been completely broken and the whole suite would have
   * stayed green. That is the "fixture cannot exhibit the failure" pattern
   * CLAUDE.md opens with, reached from the other direction: not a missing failure
   * mode, a missing SUCCESS mode.
   *
   * The fallback half is not padding. Every product that existed before the field
   * was added has none, so it is what the live catalogue shows today — deleting
   * it would silently strip the paragraph from every page.
   */
  test('a product with a description shows it, and one without shows the standard wording', async ({
    page,
  }) => {
    await page.goto('/n001/wine')
    const statement = page.locator('.product-info__statement')
    await expect(statement).toHaveText(/race-fit training tee built for long summer mileage/i)
    // The generic paragraph must be GONE, not merely joined — a description that
    // appends rather than replaces reads as two contradictory openings.
    await expect(statement).not.toHaveText(/development reference, not a finished stock product/i)

    await page.goto('/n002/wine')
    await expect(page.locator('.product-info__statement')).toHaveText(
      /development reference, not a finished stock product/i,
    )
  })

  test('page carries no retail/e-commerce language', async ({ page }) => {
    await page.goto('/n001/wine')
    const body = (await page.locator('body').innerText()).toLowerCase()
    for (const banned of ['add to cart', 'buy now', 'checkout', 'price', 'in stock', 'sale']) {
      expect(body).not.toContain(banned)
    }
  })
})

/**
 * A payload that does not arrive is not a retired garment — audit FA-P-05/FA-P-06.
 *
 * ⚠️ THE ASSERTION THAT MATTERS IS THE NEGATIVE ONE. Until 2026-09-07 a 500 from
 * the CMS and a phone with no signal both rendered the retired-product screen:
 * "THIS REFERENCE IS NO LONGER LIVE — the QR code you scanned points to a garment
 * we no longer show here." It was reached by every visitor holding the garment
 * during any bad minute the CMS had, and there was no retry of any kind.
 *
 * These run in the default project only where they need `navigator.onLine`
 * overridden; the 500 path runs everywhere, because the copy is the product.
 */
test.describe('the payload failed, the garment did not', () => {
  const API = '**/api/public/viewer/**'
  const RETIRED = /no longer live|no longer show here/i

  /*
   * ⚠️ THE SERVICE WORKER IS BLOCKED HERE, AND THE PAGE ASKING AGAIN IS WHY. The second ask
   * comes 2.0–2.5 s after the first (src/lib/api.ts), by which time the offline worker has
   * claimed the page, and from then on WebKit stops passing ANY request to `page.route`
   * (measured in fontSwap.spec.ts, 2026-09-23). Measured again 2026-10-15: in WebKit and
   * mobile Safari the retry reached the fixture server unrouted, so a "permanent" 500 drew
   * the garment and the route counted 1 ask, while Chromium and Firefox counted 2. Blocking
   * the worker changes nothing the API sees: it never answers the garment data
   * (apps/viewer/scripts/sw.mjs answers only /assets/, /meshopt_decoder.js and /env/, and in
   * production the data is on another origin).
   */
  test.describe('when the CMS answers with a server error', () => {
    test.use({ serviceWorkers: 'block' })

    test('a 500 offers a retry, and the retry actually recovers', async ({ page }) => {
      let failing = true
      await page.route(API, async (route) => {
        if (!failing) return route.continue()
        return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' })
      })

      await page.goto('/n001/wine')
      // 10 s, not the default 5: the page asks once more 2.0–2.5 s after a 500 (src/lib/api.ts,
      // issue #189) before it shows this screen.
      await expect(page.getByText('[ TEMPORARILY UNAVAILABLE ]')).toBeVisible({ timeout: 10_000 })
      await expect(page.getByText(RETIRED)).toHaveCount(0)

      // Recovery, end to end: the same page, no reload, the garment arrives.
      failing = false
      await page.getByRole('button', { name: /try again/i }).click()
      await expect(page.getByRole('heading', { name: /velocity performance tee/i })).toBeVisible()
    })

    /*
     * Issue #189: on 2026-10-14 the CMS answered 500 for two garments for about two seconds
     * (a D1 failure on Cloudflare's side), and a request 0.8 s later succeeded. A buyer
     * scanning then should get the garment, not the unavailable screen.
     */
    test('one 500 and then an answer: the garment arrives and the error screen never shows', async ({
      page,
    }) => {
      let calls = 0
      await page.route(API, async (route) => {
        calls += 1
        if (calls === 1) {
          return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' })
        }
        return route.continue()
      })

      await page.goto('/n001/wine')
      await expect.poll(() => calls, { message: 'the page never asked' }).toBeGreaterThan(0)
      // Inside the pause before the second ask: the buyer is still on the loading screen.
      await page.waitForTimeout(1_000)
      await expect(page.getByText('[ TEMPORARILY UNAVAILABLE ]')).toHaveCount(0)

      await expect(page.getByRole('heading', { name: /velocity performance tee/i })).toBeVisible({
        timeout: 10_000,
      })
      await expect(page.getByText('[ TEMPORARILY UNAVAILABLE ]')).toHaveCount(0)
      expect(calls, 'one retry, not a loop').toBe(2)
    })
  })

  test('an offline device is told it is offline, not that the garment is gone', async ({
    page,
  }) => {
    // `navigator.onLine` is overridden rather than using context.setOffline, which
    // is not supported on every engine here — and the shell must still load, which
    // is the whole point: the service worker precaches it, so offline reaches this
    // screen rather than the browser's own error page.
    await page.addInitScript(() => {
      Object.defineProperty(window.navigator, 'onLine', { get: () => false, configurable: true })
    })
    await page.route(API, (route) => route.abort('internetdisconnected'))

    await page.goto('/n001/wine')
    await expect(page.getByText('[ NO CONNECTION ]')).toBeVisible()
    await expect(page.getByText(RETIRED)).toHaveCount(0)
    await expect(page.getByRole('button', { name: /try again/i })).toBeVisible()
  })

  test('it comes back on its own when the connection does', async ({ page }) => {
    let offline = true
    await page.addInitScript(() => {
      Object.defineProperty(window.navigator, 'onLine', {
        // Starts false: `__online` is undefined until the test sets it.
        get: () => (window as unknown as { __online?: boolean }).__online === true,
        configurable: true,
      })
    })
    await page.route(API, async (route) => {
      if (!offline) return route.continue()
      return route.abort('internetdisconnected')
    })

    await page.goto('/n001/wine')
    await expect(page.getByText('[ NO CONNECTION ]')).toBeVisible()

    offline = false
    await page.evaluate(() => {
      ;(window as unknown as { __online?: boolean }).__online = true
      window.dispatchEvent(new Event('online'))
    })

    // No click: the page listens for the browser's own `online` event.
    await expect(page.getByRole('heading', { name: /velocity performance tee/i })).toBeVisible()
  })
})

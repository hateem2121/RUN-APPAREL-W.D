import { FOOTER_FACTS } from '../../../scripts/apply-footer-facts.mjs'
import { SITE_FOOTER_MADE, siteFooterAriaSnapshot } from '../../../packages/shared/src/siteFooter'
import { ruFooter } from '../../../packages/shared/src/siteChrome.ru'
import { readFileSync } from 'node:fs'
import { expect, type Page, test } from './offlineMedia'
import { contrastOf } from '../../../scripts/contrast-rules.mjs'

/**
 * The footer, measured. Every number here was wrong at least once on the design
 * artifact before it was measured: the tab sat inside the slab instead of on its edge,
 * the wordmark ran off the right edge twice, the dimension line wrapped so its ticks
 * bracketed half of what they labelled, and the light snapped to the pointer while the
 * ring was still gliding.
 */

const SLAB = '.site-footer__slab'

/**
 * ⚠️ THE FOOTER WITH THE LIVE SITE'S FACTS, NOT THIS SUITE'S EMPTY DATABASE (home page audit,
 * 2026-10-17). The one-screen and quiet-band tests below passed for weeks on an empty footer while
 * the live one, with its Capacity, Standards, Elsewhere and six marks, measured 1,052–1,146px on a
 * 900px screen. `fixtures/live-footer-facts-2026-12-08.html` is wear-run.com's `.footer-facts` that
 * day, read in Chromium (public text, as the site prints it), with the three video channels and the
 * MOQ line of 2026-12-24. It holds ONLY what the CMS feeds; the link groups, the climate-commitment
 * line and its badge are code, so they stay as this build draws them. Refresh the file when the
 * owner changes the facts. 🟡 A stale copy hides an overflow, twice so far: the October copy, with
 * three older Standards lines, four "What we make" links and the GOTS mark, kept LA-13 green while
 * the live slab was 928px at 768x900 (measured 2026-12-08); and the December copy held its own 7
 * "What we make" links when five more joined on 19 Dec, and kept it green while the live slab was
 * 1,064px at 1440x900 (measured 2026-12-24). So the groups are no longer copied.
 */
async function withLiveFacts(page: Page, say = (text: string) => text) {
  const facts = readFileSync(
    new URL('./fixtures/live-footer-facts-2026-12-08.html', import.meta.url),
    'utf8',
    // `say` puts the claims' plain lines into Russian, as SiteFooter.tsx does on /ru.
  ).replace(/(<li[^>]*>)([^<]+)(<\/li>)/g, (_, open, text, close) => open + say(text) + close)
  await page.locator('.footer-facts').evaluate((el, html) => {
    const own = (selector: string) => el.querySelector(selector)?.outerHTML ?? ''
    const ownLine = own('.footer-block--standards li:last-child')
    const ownBadge = own('.footer-commitment')
    const ownGroups =
      own('.footer-block--made') +
      own('.footer-block--company:not(.footer-block--learn)') +
      own('.footer-block--learn')
    el.innerHTML = html
    el.querySelector('.footer-block--contact')?.insertAdjacentHTML('afterend', ownGroups)
    el.querySelector('.footer-block--standards ul')?.insertAdjacentHTML('beforeend', ownLine)
    el.querySelector('.footer-marks')?.insertAdjacentHTML('beforeend', ownBadge)
  }, facts)
  // The planted condition landed: this build's link groups, the live footer's claim blocks, its
  // four Standards lines and all six marks (five suppliers' and the climate badge).
  await expect(page.locator('.footer-block--made a')).toHaveCount(SITE_FOOTER_MADE.length)
  await expect(page.locator('.footer-block--company')).toHaveCount(2)
  await expect(page.locator('.footer-block--capacity, .footer-block--elsewhere')).toHaveCount(2)
  await expect(page.locator('.footer-block--standards li')).toHaveCount(4)
  await expect(page.locator('.footer-marks img')).toHaveCount(6)
}

/** The window's new size drawn, with the fonts in and the wordmark fitted to it. */
async function resizeTo(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  )
}

/** Playwright sets navigator.webdriver; the cursor honours it, as the viewer's does. */
const liftAutomationGate = (context: { addInitScript: (fn: () => void) => Promise<unknown> }) =>
  context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false })
  })

test.describe('the footer geometry', () => {
  test('the tab is seated on the slab top edge, not inside it', async ({ page }) => {
    await page.goto('/contact')
    const tab = await page.locator('.site-footer__tab').boundingBox()
    const slab = await page.locator(SLAB).boundingBox()
    expect(tab && slab).toBeTruthy()
    // bottom of the tab == top of the slab, to the pixel
    expect(Math.abs((tab?.y ?? 0) + (tab?.height ?? 0) - (slab?.y ?? 0))).toBeLessThanOrEqual(1)
    // and the tab is entirely above it
    expect((tab?.y ?? 0) + (tab?.height ?? 0)).toBeLessThanOrEqual((slab?.y ?? 0) + 1)
  })

  /**
   * ⚠️ THE FACTS RUN THE COLUMN'S WIDTH, FROM ITS LEFT EDGE (polish X23, 2026-10-04). They were a
   * box of up to 640px pushed to the right: on a computer they began about 40% across and left a
   * gap under the big heading. Their rule was an underline for that box, and audit FA-D-02 held
   * it to its content's width when a blank database left one block under it; it is a divider now,
   * across the column like the legal row's under it, with always at least two blocks above it
   * (Contact and "What we make"). Both, measured at each width: the first block starts at the
   * column's left edge, and the facts' rule is as wide as the legal row's.
   */
  test("the facts start at the column's left edge, under a rule as wide as the legal row's", async ({
    page,
  }) => {
    for (const width of [430, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/contact')
      const m = await page.evaluate(() => {
        const box = (selector: string) =>
          document.querySelector(selector)?.getBoundingClientRect() ?? null
        return {
          facts: box('.footer-facts'),
          first: box('.footer-facts > .footer-block'),
          legal: box('.footer-legal'),
          inner: box('.site-footer__inner'),
        }
      })
      expect(
        m.facts && m.first && m.legal && m.inner,
        `${width}px: a footer part is missing`,
      ).toBeTruthy()
      expect(
        Math.abs((m.first?.left ?? 0) - (m.inner?.left ?? 0)),
        `${width}px`,
      ).toBeLessThanOrEqual(1)
      expect(
        Math.abs((m.facts?.width ?? 0) - (m.legal?.width ?? 0)),
        `${width}px`,
      ).toBeLessThanOrEqual(1)
    }
  })

  // Four on a tablet since the Learn group (2026-10-07): with three, Learn stood alone on a row and
  // the one-screen slab overflowed (site.css says why). The garment pages' footer keeps three.
  test('the facts take two columns on a phone, four on a tablet and six from 1280px', async ({
    page,
  }) => {
    for (const [width, tracks] of [
      [390, 2],
      [719, 2],
      [720, 4],
      [1279, 4],
      [1280, 6],
      [1920, 6],
    ] as const) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/contact')
      const m = await page.locator('.footer-facts').evaluate((el) => {
        const contact = el.querySelector('.footer-block--contact')?.getBoundingClientRect()
        const made = el.querySelector('.footer-block--made')?.getBoundingClientRect()
        return {
          tracks: getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length,
          // On a phone Contact spans both columns and "What we make" starts the next row.
          contactWide: (contact?.width ?? 0) > el.getBoundingClientRect().width - 2,
          madeBelow: (made?.top ?? 0) >= (contact?.bottom ?? 0),
        }
      })
      expect(m.tracks, `${width}px`).toBe(tracks)
      expect(m.contactWide, `${width}px: Contact spans the row`).toBe(tracks === 2)
      expect(m.madeBelow, `${width}px: "What we make" is under Contact`).toBe(tracks === 2)
    }
  })

  /*
   * The owner's choice of 2026-12-24, which is what makes the footer one screen tall (LA-13 below).
   * Read down: the first half of the list is the first column. A thirteenth link would open a third
   * column (`repeat(6, auto)`, packages/ui/src/footer.css) and fails here.
   */
  test('"What we make" is two columns read downwards from 1024px, one below', async ({ page }) => {
    await page.goto('/contact')
    for (const [width, columns] of [
      [768, 1],
      [1023, 1],
      [1024, 2],
      [1279, 2],
      [1280, 2],
      [1920, 2],
    ] as const) {
      await resizeTo(page, width, 900)
      const lefts = await page
        .locator('.footer-block--made a')
        .evaluateAll((all) => all.map((a) => Math.round(a.getBoundingClientRect().left)))
      const half = Math.ceil(lefts.length / columns)
      expect(new Set(lefts).size, `${width}px: columns`).toBe(columns)
      expect(new Set(lefts.slice(0, half)).size, `${width}px: first half, one column`).toBe(1)
    }
  })

  // Polish F9 (the owner's Q22): the four category pages from every page's footer.
  test('"What we make" links the four category pages, and each one opens', async ({ page }) => {
    await page.goto('/contact')
    const links = page.locator('.footer-block--made a')
    await expect(links).toHaveCount(SITE_FOOTER_MADE.length)
    expect(await links.evaluateAll((all) => all.map((a) => a.getAttribute('href')))).toEqual(
      SITE_FOOTER_MADE.map((link) => link.href),
    )
    for (const link of SITE_FOOTER_MADE) {
      const response = await page.request.get(link.href)
      expect(response.status(), link.href).toBe(200)
    }
  })

  test('the wordmark spans the slab exactly, cropped only at the bottom', async ({ page }) => {
    await page.goto('/contact')
    await page.locator('.footer-mark').scrollIntoViewIfNeeded()
    const ratio = () =>
      page.locator('.footer-mark').evaluate((el) => {
        const base = el.querySelector('.footer-mark__layer') as HTMLElement
        return base.scrollWidth / el.clientWidth
      })
    // the fit runs after fonts load — poll for the outcome rather than waiting a fixed time
    await expect.poll(ratio).toBeGreaterThan(0.97)
    expect(await ratio()).toBeLessThanOrEqual(1)
  })

  /*
   * A quarter of the wordmark is cut off by the slab's foot (owner, 2026-10-19: "was 1/4 cut … it
   * needs to stay under the pill and cut as well"). The wordmark's box is its line less 0.2em and
   * clips itself (footer.css), because iOS 26.5 Safari grew the slab around anything the wordmark let
   * spill, and the letters stood whole on an iPhone. The base layer is the line the letters are drawn
   * in, so this reads the drawing, not the box. What would have to break: the letters ending at or
   * above the slab's foot (no cut). The iPhone's own failure is checked in the simulator, not here.
   */
  for (const [width, height] of [
    [393, 659],
    [768, 1024],
    [1440, 900],
  ] as const) {
    test(`at ${width}px the slab's foot cuts the wordmark by 0.2em, scrolled to the end`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/contact')
      await page.evaluate(() => document.fonts.ready)
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight }))
      const cut = () =>
        page.locator('.footer-mark').evaluate((el) => {
          const slab = el.closest('.site-footer__slab') as HTMLElement
          const line = el.querySelector('.footer-mark__layer') as HTMLElement
          const size = Number.parseFloat(getComputedStyle(el).fontSize)
          return (line.getBoundingClientRect().bottom - slab.getBoundingClientRect().bottom) / size
        })
      await expect.poll(cut).toBeGreaterThan(0.15)
      expect(await cut()).toBeLessThan(0.25)
    })
  }

  /*
   * On a touch phone the slab's last 20px fade into the colour of Safari's strip under its pill
   * (owner, 2026-10-19: chose the soft fade, phones only; footer.css). What would have to break: the
   * fade missing on a phone (a hard line where the page meets the bar), ending in another colour
   * than the slab's (a seam), or reaching a computer (the owner kept the hard cut there).
   */
  const fadeOf = (page: Page) =>
    page.evaluate(() => {
      const slab = document.querySelector('.site-footer__slab') as HTMLElement
      const after = getComputedStyle(slab, '::after')
      return {
        touch: matchMedia('(hover: none)').matches,
        content: after.content,
        height: after.height,
        image: after.backgroundImage,
        ground: getComputedStyle(slab).backgroundColor,
      }
    })

  test.describe('on a touch phone', () => {
    test.use({ viewport: { width: 393, height: 659 }, hasTouch: true, isMobile: true })
    test("the footer's foot fades into the bar's colour", async ({ page, browserName }) => {
      test.skip(browserName === 'firefox', 'Firefox has no mobile emulation (isMobile)')
      await page.goto('/contact')
      const fade = await fadeOf(page)
      expect(fade.touch, 'the emulated phone reports hover — this test measures nothing').toBe(true)
      expect(fade.content).not.toBe('none')
      expect(fade.height).toBe('20px')
      expect(fade.image, 'the fade ends in another colour than the slab').toContain(fade.ground)
    })
  })

  test('a computer keeps the hard cut, with no fade', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/contact')
    const fade = await fadeOf(page)
    expect(fade.touch).toBe(false)
    expect(fade.content).toBe('none')
  })

  /*
   * ⚠️ UNDER REDUCED MOTION THE WORDMARK SHRANK FOR AS LONG AS THE PAGE WAS OPEN. Found
   * 2026-10-01 by the screenshot suite (visual.spec.ts), live on wear-run.com: 87.9px ->
   * 56.0px in three seconds at 768 wide, and still going. base.css's hard stop gives every
   * element a 0.01ms transition on `all`, so each size FooterWordmark set started a font-size
   * transition; its next measurement read the old size mid-flight, the 0.995 safety margin
   * compounded, and the size change re-fired the ResizeObserver, every frame.
   *
   * The test above could not see it: `scrollWidth` never reports less than the box, so a
   * shrinking wordmark still measured a ratio of 1. This one measures the DRAWN text.
   */
  test('under reduced motion the wordmark holds its size and still spans the slab', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 768, height: 1024 })
    await page.goto('/products')
    const read = () =>
      page.locator('.footer-mark').evaluate((el) => {
        const text = el.querySelector('.footer-mark__layer')?.firstChild
        const range = document.createRange()
        if (text) range.selectNodeContents(text)
        return {
          size: Number.parseFloat(getComputedStyle(el).fontSize),
          span: range.getBoundingClientRect().width / el.clientWidth,
        }
      })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(500)
    const first = await read()
    await page.waitForTimeout(1500)
    const later = await read()
    expect(
      Math.abs(later.size - first.size),
      `the wordmark went ${first.size}px -> ${later.size}px`,
    ).toBeLessThan(0.5)
    expect(later.span, 'the drawn wordmark no longer spans the slab').toBeGreaterThan(0.95)
  })

  test('the dimension line is one row, ticks on the ends of its own text', async ({ page }) => {
    await page.goto('/contact')
    const rows = await page.locator('.footer-dim').evaluate((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size
    })
    expect(rows).toBe(1)
  })

  test('the slab is one full screen from tablet up and content-sized on a phone', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 700 })
    await page.goto('/contact')
    /*
     * ⚠️ READ IN THE PAGE, NOT WITH `boundingBox()`. Measured 2026-09-11 in CI's container
     * (mcr.microsoft.com/playwright:v1.62.1-noble): Firefox's `boundingBox().height` was
     * 699.9998779296875 while the slab's computed height, offsetHeight and
     * getBoundingClientRect().height were all exactly 700; Chromium and WebKit returned 700 from
     * the same call. The box Playwright derives lost a fraction of a pixel; the element did not.
     *
     * The rule is asserted directly too. Here the slab's content is 743px tall, so the height
     * alone would still pass with `min-height: 100svh` deleted.
     */
    const tall = await page.locator(SLAB).evaluate((el) => ({
      height: el.getBoundingClientRect().height,
      minHeight: getComputedStyle(el).minHeight,
    }))
    expect(tall.height).toBeGreaterThanOrEqual(700)
    expect(tall.minHeight, 'the slab no longer reserves one full screen from tablet up').toBe(
      '700px',
    )

    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/contact')
    const phone = await page.locator(SLAB).evaluate((el) => getComputedStyle(el).minHeight)
    expect(phone).toBe('0px')
  })
})

test.describe('claims render only from real values', () => {
  test('no block is ever empty, and no placeholder ever appears', async ({ page }) => {
    await page.goto('/contact')
    // Contact is always present; the other three depend on the CMS. Whatever is present
    // must carry real text — an empty block or an example value is the failure.
    const blocks = page.locator('.footer-block')
    expect(await blocks.count()).toBeGreaterThanOrEqual(1)
    for (let i = 0; i < (await blocks.count()); i++) {
      const items = blocks.nth(i).locator('li')
      expect(await items.count()).toBeGreaterThan(0)
      for (let j = 0; j < (await items.count()); j++) {
        expect((await items.nth(j).innerText()).trim().length).toBeGreaterThan(0)
      }
    }
    // The design mock-up's sample values must never show for a BLANK field. Since 2026-09-29
    // the owner's REAL facts include GOTS, ISO 9001 and "MOQ 50 pieces per style", so those are
    // taken out first (from scripts/apply-footer-facts.mjs, the one source of the real values):
    // a sample word left over is a placeholder, whatever this database holds. CI's is empty.
    let rest = await page.locator('.site-footer').innerText()
    const real = [
      ...FOOTER_FACTS.certifications.map((row) => row.name),
      `MOQ ${FOOTER_FACTS.capacity.moq}`,
    ]
    for (const value of real) rest = rest.split(value.toUpperCase()).join('').split(value).join('')
    expect(rest).not.toMatch(/Oeko|GOTS|ISO 9001|MOQ 50/i)
  })

  test('the clock ticks and the light appears only with hours', async ({ page }) => {
    await page.goto('/contact')
    await expect(page.locator('.footer-clock__time span').first()).not.toHaveText('--:--')
    const hasStatus = (await page.locator('.footer-status').count()) > 0
    const hasHours =
      (await page.locator('.footer-block--capacity li', { hasText: /PKT/ }).count()) > 0
    expect(hasStatus).toBe(hasHours)
  })
})

/*
 * VA-31 — ONE footer on both hosts (visual audit, owner-approved 2026-10-01): the garment pages
 * draw this footer too since 2026-10-02, and apps/viewer/e2e/siteFooter.spec.ts holds theirs to
 * the same template. The template is built from what the garment pages' API answers, so this is
 * also the cross-check that both projections agree: whatever the database holds, the footer the
 * website draws must be the footer the garment pages would draw from the same document.
 */
test.describe('one footer on both hosts (VA-31)', () => {
  test("renders the shared accessibility tree, from the garment pages' own data", async ({
    page,
    request,
  }) => {
    const answer = await request.get('/api/public/viewer/n001/wine')
    expect(answer.status()).toBe(200)
    const { siteSettings } = await answer.json()
    expect(siteSettings.footer, 'the garment API carries the footer').toBeTruthy()
    await page.goto('/products')
    await expect(page.locator('footer.site-footer')).toMatchAriaSnapshot(
      siteFooterAriaSnapshot({
        footer: siteSettings.footer,
        email: siteSettings.email,
        whatsappNumber: siteSettings.whatsappNumber,
        legalLine: siteSettings.legalLine,
        footerLine: siteSettings.footerLine,
      }),
    )
  })

  /*
   * The home page's footer is the website's footer, question, tab and clock included (owner,
   * 2026-10-17: "100% identical across the whole website"; №05's closing ask stays too). From
   * 2026-10-16 (#194) it left those three out. The same full template as /products above, and the
   * class without the short `--no-prompt` shape the garment pages had until 2026-10-17.
   */
  test('on the home page it is the same footer, with its question', async ({ page, request }) => {
    const answer = await request.get('/api/public/viewer/n001/wine')
    expect(answer.status()).toBe(200)
    const { siteSettings } = await answer.json()
    await page.goto('/')
    await expect(page.locator('footer.site-footer')).not.toHaveClass(/site-footer--no-prompt/)
    await expect(page.locator('.site-footer__tab')).toHaveCount(1)
    await expect(page.locator('.footer-q')).toHaveCount(1)
    await expect(page.locator('footer.site-footer')).toMatchAriaSnapshot(
      siteFooterAriaSnapshot({
        footer: siteSettings.footer,
        email: siteSettings.email,
        whatsappNumber: siteSettings.whatsappNumber,
        legalLine: siteSettings.legalLine,
        footerLine: siteSettings.footerLine,
      }),
    )
  })
})

test.describe('the cursor and the glow', () => {
  test('present on a fine pointer once the mouse moves', async ({ page, context }) => {
    await liftAutomationGate(context)
    await page.goto('/contact')
    await expect(page.locator('html')).not.toHaveClass(/has-custom-cursor/)
    await page.mouse.move(300, 300)
    await page.mouse.move(320, 310)
    await expect(page.locator('html')).toHaveClass(/has-custom-cursor/)
    await expect(page.locator('.cursor-dot')).toHaveAttribute('data-hidden', 'false')
    // over a link the ring inflates and fills
    // The bar's own link: the name (every other bar link is in the closed menu since D60).
    await page.locator('.notch__wordmark').hover()
    await expect(page.locator('.cursor-ring')).toHaveAttribute('data-pointer', 'true')
    const t = await page
      .locator('.cursor-ring')
      .evaluate((el) => (el as HTMLElement).style.transform)
    expect(t.indexOf('translate3d')).toBeLessThan(t.indexOf('scale('))

    // and the glow lights inside the slab
    const slab = page.locator(SLAB)
    await slab.scrollIntoViewIfNeeded()
    await page.locator('.footer-block--contact a').first().hover()
    await expect(slab).toHaveAttribute('data-glow', 'true')
    await expect(slab).toHaveAttribute('data-over', 'true')
    await page.locator('.footer-grow').hover()
    await expect(slab).toHaveAttribute('data-over', 'false')
  })

  test('absent under automation, the honest default', async ({ page }) => {
    await page.goto('/contact')
    await page.mouse.move(300, 300)
    await expect(page.locator('.cursor-dot')).toHaveCount(0)
  })

  test('absent under reduced motion', async ({ page, context }) => {
    await liftAutomationGate(context)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/contact')
    await page.mouse.move(300, 300)
    await expect(page.locator('.cursor-dot')).toHaveCount(0)
    await expect(page.locator('.footer-glow').first()).toBeHidden()
    await expect(page.locator('.footer-mark__layer--lit')).toBeHidden()
  })
})

test.describe('the numbers the design audit fixed', () => {
  test('the light rides with the ring, and the hand-off does not flicker inside a block', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    // The clock flows normally until the sweep below pauses it (see the sideways sweep's note).
    await page.clock.install()
    await page.goto('/contact')
    const slab = page.locator(SLAB)
    await slab.scrollIntoViewIfNeeded()
    const box = await slab.boundingBox()
    if (!box) throw new Error('no slab')
    // park, then one big jump; after the ring settles the light must sit ON the ring
    await page.mouse.move(box.x + 200, box.y + 300)
    await page.waitForTimeout(500)
    await page.mouse.move(box.x + 700, box.y + 320)
    await page.waitForTimeout(700)
    const settled = await page.evaluate(() => {
      const slabEl = document.querySelector('.site-footer__slab') as HTMLElement
      const ring = document.querySelector('.cursor-ring') as HTMLElement
      const r = slabEl.getBoundingClientRect()
      const m = /translate3d\(([\d.]+)px, ([\d.]+)px/.exec(ring.style.transform)
      return {
        ringX: m ? Number(m[1]) - r.left : Number.NaN,
        lightX: Number.parseFloat(slabEl.style.getPropertyValue('--gx')),
      }
    })
    expect(Math.abs(settled.ringX - settled.lightX)).toBeLessThanOrEqual(1)

    // Sweep DOWN one block at 3px per frame and count over/off toggles: entering it is the one
    // toggle, and nothing inside it may dim the halo. Until polish X23 this swept a 2×2 and crossed
    // the gap between its rows; since then the facts sit in one row from 1280px
    // (packages/ui/src/footer.css), so on PR #128 (2026-10-05) the sweep crossed no gap and its one
    // extra toggle was the step 1px BELOW the row, where the halo correctly turns off once the 180ms
    // linger runs out on a slow runner (reproduced in CI's image at 250ms a step). It now ends inside.
    // The sideways crossing of the gap BETWEEN two blocks is the next test, on the fake clock.
    // ⚠️ ON THE FAKE CLOCK SINCE 2026-10-05: 3px a 16ms frame, exactly. In real time each step also
    // waited for a page round trip, so the pace was the runner's: ~140ms a step in CI's image, and
    // the ~100 steps outran the 30s test limit in Chromium there (4 of 4, main's code too). Toggles
    // are counted in the page, so no step waits for the test runner.
    const block = await page.locator('.footer-block').first().boundingBox()
    if (!block) throw new Error('no facts block')
    await page.mouse.move(block.x + 60, block.y - 2)
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000)
    await page.clock.runFor(500)
    await page.evaluate((selector) => {
      const watched = document.querySelector(selector) as HTMLElement
      const seen = window as unknown as { toggles?: number; last?: string }
      seen.toggles = 0
      seen.last = watched.dataset.over
      new MutationObserver(() => {
        if (watched.dataset.over !== seen.last) seen.toggles = (seen.toggles ?? 0) + 1
        seen.last = watched.dataset.over
      }).observe(watched, { attributes: true, attributeFilter: ['data-over'] })
    }, SLAB)
    for (let y = block.y - 2; y < block.y + block.height - 2; y += 3) {
      await page.mouse.move(block.x + 60, y)
      await page.clock.runFor(16)
    }
    await page.clock.runFor(1000)
    const toggles = await page.evaluate(() => (window as unknown as { toggles?: number }).toggles)
    // one toggle: the entry. Anything more means the hand-off flickered inside the block.
    expect(toggles).toBeLessThanOrEqual(1)
  })

  /*
   * ⚠️ ON PLAYWRIGHT'S FAKE CLOCK, SO EVERY MACHINE SEES THE SAME FRAMES (2026-10-05). The cursor
   * trails on animation frames and the light lingers on a timer, and the clock owns both (with
   * `performance` and event times; playwright.dev/docs/clock). Driven in real time this sweep's pace
   * was the runner's: "3px a step" took 140ms a step in CI's image, a different crossing on every
   * machine. Here it is 100 px/s exactly, a slow, deliberate hand: 1.6px a 16ms frame. The light
   * is off content for ~240ms crossing the 24px gap between the first two facts blocks (one row
   * from 1280px, polish X23); FooterGlow.tsx's LINGER_MS (300) covers it. At the old 180 the halo
   * dimmed for 59ms here, in both engines: the negative control, run both ways.
   */
  test('a slow sideways sweep across the gap between two blocks never dims the halo', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.clock.install()
    await page.goto('/contact')
    const slab = page.locator(SLAB)
    await slab.scrollIntoViewIfNeeded()
    const [first, second] = await page
      .locator('.footer-block')
      .evaluateAll((blocks) =>
        blocks.slice(0, 2).map((block) => block.getBoundingClientRect().toJSON() as DOMRect),
      )
    if (!first || !second || second.left - first.right < 16) {
      throw new Error('expected two facts blocks side by side, a gap apart, at 1280px')
    }
    const y = Math.max(first.top, second.top) + 20
    // Land on the first block in real time, so the cursor arms and the ring parks on content.
    await page.mouse.move(first.right - 40, y)
    await page.mouse.move(first.right - 30, y)
    await expect(slab).toHaveAttribute('data-over', 'true')

    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000)
    await page.clock.runFor(500)
    await page.evaluate((selector) => {
      const watched = document.querySelector(selector) as HTMLElement
      const seen = window as unknown as { dimmed?: boolean }
      seen.dimmed = false
      new MutationObserver(() => {
        if (watched.dataset.over === 'false') seen.dimmed = true
      }).observe(watched, { attributes: true, attributeFilter: ['data-over'] })
    }, SLAB)
    for (let x = first.right - 30; x <= second.left + 30; x += 1.6) {
      await page.mouse.move(x, y)
      await page.clock.runFor(16)
    }
    await page.clock.runFor(1000)
    expect(
      await page.evaluate(() => (window as unknown as { dimmed?: boolean }).dimmed),
      'the halo dimmed while a slow pointer crossed the gap',
    ).toBe(false)
    await expect(slab).toHaveAttribute('data-over', 'true')
  })

  test('the facts run full width on a phone, and the legal links get the design focus ring', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/contact')
    const facts = await page.locator('.footer-facts').boundingBox()
    const slab = await page.locator(SLAB).boundingBox()
    const pad = await page
      .locator(SLAB)
      .evaluate((el) => Number.parseFloat(getComputedStyle(el).paddingLeft))
    expect(Math.abs((facts?.x ?? 0) - ((slab?.x ?? 0) + pad))).toBeLessThanOrEqual(1)

    await page.locator('.footer-legal a[href="/products"]').focus()
    const outline = await page
      .locator('.footer-legal a[href="/products"]')
      .evaluate((el) => getComputedStyle(el).outlineWidth)
    expect(outline).toBe('2px')
  })

  test('dark mode: muted text clears AA with headroom and the slab has an edge', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto('/contact')
    // Migrated to the shared library: the local lum/parse/ratio
    // trio computed the ratio INSIDE this evaluate callback, which `page.evaluate`
    // serialises into the page — so it could never call an imported function (same rule
    // `scripts/contrast-rules.mjs`'s header states for `measureContrastInPage`). The
    // browser side now returns only the raw colours; `contrastOf` (identical maths —
    // composite fg's own alpha over bg, then WCAG ratio) runs out here instead.
    const raw = await page.locator(SLAB).evaluate((slabEl) => {
      const bg = getComputedStyle(slabEl).backgroundColor
      const label = slabEl.querySelector('.footer-block h3') as HTMLElement
      return {
        labelColor: getComputedStyle(label).color,
        bg,
        borderTop: getComputedStyle(slabEl).borderTopWidth,
      }
    })
    const numbers = { muted: contrastOf(raw.labelColor, raw.bg), borderTop: raw.borderTop }
    expect(numbers.muted).toBeGreaterThanOrEqual(5)
    expect(numbers.borderTop).toBe('1px')
  })
})

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  /**
   * ⚠️ UNTIL 2026-09-11 THIS COULD NOT FAIL FOR THE REASON IN ITS NAME. `Cursor.tsx`
   * refuses on `navigator.webdriver` as well as on a coarse pointer, and this test never
   * lifted the flag — so it measured the automation refusal, and deleting the pointer
   * check left it green. The flag is lifted now and both preconditions are asserted;
   * "present on a fine pointer once the mouse moves" above is the positive control that
   * the cursor can mount at all.
   */
  test('no cursor, no glow, arrow always shown on the tab', async ({ page, context }) => {
    await liftAutomationGate(context)
    await page.goto('/contact')
    expect(
      await page.evaluate(() => ({
        webdriver: navigator.webdriver,
        fine: matchMedia('(hover: hover) and (pointer: fine)').matches,
      })),
      'the webdriver spoof did not land, or this browser still reports a fine pointer',
    ).toEqual({ webdriver: false, fine: false })
    // Hydrated, or "no cursor" only means "no JavaScript yet": the clock reads --:--
    // until the client renders it (FooterClock.tsx).
    await expect(page.locator('.footer-clock__time span').first()).not.toHaveText('--:--')
    await expect(page.locator('.cursor-dot')).toHaveCount(0)
    await expect(page.locator('.footer-glow').first()).toBeHidden()
    await expect(page.locator('.site-footer__tab-arrow')).toHaveCSS('opacity', '1')
  })
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })
  test('every route out still renders, the clock is honest, no cursor', async ({ page }) => {
    // /products: the home page's footer had no tab from 2026-10-16 to 2026-10-17 (D40, D46).
    await page.goto('/products')
    await expect(page.locator('.site-footer__tab')).toHaveAttribute('href', '/contact#inquiry')
    // on /ru/contact the tab points at the email — in the HTML, not a self-link
    await page.goto('/ru/contact')
    await expect(page.locator('.site-footer__tab')).toHaveAttribute('href', /^mailto:/)
    await expect(page.locator('.site-footer__tab')).toHaveAttribute(
      'data-contact-place',
      'footer-tab',
    )
    // on Contact the tab points at the email — in the HTML, not added by a script
    await page.goto('/contact')
    await expect(page.locator('.site-footer__tab')).toHaveAttribute('href', /^mailto:/)
    await expect(page.locator('.footer-legal a[href="/products"]')).toBeVisible()
    await expect(page.locator('.footer-block--contact a[href^="mailto:"]')).toBeVisible()
    // VA-57: the number is READ grouped (ITU-T E.123) while the link keeps the bare digits.
    const whatsapp = page.locator('.footer-block--contact a[href^="https://wa.me/"]')
    await expect(whatsapp).toHaveText('WhatsApp +92 336 1777313 (opens in a new tab)')
    await expect(whatsapp).toHaveAttribute(
      'href',
      /^https:\/\/wa\.me\/923361777313(\?text=[^#]*)?$/,
    )
    await expect(page.locator('.footer-clock__time span').first()).toHaveText('--:--')
    await expect(page.locator('.footer-status')).toHaveCount(0)
    await expect(page.locator('.cursor-dot')).toHaveCount(0)
  })
})

/*
 * ══ the footer's content edge agrees with the page's (D7's own guard, DS-06) ══
 *
 * D7 (`docs/DECISIONS-BETA-WEBSITE.md`) keeps the footer's empty band and fixes the
 * misalignment beside it — "a test asserts the footer's content edge agrees with the
 * page container's at every audited width" is the decision's own guard, which had never
 * been written.
 *
 * ⚠️ `.site-footer__inner` IS NOT NESTED INSIDE A `.site-container` — checked directly
 * (`SiteFooter.tsx`): it sits in `<footer class="site-footer"><div class="site-footer__slab">
 * <div class="site-footer__inner">`, no `.site-container` ancestor anywhere. The original
 * FA-D-01 defect (the footer's left edge drifting up to 370px from the page's own left
 * edge) was therefore always a comparison between the footer's OWN width mechanism
 * (`--site-content`, `site.css:1061-1067` — the same `--site-max`/`--site-gutter` maths
 * `.site-container` uses, computed independently) and `.site-container` as it appears
 * IN THE PAGE'S OWN CONTENT above the footer — not a parent-child relationship. Confirmed
 * by running this test first with `.closest()`: it returned null at every width.
 *
 * ⚠️ `.site-container`'S BORDER-BOX LEFT EDGE IS NOT ITS CONTENT EDGE. It carries its own
 * `padding-inline: var(--site-gutter)` (`site.css:377-382`); `.site-footer__inner` carries
 * NO padding of its own and is already sized to `--site-content` (`--site-max` minus TWO
 * gutters). Comparing raw `getBoundingClientRect().left` on both therefore compares a
 * padding-box to a content-box — measured first without the correction: the gap tracked
 * `--site-gutter` exactly (20 / 38.4 / 51.2 / 64 / 64px at the five audited widths, i.e.
 * `clamp(20px, 5vw, 64px)` itself), which is the padding this correction accounts for.
 */
test.describe("the footer's content edge agrees with the page's (DS-06)", () => {
  test('left edges match at five widths', async ({ page }) => {
    await page.goto('/contact')
    const results: { width: number; gap: number }[] = []
    for (const width of [320, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 })
      const gap = await page.evaluate(() => {
        const inner = document.querySelector('.site-footer__inner') as HTMLElement
        const container = document.querySelector('.site-container') as HTMLElement
        if (!inner || !container) return Number.NaN
        const containerContentLeft =
          container.getBoundingClientRect().left +
          Number.parseFloat(getComputedStyle(container).paddingLeft)
        return Number((inner.getBoundingClientRect().left - containerContentLeft).toFixed(2))
      })
      results.push({ width, gap })
    }

    expect(
      results.some((r) => Number.isNaN(r.gap)),
      `no .site-footer__inner or .site-container to measure: ${JSON.stringify(results)}`,
    ).toBe(false)

    // The measured tolerance: sub-pixel float arithmetic on a flex/margin-auto layout,
    // the same order of magnitude this file's own header note describes for `boundingBox()`.
    const MEASURED_TOLERANCE_PX = 1
    const offenders = results.filter((r) => Math.abs(r.gap) > MEASURED_TOLERANCE_PX)
    expect(
      offenders.map((r) => `${r.width}px: ${r.gap}px gap`),
      `the footer's content edge drifted from the page container's edge`,
    ).toEqual([])
  })
})

/*
 * ══ the footer's quiet band stays inside D7's documented range (DS-09) ══
 *
 * D7 keeps `.footer-grow` (`site.css:1434-1437`) as deliberate empty space, documented at
 * "144-323px depending on width" — never measured by a test. MEASURED here, not assumed.
 *
 * ⚠️ MEASURE AFTER THE WORDMARK'S FIT, NOT BEFORE. `.footer-grow` is `flex: 1 1 auto` in
 * the same slab as `.footer-mark`, whose font-size FooterWordmark.tsx:26-34 refits after
 * `document.fonts.ready` AND on every ResizeObserver tick — so a read straight after
 * `goto`/`setViewportSize`, with no wait for either, races that refit. Both are awaited
 * below before every measurement.
 *
 * ⚠️ THE CEILING NEEDS REAL HEADROOM, MEASURED ON BOTH ENGINES, NOT ONE READING PLUS AN
 * EPSILON. Settled heights at 768px (the tightest of the three widths), waited for as
 * above: chromium 322.92px, firefox 323.9666...px — Firefox's `getBoundingClientRect()`
 * on this flex layout losing a fraction of a pixel, the same class of artefact this
 * file's header comment already names for `boundingBox()`. Repeated 3x on each engine:
 * identical every time, so this is a stable per-engine offset, not a race. 323 is D7's
 * own documented figure; `CEILING_TOLERANCE_PX` below is 2px — genuine headroom above
 * the ~1px artefact actually observed, not the previous 323 + 0.03px margin, which was
 * the same measurement rounded rather than room to move.
 *
 * ⚠️ THE FLOOR WAS 100px FROM POLISH X23 AND F9 (2026-10-04). The footer gained "What we make",
 * a fourth row of links with every database, and with this suite's database the band measured
 * 214, 208 and 126px at 768, 1024 and 1440px (144px was D7's figure from a footer of one block).
 * What D7 kept is the band itself, so the floor is what fails if it goes: removed (0px) or
 * squeezed to its 24px minimum. The live footer, with all five blocks, was at that 24px minimum
 * at every width before X23 (wear-run.com), and with its values drawn into this build it is
 * 24-59px, in a slab 33-219px shorter (docs/DECISIONS-BETA-WEBSITE.md, D7's amendment).
 *
 * ⚠️ 48px SINCE THE COMPANY GROUP REACHED FIVE LINKS (2026-10-07). Every footer link is a 44px
 * row, so Press (the owner's plan, E5) took 44px at every width: 170, 164 and 82px at 768, 1024
 * and 1440px. 48px still fails the band's removal and its 24px minimum, which is what this floor
 * is for, and one more link in the tallest group (to 38px) fails it, so the next link gets a look.
 *
 * ⚠️ 48px EVERYWHERE AGAIN SINCE 2026-12-24. Five product-line links joined "What we make" on 19 Dec
 * and took the band to its 24px minimum on the live site, unseen (`withLiveFacts` says why); in two
 * columns, it is over 48 at every width again.
 */
test.describe("the footer's quiet band stays inside D7's documented range (DS-09)", () => {
  const CEILING_TOLERANCE_PX = 2
  // 850, 899, 1180, 1279 and 1920 since 2026-12-08: the live footer's band was 24px at all but 1920.
  test('height stays within 48-323px across the documented width range', async ({ page }) => {
    await page.goto('/contact')
    await withLiveFacts(page)
    for (const width of [768, 850, 899, 1024, 1180, 1279, 1440, 1920]) {
      await resizeTo(page, width, 900)
      const height = await page
        .locator('.footer-grow')
        .evaluate((el) => el.getBoundingClientRect().height)
      expect(
        height,
        `.footer-grow is ${height}px tall at ${width}px, outside D7's documented 48-323px`,
      ).toBeGreaterThanOrEqual(48)
      expect(
        height,
        `.footer-grow is ${height}px tall at ${width}px, outside D7's documented 48-323px`,
      ).toBeLessThanOrEqual(323 + CEILING_TOLERANCE_PX)
    }
  })
})

/**
 * LA-13 — from 768px up, the footer slab is one full screen (`min-height: 100svh`,
 * `site.css:611-613`). `.site-footer__slab`, not `.site-footer` (the outer element also
 * carries `padding-block-start` for the tab seated above the slab's edge, per the
 * flipped-notch comment above), and it is a MIN-height, so this only holds while content
 * fits inside one screen — which is exactly what the `.footer-grow` tests above already
 * lock in place. With the live facts (`withLiveFacts`), and at 1920, where the outline
 * wordmark, fitted to the width, stood 163px tall until site.css stopped it growing at 1500px.
 *
 * ⚠️ IT DID NOT HOLD FROM 19 TO 24 DEC 2026: the 12 "What we make" links stood in one column, the
 * slab was 1,033, 998, 1,064 and 1,072px on a 900px screen, and this test was green on a saved copy
 * with 7 of them. So it takes the link groups from the build, and it measures what a visitor can
 * meet: a mouse (closer lines) and a finger (44px rows), in English and in Russian, whose longer
 * lines were 911px at 1180 in the first draft of the two columns.
 */
/**
 * Elsewhere in two columns from 768px (owner, 2026-12-08), so the fifth link, the Facebook Page,
 * costs no height; four rows since the three video channels (2026-12-24), and two rows of four from
 * 1024 to 1279px, where it has two columns of the facts to itself. A longer label in the CMS
 * would run into the next column with nothing else to notice. This is that notice. 🟡 It allows only HALF
 * the gap between blocks: the first version allowed all 24px, passed on a Mac with 1px to spare,
 * and failed on CI's Linux browsers, which set "Google Maps ↗" 9px wider (PR #601, 2026-12-08).
 * 899 and 900 are the two sides of the band where the ↗ mark is hidden (`packages/ui/src/footer.css`).
 */
test.describe("Elsewhere's two columns stay inside their own column", () => {
  test('its rows, links apart, and nothing past the gap at 768-1920', async ({ page }) => {
    await page.goto('/contact')
    await withLiveFacts(page)
    for (const [width, rows] of [
      [768, 4],
      [800, 4],
      [899, 4],
      [900, 4],
      [1023, 4],
      [1024, 2],
      [1279, 2],
      [1280, 4],
      [1440, 4],
      [1920, 4],
    ] as const) {
      await resizeTo(page, width, 900)
      const m = await page.locator('.footer-block--elsewhere').evaluate((block) => {
        const b = block.getBoundingClientRect()
        const gridGap = Number.parseFloat(
          getComputedStyle(block.parentElement as Element).columnGap,
        )
        const links = [...block.querySelectorAll('a')].map((a) => a.getBoundingClientRect())
        const tops = [...new Set(links.map((r) => Math.round(r.top)))]
        const spacing = tops.flatMap((top) => {
          const row = links.filter((r) => Math.round(r.top) === top).sort((p, q) => p.left - q.left)
          return row.slice(1).map((r, i) => r.left - (row[i]?.right ?? 0))
        })
        return {
          rows: tops.length,
          furthest: Math.max(...links.map((r) => r.right)),
          limit: b.right + gridGap / 2,
          tightest: Math.min(...spacing),
        }
      })
      expect(m.rows, `Elsewhere uses ${m.rows} rows at ${width}px`).toBe(rows)
      expect(
        m.furthest,
        `an Elsewhere link ends at ${m.furthest}px at ${width}px, past the gap (${m.limit}px)`,
      ).toBeLessThan(m.limit)
      expect(
        m.tightest,
        `two Elsewhere links are ${m.tightest}px apart at ${width}px`,
      ).toBeGreaterThanOrEqual(13.5)
    }
  })
})

test.describe('LA-13 — the footer slab is one screen tall from 768px up, on its side', () => {
  /*
   * An upright screen (768-899 x 900 here) is left out since 17 Dec 2026: there the slab is as tall
   * as its content, and the next test holds its band to D7's floor (owner, amending D7).
   */
  for (const { pointer, row, use } of [
    { pointer: 'a mouse', row: 32, use: {} },
    { pointer: 'a finger', row: 44, use: { hasTouch: true } },
  ]) {
    test.describe(`with ${pointer}`, () => {
      test.use(use)
      for (const [path, say] of [
        ['/contact', undefined],
        ['/ru/contact', ruFooter],
      ] as const) {
        test(`${path}: the slab is one screen at 1024-1920, its links ${row}px tall`, async ({
          page,
        }) => {
          await page.goto(path)
          await withLiveFacts(page, say)
          // The device is the one named: a mouse's 32px rows would hide a finger's overflow.
          expect(
            await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches),
          ).toBe(row === 32)
          // The two sides of each change of layout, and 1180, where Russian overflowed.
          for (const width of [1024, 1180, 1279, 1280, 1440, 1500, 1920]) {
            await resizeTo(page, width, 900)
            const m = await page.evaluate(() => {
              const box = (el: Element) => el.getBoundingClientRect()
              return {
                slab: box(document.querySelector('.site-footer__slab') as Element).height,
                band: box(document.querySelector('.footer-grow') as Element).height,
                row: Math.min(
                  ...[...document.querySelectorAll('.footer-block a')].map((a) => box(a).height),
                ),
              }
            })
            // Half a pixel: WebKit and Firefox lay out in fractions of one.
            expect(Math.abs(m.slab - 900), `the slab is ${m.slab}px at ${width}px`).toBeLessThan(
              0.5,
            )
            expect(m.band, `the band (D7) at ${width}px`).toBeGreaterThanOrEqual(48)
            expect(m.row, `the shortest link row at ${width}px`).toBeCloseTo(row, 0)
          }
        })
      }
    })
  }

  /*
   * ⚠️ AN UPRIGHT TABLET'S FOOTER IS AS TALL AS WHAT IT HOLDS (visual audit, 17 Dec 2026; owner's
   * choice that day, amending D7 for that screen only). As one full 1,024px screen it held the facts
   * at its foot and left 208px of empty band live between "Reply within 24 hours" and the links. The
   * band keeps D7's 48px floor; it is the gap between the reply line and the first link that is read.
   */
  test("an upright tablet's band is D7's 48px floor, not the rest of a screen", async ({
    page,
  }) => {
    await page.goto('/contact')
    await withLiveFacts(page)
    for (const [width, height] of [
      [768, 1024],
      [820, 1180],
      [834, 1194],
    ] as const) {
      await resizeTo(page, width, height)
      const m = await page.evaluate(() => {
        const reply = document.querySelector('.footer-dim')?.getBoundingClientRect()
        const facts = document.querySelector('.footer-facts')?.getBoundingClientRect()
        const band = document.querySelector('.footer-grow')?.getBoundingClientRect()
        return reply && facts && band ? { gap: facts.top - reply.bottom, band: band.height } : null
      })
      expect(m, 'no reply line, facts or band in the footer').not.toBeNull()
      if (!m) return
      expect(m.band, `the band at ${width}x${height}`).toBeCloseTo(48, 0)
      expect(m.gap, `reply line to the links at ${width}x${height}`).toBeLessThanOrEqual(64)
    }
  })

  /*
   * ⚠️ NO BLANK SPACE UNDER THE FOOTER (the owner, said many times; 2026-10-17). At the very end of
   * the page, what a visitor sees at the screen's bottom edge, corners and middle, is the footer's
   * slab, never the page behind it. Phones too: the slab is one screen only from 768px, so this is
   * the check that a phone's last screen also ends on the footer.
   */
  test('at the end of the page the footer reaches the bottom edge, nothing under it', async ({
    page,
  }) => {
    await page.goto('/contact')
    await withLiveFacts(page)
    for (const [width, height] of [
      [390, 844],
      [768, 900],
      [1024, 900],
      [1440, 900],
      [1920, 1080],
    ] as const) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => document.fonts.ready)
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await page.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
      )
      const below = await page.evaluate(() => {
        const w = innerWidth
        const h = innerHeight
        return (
          [
            ['bottom left', 2, h - 1],
            ['bottom middle', w / 2, h - 1],
            ['bottom right', w - 3, h - 1],
          ] as const
        ).flatMap(([where, x, y]) => {
          const first = document.elementFromPoint(x, y)
          return first?.closest('.site-footer__slab') ? [] : [`${where}: ${first?.tagName}`]
        })
      })
      expect(below, `at ${width}px the page shows under the footer`).toEqual([])
    }
  })
})

/**
 * LA-14 — the facts grid renders one block per kind of content that currently exists
 * (`SiteFooter.tsx:94-166`): Contact always renders; Capacity, Standards and Elsewhere are
 * each conditional on a CMS field the owner has not filled today. Asserts the STRUCTURE
 * (each block, when present, is non-empty) and the CURRENT fill count, so filling in one
 * of the other three later is a tracked change this test will flag, not a silent one it
 * masks.
 */
test.describe('LA-14 — the facts grid: structure plus the current fill count', () => {
  test('every rendered block has real content, and the current count is recorded', async ({
    page,
  }, testInfo) => {
    await page.goto('/contact')
    const kinds = ['contact', 'made', 'elsewhere', 'capacity', 'standards']
    const rendered = await page.evaluate((kinds) => {
      return kinds.map((kind) => {
        const block = document.querySelector(`.footer-block--${kind}`)
        if (!block) return { kind, present: false, hasContent: false }
        const items = block.querySelectorAll('li, a')
        return { kind, present: true, hasContent: items.length > 0 }
      })
    }, kinds)

    testInfo.annotations.push({ type: 'LA-14 fill count', description: JSON.stringify(rendered) })

    // Structure: every block that DOES render has real content — never an empty shell.
    for (const block of rendered) {
      if (block.present) {
        expect(block.hasContent, `.footer-block--${block.kind} rendered with no content`).toBe(true)
      }
    }

    // Contact is unconditional — it must always be one of the rendered blocks — and so is
    // "What we make" since polish F9: the four category pages are code, not a CMS claim.
    for (const kind of ['contact', 'made']) {
      const block = rendered.find((b) => b.kind === kind)
      expect(block?.present, `the .footer-block--${kind} block did not render at all`).toBe(true)
    }

    // Current fill count, recorded so a change here is a decision, not a drift: today
    // only Contact renders (the CMS fields behind Capacity/Standards/Elsewhere are blank
    // in this environment's content, per apps/cms/CLAUDE.md's own default-content note).
    const presentCount = rendered.filter((b) => b.present).length
    testInfo.annotations.push({
      type: 'LA-14 present count',
      description: String(presentCount),
    })
  })
})

/**
 * LA-17 — the footer's contact DETAILS stay reachable in print (`@media print`,
 * `site.css:2242`+).
 *
 * ⚠️ NOT `.site-footer__tab` — the print stylesheet deliberately hides it (it is in the
 * screen-only exclusion list alongside `.footer-glow`/`.cursor-ring`, since a CTA button
 * means nothing on paper). `.footer-block--contact` (email, WhatsApp, address) is what
 * survives, and it is not in that list — confirmed by reading the print block before
 * writing this test, rather than assuming "the contact control" means the button.
 */
test.describe('LA-17 — print keeps the contact details', () => {
  test('the footer contact block is present and not display:none under @media print', async ({
    page,
  }) => {
    await page.goto('/contact')
    await page.emulateMedia({ media: 'print' })
    const block = page.locator('.footer-block--contact')
    await expect(block).toBeVisible()
    const display = await block.evaluate((el) => getComputedStyle(el).display)
    expect(display, 'the footer contact block is display:none in print').not.toBe('none')
    // And the screen-only CTA tab IS hidden — the control for this test: if both read as
    // "visible", the probe is not distinguishing print from screen at all.
    await expect(page.locator('.site-footer__tab')).toBeHidden()
  })
})

/**
 * MO-08 — the footer light's LEAVE linger (LINGER_MS in FooterGlow.tsx, 300ms since 2026-10-05),
 * tested standing still. The "hand-off does not flicker" test above proves the ring and the light
 * agree; this is the timing half: after the pointer leaves content and STOPS (no further move,
 * the case `FooterGlow.tsx`'s own comment says needed its own re-scheduled timer, since the cursor
 * bus otherwise only re-fires on movement), `data-over` holds true for the linger and then releases
 * on its own.
 *
 * ⚠️ ON PLAYWRIGHT'S FAKE CLOCK SINCE 2026-10-05, AFTER IT FAILED IN FIREFOX ON EVERY CI RUN. Timed
 * in real time it read 83-141ms in CI's Firefox against at least 150 (first try every run; both tries
 * on main after PR #128, so the deploy was skipped), while Chromium read 182-199. That was a real
 * fault, not the runner: the linger was counted from the last frame the light was seen ON content,
 * which in CI's Firefox (a frame every ~130ms) came well before the light left, or, after the ring
 * had parked, before the move itself. FooterGlow.tsx now counts from the first frame seen OFF
 * content. The clock owns the frames, the timer and `performance` here, so the window below is
 * exact on any machine. The ring starts 4px inside the block's edge, so it leaves on the first frame
 * after the move, as it did between CI's Firefox frames; with the old count the release came on that
 * first frame (the negative control, run both ways).
 */
const LINGER_MS = 300

test.describe('MO-08 — the footer light lingers on content after leaving it', () => {
  test('data-over stays true for the linger, then releases without further movement', async ({
    page,
    context,
  }) => {
    await liftAutomationGate(context)
    await page.clock.install()
    await page.goto('/contact')
    const slab = page.locator(SLAB)
    await slab.scrollIntoViewIfNeeded()

    const contactBox = await page.locator('.footer-block--contact').boundingBox()
    const emptyBox = await page.locator('.footer-grow').boundingBox()
    if (!contactBox || !emptyBox) throw new Error('no content/empty region to measure')

    // Land ON content in real time, so the cursor arms and the trailed ring parks there: 4px
    // inside the block's edge nearest the empty ground, so the ring (22% of the way a frame)
    // leaves the block on the FIRST frame after the move. That is the case the old count got
    // wrong whatever the frame rate: its last frame on content was the one where the ring parked.
    const target = { x: emptyBox.x + emptyBox.width / 2, y: emptyBox.y + emptyBox.height / 2 }
    const clamp = (v: number, low: number, high: number) => Math.min(Math.max(v, low), high)
    const start = {
      x: clamp(target.x, contactBox.x + 4, contactBox.x + contactBox.width - 4),
      y: clamp(target.y, contactBox.y + 4, contactBox.y + contactBox.height - 4),
    }
    if (Math.hypot(target.x - start.x, target.y - start.y) < 40) {
      throw new Error('the empty ground is too close to the block for a first-frame leave')
    }
    await page.mouse.move(contactBox.x + contactBox.width / 2, contactBox.y + contactBox.height / 2)
    await page.mouse.move(start.x, start.y)
    await expect(slab).toHaveAttribute('data-over', 'true')

    // Then stop time, and let the parked ring sit: its last frame ON content is now 500ms old.
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000)
    await page.clock.runFor(500)
    await page.evaluate((selector) => {
      const watched = document.querySelector(selector) as HTMLElement
      const clock = window as unknown as { leaveAt?: number; releasedAt?: number }
      document.addEventListener('pointermove', (event) => {
        clock.leaveAt = event.timeStamp
      })
      new MutationObserver(() => {
        if (watched.dataset.over === 'false') clock.releasedAt ??= performance.now()
      }).observe(watched, { attributes: true, attributeFilter: ['data-over'] })
    }, SLAB)

    // One move to empty ground, then STOP: the linger timer, not further movement, has to carry
    // this to release. Time moves only when the test moves it, a frame at a time.
    await page.mouse.move(target.x, target.y)
    for (let ms = 0; ms < LINGER_MS + 400; ms += 16) await page.clock.runFor(16)
    await expect(slab).toHaveAttribute('data-over', 'false')
    const releasedAfterMs = await page.evaluate(() => {
      const clock = window as unknown as { leaveAt?: number; releasedAt?: number }
      return Math.round((clock.releasedAt ?? Number.NaN) - (clock.leaveAt ?? Number.NaN))
    })

    // Never before the linger (the light leaves content at the earliest on the first frame after
    // the move), and no later than a few frames after it (the trailed ring takes a frame or two to
    // leave the block; it moves 22% of the way each frame).
    expect(releasedAfterMs, `released after ${releasedAfterMs}ms`).toBeGreaterThanOrEqual(LINGER_MS)
    expect(releasedAfterMs, `released after ${releasedAfterMs}ms`).toBeLessThanOrEqual(
      LINGER_MS + 100,
    )
  })
})

/**
 * MO-09 — a footer-hover sweep triggers no MORE layout work than the same sweep over
 * the hero. Same CDP instrument the 2026-09 audit used (`Performance.getMetrics()`'s
 * `LayoutCount`), re-derived rather than copied — the audit's own finding was a footer
 * hover rule with a `width`/`top` transition costing 115 extra layouts; this is the
 * regression test for that class of defect, not a re-assertion of its exact number.
 *
 * ⚠️ BOTH DELTAS MUST BE EXACTLY 0 — not merely equal to each other. A relative-equal
 * fallback would let a real footer-specific regression through as long as it happened
 * to match whatever the hero's own sweep measured that run (plan review edit 11).
 */
test.describe('MO-09 — a footer hover sweep costs no more layout than the hero (LayoutCount)', () => {
  test('60-move sweep over the footer and over the hero both cost 0 extra layouts', async ({
    page,
    context,
    browserName,
  }) => {
    // LayoutCount comes from CDP's Performance domain, which only Chromium has: without this
    // guard the firefox project failed 4/4 at newCDPSession (measured 2026-09-25).
    test.skip(browserName !== 'chromium', 'LayoutCount is read over CDP, which only Chromium has')
    await liftAutomationGate(context)
    const cdp = await context.newCDPSession(page)
    await cdp.send('Performance.enable')

    const layoutCount = async () => {
      const { metrics } = await cdp.send('Performance.getMetrics')
      const metric = metrics.find((m: { name: string; value: number }) => m.name === 'LayoutCount')
      if (!metric) throw new Error('LayoutCount metric not reported by this engine')
      return metric.value
    }

    // Wait until LayoutCount stops moving (three equal reads 100ms apart), not a fixed pause.
    // Measured 2026-09-25: the fixed 50ms warm-ups let a late settling layout (fonts, the
    // wordmark fit) land inside the hero sweep on CI's slower runner — 'hero sweep cost 1
    // layouts' once on CI, and 3 of 10 runs here under a 6x CPU throttle. A page that never
    // goes quiet fails loudly rather than being measured mid-settle.
    const waitForLayoutQuiet = async () => {
      // The gate lifted above also lets the first-arrival curtain run; its leaving is one layout.
      await page.waitForFunction(() => !document.documentElement.hasAttribute('data-preload'))
      let last = await layoutCount()
      let stable = 0
      for (let i = 0; i < 50 && stable < 3; i++) {
        await page.waitForTimeout(100)
        const now = await layoutCount()
        stable = now === last ? stable + 1 : 0
        last = now
      }
      if (stable < 3) throw new Error('LayoutCount never went quiet within 5s')
    }

    const sweep = async (box: { x: number; y: number; width: number; height: number }) => {
      const before = await layoutCount()
      for (let i = 0; i < 60; i++) {
        const x = box.x + (box.width * i) / 60
        const y = box.y + box.height / 2
        await page.mouse.move(x, y)
      }
      const after = await layoutCount()
      return after - before
    }

    await page.goto('/contact')
    // Warm-up: the custom cursor ARMING (the `has-custom-cursor` class on <html>, added on
    // the first pointer move after its dynamically imported component mounts) costs its own
    // one-time layout, unrelated to either region being measured. Spend it here, outside
    // both sweeps. Measured 2026-09-25: one blind move at (10,10) often landed BEFORE the
    // component was listening, so the cursor armed on the hero sweep's first move instead
    // ('hero sweep cost 1 layouts': once on CI, 6 of 6 here at 6x CPU, always at move 0) —
    // the same trap the viewer's "custom cursor mounts" test records. So: wait for the
    // cursor, move until it has armed, then wait for layout to go quiet.
    await page.locator('.cursor-dot').waitFor({ state: 'attached' })
    await expect
      .poll(
        async () => {
          await page.mouse.move(10, 10)
          await page.mouse.move(20, 20)
          return page.evaluate(() =>
            document.documentElement.classList.contains('has-custom-cursor'),
          )
        },
        { message: 'the custom cursor never armed — the sweeps below would measure its arming' },
      )
      .toBe(true)
    await waitForLayoutQuiet()

    const hero = await page.locator('.site-hero').boundingBox()
    if (!hero) throw new Error('no .site-hero to sweep')
    const heroDelta = await sweep(hero)

    const slab = page.locator(SLAB)
    await slab.scrollIntoViewIfNeeded()
    // Same reasoning as the hero warm-up above: the scroll itself, and the cursor's
    // first arrival at a new region's coordinate space, can each cost one settling
    // layout. Spend it here, before this sweep's own "before" reading.
    const settleBox = await slab.boundingBox()
    if (settleBox) await page.mouse.move(settleBox.x + 5, settleBox.y + 5)
    await waitForLayoutQuiet()
    const footer = await slab.boundingBox()
    if (!footer) throw new Error('no footer slab to sweep')
    const footerDelta = await sweep(footer)

    expect(heroDelta, `hero sweep cost ${heroDelta} layouts, expected 0`).toBe(0)
    expect(footerDelta, `footer sweep cost ${footerDelta} layouts, expected 0`).toBe(0)
  })
})

/**
 * MO-18 (site half) — the site's motion affordance inventory: a cursor-following
 * glow, scoped to the footer slab only, nowhere else on the page. The viewer half
 * (exactly dot + ring, nothing wider) is the matching describe in
 * apps/viewer/e2e/audit-guards.spec.ts.
 */
test.describe('MO-18 (site) — the footer glow affordance is scoped to the slab, nowhere else', () => {
  test('.footer-glow exists only inside .site-footer__slab', async ({ page, context }) => {
    await liftAutomationGate(context)
    await page.goto('/contact')
    const counts = await page.evaluate(() => {
      const glows = [...document.querySelectorAll('.footer-glow')]
      return {
        total: glows.length,
        outsideSlab: glows.filter((el) => !el.closest('.site-footer__slab')).length,
        // Anything ELSE glow/beam-shaped outside the footer would be inventory drift.
        otherGlowLike: document.querySelectorAll(
          '[class*="glow"]:not(.footer-glow), [class*="beam"]',
        ).length,
      }
    })
    expect(counts.total, 'no .footer-glow found at all').toBeGreaterThan(0)
    expect(counts.outsideSlab, 'a .footer-glow rendered outside .site-footer__slab').toBe(0)
    expect(
      counts.otherGlowLike,
      `found ${counts.otherGlowLike} glow/beam-like element(s) beyond the footer's — inventory drift`,
    ).toBe(0)
  })
})

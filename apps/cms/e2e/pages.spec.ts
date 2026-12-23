import AxeBuilder from '@axe-core/playwright'
import {
  COMPANY_PAGE_SOURCES,
  FAMILY_PAGE_SOURCES,
  FAQ_PAGE_SOURCES,
  GLOSSARY_PAGE_SOURCES,
  GUIDE_PAGE_SOURCES,
  POLICY_PAGE_SOURCES,
  RU_PAGE_SOURCES,
  VIDEO_PAGE_SOURCES,
} from '../publicViewerHeaders.mjs'
import { RELATIONSHIP } from '../src/lib/companyFacts'
import { FAMILY_PAGES } from '../src/lib/familyPages'
import { RELATIONSHIP_RU } from '../src/lib/faqs.ru'
import { GUIDES } from '../src/lib/guides'
import { expect, test } from './offlineMedia'

/**
 * The public site, loaded in a real browser.
 *
 * ⚠️ EVERY CASE HERE PINS A DEFECT THAT WAS ACTUALLY FOUND, not a hypothetical. The
 * audit's largest finding was that nothing loaded these pages at all: if all three had
 * rendered blank, every gate in CI would have stayed green.
 *
 * ⚠️ THE PRODUCT GALLERY IS DELIBERATELY STATE-TOLERANT. The content helpers fall back
 * to defaults when D1 is unreachable, so the gallery legitimately has two states: cards,
 * or the "references are being updated" message. CI has no seeded local database and
 * a developer's machine does; asserting a card count would fail in one of the two for
 * reasons that are not defects. Each BRANCH is asserted strictly instead, and the one
 * thing both must satisfy — the page is not blank — is asserted unconditionally.
 */

/** The pages a family links to: product-line and capability pages are not home-page family cards. */
const FAMILY_LINKS = FAMILY_PAGES.filter((page) => !page.productLine).map((page) => page.path)

const PAGES = [
  { path: '/', name: 'home', heading: /Made to order/i },
  { path: '/products', name: 'products', heading: /Every garment/i },
  { path: '/contact', name: 'contact', heading: /talk production/i },
  // The first buyer page (2026-09-30): its heading carries the words a buyer searches.
  {
    path: '/custom-teamwear-manufacturer',
    name: 'teamwear buyer page',
    heading: /Private label teamwear and uniforms/i,
  },
  {
    path: '/custom-activewear-manufacturer',
    name: 'sportswear buyer page',
    heading: /Private label activewear/i,
  },
  {
    path: '/custom-outerwear-manufacturer',
    name: 'outerwear buyer page',
    heading: /Private label jackets and outerwear/i,
  },
  {
    path: '/private-label-casual-wear-manufacturer',
    name: 'casual wear buyer page',
    heading: /Private label streetwear and casual wear/i,
  },
  { path: '/guides', name: 'guides index', heading: /Buyer guides/i },
  {
    path: '/guides/how-a-private-label-order-works',
    name: 'order guide',
    heading: /How a private label order works/i,
  },
  { path: '/guides/3d-garment-reference', name: '3D guide', heading: /The 3D garment reference/i },
  {
    path: '/custom-soccer-ball-manufacturer',
    name: 'soccer ball buyer page',
    heading: /Custom soccer balls/i,
  },
  {
    path: '/custom-sports-accessories-manufacturer',
    name: 'accessories buyer page',
    heading: /Custom soccer balls and sports accessories/i,
  },
  {
    path: '/custom-football-kit-manufacturer',
    name: 'football kit buyer page',
    heading: /Custom football kits/i,
  },
  {
    path: '/custom-american-football-uniform-manufacturer',
    name: 'american football uniform buyer page',
    heading: /Custom American football uniforms/i,
  },
  {
    path: '/custom-leggings-and-sports-bra-manufacturer',
    name: 'leggings and sports bra buyer page',
    heading: /Custom leggings and sports bras/i,
  },
  {
    path: '/custom-hoodie-and-tracksuit-manufacturer',
    name: 'hoodie and tracksuit buyer page',
    heading: /Custom hoodies and tracksuits/i,
  },
  {
    path: '/custom-sublimation-sportswear-manufacturer',
    name: 'sublimation sportswear buyer page',
    heading: /Custom sublimation sportswear and jerseys/i,
  },
  {
    path: '/low-moq-sportswear-manufacturer',
    name: 'low-MOQ sportswear buyer page',
    heading: /Custom sportswear at a low MOQ/i,
  },
  {
    path: '/guides/minimum-order-and-samples',
    name: 'minimum order guide',
    heading: /Minimum order and samples/i,
  },
  {
    path: '/guides/garment-printing-methods',
    name: 'printing guide',
    heading: /Garment printing methods/i,
  },
  {
    path: '/guides/sportswear-fabrics-and-weights',
    name: 'fabrics guide',
    heading: /Sportswear fabrics and weights/i,
  },
  {
    path: '/guides/private-label-packaging',
    name: 'packaging guide',
    heading: /Private label packaging/i,
  },
  {
    path: '/guides/shipping-and-import-duties',
    name: 'shipping guide',
    heading: /Shipping and import duties/i,
  },
  // The policies hub and the approved policies (2026-10-07); the anti-harassment page is
  // deliberately absent until its complaints committee exists.
  { path: '/policies', name: 'policies hub', heading: /How we work/i },
  {
    path: '/policies/workplace-conduct',
    name: 'workplace conduct policy',
    heading: /How we treat each other/i,
  },
  {
    path: '/policies/health-and-safety',
    name: 'health and safety policy',
    heading: /Safe work/i,
  },
  {
    path: '/policies/health-and-vaccination',
    name: 'health and vaccination policy',
    heading: /Good health/i,
  },
  {
    path: '/policies/equal-opportunity',
    name: 'equal opportunity policy',
    heading: /Fair chances/i,
  },
  {
    path: '/policies/labor-rights',
    name: 'labor rights policy',
    heading: /Your rights at work/i,
  },
  { path: '/policies/quality', name: 'quality policy', heading: /Checked, at every step/i },
  {
    path: '/policies/environmental',
    name: 'environmental policy',
    heading: /What we use/i,
  },
  // The company pages (2026-10-07); the form joins /careers in Phase 2.
  { path: '/careers', name: 'careers page', heading: /Join a family/i },
  { path: '/community', name: 'community page', heading: /Steady work/i },
  { path: '/press', name: 'press page', heading: /For journalists/i },
  // The about and factory pages (the about-factory build, 2026-10-09).
  { path: '/about', name: 'about page', heading: /SINCE 1889/i },
  {
    path: '/inside-the-factory',
    name: 'factory page',
    heading: /Inside the factory/i,
  },
  // The FAQ and the glossary (2026-10-07).
  { path: '/faq', name: 'FAQ hub', heading: /Questions/i },
  { path: '/faq/orders-and-samples', name: 'FAQ: orders and samples', heading: /Orders/i },
  {
    path: '/faq/quality-and-certifications',
    name: 'FAQ: quality and certifications',
    heading: /Quality/i,
  },
  {
    path: '/faq/shipping-and-importing',
    name: 'FAQ: shipping and importing',
    heading: /Shipping/i,
  },
  { path: '/faq/fabrics-and-printing', name: 'FAQ: fabrics and printing', heading: /Fabrics/i },
  { path: '/faq/working-with-us', name: 'FAQ: working with us', heading: /Working/i },
  { path: '/glossary', name: 'glossary', heading: /Every term/i },
  // The Journal's and the case studies' hubs (2026-10-07): 200 with or without a published entry.
  { path: '/journal', name: 'Journal hub', heading: /Notes from the works/i },
  { path: '/case-studies', name: 'case studies hub', heading: /Proof, not promises/i },
] as const

/*
 * THE RELATIONSHIP SENTENCE, AS A VISITOR AND A CRAWLER GET IT (owner's plan of 2026-12-06). Claude
 * had called RUN "a division of Durus Industries"; the owner chose to say the one sentence whole on
 * About and Press, and in the company data. Read from the drawn page and its JSON-LD, not the source.
 */
test.describe('the relationship sentence on /press and /ru/press', () => {
  for (const [path, sentence] of [
    ['/press', RELATIONSHIP],
    ['/ru/press', RELATIONSHIP_RU],
  ] as const) {
    test(`${path} shows it whole and its company data says it`, async ({ page }) => {
      await page.goto(path)
      // textContent, not innerText: the check is about words, not how CSS draws them.
      const visible = ((await page.locator('main').textContent()) ?? '').replace(/\s+/g, ' ')
      expect(visible, `${path} does not show the sentence whole`).toContain(sentence)
      const data = await page
        .locator('script[type="application/ld+json"]')
        .evaluateAll((tags) => tags.map((tag) => JSON.parse(tag.textContent ?? '{}')))
      const company = data.find((node) => node['@id']?.endsWith('/#organization'))
      expect(company, `${path} carries no company data`).toBeTruthy()
      expect(company.disambiguatingDescription).toBe(sentence)
    })
  }
})

test.describe('every page renders real content', () => {
  for (const page of PAGES) {
    test(`${page.name} is not blank`, async ({ page: browser }) => {
      const response = await browser.goto(page.path)
      expect(response?.status(), `${page.path} did not return 200`).toBe(200)

      // Exactly one h1, and it says what it should — the cheapest possible proof that
      // the server rendered this page rather than an error shell.
      const h1 = browser.locator('h1')
      await expect(h1).toHaveCount(1)
      await expect(h1).toHaveText(page.heading)

      // LA-04: no skipped heading level anywhere on the page (h1's uniqueness is
      // already proven above) — built from the actual sequence, not assumed.
      const levels = await browser.evaluate(() =>
        [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((el) =>
          Number(el.tagName.slice(1)),
        ),
      )
      for (let i = 1; i < levels.length; i++) {
        const current = levels[i]
        const previous = levels[i - 1]
        if (current === undefined || previous === undefined) continue
        expect(
          current - previous,
          `${page.path}: heading level jumps from h${previous} to h${current} (sequence: ${levels})`,
        ).toBeLessThanOrEqual(1)
      }

      // The chrome the layout is responsible for.
      // Products, Guides, About, Case studies, Inside the factory, and Contact, all in the menu
      // (one Contact since 18 Dec 2026, D60). No language link since 2026-11-18 (owner): the phone
      // menu had one from 2026-11-15.
      await expect(browser.locator('.notch__nav a:not([hreflang])')).toHaveCount(6)
      await expect(browser.locator('.notch__nav a[hreflang]')).toHaveCount(0)
      await expect(browser.locator('main#main')).toBeVisible()
      await expect(browser.locator('.site-footer')).toBeVisible()

      // and real prose, not just a skeleton
      const text = (await browser.locator('main').innerText()).trim()
      expect(text.length, 'main rendered almost no text').toBeGreaterThan(120)
    })
  }
})

test.describe('the product gallery', () => {
  test('shows either real cards or the designed empty state, never nothing', async ({ page }) => {
    await page.goto('/products')
    const cards = page.locator('.product-card')
    const count = await cards.count()

    if (count === 0) {
      // The empty state had never been rendered by any test before this one.
      await expect(page.locator('.site-empty')).toBeVisible()
      await expect(page.locator('.site-empty')).toContainText(/being updated/i)
      return
    }

    const first = cards.first()
    await expect(first.locator('.product-card__name')).not.toBeEmpty()

    /*
     * ⚠️ CARDS MUST LINK TO THE GARMENT FOLDER, `/products/<product>/<colour>`. Since the
     * domain move (2026-09-28) the site's Worker hands exactly that shape to the viewer's;
     * the old bare `/<product>/<colour>` would 404 here. Pinned because both sides would
     * otherwise stay green while a buyer met "[ REFERENCE UNAVAILABLE ]".
     */
    const href = await first.locator('a.product-card__link').getAttribute('href')
    expect(href).toMatch(/^https:\/\/[^/]+\/products\/[^/]+\/[^/]+$/)

    // Every card shows a poster OR the placeholder — never an empty box.
    for (let index = 0; index < Math.min(count, 4); index++) {
      const figure = cards.nth(index).locator('.product-card__figure')
      const hasImage = (await figure.locator('img').count()) > 0
      const hasPlaceholder = (await figure.locator('.product-card__placeholder').count()) > 0
      expect(hasImage || hasPlaceholder, `card ${index} figure is empty`).toBe(true)
    }
  })

  /*
   * ⚠️ A LONG COLOUR NAME MUST NOT STRAND ONE DOT ON A LINE OF ITS OWN (2026-09-28). Live at
   * 1280px, "WINE / BLACK" on the X-Milo Pro Bib pushed the fifth dot onto a second row while
   * the other four stayed beside the name. The CI seed's colour names are short, so the
   * test writes a long one into the card itself before measuring. Since polish D3b the name has
   * left the dots' row (it shows above it on an opened ticket), so this holds that it stays out.
   */
  test('keeps a card’s colour dots on one row, whatever the colour is called', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/products')
    const card = page.locator('.product-card', { has: page.locator('.card-gallery__dot') }).first()
    if ((await card.count()) === 0) test.skip(true, 'no card with more than one colour here')
    const tops = await card.evaluate((element) => {
      const name = element.querySelector('.card-gallery__colour')
      if (name) name.textContent = 'LAVENDER / INDIGO'
      return [...element.querySelectorAll('.card-gallery__dot')].map((dot) =>
        Math.round(dot.getBoundingClientRect().top),
      )
    })
    expect(tops.length, 'the card has no dots to measure').toBeGreaterThan(1)
    expect(new Set(tops).size, `dot rows at ${tops.join(', ')}`).toBe(1)
  })

  /*
   * VA-30 (visual audit, owner-approved 2026-10-01): each dot is its colour, the chosen one
   * ringed, and a mouse gets previous / next buttons that wrap round. The CI seed's five
   * colours carry the pipeline's swatches (src/seed/seed.ts), so painted dots are visible here.
   */
  test('paints each dot its colour, rings the chosen one, and steps with the arrows (VA-30)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/products')
    const card = page.locator('.product-card', { has: page.locator('.card-gallery__dot') }).first()
    if ((await card.count()) === 0) test.skip(true, 'no card with more than one colour here')
    const read = () =>
      card.evaluate((element) =>
        [...element.querySelectorAll('.card-gallery__dot')].map((dot) => {
          const style = getComputedStyle(dot, '::before')
          return {
            fill: style.backgroundColor,
            ring: style.outlineColor,
            pressed: dot.getAttribute('aria-pressed') === 'true',
          }
        }),
      )
    const dots = await read()
    const opaque = (colour: string) => !/^rgba\(.*,\s*0\)$|transparent/.test(colour)
    expect(
      dots.map((dot) => opaque(dot.fill)),
      'a dot is not painted its colour',
    ).toEqual(dots.map(() => true))
    expect(new Set(dots.map((dot) => dot.fill)).size, 'two dots share one colour').toBe(dots.length)
    expect(
      dots.map((dot) => opaque(dot.ring)),
      'the ring is not on the chosen dot alone',
    ).toEqual(dots.map((dot) => dot.pressed))

    // The arrows: hidden until a mouse is over the picture, then one colour on, round the end.
    const next = card.locator('.card-gallery__arrow--next')
    const previous = card.locator('.card-gallery__arrow--prev')
    await page.mouse.move(0, 0)
    await expect(next).toHaveCSS('opacity', '0')
    await card.locator('.product-card__figure').hover()
    // ⚠️ AN ARROW SHOWS WHERE IT STAYS (2026-10-05): it used to slide 58px up as the ticket opened.
    const placed = (await next.boundingBox())?.y
    await expect(next).toHaveCSS('opacity', '1')
    await page.waitForTimeout(500)
    expect((await next.boundingBox())?.y, 'the arrow moved after it appeared').toBe(placed)
    // Clicks need the card's script: wait for React to own the button.
    await page.waitForFunction(
      (el) => !!el && Object.keys(el).some((key) => key.startsWith('__reactProps')),
      await next.elementHandle(),
    )
    const pressedAt = async () => (await read()).findIndex((dot) => dot.pressed)
    /*
     * ⚠️ THE RECORDER (2026-10-05). Once, on PR #129's CI (run 37294573866), Firefox lost the first
     * "previous": its trace shows the press dead on the arrow, the arrow still, and the gallery never
     * answering, while the strip's glide from "next" was just starting (~150ms late). It did not recur
     * in ~200 tries in CI's image. If it does, the failure carries every mouse event the page saw and
     * where the strip was, so the next reader can tell a click the browser never sent from one the
     * gallery ignored.
     *
     * ⚠️ AND, SINCE 11 OCT 2026, WHAT THE GALLERY SAW: every scroll and `scrollend` of THIS card's
     * strip and every change of its pressed dot. CI run 38142934506 failed here with only the
     * strip's position at each click, and finding that the glide ended on a reading taken on its
     * way out took a day of probes. The strip is the tested card's own: `document.querySelector`
     * found the page's FIRST strip, which is this card's only while the seed holds one garment.
     */
    await card.evaluate((element) => {
      const log: string[] = []
      ;(window as unknown as { va30: string[] }).va30 = log
      const t0 = performance.now()
      const at = () => `${Math.round(performance.now() - t0)}ms`
      const strip = element.querySelector<HTMLElement>('.card-gallery')
      const position = () => `strip=${Math.round(strip?.scrollLeft ?? -1)}`
      for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
        document.addEventListener(
          type,
          (event) => {
            const on = (event.target as Element).closest('button, a')
            log.push(
              `${at()} ${type} on ${on?.getAttribute('aria-label') ?? on?.className ?? (event.target as Element).nodeName} ${position()}`,
            )
          },
          true,
        )
      }
      for (const type of ['scroll', 'scrollend']) {
        strip?.addEventListener(type, () => log.push(`${at()} ${type} ${position()}`))
      }
      const dots = [...element.querySelectorAll('.card-gallery__dot')]
      new MutationObserver(() => {
        const pressed = dots.findIndex((dot) => dot.getAttribute('aria-pressed') === 'true')
        log.push(`${at()} dot ${pressed} pressed ${position()}`)
      }).observe(element, { subtree: true, attributeFilter: ['aria-pressed'] })
    })
    const recorded = async () =>
      (await page.evaluate(() => (window as unknown as { va30: string[] }).va30)).join('\n')
    await next.click()
    await expect
      .poll(pressedAt, { message: 'next did not move to the second colour' })
      .toBe(1)
      .catch(async (error) => {
        throw new Error(`${error.message}\n${await recorded()}`)
      })
    await previous.click()
    await previous.click()
    await expect
      .poll(pressedAt, { message: 'previous did not wrap from the first colour to the last' })
      .toBe(dots.length - 1)
      .catch(async (error) => {
        throw new Error(`${error.message}\n${await recorded()}`)
      })
  })

  /*
   * VA-08, the gallery-dots half (visual audit 2026-10-02): in high contrast every dot wore a ring,
   * so none looked chosen. Forced colours repaints the COLOUR of every outline (CSS Color
   * Adjustment 1 §3.1) and exempts only a background's transparency, so the transparent ring that
   * each unchosen dot carries became a solid system-colour ring. `site.css` now takes the ring off
   * the unchosen dots and gives the chosen one a 2px solid `Highlight` ring: SHAPE, which forced
   * colours leaves alone, and which is what is asserted. What the colour became is not: it is the
   * user's palette, and only that it is opaque and is not the page's own is read.
   *
   * ⚠️ THE INSTRUMENT CARRIES ITS OWN POSITIVE CONTROL, as the site's other forced-colours test does
   * (`motion.spec.ts`, FA-G-52): a probe styled with two colours no theme uses must come back
   * substituted. WebKit reports `matches: true` for the query under Playwright's emulation without
   * substituting anything (measured 2026-09-24, `apps/viewer/e2e/audit-guards.spec.ts`), so the
   * skip is on the stronger signal. Chromium and Firefox substitute for real.
   */
  // The home page's category cards joined on 23 Dec 2026: all five of their dots were white there.
  for (const [path, cardClass, dotClass] of [
    ['/products', '.product-card', '.card-gallery__dot'],
    ['/', '.family-card', '.family-card__dot'],
  ] as const) {
    test(`in high contrast only the chosen dot of a ${cardClass} wears a ring (VA-08)`, async ({
      page,
      browserName,
    }) => {
      await page.emulateMedia({ forcedColors: 'active' })
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto(path)
      const active = await page.evaluate(() => window.matchMedia('(forced-colors: active)').matches)
      test.skip(!active, `${browserName} does not emulate forced-colors`)
      const card = page.locator(cardClass, { has: page.locator(dotClass) }).first()
      if ((await card.count()) === 0) test.skip(true, 'no card with more than one colour here')

      const measured = await card.evaluate((element, dotClass) => {
        const probe = document.createElement('div')
        probe.textContent = 'probe'
        probe.style.color = 'rgb(1, 2, 3)'
        probe.style.backgroundColor = 'rgb(4, 5, 6)'
        document.body.appendChild(probe)
        const probeStyle = getComputedStyle(probe)
        const control = { color: probeStyle.color, background: probeStyle.backgroundColor }
        probe.remove()
        const dots = [...element.querySelectorAll(dotClass)].map((dot) => {
          const style = getComputedStyle(dot, '::before')
          return {
            pressed: dot.getAttribute('aria-pressed') === 'true',
            style: style.outlineStyle,
            width: style.outlineWidth,
            colour: style.outlineColor,
            keepsItsColour: style.forcedColorAdjust === 'none',
          }
        })
        return { control, dots, ground: getComputedStyle(document.body).backgroundColor }
      }, dotClass)

      test.skip(
        measured.control.color === 'rgb(1, 2, 3)',
        `${browserName} reports forced-colors active but does not substitute colour`,
      )
      expect(measured.control.background, 'forced-colors is not actually applying').not.toBe(
        'rgb(4, 5, 6)',
      )
      expect(measured.dots.length, 'the card has no dots to measure').toBeGreaterThan(1)
      expect(
        measured.dots.every((dot) => dot.keepsItsColour),
        'a dot lost its colour',
      ).toBe(true)
      const chosen = measured.dots.filter((dot) => dot.pressed)
      expect(chosen, 'not exactly one dot is chosen').toHaveLength(1)
      // A ring on the chosen dot alone: the unchosen ones draw no outline at all.
      expect(
        measured.dots.map((dot) => dot.style !== 'none'),
        'a dot other than the chosen one wears a ring',
      ).toEqual(measured.dots.map((dot) => dot.pressed))
      // And that ring is the 2px solid one, in an opaque colour that is not the page's own.
      expect([chosen[0]?.style, chosen[0]?.width]).toEqual(['solid', '2px'])
      expect(chosen[0]?.colour, 'the chosen ring is not an opaque colour').not.toMatch(
        /^rgba\(.*,\s*0\)$|transparent/,
      )
      expect(chosen[0]?.colour, 'the chosen ring is the page colour, and cannot be seen').not.toBe(
        measured.ground,
      )
    })
  }

  /*
   * VA-30, the iPhone swipe. A finger on the picture is a press, and while the whole card
   * scaled to 0.97 under it, iOS Safari dropped the strip's scroll mid-gesture: a slow sideways
   * drag never moved the colour (iOS 26.5 simulator, 2026-10-02, shown both ways). Only the
   * card's text answers a press now; the picture answers with its swipe. Playwright cannot
   * drive a native touch scroll, so this pins the cause.
   */
  test('pressing the picture never shrinks the card; pressing its text does (VA-30)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/products')
    const card = page.locator('.product-card', { has: page.locator('.card-gallery__dot') }).first()
    if ((await card.count()) === 0) test.skip(true, 'no card with more than one colour here')
    const scale = () => card.evaluate((element) => getComputedStyle(element).scale)
    const pressAndRead = async (selector: string) => {
      // On screen first: a press below the fold lands on nothing, and reads as "no press".
      await card.locator(selector).scrollIntoViewIfNeeded()
      // Pointed at first, so an arrow is where it shows (it takes the opened ticket's place).
      await card.locator('.product-card__figure').hover()
      const box = await card.locator(selector).boundingBox()
      if (!box) throw new Error(`no ${selector} to press`)
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.down()
      await page.waitForTimeout(300)
      const pressed = await scale()
      // Away before letting go, so the press never becomes a click that leaves the page.
      await page.mouse.move(2, 2)
      await page.mouse.up()
      return pressed
    }
    expect(
      await pressAndRead('.card-gallery'),
      'the card shrank under a press on its picture',
    ).toBe('none')
    // Stepping through colours is not opening the garment (2026-10-05), as for the dots.
    expect(
      await pressAndRead('.card-gallery__arrow--next'),
      'the card shrank under a press on an arrow',
    ).toBe('none')
    expect(await pressAndRead('.product-card__link'), 'the card ignored a press on its text').toBe(
      '0.97',
    )
  })

  test('hides the arrows on a touch screen, which swipes (VA-30)', async ({
    browser,
    browserName,
  }) => {
    test.skip(browserName === 'firefox', 'Firefox has no mobile emulation in Playwright')
    const context = await browser.newContext({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 390, height: 844 },
    })
    try {
      const page = await context.newPage()
      await page.goto('/products')
      const card = page
        .locator('.product-card', { has: page.locator('.card-gallery__dot') })
        .first()
      if ((await card.count()) === 0) test.skip(true, 'no card with more than one colour here')
      expect(await page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(true)
      await expect(card.locator('.card-gallery__arrow--next')).toBeHidden()
    } finally {
      await context.close()
    }
  })

  test('falls back to the placeholder when every poster fails', async ({ page }) => {
    /*
     * The poster `error` event fires while the HTML is still parsing — BEFORE React
     * hydrates and attaches its handler — so `onError` alone never fires. Measured
     * 2026-09-05 against a forced 404: image broken, React hydrated, no swap. The
     * component detects the already-failed state on mount instead, and this is the case
     * that proves it, in the only place it can be proven: a real browser.
     */
    await page.route('**/api/media/**', (route) => route.fulfill({ status: 404, body: '' }))
    await page.route('**media.wear-run.{help,com}/**', (route) =>
      route.fulfill({ status: 404, body: '' }),
    )
    await page.goto('/products')

    const cards = page.locator('.product-card')
    if ((await cards.count()) === 0) test.skip(true, 'no cards in this environment')

    await cards.first().scrollIntoViewIfNeeded()
    // Not a fixed wait: the swap happens on mount, so poll for the outcome instead.
    await expect(page.locator('.product-card__img')).toHaveCount(0, { timeout: 10_000 })
    await expect(cards.first().locator('.product-card__placeholder')).toBeVisible()
  })
})

/*
 * VA-47 (visual audit 2026-10-02): the guides index listed every guide twice, as a card with its
 * own "Read this guide" button and again as a chip at the foot of the same page: 14 links to 7
 * pages. Each guide is now ONE card whose heading is the link, stretched over the card by
 * `.guide-card__link::after` (site.css); the foot keeps only the buyer pages.
 * `guides/page.test.ts` reads the same promises from the markup; this reads them as a visitor
 * meets them. Reduced motion is emulated, as every layout suite here does, so the page's entrance
 * is not mid-flight when a box is measured.
 */
test.describe('the guides index lists each guide once (VA-47)', () => {
  test('one link per guide, named by its title, nothing interactive inside a card', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/guides')
    await expect(page.locator('.guide-card')).toHaveCount(GUIDES.length)
    for (const guide of GUIDES) {
      await expect(
        page.locator(`main a[href="${guide.path}"]`),
        `${guide.path} is linked more than once on the index`,
      ).toHaveCount(1)
      await expect(
        page.getByRole('link', { name: guide.title, exact: true }),
        `no link is named "${guide.title}"`,
      ).toHaveCount(1)
    }
    await expect(page.locator('.guide-card a')).toHaveCount(GUIDES.length)
    await expect(page.locator('.guide-card button, .guide-card .btn, .guide-card a a')).toHaveCount(
      0,
    )
  })

  test('the whole card is the link: a point on its description reaches it, and a point on the headline does not', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/guides')
    // What link, if any, lies under the middle of an element? A pseudo-element answers as its anchor.
    const linkUnder = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((element) => {
          element.scrollIntoView({ block: 'center' })
          const box = element.getBoundingClientRect()
          const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
          return hit?.closest('a')?.getAttribute('href') ?? null
        })
    const middle = GUIDES[Math.floor(GUIDES.length / 2)]
    if (!middle) throw new Error('there are no guides to look at')
    const description = `.guide-card:has(a[href="${middle.path}"]) .product-card__desc`
    expect(
      await linkUnder(description),
      'a point on the description does not reach the card’s link',
    ).toBe(middle.path)
    // The stretch must stop at its card. Without `position: relative` on the card it would cover
    // the page, and the headline above the grid would open the first guide.
    expect(
      await linkUnder('h1'),
      'the headline lies under a guide link: the stretch escaped its card',
    ).toBeNull()
    // And it is a real click that arrives: on the description, far from the title. Scrolled back
    // first: the headline check above scrolled the page to the top, and `boundingBox` does not
    // scroll, so the click landed below the window and reached nothing (2026-10-02, both engines).
    // `locator.click()` cannot do this job: it would refuse, because the link's overlay is what
    // receives the pointer there, which is the very thing being proven.
    await page.locator(description).scrollIntoViewIfNeeded()
    const box = await page.locator(description).boundingBox()
    if (!box) throw new Error('the description has no box to click')
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await expect(page).toHaveURL(new RegExp(`${middle.path}$`))
  })

  // Named by its own heading since polish X22 (it was "More to read"; four buyer pages are not reading).
  // Expanded 2026-12-12 to include all seven buyer pages (the five family pages plus the two product-line pages).
  test('the foot of the page links the buyer pages and no guide', async ({ page }) => {
    await page.goto('/guides')
    const foot = page.getByRole('navigation', { name: 'What we make' })
    await expect(foot.getByRole('heading', { level: 2, name: 'What we make' })).toBeVisible()
    await expect(foot.locator('a')).toHaveCount(FAMILY_PAGE_SOURCES.length)
    for (const path of FAMILY_PAGE_SOURCES) {
      await expect(foot.locator(`a[href="${path}"]`)).toHaveCount(1)
    }
    for (const guide of GUIDES) await expect(foot.locator(`a[href="${guide.path}"]`)).toHaveCount(0)
  })
})

test.describe('accessibility', () => {
  for (const page of PAGES) {
    test(`${page.name} has no automated violations`, async ({ page: browser }) => {
      await browser.goto(page.path)
      const results = await new AxeBuilder({ page: browser })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()

      // Name the offenders in the failure, or a red run says only "expected 0".
      const summary = results.violations.map((v) => `${v.id} (${v.nodes.length})`).join(', ')
      expect(results.violations, `axe violations: ${summary}`).toEqual([])
    })
  }
})

test.describe('search visibility follows the committed switch: visible since launch', () => {
  /*
   * ⚠️ THIS SERVER READS `SITE_INDEXING` FROM `wrangler.jsonc`, NOT FROM AN EMPTY
   * ENVIRONMENT. Until 2026-09-25 this block said the var was "unset for this server", and
   * it was not: OpenNext hands `next start` the file's `vars` through `getCloudflareContext`,
   * which `searchVisibility()` reads first. Measured when the switch flipped: with
   * `wrangler.jsonc` saying "visible" and no SITE_INDEXING in the environment, the old
   * "defaults to hidden" tests failed 4 of 4. So this block tests what ships. The fail-closed
   * rule (absent, blank or misspelt means hidden) is proven in src/lib/searchVisibility.test.ts.
   *
   * The owner launched the site on 2026-09-25 (tracker L-21): no public page asks to be left
   * out of search, and the sitemap offers every page. Setting the file back to "hidden"
   * turns these red, which is the control.
   */
  // The two CMS hubs included: indexable from day one, even empty (owner, 2026-10-07: "Show them
  // right away", replacing T5's noindex until the first published entry).
  for (const page of PAGES) {
    test(`${page.name} does not carry noindex`, async ({ page: browser }) => {
      await browser.goto(page.path)
      const robots = await browser
        .locator('meta[name="robots"]')
        .evaluateAll((tags) => tags.map((tag) => tag.getAttribute('content') ?? ''))
      expect(robots.filter((content) => /noindex/i.test(content))).toEqual([])
    })
  }

  test('the sitemap lists the five site pages, the buyer pages, the company pages and their Russian twins', async ({
    request,
  }) => {
    const response = await request.get('/sitemap.xml')
    expect(response.status()).toBe(200)
    const locs = [...(await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g)]
      .map((m) => new URL(m[1] ?? '').pathname)
      // A Journal post or case study is listed only while published, and `journal.spec.ts`
      // creates one for a while and removes it; the unit suite holds that
      // (`searchVisibility.test.ts`, `newPagesWiring.test.ts`). The hubs are always listed.
      // A garment colour is listed once the server can read the seeded catalogue, which it can
      // since the e2e step has a Payload secret (2026-10-07); `searchVisibility.test.ts` holds
      // the garment entries, and since 2026-11-16 each garment's Russian twin beside it
      // (`/ru/products/<product>/<colour>`, drawn by the viewer Worker).
      .filter((path) => !/^\/(journal|case-studies)\/./.test(path))
      .filter((path) => !/^(\/ru)?\/products\/[^/]+\/[^/]+$/.test(path))
    expect(locs.sort()).toEqual(
      [
        '/',
        '/contact',
        '/privacy',
        '/products',
        '/terms',
        ...FAMILY_PAGE_SOURCES,
        ...GUIDE_PAGE_SOURCES,
        // The policies hub, seven policies, careers and community (2026-10-07).
        ...POLICY_PAGE_SOURCES,
        ...COMPANY_PAGE_SOURCES,
        // The FAQ hub, four topics and the glossary (2026-10-07).
        ...FAQ_PAGE_SOURCES,
        ...GLOSSARY_PAGE_SOURCES,
        // The two CMS hubs, listed from day one (owner, 2026-10-07).
        '/journal',
        '/case-studies',
        // The soccer balls' film watch pages (owner, 2026-12-11).
        ...VIDEO_PAGE_SOURCES,
        // Each page's Russian twin (2026-11-15); posts and case studies have none.
        ...RU_PAGE_SOURCES,
      ].sort(),
    )
  })

  /**
   * SO-06 — a machine file's CONTENT-TYPE, not just its body. `robots.txt` and
   * `llms.txt` already have this in `findability.spec.ts`'s FA-N-16/17 block;
   * `sitemap.xml` did not. This app's own `withPayload` trap (a header set on a
   * route handler's `Response` can be silently overridden by the LAST matching rule)
   * is exactly why a body-only test is not enough here — the body can be perfect XML
   * while a crawler receives it labelled as something else and declines to parse it.
   */
  test('the sitemap is served as XML, not a web page', async ({ request }) => {
    const response = await request.get('/sitemap.xml')
    expect(response.headers()['content-type']).toContain('application/xml')
  })
})

test.describe('FA-P-09 — the empty gallery is a designed state, reached on purpose', () => {
  /**
   * ⚠️ THE EXISTING CHECK COULD NOT SEE THIS ONE, AND THAT IS THE FINDING. "shows either
   * real cards or the designed empty state" above takes the `count === 0` branch only
   * where the gallery happens to be empty — which is CI, never a developer's machine (10
   * seeded products here, 0 there). So the empty state was asserted in exactly the
   * environment nobody looks at, and the one where it is easy to look never ran it.
   *
   * The families make it reachable deterministically in both: a family with no garments shows
   * the SECOND empty message in its own group on the page (since polish S2, 2026-10-05; behind its
   * filter address until then), the one written because a single message would have been a lie —
   * nothing is "being updated" when the catalogue is fine and this family is simply empty.
   *
   * What "designed" has to mean, or the row is just "some text appeared": the dashed
   * panel, centred in its column (FA-D-03 — it used to hug the left edge with up to 468px
   * of empty column beside it while its own text was centred), naming the family, and
   * offering a way out. Plus the rest of the page still being a page.
   */
  test('an empty family renders the dashed panel, centred, with a route out', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/products')

    const empties = page.locator('section.gallery-group:has(.site-empty)')
    /*
     * The negative control on the FIXTURE, not on the page. If every family has garments
     * there is no empty group to read, and this test would skip quietly forever — which
     * is the failure it was written to remove. Fail instead, and say what to do.
     */
    expect(
      await empties.count(),
      'no family is empty in this environment, so the empty state cannot be reached. ' +
        'Point this test at a fixture that has one rather than letting it skip.',
    ).toBeGreaterThan(0)

    const group = empties.first()
    const familyName = ((await group.locator('h2').textContent()) ?? '').replace('→', '').trim()
    await expect(group.locator('.product-card')).toHaveCount(0)
    const empty = group.locator('.site-empty')
    await expect(empty).toBeVisible()

    // It names THIS family — the generic "being updated" message would be untrue here.
    await expect(empty).toContainText(familyName)
    await expect(empty).toContainText(/email us/i)
    // And its heading is the way to the family's own page.
    await expect(group.locator('h2 a')).toHaveAttribute('href', /^\/[a-z-]+$/)

    const box = await group.evaluate((section) => {
      const panel = section.querySelector('.site-empty') as HTMLElement
      const column = panel.closest('.site-container') as HTMLElement
      const p = panel.getBoundingClientRect()
      const c = column.getBoundingClientRect()
      const style = getComputedStyle(panel)
      return {
        leftGap: Number((p.left - c.left).toFixed(1)),
        rightGap: Number((c.right - p.right).toFixed(1)),
        borderStyle: style.borderTopStyle,
        borderWidth: Number.parseFloat(style.borderTopWidth),
        width: Number(p.width.toFixed(1)),
        columnWidth: Number(c.width.toFixed(1)),
      }
    })
    // The FA-D-03 fix: `margin-inline: auto` on a block that is narrower than its column.
    expect(
      box.columnWidth,
      'the panel fills its column, so centring proves nothing',
    ).toBeGreaterThan(box.width + 20)
    expect(
      Math.abs(box.leftGap - box.rightGap),
      `the panel sits ${box.leftGap}px from the left and ${box.rightGap}px from the right`,
    ).toBeLessThanOrEqual(1)
    expect(box.borderStyle, 'the panel lost its dashed edge').toBe('dashed')
    expect(box.borderWidth).toBeGreaterThanOrEqual(1)

    // and the page is still a page: the jump bar, the header and the footer are all there
    await expect(page.locator('.filter-bar .filter-chip').first()).toBeVisible()
    // Products, Guides, About, Case studies, Inside the factory, and Contact, all in the menu
    // (one Contact since 18 Dec 2026, D60). No language link since 2026-11-18 (owner): the phone
    // menu had one from 2026-11-15.
    await expect(page.locator('.notch__nav a:not([hreflang])')).toHaveCount(6)
    await expect(page.locator('.notch__nav a[hreflang]')).toHaveCount(0)
    await expect(page.locator('.site-footer')).toBeVisible()
  })

  test('the whole catalogue’s empty message is a DIFFERENT sentence from a family’s', async ({
    page,
  }) => {
    /*
     * One is unreachable in whichever environment this runs in, so the two are compared through
     * the rendered page: whichever is live here must not be the other one's wording. It pins the
     * decision products/page.tsx records — a single message would have been a lie for an empty
     * family, when nothing is "being updated".
     */
    await page.goto('/products')
    const cards = await page.locator('.product-card').count()
    if (cards === 0) {
      await expect(page.locator('.site-empty')).toContainText(/being updated/i)
      await expect(page.locator('.site-empty')).not.toContainText(/yet —/i)
      return
    }
    const empty = page.locator('section.gallery-group .site-empty').first()
    await expect(empty).toContainText(/still being built/i)
    await expect(empty).not.toContainText(/being updated/i)
  })
})

/**
 * The buyer pages (2026-09-30). `src/lib/familyPages.test.ts` proves the wiring from the
 * source; this proves what a search engine is actually SERVED: the canonical, the title,
 * the question data matching the questions on the page, and a way in from the home page.
 */
test.describe('the teamwear buyer page, as a search engine receives it', () => {
  const PATH = '/custom-teamwear-manufacturer'

  test('the raw HTML carries its own title, description, canonical and one h1', async ({
    request,
  }) => {
    const html = await (await request.get(PATH)).text()
    expect(html).toMatch(
      /<title>Private Label Teamwear Manufacturer Pakistan \| RUN APPAREL<\/title>/,
    )
    expect(html.match(/<h1\b/g) ?? []).toHaveLength(1)
    expect(html).toMatch(/<link rel="canonical" href="[^"]*\/custom-teamwear-manufacturer"/)
    const description = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? ''
    expect(description).toContain('50 pieces per style')
    expect(description.length).toBeLessThanOrEqual(160)
  })

  test('the question data is the questions on the page, word for word', async ({ page }) => {
    await page.goto(PATH)
    const blocks = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((tags) => tags.map((tag) => JSON.parse(tag.textContent ?? '{}')))
    const faq = blocks.find((block) => block['@type'] === 'FAQPage')
    expect(faq, 'no FAQPage data on the page').toBeTruthy()
    expect(faq.mainEntity.length).toBeGreaterThan(0)
    // textContent, not innerText: the comparison is about words, not how CSS draws them.
    const visible = ((await page.locator('main').textContent()) ?? '').replace(/\s+/g, ' ')
    for (const entry of faq.mainEntity) {
      expect(visible, `the page does not show the question "${entry.name}"`).toContain(entry.name)
      expect(visible, `the page does not show the answer to "${entry.name}"`).toContain(
        entry.acceptedAnswer.text,
      )
    }
    expect(blocks.some((block) => block['@type'] === 'BreadcrumbList')).toBe(true)
  })

  test('the home page family card leads to it, and it leads to the inquiry form', async ({
    page,
  }) => {
    await page.goto('/')
    for (const path of FAMILY_LINKS) {
      await expect(page.locator(`.family-card__link[href="${path}"]`)).toHaveCount(1)
    }
    await page.goto(PATH)
    const action = page.locator('.site-hero .btn--primary')
    await expect(action).toHaveText('Start a conversation')
    await expect(action).toHaveAttribute('href', '/contact#inquiry-family-teamwear-uniforms')
  })
})

/*
 * Polish X27 (2026-10-04): buyers abroad read with the browser's Translate, which could turn
 * "RUN APPAREL" into "LAUF BEKLEIDUNG" and rename a garment or its code. Those carry
 * `translate="no"`; the words around them still translate.
 */
test.describe('X27 — the names are never machine-translated', () => {
  test('the wordmark, the footer mark and legal line, and every card name and code', async ({
    page,
  }) => {
    await page.goto('/products')
    await expect(page.locator('.notch__wordmark')).toHaveAttribute('translate', 'no')
    await expect(page.locator('.footer-mark')).toHaveAttribute('translate', 'no')
    const cards = page.locator('.product-card')
    if ((await cards.count()) === 0) {
      if (process.env.CI) throw new Error('CI seeds a published garment, so /products shows a card')
      test.skip(true, 'no published garment in this local database')
    }
    const card = cards.first()
    await expect(card.locator('.product-card__name')).toHaveAttribute('translate', 'no')
    await expect(card.locator('.product-card__meta [translate="no"]')).toHaveCount(1)
    // The control: the paragraph about the garment is left to translate.
    await expect(page.locator('.site-lede').first()).not.toHaveAttribute('translate', 'no')
  })
})

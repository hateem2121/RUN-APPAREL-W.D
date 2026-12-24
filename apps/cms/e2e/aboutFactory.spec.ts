import AxeBuilder from '@axe-core/playwright'
import { ABOUT_PAGE } from '../src/lib/aboutPages'
import { RELATIONSHIP } from '../src/lib/companyFacts'
import { RELATIONSHIP_RU } from '../src/lib/faqs.ru'
import { PRELOADER_CEILING_MS, PRELOADER_FINISH_MS, PRELOADER_HOLD_MS } from '../src/lib/preloader'
import { expect, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * The about and factory pages (the about-factory build, 2026-10-09), in a real browser: what a
 * buyer would see broken.
 *
 * ⚠️ THE STAGE ROWS ARE MEASURED, NOT READ FROM site.css. The first build declared two columns
 * from 900px and drew them inside 584px at 1440px: each stage is an `<li>`, and the site caps every
 * `p, li` at the reading measure (34.362em), so the walkthrough sat in the left half of the page
 * with 280px photos. Only a picture showed it.
 */
test.describe('the factory page', () => {
  for (const width of [900, 1440, 1920]) {
    test(`each stage row spans the walkthrough at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/inside-the-factory')
      const list = await page.locator('.factory-stages').boundingBox()
      const rows = await page
        .locator('.factory-stage')
        .evaluateAll((all) => all.map((row) => row.getBoundingClientRect().width))
      if (!list) throw new Error('the walkthrough was not drawn')
      expect(rows, 'no stage rows were drawn, so nothing was measured').toHaveLength(5)
      for (const row of rows) expect(row).toBeCloseTo(list.width, 0)
    })
  }

  test('a stage with several photos sets them side by side at 1440px', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/inside-the-factory')
    // Stage 5 has four photos; one column made them a tower four photos tall.
    const tops = await page
      .locator('.factory-stage')
      .nth(4)
      .locator('.photo-figure')
      .evaluateAll((all) => all.map((figure) => Math.round(figure.getBoundingClientRect().top)))
    expect(tops, 'stage 5 drew no photos, so nothing was measured').toHaveLength(4)
    expect(new Set(tops).size, `photo tops ${tops.join(', ')}`).toBeLessThan(4)
  })

  /*
   * ⚠️ NO GALLERY PHOTO IS CUT AT THE COLUMN BREAK (26 Nov 2026, found live in WebKit at 1440px).
   * The gallery flows down two CSS columns, and WebKit ignores `break-inside: avoid` on a grid's
   * items there (closest report: bugs.webkit.org 266965): Quality Control's pair of tall photos was
   * split, 329px at the foot of the left column and the last 66px at the top of the right, while
   * Chromium kept them whole. A piece is one of the box's fragments with a height; WebKit also
   * reports empty 0px ones, which draw nothing.
   */
  for (const width of [1100, 1440, 1920]) {
    test(`every gallery photo is drawn whole in its column at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/inside-the-factory')
      const photos = await page.locator('.factory-gallery__open').evaluateAll((links) =>
        links.map((link) => ({
          shape: link.getAttribute('data-shape'),
          pieces: [...link.getClientRects()].filter((rect) => rect.height > 0.5).length,
          top: Math.round(link.getBoundingClientRect().top),
        })),
      )
      expect(photos.length, 'the gallery drew no photos, so nothing was measured').toBeGreaterThan(
        5,
      )
      expect(
        photos.filter((photo) => photo.pieces !== 1),
        'a gallery photo drawn in more than one piece',
      ).toEqual([])
      // Not vacuous: tall photos are still drawn side by side (two or more sharing a top). At least
      // one pair, not exactly one: the gallery gained three tall photos on 2026-12-09 (embroidery,
      // the seam check, the specimen rack), and WebKit then set three pairs across (CI, 1100px:
      // tops 5109, 5109, 7293, 7587, 7587, 5109, 9549) where it had set one.
      const singles = photos.filter((photo) => photo.shape === 'single')
      const tops = singles.map((photo) => photo.top)
      expect(
        tops.length - new Set(tops).size,
        `tall photo tops ${tops.join(', ')}`,
      ).toBeGreaterThanOrEqual(1)
    })
  }
})

/**
 * The /about page, version A (owner, 2026-12-24). Until that day its hero and its timeline held the
 * screen still while their words slid off it; `aboutScroll.spec.ts` scrolls the page for that. These
 * read the page as it stands: what is on the first screen, what is beside what, and what stays away.
 */
test.describe('the /about page, version A', () => {
  // 664px is what an iPhone's Safari shows of its 844 with both bars out.
  for (const [width, height] of [
    [390, 664],
    [390, 844],
    [1440, 700],
    [1440, 900],
  ] as const) {
    test(`the headline, the works and a way to write are on the first screen at ${width}x${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/about')
      const button = page.locator('.about-hero .btn--primary')
      await expect(button).toBeInViewport({ ratio: 1 })
      await expect(page.locator('.about-hero h1')).toBeInViewport({ ratio: 1 })
      await expect(page.locator('.about-hero__photo img')).toBeInViewport({ ratio: 0.9 })
      // Not behind the bar that floats over the page.
      const covered = await button.evaluate((element) => {
        const box = element.getBoundingClientRect()
        const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        return !(top && element.contains(top))
      })
      expect(covered, 'something lies over the button').toBe(false)
    })
  }

  // Motion allowed, where the old page stuck: a box that sticks is how its words came to slide.
  test('nothing in the page is held still while it scrolls', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/about')
      const held = await page
        .locator('main *')
        .evaluateAll((all) =>
          all
            .filter((element) => ['sticky', 'fixed'].includes(getComputedStyle(element).position))
            .map((element) => element.className),
        )
      expect(held, `at ${width}px`).toEqual([])
    }
  })

  test('nothing scrolls sideways at 320px, and the byline is under the opening paragraph', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 })
    await page.goto('/about')
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(sideways).toBeLessThanOrEqual(0)
    const lead = await page.locator('.about-lead').boundingBox()
    const byline = await page.locator('main .page-byline').boundingBox()
    if (!lead || !byline) throw new Error('the opening paragraph or the byline was not drawn')
    expect(byline.y).toBeGreaterThan(lead.y + lead.height - 1)
  })

  test('each of today’s numbers stands under its own photo, on one line', async ({ page }) => {
    for (const width of [320, 390, 834, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/about')
      const items = await page.locator('.about-floor__item').evaluateAll((all) =>
        all.map((item) => {
          const photo = item.querySelector('img')?.getBoundingClientRect()
          const value = item.querySelector('strong')
          const range = document.createRange()
          if (value) range.selectNodeContents(value)
          const box = value?.getBoundingClientRect()
          return {
            value: value?.textContent,
            under: Boolean(photo && box && box.top >= photo.bottom && box.top < photo.bottom + 40),
            inside: Boolean(photo && box && box.left >= photo.left - 1 && box.right <= photo.right),
            lines: range.getClientRects().length,
          }
        }),
      )
      expect(items).toEqual(
        ABOUT_PAGE.floor.figures.map(({ value }) => ({
          value,
          under: true,
          inside: true,
          lines: 1,
        })),
      )
    }
  })

  /*
   * The look-and-feel audit of 2026-11-28 (owner: the page "feels like AI slop") took out the mission
   * quote, the word strip, the six-figure band, the facts table and the three department cards. The
   * numbers came back on 2026-12-24 as captions of photos; those blocks did not.
   */
  for (const path of ['/about', '/ru/about']) {
    test(`${path}: the blocks removed on 28 November stay out, and one way into the factory`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(path)
      const main = page.locator('main')
      await expect(main.locator('h1')).toHaveCount(1)
      for (const gone of [
        '.marquee',
        '.facts-grid',
        '.about-table',
        '[data-quote]',
        '.about-people__card',
        '.about-timeline',
      ])
        await expect(main.locator(gone), `${gone} is still drawn`).toHaveCount(0)
      await expect(main).not.toContainText(/ecosystem|экосистем|система сертификации/i)
      await expect(main.locator('a[href$="/inside-the-factory"]')).toHaveCount(1)
      // The post on why RUN APPAREL began: English only, so both pages open the same address.
      await expect(
        main.locator('a[href="/journal/why-we-started-run-apparel"]'),
        'the way to the journal post',
      ).toHaveCount(1)
    })
  }

  test('the four generations share a row on a computer and a column on a phone', async ({
    page,
  }) => {
    const steps = page.locator('ol.about-family > li')
    const boxes = () =>
      steps.evaluateAll((all) =>
        all.map((step) => {
          const { left, top } = step.getBoundingClientRect()
          const photo = step.querySelector('img')?.getBoundingClientRect()
          return {
            left: Math.round(left),
            top: Math.round(top),
            photo: Math.round(photo?.top ?? 0),
          }
        }),
      )
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/about')
    await expect(steps.locator('.about-family__name')).toHaveText(
      ABOUT_PAGE.people.generations.map((step) => step.name),
    )
    const wide = await boxes()
    expect(wide).toHaveLength(4)
    expect(new Set(wide.map(({ top }) => top)).size, 'the four are not in one row').toBe(1)
    expect(new Set(wide.map(({ photo }) => photo)).size, 'the four photos do not line up').toBe(1)
    await page.setViewportSize({ width: 390, height: 844 })
    expect(new Set((await boxes()).map(({ left }) => left)).size).toBe(1)
  })

  // A byline links a guide's author here (`authorProfilePath`): his name must not land under the bar.
  test('the link to M. Hateem Jamshaid lands with his name clear of the bar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/about#m-hateem-jamshaid')
    const step = page.locator('#m-hateem-jamshaid')
    await expect(step).toBeInViewport()
    await expect(step.locator('h3')).toHaveText('M. Hateem Jamshaid')
    await expect(step.locator('h3')).toBeInViewport({ ratio: 1 })
  })

  // The marks are the bodies' reversed artwork: on paper "Sedex" is white on white (seen in the demo).
  test('the certificate marks stand on ink in both themes, each beside its holder', async ({
    page,
  }) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme })
      await page.goto('/about')
      const ground = await page
        .locator('.about-check')
        .evaluate((element) => getComputedStyle(element).backgroundColor)
      const light = Math.max(...(ground.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number))
      expect(light, `${colorScheme}: ${ground}`).toBeLessThan(80)
      const lines = page.locator('.about-cert li')
      await expect(lines.nth(0).locator('img')).toHaveCount(2)
      await expect(lines.nth(0)).toContainText('DURUS INDUSTRIES')
      await expect(lines.nth(1).locator('img')).toHaveCount(3)
      await expect(lines.nth(1)).toContainText('suppliers')
    }
  })

  // A guard since 2026-11-28: the audit read "13-15px body text". The words a buyer reads are 17px.
  test('the opening and the family’s story read at the body size', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/about')
    const sizes = await page
      .locator('.about-lead, .about-run, .about-years dd, .about-order p')
      .evaluateAll((all) => all.map((el) => Number.parseFloat(getComputedStyle(el).fontSize)))
    expect(sizes.length, 'nothing was measured').toBeGreaterThan(10)
    for (const size of sizes) expect(size).toBeGreaterThanOrEqual(17)
  })
})

const timelinesRun = (page: import('@playwright/test').Page) =>
  page.evaluate(() => CSS.supports('(animation-timeline: view()) and (animation-range: entry)'))

test.describe('the factory walkthrough and the word rows', () => {
  test('a checkpoint lands as a tilted stamp where motion runs, and stays flat under reduced motion', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/inside-the-factory')
    const badge = page.locator('.factory-stage__badge').nth(2)
    await badge.scrollIntoViewIfNeeded()
    await page.evaluate(() => scrollBy(0, -200))
    await page.waitForTimeout(300)
    const rotate = await badge.evaluate((e) => getComputedStyle(e).rotate)
    if (await timelinesRun(page)) expect(rotate).toBe('-3deg')
    else expect(rotate).toBe('none')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.reload()
    expect(
      await page
        .locator('.factory-stage__badge')
        .nth(2)
        .evaluate((e) => getComputedStyle(e).rotate),
    ).toBe('none')
    expect(
      await page.locator('.factory-walk__rail').evaluate((e) => getComputedStyle(e).display),
    ).toBe('none')
  })

  test('the word rows are hidden from screen readers and move only with the scroll', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.setViewportSize({ width: 1440, height: 900 })
    // The factory page's row (the about page's left on 2026-11-28).
    await page.goto('/inside-the-factory')
    const marquee = page.locator('.marquee')
    await expect(marquee).toHaveAttribute('aria-hidden', 'true')
    const track = page.locator('.marquee__track')
    await marquee.scrollIntoViewIfNeeded()
    // The row's sideways offset in px: `none` reads as 0.
    const at = () => track.evaluate((e) => Number.parseFloat(getComputedStyle(e).translate) || 0)
    // A scroll timeline catches up on the next frames: read only once the scroll has settled
    // (read at once, it gave 0 and then -12.5px, which looked like movement on its own).
    await page.waitForTimeout(400)
    const first = await at()
    await page.waitForTimeout(1200)
    expect(await at(), 'the row moved while nobody scrolled').toBeCloseTo(first, 0)
    if (await timelinesRun(page)) {
      await page.evaluate(() => scrollBy(0, 300))
      await page.waitForTimeout(200)
      expect(await at(), 'the row did not move with the scroll').toBeLessThan(first - 1)
    }
  })
})

/*
 * THE RELATIONSHIP SENTENCE, AS A VISITOR AND A CRAWLER GET IT (owner's plan of 2026-12-06). Claude
 * had called RUN "a division of Durus Industries"; the owner chose to say the one sentence whole on
 * About and Press, and in the company data. Read from the drawn page and its JSON-LD, not the source.
 */
test.describe('the relationship sentence on /about and /ru/about', () => {
  for (const [path, sentence] of [
    ['/about', RELATIONSHIP],
    ['/ru/about', RELATIONSHIP_RU],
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

for (const path of ['/about', '/inside-the-factory']) {
  for (const width of [320, 900, 1440]) {
    test(`${path} never scrolls sideways at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(path)
      const h = await page.evaluate(() => document.documentElement.scrollHeight)
      for (let y = 0; y < h; y += 900) {
        await page.evaluate((top) => scrollTo(0, top), y)
        const sideways = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        )
        expect(sideways, `at ${y}px down`).toBeLessThanOrEqual(0)
      }
    })
  }
}

// The inspection table's last column was cut off on a phone, by 123px in Russian (live, 23 Dec 2026).
for (const path of ['/inside-the-factory', '/ru/inside-the-factory']) {
  test(`${path}: the inspection table is whole on a phone, each cell under its column's name`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(path)
    const table = page.locator('.factory-verify__aql table')
    expect(
      await table.evaluate((el) => {
        const box = el.parentElement as HTMLElement
        return box.scrollWidth - box.clientWidth
      }),
    ).toBeLessThanOrEqual(0)
    const cell = table.locator('td').first()
    expect(await cell.evaluate((el) => getComputedStyle(el, '::before').content)).toContain(
      (await cell.getAttribute('data-label')) ?? 'no label',
    )
  })
}

/**
 * The gallery's photo viewer. base-ui 1.8.0 sets no `aria-modal`, so the trap and the
 * hidden page are proved here, not assumed; and the page behind is proved still with the smooth
 * scroll RUNNING (webdriver lifted), because base-ui's overflow lock alone does not stop Lenis
 * (packages/shared/src/pageHold.ts) — the same proof as the garment pages' hd-image.spec.ts.
 */
test.describe('the factory photo viewer', () => {
  const links = (page: import('@playwright/test').Page) => page.locator('a[data-gallery-index]')

  test('without JavaScript each photo is a link to a real, larger file', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false })
    const page = await context.newPage()
    await page.goto('/inside-the-factory')
    const hrefs = await links(page).evaluateAll((all) =>
      all.map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? ''),
    )
    expect(hrefs.length, 'no gallery links were drawn').toBeGreaterThan(3)
    for (const href of hrefs) {
      const response = await page.request.get(href)
      expect(response.status(), href).toBe(200)
      expect(response.headers()['content-type'], href).toMatch(/^image\//)
    }
    await context.close()
  })

  test('opens on the photo pressed, steps with the keys, counts, and gives focus back', async ({
    page,
  }) => {
    await page.goto('/inside-the-factory')
    const count = await links(page).count()
    const third = links(page).nth(2)
    await third.scrollIntoViewIfNeeded()
    await third.click()
    await expect(page.getByRole('dialog', { name: `Factory photo 3 of ${count}` })).toBeVisible()
    // Followed by role from here: its name moves with the photo ("4 of …").
    const dialog = page.getByRole('dialog')
    await expect(dialog.locator('.photo-viewer__count')).toHaveText(`3 / ${count}`)
    await expect(dialog.locator('.photo-viewer__count')).toHaveAttribute('aria-live', 'polite')
    await page.keyboard.press('ArrowRight')
    await expect(dialog.locator('.photo-viewer__count')).toHaveText(`4 / ${count}`)
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await expect(dialog.locator('.photo-viewer__count')).toHaveText(`2 / ${count}`)
    // Only the photo on screen and its neighbours are asked for.
    expect(await dialog.locator('.photo-viewer__img').count()).toBeLessThanOrEqual(3)
    for (const button of await dialog.locator('.photo-viewer__button').all()) {
      const box = await button.boundingBox()
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44)
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    }
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(third, 'focus did not come back to the photo that opened it').toBeFocused()
  })

  /*
   * A key pressed before the viewer has focus. base-ui moves focus in a moment after the viewer
   * opens, and in that moment a key lands on the photo link behind it: main's run 40319113023 lost
   * the press that way ("3 / 8" where "4 / 8" was due), and in 2 of 6 recorded runs in CI's image the
   * key's target was `factory-gallery__open`. Here the key is sent to that link on purpose, in every
   * engine, so the test does not depend on how fast focus arrives.
   */
  test('its buttons answer a pointer, as the garment pages’ do', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/inside-the-factory')
    await scriptsHaveRun(page)
    await page.locator('.factory-gallery__open').first().click()
    const button = page.locator('.photo-viewer__button').first()
    const ground = () => button.evaluate((el) => getComputedStyle(el).backgroundColor)
    await expect(button).toBeVisible()
    const still = await ground()
    await button.hover()
    await expect.poll(ground).not.toBe(still)
  })

  test('an arrow pressed before the viewer has focus still steps the photos', async ({ page }) => {
    await page.goto('/inside-the-factory')
    const count = await links(page).count()
    const third = links(page).nth(2)
    await third.scrollIntoViewIfNeeded()
    await third.click()
    const counter = page.getByRole('dialog').locator('.photo-viewer__count')
    await expect(counter).toHaveText(`3 / ${count}`)
    await third.evaluate((link) =>
      link.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })),
    )
    await expect(counter).toHaveText(`4 / ${count}`)
  })

  /*
   * While the strip slides to the next photo, the counter says that photo and nothing else. The
   * slide's own scroll events once set it back to the photo being left for half the slide
   * ("3 / 8", "4 / 8", "3 / 8": PR #154's WebKit job, 2026-10-09), so a second key press in that
   * moment stepped from the wrong photo, and a screen reader heard the count bounce.
   */
  test('the counter never goes back to the photo being left while the strip slides', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('/inside-the-factory')
    const count = await links(page).count()
    const third = links(page).nth(2)
    await third.scrollIntoViewIfNeeded()
    await third.click()
    const counter = page.getByRole('dialog').locator('.photo-viewer__count')
    await expect(counter).toHaveText(`3 / ${count}`)
    await page.keyboard.press('ArrowRight')
    await expect(counter).toHaveText(`4 / ${count}`)
    // Wait for that slide to land, then record every value the counter takes during the next one.
    await expect
      .poll(() =>
        page
          .locator('.photo-viewer__strip')
          .evaluate((strip) => Math.abs(strip.scrollLeft - 3 * strip.clientWidth)),
      )
      .toBeLessThan(2)
    await counter.evaluate((el) => {
      const seen: string[] = []
      ;(window as unknown as { seenCounts: string[] }).seenCounts = seen
      new MutationObserver(() => seen.push(el.textContent ?? '')).observe(el, {
        childList: true,
        characterData: true,
        subtree: true,
      })
    })
    await page.keyboard.press('ArrowLeft')
    // The slide moved through the half-way point: the instrument had something to see.
    await expect
      .poll(() =>
        page
          .locator('.photo-viewer__strip')
          .evaluate((strip) => Math.abs(strip.scrollLeft - 2 * strip.clientWidth)),
      )
      .toBeLessThan(2)
    const seen = await page.evaluate(
      () => (window as unknown as { seenCounts: string[] }).seenCounts,
    )
    expect([...new Set(seen)], 'the counter went back mid-slide').toEqual([`3 / ${count}`])
    // A press during a slide steps from the photo it is going to, not the one it is passing.
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await expect(counter).toHaveText(`1 / ${count}`)
  })

  /*
   * A slide the browser cancels. Firefox 157 put the strip back on the photo it was leaving while a
   * key's slide was under way: the next photo's <img> joined the strip, the strip reached 2,595px
   * and was back at 2,560 57ms later, with no scroll of ours (probe, 2026-10-12: 1 of 30, and 1–2 of
   * 10 in the test above). CSS Scroll Snap 1 §4.1.3 asks for that re-snap after a layout change.
   * The viewer kept waiting for the slide, so the counter said "4 / 8" over photo 3 and the next
   * press stepped from the wrong photo. Here the cancel is made on purpose, in every engine: once a
   * smooth slide on the strip has MOVED, an instant scroll puts it back where it set off (CSSOM
   * View: a new scroll aborts a smooth one), which ends where Firefox's re-snap did.
   * ⚠️ ONLY ONCE IT HAS MOVED, as Firefox's re-snap was (2,595px in). The first version fired 30ms
   * in, by the clock: on CI's slower runners the slide had not moved yet, so it scrolled the strip
   * to where it already stood, and the slide set off anyway and landed on the next photo. The viewer
   * was right ("4 / 8" on photo 4) and the test failed: main's run 38208752263, and 10 of 30
   * recorded copies on the investigation draft (#164, 12 Oct 2026). A cancel counts only once done.
   *
   * ⚠️ THE CANCEL IS MADE AT THE STRIP'S FIRST SCROLL EVENT, BEFORE THE VIEWER HEARS IT (30 Nov 2026).
   * From 26 to 30 Nov the first test below failed its first try in 18 of 70 CI WebKit runs (both
   * tries in 3, on main as well), and again on both tries of run 46371203227: "3 / 8" within half a
   * second of the key, on photo 3. Checked once a frame, the cancel came too late on a busy runner.
   * WebKit carries a smooth slide on while the page's own thread is busy, so the slide could arrive
   * before the next frame; its scroll event reached the viewer first, which rightly settled on photo
   * 4, and the "cancel" after it was a scroll back, which the viewer rightly followed to "3 / 8". In
   * CI's image (Playwright 1.64.1's Linux WebKit) with the page's thread held 300ms after the slide
   * started, the once-a-frame cancel failed 6 of 6 that way, one slide started. A listener on the
   * document, as the event travels down (capture), runs before the strip's own (DOM, "dispatching
   * events"), and scroll events come before animation frames (HTML, "update the rendering", steps 9
   * and 14), so the viewer never hears a slide this cancels arrive. A newer scroll ends the watch,
   * and the slides after the watched ones are made at once, so the browser cannot cut short the try
   * the test waits for. The tests count the slides started, whoever cancelled them.
   */
  const cancelSlides = (page: import('@playwright/test').Page, times: number) =>
    page.locator('.photo-viewer__strip').evaluate((strip, times) => {
      const counts = window as unknown as { slidesStarted: number }
      counts.slidesStarted = 0
      let watched = 0
      // The slide under watch: cancelled at the first scroll event that finds it moved 2 px or more.
      // A slide that never moves is not cancelled, and the test's count of slides then says so.
      let watch: (() => void) | null = null
      document.addEventListener(
        'scroll',
        (event) => {
          if (event.target === strip) watch?.()
        },
        { capture: true },
      )
      const scrollTo = strip.scrollTo.bind(strip) as (options: ScrollToOptions) => void
      strip.scrollTo = ((options: ScrollToOptions) => {
        watch = null
        const from = strip.scrollLeft
        if (options.behavior !== 'smooth') return scrollTo(options)
        counts.slidesStarted += 1
        if (watched >= times) return scrollTo({ ...options, behavior: 'instant' })
        watched += 1
        scrollTo(options)
        watch = () => {
          if (Math.abs(strip.scrollLeft - from) < 2) return
          watch = null
          scrollTo({ left: from, behavior: 'instant' })
        }
      }) as typeof strip.scrollTo
    }, times)
  const slidesStarted = (page: import('@playwright/test').Page) =>
    page.evaluate(() => (window as unknown as { slidesStarted: number }).slidesStarted)

  const openThird = async (page: import('@playwright/test').Page) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('/inside-the-factory')
    const count = await links(page).count()
    await links(page).nth(2).scrollIntoViewIfNeeded()
    await links(page).nth(2).click()
    const counter = page.getByRole('dialog').locator('.photo-viewer__count')
    await expect(counter).toHaveText(`3 / ${count}`)
    // The keys are the viewer's only once focus is inside it: on CI's WebKit a key pressed before
    // went to the page behind, and no slide started (investigation draft #164, 12 Oct 2026).
    await expect
      .poll(
        () => page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null),
        {
          message: 'focus never moved into the viewer',
        },
      )
      .toBe(true)
    return { count, counter, strip: page.locator('.photo-viewer__strip') }
  }

  test('a slide the browser cancels is finished, on the photo the counter names', async ({
    page,
  }) => {
    test.setTimeout(60_000)
    const { count, counter, strip } = await openThird(page)
    await cancelSlides(page, 1)
    await page.keyboard.press('ArrowRight')
    await expect(counter).toHaveText(`4 / ${count}`)
    await expect
      // 25 s, not the usual 5: the viewer counts FRAMES before it tries again (12 at rest, then a
      // second slide), and on CI's WebKit frames were slow enough that 5 s passed first (8 of 55
      // runs, 22 Nov 2026). A viewer that never finishes the slide still fails.
      .poll(() => strip.evaluate((s) => Math.abs(s.scrollLeft - 3 * s.clientWidth)), {
        message: 'the cancelled slide was never finished: the counter names a photo not shown',
        timeout: 25_000,
      })
      .toBeLessThan(2)
    await expect(counter).toHaveText(`4 / ${count}`)
    // Two slides: the first was cancelled (here, or by the browser before it had moved 2 px) and the
    // second finished. One means nothing was cancelled, so nothing was tested.
    expect(await slidesStarted(page), 'the viewer never tried again, so no cancel was tested').toBe(
      2,
    )
  })

  test('a slide cut short by closing the viewer never names a photo in the next opening', async ({
    page,
  }) => {
    // Review, 12 Oct 2026: the slide's watcher outlived an Escape and, when it came to rest on the
    // closed strip, set the counter of the viewer opened next.
    const { count, counter } = await openThird(page)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await links(page).nth(5).scrollIntoViewIfNeeded()
    await links(page).nth(5).click()
    await expect(counter).toHaveText(`6 / ${count}`)
    // Longer than the watcher's slowest rest (60 frames), so a stale one has had its chance.
    await page.waitForTimeout(1500)
    await expect(counter, 'the closed slide set this opening').toHaveText(`6 / ${count}`)
  })

  test('when the browser cancels every slide, the counter names the photo shown', async ({
    page,
  }) => {
    test.setTimeout(60_000)
    const { count, counter, strip } = await openThird(page)
    await cancelSlides(page, Number.POSITIVE_INFINITY)
    await page.keyboard.press('ArrowRight')
    // One more try, then the viewer stops asking and follows the strip: it never loops.
    // 25 s, as in the test above: both tries wait on frames.
    await expect(counter, 'the counter names a photo not shown').toHaveText(`3 / ${count}`, {
      timeout: 25_000,
    })
    expect(await strip.evaluate((s) => Math.abs(s.scrollLeft - 2 * s.clientWidth))).toBeLessThan(2)
    // Both tries have been made (asked until so: the second waits on frames, and a fixed second
    // was too short on CI's WebKit once in 55 runs), and a second later there is still no third.
    // Counted as slides started, not cancels made: a slide the browser stopped first was cancelled
    // all the same (30 Nov 2026, above).
    await expect
      .poll(() => slidesStarted(page), {
        message: 'the viewer never tried again',
        timeout: 25_000,
      })
      .toBe(2)
    await page.waitForTimeout(1000)
    expect(await slidesStarted(page), 'the viewer kept asking for the slide').toBe(2)
    await expect(counter).toHaveText(`3 / ${count}`)
  })

  test('keeps Tab inside, and hides the page behind from the accessibility tree', async ({
    page,
  }) => {
    await page.goto('/inside-the-factory')
    await links(page).first().click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    for (let press = 0; press < 8; press += 1) {
      await page.keyboard.press('Tab')
      // base-ui wraps focus through an invisible guard beside the popup, for a moment: wait for
      // focus to settle. One that really escaped stays out, and this fails.
      await expect
        .poll(
          () => page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null),
          { message: `Tab ${press + 1} left the viewer`, timeout: 1000 },
        )
        .toBe(true)
    }
    await expect(page.getByRole('heading', { name: /Walk the floor/i })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { name: /Walk the floor/i })).toHaveCount(1)
  })

  /*
   * The whole photo, never cropped. A tall (4:5) photo on a wide screen grew past the strip and
   * was cut off below the shoulders (seen in the final pictures, 2026-10-09): a percentage
   * max-height inside a stretched flex item does not resolve. Measured here on the photo actually
   * drawn, with object-fit taken into account.
   */
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    test(`shows each photo whole, inside the strip, at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/inside-the-factory')
      const count = await links(page).count()
      for (const at of [0, 2]) {
        await links(page).nth(at).scrollIntoViewIfNeeded()
        await links(page).nth(at).click()
        await expect(page.locator('.photo-viewer__count')).toHaveText(`${at + 1} / ${count}`)
        const photo = page.locator('.photo-viewer__img').nth(at === 0 ? 0 : 1)
        // The viewer adds a photo's <img> when it opens, so when the counter changes the photo has
        // not even chosen its file yet: it arrived 25–35 ms later in 12 of 12 tries, on Chromium 153
        // and 156 alike (2026-10-12). A one-shot read raced that; on Playwright 1.64 it lost 5 of
        // 10. Wait for the photo, so a photo that never arrives still fails, by name.
        await expect
          .poll(
            () =>
              photo.evaluate(
                (img) =>
                  (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0,
              ),
            { message: `photo ${at + 1} never loaded, so nothing was measured` },
          )
          .toBe(true)
        const fit = await photo.evaluate((img) => {
          const image = img as HTMLImageElement
          const strip = image.closest('.photo-viewer__strip') as HTMLElement
          const box = image.getBoundingClientRect()
          const frame = strip.getBoundingClientRect()
          // The picture drawn inside the box: object-fit contain letterboxes it.
          const scale =
            getComputedStyle(image).objectFit === 'contain'
              ? Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight)
              : box.width / image.naturalWidth
          const drawnHeight = image.naturalHeight * scale
          const drawnTop = box.top + (box.height - drawnHeight) / 2
          return {
            loaded: image.naturalWidth > 0,
            inside: drawnTop >= frame.top - 1 && drawnTop + drawnHeight <= frame.bottom + 1,
            boxInside: box.top >= frame.top - 1 && box.bottom <= frame.bottom + 1,
          }
        })
        expect(fit, `photo ${at + 1} is cut off`).toEqual({
          loaded: true,
          inside: true,
          boxInside: true,
        })
        await page.keyboard.press('Escape')
      }
    })
  }

  test('a swipe is the strip scrolling, and the counter follows it', async ({ page }) => {
    await page.goto('/inside-the-factory')
    const count = await links(page).count()
    await links(page).first().click()
    const strip = page.locator('.photo-viewer__strip')
    await expect(strip).toBeVisible()
    expect(await strip.evaluate((e) => getComputedStyle(e).scrollSnapType)).toContain('mandatory')
    await strip.evaluate((e) => e.scrollTo({ left: 2 * e.clientWidth, behavior: 'instant' }))
    await expect(page.locator('.photo-viewer__count')).toHaveText(`3 / ${count}`)
  })

  test('a wheel over the open viewer leaves the page behind where it was', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a phone has no wheel')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.addInitScript(`Object.defineProperty(Navigator.prototype, 'webdriver', {
      get: () => false,
      configurable: true,
    })`)
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/inside-the-factory')
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains('lenis')), {
        message: 'Lenis never started, so this would pass with the lock deleted',
        timeout: 10_000,
      })
      .toBe(true)
    const scrollY = () => page.evaluate(() => Math.round(window.scrollY + document.body.scrollTop))
    await links(page).first().scrollIntoViewIfNeeded()
    // Lifting webdriver also brings the first-arrival curtain, and since 12 Nov 2026 (review I1) a
    // click on the curtain is kept from the page under it, so wait for it to be gone, not 1.5 s.
    await expect
      .poll(() => page.evaluate(() => document.documentElement.hasAttribute('data-preload')), {
        timeout: 8_000,
      })
      .toBe(false)
    // …and the 1.5 s the page has always had to settle after the jump, or Firefox drifts 2 px.
    await page.waitForTimeout(1500)
    await links(page).first().click()
    await expect(page.getByRole('dialog')).toBeVisible()
    const start = await scrollY()
    await page.mouse.move(640, 450)
    await page.mouse.wheel(0, 1200)
    await page.waitForTimeout(1500)
    expect(await scrollY(), 'the page slid behind the open viewer').toBe(start)
    await page.keyboard.press('Escape')
    await page.mouse.wheel(0, 600)
    await page.waitForTimeout(1500)
    expect(await scrollY(), 'the page stayed held after the viewer closed').toBeGreaterThan(start)
  })
})

/**
 * The /about preloader (the owner's rule of 2026-10-09: "No saving: arriving from
 * outside"). Automation never sees it unless a test lifts `navigator.webdriver`, as these do.
 */
test.describe('the /about preloader', () => {
  const liftWebdriver = (page: import('@playwright/test').Page) =>
    page.addInitScript(`Object.defineProperty(Navigator.prototype, 'webdriver', {
      get: () => false,
      configurable: true,
    })`)
  const mark = (page: import('@playwright/test').Page) =>
    page.evaluate(() => document.documentElement.getAttribute('data-preload'))
  const covering = (page: import('@playwright/test').Page) =>
    page.evaluate(() => {
      const overlay = document.querySelector('.preloader') as HTMLElement
      const box = overlay.getBoundingClientRect()
      return getComputedStyle(overlay).display !== 'none' && box.bottom > 1
    })

  test('shows on an arrival from outside, lands on this year, and is gone by 3 s and the curtain', async ({
    page,
    browserName,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await liftWebdriver(page)
    const started = Date.now()
    await page.goto('/about', { referer: 'https://www.google.com/' })
    expect(await covering(page), 'no curtain on a visit from a search').toBe(true)
    await expect(page.locator('.preloader')).toHaveAttribute('aria-hidden', 'true')
    // The year the counter shows as the curtain starts to lift. The 3 s ceiling counts from the
    // curtain's own first paint since 12 Nov 2026 (A1), not from the request, so the wait here is
    // loose and the rule is checked below from the curtain's own record: Firefox beside two other
    // engines missed a 4 s wait counted from `goto` twice while the curtain kept its 3 s.
    await expect.poll(() => mark(page), { timeout: 8000 }).not.toBe('on')
    const landed = await page.locator('.preloader__year').textContent()
    expect(landed).toBe(String(new Date().getFullYear()))
    const shown = await page.evaluate(() => {
      const r = (window as { __runCurtain?: { appearedAt: number; liftedAt: number } }).__runCurtain
      return r ? r.liftedAt - r.appearedAt : null
    })
    expect(shown, 'the curtain left no record of its show').not.toBeNull()
    // Ceiling, the finish, this year's beat, and one frame: within 1 s since 17 Dec 2026 (owner, theme H).
    // ⚠️ NOT IN WEBKIT, WHICH KEEPS THE 3 s CEILING'S BOUND: the curtain counts its steps in drawn frames,
    // and CI's WebKit draws without a graphics card; on PR #925's first run it showed 1,682ms where
    // Chromium and Firefox kept the bound, and this Mac's WebKit passed it 5 of 5. The same script is
    // held to 1 s in Chromium and Firefox here and in firstArrival.spec.ts.
    const bound =
      browserName === 'webkit'
        ? 3000 + PRELOADER_FINISH_MS + PRELOADER_HOLD_MS + 34
        : PRELOADER_CEILING_MS + PRELOADER_FINISH_MS + PRELOADER_HOLD_MS + 34
    expect(shown as number).toBeLessThanOrEqual(bound)
    // 3 s ceiling + the picks (0.6 s), and a margin for a busy machine.
    await expect.poll(() => covering(page), { timeout: 4000 }).toBe(false)
    expect(Date.now() - started).toBeLessThan(7000)
    // `animationend` can land a frame after the curtain has left the screen (WebKit, measured).
    await expect
      .poll(() => mark(page), { message: 'the mark stayed after the curtain', timeout: 1000 })
      .toBeNull()
    const stored = await page.evaluate(() => [
      localStorage.length,
      Object.keys(sessionStorage).length,
    ])
    expect(stored, 'the preloader stored something').toEqual([0, 0])
  })

  test('never on a reload, nor from another page of the site', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await liftWebdriver(page)
    await page.goto('/about', { referer: 'https://www.google.com/' })
    await expect.poll(() => covering(page), { timeout: 5000 }).toBe(false)
    await page.reload()
    expect(await mark(page), 'shown again on a reload').toBeNull()
    expect(await covering(page)).toBe(false)
    const origin = new URL(page.url()).origin
    await page.goto('/about', { referer: `${origin}/products` })
    expect(await mark(page), 'shown arriving from the site itself').toBeNull()
  })

  test('never under reduced motion, nor under automation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await liftWebdriver(page)
    await page.goto('/about', { referer: 'https://www.google.com/' })
    expect(await mark(page)).toBeNull()
    expect(await covering(page)).toBe(false)
    const plain = await page.context().newPage()
    await plain.emulateMedia({ reducedMotion: 'no-preference' })
    await plain.goto('/about', { referer: 'https://www.google.com/' })
    expect(await mark(plain), 'shown to an automated browser').toBeNull()
  })

  test('never without JavaScript', async ({ browser }) => {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      reducedMotion: 'no-preference',
    })
    const page = await context.newPage()
    await page.goto('/about', { referer: 'https://www.google.com/' })
    const display = await page.locator('.preloader').evaluate((e) => getComputedStyle(e).display)
    expect(display).toBe('none')
    await context.close()
  })
})

/**
 * Accessibility beyond `pages.spec.ts`'s light-theme pass: the dark theme (text on the page's
 * ground and on the photo hero's wash in both themes) and the photo viewer open, with the tags the
 * rest of the site uses.
 */
test.describe('no automated accessibility violations', () => {
  const axe = (page: import('@playwright/test').Page) =>
    new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
  const named = (results: Awaited<ReturnType<typeof axe>>) =>
    results.violations.map((v) => `${v.id} (${v.nodes.length})`)

  for (const path of ['/about', '/inside-the-factory']) {
    test(`${path} in the dark theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: 'dark' })
      await page.goto(path)
      expect(named(await axe(page))).toEqual([])
    })
  }

  test('the factory photo viewer, open', async ({ page }) => {
    await page.goto('/inside-the-factory')
    await page.locator('a[data-gallery-index]').first().click()
    await expect(page.getByRole('dialog')).toBeVisible()
    /*
     * base-ui's focus guards are left out, and nothing else. In WebKit with VoiceOver they carry
     * `role="button"` with no name ON PURPOSE: VoiceOver's virtual cursor fires `onFocus` only on
     * focusable or button elements there, and "setting role=button lets the focus trap catch the
     * cursor" (@base-ui/react 1.8.0, utils/FocusGuard.js). axe calls that aria-command-name; it is
     * how the viewer keeps a VoiceOver user inside it (found in WebKit, 2026-10-09).
     */
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .exclude('[data-base-ui-focus-guard]')
      .analyze()
    expect(named(results)).toEqual([])
  })
})

/*
 * 2026-11-11 (owner: "use the originals"). A hero is told how wide it is PAINTED, not how wide its box
 * is. What would have to break: a file of another shape than the hero's, or one narrower than its
 * paint (the stretch the site check measured, 1.9-2.9x). /about's pictures: `aboutScroll.spec.ts`.
 */
test.describe('2026-11-11 — the factory hero is handed a file as wide as it is painted', () => {
  const pick = (page: import('@playwright/test').Page, selector: string) =>
    page.locator(selector).evaluate(async (element) => {
      const img = element as HTMLImageElement
      await img.decode().catch(() => undefined)
      // The layout box, not getBoundingClientRect: a scroll effect's scale is not a layout size.
      const box = { width: img.offsetWidth, height: img.offsetHeight }
      const src = new URL(img.currentSrc).pathname
      // The file's own width is in its name; `naturalWidth` is divided by the density picked.
      const file = Number(src.match(/-(\d+)\.\w+$/)?.[1])
      return { src, file, painted: Math.max(box.width, (box.height * 16) / 9) }
    })

  for (const width of [1024, 1440, 1920]) {
    // Since 28 Nov 2026 the hero's whole background, the home page's own 16:9 crops (PhotoHero.tsx).
    test(`/inside-the-factory at ${width}px: the hero photo is the home hero's wide crop, unstretched`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/inside-the-factory')
      const hero = await pick(page, '.site-hero--photo .site-hero__img')
      expect(hero.src).toMatch(/^\/factory\/hero-wide-\d+\.(avif|webp)$/)
      expect(hero.file).toBeGreaterThanOrEqual(hero.painted * 0.99)
    })
  }
})

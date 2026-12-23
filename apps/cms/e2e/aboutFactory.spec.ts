import AxeBuilder from '@axe-core/playwright'
import { ABOUT_PAGE } from '../src/lib/aboutPages'
import { RELATIONSHIP } from '../src/lib/companyFacts'
import { ABOUT_PORTRAITS, wholePhoto } from '../src/lib/factoryPhotos'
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
 * The /about hero. Where the engine has scroll timelines with ranges and motion is
 * allowed, it is a 250svh section whose stage sticks while the building opens from a card; anywhere
 * else (Firefox in October 2026, reduced motion, a screen under 700px tall) it is the still photo
 * hero. Each check below can fail the way the first build did: the timeline began 84px early (the
 * card already 6% open at the top), and an ease-out flung the words off at a tenth of the way.
 */
type HeroState = {
  sticky: boolean
  sectionOverScreen: number
  cardWidth: number
  partsOnScreen: boolean
  partsTranslate: string[]
}

async function heroAt(page: import('@playwright/test').Page, fraction: number) {
  return page.evaluate((f) => {
    const section = document.querySelector('.about-hero') as HTMLElement
    const stage = document.querySelector('.about-hero__stage') as HTMLElement
    const run = section.getBoundingClientRect().height - innerHeight
    scrollTo(0, Math.max(0, Math.round(run * f)))
    // The visible card: the photo's clip-path inset, read back as the box it leaves. Engines keep
    // it as `calc(50% - 144px)`, so each side is resolved against the photo's width here.
    const photo = document.querySelector('.about-hero .site-hero__photo') as HTMLElement
    const clip = getComputedStyle(photo).clipPath
    const sides = clip.startsWith('inset(')
      ? (clip.slice(6).split(' round')[0] ?? '').match(/calc\([^)]*\)|[-\d.]+(?:px|%)/g)
      : null
    const resolve = (length: string) =>
      [...length.matchAll(/([-+]?)\s*([\d.]+)(px|%)/g)].reduce((sum, [, sign, n, unit]) => {
        const value = unit === '%' ? (Number(n) / 100) * photo.clientWidth : Number(n)
        return sum + (sign === '-' ? -value : value)
      }, 0)
    const horizontal = sides ? (sides[1] ?? sides[0] ?? '0px') : '0px'
    const cardWidth = photo.clientWidth - 2 * resolve(horizontal)
    const parts = [...document.querySelectorAll('.about-hero__part')] as HTMLElement[]
    return {
      sticky: getComputedStyle(stage).position === 'sticky',
      sectionOverScreen: section.getBoundingClientRect().height / innerHeight,
      cardWidth: Math.round(cardWidth),
      // The WORDS, not the boxes: each half is a full-column grid item with its words aligned
      // inside, so its box crossed the edge while every letter was still on screen (measured).
      partsOnScreen: parts.every((part) => {
        const range = document.createRange()
        range.selectNodeContents(part)
        const box = range.getBoundingClientRect()
        return box.left >= 0 && box.right <= innerWidth
      }),
      partsTranslate: parts.map((part) => getComputedStyle(part).translate),
    } satisfies HeroState
  }, fraction)
}

test.describe('the /about hero', () => {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    test(`opens from a card as it scrolls, where scroll timelines run, at ${width}x${height}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await page.setViewportSize({ width, height })
      await page.goto('/about')
      const supported = await page.evaluate(() =>
        CSS.supports('(animation-timeline: view()) and (animation-range: entry)'),
      )
      const start = await heroAt(page, 0)
      if (!supported) {
        // Firefox: the still hero, no tall section.
        expect(start.sticky).toBe(false)
        expect(start.sectionOverScreen).toBeLessThan(1.2)
        return
      }
      await page.waitForTimeout(200)
      const top = await heroAt(page, 0)
      expect(top.sticky, 'the stage does not stick').toBe(true)
      expect(top.sectionOverScreen).toBeCloseTo(2.5, 1)
      // At the very top: a card (clamp(240px, 32vmin, 420px)), and both halves on screen, unmoved.
      const card = Math.min(420, Math.max(240, 0.32 * Math.min(width, height)))
      expect(top.cardWidth, 'the card is not closed at the top').toBeCloseTo(card, -1)
      expect(top.partsOnScreen, 'the headline is not all on screen at the top').toBe(true)
      // `none` or `0px`, depending on the engine: unmoved either way.
      // WebKit reports a resting value as ±0.000073px, Chromium as 0px: unmoved, both.
      for (const value of top.partsTranslate)
        expect(Number.parseFloat(value) || 0).toBeCloseTo(0, 1)
      // A tenth of the way: the words have barely moved (linear, not flung).
      await heroAt(page, 0.1)
      await page.waitForTimeout(150)
      const early = await heroAt(page, 0.1)
      expect(early.partsOnScreen, 'the words left at a tenth of the way').toBe(true)
      // The end: the card is at least 90% of the screen wide and the words are gone.
      // Asked until it is so, not once after a fixed 150 ms: the card follows the scroll a frame
      // later, and on CI's WebKit a frame took longer than that (389px of the 1,294 due, on both
      // tries, 22 Nov 2026: 5 times in 55 runs). A card that never opens still fails, after 5 s.
      await expect
        .poll(async () => (await heroAt(page, 1)).cardWidth, {
          message: 'the card did not open to 90% of the screen at the end of the scroll',
        })
        .toBeGreaterThanOrEqual(Math.floor(width * 0.9) - 2)
      await expect.poll(async () => (await heroAt(page, 1)).partsOnScreen).toBe(false)
    })
  }

  /*
   * ⚠️ SAFARI'S BAR COLOUR (site check-up, 2026-10-22). In Safari's Compact layout the strip under
   * the bar stayed paper at the end of /about, under the dark footer, 2 times of 2 (iOS 27.0
   * simulator). Safari tints that strip from the first fixed or sticky box at least 90% of the
   * screen wide at the foot, and keeps it while the box stays visible (lib/footEdge.ts). This walks
   * up from the foot the way WebKit does at the top of the page, scrolls to the end, and asks that
   * the box it found has hidden itself. The control keeps the stage visible, as it was before.
   */
  for (const fixed of [true, false]) {
    test(
      fixed
        ? "the hero's sticky stage hides once the page's end is reached, so Safari lets go of it"
        : 'NEGATIVE CONTROL: a stage that stays visible is caught',
      async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'no-preference' })
        await page.setViewportSize({ width: 390, height: 844 })
        await page.goto('/about')
        const supported = await page.evaluate(() =>
          CSS.supports('(animation-timeline: view()) and (animation-range: entry)'),
        )
        test.skip(!supported, 'no scroll timeline here, so the stage never sticks (Firefox)')
        if (!fixed)
          await page.addStyleTag({ content: '.about-hero__stage{visibility:visible!important}' })
        await page.waitForTimeout(300)
        const found = await page.evaluate(() => {
          let element = document.elementFromPoint(innerWidth / 2, innerHeight - 4)
          while (element) {
            const style = getComputedStyle(element)
            const wide = element.getBoundingClientRect().width >= innerWidth * 0.9
            if ((style.position === 'fixed' || style.position === 'sticky') && wide) {
              element.setAttribute('data-foot-probe', '')
              return element.className
            }
            element = element.parentElement
          }
          return null
        })
        expect(found, 'the hero stage is not the box at the foot at the top').toContain(
          'about-hero__stage',
        )
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
        const visibility = () =>
          page
            .locator('[data-foot-probe]')
            .evaluate((element) => getComputedStyle(element).visibility)
        if (fixed) await expect.poll(visibility).toBe('hidden')
        else {
          await page.waitForTimeout(500)
          expect(await visibility(), 'the control did not keep the stage visible').toBe('visible')
        }
        // Nothing on screen changes: the hero's photo is still drawn while the stage is hidden.
        if (fixed)
          expect(
            await page
              .locator('.about-hero .site-hero__photo')
              .evaluate((element) => getComputedStyle(element).visibility),
          ).toBe('visible')
      },
    )
  }

  test('keeps the still hero under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/about')
    const still = await heroAt(page, 0)
    expect(still.sticky).toBe(false)
    expect(still.sectionOverScreen).toBeLessThan(1.2)
    expect(still.partsOnScreen).toBe(true)
  })

  test('keeps the still hero on a screen under 700px tall', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto('/about')
    const still = await heroAt(page, 0)
    expect(still.sticky).toBe(false)
    expect(still.sectionOverScreen).toBeLessThan(1.6)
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
    const lead = await page.locator('.about-lead').first().boundingBox()
    const byline = await page.locator('main .page-byline').boundingBox()
    if (!lead || !byline) throw new Error('the opening paragraph or the byline was not drawn')
    expect(byline.y).toBeGreaterThan(lead.y + lead.height - 1)
  })
})

/**
 * The timeline, the walkthrough and the word rows, measured where they move and where
 * they must hold still. The timeline's travel is CSS arithmetic (`100cqw - 100%`), so the check is
 * that its LAST entry ends at the stage's right edge, which a wrong travel misses at any width.
 */
async function scrollThrough(page: import('@playwright/test').Page, selector: string, f: number) {
  // Twice: measured before the scroll, a section still rising in (`site-reveal`, 24px down) put
  // the first scroll 24px past its start; measured again once it has risen, the second lands.
  for (let pass = 0; pass < 2; pass += 1) {
    await page.evaluate(
      ([sel, fraction]) => {
        const element = document.querySelector(sel as string) as HTMLElement
        const top = element.getBoundingClientRect().top + scrollY
        const run = element.getBoundingClientRect().height - innerHeight
        scrollTo(0, Math.round(top + run * (fraction as number)))
      },
      [selector, f] as const,
    )
    await page.waitForTimeout(200)
  }
}

const timelinesRun = (page: import('@playwright/test').Page) =>
  page.evaluate(() => CSS.supports('(animation-timeline: view()) and (animation-range: entry)'))

test.describe('the /about portraits (owner, 2026-11-05: whole, never cut)', () => {
  test('two whole archive portraits follow the timeline, each a screen, with a hidden year', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/about')
    const stages = page.locator('.about-portraits .photo-stage')
    await expect(stages).toHaveCount(ABOUT_PORTRAITS.length)
    // After the timeline, which keeps all of its cards (nothing moved into a portrait's screen).
    expect(
      await page.evaluate(() => {
        const timeline = document.querySelector('.about-timeline-section')
        const portraits = document.querySelector('.about-portraits')
        return Boolean(
          timeline &&
            portraits &&
            timeline.compareDocumentPosition(portraits) & Node.DOCUMENT_POSITION_FOLLOWING,
        )
      }),
    ).toBe(true)
    await expect(page.locator('.about-timeline__entry')).toHaveCount(
      ABOUT_PAGE.timeline.entries.length,
    )
    for (const [index, portrait] of ABOUT_PORTRAITS.entries()) {
      const photo = wholePhoto(portrait.slug)
      const stage = stages.nth(index)
      await stage.scrollIntoViewIfNeeded()
      const img = stage.locator('img.photo-stage__img')
      await expect(img).toHaveAttribute('alt', photo.alt)
      await expect
        .poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0)
      const drawn = await img.evaluate((el) => {
        const image = el as HTMLImageElement
        return {
          fit: getComputedStyle(image).objectFit,
          natural: image.naturalWidth / image.naturalHeight,
        }
      })
      expect(drawn.fit, `${portrait.slug} is cropped by CSS`).toBe('contain')
      expect(drawn.natural, `${portrait.slug} is not the original's shape`).toBeCloseTo(
        photo.ratio[0] / photo.ratio[1],
        2,
      )
      // The year is decoration: the card above already says it, so screen readers skip it.
      const year = stage.locator('.photo-stage__year')
      await expect(year).toHaveAttribute('aria-hidden', 'true')
      // Drawn, not only in the page: a rule out of order hid both from 14 to 23 Dec 2026, unseen here.
      await expect(year).toBeVisible()
      // ONE year, never a range (owner, 2026-11-05: "only keep a single year, no –").
      await expect(year).toHaveText(portrait.shownYear)
      expect(await year.textContent()).toMatch(/^\d{4}$/)
      // Its tone follows what it sits over (owner, 2026-11-05: "darken it"): Sandal's is over a
      // bright wall, so ink; Ghafuree's is over dark ground, so paper. Read off the computed colour.
      const luma = await year.evaluate((el) => {
        const colour = getComputedStyle(el).color
        const [r = 0, g = 0, b = 0] = (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number)
        const scale = colour.startsWith('color(') ? 255 : 1
        return (0.2126 * r + 0.7152 * g + 0.0722 * b) * scale
      })
      if (portrait.yearTone === 'dark') expect(luma, `${portrait.slug}'s year`).toBeLessThan(128)
      else expect(luma, `${portrait.slug}'s year`).toBeGreaterThan(128)
    }
  })

  test('is one screen each on a phone, the picture edge to edge and whole', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/about')
    const img = page.locator('.about-portraits .photo-stage__img').first()
    await img.scrollIntoViewIfNeeded()
    const box = await img.boundingBox()
    expect(box?.width).toBeCloseTo(390, 0)
    await expect(page.locator('.photo-stage__year').first()).toBeHidden()
    // Its own shape, so nothing is cut and nothing is letterboxed.
    const photo = wholePhoto(ABOUT_PORTRAITS[0].slug)
    expect((box?.width ?? 0) / (box?.height ?? 1)).toBeCloseTo(photo.ratio[0] / photo.ratio[1], 1)
  })
})

test.describe('the /about timeline', () => {
  test('runs sideways on a wide screen, its last entry ending at the stage edge', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/about')
    const entries = page.locator('.about-timeline__entry')
    if (!(await timelinesRun(page))) {
      // Firefox: the vertical list, every entry left-aligned in its column.
      const lefts = await entries.evaluateAll((all) =>
        all.map((e) => e.getBoundingClientRect().left),
      )
      expect(new Set(lefts.map(Math.round)).size).toBeLessThanOrEqual(2)
      return
    }
    await scrollThrough(page, '.about-timeline-section', 0)
    const firstLeft = await entries.first().evaluate((e) => e.getBoundingClientRect().left)
    const stage = await page.locator('.about-timeline__stage').evaluate((e) => {
      const box = e.getBoundingClientRect()
      const style = getComputedStyle(e)
      return {
        left: box.left + Number.parseFloat(style.paddingLeft),
        right: box.right - Number.parseFloat(style.paddingRight),
      }
    })
    expect(
      Math.abs(firstLeft - stage.left),
      'the track did not start at the stage edge',
    ).toBeLessThan(24)
    await scrollThrough(page, '.about-timeline-section', 1)
    await page.waitForTimeout(150)
    const lastRight = await entries.last().evaluate((e) => e.getBoundingClientRect().right)
    expect(
      Math.abs(lastRight - stage.right),
      'the last entry does not end at the edge',
    ).toBeLessThan(4)
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(sideways).toBeLessThanOrEqual(0)
  })

  for (const [label, width, motion] of [
    ['under reduced motion', 1440, 'reduce'],
    ['on a phone', 390, 'no-preference'],
  ] as const) {
    test(`is the vertical list ${label}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion })
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/about')
      const section = await page
        .locator('.about-timeline-section')
        .evaluate((e) => e.getBoundingClientRect().height / innerHeight)
      expect(section, 'the timeline section is still the tall motion one').toBeLessThan(2.5)
      expect(
        await page.locator('.about-timeline').evaluate((e) => getComputedStyle(e).display),
      ).toBe('grid')
    })
  }
})

/*
 * The look-and-feel audit of 2026-11-28 (owner: the page "feels like AI slop"). His answers that day
 * took out the mission quote, the word strip, the six-figure band, the facts table, the three
 * department cards and the closing message block, renamed "Our certification ecosystem", and turned
 * the people into the family line under the portraits. Each check below fails on the page as it was
 * before that day (run against it first, 2026-11-28), and each reads what a visitor gets: the drawn
 * page, not the source.
 */
test.describe('the /about page after the 28 November rework', () => {
  for (const path of ['/about', '/ru/about']) {
    test(`${path}: nothing the home page or footer already says, and one way out`, async ({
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
      ])
        await expect(main.locator(gone), `${gone} is still drawn`).toHaveCount(0)
      await expect(main).not.toContainText(/ecosystem|экосистем|система сертификации/i)
      // The page's one call before the footer is the factory link; the footer asks for a message.
      await expect(main.locator('a[href$="/contact"]')).toHaveCount(0)
      await expect(main.locator('a[href$="/inside-the-factory"]')).toHaveCount(1)
    })
  }

  test('the family line follows the portraits, four names in the owner’s order', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/about')
    const steps = page.locator('ol.about-family > li')
    await expect(steps).toHaveCount(4)
    await expect(steps.locator('.about-family__name')).toHaveText(
      ABOUT_PAGE.people.generations.map((step) => step.name),
    )
    expect(
      await page.evaluate(() => {
        const portraits = document.querySelector('.about-portraits')
        const family = document.querySelector('.about-family')
        return Boolean(
          portraits &&
            family &&
            portraits.compareDocumentPosition(family) & Node.DOCUMENT_POSITION_FOLLOWING,
        )
      }),
    ).toBe(true)
    // One row on a computer, so it reads as a line from 1889 to today.
    const tops = await steps.evaluateAll((all) =>
      all.map((step) => Math.round(step.getBoundingClientRect().top)),
    )
    expect(new Set(tops).size, `rows at ${tops.join(', ')}`).toBe(1)
  })

  test('on a phone the family line is one column and nothing runs off the screen', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/about')
    const lefts = await page
      .locator('ol.about-family > li')
      .evaluateAll((all) => all.map((step) => Math.round(step.getBoundingClientRect().left)))
    expect(lefts).toHaveLength(4)
    expect(new Set(lefts).size).toBe(1)
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0)
  })

  // With the mission gone, one column of opening words would leave the right half of a computer
  // screen blank (the audit's "wide empty areas"). The answer and the categories share the row.
  test('the opening words fill the row on a computer, side by side', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/about')
    const row = await page.locator('.about-intro').evaluate((intro) => {
      const box = intro.getBoundingClientRect()
      const leads = [...intro.querySelectorAll('.about-lead')].map((p) => p.getBoundingClientRect())
      return {
        count: leads.length,
        sameTop: leads.length === 2 && Math.abs((leads[0]?.top ?? 0) - (leads[1]?.top ?? 0)) < 4,
        reach: leads.length ? (Math.max(...leads.map((r) => r.right)) - box.left) / box.width : 0,
      }
    })
    expect(row.count).toBe(2)
    expect(row.sameTop, 'the categories sit under the answer, not beside it').toBe(true)
    expect(row.reach, 'the words stop well short of the row').toBeGreaterThan(0.85)
  })

  // A guard, not a change: the audit read "13-15px body text", and measured on 2026-11-28 the
  // paragraphs already draw at the site's body size, `--text-body` (17px at the browser default);
  // the small text was the facts table's labels, which left the page. Keep it that way.
  test('the opening and the timeline read at the body size', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/about')
    const sizes = await page
      .locator('.about-lead, .about-timeline__entry > p:not(.about-timeline__year)')
      .evaluateAll((all) => all.map((el) => Number.parseFloat(getComputedStyle(el).fontSize)))
    expect(sizes.length, 'nothing was measured').toBeGreaterThan(5)
    for (const size of sizes) expect(size).toBeGreaterThanOrEqual(17)
  })
})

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
 * 2026-11-11 (owner: "use the originals"). The /about hero keeps its two files and their shapes
 * (the 4:5 crop up to 700px wide, the 16:9 one above), and is now told how wide it is PAINTED in
 * the motion layout, where it fills a 100svh stage by `cover`; the factory hero's card takes its own
 * 4:5 crop from 900px. What would have to break: a screen handed a file of another shape than
 * before (a zoomed or a differently cut picture), or a motion layout still handed a file narrower
 * than its paint (the stretch the site check measured, 1.9-2.9x).
 */
test.describe('2026-11-11 — each hero is handed a file as wide as it is painted, in its old shape', () => {
  const pick = (page: import('@playwright/test').Page, selector: string) =>
    page.locator(selector).evaluate(async (element) => {
      const img = element as HTMLImageElement
      await img.decode().catch(() => undefined)
      // The layout box, not getBoundingClientRect: the hero's opening `scale` (1.12 at the top,
      // about-factory.css) is an effect of the scroll, not the size the page lays the photo out at.
      const box = { width: img.offsetWidth, height: img.offsetHeight }
      const src = new URL(img.currentSrc).pathname
      // The file's own width is in its name; `naturalWidth` is divided by the density picked.
      const file = Number(src.match(/-(\d+)\.\w+$/)?.[1])
      const shape = /-tall-|-card-/.test(src) ? 4 / 5 : 16 / 9
      return {
        src,
        file,
        ratio: box.width / box.height,
        painted: Math.max(box.width, box.height * shape),
        sticky: getComputedStyle(img.closest('.about-hero__stage') ?? img).position === 'sticky',
        // The motion layout's own guard (about-factory.css): Firefox, in November 2026, has none.
        timelines:
          CSS.supports('animation-timeline: view()') && CSS.supports('animation-range: entry'),
      }
    })

  for (const [width, height, motion] of [
    [390, 844, 'no-preference'],
    [768, 1024, 'no-preference'],
    [820, 1180, 'no-preference'],
    [1440, 900, 'no-preference'],
    [390, 844, 'reduce'],
    [768, 1024, 'reduce'],
    [1440, 900, 'reduce'],
  ] as const) {
    test(`/about at ${width}x${height}, motion ${motion}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion })
      await page.setViewportSize({ width, height })
      await page.goto('/about')
      const hero = await pick(page, '.about-hero .site-hero__img')
      const label = `${hero.src} (${hero.file}px) painted ${Math.round(hero.painted)}px`
      // The same shape of file as before this change, everywhere.
      expect(hero.src, label).toMatch(
        width <= 700
          ? /^\/factory\/about-hero-tall-\d+\.(avif|webp)$/
          : /^\/factory\/about-hero-wide-\d+\.(avif|webp)$/,
      )
      // Where the stage sticks (the motion layout), the file covers its paint at this 1x screen.
      if (hero.sticky) {
        expect(hero.file, `${label}: stretched`).toBeGreaterThanOrEqual(hero.painted * 0.99)
      }
      // The control that the layout under test is the one meant: motion is the sticky stage, in a
      // browser with scroll timelines.
      expect(hero.sticky, label).toBe(motion === 'no-preference' && hero.timelines)
    })
  }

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

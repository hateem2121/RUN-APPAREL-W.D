import {
  COMPANY_PAGE_SOURCES,
  FAMILY_PAGE_SOURCES,
  FAQ_PAGE_SOURCES,
  GLOSSARY_PAGE_SOURCES,
  GUIDE_PAGE_SOURCES,
  POLICY_PAGE_SOURCES,
} from '../publicViewerHeaders.mjs'
import { expect, test } from './offlineMedia'
import { contrastOf, worstRatio } from '../../../scripts/contrast-rules.mjs'
import { readability } from '../src/lib/readingLevel'

/**
 * The three things that decide whether the copy on this site can be READ, as opposed to
 * whether it is present: how long the lines are, how dense the sentences are, and whether
 * a visitor who has asked their operating system for more contrast gets any.
 *
 * All three are rendered properties. `ch` resolves against a font this repo does not
 * control the metrics of, a reading score depends on which elements count as prose, and a
 * media query either matches or it does not — none of that is visible in the source.
 */

const PAGES = [
  '/',
  '/products',
  '/contact',
  '/privacy',
  '/terms',
  ...FAMILY_PAGE_SOURCES,
  ...GUIDE_PAGE_SOURCES,
  ...POLICY_PAGE_SOURCES,
  ...COMPANY_PAGE_SOURCES,
  ...FAQ_PAGE_SOURCES,
  ...GLOSSARY_PAGE_SOURCES,
] as const

/**
 * The characters on each rendered line, counted from Range rects.
 *
 * ⚠️ NOT `width / characterWidth`. That is exactly how the first version of this audit
 * reported 93–100 characters per line: it took the advance of a 10px MONO chip — the
 * first `<p>` on the page — and divided a 17px paragraph's width by it. The published
 * correction puts the real figure at 70–83. Counting cannot make that mistake.
 */
async function lineLengths(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const rows: { where: string; longest: number; width: number; sample: string }[] = []
    for (const el of document.querySelectorAll('main p, main li')) {
      if (el.closest('header, footer, nav')) continue
      const text = el.textContent ?? ''
      if (text.trim().length < 40) continue
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      const blocks = [...el.querySelectorAll('p, li')]
      const lines = new Map<string, string>()
      let column = 0
      let lastTop = Number.NEGATIVE_INFINITY
      let node = walker.nextNode()
      while (node) {
        /*
         * ⚠️ ONLY TEXT A READER CAN SEE (2026-09-28). A gallery card's colour strip holds a
         * visually-hidden caption per slide and slides waiting beside the frame, all at the
         * same height — counted, they joined into one 110-character "line" nobody sees.
         * So skip `.visually-hidden` text, and text scrolled outside its sideways strip.
         */
        const parent = node.parentElement
        if (parent?.closest('.visually-hidden')) {
          node = walker.nextNode()
          continue
        }
        let strip: DOMRect | null = null
        for (let up = parent; up && up !== el; up = up.parentElement) {
          const overflowX = getComputedStyle(up).overflowX
          if (overflowX === 'auto' || overflowX === 'scroll') {
            strip = up.getBoundingClientRect()
            break
          }
        }
        const value = node.nodeValue ?? ''
        for (let i = 0; i < value.length; i++) {
          const range = document.createRange()
          range.setStart(node, i)
          range.setEnd(node, i + 1)
          const rect = range.getBoundingClientRect()
          if (rect.width === 0 && rect.height === 0) continue
          if (strip && (rect.right <= strip.left || rect.left >= strip.right)) continue
          /*
           * ⚠️ A LINE BELONGS TO ONE BLOCK (2026-10-16). A №04 stage card is an `li` holding two
           * steps side by side, and their lines share heights: counted as one, the left and right
           * steps made 101- and 109-character "lines" at 1180px that no reader meets, while each
           * step, measured on its own, kept under 75. So a line is keyed by the nearest `p` or `li`
           * around its text as well as its height; text straight in `el` is keyed by `el`.
           *
           * ⚠️ AND TO ONE COLUMN (2026-12-24). /about sets a paragraph in two CSS columns, and its
           * side-by-side lines of about 40 characters were counted as one of 81. Text that jumps back
           * up by more than half a line has started a new column.
           */
          if (rect.top < lastTop - rect.height / 2) column += 1
          lastTop = rect.top
          const block = blocks.indexOf(parent?.closest('p, li') ?? el)
          const key = `${Math.round(rect.top)}|${block}|${column}`
          lines.set(key, (lines.get(key) ?? '') + value[i])
        }
        node = walker.nextNode()
      }
      const counts = [...lines.entries()]
        .sort((a, b) => Number.parseInt(a[0], 10) - Number.parseInt(b[0], 10))
        .map(([, line]) => line.replace(/\s+$/, '').length)
      // The LAST line of a block is a ragged end, not a measure of the column.
      const full = counts.slice(0, -1)
      if (full.length === 0) continue
      rows.push({
        where: `${el.tagName}.${el.className || '(unclassed)'}`,
        longest: Math.max(...full),
        width: Number(el.getBoundingClientRect().width.toFixed(1)),
        sample: text.trim().slice(0, 40),
      })
    }
    return rows
  })
}

test.describe('FA-C-52 — the line length a reader actually gets', () => {
  /**
   * ⚠️ MEASURED BEFORE AND AFTER, 2026-09-07, by counting characters on 134 prose blocks
   * across five pages at three widths:
   *
   *   before   62ch = 603.63px -> longest line 82   |  60ch = 584.16px -> longest 81
   *            48 of 134 blocks ran past the 75-character upper bound
   *   after    --site-measure: 56ch = 545.21px      |  longest line 75, 0 blocks over
   *
   * `ch` is the advance of the digit zero, which in Archivo is wider than the average
   * letter in prose — so a `ch` cap always renders MORE characters than it names, and by
   * a factor nobody can predict from the source. That is why this is a browser test and
   * why the number it asserts is a character count rather than a `ch` value.
   */
  const CEILING = 75

  for (const path of PAGES) {
    test(`no line on ${path} runs past ${CEILING} characters`, async ({ page }) => {
      // One navigation, three widths — see the note in textSize.spec.ts: a `goto` per
      // width is what tipped this suite into timing out on unrelated tests.
      await page.goto(path)
      await page.evaluate(() => document.fonts.ready)

      for (const width of [768, 1180, 1440]) {
        await page.setViewportSize({ width, height: 900 })

        const rows = await lineLengths(page)
        // The control: a probe that selects nothing passes every ceiling ever set.
        expect(rows.length, `${path} at ${width}px: no prose blocks were measured`).toBeGreaterThan(
          0,
        )

        const over = rows.filter((row) => row.longest > CEILING)
        expect(
          over.map((row) => `${row.where} ${row.longest} chars in ${row.width}px "${row.sample}…"`),
          `${path} at ${width}px runs past the comfortable measure`,
        ).toEqual([])
      }
    })
  }
})

test('FA-C-52, the control: a line that is too long is caught in one column and in two', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 900 })
  await page.goto('/about')
  await page.evaluate(() => document.fonts.ready)
  const longest = async (css: string) => {
    await page.evaluate((rule) => {
      document.querySelector('#planted')?.remove()
      const style = Object.assign(document.createElement('style'), { id: 'planted' })
      style.textContent = rule
      document.head.append(style)
    }, css)
    const row = (await lineLengths(page)).find((entry) => entry.where.includes('about-run'))
    return row?.longest ?? 0
  }

  expect(await longest(''), 'two columns, as shipped').toBeLessThanOrEqual(75)
  expect(await longest('.about-run { columns: 1 !important }')).toBeGreaterThan(75)
  expect(await longest('.about-run { font-size: 9px !important }')).toBeGreaterThan(75)
})

test.describe('FA-I-11 — the copy stays readable by someone reading English second', () => {
  /**
   * ⚠️ MEASURED 2026-09-07 on rendered prose, Flesch–Kincaid grade / reading ease:
   *
   *   /          8.09 / 59.4      /privacy   8.15 / 64.6
   *   /products  8.38 / 60.8      /terms     8.89 / 59.1
   *   /contact   6.07 / 66.4      all five   8.02 / 62.1
   *
   * The ceiling is 11, not 8.9. A gate set at the current value fails on the next honest
   * sentence and gets raised, which teaches everyone to raise it; set two grades clear, it
   * only fires on a real change of register — the "vertically integrated manufacturing
   * capability" direction, which `readingLevel.test.ts` shows scores above 20.
   *
   * ⚠️ PROSE ONLY, AND THE SELECTOR IS THE MEASUREMENT. `main.innerText` on /products
   * scores grade 17.5, because a gallery of card names and mono chips gives 145 words and
   * five full stops — a 29-word "sentence" with no verb. The same page restricted to
   * paragraphs is 8.4. Labels are excluded by class, which is only possible because
   * FA-I-14 gave them names.
   */
  const GRADE_CEILING = 11
  const EASE_FLOOR = 50
  // /about had a floor of its own, 45, from 28 Nov to 24 Dec 2026 (owner: his history kept its words,
  // ease 46.4). Told once, a person at a time, it reads at 60 and is held to the site's floor (D65).

  for (const path of PAGES) {
    test(`${path} reads below grade ${GRADE_CEILING}`, async ({ page }) => {
      await page.goto(path)
      const text = await page.evaluate(() => {
        const parts: string[] = []
        for (const el of document.querySelectorAll('main p, main li')) {
          // "On this page" (polish X4) repeats the headings as links: navigation, not prose; so does
          // the FAQ's question index beside the answers (2026-10-07).
          // `[data-facts]` (2026-10-07, owner's choice): the policies hub's certificate lines are
          // names (SEDEX, SMETA, OEKO-TEX, the SECP), which the syllable count reads as hard words;
          // the home page shows the same lines in `.facts-grid`, skipped above for the same reason.
          // With them the hub scored 48.9 ease; without them 64.7. Its own sentences still count.
          // No `[data-quote]` since 2026-11-28: /about's mission, the one sentence it skipped,
          // left the page on the owner's word.
          if (
            el.closest(
              '.product-card, .filter-bar, .facts-grid, .legal__toc, .faq-layout__index, [data-facts]',
            )
          ) {
            continue
          }
          if (
            ['section-number', 'subhead', 'field-label', 'label'].some((name) =>
              el.classList.contains(name),
            )
          ) {
            continue
          }
          // A list item that holds paragraphs is read through them, once (owner's choice,
          // 2026-10-09). `main p, main li` matched the item AND its paragraphs, so a stage of the
          // factory walkthrough counted twice, the second time as one run-on sentence with no full
          // stop ("01 Pre-Production & Planning We talk…"): ease 47.9 counted so, 60.0 counted once.
          if (el.tagName === 'LI' && el.querySelector('p')) continue
          const value = ((el as HTMLElement).innerText ?? '').trim()
          if (value.split(/\s+/).length < 5) continue
          parts.push(value)
        }
        return parts.join(' ')
      })

      const score = readability(text)
      // Two controls in one: a page with no prose returns null rather than a flattering
      // zero, and a selector that stopped matching cannot pass by measuring nothing.
      expect(score, `${path}: no prose was selected to score`).not.toBeNull()
      expect(score?.words, `${path}: too little prose to score honestly`).toBeGreaterThan(25)

      expect(
        score?.grade,
        `${path} reads at grade ${score?.grade} (${score?.words} words, ` +
          `${score?.wordsPerSentence} words per sentence). Shorter sentences and plainer ` +
          'words, or say here why this page has to be denser.',
      ).toBeLessThanOrEqual(GRADE_CEILING)
      expect(score?.ease, `${path} reading ease fell to ${score?.ease}`).toBeGreaterThanOrEqual(
        EASE_FLOOR,
      )
    })
  }
})

test.describe('FA-H-09 — a request for more contrast is answered', () => {
  /**
   * ⚠️ THE SITE ANSWERED `prefers-contrast: more` WITH ZERO BLOCKS. Counted 2026-09-07
   * against one in the viewer's `page.css`. It is a different request from
   * `forced-colors`, which this stylesheet handled twice: forced colours is the OS
   * replacing the palette, this is a visitor who can see colour and has said the default
   * separation is not enough.
   *
   * ⚠️ THE VALUES ARE COMPUTED FROM RENDERED PIXELS, NOT COPIED FROM THE STYLESHEET, and
   * they are read with no animation in flight — axe has reported false contrast failures
   * on this site by sampling text mid-reveal. Ratios asserted, not colours: a token may
   * be retuned, the separation may not shrink.
   */
  /*
   * ⚠️ THE ALPHA IS NOT OPTIONAL, AND LEAVING IT OUT MADE THIS TEST REPORT NO CHANGE.
   * The first version took the first three numbers out of `rgba(241, 239, 234, 0.7)` and
   * dropped the 0.7 — so the nav's resting colour scored 14.47:1, the value it only
   * reaches at full opacity, and the fix that removes exactly that 0.7 measured as
   * "14.47 -> 14.47". A translucent foreground has to be composited over its background
   * before it is a colour at all.
   */
  // Migrated to the shared library: `contrastOf(fg, bg)` composites
  // fg's own alpha over bg exactly as the four functions this replaced did — same maths,
  // now in one place. See `scripts/contrast-rules.mjs`'s header for the two real defects
  // (opacity-blind scoring) this module exists to keep catchable.

  const sample = async (page: import('@playwright/test').Page) => {
    await page.goto('/')
    /*
     * The reveal moves opacity, and measuring through it is how a contrast number comes
     * back wrong.
     *
     * ⚠️ ONLY TIME-DRIVEN ANIMATIONS ARE AWAITED. The first version awaited every
     * `getAnimations()` entry and hung for the full 30s timeout: the notch condense and
     * the section reveals run on SCROLL and VIEW timelines, whose `finished` promise
     * never settles while the page is where it is. Those two are exactly the ones that do
     * not move colour, so skipping them is not a compromise — but a fixed `waitForTimeout`
     * here would have looked like it worked and measured whatever it caught.
     */
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        document
          .getAnimations()
          .filter((animation) => animation.timeline === document.timeline)
          .map((animation) => animation.finished.catch(() => undefined)),
      )
    })
    return page.evaluate(() => {
      // A SECTION's lede, not the hero's: since 2026-09-29 the hero lede is full-strength text
      // on its ink-washed photo, not secondary text on the page background this measures. Nor
      // №01's, on its own photo since D41 (2026-10-16): the first lede on the page's ground is №02's.
      const lede = document.querySelector(
        '.site-section:not(.about-ground) .site-lede',
      ) as HTMLElement
      const nav = document.querySelector('.nav-link') as HTMLElement
      const bar = document.querySelector('.notch') as HTMLElement
      return {
        matches: matchMedia('(prefers-contrast: more)').matches,
        ledeText: getComputedStyle(lede).color,
        pageBg: getComputedStyle(document.body).backgroundColor,
        navText: getComputedStyle(nav).color,
        barBg: getComputedStyle(bar).backgroundColor,
        line: getComputedStyle(document.documentElement).getPropertyValue('--line').trim(),
      }
    })
  }

  for (const scheme of ['light', 'dark'] as const) {
    test(`${scheme}: secondary text and the nav gain real separation`, async ({
      page,
      browserName,
    }) => {
      /*
       * ⚠️ NAVIGATE ONCE BEFORE EMULATING ANYTHING, OR FIREFOX DROPS IT ON THE FLOOR.
       * Measured 2026-09-07: `emulateMedia({ colorScheme: 'dark' })` called on a page
       * that has never left `about:blank` is LOST — the following `goto` renders light,
       * and a `reload` does not recover it; a second `emulateMedia` after a navigation
       * works. So the first sample of the dark case came back on the LIGHT background
       * while the second came back dark, every ratio moved between them, and the test
       * passed with the contrast block doing nothing. The theme control below is what
       * caught it, which is the whole reason it is there.
       */
      await page.goto('/')
      await page.emulateMedia({ colorScheme: scheme, contrast: 'no-preference' })
      const before = await sample(page)
      test.skip(
        before.matches,
        `${browserName} cannot emulate prefers-contrast: no-preference here`,
      )

      await page.emulateMedia({ colorScheme: scheme, contrast: 'more' })
      const after = await sample(page)
      // The control: without this the whole test compares a page to itself.
      expect(after.matches, `${browserName} did not apply prefers-contrast: more`).toBe(true)
      expect(before.line, 'the --line token did not move at all').not.toBe(after.line)
      /*
       * ⚠️ AND THE TWO SAMPLES MUST BE IN THE SAME THEME. Firefox applied the colour
       * scheme late on the first navigation once during development, so `before` was
       * light and `after` dark — every ratio moved, for the wrong reason, and the test
       * would have gone green with the contrast block deleted.
       */
      expect(after.pageBg, `${scheme}: the two samples are in different themes`).toBe(before.pageBg)

      const ledeBefore = contrastOf(before.ledeText, before.pageBg)
      const ledeAfter = contrastOf(after.ledeText, after.pageBg)
      expect(
        ledeAfter,
        `the lede went ${ledeBefore.toFixed(2)}:1 -> ${ledeAfter.toFixed(2)}:1`,
      ).toBeGreaterThan(ledeBefore + 1)
      // Comfortably past AA for body text, which is the point of the request.
      expect(ledeAfter).toBeGreaterThanOrEqual(7)

      const navBefore = contrastOf(before.navText, before.barBg)
      const navAfter = contrastOf(after.navText, after.barBg)
      expect(
        navAfter,
        `the nav links went ${navBefore.toFixed(2)}:1 -> ${navAfter.toFixed(2)}:1`,
      ).toBeGreaterThan(navBefore)
      expect(navAfter).toBeGreaterThanOrEqual(7)
    })
  }
})

test.describe('CO-01 / CO-04 / CO-02 / CR-03 — text and control edges clear their floors', () => {
  /**
   * The audit's measured contrast misses, turned into floors that hold in BOTH themes:
   *
   *   `.filter-chip__count`      2.85:1 light, 3.98:1 dark   floor 4.5:1 (text, WCAG 1.4.3)
   *   `.btn--ghost` edge         1.43:1 light, 1.68:1 dark   floor 3:1 (control, 1.4.11)
   *   `.inquiry-form__input`     1.43:1 light, 1.68:1 dark   floor 3:1, against BOTH sides
   *
   * ⚠️ OPACITY IS PART OF THE COLOUR. The chip count failed through `opacity: 0.7`, not
   * through its `color`: a probe reading `color` alone scores it 5.10:1 and passes the
   * defect. So each element's own opacity chain is multiplied into the foreground before
   * compositing — valid here because the elements that carry opacity have no background of
   * their own — and a planted grey-on-grey must be reported as a failure before any real
   * number is trusted.
   */
  // Migrated to the shared library: `worstRatio` is the same
  // "lowest ratio among a row's pairs" this replaced. `measure()` below stays
  // self-contained (handed to `page.evaluate`, which serialises it and cannot reach
  // an import) — see `scripts/contrast-rules.mjs`'s own header for that rule.

  /**
   * In the page: each visible match's foreground — its text colour, or its top border — with
   * its opacity chain, composited over the opaque colour behind it. A border is checked
   * against what it sits on AND what surrounds it, because a field's edge must separate both.
   */
  const measure = (
    page: import('@playwright/test').Page,
    selector: string,
    part: 'text' | 'border',
  ) =>
    page.evaluate(
      ({ selector, part }) => {
        const parse = (value: string) => {
          const n = (value.match(/[\d.]+/g) ?? []).map(Number)
          return { rgb: [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0], a: n.length > 3 ? (n[3] ?? 1) : 1 }
        }
        const over = (top: { rgb: number[]; a: number }, under: number[]) =>
          top.rgb.map((v, i) => v * top.a + (under[i] ?? 0) * (1 - top.a))
        const ground = (start: Element | null): number[] => {
          const layers: { rgb: number[]; a: number }[] = []
          for (let el = start; el; el = el.parentElement) {
            const bg = parse(getComputedStyle(el).backgroundColor)
            if (bg.a > 0) layers.push(bg)
            if (bg.a >= 1) break
          }
          let colour = [255, 255, 255]
          for (const layer of layers.reverse()) colour = over(layer, colour)
          return colour
        }
        return [...document.querySelectorAll(selector)]
          .filter((el) => (el as HTMLElement).getClientRects().length > 0)
          .map((el) => {
            const style = getComputedStyle(el)
            const fg = parse(part === 'text' ? style.color : style.borderTopColor)
            let opacity = 1
            for (let node: Element | null = el; node; node = node.parentElement) {
              opacity *= Number(getComputedStyle(node).opacity)
            }
            const behind = ground(el)
            const seen = over({ rgb: fg.rgb, a: fg.a * opacity }, behind)
            const pairs: [number[], number[]][] =
              part === 'text'
                ? [[seen, behind]]
                : [
                    [seen, behind],
                    [seen, ground(el.parentElement)],
                  ]
            return { label: `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 60), pairs }
          })
      },
      { selector, part },
    )

  const settle = async (
    page: import('@playwright/test').Page,
    path: string,
    scheme: 'light' | 'dark',
  ) => {
    await page.goto(path)
    // Emulate AFTER a navigation, then navigate again: Firefox drops emulation set on
    // about:blank (measured 2026-09-07, see FA-H-09 above).
    await page.emulateMedia({
      colorScheme: scheme,
      reducedMotion: 'reduce',
      contrast: 'no-preference',
    })
    await page.goto(path)
    await page.evaluate(() => document.fonts.ready)
    const applied = await page.evaluate(
      (s) =>
        matchMedia(`(prefers-color-scheme: ${s})`).matches &&
        matchMedia('(prefers-reduced-motion: reduce)').matches,
      scheme,
    )
    expect(applied, `the ${scheme} scheme or reduced motion never reached the page`).toBe(true)
  }

  test('the probe fails a planted grey-on-grey before it grades anything (negative control)', async ({
    page,
  }) => {
    await page.goto('/')
    await page.evaluate(() => {
      const plant = (id: string, css: string) => {
        const el = document.createElement('p')
        el.id = id
        el.textContent = 'planted'
        el.style.cssText = css
        document.body.append(el)
      }
      plant('contrast-bad', 'color:#777777;background:#888888;border-top:2px solid #777777')
      plant('contrast-good', 'color:#000000;background:#ffffff')
    })
    const [bad] = await measure(page, '#contrast-bad', 'text')
    const [badEdge] = await measure(page, '#contrast-bad', 'border')
    const [good] = await measure(page, '#contrast-good', 'text')
    if (!bad || !badEdge || !good) throw new Error('the planted elements were not measured')
    expect(worstRatio(bad), 'grey on grey was not reported as a failure').toBeLessThan(1.5)
    expect(worstRatio(badEdge), 'a grey edge on grey was not reported as a failure').toBeLessThan(
      1.5,
    )
    expect(worstRatio(good), 'black on white did not read 21:1').toBeCloseTo(21, 0)
  })

  for (const scheme of ['light', 'dark'] as const) {
    test(`${scheme}: every filter-chip count clears 4.5:1`, async ({ page }) => {
      await settle(page, '/products', scheme)
      const rows = await measure(page, '.filter-chip__count', 'text')
      expect(rows.length, 'no filter-chip counts on /products to measure').toBeGreaterThan(0)
      const failing = rows.filter((row) => worstRatio(row) < 4.5)
      expect(failing.map((row) => `${row.label} ${worstRatio(row).toFixed(2)}:1`)).toEqual([])
    })

    test(`${scheme}: the outline button and the form fields have a 3:1 edge`, async ({ page }) => {
      await settle(page, '/', scheme)
      const ghost = await measure(page, '.btn--ghost', 'border')
      await settle(page, '/contact', scheme)
      const fields = await measure(page, '.inquiry-form__input', 'border')
      expect(ghost.length, 'no outline button on the home page').toBeGreaterThan(0)
      expect(fields.length, 'no form fields on /contact').toBeGreaterThan(0)
      const failing = [...ghost, ...fields].filter((row) => worstRatio(row) < 3)
      expect(failing.map((row) => `${row.label} ${worstRatio(row).toFixed(2)}:1`)).toEqual([])
    })
  }

  test('selected text is the brand pair, not the system blue (CR-03)', async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName !== 'chromium',
      "getComputedStyle(el, '::selection') is reliable in Chromium",
    )
    await page.goto('/')
    const selection = await page.evaluate(() => {
      // A SECTION's lede, not the hero's: since 2026-09-29 the hero lede is full-strength text
      // on its ink-washed photo, not secondary text on the page background this measures. Nor
      // №01's, on its own photo since D41 (2026-10-16): the first lede on the page's ground is №02's.
      const lede = document.querySelector(
        '.site-section:not(.about-ground) .site-lede',
      ) as HTMLElement
      const chosen = getComputedStyle(lede, '::selection')
      // Resolve the tokens through a real element, so the assertion follows tokens.css.
      const swatch = document.createElement('span')
      swatch.style.cssText = 'background-color:var(--volt);color:var(--ink)'
      document.body.append(swatch)
      const token = getComputedStyle(swatch)
      return {
        bg: chosen.backgroundColor,
        fg: chosen.color,
        volt: token.backgroundColor,
        ink: token.color,
      }
    })
    expect(selection.bg, 'the selection background is not --volt').toBe(selection.volt)
    expect(selection.fg, 'the selection text is not --ink').toBe(selection.ink)
  })
})

/*
 * ══ the site's own display type follows the same tracking/leading curve (TY-04, TY-05) ══
 *
 * `apps/viewer/e2e/audit-guards.spec.ts` -> "FA-C-54" already proves this for the viewer;
 * this is the site's own proof, against `.site-hero .display--hero` / `.site-section
 * .display--section` (`packages/ui/src/base.css:206-213`'s shared `.display--hero`/
 * `.display--section` classes, with `site.css:456`'s own font-size override for the hero).
 *
 * ⚠️ 360/1440 ARE NOT ASSUMED HERE — MEASURED FIRST, since the two apps' clamp ranges
 * differ (`docs/DESIGN.md` §3). At 360px: hero 34px / section 26px. At 1440px: hero 72px
 * (its clamp ceiling) / section 46px (its own ceiling, reached by 1280px already). Both
 * widths give two genuinely different sizes for each class, so the viewer's own split
 * carries over here too — a coincidence worth stating rather than assuming.
 *
 * Scoped to display type only, per this file's own convention: the mono/caps register
 * (`.mono`, `.label`, `.section-number`) is tuned to constant optical tracking, not this
 * inverse law, so it is deliberately not measured here.
 */
test.describe('TY-04 / TY-05 — the site tracks and leads its display type the same way', () => {
  const WIDTHS = [360, 1440] as const

  const read = async (page: import('@playwright/test').Page, width: number) => {
    await page.setViewportSize({ width, height: 1200 })
    await page.goto('/')
    await page.evaluate(() => document.fonts.ready)
    return page.evaluate(() => {
      const metric = (el: Element | null, label: string) => {
        if (!el) return null
        const style = getComputedStyle(el)
        const size = Number.parseFloat(style.fontSize)
        const spacing =
          style.letterSpacing === 'normal' ? 0 : Number.parseFloat(style.letterSpacing)
        const leading =
          style.lineHeight === 'normal' ? Number.NaN : Number.parseFloat(style.lineHeight)
        return { label, size, trackingEm: spacing / size, leadingRatio: leading / size }
      }
      const hero = metric(document.querySelector('.site-hero .display--hero'), 'hero')
      const section = metric(document.querySelector('.site-section .display--section'), 'section')
      const lede = metric(document.querySelector('.site-lede'), 'lede')
      return { hero, section, lede }
    })
  }

  for (const width of WIDTHS) {
    test(`the hero tracks tighter than a section heading at ${width}px, both tighter than lede`, async ({
      page,
    }) => {
      const { hero, section, lede } = await read(page, width)

      // The control: both elements must actually be found and at genuinely different
      // sizes, or the pairwise claim below is vacuous.
      expect(hero, `.site-hero .display--hero was not found at ${width}px`).not.toBeNull()
      expect(section, `.site-section .display--section was not found at ${width}px`).not.toBeNull()
      expect(lede, `.site-lede was not found at ${width}px`).not.toBeNull()
      const [h, s, l] = [hero!, section!, lede!]
      expect(
        h.size,
        `the hero (${h.size}px) is not larger than a section heading (${s.size}px) at ` +
          `${width}px, so there is no optical range for the tracking curve to follow`,
      ).toBeGreaterThan(s.size)

      expect(
        h.trackingEm,
        `at ${width}px the hero renders at ${h.size}px tracked ${h.trackingEm.toFixed(4)}em ` +
          `while a section heading renders at ${s.size}px tracked ${s.trackingEm.toFixed(4)}em. ` +
          'The larger optical size must be tracked TIGHTER (TY-04).',
      ).toBeLessThan(s.trackingEm)

      expect(
        h.leadingRatio,
        `the hero leads no tighter than the lede at ${width}px (TY-05)`,
      ).toBeLessThan(l.leadingRatio)
      expect(
        s.leadingRatio,
        `a section heading leads no tighter than the lede at ${width}px (TY-05)`,
      ).toBeLessThan(l.leadingRatio)
    })
  }
})

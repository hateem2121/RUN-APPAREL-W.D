import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/*
 * ══ No empty band taller than the owner's best pages allow (look-and-feel audit, 28 Nov 2026) ══
 *
 * Measured that day at 1440px with the audit's `empty.py` over full-page pictures: every section had
 * 120px of padding top and bottom and every hero 158px, and the rule between two sections (`--line`,
 * 1.43:1) is too faint to break the gap, so each meeting was one empty band of 248-288px. The fabrics
 * guide had 19 of them over 160px. The owner: "emptiness like what is currently present at the site
 * does not look good at all"; his best pages (products, home) have nothing much over 160px.
 *
 * This asks the page for the tallest vertical gap inside `<main>` with nothing drawn across the
 * whole width: no line of text, picture, control or form field. A faint rule or the paper grid does
 * not count, as it does not to a reader. 200px is 72 + 72 of padding plus the most leading measured
 * around a heading or a last line (about 40px), with a little slack for engines that draw text a few
 * pixels apart. The negative control puts the old 120px back and must fail.
 *
 * And phones are no tighter: the owner said phones read well today, so at 390px a section keeps its
 * 64px and a hero its 64px bottom.
 */
const PAGES = [
  '/guides',
  '/guides/sportswear-fabrics-and-weights',
  '/guides/garment-printing-methods',
  '/faq',
  '/glossary',
  '/policies',
  '/privacy',
  '/journal',
  '/case-studies',
]

const LIMIT = 200

async function open(page: Page, path: string, width: number) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width, height: 900 })
  await page.goto(path)
  await scriptsHaveRun(page)
  await page.evaluate(() => document.fonts.ready)
}

/** The tallest run of page height inside `<main>` where nothing is drawn, and where it starts. */
const tallestGap = (page: Page) =>
  page.evaluate(() => {
    const main = document.querySelector('main')
    if (!main) return { gap: Number.NaN, at: 0, drawn: 0 }
    const spans: [number, number][] = []
    const add = (rect: DOMRect) => {
      if (rect.height > 1 && rect.width > 1) spans.push([rect.top + scrollY, rect.bottom + scrollY])
    }
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const node = walker.currentNode
      if (!node.textContent?.trim()) continue
      const parent = node.parentElement
      if (!parent || parent.closest('[aria-hidden="true"]') || !parent.checkVisibility()) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      for (const rect of range.getClientRects()) add(rect)
    }
    for (const el of main.querySelectorAll(
      // `.btn`: a link drawn as a button is a control too, and its edge is what a reader sees
      // (25 Dec 2026: only its words were counted, 24px inside the edge).
      'img, svg, canvas, video, input, textarea, select, button, .btn',
    )) {
      if (el.closest('[aria-hidden="true"]') && el.tagName !== 'IMG') continue
      if ((el as HTMLElement).checkVisibility?.() === false) continue
      add(el.getBoundingClientRect())
    }
    spans.sort((a, b) => a[0] - b[0])
    const mainTop = main.getBoundingClientRect().top + scrollY
    let reach = spans[0]?.[0] ?? mainTop
    let gap = 0
    let at = 0
    for (const [top, bottom] of spans) {
      if (top - reach > gap) {
        gap = top - reach
        at = reach
      }
      reach = Math.max(reach, bottom)
    }
    return { gap: Math.round(gap), at: Math.round(at), drawn: spans.length }
  })

test.describe('no empty band over 200px at 1440px (audit of 28 Nov 2026)', () => {
  for (const path of PAGES) {
    test(`${path}`, async ({ page }) => {
      await open(page, path, 1440)
      const { gap, at, drawn } = await tallestGap(page)
      // The control: a page that measured nothing would pass for the wrong reason. Ten, because the
      // journal and case studies are short shells until their stories come (15 measured locally).
      expect(drawn, 'nothing drawn was found').toBeGreaterThan(10)
      expect(gap, `an empty band of ${gap}px starting ${at}px down`).toBeLessThanOrEqual(LIMIT)
    })
  }

  test('NEGATIVE CONTROL: an empty band planted between two sections is caught', async ({
    page,
  }) => {
    await open(page, '/policies', 1440)
    // An empty block of line breaks, no text: 12 lines of empty height between the first two
    // sections, made with no style at all (an injected style did not land on these sections).
    const planted = await page.evaluate(() => {
      const first = document.querySelector('main .site-section')
      if (!first) return 0
      const gap = document.createElement('div')
      gap.append(...Array.from({ length: 12 }, () => document.createElement('br')))
      first.after(gap)
      return gap.getBoundingClientRect().height
    })
    expect(planted, 'the planted band did not land').toBeGreaterThan(LIMIT)
    expect((await tallestGap(page)).gap).toBeGreaterThan(LIMIT)
  })
})

test.describe('phones keep the room they had (audit of 28 Nov 2026)', () => {
  for (const path of ['/guides/sportswear-fabrics-and-weights', '/policies', '/faq']) {
    test(`${path} at 390px: 64px in every section and under the hero`, async ({ page }) => {
      await open(page, path, 390)
      const padding = await page.evaluate(() => ({
        sections: [...document.querySelectorAll('.site-section')].flatMap((el) => {
          const style = getComputedStyle(el)
          return [Number.parseFloat(style.paddingTop), Number.parseFloat(style.paddingBottom)]
        }),
        hero: Number.parseFloat(
          getComputedStyle(document.querySelector('.site-hero') as Element).paddingBottom,
        ),
      }))
      expect(padding.sections.length).toBeGreaterThan(0)
      expect(Math.min(...padding.sections)).toBeGreaterThanOrEqual(64)
      expect(padding.hero).toBeGreaterThanOrEqual(64)
    })
  }
})

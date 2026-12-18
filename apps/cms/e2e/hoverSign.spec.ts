import { afterCurtain } from './curtain'
import { expect, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

type Page = import('@playwright/test').Page

/**
 * A plain hover sign where the cursor ring was the only one (owner, 17 Dec 2026, visual audit theme
 * H; `site-hover-sign.css`). With "Reduce motion" on the ring is not drawn, and these controls showed
 * nothing on hover. One control of each kind, hovered as a person would, both ways: with the ring off
 * the sign appears; with the ring drawn the look is what it was, because the ring is the sign there and
 * the owner kept the cursor as it is (polish F4).
 */
const CONTROLS: Array<{ path: string; selector: string; reads: 'underline' | 'edge' | 'ring' }> = [
  { path: '/glossary', selector: '.glossary-term__more a', reads: 'underline' },
  { path: '/', selector: '.consent__text a', reads: 'underline' },
  { path: '/journal', selector: '.journal-card__link', reads: 'underline' },
  { path: '/', selector: '.family-card__link', reads: 'underline' },
  { path: '/contact', selector: '.inquiry-form__more-summary', reads: 'underline' },
  { path: '/products', selector: '.catalog-filter__search', reads: 'edge' },
  // The chosen dot: its ring was already ink, so a "darker" ring showed nothing (census, 18 Dec).
  { path: '/products', selector: '.card-gallery__dot[aria-pressed="true"]', reads: 'ring' },
]

const asAHuman = () => Object.defineProperty(navigator, 'webdriver', { get: () => false })

/** The look the sign changes: the control's underline, its edge, and a dot's ring. */
async function lookOf(page: Page, selector: string): Promise<string> {
  return page.evaluate((s) => {
    const el = document.querySelector(s) as HTMLElement
    const cs = getComputedStyle(el)
    return [
      cs.textDecorationLine,
      cs.textDecorationThickness,
      cs.textUnderlineOffset,
      cs.borderTopColor,
      getComputedStyle(el, '::before').outlineColor,
    ].join(' ')
  }, selector)
}

async function hoverLooks(page: Page, path: string, selector: string) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(path)
  await scriptsHaveRun(page)
  await afterCurtain(page)
  const control = page.locator(selector).first()
  await control.scrollIntoViewIfNeeded()
  await page.mouse.move(1, 1)
  const before = await lookOf(page, selector)
  const box = await control.boundingBox()
  if (!box) throw new Error(`${selector} on ${path} has no box`)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.waitForTimeout(400)
  const after = await lookOf(page, selector)
  return { before, after }
}

for (const { path, selector, reads } of CONTROLS) {
  test(`${path} ${selector}: with the ring off, hovering it shows a plain ${reads} sign`, async ({
    page,
  }) => {
    await page.addInitScript(asAHuman)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const { before, after } = await hoverLooks(page, path, selector)
    expect(
      await page.evaluate(() => document.documentElement.classList.contains('has-custom-cursor')),
      'the ring is drawn, so this measured the wrong case',
    ).toBe(false)
    expect(after, 'nothing changed on hover').not.toBe(before)
  })

  test(`${path} ${selector}: with the ring drawn, hovering it looks as it always did`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'the ring is the same script in every engine')
    await page.addInitScript(asAHuman)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    const { before, after } = await hoverLooks(page, path, selector)
    expect(
      await page.evaluate(() => document.documentElement.classList.contains('has-custom-cursor')),
      'the ring never mounted, so this proves nothing about it',
    ).toBe(true)
    expect(after).toBe(before)
  })
}

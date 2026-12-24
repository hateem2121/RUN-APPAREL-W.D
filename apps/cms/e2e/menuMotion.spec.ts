import { SITE_MENU_ID, SITE_MENU_NAME } from '../../../packages/shared/src/siteBar'
import { menuMotionFaults, sweepMenu } from '../../../scripts/menu-motion-probe.mjs'
import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * D62 (owner, 24 Dec 2026): the menu opens and closes as one shape. Read frame by frame with the
 * clock stopped (scripts/menu-motion-probe.mjs says how and why).
 *
 * WHAT IT WAS, on the live site that day, in Chromium, WebKit and Firefox: closing at 1440px the bar
 * jumped from 384 to 1,404px in one frame, two links vanished before the menu faded (Chromium) or the
 * whole menu vanished in one frame (WebKit, Firefox); opening, the bar was at full width in one 8ms
 * step and the last row landed at 368ms, long after the panel. Each test here failed on that code.
 */

const PATH = '/about'
const MENU = `#${SITE_MENU_ID}`

async function open(page: Page, width: number, height = 900) {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width, height })
  await page.goto(PATH)
  await scriptsHaveRun(page)
  expect(
    await page.evaluate(() => matchMedia('(prefers-reduced-motion: no-preference)').matches),
    'reduced motion is on, so there is no movement to read',
  ).toBe(true)
}

test.describe('the menu opens and closes as one shape (D62) — the site', () => {
  for (const width of [320, 390, 834, 1440, 1920]) {
    test(`at ${width}px: one width, one direction, no row lost, every row in time`, async ({
      page,
    }) => {
      await open(page, width)
      const opening = await page.evaluate(sweepMenu, { opening: true })
      expect(menuMotionFaults(opening, { opening: true })).toEqual([])
      const closing = await page.evaluate(sweepMenu, { opening: false })
      expect(menuMotionFaults(closing, { opening: false })).toEqual([])
      expect(closing.after.seen, 'the menu is still on screen').toBe(false)
    })
  }

  test('opened part way down the page it grows out of the small bar, and goes back to it', async ({
    page,
  }) => {
    await open(page, 1440)
    await page.evaluate(() => window.scrollTo(0, 700))
    const height = () =>
      page.locator('.notch').evaluate((bar) => Math.round(bar.getBoundingClientRect().height))
    await expect.poll(height, { message: 'the bar never took its small size' }).toBe(52)
    const opening = await page.evaluate(sweepMenu, { opening: true })
    expect(opening.before.height).toBeCloseTo(52, 0)
    expect(opening.after.height).toBeCloseTo(60, 0)
    expect(menuMotionFaults(opening, { opening: true })).toEqual([])
    const closing = await page.evaluate(sweepMenu, { opening: false })
    expect(closing.after.height).toBeCloseTo(52, 0)
    expect(menuMotionFaults(closing, { opening: false })).toEqual([])
  })

  test('closed half way open, it turns round from where it is; so does opened half way closed', async ({
    page,
  }) => {
    await open(page, 1440)
    const widths = await page.evaluate((id) => {
      const menu = document.getElementById(id) as HTMLElement
      const bar = document.querySelector('.notch') as HTMLElement
      const width = () => bar.getBoundingClientRect().width
      const at = (t: number) => {
        for (const a of document.getAnimations()) {
          if (!(a.effect as KeyframeEffect)?.target?.closest('.notch-shell')) continue
          a.pause()
          a.currentTime = t
        }
        return width()
      }
      const rest = width()
      menu.showPopover()
      const opening = at(56)
      menu.hidePopover()
      const turned = at(0)
      const goingBack = at(40)
      menu.showPopover()
      const turnedAgain = at(0)
      const goingOut = at(40)
      return { rest, opening, turned, goingBack, turnedAgain, goingOut }
    }, SITE_MENU_ID)
    expect(widths.opening, 'it had not started').toBeGreaterThan(widths.rest + 20)
    expect(widths.opening, 'it had already landed').toBeLessThan(370)
    expect(widths.turned).toBeCloseTo(widths.opening, 0)
    expect(widths.goingBack).toBeLessThan(widths.turned)
    expect(widths.turnedAgain).toBeCloseTo(widths.goingBack, 0)
    expect(widths.goingOut).toBeGreaterThan(widths.turnedAgain)
  })

  test('a link still in sight while the menu closes takes the tap', async ({ page }) => {
    await open(page, 390)
    const under = await page.evaluate((id) => {
      const menu = document.getElementById(id) as HTMLElement
      // The bar's own only: the page has scroll-driven ones, which have no time to set.
      const running = () =>
        document
          .getAnimations()
          .filter((a) => (a.effect as KeyframeEffect)?.target?.closest('.notch-shell'))
      menu.showPopover()
      for (const a of running()) a.finish()
      const box = (menu.children[0] as HTMLElement).getBoundingClientRect()
      menu.hidePopover()
      for (const a of running()) {
        a.pause()
        a.currentTime = 24
      }
      const x = box.left + box.width / 2
      return document
        .elementFromPoint(x, box.top + box.height / 2)
        ?.closest('a')
        ?.getAttribute('href')
    }, SITE_MENU_ID)
    expect(under).toBe('/products')
  })

  test('once closed nothing of it can be reached, and at rest it has no box (no page fetched ahead)', async ({
    page,
  }) => {
    await open(page, 390)
    const state = () =>
      page.locator(MENU).evaluate((menu) => ({
        display: getComputedStyle(menu).display,
        visibility: getComputedStyle(menu).visibility,
      }))
    expect((await state()).display, 'the menu has a box before it was ever opened').toBe('none')
    const button = page.getByRole('button', { name: SITE_MENU_NAME, exact: true })
    await button.click()
    await expect(page.locator(MENU)).toBeVisible()
    await button.click()
    await expect.poll(async () => (await state()).visibility).toBe('hidden')
    await expect
      .poll(async () => (await state()).display, {
        message: 'the closing mark was never taken off',
      })
      .toBe('none')
  })
})

test.describe('a row answers with a speed line (D62) — the site', () => {
  const line = (page: Page, name: string) =>
    page
      .locator(MENU)
      .getByRole('link', { name, exact: true })
      .evaluate((row) => ({
        line: Number.parseFloat(getComputedStyle(row, '::before').scale),
        word: getComputedStyle(row.querySelector('.nav-link__label') as Element).translate,
        left: Math.round(row.getBoundingClientRect().left),
        colour: getComputedStyle(row).color,
        scale: getComputedStyle(row).scale,
      }))

  /** The open menu, landed: a row read on the first frame stands 86px to the right (reduced motion). */
  async function openMenu(page: Page) {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(PATH)
    await scriptsHaveRun(page)
    await page.getByRole('button', { name: SITE_MENU_NAME, exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect
      .poll(() =>
        page
          .locator('.notch-shell')
          .evaluate((shell) => getComputedStyle(shell).getPropertyValue('--notch-open')),
      )
      .toBe('1')
  }

  test('for a pointer and for a press, and the row itself stays still', async ({ page }) => {
    await openMenu(page)
    const rest = await line(page, 'Guides')
    expect(rest).toMatchObject({ line: 0, scale: 'none' })
    expect(rest.word.startsWith('0px'), rest.word).toBe(true)

    await page.locator(MENU).getByRole('link', { name: 'Guides', exact: true }).hover()
    await expect.poll(async () => (await line(page, 'Guides')).line).toBe(1)
    const hovered = await line(page, 'Guides')
    expect(hovered.word).toMatch(/^26px/)
    expect(hovered.left, 'the row moved under the pointer').toBe(rest.left)
    expect((await line(page, 'About')).line, 'another row answered too').toBe(0)

    await page.mouse.down()
    // --volt, #cdf345
    await expect.poll(async () => (await line(page, 'Guides')).colour).toBe('rgb(205, 243, 69)')
    const pressed = await line(page, 'Guides')
    expect(pressed.line).toBeCloseTo(1.2, 2)
    expect(pressed.scale, 'the press shrinks the row again').toBe('none')
  })

  test('for the keyboard', async ({ page }) => {
    await openMenu(page)
    expect((await line(page, 'Guides')).line).toBe(0)
    await page
      .locator(MENU)
      .getByRole('link', { name: 'Guides', exact: true })
      .evaluate((row) => (row as HTMLElement).focus({ focusVisible: true } as FocusOptions))
    await expect.poll(async () => (await line(page, 'Guides')).line).toBe(1)
  })
})

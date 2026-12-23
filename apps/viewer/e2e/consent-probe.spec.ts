import { expect, type Page, test } from '@playwright/test'

const asAHuman = `Object.defineProperty(Navigator.prototype, 'webdriver', {
  get: () => false,
  configurable: true,
})`

async function openGarment(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/n001/wine')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  // ⚠️ WAIT FOR App.tsx's FOCUS HAND-OFF, or it lands mid-test. It moves focus to the page
  // wrapper once the preloader leaves, which can be after the <h1> shows: a Tab pressed
  // before it reached the skip link, then the hand-off took focus away ("inactive"). PR #110's
  // CI failed "after the skip link…" on WebKit twice that way; 1 in 40 locally.
  await page.waitForFunction(() => document.activeElement?.id === 'viewer-top')
}

const banner = (page: Page) => page.getByRole('region', { name: 'Cookie choice' })

test.describe('probe', () => {
  for (let run = 0; run < 30; run += 1)
    test(`probe ${run}`, async ({ page, context, browserName }) => {
      await context.addInitScript(asAHuman)
      await page.setViewportSize({ width: 390, height: 844 })
      await openGarment(page)
      await expect(banner(page)).toBeVisible()

      // While at the top of the page, .action-bar is visible and focusable without triggering
      // keepClear's scroll.
      const askBarBtn = page.locator('.action-bar .contact__ask')
      await askBarBtn.focus()
      await expect(askBarBtn).toBeFocused()
      expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(0)
      await page.evaluate(() =>
        document.getElementById('viewer-top')?.focus({ preventScroll: true }),
      )

      const tabKey = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
      const pos = () =>
        page.evaluate(() => {
          const e = document.activeElement as HTMLElement
          const r = e.getBoundingClientRect()
          const c = document.querySelector('.consent__card')?.getBoundingClientRect()
          const b = document.querySelector('.action-bar')
          const g = b?.getBoundingClientRect()
          return {
            el: [Math.round(r.top), Math.round(r.bottom)],
            card: [Math.round(c?.top ?? 0), Math.round(c?.bottom ?? 0)],
            bar: [Math.round(g?.top ?? 0), Math.round(g?.bottom ?? 0)],
            tucked: b?.hasAttribute('data-tucked'),
            y: Math.round(scrollY),
            page: document.documentElement.scrollHeight,
            footer: !!document.querySelector('.site-footer'),
            pad: getComputedStyle(document.documentElement).scrollPaddingBottom,
            anims: document.getAnimations().length,
          }
        })
      const hidden: string[] = []
      let reachedCard = false
      for (let stop = 0; stop < 55; stop += 1) {
        await page.keyboard.press(tabKey)
        const under = await page.evaluate(() => {
          const el = document.activeElement
          const card = document.querySelector('.consent__card')
          const actionBar = document.querySelector('.action-bar')
          if (!(el instanceof HTMLElement) || !card || el === document.body) return null
          if (card.contains(el)) return 'IN_CARD'
          if (actionBar?.contains(el)) return 'IN_ACTION_BAR'
          const a = el.getBoundingClientRect()
          const c = card.getBoundingClientRect()
          const underCard =
            a.top >= c.top && a.bottom <= c.bottom && a.left >= c.left && a.right <= c.right
          if (underCard) {
            return `card: ${el.tagName.toLowerCase()} “${el.textContent?.trim().slice(0, 30)}”`
          }
          if (actionBar && getComputedStyle(actionBar).visibility === 'visible') {
            const b = actionBar.getBoundingClientRect()
            const underBar =
              a.top >= b.top && a.bottom <= b.bottom && a.left >= b.left && a.right <= b.right
            if (underBar) {
              return `action-bar: ${el.tagName.toLowerCase()} “${el.textContent?.trim().slice(0, 30)}”`
            }
          }
          return null
        })
        if (under === 'IN_CARD') reachedCard = true
        else if (under && under !== 'IN_ACTION_BAR') {
          hidden.push(under)
          const p1 = await pos()
          await page.waitForTimeout(500)
          console.log('LOG', JSON.stringify({ under, soon: p1, later: await pos() }))
        }
      }
      expect(reachedCard, 'the Tab walk never reached the question').toBe(true)
      expect(hidden, 'Tab stops obscured by the cookie card or inquiry bar').toEqual([])
    })
})

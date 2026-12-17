import { expect, test } from './offlineMedia'

/**
 * Small layout points of the visual audit of 17 Dec 2026 on the website, measured with reduced
 * motion on (the config asks for it; Playwright applies it since 1.63, viewer-layout rule).
 */

/*
 * The closing after a page's last links ("Tell us what you're making." after a case study's
 * garments or a journal post's "Read more") stood 0-11px under the list, where the rest of those
 * pages part their sections by 64-72px. This suite's database holds no case study, so a seeded
 * journal post, which draws the same two blocks in the same order (`JournalPost.tsx`), is measured.
 */
for (const width of [390, 1280]) {
  test(`the closing stands a section's space under the last links at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/journal/seeded-company-news')
    const gap = await page.evaluate(() => {
      const links = document.querySelector('.see-also')
      const closing = links?.nextElementSibling
      if (!links || !closing?.classList.contains('section-head')) return null
      return closing.getBoundingClientRect().top - links.getBoundingClientRect().bottom
    })
    expect(gap, 'no "Read more" list followed by the closing on the seeded post').not.toBeNull()
    expect(gap).toBeGreaterThanOrEqual(64)
  })
}

/*
 * The home page's closing buttons on a phone stood 215, 139 and 353px wide under a first screen
 * whose buttons all run the full width (`.site-actions`). Now each is the row's whole width.
 */
for (const width of [320, 390, 430]) {
  test(`the home page's closing buttons are the row's full width at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    const m = await page.locator('.works-ask__actions').evaluate((row) => ({
      row: row.getBoundingClientRect().width,
      buttons: [...row.children].map((button) => button.getBoundingClientRect().width),
    }))
    expect(m.buttons.length, 'no closing buttons').toBeGreaterThan(0)
    for (const button of m.buttons) expect(Math.abs(button - m.row), `${m.buttons}`).toBeLessThan(1)
  })
}

import { intentTreeFor, stateTreeFor } from '../tapStore.mjs'
import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

type Request = Awaited<ReturnType<Page['waitForRequest']>>

/**
 * Every link is in the menu on every screen since 18 Dec 2026 (owner, D60), so a visitor opens it
 * first, and Next prefetches its links as they come into view (the note on hidden links below).
 */
async function openMenu(page: Page) {
  await page.locator('.notch__menu-btn').click()
  await expect(page.locator('#site-menu:popover-open')).toHaveCount(1)
}

/**
 * stateTreeFor (tapStore.mjs) rebuilds the `next-router-state-tree` header a settled tap sends, so
 * the post-deploy warm-ups can fill the store with exactly what buyers will ask for. This holds it
 * to Chromium's own header for every menu link on /faq and /ru/faq: a Next.js upgrade that changes
 * the format fails here, before a warm-up starts filling keys nobody asks for.
 *
 * The click is a plain `element.click()`, never a hover: a hover would prefetch the page ahead
 * (IntentLink) and the tap would send no request at all.
 *
 * A language link (`hreflang`, today only the Russian footer's «English») is left out of both
 * tests: it is a plain `<a>` to the other language's root layout, so the browser loads that page
 * whole and sends no tree at all (CI, 2026-11-15, when the bar had one: "/ru/faq: the tap sent no
 * tree"). The warm-ups have nothing to keep for it. LanguageLink.tsx says why it is plain.
 */
test.skip(({ browserName }) => browserName !== 'chromium', 'measured in Chromium')

for (const start of ['/faq', '/ru/faq'] as const) {
  test(`a settled tap from ${start} sends the tree stateTreeFor builds`, async ({ page }) => {
    await page.goto(start)
    await expect(page.locator('h1')).toBeVisible()
    await scriptsHaveRun(page)
    await openMenu(page)
    // Only links a visitor can see: Next prefetches a link as it enters the viewport, so a hidden
    // one (a closed menu) is still unknown at the tap, and the browser then sends the START page's
    // own tree instead (measured 27 Oct; kept correctly, never warmed).
    const paths: string[] = await page.evaluate(
      (from) => [
        ...new Set(
          [...document.querySelectorAll<HTMLAnchorElement>('header a[href^="/"]:not([hreflang])')]
            .filter((a) => {
              const box = a.getBoundingClientRect()
              return box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < innerHeight
            })
            .map((a) => new URL(a.href).pathname)
            .filter((path) => path !== from && !/^\/(?:ru\/)?products\/[^/]+/.test(path)),
        ),
      ],
      start,
    )
    expect(paths.length, `no menu links found on ${start}`).toBeGreaterThan(2)

    for (const path of paths) {
      await page.goto(start)
      await expect(page.locator('h1')).toBeVisible()
      await scriptsHaveRun(page)
      await openMenu(page)
      await page.waitForTimeout(2500) // the menu's routes are prefetched: the tap is settled
      let tree: string | null = null
      const listen = (request: Request) => {
        const url = new URL(request.url())
        if (
          url.pathname === path &&
          url.searchParams.has('_rsc') &&
          !request.headers()['next-router-prefetch']
        ) {
          tree = request.headers()['next-router-state-tree'] ?? null
        }
      }
      page.on('request', listen)
      await page.evaluate((to) => {
        const link = [...document.querySelectorAll<HTMLAnchorElement>('header a[href^="/"]')].find(
          (a) => new URL(a.href).pathname === to,
        )
        link?.click()
      }, path)
      await page.waitForURL((url) => url.pathname === path)
      page.off('request', listen)
      expect(tree, `${path}: the tap sent no tree`).not.toBeNull()
      expect(tree, `${path}: the browser's tree and stateTreeFor differ`).toBe(
        stateTreeFor(path, start),
      )
    }
  })

  /**
   * A hover fetches the page ahead (IntentLink, `prefetch={true}`) with a tree of its own, which
   * the warm-ups keep beside the tap's (review of 27 Oct; the live check that day found every hover
   * in a fresh region drawn). intentTreeFor rebuilds it; this holds it to Chromium's own header for
   * every menu link on /faq and /ru/faq, so a Next.js upgrade that changes the format fails here
   * first.
   */
  test(`a hover on ${start} sends the tree intentTreeFor builds`, async ({ page }) => {
    await page.goto(start)
    await expect(page.locator('h1')).toBeVisible()
    await scriptsHaveRun(page)
    await openMenu(page)
    const paths: string[] = await page.evaluate(
      (from) => [
        ...new Set(
          [...document.querySelectorAll<HTMLAnchorElement>('header a[href^="/"]:not([hreflang])')]
            .filter((a) => {
              const box = a.getBoundingClientRect()
              return box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < innerHeight
            })
            .map((a) => new URL(a.href).pathname)
            .filter((path) => path !== from && !/^\/(?:ru\/)?products\/[^/]+/.test(path)),
        ),
      ],
      start,
    )
    expect(paths.length, `no menu links found on ${start}`).toBeGreaterThan(2)

    for (const path of paths) {
      await page.goto(start)
      await expect(page.locator('h1')).toBeVisible()
      await scriptsHaveRun(page)
      await openMenu(page)
      await page.waitForTimeout(1000)
      const fetched = page.waitForRequest((request) => {
        const url = new URL(request.url())
        return (
          url.pathname === path &&
          url.searchParams.has('_rsc') &&
          !request.headers()['next-router-prefetch']
        )
      })
      // With or without a #fragment: since #891 Contact links to /contact#inquiry.
      await page
        .locator(`header a[href="${path}"]:visible, header a[href^="${path}#"]:visible`)
        .first()
        .hover()
      const tree = (await fetched).headers()['next-router-state-tree'] ?? null
      expect(tree, `${path}: the browser's hover tree and intentTreeFor differ`).toBe(
        intentTreeFor(path, start),
      )
    }
  })
}

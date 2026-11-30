import { expect, type Page, test } from '@playwright/test'
import {
  breakLighting,
  breakModel,
  captureWebglContexts,
  loseWebglContexts,
  NOTICE,
  restoreWebglContexts,
  waitForModel,
} from '../faults'

/**
 * SC-2, THE WEEKLY FAULT DRILL (audit 29 Nov 2026; owner chose to build it, 30 Nov 2026).
 *
 * Breaks the live garment page IN THIS BROWSER ONLY — its own network layer and its own GPU
 * context — and asserts the degraded state a buyer is meant to get. Run weekly by
 * `.github/workflows/fault-drill.yml`; `heartbeat.yml` raises the alarm when it stops passing.
 *
 * READ-ONLY. It fills no form and sends nothing: every request that is not a GET is refused here,
 * as is every analytics host, and Sentry's envelopes are read and then refused, so a planted error
 * never reaches Sentry and the drill never reaches the weekly diagnostics digest.
 *
 * Run it locally against your own build:
 *   DRILL_ORIGIN=http://localhost:4173 DRILL_PATH=/n001/wine npx playwright test -c playwright.drill.config.ts
 */

const PATH = process.env.DRILL_PATH ?? '/products/rxps/wine'

/** Analytics hosts the page may call: never touched by the drill. */
const ANALYTICS =
  /(^|\.)(posthog\.com|google-analytics\.com|googletagmanager\.com|analytics\.ahrefs\.com|cloudflareinsights\.com|aplo-evnt\.com)$/
const SENTRY = /(^|\.)sentry\.io$/

/**
 * Refuse everything that could write somewhere; record Sentry's envelope item types, then refuse
 * them too. Returns the list the page tried to send Sentry.
 */
async function readOnly(page: Page): Promise<string[]> {
  const sentryItems: string[] = []
  await page.route('**/*', (route) => {
    const request = route.request()
    const host = new URL(request.url()).hostname
    if (SENTRY.test(host)) {
      for (const line of (request.postData() ?? '').split('\n')) {
        try {
          const parsed = JSON.parse(line) as { type?: unknown }
          if (typeof parsed.type === 'string') sentryItems.push(parsed.type)
        } catch {
          // a payload line; only item headers carry a type
        }
      }
      return route.abort('blockedbyclient')
    }
    if (ANALYTICS.test(host)) return route.abort('blockedbyclient')
    if (!['GET', 'HEAD'].includes(request.method())) return route.abort('blockedbyclient')
    return route.fallback()
  })
  return sentryItems
}

test.describe('SC-2 fault drill on the garment page', () => {
  test('a failed lighting file keeps the turnable model, in neutral light (VWR-01)', async ({
    page,
  }) => {
    await readOnly(page)
    await breakLighting(page)
    await page.goto(PATH)
    await waitForModel(page, 90_000)
    await expect(page.locator(NOTICE)).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'front' })).toBeEnabled()
    const lighting = await page.evaluate(
      () =>
        (document.querySelector('model-viewer') as { environmentImage?: string } | null)
          ?.environmentImage,
    )
    expect(lighting).toBe('neutral')
  })

  test('a failed model gives the picture and the notice, never an empty stage', async ({
    page,
  }) => {
    await readOnly(page)
    await breakModel(page)
    await page.goto(PATH)
    await expect(page.locator(NOTICE)).toBeVisible({ timeout: 90_000 })
    await expect(page.locator('.stage__picture')).toBeVisible()
    await expect(page.locator('model-viewer')).toHaveCount(0)
  })

  test('a lost GPU context gives the picture, and the model returns when it is restored (VWR-05)', async ({
    page,
  }) => {
    await readOnly(page)
    await captureWebglContexts(page)
    await page.goto(PATH)
    await waitForModel(page, 90_000)
    expect(await loseWebglContexts(page), 'no WebGL context to lose').toBeGreaterThan(0)
    await expect(page.locator(NOTICE)).toBeVisible()
    await expect(page.locator('model-viewer')).toHaveCount(0)
    await restoreWebglContexts(page)
    await waitForModel(page, 90_000)
    await expect(page.locator(NOTICE)).toHaveCount(0)
  })

  test('Sentry hears nothing from a clean visit, and an event once something breaks (WEB-13)', async ({
    page,
  }) => {
    const sentryItems = await readOnly(page)
    await page.goto(PATH)
    await waitForModel(page, 90_000)
    // The SDK sent its per-visit session when the page went idle or hidden (E-061: ~1.8 s after
    // load). Give it both.
    await page.waitForTimeout(5_000)
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
      document.dispatchEvent(new Event('visibilitychange'))
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
    })
    await page.waitForTimeout(3_000)
    // Not `toEqual([])`: the SDK also sends a `client_report` (its count of events it DROPPED,
    // e.g. a second transport error in `beforeSend`), and that exists only when something did
    // break. Measured on main's code, 30 Nov: a clean visit sent `session` and `client_report`.
    expect(sentryItems, 'a clean visit sent Sentry a session').not.toContain('session')
    expect(sentryItems, 'a clean visit sent Sentry an error').not.toContain('event')

    // The control: a real uncaught error still reaches the SDK and becomes an `event`, so the
    // silence above is Sentry configured, not Sentry absent. Read here and refused: never sent.
    await page.evaluate(() => {
      setTimeout(() => {
        throw new Error('SC-2 fault drill: planted error, refused before it left the browser')
      }, 0)
    })
    await expect.poll(() => sentryItems, { timeout: 15_000 }).toContain('event')
    expect(sentryItems).not.toContain('session')
  })
})

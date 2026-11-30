import type { Page } from '@playwright/test'

/**
 * Faults planted in the browser's own network and GPU layers, shared by the local suite
 * (`webgl.spec.ts`) and the weekly drill against the live site (`drill/faults.drill.ts`, SC-2), so
 * the two can never assert different degraded states.
 *
 * Nothing here touches a server: a route answers inside this browser only, and a lost context is
 * this tab's own GPU context.
 */

/**
 * The lighting file answered by an HTML page, as a hotel Wi-Fi sign-in or a content blocker does —
 * the live case behind Sentry VIEWER-R (audit VWR-01, 29 Nov 2026).
 */
export async function breakLighting(page: Page): Promise<void> {
  await page.route('**/env/*.hdr', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<html><body>Sign in to the Wi-Fi</body></html>',
    }),
  )
}

/** Every request for a `.glb` model fails, as on a dropped connection. */
export async function breakModel(page: Page): Promise<void> {
  await page.route(/\.glb(\?|$)/, (route) => route.abort('failed'))
}

/**
 * Keep every WebGL context the page creates, so a test can lose and restore the REAL one.
 *
 * ⚠️ NOT the canvas in `<model-viewer>`'s shadow root: that one is 2D. model-viewer 4.x draws
 * through one shared, offscreen canvas made with `document.createElement` (Renderer.js), out of
 * reach of page script — so an earlier test that called `loseContext()` on the shadow canvas
 * asserted nothing (webgl.spec.ts, "a lost WebGL context is reported as such"). Wrapping
 * `getContext` before any page script runs is what reaches it.
 */
export async function captureWebglContexts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const kept: WebGLRenderingContext[] = []
    ;(window as unknown as { __glContexts: WebGLRenderingContext[] }).__glContexts = kept
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: Parameters<typeof original>
    ) {
      const context = original.apply(this, args)
      if (context && /webgl/i.test(String(args[0])) && !kept.includes(context as never)) {
        kept.push(context as WebGLRenderingContext)
      }
      return context
    } as typeof original
  })
}

/** Lose every captured context. Returns how many were lost, so a test can refuse zero. */
export async function loseWebglContexts(page: Page): Promise<number> {
  return page.evaluate(() => {
    const w = window as unknown as {
      __glContexts?: WebGLRenderingContext[]
      __loseExts?: WEBGL_lose_context[]
    }
    w.__loseExts = (w.__glContexts ?? [])
      .filter((context) => !context.isContextLost())
      .map((context) => context.getExtension('WEBGL_lose_context'))
      .filter((ext): ext is WEBGL_lose_context => ext !== null)
    for (const ext of w.__loseExts) ext.loseContext()
    return w.__loseExts.length
  })
}

/** Give back every context `loseWebglContexts` took. */
export async function restoreWebglContexts(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __loseExts?: WEBGL_lose_context[] }
    for (const ext of w.__loseExts ?? []) ext.restoreContext()
  })
}

/** Resolves once `<model-viewer>` is on the page with its model loaded. */
export async function waitForModel(page: Page, timeout = 30_000): Promise<void> {
  await page.waitForFunction(
    () => Boolean((document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded),
    undefined,
    { timeout },
  )
}

/** The words of the picture-instead-of-3D notice, which shows only when 3D is off. */
export const NOTICE = '.stage__error:not([hidden])'

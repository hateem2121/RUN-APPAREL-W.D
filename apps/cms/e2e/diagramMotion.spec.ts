import { expect, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * The guides' diagrams show how each stitch is made (owner, 10 Dec 2026; `DiagramMotion.tsx`). What
 * would have to break for these to fail: the motion running for someone who asked for less, the
 * drawing left part-drawn when the motion ends, or a step far shorter than `--slow` because the
 * served stylesheet writes `.8s` and a reader took it for 0.8ms (the count-up and the globe read
 * `--showpiece` that way; `lib/cssTime.ts`).
 */
const GUIDE = '/guides/stitch-and-seam-types'
/** The lockstitch panel: a needle thread at step 1, the bobbin thread at step 2. */
const LOCKSTITCH = '#stitch-classes .guide-diagram__panel:nth-child(3)'

test.describe('the guide diagrams move, and only when they may', () => {
  test('under reduced motion nothing moves and there is no pause button', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false })
    })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(GUIDE)
    await scriptsHaveRun(page)
    await page.locator(LOCKSTITCH).scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
    await expect(page.locator('.guide-diagram__toggle')).toHaveCount(0)
    const moving = await page
      .locator(LOCKSTITCH)
      .evaluate((panel) => panel.getAnimations({ subtree: true }).length)
    expect(moving).toBe(0)
  })

  test('with motion allowed, a panel loops its steps at --slow, and its button pauses it whole', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false })
    })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto(GUIDE)
    await scriptsHaveRun(page)
    const panel = page.locator(LOCKSTITCH)
    await panel.scrollIntoViewIfNeeded()
    const motion = panel.locator('.guide-diagram__motion')
    const toggle = panel.locator('.guide-diagram__toggle')
    await expect(toggle).toHaveAccessibleName('Pause: Lockstitch')
    await expect(motion).toHaveAttribute('data-motion-state', 'playing')

    // It plays: the needle thread, then the bobbin thread one step later, each step about 800ms.
    await expect
      .poll(() => panel.evaluate((element) => element.getAnimations({ subtree: true }).length))
      .toBe(2)
    const timing = await panel.evaluate((element) =>
      element.getAnimations({ subtree: true }).map((animation) => {
        const { delay, duration } = (animation.effect as KeyframeEffect).getComputedTiming()
        return { delay: Number(delay), duration: Number(duration) }
      }),
    )
    for (const { duration } of timing) expect(duration).toBeGreaterThanOrEqual(700)
    expect(Math.max(...timing.map(({ delay }) => delay))).toBeGreaterThanOrEqual(700)

    // It loops: after the run and the hold, it plays again (WCAG 2.2.2 then asks for a pause).
    await expect
      .poll(() => panel.evaluate((element) => element.getAnimations({ subtree: true }).length), {
        timeout: 4000,
      })
      .toBe(0)
    await expect
      .poll(() => panel.evaluate((element) => element.getAnimations({ subtree: true }).length), {
        timeout: 4000,
      })
      .toBe(2)

    // Paused, nothing moves and every thread is whole.
    await toggle.click()
    await expect(toggle).toHaveAccessibleName('Play: Lockstitch')
    await expect(motion).toHaveAttribute('data-motion-state', 'paused')
    expect(await panel.evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(
      0,
    )
    const offsets = await panel.evaluate((element) =>
      [...element.querySelectorAll('[data-motion="draw"]')].map(
        (thread) => getComputedStyle(thread).strokeDashoffset,
      ),
    )
    for (const offset of offsets) expect(offset).toBe('0px')
  })
})

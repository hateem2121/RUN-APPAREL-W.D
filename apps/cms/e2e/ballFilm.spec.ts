import { BALL_FILM_PATH, YOUTUBE_ORIGIN } from '../src/lib/ballFilm'
import { afterCurtain } from './curtain'
import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * The long ORBX film's page (owner, 2 Jan 2027), in a real browser. What would have to break: anything sent to
 * YouTube by somebody who only opens the page; a visitor who accepted still having to ask; a film that
 * starts by itself; YouTube refused the page's address and shows "error 153"; something lying over the
 * player; or a step that jumps before the film was started, or not at all after.
 *
 * YouTube is played here by a small page that speaks as its player does, so no test needs YouTube. The film's
 * address is a stand-in (`E2E_YOUTUBE_ID`, serve.mjs) until the owner's is in.
 */
const PLAYER = `<!doctype html><title>player</title><script>
window.told = []
addEventListener('message', (event) => {
  const said = JSON.parse(event.data)
  told.push(said)
  if (said.event === 'listening') parent.postMessage(JSON.stringify({ event: 'initialDelivery', info: { playerState: -1 } }), '*')
})
window.at = (currentTime) => parent.postMessage(JSON.stringify({ event: 'infoDelivery', info: { currentTime, playerState: 1 } }), '*')
window.start = () => parent.postMessage(JSON.stringify({ event: 'onStateChange', info: 1 }), '*')
</script>`

async function open(
  page: Page,
  choice: 'accepted' | 'declined' | null,
  path = BALL_FILM_PATH,
  gpc = false,
) {
  const asked: { url: string; referer: string | undefined }[] = []
  await page.route(/youtube|ytimg|googlevideo|doubleclick/, async (route) => {
    const headers = await route.request().allHeaders()
    asked.push({ url: route.request().url(), referer: headers.referer })
    return route.fulfill({ contentType: 'text/html', body: PLAYER })
  })
  await page.addInitScript(
    ({ stored, signal }) => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false })
      if (signal)
        Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true })
      if (stored && !sessionStorage.getItem('set')) localStorage.setItem('run-consent', stored)
      sessionStorage.setItem('set', 'once')
    },
    { stored: choice, signal: gpc },
  )
  // The five services an Accept starts are not what these tests measure.
  await page.route(/googletagmanager|apollo\.io|facebook|ahrefs|\/rw\//, (route) => route.abort())
  await page.goto(path)
  await scriptsHaveRun(page)
  await afterCurtain(page)
  return asked
}

const player = (page: Page) => page.locator('.ball-film__screen iframe')
const steps = (page: Page) => page.locator('button.ball-film__step')

/** Who has not chosen YouTube, in both languages: nothing may go there, and the film may still be asked for. */
const NOT_CHOSEN = [
  { who: 'declined', choice: 'declined', gpc: false },
  { who: 'has not answered', choice: null, gpc: false },
  { who: 'sends Global Privacy Control', choice: null, gpc: true },
] as const
for (const { who, choice, gpc } of NOT_CHOSEN)
  for (const path of [BALL_FILM_PATH, `/ru${BALL_FILM_PATH}`])
    test(`${path}: nothing goes to YouTube for somebody who ${who}`, async ({ page }) => {
      const asked = await open(page, choice, path, gpc)
      await expect(page.locator('.ball-film__load')).toBeVisible()
      await expect(page.locator('.ball-film__steps > li')).toHaveCount(12)
      await page.waitForTimeout(1000)
      expect(asked).toEqual([])
      await expect(player(page)).toHaveCount(0)
    })

test('the page fits a phone', async ({ page }) => {
  await open(page, 'declined')
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(sideways).toBeLessThanOrEqual(0)
  }
})

test.describe('the player', () => {
  test('comes when asked for, does not start by itself, and a step jumps once it was started', async ({
    page,
  }) => {
    const asked = await open(page, 'declined')
    await page.locator('.ball-film__load').click()
    await expect(player(page)).toBeVisible()
    await expect.poll(() => asked.length).toBe(1)
    const address = new URL(asked[0]?.url ?? '')
    expect(address.origin).toBe(YOUTUBE_ORIGIN)
    expect(address.searchParams.has('autoplay')).toBe(false)
    // Without the page's address YouTube answers "error 153".
    expect(asked[0]?.referer).toBe(`${new URL(page.url()).origin}/`)
    await expect(steps(page)).toHaveCount(0)

    const frame = page.frames().find((each) => each.url().startsWith(YOUTUBE_ORIGIN))
    if (!frame) throw new Error('no player')
    await frame.evaluate(() => (window as unknown as { start: () => void }).start())
    await expect(steps(page)).toHaveCount(12)
    await steps(page).nth(1).click()
    await expect
      .poll(() => frame.evaluate(() => (window as unknown as { told: unknown[] }).told.at(-1)))
      .toEqual({ event: 'command', func: 'seekTo', args: [32, true] })
  })

  test('comes at once for somebody who accepted, with nothing in front of it', async ({ page }) => {
    await open(page, 'accepted')
    await expect(player(page)).toBeVisible()
    await player(page).scrollIntoViewIfNeeded()
    const covered = await player(page).evaluate((frame) => {
      const box = frame.getBoundingClientRect()
      const points = [0.02, 0.25, 0.5, 0.75, 0.98]
      return points
        .flatMap((x) => points.map((y) => [box.left + box.width * x, box.top + box.height * y]))
        .filter(([, y]) => (y ?? 0) > 0 && (y ?? 0) < innerHeight)
        .map(([x, y]) => document.elementFromPoint(x ?? 0, y ?? 0))
        .filter((element) => element !== frame && !element?.closest('.notch-shell')).length
    })
    expect(covered).toBe(0)
  })

  test('a search result for one step opens the film there', async ({ page }) => {
    const asked = await open(page, 'accepted', `${BALL_FILM_PATH}?t=63`)
    await expect.poll(() => asked.length).toBe(1)
    expect(new URL(asked[0]?.url ?? '').searchParams.get('start')).toBe('63')
  })

  test('an Accept on the page brings the player, and a Decline takes it away again', async ({
    page,
  }) => {
    const asked = await open(page, null)
    const card = page.locator('.consent__card')
    await card.getByRole('button', { name: 'Accept' }).click()
    await expect(player(page)).toBeVisible()
    expect(asked.length).toBe(1)
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('run:consent-open')))
    await card.getByRole('button', { name: 'Decline' }).click()
    await expect(player(page)).toHaveCount(0)
  })

  test('a player the visitor asked for stays when they decline the cookies', async ({ page }) => {
    await open(page, null)
    await page.locator('.ball-film__load').click()
    await expect(player(page)).toBeVisible()
    await page.locator('.consent__card').getByRole('button', { name: 'Decline' }).click()
    await expect(player(page)).toBeVisible()
  })

  test('on a phone the contact bar steps aside while the player is on screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page, 'accepted')
    await player(page).evaluate((frame) => frame.scrollIntoView({ block: 'end' }))
    await expect
      .poll(() =>
        player(page).evaluate((frame) => {
          const box = frame.getBoundingClientRect()
          return document.elementFromPoint(box.left + box.width / 2, box.bottom - 4) === frame
        }),
      )
      .toBe(true)
  })

  test('is as large as YouTube asks, on the first screen, in the page’s language', async ({
    page,
  }) => {
    await open(page, 'accepted', `/ru${BALL_FILM_PATH}`)
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [1280, 720],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => window.scrollTo(0, 0))
      const box = await player(page).boundingBox()
      if (!box) throw new Error('no player')
      const all = JSON.stringify({ width, height, box })
      expect(Math.min(box.width, box.height), all).toBeGreaterThanOrEqual(200)
      const shown = Math.min(box.y + box.height, height) - box.y
      expect(shown / box.height, all).toBeGreaterThan(0.66)
    }
  })

  test('our own pointer does not rest over the film', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'one engine: the same shared pointer everywhere')
    await open(page, 'accepted')
    const box = await player(page).boundingBox()
    if (!box) throw new Error('no player')
    const own = () =>
      page.evaluate(() => document.documentElement.classList.contains('has-custom-cursor'))
    await page.mouse.move(box.x - 30, box.y + 60)
    await page.mouse.move(box.x - 20, box.y + 60)
    await expect.poll(own).toBe(true)
    await page.mouse.move(box.x + 80, box.y + 80, { steps: 4 })
    await expect.poll(own).toBe(false)
  })

  test('a Decline in another tab, or on another page before coming back, takes it away', async ({
    page,
    context,
  }) => {
    await open(page, 'accepted')
    await expect(player(page)).toBeVisible()
    const other = await context.newPage()
    await other.goto('/gpc-none')
    await other.evaluate(() => localStorage.setItem('run-consent', 'declined'))
    await expect(player(page)).toHaveCount(0)
    // Kept by the browser and shown again: no answer event reaches the page, only `pageshow`.
    await page.evaluate(() => localStorage.setItem('run-consent', 'accepted'))
    await page.evaluate(() =>
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })),
    )
    await expect(player(page)).toBeVisible()
    await page.evaluate(() => localStorage.setItem('run-consent', 'declined'))
    await page.evaluate(() =>
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })),
    )
    await expect(player(page)).toHaveCount(0)
  })

  test('under the player stand the step, the time and a bar whose parts jump, never over it', async ({
    page,
  }) => {
    await open(page, 'declined')
    await page.locator('.ball-film__load').click()
    const now = page.locator('.ball-film__now')
    const bar = page.locator('.ball-film__bar > button')
    await expect(now).toHaveText('The 12 steps')
    await expect(bar).toHaveCount(12)
    await expect(bar.first()).toBeDisabled()
    const frame = page.frames().find((each) => each.url().startsWith(YOUTUBE_ORIGIN))
    if (!frame) throw new Error('no player')
    await frame.evaluate(() => (window as unknown as { at: (s: number) => void }).at(46.4))
    await expect(now).toHaveText('3. Screen print0:46 / 2:16')
    await expect(page.locator('.ball-film__bar > [data-done]')).toHaveCount(3)
    await bar.nth(9).click()
    await expect
      .poll(() => frame.evaluate(() => (window as unknown as { told: unknown[] }).told.at(-1)))
      .toEqual({ event: 'command', func: 'seekTo', args: [108.6, true] })
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      const film = await player(page).boundingBox()
      const words = await now.boundingBox()
      const first = await bar.first().boundingBox()
      const last = await bar.last().boundingBox()
      const card = await page.locator('.ball-film__card').boundingBox()
      if (!film || !words || !first || !last || !card) throw new Error('something is not drawn')
      expect(film.x + film.width, `the player leaves its card at ${width}`).toBeLessThan(
        card.x + card.width,
      )
      expect(words.y).toBeGreaterThanOrEqual(film.y + film.height - 0.5)
      expect(first.y).toBeGreaterThanOrEqual(words.y + words.height - 0.5)
      expect(last.x + last.width, `${width}`).toBeLessThanOrEqual(card.x + card.width)
      if (width === 390) expect(first.width).toBeGreaterThanOrEqual(24)
    }
  })
})

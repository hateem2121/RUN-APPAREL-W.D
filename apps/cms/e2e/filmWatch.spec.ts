import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * A soccer ball's 360° film on its own watch page (owner, 11 Dec 2026; `src/lib/filmWatch.ts`). In a
 * real browser, what a unit test cannot see:
 *   - the <video> is in the page with both files on media.wear-run.com, and the browser fetches one
 *     of them with no Content-Security-Policy refusal (the policy gained `media-src` for that host);
 *   - the film is seen without scrolling, on a 320px phone and a 1280x720 screen, and the phone
 *     never scrolls sideways;
 *   - it does not start by itself under automation (the site's rule), and the controls are there;
 *   - the Russian twin draws the Russian words.
 *
 * ⚠️ THE FILM FILES ARE SUPPLIED LOCALLY. `offlineMedia.ts` keeps this suite off the real media host;
 * a CSP check still means something, because the browser applies the policy BEFORE a request reaches
 * Playwright's interception: a refused file is never asked for. The bytes are the site's own AV1 film
 * (`public/film/`), which every engine here that plays AV1 can decode. It is 720x1280, not square
 * like the real films, which is what showed that Firefox sizes the box to a loaded file's own frame
 * (site.css, `.film-watch__video`); the box must stay square whatever the file.
 */
const FILM_BYTES = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'film', 'tie-dye-hoodie-av1.mp4'),
)

const MEDIA = 'https://media.wear-run.com'

async function serveFilms(page: Page) {
  await page.route(`${MEDIA}/*-360-*.mp4`, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'video/mp4',
      headers: { 'cross-origin-resource-policy': 'cross-origin' },
      body: FILM_BYTES,
    }),
  )
}

/** Every CSP refusal the page reports, from the event and from the console. */
async function watchRefusals(page: Page): Promise<string[]> {
  const refusals: string[] = []
  page.on('console', (message) => {
    if (/Content[- ]Security[- ]Policy|Refused to (load|execute)/i.test(message.text())) {
      refusals.push(message.text())
    }
  })
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(`Content Security Policy: ${event.violatedDirective} ${event.blockedURI}`)
    })
  })
  return refusals
}

const film = (page: Page) => page.locator('video.film-watch__video')

test.describe('a film watch page', () => {
  test('draws the film with both files on the media host, and the browser may fetch them', async ({
    page,
  }) => {
    await serveFilms(page)
    const refusals = await watchRefusals(page)
    const fetched = page.waitForRequest((request) =>
      /^https:\/\/media\.wear-run\.com\/kaizen-2026-12-24-360-(av1|h264)\.mp4$/.test(request.url()),
    )
    const response = await page.goto('/videos/kaizen-360')
    expect(response?.status()).toBe(200)
    await scriptsHaveRun(page)
    await expect(film(page)).toHaveCount(1)
    expect(
      await film(page)
        .locator('source')
        .evaluateAll((sources) => sources.map((s) => (s as HTMLSourceElement).src)),
    ).toEqual([`${MEDIA}/kaizen-2026-12-24-360-av1.mp4`, `${MEDIA}/kaizen-2026-12-24-360-h264.mp4`])
    await expect(film(page)).toHaveAttribute('preload', 'metadata')
    await expect(film(page)).toHaveAttribute('poster', `${MEDIA}/kaizen-2026-12-24-360-still.webp`)
    await expect(film(page)).toHaveAttribute('controls', '')
    await fetched
    await page.waitForLoadState('networkidle')
    expect(refusals, 'the policy refused something the page needs').toEqual([])
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('KAIZEN, turning 360°')
  })

  test('does not start by itself under automation', async ({ page }) => {
    await serveFilms(page)
    await page.goto('/videos/maxfly-360')
    await scriptsHaveRun(page)
    await expect(film(page)).toHaveJSProperty('paused', true)
    await expect(film(page)).toHaveJSProperty('muted', true)
  })

  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [1280, 720],
    [1440, 900],
  ] as const) {
    test(`the film is seen without scrolling at ${width}x${height}`, async ({ page }) => {
      await serveFilms(page)
      await page.setViewportSize({ width, height })
      await page.goto('/videos/kura-360')
      await scriptsHaveRun(page)
      const m = await page.evaluate(() => {
        const box = (
          document.querySelector('video.film-watch__video') as HTMLElement
        ).getBoundingClientRect()
        return {
          top: box.top,
          bottom: box.bottom,
          width: box.width,
          height: box.height,
          viewport: innerHeight,
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }
      })
      // Square, starting on the first screen, and at least two thirds of it on that screen.
      expect(Math.abs(m.width - m.height), JSON.stringify(m)).toBeLessThan(1)
      expect(m.top, JSON.stringify(m)).toBeLessThan(m.viewport)
      const shown = Math.min(m.bottom, m.viewport) - m.top
      expect(shown / m.height, JSON.stringify(m)).toBeGreaterThan(0.66)
      expect(m.scrollWidth, 'the page scrolls sideways').toBeLessThanOrEqual(m.clientWidth)
    })
  }

  // Side by side on a computer, stacked on a phone (owner, 11 Dec 2026, "Film and text side by
  // side"; site.css, `.film-watch__layout`). Measured on the boxes, not the CSS: a grid that never
  // applies leaves the film under the heading, and this fails.
  for (const [width, height, beside] of [
    [390, 844, false],
    [1280, 720, true],
    [1512, 698, true],
    [1920, 1080, true],
  ] as const) {
    test(`at ${width}x${height} the film is ${beside ? 'beside' : 'under'} the words`, async ({
      page,
    }) => {
      await serveFilms(page)
      await page.setViewportSize({ width, height })
      await page.goto('/videos/kaizen-360')
      await scriptsHaveRun(page)
      const m = await page.evaluate(() => {
        const box = (selector: string) =>
          (document.querySelector(selector) as HTMLElement).getBoundingClientRect().toJSON()
        return {
          film: box('.film-watch__film'),
          heading: box('.film-watch__heading'),
          actions: box('.film-watch__about .site-actions'),
          viewport: innerHeight,
        }
      })
      const all = JSON.stringify(m)
      if (beside) {
        // The words start right of the film and level with its top; the whole film, caption
        // included, and the three links are on the first screen.
        expect(m.heading.left, all).toBeGreaterThanOrEqual(m.film.right)
        expect(Math.abs(m.heading.top - m.film.top), all).toBeLessThan(48)
        expect(m.film.bottom, all).toBeLessThanOrEqual(m.viewport)
        expect(m.actions.bottom, all).toBeLessThanOrEqual(m.viewport)
        // Wider than the 398px it shipped at on a 1512x698 screen.
        expect(m.film.width, all).toBeGreaterThan(430)
      } else {
        expect(m.film.top, all).toBeGreaterThanOrEqual(m.heading.bottom)
        expect(m.actions.top, all).toBeGreaterThanOrEqual(m.film.bottom)
      }
    })
  }

  test('the Russian twin draws the Russian words and the same film', async ({ page }) => {
    await serveFilms(page)
    await page.goto('/ru/videos/orbx-360')
    await scriptsHaveRun(page)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('ORBX: обзор 360°')
    await expect(page.locator('.film-watch__caption')).toContainText(
      'расцветка «фиолетовый / голубой»',
    )
    expect(
      await film(page)
        .locator('source')
        .evaluateAll((sources) => sources.map((s) => (s as HTMLSourceElement).src)),
    ).toEqual([`${MEDIA}/orbx-2026-12-24-360-av1.mp4`, `${MEDIA}/orbx-2026-12-24-360-h264.mp4`])
  })

  test('there is no /videos page', async ({ page }) => {
    const response = await page.goto('/videos')
    expect(response?.status()).toBe(404)
  })
})

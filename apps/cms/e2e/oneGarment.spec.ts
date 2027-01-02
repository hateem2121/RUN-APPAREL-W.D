/**
 * One garment on screen, not two: on every kind of page that lays the live 3D over a still, the
 * still leaves the screen once the 3D is shown (VA-28; broken on the buyer pages until 2 Jan 2027).
 *
 * Each case adds that page's own structure to a real page of its kind, so the real stylesheets of
 * that route decide. The guides' and case studies' 3D needs garments this suite's database does not
 * hold; the buyer pages and the home page also run it with their real components
 * (`heroGarment.spec.ts`, `liveGarment.spec.ts`).
 */
import { stillsSeen } from './oneGarment'
import { expect, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

const PICTURE =
  '<picture class="product-card__picture"><img class="product-card__img" alt="" width="12" height="15" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></picture>'
const FAILED = '<span class="product-card__placeholder">[ 3D reference ]</span>'
const LIVE = '<div class="live-garment" data-phase="loading"></div>'
const HERO = `<div class="hero-garment">${LIVE}</div>`

const SURFACES = [
  {
    name: 'a buyer page',
    path: '/custom-activewear-manufacturer',
    markup: (still: string) => `<span class="family-hero__frame">${still}${HERO}</span>`,
  },
  {
    name: 'the home page',
    path: '/',
    markup: (still: string) =>
      `<figure class="proof__figure"><a class="proof__link" href="/"><span class="proof__frame">${still}</span></a>${LIVE}</figure>`,
  },
  {
    name: 'a guide',
    path: '/guides/3d-garment-reference',
    markup: (still: string) =>
      `<figure class="guide-live"><span class="guide-live__frame">${still}${HERO}</span></figure>`,
  },
  {
    name: 'a case study',
    // The list: this suite's database holds no case study, and the route's stylesheets are the same.
    path: '/case-studies',
    markup: (still: string) =>
      `<ul><li class="case-renders__item--live"><a class="case-renders__link" href="/"><span class="case-renders__frame">${still}</span></a><div class="case-renders__live">${HERO}</div></li></ul>`,
  },
]

for (const surface of SURFACES) {
  for (const [what, still] of [
    ['its picture', PICTURE],
    ['the panel of a picture that failed', FAILED],
  ] as const) {
    test(`${surface.name}: ${what} leaves the screen once the 3D is shown`, async ({ page }) => {
      // A missing page has none of the route's stylesheets, and would test nothing.
      expect((await page.goto(surface.path))?.status()).toBe(200)
      await scriptsHaveRun(page)
      await page.evaluate((html) => {
        const probe = document.createElement('div')
        probe.id = 'one-garment'
        probe.innerHTML = html
        document.body.append(probe)
      }, surface.markup(still))
      // While the 3D loads the still is what the visitor sees.
      expect(await stillsSeen(page, '#one-garment')).toBe(1)
      await page.evaluate(() => {
        const live = document.querySelector<HTMLElement>('#one-garment .live-garment')
        if (live) live.dataset.phase = 'shown'
      })
      await expect.poll(() => stillsSeen(page, '#one-garment'), { timeout: 3000 }).toBe(0)
    })
  }
}

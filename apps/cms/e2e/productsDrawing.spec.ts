import { DRAWN_UP_FRONT, NEAR_MARGIN } from '../src/lib/cardGallery'
import { answerCardPictures } from './cardPictures'
import { expect, type Page, test } from './offlineMedia'
import { holdThePageBusy, scriptsHaveNotRun, scriptsHaveRun } from './pageReady'

/**
 * /products skips drawing a card's OTHER colours until the card comes within four screens (site.css,
 * at `[data-far]`, 2026-10-21): 41 cards of up to five slides cost a
 * GitHub runner 1.1 s of style and layout on a phone, and Lighthouse live failed on it. Since
 * 2026-11-30 the WHOLE far card waits (48 cards by then, and Lighthouse live failed again), its
 * stand-in box watched by `CardGallery.tsx` so the mark goes four screens ahead.
 *
 * What would have to break for these to fail:
 * - the rule is dropped, so the far cards' colours are drawn again (the saving is gone);
 * - the rule is widened to the picture box. Measured on the live page that day, the picture box
 *   version started every card picture only once it was 29-408px ON the screen instead of about
 *   2,700px ahead, because a lazy picture inside an undrawn box has no position. Lighthouse scored
 *   that version HIGHER, so only a test like the lead test sees it;
 * - the observer watches the figure inside a waiting card instead of the card: the same trap,
 *   23-312px on the screen (live /products, phone, 2026-11-30). Its negative control plants it.
 *
 * ⚠️ THE CARDS ARE COPIED IN THE BROWSER, as in productsGrid.spec.ts: CI's seed holds one garment
 * (five colours), and a page of one card has nothing far down it. Each copy's picture gets its own
 * address, so the browser fetches it rather than reusing the first card's. Copies carry the server's
 * mark but no script, so the observer that clears it (`CardGallery.tsx`) does not run on them: the
 * seed's one card is the first, never marked. `watch` stands in for it, at the same `NEAR_MARGIN`, on
 * the box `nearTarget` (lib/cardGallery.ts) picks; those two are held by `cardGallery.test.ts`, the
 * markup by `CardGallery.test.ts`, and the real observer on the live page after the deploy.
 *
 * ⚠️ COPIED ONLY ONCE THE PAGE'S SCRIPTS HAVE RUN. Copies made before are wiped when React puts the
 * server's one card back: 41 cards became 1 again, no picture far down was fetched, and the tests
 * failed with "0 copies fetched" or read the first card as the last (21 flaky or failed results in
 * CI's WebKit over 55 runs, one of them a red run on main; pageReady.ts has the counts). The last
 * test in this file holds it.
 */

const COPIES = 41
/** Switches the rule off, for the comparison and the negative control. */
const ALL_DRAWN = '.card-gallery__slide, .product-card { content-visibility: visible !important; }'
/** The widened rule that measured as a regression. */
const BOX_SKIPPED = '.product-card__figure { content-visibility: auto; }'

/**
 * What clears a copy's mark, standing in for `CardGallery.tsx`'s observer: the card (as it does),
 * the figure inside it (the trap, for the negative control), or nothing.
 */
type Watch = 'card' | 'figure' | 'none'

async function openWithCopies(
  page: Page,
  extraCss = '',
  arrive: (page: Page) => Promise<void> = async () => {},
  watch: Watch = 'card',
) {
  await answerCardPictures(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/products')
  await arrive(page)
  await scriptsHaveRun(page)
  if ((await page.locator('.product-grid .product-card').count()) === 0) {
    if (process.env.CI) throw new Error('no card on /products, and CI seeds one')
    test.skip(true, 'no garment in this local database')
  }
  const slides = await page.evaluate(
    ({ copies, css, farFrom }) => {
      if (css)
        document.head.append(Object.assign(document.createElement('style'), { textContent: css }))
      const grid = document.querySelector('.product-grid') as HTMLElement
      const first = grid.querySelector('.product-card') as HTMLElement
      while (grid.children.length > 1) grid.lastElementChild?.remove()
      for (let n = 1; n < copies; n++) {
        const copy = first.cloneNode(true) as HTMLElement
        copy.dataset.copy = String(n)
        // The mark the server gives every card from the fifth on (`startsFar`, lib/cardGallery.ts), and
        // only those: copy n is the card at position n. ⚠️ Until 2026-11-30 every copy was marked, the
        // three on the first screen too, which the server never does. Once the whole card waited, CI's
        // WebKit cleared those three only after the scrolling had begun, and their pictures read as
        // 698px late (run 46481384398) while the page itself never holds a first-screen card back.
        if (n >= farFrom) copy.querySelector('.product-card__figure')?.setAttribute('data-far', '')
        // Its own address per copy, lazy like every card below the first screen.
        // ⚠️ A FRESH `<img>`, NOT THE CLONED ONE MUTATED IN PLACE (2026-12-12): once card 0 also
        // loads lazily below `ProductsFilmHero`, `first.cloneNode(true)` copies an already-loaded
        // lazy `<img>` and mutating its `srcset`/`src` made Chromium fetch all 40 copies at once
        // before scrolling started (0 copies recorded while scrolling in CI `site chromium 2/2`).
        // Creating a fresh `<img>` with `loading="lazy"` set before `srcset`/`src` matches a
        // server-rendered lazy card across all three engines.
        for (const old of copy.querySelectorAll<HTMLImageElement>(
          '.card-gallery__slide:first-child img',
        )) {
          const img = document.createElement('img')
          img.loading = 'lazy'
          const mark = (url: string) => `${url}${url.includes('?') ? '&' : '?'}copy=${n}`
          for (const { name, value } of old.attributes) {
            if (name === 'loading' || name === 'fetchpriority') continue
            if (name === 'srcset') {
              img.setAttribute(
                name,
                value
                  .split(', ')
                  .map((entry) => {
                    const [url, size] = entry.split(' ')
                    return `${mark(url as string)} ${size ?? ''}`.trim()
                  })
                  .join(', '),
              )
            } else if (name === 'src') {
              img.setAttribute(name, mark(value))
            } else {
              img.setAttribute(name, value)
            }
          }
          old.replaceWith(img)
        }
        grid.append(copy)
      }
      return first.querySelectorAll('.card-gallery__slide').length
    },
    { copies: COPIES, css: extraCss, farFrom: DRAWN_UP_FRONT },
  )
  if (watch !== 'none')
    await page.evaluate(
      ({ margin, onCard }) => {
        const near = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (!entry.isIntersecting) continue
              const card = entry.target.closest('.product-card')
              card?.querySelector('.product-card__figure')?.removeAttribute('data-far')
              near.unobserve(entry.target)
            }
          },
          { rootMargin: margin },
        )
        for (const figure of document.querySelectorAll('[data-copy] .product-card__figure'))
          near.observe(onCard ? (figure.closest('.product-card') ?? figure) : figure)
      },
      { margin: NEAR_MARGIN, onCard: watch === 'card' },
    )
  return slides
}

/** Whether each card's second colour is drawn: [the first card on the screen, the last card]. */
async function secondColourDrawn(page: Page) {
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll('.product-grid > .product-card')]
    // ⚠️ ASK ABOUT SOMETHING INSIDE THE SLIDE, NEVER THE SLIDE. The box that carries
    // `content-visibility: auto` is never skipped itself, only its contents, so the slide always
    // answers "drawn" (the first version of this test did, and passed nothing). `<picture>` is
    // `display: contents` and always answers "not drawn", so the picture or the hidden name is asked.
    const drawn = (card: Element | undefined) =>
      (
        card?.querySelectorAll('.card-gallery__slide')[1]?.querySelector('img, span') as
          | HTMLElement
          | null
          | undefined
      )?.checkVisibility({ contentVisibilityAuto: true }) ?? null
    ;(cards[0] as HTMLElement).scrollIntoView({ block: 'center' })
    return new Promise<{ near: boolean | null; far: boolean | null; firstOfFar: boolean | null }>(
      (done) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            done({
              near: drawn(cards[0]),
              far: drawn(cards.at(-1)),
              firstOfFar:
                (
                  cards
                    .at(-1)
                    ?.querySelector(
                      '.card-gallery__slide img, .card-gallery__slide span',
                    ) as HTMLElement | null
                )?.checkVisibility({
                  contentVisibilityAuto: true,
                }) ?? null,
            }),
          ),
        ),
    )
  })
}

/** One copy's picture: which copy (its position on the page), and how far below the screen it started. */
type Lead = { copy: number; px: number }

/** The latest-starting picture, named, so a failure says which card was late. */
function latest(leads: Lead[]): Lead {
  return leads.reduce((worst, lead) => (lead.px < worst.px ? lead : worst))
}

/** The middle lead: what the rule does to the cards, not to the one a slow frame caught. */
function medianPx(leads: Lead[]): number {
  const sorted = leads.map((lead) => lead.px).sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? (sorted[mid] as number)
    : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2
}

/**
 * How far below the screen each copy's picture was when the browser asked for it, scrolling down.
 *
 * ⚠️ THE POSITION IS WORKED OUT AFTERWARDS, FROM TIMES, NOT READ WHEN THE REQUEST IS SEEN. The first
 * version asked the page for the card's position from the request event, and by the time that
 * question ran the page could have scrolled on a step or more: one Chromium run read -39px for a
 * picture that had started thousands of pixels ahead. Each scroll step is logged with the page's
 * clock and each request's start comes from the browser's own timing, both in epoch milliseconds.
 */
async function pictureLeadPx(page: Page): Promise<Lead[]> {
  const starts: { copy: string; at: number }[] = []
  page.on('requestfinished', (request) => {
    const copy = /[?&]copy=(\d+)/.exec(request.url())?.[1]
    const at = request.timing().startTime
    if (copy && at > 0) starts.push({ copy, at })
  })
  /*
   * 400px steps: far finer than the ~2,600px lead being measured.
   *
   * ⚠️ THE PAGE SCROLLS ITSELF, IN ONE CALL (29 Nov 2026). Driven from here, each step was two round
   * trips to the browser, and on CI's Firefox each took about a second: in the traces of PR #511's
   * run 46232742817 a step's evaluate took a median 888 ms and its 120 ms pause 999 ms, so one pass
   * took about 82 s and the second tab's load met the 90 s limit (#509's second run and #511 failed on
   * both tries). The steps, the pauses and the page's own clock are as before; only the trips went.
   * (Before that, 2026-10-21: one pass timed out at 30 s, hence 400px and not finer.)
   *
   * ⚠️ EACH STEP WAITS FOR FOUR DRAWN FRAMES BEFORE ITS PAUSE (1 Dec 2026, issue #542). With the rule
   * a far picture is asked for one hop later than without it: the observer sees the card in one
   * frame, clears the mark, and the picture is laid out and found near in the next. A visitor never
   * sees that hop, but on CI's WebKit a frame could take longer than the 120 ms pause, so the request
   * landed after the NEXT step was logged and read a whole step (400px) late. The lead test below
   * failed a first try in 15 of the 22 CI runs of 30 Nov-1 Dec, and the nine logs read all the same
   * way: without the rule 644px every time, with it 512, 517, 416 or 285px (median of the far copies).
   * Waiting for frames, not a longer clock, lets each step's
   * chain finish on any machine; the traps below move pictures by screens, and still fail.
   */
  const steps = await page.evaluate(async () => {
    const log: { at: number; y: number }[] = []
    const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    window.scrollTo(0, 0)
    const height = document.documentElement.scrollHeight
    for (let y = 0; y < height; y += 400) {
      window.scrollTo(0, y)
      log.push({ at: Date.now(), y: scrollY })
      for (let n = 0; n < 4; n++) await frame()
      await pause(120)
    }
    await pause(500)
    return log
  })
  const { tops, screen } = await page.evaluate(() => ({
    screen: innerHeight,
    tops: Object.fromEntries(
      [...document.querySelectorAll<HTMLElement>('[data-copy]')].map((card) => [
        card.dataset.copy,
        card.getBoundingClientRect().top + scrollY,
      ]),
    ),
  }))
  /*
   * ⚠️ ONLY CARDS THAT START OUT OF REACH COUNT (2026-11-30): below the screen plus `NEAR_MARGIN`, so
   * only scrolling can bring them in. A card already on or near the first screen is a race with the
   * first scroll step, not a lead. On CI's WebKit (run 46481384398) the latest picture in BOTH arms
   * was such a card: 146px and 515px below the top of the screen when it was asked for, which read
   * as -698 and -329px, and failed the page for a wait the rule does not add to far cards.
   */
  const reach = screen * (1 + Number.parseFloat(NEAR_MARGIN) / 100)
  return starts.flatMap(({ copy, at }) => {
    const step = steps.filter((s) => s.at <= at).at(-1)
    const top = tops[copy]
    // Asked for before the first step (on arrival) says nothing about scrolling; leave it out.
    return step && top !== undefined && step.y > 0 && top > reach
      ? [{ copy: Number(copy), px: Math.round(top - step.y - screen) }]
      : []
  })
}

test.describe('far down /products a card waits to be drawn, and its picture does not wait', () => {
  test('a card on the screen draws every colour; the last card waits whole', async ({ page }) => {
    const slides = await openWithCopies(page)
    test.skip(slides < 2, 'the seeded garment has one colour, so there is no other colour to skip')
    expect(await secondColourDrawn(page)).toEqual({ near: true, far: false, firstOfFar: false })
  })

  test('the check sees a page that draws everything (negative control)', async ({ page }) => {
    const slides = await openWithCopies(page, ALL_DRAWN)
    test.skip(slides < 2, 'the seeded garment has one colour')
    const drawn = await secondColourDrawn(page)
    expect(drawn.far).toBe(true)
    expect(drawn.firstOfFar).toBe(true)
  })

  test('a card’s picture starts as far ahead of the screen as it does with every colour drawn', async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000)
    await openWithCopies(page)
    const withRule = await pictureLeadPx(page)
    const other = await context.newPage()
    await openWithCopies(other, ALL_DRAWN)
    const without = await pictureLeadPx(other)
    await other.close()
    // The control that the measure measured: copies far down were fetched while scrolling.
    expect(without.length, 'no copy was fetched while scrolling').toBeGreaterThanOrEqual(10)
    expect(withRule.length).toBeGreaterThanOrEqual(10)
    /*
     * ⚠️ THE MIDDLE CARD, AND NO CARD ON THE SCREEN; NOT THE SINGLE LATEST CARD (2026-11-30). Each trap
     * this file holds moves EVERY far picture: the picture box undrawn or the figure watched start
     * them on the screen, and a three-screen margin started them ~400px late in Chromium (median
     * shifted too). The latest single card is one scroll step's luck on a slow machine: CI's WebKit
     * (run 46486142148) started copies 24 and 26 at 112 and 178px against 446px without the rule,
     * while on this Mac all three engines gave the two arms IDENTICAL leads, card for card. The
     * tolerance (100px) is under one scroll step (400px), so the single latest card failed on a frame.
     */
    expect(medianPx(withRule)).toBeGreaterThanOrEqual(medianPx(without) - 100)
    const late = latest(withRule)
    expect(late.px, `copy ${late.copy} started on the screen`).toBeGreaterThan(0)
  })

  test('the check sees a rule that holds the pictures back (negative control)', async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000)
    await openWithCopies(page, BOX_SKIPPED)
    const boxSkipped = await pictureLeadPx(page)
    const other = await context.newPage()
    await openWithCopies(other, ALL_DRAWN)
    const without = await pictureLeadPx(other)
    await other.close()
    expect(without.length).toBeGreaterThanOrEqual(10)
    expect(latest(boxSkipped).px).toBeLessThan(latest(without).px - 100)
  })

  test('the check sees an observer that watches the figure inside a waiting card (negative control)', async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000)
    await openWithCopies(page, '', undefined, 'figure')
    const onFigure = await pictureLeadPx(page)
    const other = await context.newPage()
    await openWithCopies(other, ALL_DRAWN)
    const without = await pictureLeadPx(other)
    await other.close()
    expect(without.length).toBeGreaterThanOrEqual(10)
    expect(onFigure.length, 'no copy was fetched while scrolling').toBeGreaterThanOrEqual(10)
    expect(latest(onFigure).px).toBeLessThan(latest(without).px - 100)
  })

  test('the copies are still there once the page’s scripts have run (the control for the wait)', async ({
    page,
  }) => {
    // A busy page: on screen and loaded, its scripts not yet run. Copies made now would be wiped.
    await holdThePageBusy(page)
    await openWithCopies(page, '', scriptsHaveNotRun)
    // Counted only after the scripts have run: that is when copies made too early are wiped.
    await scriptsHaveRun(page)
    await page.waitForTimeout(500)
    expect(await page.locator('.product-grid > .product-card').count()).toBe(COPIES)
  })
})

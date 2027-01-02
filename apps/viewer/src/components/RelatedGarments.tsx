import {
  categoryPath,
  productLinePage,
  seeAllInCategoryLabel,
  type ViewerApiSuccess,
} from '@run-apparel/shared'
import { useEffect, useState } from 'react'
import { diagnostic } from '../lib/diagnostic'
import { SITE_ORIGIN } from '../lib/siteLinks'
import { reloadOnChunkFailure } from '../lib/staleChunkReload'
import { categoryName, pageLocale, productLineLabel, sitePath } from '../lib/locale'
import { words } from '../lib/words'

/*
 * ⚠️ THE CARDS ARE A DYNAMIC IMPORT, WITH A STYLESHEET OF THEIR OWN (`RelatedCards.tsx`,
 * `related-cards.css`), as the HD picture's dialog is (hd-image.css says why). In page.css their
 * 242 bytes of compressed rules delayed EVERY garment page's first paint by about 150 ms on slow
 * 3G: measured 2026-10-04 with RO-08 (e2e/firstPaint.spec.ts), medians 2,344 ms without them and
 * 2,492-2,496 ms with them, past the 2,400 ms ceiling. The render-blocking stylesheet ends its
 * download sharing the line with the scripts and two fonts, so each byte at its tail costs ~0.6 ms;
 * the script for the cards cost nothing measurable. The cards sit at the end of the page, so
 * their rules can wait for the page to draw.
 *
 * ⚠️ NOT `React.lazy`. A lazy component whose download fails throws to the nearest error
 * boundary, and the page's only one wraps the whole page (main.tsx): a card file lost to a deploy
 * would replace the garment with the "unavailable" screen. Here a failure leaves the cards out,
 * the label, heading and "See all" stay, and it is reported like any other failure.
 *
 * ⚠️ THE SECTION ITSELF IS DRAWN AT ONCE, with the page. It carries `data-reveal`, and the reveal
 * finds its blocks ONCE, after the first render (polish/reveal.ts): a section drawn later would
 * never be found and would stay invisible (the viewer-layout rule's `data-reveal` trap).
 *
 * ⚠️ FETCHED AS SOON AS THE PAGE'S SCRIPT RUNS, NOT WHEN THE SECTION IS DRAWN. The script runs
 * only once the page's stylesheet has arrived, so this cannot delay the first paint, and it starts
 * before the garment's answer is even asked for: by the time the section is drawn the cards are
 * almost always here, and are drawn WITH it. Fetched when the section was drawn, they arrived a
 * moment later and pushed the contact section and the footer down under a visitor already at the
 * end of the page (measured 2026-10-04: e2e/action-bar-steps-aside.spec.ts, mobile Safari).
 */
/*
 * ⚠️ A MISSING CARDS CHUNK RELOADS THE PAGE ONCE (owner, 2026-10-22; staleChunkReload.ts has the
 * guard and the incident). The failure still leaves the cards out and is still reported below.
 */
const loadCards = () => reloadOnChunkFailure('related-cards', import('./RelatedCards'))
type Cards = Awaited<ReturnType<typeof loadCards>>['default']

let readyCards: Cards | null = null
const cards = loadCards().then((module) => {
  readyCards = module.default
  return module.default
})
// Reported by the section that needed them (below), not here: the failure log may not be
// listening yet when this module first runs, and a page without the section misses nothing.
cards.catch(() => {})

/**
 * "More from this category" at the end of a garment page (polish S6, 2026-10-04; the owner's
 * four, Q27): other garments of the same category, drawn as the website draws its cards, and a
 * link to the whole category.
 *
 * The CMS chooses them and sends them with the garment's own answer
 * (apps/cms/src/endpoints/relatedGarments.ts): the ones after this garment in the website's
 * order, wrapping round. An answer cached before then has none, and a category with only this
 * garment has none; the section is then not drawn at all, its label included.
 *
 * Before "Start the conversation", which is №04 since, so the page still ends on its one prompt.
 *
 * "See all … in 3D" opens the category's gallery on the website, in the words and to the address
 * the website's own buyer pages use (packages/shared/src/categoryPages.ts).
 */
export function RelatedGarments({ data }: { data: ViewerApiSuccess }) {
  const related = data.related ?? []
  const category = data.product.category.trim()
  /*
   * A ball also links the soccer-ball page beside "See all" (owner, 2026-11-15), and keeps the
   * section when it is the category's only garment: the Kaizen is (live `related` [] that day), and
   * the soccer-ball page had 2 links from the whole site. `PRODUCT_LINE_PAGES` has the rest.
   */
  const line = productLinePage(category, data.product.garmentType ?? '')
  const shown = category !== '' && (related.length > 0 || line !== null)
  // Already here (the usual case): drawn in the same render as the section.
  const [Cards, setCards] = useState<Cards | null>(() => readyCards)

  useEffect(() => {
    if (!shown || Cards) return
    let live = true
    cards.then(
      (ready) => {
        if (live) setCards(() => ready)
      },
      (error: unknown) => {
        diagnostic('related-cards-failed', { reason: String(error).slice(0, 200) })
      },
    )
    return () => {
      live = false
    }
  }, [shown, Cards])

  if (!shown) return null
  return (
    <section className="related" aria-labelledby="related-heading" data-reveal>
      <p className="section-number">{words().moreFromCategory}</p>
      <h2 id="related-heading" className="display display--section display--grows">
        {words().moreIn(categoryName(category))[0]}
        {/* Lowercase in code: the accent no longer forces it (17 Dec 2026), and a family is no name. */}
        <span className="serif-accent">
          {words().moreIn(categoryName(category))[1].toLowerCase()}
        </span>
        {words().moreIn(categoryName(category))[2]}
      </h2>
      {Cards && related.length > 0 ? <Cards related={related} /> : null}
      <div className="related__links">
        {/* The category's own page, its only list since polish S1 (`categoryPath`). */}
        <a
          className="btn btn--ghost related__all"
          href={`${SITE_ORIGIN}${sitePath(categoryPath(category))}`}
        >
          {pageLocale() === 'ru'
            ? words().seeAllIn3d(categoryName(category))
            : seeAllInCategoryLabel(category)}
        </a>
        {line ? (
          <a className="btn btn--ghost" href={`${SITE_ORIGIN}${sitePath(line.path)}`}>
            {productLineLabel(line.path, line.label)}
          </a>
        ) : null}
      </div>
    </section>
  )
}

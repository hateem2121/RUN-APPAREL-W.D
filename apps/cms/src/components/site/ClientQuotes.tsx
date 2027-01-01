import { IntentLink as Link } from './IntentLink'
import { CASE_STUDIES_HUB } from '../../lib/caseStudies'
import { CASE_STUDIES_HUB_RU } from '../../lib/caseStudies.ru'
import type { ClientQuote } from '../../lib/caseStudyPublic'
import { IN_ENGLISH_RU } from '../../lib/journal.ru'
import type { Locale } from '../../lib/locale'

/**
 * The clients' words from the published case studies, on the home page and the seven buyer pages
 * (owner's choice, 10 Dec 2026), each linking to its case study. One quiet block: the case study
 * page's own quote look (`.case-quote`, site.css), under the hub's own name as a label.
 *
 * ⚠️ ANONYMOUS ONLY (the owner's standing choice): `clientQuotes` (lib/caseStudyPublic.ts) passes on
 * a quote only when the client agreed to it, and never one from a case study that names its client,
 * so no name or logo reaches these pages. This draws only the words, the attribution and the title.
 *
 * ON A RUSSIAN PAGE, THE SAME ENGLISH QUOTES, MARKED AS ENGLISH (owner's decision, 10 Dec 2026). The
 * quotes are CMS text, which is English only (`caseStudies.ru.ts`: the case studies stay English),
 * so /ru and the seven Russian buyer pages show them as the Russian case-study hub shows its
 * English cards (`CaseStudyPage.tsx`): the hub's Russian name as the label, the words, signature and
 * title marked `lang="en"` (WCAG 3.1.2, so a screen reader reads them in English), the link
 * `hrefLang="en"`, and «на английском» (`IN_ENGLISH_RU`, the hub's own label) in each caption. The
 * link stays on the English case study: a single case study has no Russian twin
 * (`hasRussianTwin`), so `IntentLink` leaves its address alone.
 *
 * Renders nothing when there is no quote, which is also what a database wobble gives
 * (`getCaseStudies` falls back to none, reports it and spoils the kept copy): no empty box.
 */
export function ClientQuotes({
  quotes,
  locale = 'en',
  compact = false,
  tight = false,
}: {
  quotes: readonly ClientQuote[]
  locale?: Locale
  /** When true, omits the outer `.site-section` / `.site-container` so it nests inside `.inquiry-layout`. */
  compact?: boolean
  /** A buyer page's closer spacing, and on a phone the quotes side by side to swipe (family.css). */
  tight?: boolean
}) {
  if (quotes.length === 0) return null
  const ru = locale === 'ru'
  /** The English text's language, said only on a Russian page (an English page is English already). */
  const en = ru ? 'en' : undefined
  const heading = ru ? CASE_STUDIES_HUB_RU.title : CASE_STUDIES_HUB.title
  const list = (
    <ul className={compact ? 'client-quotes client-quotes--compact' : 'client-quotes'}>
      {quotes.map((quote) => (
        <li className="client-quotes__item" key={quote.path}>
          <figure className="case-quote">
            <blockquote lang={en}>
              <p className="client-quotes__words">{quote.text}</p>
            </blockquote>
            {ru ? (
              // The signature in English, then the Russian marker, as the hub's card meta line.
              <figcaption>
                {quote.attribution ? (
                  <>
                    <span lang="en">{quote.attribution}</span>
                    {' · '}
                  </>
                ) : null}
                {IN_ENGLISH_RU}
              </figcaption>
            ) : quote.attribution ? (
              <figcaption>{quote.attribution}</figcaption>
            ) : null}
          </figure>
          {/* The case study's title names where the link goes, so each link has its own name. */}
          <Link className="client-quotes__link" href={quote.path} hrefLang={en} lang={en}>
            {quote.title} <span aria-hidden="true">→</span>
          </Link>
        </li>
      ))}
    </ul>
  )

  if (compact) {
    return (
      <div className="inquiry-trust__quotes">
        <p className="field-label">{heading}</p>
        {list}
      </div>
    )
  }

  return (
    <section
      className={tight ? 'site-section site-section--tight' : 'site-section'}
      data-site-reveal
    >
      <div className="site-container">
        <p className="subhead">{heading}</p>
        {list}
      </div>
    </section>
  )
}

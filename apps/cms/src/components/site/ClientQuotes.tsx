import { IntentLink as Link } from './IntentLink'
import { CASE_STUDIES_HUB } from '../../lib/caseStudies'
import type { ClientQuote } from '../../lib/caseStudyPublic'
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
 * ⚠️ NOTHING ON A RUSSIAN PAGE (10 Dec 2026). The quotes are CMS text, which is English only
 * (`caseStudies.ru.ts`: the case studies stay English); whether a Russian page shows them, and in
 * which words, is the owner's to decide, so until then the Russian twins draw no block.
 *
 * Renders nothing when there is no quote, which is also what a database wobble gives
 * (`getCaseStudies` falls back to none, reports it and spoils the kept copy): no empty box.
 */
export function ClientQuotes({
  quotes,
  locale = 'en',
}: {
  quotes: readonly ClientQuote[]
  locale?: Locale
}) {
  if (locale === 'ru' || quotes.length === 0) return null
  return (
    <section className="site-section" data-site-reveal>
      <div className="site-container">
        <p className="subhead">{CASE_STUDIES_HUB.title}</p>
        <ul className="client-quotes">
          {quotes.map((quote) => (
            <li className="client-quotes__item" key={quote.path}>
              <figure className="case-quote">
                <blockquote>
                  <p className="client-quotes__words">{quote.text}</p>
                </blockquote>
                {quote.attribution ? <figcaption>{quote.attribution}</figcaption> : null}
              </figure>
              {/* The case study's title names where the link goes, so each link has its own name. */}
              <Link className="client-quotes__link" href={quote.path}>
                {quote.title} <span aria-hidden="true">→</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

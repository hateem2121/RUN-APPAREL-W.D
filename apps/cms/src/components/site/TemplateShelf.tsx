import { IntentLink as Link } from './IntentLink'
import { t } from '../../lib/i18n/ui'
import type { Locale } from '../../lib/locale'
import { TEMPLATE_CATALOG, TEMPLATE_IDS } from '../../lib/templateCatalog'
import { TEMPLATE_FORM_ID } from '../../lib/templateDownload'
import { SectionHeading } from './SectionHeading'

/**
 * Dedicated "Free templates" shelf rendered directly below the hero on `/guides` and `/ru/guides`.
 * Surfaces all four owner-approved Excel workbooks from `TEMPLATE_CATALOG` with direct `.btn--ghost`
 * jump links to each guide's `#template-download` form (preserving CT-08 primary CTA budget).
 */
export function TemplateShelf({ locale = 'en' }: { locale?: Locale }) {
  const ru = locale === 'ru'
  return (
    <section
      className="site-section guide-part template-shelf"
      aria-labelledby="free-templates"
      data-site-reveal
    >
      <div className="site-container">
        <div className="template-shelf__head">
          <SectionHeading id="free-templates">{t(locale, 'Free templates')}</SectionHeading>
          <p className="template-shelf__intro">
            {t(
              locale,
              'All four Excel workbooks are free on request. Use them to prepare factory specs before sampling.',
            )}
          </p>
        </div>
        <ul className="template-shelf__grid">
          {TEMPLATE_IDS.map((id) => {
            const entry = TEMPLATE_CATALOG[id]
            const title = ru ? entry.titleRu : entry.title
            const summary = ru ? entry.summaryRu : entry.summary
            return (
              <li key={id} className="panel template-shelf__card">
                <h3 className="product-card__name">{title}</h3>
                <p className="product-card__desc">{summary}</p>
                <Link
                  className="btn btn--ghost template-shelf__action"
                  href={`${entry.page}#${TEMPLATE_FORM_ID}`}
                >
                  {t(locale, 'Jump to form')}
                  <span className="visually-hidden">: {title}</span>
                  <span aria-hidden="true"> →</span>
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

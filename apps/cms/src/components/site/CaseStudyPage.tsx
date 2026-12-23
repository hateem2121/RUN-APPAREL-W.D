import { buildContextualWhatsAppUrl, DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { IntentLink as Link } from './IntentLink'
import { CASE_STUDIES_HUB, CASE_STUDIES_PATH } from '../../lib/caseStudies'
import {
  CASE_RENDERS_NOTE_RU,
  CASE_STUDIES_HUB_RU,
  russianCaseStudySummary,
} from '../../lib/caseStudies.ru'
import type { CaseStudyView } from '../../lib/caseStudyPublic'
import { IN_ENGLISH_RU } from '../../lib/journal.ru'
import {
  englishLangAttr,
  englishLinkLangAttrs,
  resolveLocalizedText,
} from '../../lib/i18n/langAttr'
import { t } from '../../lib/i18n/ui'
import type { Locale } from '../../lib/locale'
import { FAMILIES } from '../../lib/families'
import { FAMILY_PAGE_ACTION } from '../../lib/familyPages'
import { familyInquiryHref, subjectHref } from '../../lib/inquiryForm'
import { formatPostDate } from '../../lib/journal'
import { articleJsonLd, breadcrumbTrailJsonLd, caseStudiesJsonLd } from '../../lib/structuredData'
import { ArticleImage, LinkList, SiteClosing } from './ArticleParts'
import { Breadcrumb } from './Breadcrumb'
import { LinkedWords } from './GuidePage'
import { JsonLd } from './JsonLd'
import { HeadlineFonts } from './HeadlineFonts'
import { cardImage } from '../../lib/cardImage'
import type { LiveModel, ProductCard } from '../../lib/projectPublic'
import { HeroGarment } from './HeroGarment'
import { ProductPoster } from './ProductPoster'

/**
 * The case studies (PLAN.md D9, Task 5.3): the hub at `/case-studies` and one case study at
 * `/case-studies/<slug>`.
 *
 * ⚠️ AN EMPTY HUB IS NOT A "COMING SOON" PAGE (T5, REVIEW.md R-18). With none published it shows
 * the plan's headline, what every case study will include and "Want to be our first story?" with
 * the site's one primary button, carries `noindex` (the route's metadata) and is left out of the
 * sitemap, llms.txt and every link list. The first published case study switches all of that on.
 */
export function CaseStudyIndex({
  studies,
  cards = [],
  locale = 'en',
  whatsappNumber = DEFAULT_SITE_SETTINGS.whatsappNumber,
}: {
  studies: readonly CaseStudyView[]
  /** The catalogue's cards, for each study's first studio render (visual audit, 17 Dec 2026). */
  cards?: readonly ProductCard[]
  /** Russian section (2026-11-15): a Russian hub; the case studies are English, labelled so. */
  locale?: Locale
  whatsappNumber?: string
}) {
  const ru = locale === 'ru'
  const hub = ru ? CASE_STUDIES_HUB_RU : CASE_STUDIES_HUB
  const whatsappHref = buildContextualWhatsAppUrl(whatsappNumber, locale, {
    kind: 'page',
    path: ru ? `/ru${CASE_STUDIES_PATH}` : CASE_STUDIES_PATH,
  })
  const trail = [{ name: hub.title, path: CASE_STUDIES_PATH }]
  return (
    <>
      <JsonLd data={breadcrumbTrailJsonLd(trail, locale)} />
      {studies.length > 0 ? (
        <JsonLd
          data={caseStudiesJsonLd(
            studies.map((study) => ({ path: study.path, headline: study.title })),
            locale === 'ru' ? { name: hub.title } : undefined,
          )}
        />
      ) : null}

      <section className="site-hero">
        <div className="blueprint site-hero__grid" aria-hidden="true" />
        <div className="site-container">
          <Breadcrumb trail={trail} locale={locale} />
          <p className="label">{hub.eyebrow}</p>
          {/* `hero-legal`: this headline never swaps fonts mid-visit (site.css, 2026-10-01). */}
          <HeadlineFonts locale={locale} />
          <h1 className="display display--hero hero-legal">
            {hub.heading} <span className="serif-accent">{hub.headingAccent}</span>
          </h1>
        </div>
      </section>

      {/* Three questions, each answered first (C9, owner approved 2026-11-06), before and after the
          first case study: the heading in its half, the answer and its points beside it, as a
          guide's section is drawn, with an anchor each so a buyer can be sent to one. */}
      {hub.questions.map((question) => (
        <section className="site-section" data-site-reveal key={question.id}>
          <div className="site-container prose prose--guide spread">
            <h2 id={question.id} className="display display--section">
              {question.heading}
            </h2>
            <div className="spread__body">
              <p>{question.answer}</p>
              <ul className="prose__list">
                {question.points.map((point) => (
                  <li key={point}>
                    <LinkedWords
                      text={point}
                      links={question.links.filter((link) => point.includes(link.phrase))}
                    />
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      ))}

      {studies.length > 0 ? (
        <>
          <section className="site-section" data-site-reveal>
            <div className="site-container">
              {/* Two to a row, the first one across the row only when the count is odd, so no
                  card sits alone beside an empty half (visual audit, 17 Dec 2026: two studies
                  drew one wide card and one in a third of the next row). */}
              <ul className="journal-grid journal-grid--pairs">
                {studies.map((study, index) => (
                  <CaseStudyCard
                    key={study.slug}
                    study={study}
                    render={caseStudyRenders(study.garments, cards)[0] ?? null}
                    lead={index === 0 && studies.length % 2 === 1}
                    locale={locale}
                  />
                ))}
              </ul>
            </div>
          </section>
          <section className="site-section" data-site-reveal>
            <div className="site-container">
              <SiteClosing
                locale={locale}
                inquiryHref={subjectHref('Request a quote')}
                whatsappHref={whatsappHref}
              />
            </div>
          </section>
        </>
      ) : (
        <section className="site-section" data-site-reveal>
          <div className="site-container case-first">
            <ol className="journal-topics">
              {hub.includes.map((part) => (
                <li className="journal-topics__item" key={part}>
                  {part}
                </li>
              ))}
            </ol>
            <div className="section-head case-first__ask">
              <h2 className="display display--section">{hub.firstStory}</h2>
              <div className="section-head__words">
                <div className="site-actions">
                  <Link className="btn btn--primary" href={subjectHref('Request a quote')}>
                    {ru ? t('ru', 'Start a conversation') : FAMILY_PAGE_ACTION}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </>
  )
}

/** One case study on the hub: one link, on its title, as the Journal's cards. */
function CaseStudyCard({
  study,
  render,
  lead,
  locale = 'en',
}: {
  study: CaseStudyView
  /** Its first related garment's studio render, labelled as one (owner, 2026-12-10). */
  render: CaseStudyRender | null
  lead: boolean
  locale?: Locale
}) {
  const picture = study.images[0] ?? study.share
  const summary = study.description
    ? resolveLocalizedText(
        locale,
        study.description,
        russianCaseStudySummary(study.slug, study.description),
      )
    : null
  return (
    <li className={`panel journal-card${lead ? ' journal-card--lead' : ''}`}>
      {/* The study's own garment, as its page shows it: a studio render, said to be one in the
          approved words, never the site-wide share card both studies drew until 17 Dec 2026. */}
      {render ? (
        <figure className="journal-card__render">
          <span className="journal-card__frame">
            <ProductPoster
              {...cardImage(render.url)}
              alt={render.alt}
              {...englishLangAttr(locale)}
            />
          </span>
          <figcaption className="journal-card__note">
            {locale === 'ru' ? CASE_RENDERS_NOTE_RU : CASE_RENDERS_NOTE}
          </figcaption>
        </figure>
      ) : picture ? (
        <ArticleImage
          image={picture}
          {...englishLangAttr(locale)}
          className="journal-card__img"
          sizes={
            lead
              ? '(max-width: 899px) calc(100vw - 40px), 760px'
              : '(max-width: 559px) calc(100vw - 40px), (max-width: 999px) 50vw, 420px'
          }
          eager={lead}
        />
      ) : null}
      <div className="journal-card__words">
        <p className="journal-card__meta">
          {study.facts.slice(0, 2).map((fact) => (
            <span key={fact.label} {...englishLangAttr(locale)}>
              {fact.value}
            </span>
          ))}
          {locale === 'ru' ? <span>{IN_ENGLISH_RU}</span> : null}
        </p>
        <h2
          className={
            lead
              ? 'display display--section journal-card__title'
              : 'product-card__name journal-card__title'
          }
        >
          {/* The case study is English: so its link, title and summary say on a Russian hub. */}
          <Link className="journal-card__link" href={study.path} {...englishLinkLangAttrs(locale)}>
            {study.title}
          </Link>
        </h2>
        {summary ? (
          <p className="product-card__desc" lang={summary.lang}>
            {summary.text}
          </p>
        ) : null}
      </div>
    </li>
  )
}

/**
 * One case study: the facts first, as a specification sheet (what, for whom, how many, how
 * long), the photos, then the story in three parts side by side on a wide screen, the client's
 * words when they agreed, and the garments it was made of.
 */
/**
 * The label under a case study's garment renders, approved word for word by the owner (2026-12-10):
 * the pictures are studio renders of catalogue garments like the order, never the client's own.
 */
export const CASE_RENDERS_NOTE =
  'Studio renders of similar garments from our catalogue, not the client’s order.'

/** One related garment's studio render, and the 3D laid over it when it is the one that turns. */
export type CaseStudyRender = {
  slug: string
  name: string
  href: string
  url: string
  alt: string
  /** Set on one render at most: the first whose garment's model can show the render's colour. */
  model: LiveModel | null
}

/**
 * The garment's model in the render's colour, or null when it cannot show that colour: the default
 * colour's model as the card holds it, another colour's only as a variant inside the same GLB. A
 * model in another colour than the still would swap the garment's colour as the 3D arrives.
 */
function modelIn(card: ProductCard, colourSlug: string): LiveModel | null {
  const model = card.model
  if (!model) return null
  if (colourSlug === card.defaultColourSlug) return model
  const variant = model.variants[colourSlug]
  return variant ? { ...model, variantId: variant } : null
}

/**
 * Each related garment with a studio render, read from its catalogue card (owner, 2026-12-10: the
 * case studies show renders, labelled, as there are no photos of the orders). The default colour's
 * render, else the first colour that has one; never a 3D poster, which is not a studio render.
 *
 * The first of them whose model can show it also turns in live 3D (owner, 11 Dec 2026), as the
 * guides' garment does (`GuideLiveGarment.tsx`, 10 Dec): the render first, the 3D laid over it only
 * after the visitor's first movement (`HeroGarment`). A garment the catalogue does not hold has no
 * render here at all, so it can neither open an empty column nor carry the 3D (CI's database holds
 * none of the case studies' garments; #643's first CI run failed on a missing r-afp).
 */
export function caseStudyRenders(
  garments: CaseStudyView['garments'],
  cards: readonly ProductCard[],
): CaseStudyRender[] {
  const renders = garments.flatMap((garment) => {
    const card = cards.find((entry) => entry.slug === garment.slug)
    if (!card) return []
    const colours = card.colours ?? []
    const own = colours.find((colour) => colour.slug === card.defaultColourSlug)
    const colour = [own, ...colours].find((entry) => entry?.image?.kind === 'render')
    const image = colour?.image
    return colour && image
      ? [
          {
            slug: garment.slug,
            name: garment.name,
            href: garment.href,
            url: image.url,
            alt: image.alt,
            model: modelIn(card, colour.slug),
          },
        ]
      : []
  })
  const live = renders.findIndex((render) => render.model)
  return renders.map((render, index) => (index === live ? render : { ...render, model: null }))
}

/**
 * Resolves an allowlisted `#inquiry-family-<slug>` hash for a case study from its linked catalogue
 * garments, falling back to `#inquiry-subject-quote` when no matching garment card is available.
 */
export function caseStudyInquiryHref(study: CaseStudyView, cards: readonly ProductCard[]): string {
  for (const garment of study.garments) {
    const card = cards.find((entry) => entry.slug === garment.slug)
    const family = card ? FAMILIES.find((entry) => entry.name === card.category) : undefined
    if (family) return familyInquiryHref(family.slug)
  }
  return subjectHref('Request a quote')
}

export function CaseStudyPage({
  study,
  cards = [],
  whatsappNumber = DEFAULT_SITE_SETTINGS.whatsappNumber,
}: {
  study: CaseStudyView
  cards?: readonly ProductCard[]
  whatsappNumber?: string
}) {
  const renders = caseStudyRenders(study.garments, cards)
  const inquiryHref = caseStudyInquiryHref(study, cards)
  const whatsappHref = buildContextualWhatsAppUrl(whatsappNumber, 'en', {
    kind: 'page',
    path: study.path,
  })
  const trail = [
    { name: CASE_STUDIES_HUB.title, path: CASE_STUDIES_PATH },
    { name: study.title, path: study.path },
  ]
  const [first, ...rest] = study.images
  const facts = study.facts.map((fact) =>
    fact.label === 'For whom' && study.clientName
      ? { ...fact, value: `${study.clientName}, ${fact.value}` }
      : fact,
  )
  return (
    <>
      <JsonLd data={breadcrumbTrailJsonLd(trail)} />
      <JsonLd
        data={articleJsonLd({
          path: study.path,
          headline: study.title,
          description: study.description,
          image: study.share ?? first ?? null,
          datePublished: study.publishedAt,
          dateModified: study.updatedAt,
          author: null,
        })}
      />

      <article>
        <header className="site-hero journal-hero">
          <div className="blueprint site-hero__grid" aria-hidden="true" />
          <div className="site-container">
            <Breadcrumb trail={trail} />
            <p className="label">{CASE_STUDIES_HUB.eyebrow}</p>
            <HeadlineFonts />
            <h1
              className={`display display--hero hero-legal${study.title.length >= 36 ? ' display--long' : ''}`}
            >
              {study.title}
            </h1>
            {study.description ? <p className="site-lede">{study.description}</p> : null}
            <p className="journal-card__meta">
              <time dateTime={study.publishedAt}>{formatPostDate(study.publishedAt)}</time>
            </p>
          </div>
        </header>

        <section className="site-section">
          <div className="site-container">
            <dl className="case-facts">
              {facts.map((fact) => (
                <div key={fact.label}>
                  <dt>{fact.label}</dt>
                  <dd>{fact.value}</dd>
                </div>
              ))}
            </dl>
            {study.specs && study.specs.length > 0 ? (
              <div className="case-specs">
                <h2 className="case-specs__heading">Production specification</h2>
                <div
                  className="case-specs__table-wrap"
                  role="region"
                  aria-label="Production specification"
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: a scroll area must take focus so a keyboard can scroll it (WCAG 2.1.1)
                  tabIndex={0}
                >
                  <table className="case-specs__table">
                    <thead>
                      <tr>
                        <th scope="col">Parameter</th>
                        <th scope="col">Specification</th>
                      </tr>
                    </thead>
                    <tbody>
                      {study.specs.map((spec) => (
                        <tr key={spec.label}>
                          <th scope="row">{spec.label}</th>
                          <td>{spec.value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {first ? (
          <div className="site-container case-photos">
            <figure className="case-photos__lead">
              <ArticleImage
                image={first}
                className="journal-hero__img"
                sizes="(max-width: 1439px) calc(100vw - 40px), 1400px"
                eager
              />
            </figure>
            {rest.map((image) => (
              <figure className="case-photos__more" key={image.url}>
                <ArticleImage
                  image={image}
                  className="journal-hero__img"
                  sizes="(max-width: 899px) calc(100vw - 40px), 50vw"
                />
              </figure>
            ))}
          </div>
        ) : null}

        <section className="site-section">
          <div className="site-container case-story">
            {study.story.map((part, index) => (
              <div className="case-story__part" key={part.label}>
                <p className="case-story__number" aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </p>
                <h2 className="product-card__name">{part.label}</h2>
                {part.paragraphs.map((text) => (
                  <p key={text}>{text}</p>
                ))}
              </div>
            ))}
          </div>
        </section>

        {study.quote ? (
          <section className="site-section">
            <div className="site-container">
              <figure className="case-quote">
                <blockquote>
                  <p>{study.quote.text}</p>
                </blockquote>
                {study.quote.attribution ? (
                  <figcaption>{study.quote.attribution}</figcaption>
                ) : null}
              </figure>
            </div>
          </section>
        ) : null}
      </article>

      <section className="site-section" data-site-reveal>
        <div className="site-container">
          {renders.length > 0 ? (
            <figure className="case-renders">
              <ul className="case-renders__list">
                {renders.map((render) => (
                  <li
                    key={render.href}
                    className={render.model ? 'case-renders__item--live' : undefined}
                    data-case-live={render.model ? render.slug : undefined}
                  >
                    <a className="case-renders__link" href={render.href}>
                      <span className="case-renders__frame">
                        <ProductPoster {...cardImage(render.url)} alt={render.alt} />
                      </span>
                      <span className="case-renders__name">{render.name}</span>
                    </a>
                    {/* The 3D lies over the render's frame and outside its link, as the home
                        page's №03 does: a drag turns the garment rather than following the link,
                        and the link holds no button ("Turn it in 3D" on a data-saving
                        connection). Nothing is fetched before the visitor's first movement. */}
                    {render.model ? (
                      <div className="case-renders__live">
                        <HeroGarment model={render.model} label={render.name} />
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
              <figcaption className="case-renders__note">{CASE_RENDERS_NOTE}</figcaption>
            </figure>
          ) : null}
          <LinkList id="case-garments" title="Garments" links={study.garments} plain />
          <SiteClosing inquiryHref={inquiryHref} whatsappHref={whatsappHref} />
        </div>
      </section>
    </>
  )
}

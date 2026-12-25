import '../../app/(frontend)/faq-most.css'
import '../../app/(frontend)/products.css'
import {
  buildContextualWhatsAppUrl,
  PRODUCT_LINE_LABELS_RU,
  PRODUCT_LINE_PAGES,
} from '@run-apparel/shared'
import { IntentLink as Link } from './IntentLink'
import type { ClientQuote, ProductCard, PublicSiteSettings } from '../../lib/content'
import { FACTORY_PAGE } from '../../lib/aboutPages'
import { FACTORY_PAGE_RU } from '../../lib/aboutPages.ru'
import { wholePhoto } from '../../lib/factoryPhotos'
import { ruPhoto } from '../../lib/factoryPhotos.ru'
import { FAMILIES, familyPictures } from '../../lib/families'
import { FAMILY_NAMES_RU, FAMILY_PHOTO_ALT_RU } from '../../lib/families.ru'
import {
  FAMILY_PAGE_ACTION,
  type FamilyPage,
  familyHref,
  familyOf,
  makesHref,
  orderPhotoSlug,
  rangeGuidePaths,
} from '../../lib/familyPages'
import { faqTopicAt, faqTopicsForBuyerPage } from '../../lib/faqs'
import { guideAt } from '../../lib/guides'
import { familyInquiryHref, subjectHref } from '../../lib/inquiryForm'
import { localHref } from '../../lib/i18n/localHref'
import { faqTopicAtRu, guideAtRu } from '../../lib/i18n/ruNames'
import { t } from '../../lib/i18n/ui'
import { type Locale, ruPath } from '../../lib/locale'
import { garmentPagesFor } from '../../lib/seo'
import {
  breadcrumbJsonLd,
  faqJsonLd,
  productListJsonLd,
  serviceJsonLd,
  webPageJsonLd,
} from '../../lib/structuredData'
import { trustLinksFor } from '../../lib/trustLinks'
import { LinkList } from './ArticleParts'
import { ClientQuotes } from './ClientQuotes'
import { ExternalContactLink } from './ExternalContactLink'
import { FamilyHeroPicture } from './FamilyHeroPicture'
import { GarmentGrid } from './GarmentGrid'
import { GuideTable } from './GuideTable'
import { JsonLd } from './JsonLd'
import { PhotoStage } from './PhotoStage'
import { HeadlineFonts } from './HeadlineFonts'

/** The guide that tells how an order works, once, for every buyer page (polish S4). */
const ORDER_GUIDE = guideAt('/guides/how-a-private-label-order-works')

const BALL_PICTURE = {
  url: '/families/kaizen-2026-12-24-orange-1200.webp',
  alt: 'The orange Kaizen soccer ball with the RUN crest.',
}
const BALL_PICTURE_RU = { ...BALL_PICTURE, alt: 'Оранжевый футбольный мяч Kaizen с эмблемой RUN.' }

/**
 * A buyer page: one product family, written for the words a buyer searches (2026-09-30).
 *
 * Every word comes from `lib/familyPages.ts`, which the owner approved; this file only
 * lays it out. It is built from pieces the site already has (the hero, the garment cards,
 * the numbers, the factory pictures), so it adds one CSS rule and no new look.
 *
 * ⚠️ THE ORDER IS THE ARGUMENT, top to bottom: who we are and the minimum (so a buyer can
 * leave at once if it does not fit), what is made, the garments themselves, how an order
 * works, the questions, the way in. A search engine and a skimming buyer both read the top and
 * sample the rest, so the first paragraph has to be complete on its own.
 *
 * ⚠️ THE ONLY LIST OF ITS FAMILY, AND NOTHING COPIED (polish S1 and S4, the owner's answers Q24 and
 * Q26, 2026-10-04). The garments below are the family's one list: the products page shows every
 * family under a heading that opens this page, and its old filter address forwards here. The page
 * no longer repeats the home page's numbers and factory photos, nor its own five order steps: "how
 * an order works" is one sentence and a link to the order guide, which tells it once for every page.
 * One exception since 2026-11-05 (owner: one different photo per page, never cut, as the whole
 * background): the four main pages show one WHOLE factory photo behind that block (`PhotoStage`,
 * chosen by `ORDER_PHOTO_BY_FAMILY`); the accessories and soccer ball pages show none.
 *
 * ⚠️ ONE PRIMARY BUTTON PER SCREEN, and the same words both times (`e2e/copy.spec.ts`,
 * CT-08). The second way in is a quiet link.
 *
 * ⚠️ THE QUESTIONS ARE ON THE PAGE AND IN THE DATA FROM ONE LIST. `faqJsonLd` says why a
 * question the page does not show must never be in the data.
 *
 * ⚠️ THE HERO OPENS ON THE FAMILY'S PICTURE (visual audit VA-48, owner's choice 2026-10-02): home and
 * contact open on a factory photo and these four pages opened on plain paper, so they read as less
 * finished than the pages that link to them. The picture is the one the family's home-page card
 * shows (`familyPictures`), drawn by `FamilyHeroPicture`. It sits BESIDE THE LEDE, not behind the
 * headline: the headline is the site's 72px display type, set across the whole column it takes
 * three lines, and in the half-width column a beside-the-headline picture leaves it would take six.
 * No text is ever over the picture, so the headline and lede keep the contrast they have on paper,
 * in both themes. A family with no picture at all (no garment yet, no photo of its own) keeps the
 * hero exactly as it was: the same words, in the same order, with nothing drawn.
 * Since the look-and-feel audit of 28 Nov 2026 the picture has no box (owner: "it must feel like the
 * garment lives in the hero section"), and a garment with a 3D model turns over it once the visitor
 * moves (`HeroGarment.tsx` says why at the first movement and not at load).
 *
 * Renders the page without a garment grid when the family has no card to show (a database
 * wobble returns none): the words still stand, and no empty box is drawn.
 */
export function FamilyLanding({
  page,
  products,
  settings,
  quotes = [],
  locale = 'en',
}: {
  page: FamilyPage
  products: ProductCard[]
  settings: PublicSiteSettings
  /**
   * The clients' words from the case studies (owner's choice, 10 Dec 2026), drawn after how an order
   * works and before the questions. Every page passes them; a Russian twin shows the same English
   * quotes, marked as English (owner's decision, 10 Dec 2026; `ClientQuotes.tsx`).
   */
  quotes?: readonly ClientQuote[]
  /**
   * Russian section (2026-11-15): `page` is then the Russian page (familyPages.ru.ts) and every word
   * this file writes itself is Russian; the garments' own CMS words stay English.
   */
  locale?: Locale
}) {
  const ru = locale === 'ru'
  const guide = ru ? guideAtRu : guideAt
  const orderGuide = ru ? guideAtRu(ORDER_GUIDE.path) : ORDER_GUIDE
  const factoryPage = ru ? FACTORY_PAGE_RU : FACTORY_PAGE
  const familyName = (name: string) => (ru ? (FAMILY_NAMES_RU[name] ?? name) : name)
  const family = familyOf(page)
  const line = page.productLine
  const garments = products.filter(
    (product) =>
      (line?.crossFamily || product.category === family.name) &&
      (!line || line.words.test(product.garmentType ?? '')),
  )
  // A product line page opens on its own first garment, never on the family's (2026-12-06: the
  // football kit page would otherwise open on whichever teamwear garment is first in CMS order, which
  // need not be a soccer top).
  // The ball's page opens on the ball even in the minutes before its product is published; another
  // line page with nothing published opens on the family's own photo, or on none.
  const found = line
    ? garments.length > 0
      ? (familyPictures(garments, ru)[family.slug] ?? null)
      : family.slug === 'sports-accessories'
        ? ru
          ? BALL_PICTURE_RU
          : BALL_PICTURE
        : (familyPictures([], ru)[family.slug] ?? null)
    : (familyPictures(products, ru)[family.slug] ?? null)
  // The one family photo whose alt is written in code has a Russian twin. A product's render or
  // poster is said in Russian from its name and colour (`familyPictures`, since 29 Nov 2026), since
  // the CMS types both by one English formula.
  const ruAlt = ru ? FAMILY_PHOTO_ALT_RU[family.slug] : undefined
  const picture =
    found && ruAlt && found.alt === familyPictures([])[family.slug]?.alt
      ? { ...found, alt: ruAlt }
      : found
  // The garment the picture shows, turning in 3D over it once the visitor moves (the audit of
  // 28 Nov 2026). Only when the picture IS that garment's (its render or poster, never the ball's
  // stand-in or the family's own photo) and the garment has a model; otherwise the still alone.
  const shown = line
    ? (garments.find((product) => product.category === family.name) ?? garments[0])
    : products.find((product) => product.category === family.name)
  const heroGarment =
    shown?.model &&
    found &&
    (found.url === shown.colours[0]?.image?.url || found.url === shown.posterUrl)
      ? { model: shown.model, label: `${shown.productCode} ${shown.productName}` }
      : null
  const others = FAMILIES.filter(
    (entry) =>
      familyHref(entry) !== page.path &&
      products.some((product) => product.category === entry.name),
  )
  const otherLines = PRODUCT_LINE_PAGES.filter((entry) => entry.path !== page.path)

  // The order block's parts, drawn on paper or over a whole photo (2026-11-05).
  const orderHeading = <h2 className="display display--section">{page.stepsHeading}</h2>
  const orderSlug = orderPhotoSlug(page)
  const orderPhoto = orderSlug
    ? ru
      ? ruPhoto(wholePhoto(orderSlug))
      : wholePhoto(orderSlug)
    : null
  const orderButton = (
    <Link className="btn btn--ghost" href={ORDER_GUIDE.path}>
      {family.slug === 'sports-accessories'
        ? t(locale, 'How an order works')
        : ru
          ? orderGuide.title
          : ORDER_GUIDE.title}
    </Link>
  )
  const orderList = (
    <ul className="see-also__list">
      {/* Each guide with its own approved description as the reason to open it. */}
      {rangeGuidePaths(page)
        .map(guide)
        .map((guide) => (
          <li key={guide.path}>
            <Link href={guide.path}>{guide.title}</Link>
            <p className="see-also__why">{guide.description}</p>
          </li>
        ))}
      {/* A case study the page names (the football kit page): a plain <a>, because case studies are
          English only and IntentLink would send the Russian page to a /ru address that has none. */}
      {page.caseStudy ? (
        <li>
          <a href={page.caseStudy.path}>{page.caseStudy.title}</a>
          <p className="see-also__why">{page.caseStudy.why}</p>
        </li>
      ) : null}
      {/* How every order is checked: the factory page, with its own approved description. */}
      <li>
        <Link href={factoryPage.path}>{factoryPage.title}</Link>
        <p className="see-also__why">{factoryPage.description}</p>
      </li>
    </ul>
  )

  const inquiryHref = familyInquiryHref(family.slug)
  const whatsappHref = buildContextualWhatsAppUrl(settings.whatsappNumber, locale, {
    kind: 'family',
    name: familyName(family.name),
  })

  // The lede and the hero actions: one definition for the hero with a picture and the hero without.
  const words = (
    <>
      <p className="site-lede">{page.lede}</p>
      <div className="site-actions">
        <Link className="btn btn--primary" href={inquiryHref}>
          {ru ? t('ru', 'Start a conversation') : FAMILY_PAGE_ACTION}
        </Link>
        <ExternalContactLink
          className="btn btn--ghost"
          href={whatsappHref}
          place="hero"
          locale={locale}
        >
          WhatsApp
        </ExternalContactLink>
        {garments.length > 0 ? (
          <a className="btn btn--ghost" href="#garments">
            {t(locale, 'See products in 3D')}
          </a>
        ) : null}
      </div>
    </>
  )

  return (
    <>
      <JsonLd data={webPageJsonLd(page, locale, { mainEntityFragment: 'service' })} />
      <JsonLd data={serviceJsonLd(page, ru ? familyName(family.name) : family.name, locale)} />
      <JsonLd data={breadcrumbJsonLd(page, locale)} />
      <JsonLd data={faqJsonLd(page.questions, locale, page.path)} />
      {garments.length > 0 ? (
        <JsonLd
          data={productListJsonLd(
            garments,
            ru
              ? `RUN APPAREL: ${familyName(family.name)} в 3D`
              : `RUN APPAREL ${family.name} in 3D`,
            locale,
            page.path,
          )}
        />
      ) : null}

      <section className="site-hero">
        <div className="blueprint site-hero__grid" aria-hidden="true" />
        <div className="site-container">
          <p className="label">{page.eyebrow}</p>
          {/* `hero-family`: this headline never swaps fonts mid-visit (site.css, 2026-10-01).
              `display--long`: 45-53 characters, so a phone sets it with more air (base.css, VA-45). */}
          <HeadlineFonts locale={locale} />
          <h1
            className={`display display--hero display--long hero-family${page.headingWideWord ? ' hero-family--wide-word' : ''}`}
          >
            {page.heading} <span className="serif-accent">{page.headingAccent}</span>
          </h1>
          {picture ? (
            <div className="family-hero__body">
              <div>{words}</div>
              <FamilyHeroPicture picture={picture} garment={heroGarment} />
            </div>
          ) : (
            words
          )}
        </div>
      </section>

      {/* The heading on the left and its list on the right from 900px (`.spread`, polish D1). */}
      <section className="site-section" data-site-reveal>
        <div className="site-container prose spread">
          <h2 className="display display--section">{page.makesHeading}</h2>
          <div className="spread__body">
            {/* Each line is one link, heading and words together, so a tap on either opens it and
                the target is the line's full height (`makesHref` says where it leads, and why). */}
            {page.makes.map((entry) => {
              // A plain <a> (it can lead to a 3D garment page, another Worker), so it gets the
              // Russian twin here, as IntentLink gives every other link: the language audit of
              // 2026-11-15 found /ru/custom-sports-accessories-manufacturer linking the English ball page.
              const found = makesHref(entry, garments, garmentPagesFor(locale))
              const href = found && locale === 'ru' ? localHref(found, ruPath('/')) : found
              return href ? (
                <a key={entry.group} className="makes-link" href={href}>
                  <h3 className="product-card__name prose__heading">{entry.group}</h3>
                  {entry.garments ? <p>{entry.garments}</p> : null}
                </a>
              ) : (
                <div key={entry.group} className="makes-static">
                  <h3 className="makes-static__heading prose__heading">{entry.group}</h3>
                  {entry.garments ? <p>{entry.garments}</p> : null}
                </div>
              )
            })}
            {page.specTable ? <GuideTable table={page.specTable} /> : null}
          </div>
        </div>
      </section>

      {garments.length > 0 ? (
        <section className="site-section" id="garments" data-site-reveal>
          <div className="site-container">
            <div className="section-head">
              <h2 className="display display--section">
                {ru ? (
                  <>
                    Проверьте изделие <span className="serif-accent">до&nbsp;раскроя образца.</span>
                  </>
                ) : (
                  <>
                    See it before a sample <span className="serif-accent">is&nbsp;cut.</span>
                  </>
                )}
              </h2>
              <p className="site-lede">
                {page.garmentsLede ??
                  t(
                    locale,
                    'Every garment below has its own 3D page. Turn it, zoom in and check the print, the fabric composition, the weight and the fit. Share the link with your team before anyone pays for a sample.',
                  )}
              </p>
            </div>
            {/* On the Teamwear page, a button for each sport above the cards (polish S7). */}
            {/* A product line is one sport already: the football kit page's five tops would split
                into "Soccer 4" and "Training 1" (the bib), which its own "What we make" groups as
                match shirts and training, so a line page draws no sport buttons. */}
            <GarmentGrid family={family} garments={garments} locale={locale} divide={!line} />
          </div>
        </section>
      ) : null}

      {/*
       * How an order works: the order guide's own description, and the way to it (polish S4). On
       * the four main pages the factory photo is this block's whole background, shown whole
       * (2026-11-05; `PhotoStage.tsx`); the links under it stay on paper, below, where they read.
       */}
      {orderPhoto ? (
        <>
          <PhotoStage photo={orderPhoto}>
            {orderHeading}
            <p>{ru ? orderGuide.description : ORDER_GUIDE.description}</p>
            <div className="site-actions">{orderButton}</div>
          </PhotoStage>
          <section className="site-section" data-site-reveal>
            <div className="site-container prose">{orderList}</div>
          </section>
        </>
      ) : (
        <section className="site-section" data-site-reveal>
          <div className="site-container prose spread">
            {orderHeading}
            <div className="spread__body">
              <p>{ru ? orderGuide.description : ORDER_GUIDE.description}</p>
              <div className="site-actions">{orderButton}</div>
              {orderList}
              {page.films ? (
                <nav className="see-also" aria-labelledby="family-films">
                  <p className="subhead" id="family-films">
                    {page.films.heading}
                  </p>
                  <div className="filter-bar">
                    {page.films.items.map((item) => (
                      <Link key={item.path} className="filter-chip" href={item.path}>
                        {item.label}
                      </Link>
                    ))}
                  </div>
                </nav>
              ) : null}
            </div>
          </div>
        </section>
      )}

      {/* What buyers said about orders that went that way, before the questions (10 Dec 2026). */}
      <ClientQuotes quotes={quotes} locale={locale} />

      <section className="site-section" data-site-reveal>
        <div className="site-container">
          {/*
           * The questions as a ruled table across the page, each beside its answer, as the FAQ hub
           * sets its most-asked (2026-10-07): the heading-left, answers-right spread left half the
           * screen empty, which the owner asked to be found and fixed on every page.
           */}
          <div className="company-head">
            <h2 className="display display--section">{t(locale, 'Questions buyers ask')}</h2>
            <div className="company-head__words">
              {/* PLAN.md Task 3.4: the site's FAQ, one link on (shown to the owner 2026-10-07). */}
              <Link className="faq-most__more" href="/faq">
                {t(locale, 'More answers in the FAQ')} <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
          <ol className="faq-most">
            {page.questions.map((entry) => (
              <li className="faq-most__row" key={entry.question}>
                <h3 className="faq-most__question">{entry.question}</h3>
                <div className="faq-most__answer">
                  <p>{entry.answer}</p>
                </div>
              </li>
            ))}
          </ol>
          {(() => {
            const faqTopics = faqTopicsForBuyerPage(page.path).map((topicPath) =>
              ru ? faqTopicAtRu(topicPath) : faqTopicAt(topicPath),
            )
            if (faqTopics.length === 0) return null
            return (
              <nav className="see-also" aria-labelledby="faq-topics">
                <p className="subhead" id="faq-topics">
                  {t(locale, 'More questions by topic')}
                </p>
                <div className="filter-bar">
                  {faqTopics.map((topic) => (
                    <Link key={topic.path} className="filter-chip" href={topic.path}>
                      {topic.title.replace(/^(FAQ|Вопросы): /, '')}
                    </Link>
                  ))}
                </div>
              </nav>
            )
          })()}
        </div>
      </section>

      <section className="site-section" data-site-reveal>
        <div className="site-container">
          <div className="section-head">
            <h2 className="display display--section">{page.closingHeading}</h2>
            <div className="section-head__words">
              <p className="site-lede">
                {t(
                  locale,
                  'Send the styles, quantities and specs you have. A sketch is enough to start. We reply within 24 hours, and the quote is free and commits you to nothing.',
                )}
              </p>
              <div className="site-actions">
                <Link className="btn btn--primary" href={inquiryHref}>
                  {ru ? t('ru', 'Start a conversation') : FAMILY_PAGE_ACTION}
                </Link>
                {/* The form with "Samples" already chosen (owner, 10 Dec 2026; `subjectHref`). */}
                <Link className="btn btn--ghost" href={subjectHref('Samples')}>
                  {t(locale, 'Request a sample')}
                </Link>
                <a
                  className="btn btn--ghost"
                  href={`mailto:${settings.email}`}
                  data-contact-place="closing"
                >
                  {t(locale, 'Email')} {settings.email}
                </a>
                <ExternalContactLink
                  className="btn btn--ghost"
                  href={whatsappHref}
                  place="closing"
                  locale={locale}
                >
                  WhatsApp
                  <span aria-hidden="true"> ↗</span>
                </ExternalContactLink>
              </div>
            </div>
          </div>
          {/* A "see also" group of its own, titled and set apart from the buttons above (polish M4). */}
          <nav className="see-also" aria-labelledby="other-ranges">
            <p className="subhead" id="other-ranges">
              {t(locale, 'Other ranges')}
            </p>
            <div className="filter-bar">
              {others.map((entry) => (
                <Link key={entry.slug} className="filter-chip" href={familyHref(entry)}>
                  {familyName(entry.name)}
                </Link>
              ))}
              {otherLines.map((entry) => (
                <Link key={entry.path} className="filter-chip" href={entry.path}>
                  {ru ? (PRODUCT_LINE_LABELS_RU[entry.path] ?? entry.label) : entry.label}
                </Link>
              ))}
              <Link className="filter-chip" href="/products">
                {t(locale, 'See products in 3D')}
              </Link>
            </div>
          </nav>
          <LinkList
            id="more-to-read"
            title={t(locale, 'More to read')}
            links={trustLinksFor(locale, { includeAbout: true })}
          />
        </div>
      </section>
    </>
  )
}

import '../../app/(frontend)/faq-most.css'
import '../../app/(frontend)/products.css'
import '../../app/(frontend)/family.css'
import { buildContextualWhatsAppUrl } from '@run-apparel/shared'
import type { ReactNode } from 'react'
import { IntentLink as Link } from './IntentLink'
import type { ClientQuote, ProductCard, PublicSiteSettings } from '../../lib/content'
import { wholePhoto } from '../../lib/factoryPhotos'
import { ruPhoto } from '../../lib/factoryPhotos.ru'
import { familyPictures } from '../../lib/families'
import { FAMILY_NAMES_RU, FAMILY_PHOTO_ALT_RU } from '../../lib/families.ru'
import {
  COUNTRY_GUIDE_PATH,
  FAMILY_PAGE_ACTION,
  type FamilyPage,
  familyOf,
  garmentsOn,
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
import { fitSamples } from '../../lib/fits'
import { samplesOf } from '../../lib/materials'
import { garmentPagesFor } from '../../lib/seo'
import {
  breadcrumbJsonLd,
  faqJsonLd,
  productListJsonLd,
  serviceJsonLd,
  webPageJsonLd,
} from '../../lib/structuredData'
import { sportsFor } from '../../lib/sports'
import { ClientQuotes } from './ClientQuotes'
import { ExternalContactLink } from './ExternalContactLink'
import { FamilyHeroPicture } from './FamilyHeroPicture'
import { GarmentGrid, lastRowHasRoom } from './GarmentGrid'
import { GuideTable } from './GuideTable'
import { JsonLd } from './JsonLd'
import { PhotoStage } from './PhotoStage'
import { SampleBoard } from './SampleBoard'
import { HeadlineFonts } from './HeadlineFonts'

/** Drawn from all five ranges, and about small orders or printing: the fits would only make them longer. */
const NOT_ABOUT_FIT: ReadonlySet<string> = new Set([
  '/low-moq-sportswear-manufacturer',
  '/custom-sublimation-sportswear-manufacturer',
])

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
 * the numbers, the factory pictures); its own layout is `family.css`.
 *
 * ⚠️ THE ORDER IS THE ARGUMENT, top to bottom: who we are and the minimum (so a buyer can
 * leave at once if it does not fit), the garments themselves, what they are made of, how an order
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
 * ⚠️ NOTHING IS LINKED OR SAID TWICE (D75, owner, 31 Dec 2026: "there is also many empty spaces that just
 * make the page longer", then "removing duplicities"). Of the 19 to 24 links that closed this page, 16 stood
 * again in the footer directly below, so the other ranges and "More to read" are the footer's alone; a
 * guide the page links elsewhere (the duty answer, a client's quote) is not listed
 * again. The specification table stands beside the picture, where half the hero was empty.
 *
 * ⚠️ GARMENTS, THEN WHAT THEY ARE MADE OF, THEN WORDS (D75, the owner's choice "Sample card"). Two drafts
 * that only tidied the words were turned down: "too plain, too much text". What was a list of the range, a
 * list of guides and FAQ topics, and a page of open answers, is one row of folds.
 * `e2e/familyLength.spec.ts` holds the lengths.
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
  const familyName = (name: string) => (ru ? (FAMILY_NAMES_RU[name] ?? name) : name)
  const family = familyOf(page)
  const line = page.productLine
  const garments = garmentsOn(page, products)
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
  // The buyer's own design in 3D is said beside the garments where their last row has room, and then
  // it is no question below. `faqJsonLd` holds the questions the page shows and no other.
  const ownDesign =
    garments.length > 0 && lastRowHasRoom(garments.length)
      ? page.questions.find((entry) => entry.ownDesign)
      : undefined
  const questions = page.questions.filter((entry) => entry !== ownDesign)
  const countryGuide = guide(COUNTRY_GUIDE_PATH)
  const answerOf = (answer: string) => {
    const [before, after] = answer.split(countryGuide.title)
    if (after === undefined) return answer
    return (
      <>
        {before}
        <Link className="prose__link" href={countryGuide.path}>
          {countryGuide.title}
        </Link>
        {after}
      </>
    )
  }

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
  // Every material of a range; a page drawn from all five ranges shows the 18 most used.
  const samples = samplesOf(garments, locale, line?.crossFamily ? 18 : undefined)
  const fits = NOT_ABOUT_FIT.has(page.path) ? [] : fitSamples(garments, locale)
  // What to read next, in the last fold: the guides no sample opens (the buyers' own questions among them),
  // nor the order block's own button, then the FAQ topics this range asks about. The footer has the guides' and the FAQ's front doors only.
  const reading = [
    ...[...rangeGuidePaths(page), '/guides/what-sportswear-buyers-ask']
      .filter(
        (path) =>
          path !== ORDER_GUIDE.path &&
          ![...samples, ...fits].some((sample) => sample.count > 0 && sample.guide === path),
      )
      .map(guide),
    ...faqTopicsForBuyerPage(page.path).map(ru ? faqTopicAtRu : faqTopicAt),
  ]
  const caseStudy =
    page.caseStudy && !quotes.some((quote) => quote.path === page.caseStudy?.path)
      ? page.caseStudy
      : null
  const readingList = (
    <ul className="see-also__list family-guides">
      {/* Each page with its own approved description as the reason to open it. */}
      {reading.map((entry) => (
        <li key={entry.path}>
          <Link href={entry.path}>{entry.title}</Link>
          <p className="see-also__why">{entry.description}</p>
        </li>
      ))}
      {/* A case study the page names (the football kit page): a plain <a>, because case studies are
          English only and IntentLink would send the Russian page to a /ru address that has none. Only
          while the client's quote, which links it too, is not on the page. */}
      {caseStudy ? (
        <li>
          <a href={caseStudy.path}>{caseStudy.title}</a>
          <p className="see-also__why">{caseStudy.why}</p>
        </li>
      ) : null}
    </ul>
  )

  // Each line is one link, heading and words together (`makesHref` says where it leads, and why).
  // A plain <a> (it can lead to a 3D garment page, another Worker), so it gets the Russian twin here,
  // as IntentLink gives every other link: the language audit of 2026-11-15 found
  // /ru/custom-sports-accessories-manufacturer linking the English ball page.
  const makes = page.makes.map((entry) => {
    const found = makesHref(entry, garments, garmentPagesFor(locale))
    const href = found && ru ? localHref(found, ruPath('/')) : found
    return href ? (
      <a key={entry.group} className="makes-link" href={href}>
        <h4 className="product-card__name prose__heading">{entry.group}</h4>
        {entry.garments ? <p>{entry.garments}</p> : null}
      </a>
    ) : (
      <div key={entry.group} className="makes-static">
        <h4 className="makes-static__heading prose__heading">{entry.group}</h4>
        {entry.garments ? <p>{entry.garments}</p> : null}
      </div>
    )
  })
  // Native <details>: works without script, and Find in page and crawlers read it closed (as the FAQ's
  // own, `FaqPages.tsx`). None shares a `name`, so a buyer can keep several open and compare.
  const fold = (heading: string, body: ReactNode) => (
    <details className="faq-fold" key={heading}>
      <summary>
        <h3 className="faq-most__question">{heading}</h3>
      </summary>
      <div className="faq-most__answer">{body}</div>
    </details>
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

  // Beside the picture, under the words; on a phone after the picture (D75).
  const specTable = page.specTable ? (
    <div className="hero-spec">
      <GuideTable table={page.specTable} />
    </div>
  ) : null

  return (
    <>
      <JsonLd data={webPageJsonLd(page, locale, { mainEntityFragment: 'service' })} />
      <JsonLd data={serviceJsonLd(page, ru ? familyName(family.name) : family.name, locale)} />
      <JsonLd data={breadcrumbJsonLd(page, locale)} />
      <JsonLd data={faqJsonLd(questions, locale, page.path)} />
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
          {/* The range alone: the minimum order stands in the first sentence and the table (D75). The link
              picture prints the full label, where neither is in sight (`shareImages.ts`). */}
          <p className="label">{page.eyebrow.replace(/ · .* \]$/, ' ]')}</p>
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
              {specTable}
            </div>
          ) : (
            <>
              {words}
              {specTable}
            </>
          )}
        </div>
      </section>

      {garments.length > 0 ? (
        <section
          className="site-section site-section--tight family-garments"
          id="garments"
          data-site-reveal
        >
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
            {/* The range in one line; its words are the first fold below. The sport buttons say it on the
                Teamwear page. */}
            {sportsFor(family).length > 0 && !line ? null : (
              <p className="garment-range">{page.makes.map((entry) => entry.group).join(' · ')}</p>
            )}
            {/* On the Teamwear page, a button for each sport above the cards (polish S7). */}
            {/* A product line is one sport already: the football kit page's five tops would split
                into "Soccer 4" and "Training 1" (the bib), which its own "What we make" groups as
                match shirts and training, so a line page draws no sport buttons. */}
            <GarmentGrid
              family={family}
              garments={garments}
              locale={locale}
              divide={!line}
              note={
                ownDesign ? (
                  <>
                    <h3 className="garment-note__heading">{t(locale, 'Your own design in 3D')}</h3>
                    <p>
                      {t(
                        locale,
                        'We can build a 3D reference of your garment on request, before a sample is cut.',
                      )}
                    </p>
                    <Link className="prose__link" href="/guides/3d-garment-reference">
                      {t(locale, 'How a 3D reference works')}
                    </Link>
                  </>
                ) : undefined
              }
            />
          </div>
        </section>
      ) : null}

      <SampleBoard
        samples={samples}
        fits={fits}
        total={garments.length}
        guideTitle={(path) => guide(path).title}
        locale={locale}
      />

      {/*
       * How an order works: the order guide's own description, and the way to it (polish S4). On
       * the four main pages the factory photo is this block's whole background, shown whole
       * (2026-11-05; `PhotoStage.tsx`).
       */}
      {orderPhoto ? (
        <PhotoStage photo={orderPhoto}>
          {orderHeading}
          <p>{ru ? orderGuide.description : ORDER_GUIDE.description}</p>
          <div className="site-actions">{orderButton}</div>
        </PhotoStage>
      ) : (
        <section className="site-section site-section--tight" data-site-reveal>
          <div className="site-container">
            <div className="section-head">
              {orderHeading}
              <div className="section-head__words">
                <p className="site-lede">{ru ? orderGuide.description : ORDER_GUIDE.description}</p>
                <div className="site-actions">{orderButton}</div>
              </div>
            </div>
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
        </section>
      )}

      {/* What buyers said about orders that went that way, before the questions (10 Dec 2026). */}
      <ClientQuotes quotes={quotes} locale={locale} tight />

      <section className="site-section site-section--tight" data-site-reveal>
        <div className="site-container">
          <div className="company-head">
            <h2 className="display display--section">{t(locale, 'Questions buyers ask')}</h2>
            <div className="company-head__words">
              {/* PLAN.md Task 3.4: the site's FAQ, one link on (shown to the owner 2026-10-07). */}
              <Link className="faq-most__more" href="/faq">
                {t(locale, 'More answers in the FAQ')} <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
          <div className="faq-folds">
            {fold(page.makesHeading.replace(/\.$/, ''), <div className="makes">{makes}</div>)}
            {questions.map((entry) => fold(entry.question, <p>{answerOf(entry.answer)}</p>))}
            {fold(t(locale, 'Guides and answers for this range'), readingList)}
          </div>
        </div>
      </section>

      <section className="site-section site-section--tight" data-site-reveal>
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
        </div>
      </section>
    </>
  )
}

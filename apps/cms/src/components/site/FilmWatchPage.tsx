import '../../app/(frontend)/company.css'
import { buildViewerPath, ORBX_INSIDE_PATH, RU_GARMENT_PATH_PREFIX } from '@run-apparel/shared'
import {
  FILM_DURATION,
  FILM_UPLOAD_DATE,
  FILM_WATCH_LINKS,
  FILM_WATCH_PAGES,
  type FilmWatch,
  filmWatchWords,
} from '../../lib/filmWatch'
import { resolveLocalizedText } from '../../lib/i18n/langAttr'
import type { Locale } from '../../lib/locale'
import { russianDescription } from '../../lib/productDescriptions.ru'
import type { ProductCard } from '../../lib/projectPublic'
import { breadcrumbTrailJsonLd, videoObjectJsonLd } from '../../lib/structuredData'
import { SiteClosing } from './ArticleParts'
import { Breadcrumb } from './Breadcrumb'
import { FilmWatchPlayer } from './FilmWatchPlayer'
import { HeadlineFonts } from './HeadlineFonts'
import { IntentLink as Link } from './IntentLink'
import { JsonLd } from './JsonLd'
import '../../app/(frontend)/film-watch.css'

/**
 * One soccer ball's 360° film on a page of its own (owner, 11 Dec 2026; why and the words in
 * `lib/filmWatch.ts`). The film is the page: large, right under the headline, with its caption.
 *
 * ⚠️ "THE BALL" IS THE CATALOGUE'S OWN DESCRIPTION, AND ONLY WHEN THE CATALOGUE HAS THE BALL. It is the
 * product's short description (the Russian one on a Russian page, as the product cards choose it), read
 * from the cards the site already loads. A ball missing or unpublished, or a database that fails, gives
 * no section: the film, its caption and the links still draw. `filmWatch.test.ts` renders it with no
 * cards at all.
 */
export function FilmWatchPage({
  page,
  cards,
  locale = 'en',
  whatsappHref,
}: {
  page: FilmWatch
  cards: readonly ProductCard[]
  locale?: Locale
  whatsappHref?: string
}) {
  const words = filmWatchWords(page, locale)
  const card = cards.find((each) => each.slug === page.slug)
  const english = card?.shortDescription ?? ''
  const about = resolveLocalizedText(locale, english, russianDescription(page.slug, english))
  const trail = [
    { name: words.crumbProducts, path: FILM_WATCH_LINKS.products },
    { name: page.ball, path: page.garmentPath, plain: true },
    { name: words.crumbFilm, path: page.path },
  ]
  // The 3D page is drawn by the viewer Worker, so a plain link, in the page's language.
  const garmentHref =
    locale === 'ru'
      ? buildViewerPath(page.slug, page.film.colourSlug, RU_GARMENT_PATH_PREFIX)
      : page.garmentPath
  const siblings = FILM_WATCH_PAGES.filter((each) => each.path !== page.path)
  return (
    <>
      <JsonLd data={breadcrumbTrailJsonLd(trail, locale)} />
      <JsonLd
        data={videoObjectJsonLd(
          {
            name: words.title,
            description: words.description,
            thumbnailUrl: page.film.still,
            contentUrl: page.film.h264,
            uploadDate: FILM_UPLOAD_DATE,
            duration: FILM_DURATION,
            path: page.path,
          },
          locale,
        )}
      />

      <section className="site-hero film-watch">
        <div className="blueprint site-hero__grid" aria-hidden="true" />
        <div className="site-container">
          <Breadcrumb trail={trail} locale={locale} />
          <HeadlineFonts locale={locale} />
          {/* Heading, film, then the words: the reading order on every screen. On a computer the
              film takes the left column beside the other two (owner, 11 Dec 2026, "Film and text
              side by side"; site.css, `.film-watch__layout`). */}
          <div className="film-watch__layout">
            <h1 className="display display--section hero-legal film-watch__heading">
              {words.heading}
            </h1>
            <figure className="film-watch__film">
              <FilmWatchPlayer film={page.film} label={words.title} />
              <figcaption className="film-watch__caption">{words.caption}</figcaption>
            </figure>
            <div className="film-watch__about">
              {about.text ? (
                <>
                  {/* A small mono label, not a display heading: beside the film the two display
                      headings read as one line (owner, 11 Dec 2026, "Smaller label, with space"). */}
                  <h2 className="mono film-watch__about-heading">{words.ballHeading}</h2>
                  <p className="site-lede" lang={about.lang}>
                    {about.text}
                  </p>
                </>
              ) : null}
              <div className="site-actions">
                <Link className="btn btn--primary" href={page.samplePath}>
                  {words.sampleLink}
                </Link>
                <a className="btn btn--ghost" href={garmentHref}>
                  {words.turnLink}
                </a>
                {page.slug === 'orbx' ? (
                  <Link className="btn btn--ghost" href={ORBX_INSIDE_PATH}>
                    {words.insideLink}
                  </Link>
                ) : null}
                <Link className="btn btn--ghost" href={FILM_WATCH_LINKS.balls}>
                  {words.ballsLink}
                </Link>
                <Link className="btn btn--ghost" href={FILM_WATCH_LINKS.guide}>
                  {words.guideLink}
                </Link>
              </div>
            </div>
          </div>
          <nav className="see-also" aria-labelledby="other-ball-films">
            <p className="subhead" id="other-ball-films">
              {words.moreFilmsHeading}
            </p>
            <div className="filter-bar">
              {siblings.map((each) => (
                <Link key={each.path} className="filter-chip" href={each.path}>
                  {`${each.ball} 360°`}
                </Link>
              ))}
            </div>
          </nav>
        </div>
      </section>

      <section className="site-section film-watch__closing" data-site-reveal>
        <div className="site-container">
          <SiteClosing locale={locale} whatsappHref={whatsappHref} />
        </div>
      </section>
    </>
  )
}

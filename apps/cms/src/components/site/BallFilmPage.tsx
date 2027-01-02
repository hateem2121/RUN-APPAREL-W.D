import '../../app/(frontend)/company.css'
import '../../app/(frontend)/ball-film.css'
import { BALL_FILM_PATH, BALL_FILM_YOUTUBE, ballFilmWords } from '../../lib/ballFilm'
import { FILM_WATCH_LINKS } from '../../lib/filmWatch'
import { subjectHref } from '../../lib/inquiryForm'
import type { Locale } from '../../lib/locale'
import { ballFilmJsonLd, breadcrumbTrailJsonLd } from '../../lib/structuredData'
import { SiteClosing } from './ArticleParts'
import { BallFilmPlayer } from './BallFilmPlayer'
import { Breadcrumb } from './Breadcrumb'
import { HeadlineFonts } from './HeadlineFonts'
import { IntentLink as Link } from './IntentLink'
import { JsonLd } from './JsonLd'

/** How the ORBX ball is made, the long film's own page (owner, 2 Jan 2027; why, in `lib/ballFilm.ts`). */
export function BallFilmPage({
  locale = 'en',
  whatsappHref,
}: {
  locale?: Locale
  whatsappHref?: string
}) {
  const words = ballFilmWords(locale)
  const { title, cover, load, note, jump, stepsHeading, steps } = words
  // The browser tests need a player before the owner's film has an address (`e2e/serve.mjs`).
  const youtubeId = BALL_FILM_YOUTUBE[locale] || process.env.E2E_YOUTUBE_ID || ''
  const film = ballFilmJsonLd(locale)
  const trail = [
    { name: words.crumbProducts, path: FILM_WATCH_LINKS.products },
    { name: words.crumbFilm, path: BALL_FILM_PATH },
  ]
  return (
    <>
      <JsonLd data={breadcrumbTrailJsonLd(trail, locale)} />
      {film ? <JsonLd data={film} /> : null}
      <section className="site-hero film-watch">
        <div className="blueprint site-hero__grid" aria-hidden="true" />
        <div className="site-container">
          <Breadcrumb trail={trail} locale={locale} />
          <HeadlineFonts locale={locale} />
          <h1 className="display display--section hero-legal">
            {words.heading} <span className="serif-accent">{words.headingAccent}</span>
          </h1>
          <p className="site-lede">{words.lead}</p>
          <BallFilmPlayer
            youtubeId={youtubeId}
            words={{ title, cover, load, note, jump, stepsHeading, steps }}
          />
          <p className="film-watch__caption">{words.caption}</p>
          <div className="site-actions">
            <Link className="btn btn--primary" href={subjectHref('Samples')}>
              {words.sample}
            </Link>
            <Link className="btn btn--ghost" href={FILM_WATCH_LINKS.guide}>
              {words.guide}
            </Link>
            <Link className="btn btn--ghost" href={FILM_WATCH_LINKS.balls}>
              {words.balls}
            </Link>
          </div>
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

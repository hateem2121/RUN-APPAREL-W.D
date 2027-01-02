import '../../app/(frontend)/opened-ball.css'
import { ORBX_INSIDE_PATH } from '@run-apparel/shared'
import type { Locale } from '../../lib/locale'
import { OPENED_BALL_FILM_PAGE, openedBallWords } from '../../lib/openedBall'
import { IntentLink as Link } from './IntentLink'
import { OpenedBallFilmPlayer } from './OpenedBallFilmPlayer'
import { SectionHeading } from './SectionHeading'

/** The ORBX ball opening, as a short silent film, on the soccer ball page alone; the guide has it in 3D. */
export function OpenedBallFilm({ path, locale }: { path: string; locale: Locale }) {
  if (path !== OPENED_BALL_FILM_PAGE) return null
  const { heading, lead, film } = openedBallWords(locale)
  return (
    <section className="site-section site-section--tight" data-site-reveal>
      <div className="site-container opened-film__row">
        <div>
          <SectionHeading>{heading}</SectionHeading>
          <p className="site-lede">{lead}</p>
          <div className="site-actions">
            <Link className="btn btn--ghost" href={ORBX_INSIDE_PATH}>
              {film.link}
            </Link>
          </div>
        </div>
        <OpenedBallFilmPlayer alt={film.alt} play={film.play} pause={film.pause} />
      </div>
    </section>
  )
}

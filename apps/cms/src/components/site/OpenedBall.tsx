import '../../app/(frontend)/opened-ball.css'
import type { Locale } from '../../lib/locale'
import { OPENED_BALL_ID, openedBallWords } from '../../lib/openedBall'
import { OpenedBallStage } from './OpenedBallStage'

/**
 * The ORBX ball taken apart, in the soccer ball guide (owner, 2 Jan 2027): the ball in 3D with three views,
 * and beside it the seven layers as real text, in the server's HTML whatever the 3D does.
 */
export function OpenedBall({ locale }: { locale: Locale }) {
  const words = openedBallWords(locale)
  return (
    <section className="opened-ball" id={OPENED_BALL_ID} aria-labelledby={`${OPENED_BALL_ID}-name`}>
      <div>
        <h3 className="prose__heading" id={`${OPENED_BALL_ID}-name`}>
          {words.heading}
        </h3>
        <p>{words.lead}</p>
        <OpenedBallStage views={words.views} viewsLabel={words.viewsLabel} />
      </div>
      <ol className="opened-ball__layers">
        {words.layers.map(({ name, size, text }) => (
          <li key={name}>
            <h4 className="opened-ball__name">
              {name}
              {size ? <span className="opened-ball__size"> {size}</span> : null}
            </h4>
            <p>{text}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

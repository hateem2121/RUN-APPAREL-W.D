import { ORBX_INSIDE_PATH } from '@run-apparel/shared'
import type { Locale } from '../../lib/locale'
import { openedBallWords } from '../../lib/openedBall'
import { IntentLink as Link } from './IntentLink'

/** From the ORBX 360° film page, and no other ball's, to its layers in the guide. */
export function OpenedBallLink({ ball, locale }: { ball: string; locale: Locale }) {
  if (ball !== 'orbx') return null
  return (
    <Link className="btn btn--ghost" href={ORBX_INSIDE_PATH}>
      {openedBallWords(locale).inside}
    </Link>
  )
}

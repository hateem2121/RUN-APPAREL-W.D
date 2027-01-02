import { normalizeWhatsAppNumber } from '@run-apparel/shared'
import type { Metadata } from 'next'
import { BallFilmPage } from '../../../../../components/site/BallFilmPage'
import { ballFilmMetadata } from '../../../../../lib/routeMetadata'
import { getSiteSettings } from '../../../../../lib/content'

/** Rendered per request, like every page here (the layout reads the site settings). */
export const dynamic = 'force-dynamic'

export const metadata: Metadata = ballFilmMetadata('ru')

/** The folder name is the address, and it is permanent (`BALL_FILM_PATH`, `lib/ballFilm.ts`). */
export default async function RussianOrbxHowItIsMadePage() {
  const settings = await getSiteSettings()
  const whatsappHref = `https://wa.me/${normalizeWhatsAppNumber(settings.whatsappNumber)}`
  return <BallFilmPage locale="ru" whatsappHref={whatsappHref} />
}

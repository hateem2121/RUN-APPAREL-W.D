import { normalizeWhatsAppNumber } from '@run-apparel/shared'
import type { Metadata } from 'next'
import { FilmWatchPage } from '../../../../components/site/FilmWatchPage'
import { getProductCards, getSiteSettings } from '../../../../lib/content'
import { filmWatchAt, filmWatchMetadata } from '../../../../lib/filmWatch'

/** Rendered per request, like every page here (the layout reads the site settings). */
export const dynamic = 'force-dynamic'

/**
 * The TORO's 360° film on its own watch page (as the other four balls', 24 Dec 2026). The words and the film are in
 * `lib/filmWatch.ts`, the layout in `components/site/FilmWatchPage.tsx`; this file is only the
 * address.
 *
 * ⚠️ THE FOLDER NAME IS THE ADDRESS, it is permanent, and it must equal this film's `path` in
 * `filmWatch.ts`. `filmWatch.test.ts` checks both.
 */
const PATH = '/videos/toro-360'

export const metadata: Metadata = filmWatchMetadata(filmWatchAt(PATH))

// The live catalogue, for "The ball" section only. It never throws: with no catalogue, or no TORO in
// it, the film and its links still draw.
export default async function ToroFilmPage() {
  const [cards, settings] = await Promise.all([getProductCards(), getSiteSettings()])
  const whatsappHref = `https://wa.me/${normalizeWhatsAppNumber(settings.whatsappNumber)}`
  return <FilmWatchPage page={filmWatchAt(PATH)} cards={cards} whatsappHref={whatsappHref} />
}

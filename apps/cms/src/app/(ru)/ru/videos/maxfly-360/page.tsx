// The Russian twin of app/(frontend)/videos/maxfly-360/page.tsx (owner, 11 Dec 2026): the same page
// with the Russian words (lib/filmWatch.ru.ts) and locale="ru".
import { normalizeWhatsAppNumber } from '@run-apparel/shared'
import type { Metadata } from 'next'
import { FilmWatchPage } from '../../../../../components/site/FilmWatchPage'
import { getProductCards, getSiteSettings } from '../../../../../lib/content'
import { filmWatchAt, filmWatchMetadata } from '../../../../../lib/filmWatch'

export const dynamic = 'force-dynamic'

const PATH = '/videos/maxfly-360'

export const metadata: Metadata = filmWatchMetadata(filmWatchAt(PATH), 'ru')

export default async function RussianMaxflyFilmPage() {
  const [cards, settings] = await Promise.all([getProductCards('ru'), getSiteSettings()])
  const whatsappHref = `https://wa.me/${normalizeWhatsAppNumber(settings.whatsappNumber)}`
  return (
    <FilmWatchPage page={filmWatchAt(PATH)} cards={cards} locale="ru" whatsappHref={whatsappHref} />
  )
}

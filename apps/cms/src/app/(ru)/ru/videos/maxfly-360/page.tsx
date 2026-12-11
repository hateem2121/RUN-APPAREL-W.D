// The Russian twin of app/(frontend)/videos/maxfly-360/page.tsx (owner, 11 Dec 2026): the same page
// with the Russian words (lib/filmWatch.ru.ts) and locale="ru".
import type { Metadata } from 'next'
import { FilmWatchPage } from '../../../../../components/site/FilmWatchPage'
import { getProductCards } from '../../../../../lib/content'
import { filmWatchAt, filmWatchWords } from '../../../../../lib/filmWatch'
import { buildMetadata } from '../../../../../lib/seo'

export const dynamic = 'force-dynamic'

const PATH = '/videos/maxfly-360'

export const metadata: Metadata = buildMetadata({
  title: filmWatchWords(filmWatchAt(PATH), 'ru').title,
  description: filmWatchWords(filmWatchAt(PATH), 'ru').description,
  path: PATH,
  locale: 'ru',
})

export default async function RussianMaxflyFilmPage() {
  return <FilmWatchPage page={filmWatchAt(PATH)} cards={await getProductCards()} locale="ru" />
}

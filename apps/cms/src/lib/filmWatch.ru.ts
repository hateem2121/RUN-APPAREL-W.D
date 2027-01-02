import { colourNameRu, picturedColourRu } from '@run-apparel/shared'
import type { FilmWatch, FilmWatchWords } from './filmWatch'

/**
 * The Russian words of the films' watch pages (`filmWatch.ts`), approved by the owner word for word on
 * 11 Dec 2026; the colour in Russian since 24 Dec 2026 (owner). The ball's name stays in Latin letters.
 */
export function filmWatchWordsRu(page: FilmWatch): FilmWatchWords {
  const { ball, kindRu } = page
  const colour = picturedColourRu(colourNameRu(page.colour, 'Soccer Ball'), 'Soccer Ball')
  return {
    title: `Мяч ${ball}: студийный рендер 360°`,
    heading: `${ball}: обзор 360°`,
    caption: `${ball}, расцветка ${colour}. Студийный рендер 360°, сделанный нашим дизайнером по 3D-модели мяча. 10 секунд, без звука.`,
    description: `${ball} — ${kindRu} — расцветка ${colour}. Студийный рендер 360° по 3D-модели, 10 секунд.`,
    crumbProducts: 'Продукция',
    crumbFilm: 'Видео 360°',
    ballHeading: 'О мяче',
    turnLink: `Поверните ${ball} сами в 3D`,
    ballsLink: 'Футбольные мячи на заказ',
    guideLink: 'Как делают футбольные мячи',
    insideLink: 'Что внутри',
    sampleLink: 'Запросить образец',
    moreFilmsHeading: 'Другие видео мячей 360°',
  }
}

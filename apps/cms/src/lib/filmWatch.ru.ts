import type { FilmWatch, FilmWatchWords } from './filmWatch'

/**
 * The Russian words of the films' watch pages (`filmWatch.ts`), approved by the owner word for word on
 * 11 Dec 2026. The ball's name and the colour's name stay in Latin letters, as every Russian page
 * keeps a brand or a colour name.
 */
export function filmWatchWordsRu(page: FilmWatch): FilmWatchWords {
  const { ball, colour, kindRu } = page
  return {
    title: `Мяч ${ball}: студийный рендер 360°`,
    heading: `${ball}: обзор 360°`,
    caption: `${ball}, расцветка ${colour}. Студийный рендер 360°, сделанный нашим дизайнером по 3D-модели мяча. 10 секунд, без звука.`,
    description: `Посмотрите, как ${ball} — ${kindRu} — поворачивается на 360° в расцветке ${colour}. 10-секундный студийный рендер по 3D-модели мяча.`,
    crumbProducts: 'Продукция',
    crumbFilm: 'Видео 360°',
    ballHeading: 'О мяче',
    turnLink: `Поверните ${ball} сами в 3D`,
    guideLink: 'Как делают футбольные мячи',
    sampleLink: 'Запросить образец',
  }
}

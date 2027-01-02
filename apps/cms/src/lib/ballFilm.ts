import type { Locale } from './locale'

/**
 * The long film of how the ORBX ball is made, on a page of its own (owner, 2 Jan 2027): YouTube's player in
 * the page's own design, with the film's 12 steps beside it.
 *
 * ⚠️ THE ADDRESSES ARE THE OWNER'S UPLOADS, one film per language. An empty one draws the page without a
 * player, and nothing but the draft pull request keeps that page from going live: fill in both first.
 */
export const BALL_FILM_YOUTUBE: Readonly<Record<Locale, string>> = { en: '', ru: '' }

/** When each was published on YouTube, ISO 8601 with the zone; for the VideoObject. */
export const BALL_FILM_UPLOADED: Readonly<Record<Locale, string>> = { en: '', ru: '' }

/** The only YouTube host the pages' policy admits, and only as a frame (`publicViewerHeaders.mjs`). */
export const YOUTUBE_ORIGIN = 'https://www.youtube-nocookie.com'

export const BALL_FILM_PATH = '/videos/orbx-how-it-is-made'
/** 136.1 s in both languages (the upload pack of 2 Jan 2027). */
export const BALL_FILM_SECONDS = 136
export const BALL_FILM_DURATION = 'PT2M16S'
/** For Google and link previews: his cover for YouTube, and the designer's same view in Russian, 1280 x 720. */
export const BALL_FILM_COVER: Readonly<Record<Locale, string>> = {
  en: '/ball-film/orbx-cover-en.jpg',
  ru: '/ball-film/orbx-cover-ru.jpg',
}

/**
 * What the page shows before the film (owner, 2 Jan 2027): the same view with no ground of its own and no words,
 * because a picture that carries its own paper and grid may not lie on the page's paper and grid.
 */
export const BALL_FILM_PICTURE = '/ball-film/orbx-layers'

/** When each step starts, in seconds: from the film's own timeline, each seen in a frame that day. */
export const BALL_FILM_STEPS = [
  24, 32, 40.2, 51.2, 63.1, 68.6, 83.1, 88.6, 98.1, 108.6, 115.1, 120.1,
] as const
/** The closing card: where the last step ends. */
export const BALL_FILM_STEPS_END = 133.1

/** The step the film is in at a second, from 0, or -1 before the first. */
export const stepAt = (second: number): number =>
  BALL_FILM_STEPS.filter((start) => start <= second).length - 1

/** "0:24", as YouTube writes a chapter's time. */
export const filmTime = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** The player's address. Never `autoplay`: YouTube does not count such a view, nor does anybody expect sound. */
export function youtubeEmbed(id: string, locale: Locale, pageOrigin: string, start = 0): string {
  const query = new URLSearchParams({
    enablejsapi: '1',
    origin: pageOrigin,
    rel: '0',
    playsinline: '1',
    hl: locale,
    cc_lang_pref: locale,
    ...(start > 0 ? { start: String(start) } : {}),
  })
  return `${YOUTUBE_ORIGIN}/embed/${id}?${query}`
}

export type BallFilmWords = {
  readonly title: string
  readonly heading: string
  readonly headingAccent: string
  readonly description: string
  readonly lead: string
  /** What the cover picture shows. */
  readonly cover: string
  readonly load: string
  readonly note: string
  readonly jump: string
  readonly stepsHeading: string
  readonly caption: string
  readonly crumbProducts: string
  readonly crumbFilm: string
  readonly guide: string
  readonly balls: string
  readonly sample: string
  readonly steps: readonly { readonly name: string; readonly text: string }[]
}

const EN: BallFilmWords = {
  title: 'How an ORBX Soccer Ball Is Made in 12 Steps',
  heading: 'ORBX,',
  headingAccent: 'how it is made',
  description:
    'Watch how the ORBX soccer ball is made in 12 steps, from two rolls of material to a packed ball. A film of 2 minutes 16 seconds, with a voice in English.',
  lead: 'From two rolls of material to a packed ball, in 12 steps. 2 minutes 16 seconds, with a voice in English.',
  cover:
    'The layers of the ORBX soccer ball in a line: screen print, cover, two foams, wound thread and bladder',
  load: 'Load the film',
  note: 'The film plays in YouTube’s player. Nothing is sent to YouTube before you load it or accept our cookie question.',
  jump: 'Press play in the player. Then choose a step to jump to it.',
  stepsHeading: 'The 12 steps',
  caption: 'A studio render, made by our designer from the ball’s 3D model.',
  crumbProducts: 'Products',
  crumbFilm: 'How it is made',
  guide: 'How soccer balls are made',
  balls: 'Custom soccer balls',
  sample: 'Request a sample',
  steps: [
    { name: 'Laminate', text: 'PU and foam become one sheet' },
    { name: 'Cut', text: '20 six-sided and 12 five-sided panels' },
    { name: 'Screen print', text: 'Pink, purple and light blue' },
    { name: 'Pad', text: 'Peel off the film, press the foam pad on the back' },
    { name: 'Wind the thread', text: 'Around the inflated bladder' },
    {
      name: 'Machine stitch',
      text: 'Two machines sew the panels inside out, four sides stay open',
    },
    { name: 'Turn', text: 'A ring machine turns the ball right side out' },
    {
      name: 'Bladder in',
      text: 'Glued to the valve panel. The air goes out, then the bladder goes into the ball',
    },
    { name: 'Close', text: 'A machine sews three sides, the last one is stitched by hand' },
    { name: 'Hot mold', text: 'Pumped up inside, the ball gets its round shape' },
    { name: 'Seal', text: 'A thin line of clear glue in every seam' },
    {
      name: 'Air out and pack',
      text: 'The air is pressed out, then every ball goes into its own clear bag',
    },
  ],
}

const RU: BallFilmWords = {
  title: 'Как делают футбольный мяч ORBX: 12 шагов',
  heading: 'ORBX:',
  headingAccent: 'как его делают',
  description:
    'Как делают футбольный мяч ORBX: 12 шагов от двух рулонов материала до упакованного мяча. Фильм длится 2 минуты 16 секунд, с голосом на русском языке.',
  lead: 'От двух рулонов материала до упакованного мяча за 12 шагов. 2 минуты 16 секунд, с голосом на русском языке.',
  cover:
    'Слои футбольного мяча ORBX в ряд: шелкография, покрышка, два слоя пены, нитяная обмотка и камера',
  load: 'Загрузить фильм',
  note: 'Фильм идёт в плеере YouTube. Пока вы его не загрузите или не примете запрос о файлах cookie, на YouTube ничего не отправляется.',
  jump: 'Нажмите кнопку воспроизведения в плеере. Затем выберите шаг, чтобы перейти к нему.',
  stepsHeading: '12 шагов',
  caption: 'Студийный рендер, сделанный нашим дизайнером по 3D-модели мяча.',
  crumbProducts: 'Продукция',
  crumbFilm: 'Как его делают',
  guide: 'Как делают футбольные мячи',
  balls: 'Футбольные мячи на заказ',
  sample: 'Запросить образец',
  steps: [
    { name: 'Ламинирование', text: 'PU и пену соединяют в один лист' },
    { name: 'Раскрой', text: '20 шестиугольных и 12 пятиугольных панелей' },
    { name: 'Шелкография', text: 'Розовый, фиолетовый, голубой' },
    { name: 'Подложка', text: 'Плёнку снимают, подложку из пены прижимают к изнанке панели' },
    { name: 'Обмотка', text: 'Накачанную камеру обматывают нитью' },
    {
      name: 'Машинная сшивка',
      text: 'Две машины сшивают панели изнанкой наружу, у последней панели открыты четыре стороны',
    },
    { name: 'Выворачивание', text: 'Мяч выворачивают на лицевую сторону' },
    {
      name: 'Вставка камеры',
      text: 'Камеру приклеивают к панели с отверстием, сдувают и вкладывают в мяч',
    },
    {
      name: 'Последние швы',
      text: 'Три стороны панели зашивают на машине, четвёртую — вручную',
    },
    { name: 'Горячая форма', text: 'В ней мяч накачивают, и он становится круглым' },
    { name: 'Герметизация', text: 'Прозрачный клей в каждом шве' },
    {
      name: 'Сдувание и упаковка',
      text: 'Воздух выдавливают, затем каждый мяч кладут в отдельный прозрачный пакет',
    },
  ],
}

export const ballFilmWords = (locale: Locale): BallFilmWords => (locale === 'ru' ? RU : EN)

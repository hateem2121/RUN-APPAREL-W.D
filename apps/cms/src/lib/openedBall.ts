import type { Locale } from './locale'
import type { OpenedViewName } from './openedBallViews'

/**
 * The words beside the ORBX ball taken apart. Each layer's name, size and sentence is the owner's, from the
 * package of 1 January 2027, word for word in both languages.
 *
 * ⚠️ NO FIGURE for the thread, the bladder, the valve or the ink, and no claim about how round or strong the
 * ball is: the owner has given none (`openedBall.test.ts`).
 */

/** The guide section the ball stands in, as `path#section` (`GUIDE_SAMPLES` is keyed the same way). */
export const OPENED_BALL_SECTION = '/guides/how-soccer-balls-are-made#what-soccer-balls-are-made-of'
/** The ball's own place in it, which its other pages link to (`ORBX_INSIDE_PATH`). */
export const OPENED_BALL_ID = 'what-is-inside'

/** The buyer page that shows the short film. */
export const OPENED_BALL_FILM_PAGE = '/custom-soccer-ball-manufacturer'

type Layer = { readonly name: string; readonly size?: string; readonly text: string }

export type OpenedBallWords = {
  readonly heading: string
  readonly lead: string
  readonly viewsLabel: string
  readonly views: Readonly<
    Record<OpenedViewName, { readonly button: string; readonly alt: string }>
  >
  readonly layers: readonly Layer[]
  /** The link on the ball's 360° film page. */
  readonly inside: string
  /** The short film on the soccer ball page. */
  readonly film: {
    readonly alt: string
    readonly link: string
    readonly play: string
    readonly pause: string
  }
}

const EN: OpenedBallWords = {
  heading: 'ORBX, what is inside',
  inside: 'What is inside',
  film: {
    alt: 'ORBX opens on one side, then its layers move into a line',
    link: 'See the seven layers in 3D',
    play: 'Play',
    pause: 'Pause',
  },
  lead: 'Seven layers, from outside to inside',
  viewsLabel: 'Views',
  views: {
    closed: { button: 'Closed', alt: 'ORBX soccer ball, closed' },
    side: {
      button: 'One side open',
      alt: 'ORBX soccer ball with one side open: the panels stand away from the wound thread and the black bladder',
    },
    line: {
      button: 'Layers in a line',
      alt: 'ORBX soccer ball, taken apart into screen print, PU cover, EPDM foam, EPDM foam pad, wound thread, butyl bladder and valve',
    },
  },
  layers: [
    {
      name: 'Screen print',
      size: '3 colors',
      text: 'Pink, purple and light blue ink, printed on the cut panels.',
    },
    {
      name: 'PU cover',
      size: '1.3 mm',
      text: 'White textured PU with cloth on its back. This is what the foot touches.',
    },
    {
      name: 'EPDM foam',
      size: '2.5 mm',
      text: 'Laminated to the PU cover. Both are cut together into 32 panels.',
    },
    {
      name: 'EPDM foam pad',
      size: '3 mm',
      text: 'One pad under every panel, cut a little smaller and glued on.',
    },
    {
      name: 'Wound thread',
      text: 'Thin thread, wound in all directions until it covers the whole bladder.',
    },
    {
      name: 'Butyl bladder',
      text: 'Holds the air. It is glued to the back of the valve panel, around the valve hole, and goes into the ball without air.',
    },
    {
      name: 'Valve',
      text: 'The needle goes in here. Recommended pressure 0.7\u2060–\u20600.9\u00a0bar (10.2\u2060–\u206013.1\u00a0psi).',
    },
  ],
}

const RU: OpenedBallWords = {
  heading: 'ORBX, что внутри',
  inside: 'Что внутри',
  film: {
    alt: 'Мяч ORBX раскрывается с одной стороны, затем его слои выстраиваются в ряд',
    link: 'Посмотреть семь слоёв в 3D',
    play: 'Воспроизвести',
    pause: 'Пауза',
  },
  lead: 'Семь слоёв, снаружи внутрь',
  viewsLabel: 'Режим показа',
  views: {
    closed: { button: 'В сборе', alt: 'Футбольный мяч ORBX в сборе' },
    side: {
      button: 'Раскрыт с одной стороны',
      alt: 'Футбольный мяч ORBX, раскрытый с одной стороны: панели отодвинуты от нитяной обмотки и чёрной камеры',
    },
    line: {
      button: 'Слои в ряд',
      alt: 'Слои футбольного мяча ORBX в ряд: шелкография, покрышка из PU, пена EPDM, подложка из пены EPDM, нитяная обмотка, бутиловая камера и ниппель',
    },
  },
  layers: [
    {
      name: 'Шелкография',
      size: '3 цвета',
      text: 'Розовая, фиолетовая и голубая краски. Их наносят на раскроенные панели.',
    },
    {
      name: 'Покрышка из PU',
      size: '1,3 мм',
      text: 'Белый фактурный полиуретан (PU) на тканевой основе. Именно его касается нога.',
    },
    {
      name: 'Пена EPDM',
      size: '2,5 мм',
      text: 'Соединена с покрышкой ламинированием. Вместе их раскраивают на 32 панели.',
    },
    {
      name: 'Подложка из пены EPDM',
      size: '3 мм',
      text: 'По одной под каждой панелью: чуть меньше панели и приклеена к ней.',
    },
    {
      name: 'Нитяная обмотка',
      text: 'Тонкую нить наматывают во всех направлениях, пока она не закроет всю камеру.',
    },
    {
      name: 'Бутиловая камера',
      text: 'Держит воздух. Её приклеивают к изнанке панели вокруг отверстия под ниппель, сдувают и вкладывают в мяч.',
    },
    {
      name: 'Ниппель',
      text: 'Сюда вставляют иглу насоса. Рекомендуемое давление 0,7\u2060–\u20600,9\u00a0бар (10,2\u2060–\u206013,1\u00a0psi).',
    },
  ],
}

export const openedBallWords = (locale: Locale): OpenedBallWords => (locale === 'ru' ? RU : EN)

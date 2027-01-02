import {
  askAboutGarmentPath,
  buildViewerPath,
  GARMENT_PATH_PREFIX,
  type ProductFilm,
  productFilmFor,
  productFilmWatchPath,
} from '@run-apparel/shared'
import type { Metadata } from 'next'
import { filmWatchWordsRu } from './filmWatch.ru'
import type { Locale } from './locale'
import { buildMetadata } from './seo'

/**
 * The watch pages of the five soccer balls' 360° films, `/videos/<ball>-360` and their Russian twins
 * (owner, 11 Dec 2026).
 *
 * WHY THEY EXIST. Search Console listed the 24 ball pages as "Video isn't on a watch page". Google's
 * video guide (updated 2025-12-18) names "a product page with a 360 video of a product" as NOT a watch
 * page, and asks for a dedicated page whose main purpose is that one video, with its own title and
 * description and the video not hidden behind other elements. Each film keeps playing on its ball's 3D
 * page as well; that page links here.
 *
 * ⚠️ THE FILMS ARE THE ONES THE 3D PAGES PLAY. Their files and colours come from `PRODUCT_FILMS`
 * (`packages/shared/src/productFilms.ts`); nothing here types a file address. `filmWatch.test.ts`
 * fails if a film is listed there without a page here, or the other way round.
 *
 * ⚠️ THE WORDS ARE THE OWNER'S, WORD FOR WORD (approved 11 Dec 2026), the Russian in `filmWatch.ru.ts`.
 * Each film is a studio render the company's designer made from the ball's 3D model: never name the
 * 3D software, and never label it as AI.
 *
 * ⚠️ A PAGE DOES NOT NEED ITS BALL IN THE CMS. The film lives on media.wear-run.com, not in the
 * database, so the page draws the film, its caption and its links whatever the catalogue holds; only
 * "The ball" section, which is the product's own short description, is left out when the product is
 * missing or unpublished (CI's seeded database has no balls). Never a 404 or a 500 for that.
 */

/** When these films' files went online (`date`, after the last upload of 25 Dec 2026). The VideoObject's `uploadDate`. */
export const FILM_UPLOAD_DATE = '2026-12-25T08:58:20+05:00'

/** Every film is exactly 10.000 s (ffprobe, 25 Dec 2026), with no audio track. */
export const FILM_SECONDS = 10

/** The same length as ISO 8601, for the VideoObject's `duration`. */
export const FILM_DURATION = 'PT10S'

export type FilmWatch = {
  /** The product slug, as the CMS and `PRODUCT_FILMS` key it. */
  readonly slug: string
  /** The ball's name as the CMS writes it. */
  readonly ball: string
  /** The display name of the one colour the film shows; `filmWatch.ru.ts` says it in Russian. */
  readonly colour: string
  /** What the ball is, inside the description sentence. */
  readonly kind: string
  readonly kindRu: string
  /** `/videos/<slug>-360`, the English path. */
  readonly path: string
  /** The ball's 3D page at the film's colour, `/products/<slug>/<colour>` (English path). */
  readonly garmentPath: string
  /** The contact form prefilled with this ball and its film colourway. */
  readonly samplePath: string
  readonly film: ProductFilm
}

function watch(slug: string, ball: string, colour: string, kind: string, kindRu: string) {
  const film = productFilmFor(slug)
  if (!film) throw new Error(`${slug} has no 360° film in PRODUCT_FILMS`)
  return {
    slug,
    ball,
    colour,
    kind,
    kindRu,
    path: productFilmWatchPath(slug),
    garmentPath: buildViewerPath(slug, film.colourSlug, GARMENT_PATH_PREFIX),
    samplePath: askAboutGarmentPath(slug, film.colourSlug),
    film,
  } satisfies FilmWatch
}

/** The five pages, in the order the soccer-ball family lists its balls. */
export const FILM_WATCH_PAGES: readonly FilmWatch[] = [
  watch(
    'kaizen',
    'KAIZEN',
    'Orange',
    'a 16-panel match soccer ball in size 5',
    'матчевый мяч из 16 панелей, размер 5',
  ),
  watch(
    'maxfly',
    'MAXFLY',
    'Red / Maroon',
    'a 20-panel match and training soccer ball in size 5',
    'матчевый и тренировочный мяч из 20 панелей, размер 5',
  ),
  watch(
    'kura',
    'KURA',
    'Red / Plum',
    'a 12-panel match and training soccer ball in size 5',
    'матчевый и тренировочный мяч из 12 панелей, размер 5',
  ),
  watch(
    'orbx',
    'ORBX',
    'Purple / Light Blue',
    'a 32-panel training soccer ball in size 5',
    'тренировочный мяч из 32 панелей, размер 5',
  ),
  watch(
    'toro',
    'TORO',
    'Red / Navy',
    'a 12-panel match and training soccer ball in size 5',
    'матчевый и тренировочный мяч из 12 панелей, размер 5',
  ),
]

/** The English paths, for the sitemap, the header lists and llms.txt. */
export const FILM_WATCH_PATHS: readonly string[] = FILM_WATCH_PAGES.map((page) => page.path)

/** The page at an English path. Throws on an unknown one: a route file names a real page. */
export function filmWatchAt(path: string): FilmWatch {
  const page = FILM_WATCH_PAGES.find((each) => each.path === path)
  if (!page) throw new Error(`No film watch page at ${path}`)
  return page
}

/** Every word a watch page shows, in one language. */
export type FilmWatchWords = {
  /** The `<title>` (the layout adds " | RUN APPAREL") and the VideoObject's `name`. */
  readonly title: string
  readonly heading: string
  readonly caption: string
  /** The meta description and the VideoObject's `description`. */
  readonly description: string
  readonly crumbProducts: string
  readonly crumbFilm: string
  readonly ballHeading: string
  readonly turnLink: string
  readonly ballsLink: string
  readonly guideLink: string
  /** ORBX only: its layers, in the soccer ball guide. */
  readonly insideLink: string
  readonly sampleLink: string
  readonly moreFilmsHeading: string
}

/** The pages' links (English paths; a Russian page's `IntentLink` takes them to /ru). */
export const FILM_WATCH_LINKS = {
  products: '/products',
  balls: '/custom-soccer-ball-manufacturer',
  guide: '/guides/how-soccer-balls-are-made',
} as const

function filmWatchWordsEn(page: FilmWatch): FilmWatchWords {
  const { ball, colour, kind } = page
  return {
    title: `${ball} Soccer Ball, 360° Studio Render`,
    heading: `${ball}, turning 360°`,
    caption: `${ball} in ${colour}. A 360° studio render, made by our designer from the ball’s 3D model. 10 seconds, no sound.`,
    description: `Watch the ${ball}, ${kind}, turn 360° in ${colour}. A 10-second studio render from its 3D model.`,
    crumbProducts: 'Products',
    crumbFilm: '360° film',
    ballHeading: 'The ball',
    turnLink: `Turn the ${ball} yourself in 3D`,
    ballsLink: 'Custom soccer balls',
    guideLink: 'How soccer balls are made',
    insideLink: 'What is inside',
    sampleLink: 'Request a sample',
    moreFilmsHeading: 'Other 360° ball films',
  }
}

export function filmWatchWords(page: FilmWatch, locale: Locale = 'en'): FilmWatchWords {
  return locale === 'ru' ? filmWatchWordsRu(page) : filmWatchWordsEn(page)
}

/**
 * Page metadata for a 360° film watch page, using its dedicated 1200×630 JPEG share card
 * (`shareImages.ts`) for Open Graph and Twitter previews while `<video poster>` and `VideoObject`
 * keep the `.webp` studio still (`page.film.still`).
 */
export function filmWatchMetadata(page: FilmWatch, locale: Locale = 'en'): Metadata {
  const words = filmWatchWords(page, locale)
  return buildMetadata({
    title: words.title,
    description: words.description,
    path: page.path,
    locale,
  })
}

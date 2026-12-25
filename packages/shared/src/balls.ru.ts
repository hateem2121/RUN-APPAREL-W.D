import { type BallFacts, isBall } from './balls.ts'
import { panelsRu } from './fabricComposition.ru.ts'
import { GARMENT_TYPE_RU } from './garmentTypes.ru.ts'
import type { ViewerApiSuccess, ViewerColourway } from './types.ts'

/**
 * The balls in Russian (owner, 24 December 2026). Their colours have Russian names on every Russian
 * page; a garment's colour names stay English there (owner, 23 December, confirmed on the 25th).
 *
 * Keyed by the exact English name the CMS holds, as `GARMENT_TYPE_RU` is: rename a colour there and it
 * shows in English here until it gets its word.
 */
export const BALL_COLOURS_RU: Readonly<Record<string, string>> = {
  // KAIZEN
  Orange: 'Оранжевый',
  Pink: 'Розовый',
  Aqua: 'Аквамариновый',
  Lavender: 'Лавандовый',
  'Blue-grey': 'Серо-синий',
  // MAXFLY
  'Red / Maroon': 'Красный / бордовый',
  'Blue / Orange': 'Синий / оранжевый',
  'Green / Lime': 'Зелёный / лаймовый',
  'Dark Blue-grey': 'Тёмный серо-синий',
  Purple: 'Фиолетовый',
  // KURA
  'Red / Plum': 'Красный / сливовый',
  Teal: 'Сине-зелёный',
  'Lime / Olive': 'Лаймовый / оливковый',
  'Pink / Purple': 'Розовый / фиолетовый',
  'Blue / Yellow': 'Синий / жёлтый',
  // ORBX
  'Purple / Light Blue': 'Фиолетовый / голубой',
  'Navy / Green / Magenta': 'Тёмно-синий / зелёный / малиновый',
  'Teal / Yellow': 'Сине-зелёный / жёлтый',
  'Brown / Orange / Pink': 'Коричневый / оранжевый / розовый',
  'Purple / Orange / Green': 'Фиолетовый / оранжевый / зелёный',
  // TORO
  'Red / Navy': 'Красный / тёмно-синий',
  'Salmon / Maroon': 'Лососёвый / бордовый',
  'Lilac / Purple': 'Сиреневый / фиолетовый',
  'Yellow / Blue': 'Жёлтый / синий',
  'Lime / Green': 'Лаймовый / зелёный',
}

/** A colour's name on a Russian page: Russian for a ball, as the CMS holds it for a garment. */
export const colourNameRu = (english: string, garmentType: string | null | undefined): string =>
  (isBall(garmentType) ? BALL_COLOURS_RU[english.trim()] : undefined) ?? english

/** Inside a sentence the name is written small: «красный / бордовый». */
const small = (colour: string): string => colour.toLowerCase()

export const ballTitleNameRu = (productName: string): string =>
  `Футбольный мяч ${productName.trim()}`

/** The colour as a ball's page title ends with it. */
export const ballTitleColourRu = small

const NUMBER_WORDS_RU: Readonly<Record<number, string>> = {
  2: 'две',
  3: 'три',
  4: 'четыре',
  5: 'пять',
}

export function ballDescriptionRu(ball: BallFacts, colour: string, colours: number): string {
  const type = (GARMENT_TYPE_RU[ball.garmentType] ?? ball.garmentType).toLowerCase()
  const all = NUMBER_WORDS_RU[colours]
  return (
    `${ball.productName} — ${type}, ${panelsRu(ball.panels)}, размер ${ball.size}. ` +
    `Расцветка: ${small(colour)}. Под вашим брендом от 50 штук. ` +
    (all ? `Все ${all} расцветок в 3D.` : `Все расцветки (${colours}) в 3D.`)
  )
}

/** What a picture shows, and its colour in the sentence's quotes: «Футбольный мяч KAIZEN», «оранжевый». */
export const picturedNameRu = (
  productName: string,
  garmentType: string | null | undefined,
): string => (isBall(garmentType) ? ballTitleNameRu(productName) : productName)

export const picturedColourRu = (colour: string, garmentType: string | null | undefined): string =>
  isBall(garmentType) ? `«${small(colour)}»` : colour

/**
 * The garment data as a Russian page shows it: a ball's colours carry their Russian names. Everything
 * that prints a colour then needs no rule of its own. `displayNameEn` keeps the CMS's name for the
 * visit counters, whose reports stay in one language.
 */
export function viewerDataRu(data: ViewerApiSuccess): ViewerApiSuccess {
  const type = data.product.garmentType
  if (!isBall(type)) return data
  const named = (colour: ViewerColourway): ViewerColourway =>
    colour.displayNameEn === undefined
      ? {
          ...colour,
          displayName: colourNameRu(colour.displayName, type),
          displayNameEn: colour.displayName,
        }
      : colour
  return {
    ...data,
    colourways: data.colourways.map(named),
    selectedColourway: named(data.selectedColourway),
  }
}

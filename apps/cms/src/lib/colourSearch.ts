import { COLOUR_NAME_STYLES } from '@run-apparel/shared'
import { COLOUR_WORDS } from './garmentSearch'

/**
 * The plain colour words a buyer types ("blue", «синий»), for a colour the site shows as "Ice Rink"
 * (owner, 31 Dec 2026). Until then "blue" found 0 of 60 garments.
 *
 * ⚠️ NEVER SEARCH THE SHOWN NAMES THEMSELVES. They are sport words by design ("Basketball" is an
 * orange, "Tennis Ball" a lime, "Clay Court" a terracotta), so "basketball" would find orange clothes.
 * `colourNames.ts` is read backwards instead: the shown name gives the measured family it stands for.
 */
type PlainColour =
  | 'white'
  | 'grey'
  | 'black'
  | 'brown'
  | 'beige'
  | 'yellow'
  | 'orange'
  | 'red'
  | 'darkRed'
  | 'pink'
  | 'purple'
  | 'blue'
  | 'lightBlue'
  | 'turquoise'
  | 'green'

/** Which plain colours each measured family is, judged by its hex (asset-pipeline's colour-name.ts). */
const FAMILY_IS: Readonly<Record<string, readonly PlainColour[]>> = {
  'Optic White': ['white'],
  Ivory: ['white'],
  Bone: ['white'],
  Cream: ['white', 'beige'],
  Beige: ['beige'],
  Sand: ['beige'],
  Khaki: ['beige'],
  Pebble: ['grey'],
  Ash: ['grey'],
  Slate: ['grey'],
  Charcoal: ['grey'],
  Black: ['black'],
  Tan: ['brown'],
  Camel: ['brown'],
  Chestnut: ['brown'],
  Mocha: ['brown'],
  Gold: ['yellow'],
  Mustard: ['yellow'],
  Butter: ['yellow'],
  Citron: ['yellow'],
  Lime: ['green'],
  Sage: ['green'],
  Olive: ['green'],
  Emerald: ['green'],
  'Forest Green': ['green'],
  'Bottle Green': ['green'],
  Mint: ['green'],
  Turquoise: ['turquoise'],
  Teal: ['turquoise'],
  Petrol: ['blue'],
  'Powder Blue': ['lightBlue'],
  Sky: ['lightBlue'],
  Denim: ['blue'],
  Navy: ['blue'],
  Cobalt: ['blue'],
  'Royal Blue': ['blue'],
  Indigo: ['purple'],
  Lilac: ['purple'],
  Amethyst: ['purple'],
  Mauve: ['purple'],
  Plum: ['purple'],
  Blush: ['pink'],
  Fuchsia: ['pink'],
  Magenta: ['pink'],
  Crimson: ['red'],
  Scarlet: ['red'],
  Burgundy: ['darkRed'],
  Wine: ['darkRed'],
  Maroon: ['darkRed'],
  Rust: ['orange', 'brown'],
  Terracotta: ['orange'],
  Coral: ['orange', 'pink'],
  Tangerine: ['orange'],
  Peach: ['orange', 'pink'],
  // The balls' own plain names (D68) that are no family above.
  Aqua: ['turquoise'],
  Lavender: ['purple'],
  Salmon: ['pink'],
}

/**
 * By lower-case word: every family, and the plain colours themselves. Built on the first call, never
 * at import: the filter bar shares `catalogFilter.ts`, and a visitor's browser needs none of this.
 */
let known: ReadonlyMap<string, string> | undefined
function wordsOf(word: string): string | undefined {
  known ??= buildWords()
  return known.get(word)
}

function buildWords(): ReadonlyMap<string, string> {
  const forms = (stem: string) => `${stem}ый ${stem}ая ${stem}ое ${stem}ые`

  const plain: Record<PlainColour, string> = {
    white: `white ${forms('бел')}`,
    grey: `grey gray ${forms('сер')}`,
    black: `black ${forms('черн')}`,
    brown: `brown ${forms('коричнев')}`,
    beige: `beige ${forms('бежев')}`,
    yellow: `yellow ${forms('желт')}`,
    orange: `orange ${forms('оранжев')}`,
    red: `red ${forms('красн')}`,
    darkRed: `red ${forms('красн')} ${forms('бордов')}`,
    pink: `pink ${forms('розов')}`,
    purple: `purple violet ${forms('фиолетов')}`,
    blue: 'blue синий синяя синее синие',
    lightBlue: 'blue голубой голубая голубое голубые',
    turquoise: `blue green ${forms('бирюзов')}`,
    green: `green ${forms('зелен')}`,
  }

  const words = new Map<string, string>(Object.entries(plain))
  for (const [family, colours] of Object.entries(FAMILY_IS)) {
    const own = family.toLowerCase()
    words.set(own, [own, ...colours.map((each) => plain[each])].join(' '))
  }
  return words
}

const STYLES: Readonly<Record<string, Readonly<Record<string, string>>>> = COLOUR_NAME_STYLES

/** The family a shown name stands for, in one category or, with none given, in any. */
function familyOf(shown: string, category?: string): string | undefined {
  const styles = category === undefined ? Object.values(STYLES) : [STYLES[category] ?? {}]
  for (const style of styles)
    for (const [family, name] of Object.entries(style)) if (name === shown) return family
  return undefined
}

/** The plain words, English and Russian, for the colours a garment is shown in ("Claret Red / Puck Black"). */
export function plainColourWords(shownNames: readonly string[], category: string): string {
  const words = shownNames
    .flatMap((name) => name.split('/'))
    .flatMap((part) => {
      const shown = part.trim()
      const typed = shown.toLowerCase()
      const inIt = typed.split(/[^a-z]+/)
      const colours = inIt.filter((word) => COLOUR_WORDS.has(word))
      const plainName = inIt.every((word) => COLOUR_WORDS.has(word))
      // Two live garments carry a name from another category ("Pine" on r-xmc, 31 Dec 2026).
      const family = familyOf(shown, category) ?? (plainName ? undefined : familyOf(shown))
      if (family) return [wordsOf(family.toLowerCase()) ?? '']
      // A ball's name, or one typed by hand: the colour words in it, and "blue-grey" as it is typed.
      return [
        ...colours.map((word) => wordsOf(word) ?? word),
        ...(typed === colours.join('-') ? [typed] : []),
      ]
    })
  return [...new Set(words.join(' ').split(' '))].join(' ').trim()
}

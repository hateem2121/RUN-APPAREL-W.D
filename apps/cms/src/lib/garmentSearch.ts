/**
 * Normalizes text for case-insensitive EN/RU substring search: folds Cyrillic U+0451 to U+0435, and
 * every dash, single quote and raised 2 to the one on a keyboard ("160\u2013220 GSM" is typed "160-220").
 */
export function normalizeCatalogText(input: string): string {
  return input
    .toLowerCase()
    .replaceAll('\u0451', '\u0435')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u2018\u2019\u02bc]/g, '\u0027')
    .replaceAll('\u00b2', '2')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * English colour words, matched as whole words: inside a word, "red" found 35 garments by "tailored"
 * and "tapered" (live, 31 Dec 2026), and "tan" would find "standard". In the browser, so words only.
 */
export const COLOUR_WORDS: ReadonlySet<string> = new Set(
  (
    'white ivory bone cream beige sand khaki pebble grey gray ash slate charcoal black brown tan camel ' +
    'chestnut mocha gold mustard butter citron yellow lime sage olive emerald green mint turquoise teal ' +
    'aqua petrol blue sky denim navy cobalt indigo lilac lavender amethyst mauve plum purple violet ' +
    'blush pink fuchsia magenta crimson scarlet red burgundy wine maroon rust terracotta coral salmon ' +
    'tangerine peach orange'
  ).split(' '),
)

/** What a buyer types for a word the catalogue uses. Never shown. */
const ALSO_TYPED: Readonly<Record<string, string>> = {
  tights: 'leggings',
  // Most of the world's "football"; American football keeps its own two words.
  soccer: 'football',
  легинсы: 'леггинсы лосины тайтсы',
  ветровка: 'виндбрейкер',
  велотрусы: 'велошорты',
}

/** A garment's own words, ready to search, with the other words buyers type for them. */
export function garmentSearchText(names: string): string {
  const text = normalizeCatalogText(names)
  const also = Object.entries(ALSO_TYPED).flatMap(([word, more]) =>
    text.includes(word) ? [more] : [],
  )
  return [text, ...also].join(' ')
}

/**
 * The colour to offer for what a buyer typed in the quote picker, or undefined when the garment does
 * not match. Every word must be in the garment's names or in THAT colour's name, so "velocity lime"
 * offers the lime one. Until 22 Dec 2026 any garment that HAD a lime offered its first free colour.
 */
export function colourForSearch<Colour extends { name: string; nameEn?: string }>(
  names: string,
  freeColours: readonly Colour[],
  query: string,
): Colour | undefined {
  const garment = garmentSearchText(names)
  const words = normalizeCatalogText(query).split(' ').filter(Boolean)
  return freeColours.find((colour) => {
    const named = normalizeCatalogText(`${colour.name} ${colour.nameEn ?? ''}`)
    return words.every((word) => garment.includes(word) || named.includes(word))
  })
}

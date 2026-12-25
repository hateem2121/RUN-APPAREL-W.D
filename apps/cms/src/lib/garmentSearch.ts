/** Normalizes text for case-insensitive EN/RU substring search (folds Cyrillic U+0451 to U+0435). */
export function normalizeCatalogText(input: string): string {
  return input.toLowerCase().replaceAll('\u0451', '\u0435').replace(/\s+/g, ' ').trim()
}

/** A garment's own words, ready to search. Buyers type "leggings" for what the catalogue calls tights. */
export function garmentSearchText(names: string): string {
  const text = normalizeCatalogText(names)
  return text.includes('tights') ? `${text} leggings` : text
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

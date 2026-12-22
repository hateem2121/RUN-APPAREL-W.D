/**
 * The colour to offer for what a buyer typed in the quote picker, or undefined when the garment does
 * not match. Every word must be in the garment's names or in THAT colour's name, so "velocity lime"
 * offers the lime one. Until 22 Dec 2026 any garment that HAD a lime offered its first free colour.
 */
export function colourForSearch<Colour extends { name: string }>(
  names: string,
  freeColours: readonly Colour[],
  query: string,
): Colour | undefined {
  const garment = names.toLowerCase()
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return freeColours.find((colour) =>
    words.every((word) => garment.includes(word) || colour.name.toLowerCase().includes(word)),
  )
}

import { picturedName } from '@run-apparel/shared'
import { russian } from './locale'

/**
 * The two words every picture's text is built from, the garment and its colour, in the page's language.
 * A ball's picture says it is a ball (owner, 24 Dec 2026): "KAIZEN soccer ball" in "Orange",
 * «Футбольный мяч KAIZEN», расцветка «оранжевый». Spread it into any of `words()`' picture lines.
 */
export function pictured(
  productName: string,
  garmentType: string | undefined,
  colour: string,
): [name: string, colour: string] {
  const ru = russian()
  return ru
    ? [ru.picturedName(productName, garmentType), ru.picturedColour(colour, garmentType)]
    : [picturedName(productName, garmentType), colour]
}

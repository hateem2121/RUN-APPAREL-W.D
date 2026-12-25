/**
 * How the site names its soccer balls (owner, 24 December 2026): the page title, the short text under
 * it in a search result, and what a picture shows. A garment keeps its own rules (`pageTitle.ts`,
 * the viewer's `preview.ts`).
 *
 * A ball is known by its product type in the CMS ("Match Soccer Ball"), not by a list of names, so the
 * next ball needs no change here. The Russian half is `balls.ru.ts`, which no English page may import.
 */

/** The words both halves read off a ball's own CMS fields; null for a garment. */
export interface BallFacts {
  productName: string
  garmentType: string
  /** "16" from "… / 16 panels / …" */
  panels: number
  /** "5" from "Size 5, 69 cm circumference …" */
  size: number
}

export const isBall = (garmentType: string | null | undefined): boolean =>
  /\bSoccer Ball$/.test((garmentType ?? '').trim())

export function ballFacts(product: {
  productName: string
  garmentType: string
  fabricComposition: string
  garmentFit: string
}): BallFacts | null {
  if (!isBall(product.garmentType)) return null
  const panels = /(?:^|\/\s)(\d+) panels/.exec(product.fabricComposition)?.[1]
  const size = /^Size (\d+)/.exec(product.garmentFit)?.[1]
  if (!panels || !size) return null
  return {
    productName: product.productName.trim(),
    garmentType: product.garmentType.trim(),
    panels: Number(panels),
    size: Number(size),
  }
}

const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']

/** "KAIZEN Soccer Ball", what a ball's page title opens with. */
export const ballTitleName = (productName: string): string => `${productName.trim()} Soccer Ball`

/** The text under a ball's title in a search result. 160 characters at most for all 25 (tested). */
export const ballDescription = (ball: BallFacts, colour: string, colours: number): string =>
  `${ball.productName}, a ${ball.panels}-panel ${ball.garmentType.toLowerCase()} in size ${ball.size}, ` +
  `shown in ${colour}. From 50 pieces under your own label. ` +
  `See all ${NUMBER_WORDS[colours] ?? colours} colors in 3D.`

/** What a picture shows: "KAIZEN soccer ball" (in Orange), or the garment's own name. */
export const picturedName = (
  productName: string,
  garmentType: string | null | undefined,
): string => (isBall(garmentType) ? `${productName.trim()} soccer ball` : productName)

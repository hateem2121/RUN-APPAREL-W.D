import type { CaseStudyView } from './caseStudyPublic'
import type { LiveModel, ProductCard } from './projectPublic'

/** One related garment's studio render, and the 3D laid over it when it is the one that turns. */
export type CaseStudyRender = {
  slug: string
  name: string
  href: string
  url: string
  alt: string
  /** Set on one render at most: the first whose garment's model can show the render's colour. */
  model: LiveModel | null
}

/**
 * The garment's model in the render's colour, or null when it cannot show that colour: the default
 * colour's model as the card holds it, another colour's only as a variant inside the same GLB. A
 * model in another colour than the still would swap the garment's colour as the 3D arrives.
 */
function modelIn(card: ProductCard, colourSlug: string): LiveModel | null {
  const model = card.model
  if (!model) return null
  if (colourSlug === card.defaultColourSlug) return model
  const variant = model.variants[colourSlug]
  return variant ? { ...model, variantId: variant } : null
}

/**
 * Each related garment with a studio render, read from its catalogue card (owner, 2026-12-10: the
 * case studies show renders, labelled, as there are no photos of the orders). The default colour's
 * render, else the first colour that has one; never a 3D poster, which is not a studio render.
 *
 * The first of them whose model can show it also turns in live 3D (owner, 11 Dec 2026), as the
 * guides' garment does (`GuideLiveGarment.tsx`, 10 Dec): the render first, the 3D laid over it only
 * after the visitor's first movement (`HeroGarment`). A garment the catalogue does not hold has no
 * render here at all, so it can neither open an empty column nor carry the 3D (CI's database holds
 * none of the case studies' garments; #643's first CI run failed on a missing r-afp).
 */
export function caseStudyRenders(
  garments: CaseStudyView['garments'],
  cards: readonly ProductCard[],
): CaseStudyRender[] {
  const renders = garments.flatMap((garment) => {
    const card = cards.find((entry) => entry.slug === garment.slug)
    if (!card) return []
    const colours = card.colours ?? []
    const own = colours.find((colour) => colour.slug === card.defaultColourSlug)
    const colour = [own, ...colours].find((entry) => entry?.image?.kind === 'render')
    const image = colour?.image
    return colour && image
      ? [
          {
            slug: garment.slug,
            name: garment.name,
            href: garment.href,
            url: image.url,
            alt: image.alt,
            model: modelIn(card, colour.slug),
          },
        ]
      : []
  })
  const live = renders.findIndex((render) => render.model)
  return renders.map((render, index) => (index === live ? render : { ...render, model: null }))
}

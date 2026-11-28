import { FAMILIES } from './families'
import type { ProductCard } from './projectPublic'

/**
 * One dot of a home family card: its colour's name, its swatch, and its picture if it has one.
 *
 * ⚠️ THE DOTS CHANGE THE GARMENT'S COLOUR (audit of 28 Nov 2026; the owner: visitors "must be able to
 * change the colours of product"), so each dot carries its own picture (`FamilyDye.tsx` dyes the card
 * to it); a colour with none carries none and its dot cannot be pressed, never a wrong garment.
 *
 * ⚠️ ITS OWN FILE, NOT `families.ts`: that file is part of the garment data's fingerprint
 * (`VIEWER_DATA_SHAPE`, viewerApiCache.mjs), and changing it makes every region draw its kept copies
 * of all garment data again after the deploy. These dots are the home page's alone.
 */
export type FamilyColour = {
  name: string
  swatch: string | null
  picture: { url: string; kind: 'render' | 'poster' } | null
}

/**
 * Every colour of the garment each family card shows, in row order: the family's first product, the
 * one `familyPictures` and `familyGarments` pick, so the dots line up with `FamilyGarment.shown`.
 */
export function familyColours(
  cards: readonly ProductCard[],
): Record<string, readonly FamilyColour[]> {
  const colours: Record<string, readonly FamilyColour[]> = {}
  for (const family of FAMILIES) {
    const card = cards.find((entry) => entry.category === family.name)
    colours[family.slug] = (card?.colours ?? []).map((each) => ({
      name: each.name,
      swatch: each.swatch,
      picture: each.image ? { url: each.image.url, kind: each.image.kind } : null,
    }))
  }
  return colours
}

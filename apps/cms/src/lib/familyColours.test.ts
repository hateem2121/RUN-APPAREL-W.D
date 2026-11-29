import { describe, expect, it } from 'vitest'
import { familyGarments } from './families'
import { familyColours } from './familyColours'
import type { ProductCard } from './projectPublic'

const colour = (slug: string, image = true) => ({
  slug,
  name: `${slug} name`,
  swatch: `#${slug.length.toString().padStart(6, '0')}`,
  image: image
    ? { url: `https://media.example/${slug}.webp`, alt: `${slug} alt`, kind: 'render' as const }
    : null,
})
const card = (over: Partial<ProductCard>): ProductCard => ({
  slug: 'r-xmp',
  productName: 'X-Milo Pro Bib',
  productCode: 'R-XMP',
  category: 'Teamwear & Uniforms',
  garmentType: '',
  shortDescription: '',
  posterUrl: null,
  posterAlt: '',
  defaultColourSlug: 'wine',
  colourNames: [],
  colours: [colour('wine'), colour('olive', false), colour('mint')],
  model: null,
  updatedAt: null,
  ...over,
})

// The dots change the picture (audit of 28 Nov 2026): each carries its own, a colour with none none.
describe('familyColours', () => {
  it('gives every colour of the family’s garment its name, swatch and own picture, in row order', () => {
    expect(familyColours([card({})])['teamwear-uniforms']).toEqual([
      {
        name: 'wine name',
        swatch: '#000004',
        picture: { url: 'https://media.example/wine.webp', kind: 'render' },
      },
      { name: 'olive name', swatch: '#000005', picture: null },
      {
        name: 'mint name',
        swatch: '#000004',
        picture: { url: 'https://media.example/mint.webp', kind: 'render' },
      },
    ])
  })

  // What the dots must agree with: the colour the opened card shows is the dot `shown` marks.
  it('lines up with the garment the card opens on', () => {
    const cards = [card({})]
    const shown = familyGarments(cards)['teamwear-uniforms']?.shown ?? -1
    expect(familyColours(cards)['teamwear-uniforms']?.[shown]?.name).toBe('mint name')
  })

  it('is empty for a family with no garment', () => {
    expect(familyColours([card({})]).outerwear).toEqual([])
  })
})

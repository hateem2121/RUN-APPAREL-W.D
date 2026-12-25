import { describe, expect, it } from 'vitest'
import {
  formatSubmittedKitBlock,
  parseGarmentQuantity,
  parseSubmittedGarments,
  resolveAskedGarment,
  resolveAskedGarments,
  resolveGarmentPairs,
} from './askAboutGarment'
import type { ProductCard } from './projectPublic'

/**
 * "Ask about this garment" (polish S10): the contact page opens with the garment and colour a
 * garment page sent, looked up among the published garments.
 *
 * What would have to break for these to fail: the form showing words from the address instead of
 * the catalogue's (an edited link could then put anything into it), a draft or an unknown colour
 * being named, or the message, subject or way back drifting from the garment asked about.
 */

const card = (slug: string, code: string, name: string, colours: [string, string][]) =>
  ({
    slug,
    productName: name,
    productCode: code,
    category: 'Sportswear',
    garmentType: '',
    shortDescription: '',
    posterUrl: null,
    posterAlt: '',
    defaultColourSlug: colours[0]?.[0] ?? '',
    colourNames: colours.map(([, colourName]) => colourName),
    colours: colours.map(([colourSlug, colourName]) => ({
      slug: colourSlug,
      name: colourName,
      swatch: null,
      image: null,
    })),
    updatedAt: null,
    model: null,
  }) satisfies ProductCard

const CARDS = [
  card('rxps', 'RXPS', 'Race X Pro Skinsuit', [
    ['wine', 'Wine'],
    ['black', 'Black'],
  ]),
  card('r-cch', 'R-CCH', 'Coach Jacket', [['navy', 'Navy']]),
]

describe('resolveAskedGarment', () => {
  it('names the garment, its code and the asked colour from the catalogue', () => {
    expect(resolveAskedGarment({ garment: 'rxps', colour: 'black' }, CARDS)).toEqual({
      productName: 'Race X Pro Skinsuit',
      productCode: 'RXPS',
      colourName: 'Black',
      href: '/products/rxps/black',
      message: 'I am interested in Race X Pro Skinsuit (RXPS) in Black.\n\n',
      subject: 'Race X Pro Skinsuit (RXPS) / Black',
    })
  })

  it('opens an empty form for a garment or colour the catalogue does not publish', () => {
    expect(resolveAskedGarment({ garment: 'draft-only', colour: 'wine' }, CARDS)).toBeNull()
    // A colour of ANOTHER garment is not this garment's colour.
    expect(resolveAskedGarment({ garment: 'rxps', colour: 'navy' }, CARDS)).toBeNull()
    expect(resolveAskedGarment({}, CARDS)).toBeNull()
    expect(resolveAskedGarment({ garment: 'rxps', colour: 'wine' }, [])).toBeNull()
  })

  it('never shows words from the address: only a slug is read, and only the catalogue is shown', () => {
    const asked = resolveAskedGarment({ garment: 'RXPS', colour: '<b>Wine</b>' }, CARDS)
    // Tidied to slugs ("rxps", "b-wine-b") the way a QR typo is: "b-wine-b" is no colour of RXPS.
    expect(asked).toBeNull()
    expect(resolveAskedGarment({ garment: ' RXPS ', colour: 'Wine' }, CARDS)?.colourName).toBe(
      'Wine',
    )
  })

  it('localizes the prefilled message in Russian while keeping the hidden subject canonical', () => {
    expect(resolveAskedGarment({ garment: 'rxps', colour: 'wine' }, CARDS, 'ru')).toEqual({
      productName: 'Race X Pro Skinsuit',
      productCode: 'RXPS',
      colourName: 'Wine',
      href: '/ru/products/rxps/wine',
      message: 'Меня интересует изделие Race X Pro Skinsuit (RXPS), расцветка Wine.\n\n',
      subject: 'Race X Pro Skinsuit (RXPS) / Wine',
    })
  })
})

describe('multi-garment quote resolution and POST parsing', () => {
  it('resolves valid ?garments= pairs and silently drops unknown, draft, or malformed entries', () => {
    const kit = resolveAskedGarments(
      { garments: 'rxps:wine,draft-only:black,r-cch:navy,rxps:nope,rxps:wine' },
      CARDS,
      'en',
    )
    expect(kit).not.toBeNull()
    expect(kit?.items).toEqual([
      {
        productSlug: 'rxps',
        colourSlug: 'wine',
        productName: 'Race X Pro Skinsuit',
        productCode: 'RXPS',
        colourName: 'Wine',
        colourNameEn: 'Wine',
        href: '/products/rxps/wine',
      },
      {
        productSlug: 'r-cch',
        colourSlug: 'navy',
        productName: 'Coach Jacket',
        productCode: 'R-CCH',
        colourName: 'Navy',
        colourNameEn: 'Navy',
        href: '/products/r-cch/navy',
      },
    ])
    expect(kit?.subject).toBe('Quote for 2 garments: RXPS, R-CCH')
    expect(kit?.message).toContain('I am interested in 2 garments:')
    expect(kit?.message).toContain('- Race X Pro Skinsuit (RXPS) — Wine')
    expect(kit?.message).toContain('- Coach Jacket (R-CCH) — Navy')
  })

  it('a ball: Russian colour for the buyer, the CMS name in the subject for the team (24 Dec 2026)', () => {
    const card = {
      ...CARDS[0],
      slug: 'kura',
      productName: 'KURA',
      productCode: 'R-KRA',
      colours: [{ slug: 'teal', name: 'Сине-зелёный', nameEn: 'Teal', swatch: null, image: null }],
    } as unknown as (typeof CARDS)[number]
    const asked = resolveAskedGarment({ garment: 'kura', colour: 'teal' }, [card], 'ru')
    expect(asked?.message).toContain('Сине-зелёный')
    expect(asked?.subject).toContain('Teal')
    expect(asked?.subject).not.toMatch(/[а-яё]/i)
  })

  it('localizes multi-garment links and message in Russian while keeping subject canonical', () => {
    const kit = resolveAskedGarments({ garments: 'rxps:black,r-cch:navy' }, CARDS, 'ru')
    expect(kit?.items[0]?.href).toBe('/ru/products/rxps/black')
    expect(kit?.message).toContain('Меня интересуют 2 изделия:')
    expect(kit?.subject).toBe('Quote for 2 garments: RXPS, R-CCH')
  })

  it('returns null when no submitted pairs resolve to published garments', () => {
    expect(resolveAskedGarments({ garments: 'draft:wine,rxps:unknown' }, CARDS)).toBeNull()
  })

  it('validates quantities as positive integers only', () => {
    expect(parseGarmentQuantity('250')).toBe(250)
    expect(parseGarmentQuantity(' 12 ')).toBe(12)
    expect(parseGarmentQuantity(50)).toBe(50)
    expect(parseGarmentQuantity('0')).toBeUndefined()
    expect(parseGarmentQuantity('-5')).toBeUndefined()
    expect(parseGarmentQuantity('12.5')).toBeUndefined()
    expect(parseGarmentQuantity('abc')).toBeUndefined()
    expect(parseGarmentQuantity('99999999')).toBeUndefined()
  })

  it('parses posted FormData garments and quantities and formats canonical kit block', () => {
    const form = new FormData()
    form.append('garments', 'rxps:wine')
    form.append('garments', 'r-cch:navy')
    form.append('garments', 'bad-token')
    form.append('garmentQty:rxps:wine', '250')
    form.append('garmentQty:r-cch:navy', 'not-a-number')

    const submitted = parseSubmittedGarments(form)
    expect(submitted).toEqual([
      { productSlug: 'rxps', colourSlug: 'wine', quantity: 250 },
      { productSlug: 'r-cch', colourSlug: 'navy' },
    ])

    const resolved = resolveGarmentPairs(submitted, CARDS, 'en')
    expect(formatSubmittedKitBlock(resolved)).toBe(
      'Selected garments:\n- Race X Pro Skinsuit (RXPS) — Wine (qty: 250)\n- Coach Jacket (R-CCH) — Navy',
    )
    expect(formatSubmittedKitBlock([])).toBe('')
  })

  // The owner gave the Training Trouser five new colours on 24 Dec 2026: a list saved, or a contact link
  // sent, before that day still names an old one, and used to lose the garment without a word.
  it('keeps a garment asked about in a colour that has moved, once, in its new colour', () => {
    const cards = [card('r-tt', 'R-TT', 'Training Trouser', [['burgundy', 'Derby Red']])]
    const resolved = resolveGarmentPairs(
      [
        { productSlug: 'r-tt', colourSlug: 'crimson', quantity: 50 },
        { productSlug: 'r-tt', colourSlug: 'burgundy' },
        { productSlug: 'r-tt', colourSlug: 'pink' },
      ],
      cards,
      'en',
    )
    expect(resolved).toMatchObject([
      { colourName: 'Derby Red', quantity: 50, href: '/products/r-tt/burgundy' },
    ])
    expect(resolved).toHaveLength(1)
  })
})

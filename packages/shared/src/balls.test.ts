import { describe, expect, it } from 'vitest'
import approved from './balls.approved.json'
import {
  ballDescription,
  ballFacts,
  ballTitleName,
  colourNameRu,
  ballDescriptionRu,
  ballTitleColourRu,
  ballTitleNameRu,
  garmentPageTitle,
  isBall,
  picturedColourRu,
  picturedName,
  picturedNameRu,
  PAGE_TITLE_BRAND,
  PAGE_TITLE_MAX,
  translateFabricCompositionRu,
  viewerDataRu,
  type ViewerApiSuccess,
} from './index'

/**
 * `balls.approved.json` is the owner's approved text of 24 December 2026, copied by script out of the
 * files he handed over: 25 colours, English and Russian, with title, search text, picture text and dot.
 * What the site builds must equal it word for word.
 */
const PRODUCTS = {
  kaizen: ['KAIZEN', 'Match Soccer Ball', 16],
  maxfly: ['MAXFLY', 'Match and Training Soccer Ball', 20],
  kura: ['KURA', 'Match and Training Soccer Ball', 12],
  orbx: ['ORBX', 'Training Soccer Ball', 32],
  toro: ['TORO', 'Match and Training Soccer Ball', 12],
} as const

const rows = Object.entries(PRODUCTS).flatMap(([slug, [productName, garmentType, panels]]) =>
  Object.entries(approved[slug as keyof typeof approved]).map(([colourSlug, text]) => ({
    address: `/${slug}/${colourSlug}`,
    productName,
    garmentType,
    facts: ballFacts({
      productName,
      garmentType,
      fabricComposition: `1 mm PU cover / Thread-wound butyl bladder / ${panels} panels / Trinity Technology construction`,
      garmentFit: 'Size 5, 69 cm circumference (68.5–69.5 cm)',
    }),
    text,
  })),
)

const title = (ballName: string, colour: string) =>
  garmentPageTitle({
    productName: 'unused',
    productCode: 'unused',
    garmentType: 'unused',
    colour,
    brand: PAGE_TITLE_BRAND,
    ballName,
  })

describe('the 25 ball colours, as approved', () => {
  it('has all of them', () => {
    expect(rows).toHaveLength(25)
  })

  it.each(rows)('$address in English', ({ productName, garmentType, facts, text }) => {
    expect(title(ballTitleName(productName), text.en)).toBe(text.titleEn)
    expect(facts && ballDescription(facts, text.en, 5)).toBe(text.descEn)
    expect(`${picturedName(productName, garmentType)} in ${text.en}`).toBe(text.altEn)
    expect(text.descEn.length).toBeLessThanOrEqual(160)
  })

  it.each(rows)('$address in Russian', ({ productName, garmentType, facts, text }) => {
    const colour = colourNameRu(text.en, garmentType)
    expect(colour).toBe(text.ru)
    // Three ORBX titles pass 60 characters and lose the brand, as the owner's file allows.
    const whole = text.titleRu
    expect(title(ballTitleNameRu(productName), ballTitleColourRu(colour))).toBe(
      whole.length > PAGE_TITLE_MAX ? whole.replace(' | RUN APPAREL', '') : whole,
    )
    expect(facts && ballDescriptionRu(facts, colour, 5)).toBe(text.descRu)
    expect(text.descRu.length).toBeLessThanOrEqual(160)
    expect(
      `${picturedNameRu(productName, garmentType)}, расцветка ${picturedColourRu(colour, garmentType)}`,
    ).toBe(text.altRu)
  })

  it('gives every colour a title of its own, in both languages', () => {
    for (const key of ['titleEn', 'titleRu', 'altEn', 'altRu'] as const)
      expect(new Set(rows.map((row) => row.text[key])).size).toBe(25)
  })
})

describe('a garment keeps its own rules', () => {
  it('is not a ball, and keeps its name and its English colour', () => {
    expect(isBall('Polo-Collar Soccer Jersey')).toBe(false)
    expect(isBall('')).toBe(false)
    expect(picturedName('MINECUT MOTION', "Women's Tennis Dress")).toBe('MINECUT MOTION')
    // Two live garments have a Lavender of their own.
    expect(colourNameRu('Lavender', "Women's Polo Lounge Set")).toBe('Lavender')
    expect(picturedColourRu('Lavender', "Women's Polo Lounge Set")).toBe('Lavender')
  })

  it('gets its data back untouched', () => {
    const data = { product: { garmentType: 'Sweatshirt' } } as unknown as ViewerApiSuccess
    expect(viewerDataRu(data)).toBe(data)
  })
})

describe("a Russian page's ball data", () => {
  const colour = { displayName: 'Red / Navy', slug: 'red-navy' }
  const data = {
    product: { garmentType: 'Match and Training Soccer Ball' },
    colourways: [colour],
    selectedColourway: colour,
  } as unknown as ViewerApiSuccess

  it('names the colours in Russian and keeps the CMS name beside them', () => {
    const ru = viewerDataRu(data)
    expect(ru.selectedColourway).toMatchObject({
      displayName: 'Красный / тёмно-синий',
      displayNameEn: 'Red / Navy',
    })
    // Read twice (the Worker, then the app), it stays the same.
    expect(viewerDataRu(ru)).toEqual(ru)
  })

  it('shows a colour with no Russian name as the CMS holds it', () => {
    expect(colourNameRu('Gold', 'Match Soccer Ball')).toBe('Gold')
  })
})

describe('the materials list in Russian', () => {
  it.each([
    [
      '0.6 mm Vimini-textured PU cover / 3 mm EPDM foam laminate / Extra 4 mm EPDM foam pad behind each panel / Thread-wound butyl bladder / 16 panels / Trinity Technology construction',
      'Покрышка из PU 0,6 мм с фактурой Vimini / Ламинирование на пену EPDM 3 мм / Дополнительная подложка из пены EPDM 4 мм под каждой панелью / Бутиловая камера с нитяной намоткой / 16 панелей / Конструкция по технологии Trinity Technology',
    ],
    [
      '1.3 mm textured PU cover / Extra 3 mm foam pad behind each panel / 32 panels',
      'Фактурная покрышка из PU 1,3 мм / Дополнительная подложка из пены 3 мм под каждой панелью / 32 панели',
    ],
    ['0.6 mm crocodile-textured PU cover', 'Покрышка из PU 0,6 мм с фактурой «крокодил»'],
  ])('%s', (english, russian) => {
    expect(translateFabricCompositionRu(english)).toEqual({
      text: russian.replace(/(\d) мм/g, '$1\u00a0мм'),
      translated: true,
    })
  })
})

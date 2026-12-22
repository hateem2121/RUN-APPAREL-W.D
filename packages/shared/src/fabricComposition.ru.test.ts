import { describe, expect, it } from 'vitest'
import {
  panelsRu,
  translateFabricCompositionRu,
  translateFabricPartRu,
} from './fabricComposition.ru'

const LIVE_FABRIC_COMPOSITIONS = [
  '88% Nylon / 12% Spandex',
  '90% Polyester / 10% Spandex',
  '88% Recycled Polyester / 12% Spandex',
  '100% Nylon (Polyamide)',
  '100% Genuine Leather (cowhide)',
  '85% Recycled Polyester / 15% Spandex',
  '88% Polyester / 12% Spandex',
  '95% Polyester / 5% Spandex',
  '50% Polyester / 50% Cotton',
  '95% Nylon / 5% Spandex',
  '98% Recycled Polyester / 2% Spandex',
  '100% Organic Cotton',
  '100% Recycled Polyester',
  '88% Polychloroprene / 12% Nylon',
  '80% Cotton / 20% Polyester',
  '100% Polyester',
  '90% Nylon / 10% Spandex',
  '82% Recycled Polyester / 18% Spandex Stretch',
  '100% Nylon',
  '75% Nylon / 25% Spandex',
  'Shell: 100% Textured Woven Polyester / Lining: 100% Polyester Taffeta',
  '95% Cotton / 5% Spandex',
  '65% Cotton / 30% Polyester / 5% Spandex',
  '0.6 mm Vimini-textured PU cover / 3 mm EPDM foam laminate / 4 mm EPDM foam panel patch / Thread-wound butyl bladder / 16 panels / Trinity Technology construction',
  '1.5 mm golf-textured PU cover / 2 mm foam lining / 3 mm foam panel patch / Thread-wound butyl bladder / 20 panels / Trinity Technology construction',
  '1.2 mm Prisma-textured PU cover / 2.5 mm foam lining / 3 mm foam panel patch / Thread-wound butyl bladder / 12 panels / Trinity Technology construction',
  '1.3 mm PU cover / 2.5 mm foam lining / 3 mm foam panel patch / Thread-wound butyl bladder / 32 panels / Trinity Technology construction',
  '90% Polyester / 10% Cotton',
  '65% Polyester / 35% Cotton',
] as const

describe('fabricComposition.ru', () => {
  it('translates common fabric composition strings deterministically', () => {
    expect(translateFabricCompositionRu('100% recycled polyester')).toEqual({
      text: '100% переработанный полиэстер',
      translated: true,
    })
    expect(translateFabricPartRu('88% Nylon')).toEqual({
      text: '88% нейлон',
      translated: true,
    })
    expect(translateFabricPartRu('12% Spandex')).toEqual({
      text: '12% спандекс',
      translated: true,
    })
    expect(translateFabricPartRu('Shell: 100% Textured Woven Polyester')).toEqual({
      text: 'Верх: 100% фактурный тканый полиэстер',
      translated: true,
    })
  })

  it('translates every live garment and soccer-ball composition string', () => {
    for (const raw of LIVE_FABRIC_COMPOSITIONS) {
      const result = translateFabricCompositionRu(raw)
      expect(result.translated, raw).toBe(true)
      expect(result.text, raw).toMatch(/[А-Яа-яЁё]/)
    }
  })

  it('counts panels with the right Russian plural', () => {
    expect([12, 16, 21, 32].map(panelsRu)).toEqual([
      '12 панелей',
      '16 панелей',
      '21 панель',
      '32 панели',
    ])
  })

  it('leaves unknown fabric strings untouched with translated: false', () => {
    expect(translateFabricPartRu('100% Unmapped Exotic Fiber')).toEqual({
      text: '100% Unmapped Exotic Fiber',
      translated: false,
    })
    expect(translateFabricCompositionRu('Mystery Blend / 50% Unmapped')).toEqual({
      text: 'Mystery Blend / 50% Unmapped',
      translated: false,
    })
  })
})

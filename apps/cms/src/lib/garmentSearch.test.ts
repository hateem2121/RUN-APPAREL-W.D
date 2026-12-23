import { describe, expect, it } from 'vitest'
import { colourForSearch } from './garmentSearch'

const names = 'VELOCITY PERFORMANCE N001 n001'
const colours = [{ name: 'Wine' }, { name: 'Heather Grey' }, { name: 'Lime' }]
const pick = (query: string, free = colours) => colourForSearch(names, free, query)?.name

describe('the colour a search offers', () => {
  it('is the colour typed, alone or with the garment', () => {
    expect(pick('lime')).toBe('Lime')
    expect(pick('velocity LIME')).toBe('Lime')
    expect(pick('grey n001')).toBe('Heather Grey')
  })

  it('is the first free colour when no colour is typed', () => {
    expect(pick('')).toBe('Wine')
    expect(pick('velocity')).toBe('Wine')
    expect(pick('velocity', colours.slice(1))).toBe('Heather Grey')
  })

  it('is nothing when the typed colour is taken, or a word fits neither', () => {
    expect(pick('lime', colours.slice(0, 2))).toBeUndefined()
    expect(pick('velocity orange')).toBeUndefined()
  })

  it('finds a garment by its Russian words, with \u0451 or \u0435', () => {
    const russian = 'R-WCP r-wcp Женская укороченная стёганая куртка Верхняя одежда'
    for (const query of ['куртка', 'Стеганая', 'стёганая lime', 'верхняя одежда'])
      expect(colourForSearch(russian, colours, query), query).toBeDefined()
    expect(colourForSearch(russian, colours, 'платье')).toBeUndefined()
  })
})

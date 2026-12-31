import { COLOUR_FAMILIES, COLOUR_NAME_STYLES } from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'
import { matchesCatalogQuery } from './catalogFilter'
import { plainColourWords } from './colourSearch'
import { COLOUR_WORDS } from './garmentSearch'

const finds = (shown: string[], query: string, category = 'Teamwear & Uniforms') =>
  matchesCatalogQuery(plainColourWords(shown, category), query)

/** Live, 31 Dec 2026: "blue", "pink", "navy" and "black" each found 0 of 60 garments. */
describe('plain colour words', () => {
  it('finds a shown name by the colour it is', () => {
    expect(finds(['Ice Rink'], 'blue')).toBe(true)
    expect(finds(['Ice Rink'], 'голубая')).toBe(true)
    expect(finds(['Claret Red / Puck Black'], 'black')).toBe(true)
    expect(finds(['Claret Red / Puck Black'], 'wine')).toBe(true)
    expect(finds(['Claret Red / Puck Black'], 'чёрный')).toBe(true)
    expect(finds(['Claret Red / Puck Black'], 'blue')).toBe(false)
  })

  it('never finds clothes by the sport word in a colour’s name', () => {
    for (const [name, sport] of [
      ['Basketball', 'basketball'],
      ['Tennis Ball', 'tennis'],
      ['Cricket Ball', 'cricket'],
      ['Boxing Glove', 'boxing'],
    ] as const) {
      expect(plainColourWords([name], 'Teamwear & Uniforms')).not.toBe('')
      expect(finds([name], sport), name).toBe(false)
    }
  })

  it('reads a ball’s own plain name, and a name typed by hand', () => {
    expect(finds(['Purple / Light Blue'], 'purple', 'Sports Accessories')).toBe(true)
    expect(finds(['Blue-grey'], 'blue-grey', 'Sports Accessories')).toBe(true)
    expect(finds(['Salmon / Maroon'], 'pink', 'Sports Accessories')).toBe(true)
    expect(finds(['Sunset Red'], 'red', '')).toBe(true)
    expect(plainColourWords(['Sunset'], '')).toBe('')
    // An outerwear name on a sportswear garment, as r-xmc has.
    expect(finds(['Pine'], 'green', 'Sportswear')).toBe(true)
    expect(finds(['Lavender'], 'lavender', 'Sports Accessories')).toBe(true)
  })

  it('knows every colour of every category, and matches each English word whole', () => {
    for (const [category, names] of Object.entries(COLOUR_NAME_STYLES))
      for (const family of COLOUR_FAMILIES) {
        const words = plainColourWords([names[family]], category).split(' ')
        expect(words.length, `${category}: ${family}`).toBeGreaterThan(4)
        for (const word of words.filter((each) => /^[a-z]+$/.test(each)))
          expect(
            COLOUR_WORDS.has(word) ||
              ['optic', 'forest', 'bottle', 'powder', 'royal'].includes(word),
            `"${word}" is not in COLOUR_WORDS, so it would match inside other words`,
          ).toBe(true)
      }
  })
})

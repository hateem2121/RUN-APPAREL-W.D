import { describe, expect, it } from 'vitest'
import { DRAWINGS } from '../components/site/GuideDiagrams'
import { DIAGRAM_WORDS, diagramText, MAX_LINE } from './guideDiagrams'
import { DIAGRAM_WORDS_RU } from './guideDiagrams.ru'
import type { GuideDiagram } from './guides'

/**
 * The diagrams' words (`guideDiagrams.ts`): both languages say the same panels, the Russian has no
 * English left in it, every line fits its panel, and every panel has a drawing.
 */

const DIAGRAMS = Object.keys(DIAGRAM_WORDS) as GuideDiagram[]

/**
 * The Latin words a Russian diagram may keep: the standards' names and codes, and the two print
 * methods the Russian guide itself names in Latin letters («DTF (печать на плёнку)»).
 */
const CODES = new Set(['ISO', 'ASTM', 'SS', 'LS', 'BS', 'FS', 'OS', 'EF', 'DTF', 'DTG'])
const englishLeft = (line: string) =>
  (line.match(/[A-Za-z]+/g) ?? []).filter((word) => !CODES.has(word))

describe('the guide diagrams’ words (owner, 2026-12-10)', () => {
  it('names the same panels, with the same keys and codes, in both languages', () => {
    for (const diagram of DIAGRAMS) {
      const en = DIAGRAM_WORDS[diagram].panels
      const ru = DIAGRAM_WORDS_RU[diagram].panels
      expect(
        ru.map(({ key, tag }) => [key, tag]),
        diagram,
      ).toEqual(en.map(({ key, tag }) => [key, tag]))
      // The caption's figures (classes, standards) are the same figures.
      const figures = (text: string) => (text.match(/\d+/g) ?? []).sort()
      expect(figures(DIAGRAM_WORDS_RU[diagram].caption), diagram).toEqual(
        figures(DIAGRAM_WORDS[diagram].caption),
      )
    }
  })

  it('leaves no English word on a Russian diagram, codes aside', () => {
    for (const diagram of DIAGRAMS) {
      for (const line of diagramText(diagram, 'ru')) {
        if (DIAGRAM_WORDS_RU[diagram].panels.some((panel) => panel.tag === line)) continue
        expect(line, `${diagram}: «${line}»`).toMatch(/[А-яЁё]/)
        expect(englishLeft(line), `${diagram}: «${line}»`).toEqual([])
      }
    }
  })

  it('fits every line in its panel: at most two lines of at most MAX_LINE characters', () => {
    for (const words of [DIAGRAM_WORDS, DIAGRAM_WORDS_RU]) {
      for (const diagram of DIAGRAMS) {
        for (const panel of words[diagram].panels) {
          expect(panel.heading.length, `${diagram} ${panel.key}`).toBeLessThanOrEqual(2)
          expect(panel.note.length, `${diagram} ${panel.key}`).toBeLessThanOrEqual(2)
          for (const line of [panel.tag ?? '', ...panel.heading, ...panel.note])
            expect([...line].length, `${diagram} ${panel.key}: "${line}"`).toBeLessThanOrEqual(
              MAX_LINE,
            )
        }
      }
    }
  })

  it('draws every panel it names, and names every drawing', () => {
    for (const diagram of DIAGRAMS) {
      expect(Object.keys(DRAWINGS[diagram]).sort(), diagram).toEqual(
        DIAGRAM_WORDS[diagram].panels.map((panel) => panel.key).sort(),
      )
    }
  })

  it('uses American spelling in English', () => {
    const english = DIAGRAMS.flatMap((diagram) => diagramText(diagram)).join(' ')
    expect(english).not.toMatch(/colour|fibre|centre|grey/i)
  })
})

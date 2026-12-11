import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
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
/**
 * The AQL plan's letters n and c, which the Russian guide writes in Latin («n — сколько изделий
 * проверяют»). Allowed only on that diagram and only as a word of their own, so a Latin "c" typed
 * inside a Russian word («cтежок») still fails, there and everywhere else.
 */
const PLAN_LETTERS = /(^|[\s(])[nc](?=[\s,:.;)]|$)/g
const englishLeft = (line: string, diagram?: GuideDiagram) =>
  (
    (diagram === 'aql-decision' ? line.replace(PLAN_LETTERS, '$1') : line).match(/[A-Za-z]+/g) ?? []
  ).filter((word) => !CODES.has(word))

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
        expect(englishLeft(line, diagram), `${diagram}: «${line}»`).toEqual([])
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

/** A drawing's markup, as the page draws it. */
const markup = (diagram: GuideDiagram, key: string) => {
  const draw = DRAWINGS[diagram][key]
  if (!draw) throw new Error(`${diagram} ${key} has no drawing`)
  return renderToStaticMarkup(draw() as ReactElement)
}
const count = (html: string, className: string) =>
  html.match(new RegExp(`class="${className}"`, 'g'))?.length ?? 0

/*
 * The stitch panels against their sources (10 Dec 2026, the owner's "recheck all the diagrams"): each
 * class is drawn by one common type, and the drawing holds exactly that type's threads, one path per
 * thread, needle threads apart from the others. Counts: ISO 4915, clause 6 (101: "one needle
 * thread"), clause 3.2 (class 200: "a single thread"), and Coats, "Basic Stitch Types" (301: needle
 * and bobbin; 401: needle and looper; 504: "one needle thread and two looper threads"; 602: two needle
 * threads, a looper thread and a top cover thread), all read 10 Dec 2026.
 */
describe('each stitch class draws its type’s threads (owner, 2026-12-10)', () => {
  const TYPES = {
    '100': { type: '101', needle: 1, other: 0 },
    '200': { type: '', needle: 1, other: 0 },
    '300': { type: '301', needle: 1, other: 1 },
    '400': { type: '401', needle: 1, other: 1 },
    '500': { type: '504', needle: 1, other: 2 },
    '600': { type: '602', needle: 2, other: 2 },
  } as const

  for (const [key, { type, needle, other }] of Object.entries(TYPES)) {
    it(`${key}: ${type || 'a hand stitch'} has ${needle} needle and ${other} other threads, joining two plies`, () => {
      const html = markup('stitch-classes', key)
      expect(count(html, 'gd__needle'), `${key} needle threads`).toBe(needle)
      expect(count(html, 'gd__other'), `${key} other threads`).toBe(other)
      // Every class joins two plies, so a lockstitch can lock between them (GOST 12807-2003, Table 1).
      expect(count(html, 'gd__fabric'), `${key} plies`).toBe(2)
    })
  }

  it('names the drawn type first in each note, in both languages, and it belongs to its class', () => {
    for (const words of [DIAGRAM_WORDS, DIAGRAM_WORDS_RU]) {
      for (const panel of words['stitch-classes'].panels) {
        const { type } = TYPES[panel.key as keyof typeof TYPES]
        const named = panel.note[0]?.match(/^(\d{3}):/)?.[1] ?? ''
        expect(named, `${panel.key}: «${panel.note[0]}»`).toBe(type)
        if (type) expect(type[0], panel.key).toBe(panel.key[0])
      }
    }
  })
})

/** The straight runs of a ply path (`M`, `H`, `V`, `A` and `L`, absolute), as [y, from x, to x]. */
function plyRuns(d: string): [number, number, number][] {
  const runs: [number, number, number][] = []
  const tokens = d.match(/[MHVAL]|-?\d+(?:\.\d+)?/g) ?? []
  let x = 0
  let y = 0
  for (let i = 0; i < tokens.length; ) {
    const command = tokens[i++]
    const next = () => Number(tokens[i++])
    if (command === 'M' || command === 'L') {
      x = next()
      y = next()
    } else if (command === 'H') {
      const to = next()
      runs.push([y, Math.min(x, to), Math.max(x, to)])
      x = to
    } else if (command === 'V') y = next()
    else if (command === 'A') {
      i += 5
      x = next()
      y = next()
    }
  }
  return runs
}

/*
 * The seam panels' needle lines (ISO 4916:1991, 6.5.1: "the line is shown passing through each side
 * of the material"): each line crosses the layers under it and stands out above and below them, and
 * each class's line crosses as many layers as its seam sews there (1.01.01 and 4.01.01 as ISO 4916
 * draws them in 6.8; the others where the guide's own example for the class sews).
 */
describe('each seam class marks where its needle passes through (owner, 2026-12-10)', () => {
  const LAYERS: Readonly<Record<string, readonly number[]>> = {
    '1': [2], // both plies, a set distance from the edges
    '2': [2], // through the overlap
    '3': [3], // the binding, the ply and the binding again
    '4': [1, 1], // one line in each ply, beside the meeting edges
    '5': [1],
    '6': [2], // a hem: the ply and its turned-under edge
    '7': [2, 2], // the piece and the ply, near each of the piece's edges
    '8': [2, 2], // the top and the fold, near each folded edge
  }

  for (const [key, expected] of Object.entries(LAYERS)) {
    it(`class ${key}: ${expected.length} needle line(s), through ${expected.join(' and ')} layer(s)`, () => {
      const html = markup('seam-classes', key)
      const runs = [...html.matchAll(/class="gd__ply" d="([^"]+)"/g)].flatMap((m) =>
        plyRuns(m[1] ?? ''),
      )
      const lines = [...html.matchAll(/class="gd__pass" d="M([\d.]+) ([\d.]+) V([\d.]+)"/g)].map(
        ([, x, top, bottom]) => [Number(x), Number(top), Number(bottom)] as const,
      )
      expect(
        lines.map(([x, top, bottom]) => {
          const crossed = runs.filter(
            ([y, from, to]) => from < x && x < to && top < y && y < bottom,
          )
          const ys = crossed.map(([y]) => y)
          // Standing out on both sides: at least 6 units past the outer layers (a ply is 4 thick).
          if (ys.length && (top > Math.min(...ys) - 6 || bottom < Math.max(...ys) + 6)) return -1
          return crossed.length
        }),
        `class ${key}`,
      ).toEqual(expected)
    })
  }
})

/** The `d` of every path of this class in a drawing, in order. */
const paths = (html: string, className: string) =>
  [...html.matchAll(new RegExp(`class="${className}" d="([^"]+)"`, 'g'))].map((m) => m[1] ?? '')

/*
 * The AQL guide's single sampling plan (owner, 11 Dec 2026), against NIST/SEMATECH e-Handbook 6.2.3:
 * "the lot is rejected if there are more than c defectives in the sample; otherwise the lot is
 * accepted". Every panel draws the same lot and the same sample; the defectives found are in the
 * sample; the c panel's count is c; and each verdict follows the rule from the counts drawn.
 */
describe('the AQL diagram draws one plan deciding one lot (owner, 2026-12-11)', () => {
  const KEYS = ['n', 'c', 'accept', 'reject'] as const
  /** What one panel draws: its garments, its sample, its defectives and its verdict marks. */
  const at = (key: (typeof KEYS)[number]) => {
    const html = markup('aql-decision', key)
    return {
      lot: paths(html, 'gd__piece'),
      sample: paths(html, 'gd__sampled'),
      defective: paths(html, 'gd__defective'),
      flaws: count(html, 'gd__flaw'),
      frames: count(html, 'gd__lot'),
      accepted: count(html, 'gd__accepted'),
      rejected: count(html, 'gd__rejected'),
    }
  }

  it('draws the same lot and the same sample in every panel, the sample a part of the lot', () => {
    const { lot, sample } = at('n')
    expect(lot.length).toBeGreaterThan(sample.length)
    expect(new Set(lot).size).toBe(lot.length)
    for (const key of KEYS) {
      expect(at(key).frames, key).toBe(1)
      expect(at(key).lot, key).toEqual(lot)
      expect(at(key).sample, key).toEqual(sample)
    }
    for (const piece of sample) expect(lot).toContain(piece)
  })

  it('finds defectives only in the sample, each with its cross', () => {
    for (const key of KEYS) {
      const { sample, defective, flaws } = at(key)
      for (const piece of defective) expect(sample, key).toContain(piece)
      expect(flaws, key).toBe(defective.length)
    }
    expect(at('n').defective).toHaveLength(0)
    expect(at('c').defective.length).toBeGreaterThan(0)
  })

  it('accepts with c or fewer defectives and rejects with more than c, the whole lot', () => {
    const c = at('c').defective.length
    for (const key of KEYS) {
      const { defective, accepted, rejected } = at(key)
      if (key === 'n' || key === 'c') {
        expect([accepted, rejected], key).toEqual([0, 0])
        continue
      }
      // The frame round the whole lot, a ring and a tick or a cross: three marks, one verdict.
      const verdict = defective.length > c ? 'rejected' : 'accepted'
      expect(verdict, key).toBe(key === 'accept' ? 'accepted' : 'rejected')
      expect(verdict === 'accepted' ? [accepted, rejected] : [rejected, accepted], key).toEqual([
        3, 0,
      ])
    }
  })

  it('prints no figure, in either language: n and c stay letters', () => {
    for (const locale of ['en', 'ru'] as const)
      for (const line of diagramText('aql-decision', locale))
        expect(line, `${locale}: «${line}»`).not.toMatch(/\d/)
  })
})

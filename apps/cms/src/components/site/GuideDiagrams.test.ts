import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { diagramWords } from '../../lib/guideDiagrams'
import { type GuideDiagram, guideAt } from '../../lib/guides'
import { guideAtRu } from '../../lib/i18n/ruNames'
import type { Locale } from '../../lib/locale'
import { GuidePage } from './GuidePage'

/**
 * The guides' diagrams as a visitor's browser and screen reader get them (owner, 10 Dec 2026), read
 * from the whole guide page's HTML in both languages: each guide that should draw a diagram draws
 * every panel, each panel is an image with a name and a description that point at real text, the
 * Russian page draws Russian words, and nothing on the page shares an id. How the drawings LOOK is
 * not checked here (no browser in this suite).
 */

const PAGES: readonly (readonly [string, readonly GuideDiagram[]])[] = [
  ['/guides/garment-printing-methods', ['print-layers']],
  ['/guides/stitch-and-seam-types', ['stitch-classes', 'seam-classes']],
  ['/guides/aql-inspection', ['aql-decision']],
]

const render = (path: string, locale: Locale) =>
  renderToStaticMarkup(
    createElement(GuidePage, {
      guide: locale === 'ru' ? guideAtRu(path) : guideAt(path),
      locale,
    }),
  )

const decode = (text: string) =>
  text
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')

/** Every SVG drawn as an image, with what names it. */
function images(html: string) {
  return [...html.matchAll(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/g)]
    .map(([, attributes = '', body = '']) => ({ attributes, body }))
    .filter(({ attributes }) => /\brole="img"/.test(attributes))
}

/** The text of the element with this id, or null when there is none. */
function textOf(html: string, id: string): string | null {
  const match = html.match(new RegExp(`<(title|desc)[^>]*\\sid="${id}"[^>]*>([^<]*)</\\1>`))
  return match ? decode(match[2] ?? '') : null
}

describe('the guides draw their diagrams, named and described, in both languages', () => {
  for (const [path, diagrams] of PAGES) {
    for (const locale of ['en', 'ru'] as const) {
      it(`${locale} ${path}: one named, described image per panel`, () => {
        const html = render(path, locale)
        const panels = diagrams.flatMap((diagram) => diagramWords(diagram, locale).panels)
        const drawn = images(html)
        expect(drawn.length).toBe(panels.length)
        for (const { attributes } of drawn) {
          const labelled = attributes.match(/aria-labelledby="([^"]+)"/)?.[1] ?? ''
          const [title = '', desc = ''] = labelled.split(' ')
          expect(textOf(html, title), `${locale} ${path}: ${title}`).toBeTruthy()
          expect(textOf(html, desc), `${locale} ${path}: ${desc}`).toBeTruthy()
        }
        // Each panel's words are on the page as text, in the page's language.
        for (const panel of panels)
          for (const line of [...panel.heading, ...panel.note])
            expect(decode(html), `${locale}: ${line}`).toContain(`>${line}</text>`)
        for (const diagram of diagrams)
          expect(decode(html)).toContain(`>${diagramWords(diagram, locale).caption}</figcaption>`)
      })
    }

    it(`ru ${path}: every name and note drawn on the Russian page is Russian`, () => {
      const html = decode(render(path, 'ru'))
      const drawn = [...html.matchAll(/<text class="gd__(?:name|note)"[^>]*>([^<]*)<\/text>/g)].map(
        (match) => match[1] ?? '',
      )
      const expected = diagrams.flatMap((diagram) =>
        diagramWords(diagram, 'ru').panels.flatMap((panel) => [...panel.heading, ...panel.note]),
      )
      expect(drawn.length).toBe(expected.length)
      // The codes over each name ("ISO 1 · ASTM SS") are drawn as tags, not names, so every name and
      // note drawn on the Russian page holds a Russian word.
      for (const line of drawn) expect(line, `ru: «${line}»`).toMatch(/[А-яЁё]/)
    })

    it(`${path}: no id is used twice on the page, in either language`, () => {
      for (const locale of ['en', 'ru'] as const) {
        const ids = [...render(path, locale).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
        expect(ids.length - new Set(ids).size, locale).toBe(0)
      }
    })
  }

  it('a guide without a diagram draws none', () => {
    expect(images(render('/guides/how-a-private-label-order-works', 'en'))).toEqual([])
  })
})

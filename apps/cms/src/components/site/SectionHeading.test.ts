import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SectionHeading, wordLetters } from './SectionHeading'

const draw = (...children: Parameters<typeof createElement>[2][]) =>
  renderToStaticMarkup(createElement(SectionHeading, null, ...children))

describe('a section heading', () => {
  it('reads its words through what wraps them, so its longest is measured', () => {
    const accent = createElement('span', { className: 'serif-accent' }, 'manufacturing.')
    const html = draw(createElement(Fragment, null, 'Made for ', accent))
    expect(html).toContain(`--fit-letters:${wordLetters('manufacturing.')}`)
    expect(html).toContain('<h2 class="display display--section fit-heading">')
  })

  it('keeps the words of a no-break space together, as the line does', () => {
    // "Built to your standard." split at twice the text until the pair was measured as one (2 Jan 2027).
    expect(wordLetters('Built to your\u00a0standard.')).toBe(wordLetters('your\u00a0standard.'))
    expect(wordLetters('your\u00a0standard.')).toBeGreaterThan(wordLetters('your standard.'))
  })

  it('takes a level, a class and an address', () => {
    const html = renderToStaticMarkup(
      createElement(SectionHeading, { as: 'h3', className: 'order-step__title', id: 'x' }, 'Sew'),
    )
    expect(html).toMatch(
      /^<h3 class="display display--section fit-heading order-step__title" id="x">/,
    )
  })

  it('counts a Russian letter at its own width, not as the widest there is', () => {
    // Each counted as a W until 2 Jan 2027, so «производителем» was 18.3em wide and never grew.
    expect(wordLetters('производителем')).toBeLessThan(13)
    expect(wordLetters('производителем')).toBeGreaterThan(11)
    expect(wordLetters('ёлка')).toBe(wordLetters('елка'))
  })
})

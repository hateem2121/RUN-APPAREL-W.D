import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Block } from './GuidePage'

/** The chart as a guide page draws it: the page hands its language to the block, the block to the chart. */
const drawn = (locale: 'en' | 'ru') =>
  renderToStaticMarkup(
    createElement(Block, { block: { kind: 'chart', chart: 'buyer-questions' }, locale }),
  )

describe('the buyer-questions chart is in the page’s language', () => {
  it('in Russian on the Russian guide', () => {
    expect(drawn('ru')).toContain('Минимальная партия')
    expect(drawn('ru')).toContain('меньше 3')
    expect(drawn('ru')).not.toMatch(/Minimum order|fewer than/)
  })

  it('in English on the English guide', () => {
    expect(drawn('en')).toContain('Minimum order')
    expect(drawn('en')).not.toContain('Минимальная')
  })
})

import { describe, expect, it } from 'vitest'
import { WORDS_RU } from '../../../../viewer/src/lib/words.ru'
import { garmentColour, studioRenderAltRu } from './garmentColour'

/**
 * The website and the viewer name a garment's colour the same way on a Russian page (29 Nov 2026,
 * AI-mistake audit). Until then the website said it in English there, and nothing compared the two.
 */
describe('a garment and its colour, in the page’s language', () => {
  it('says it in Russian on a Russian page, and as before on an English one', () => {
    expect(garmentColour('KAIZEN', 'Pool Aqua', true)).toBe('KAIZEN, расцветка Pool Aqua')
    expect(garmentColour('KAIZEN', 'Pool Aqua', false)).toBe('KAIZEN in Pool Aqua')
    // NEGATIVE CONTROL: the English connector must not survive on the Russian side.
    expect(garmentColour('KAIZEN', 'Pool Aqua', true)).not.toMatch(/ in /)
  })

  it('says a ball is a ball, and its colour in small Russian words (owner, 24 Dec 2026)', () => {
    const type = 'Match and Training Soccer Ball'
    expect(garmentColour('KURA', 'Teal', false, type)).toBe('KURA soccer ball in Teal')
    expect(garmentColour('KURA', 'Сине-зелёный', true, type)).toBe(
      'Футбольный мяч KURA, расцветка «сине-зелёный»',
    )
    expect(studioRenderAltRu('KURA', 'Сине-зелёный', type)).toBe(
      'Футбольный мяч KURA, расцветка «сине-зелёный»: студийный рендер',
    )
  })

  it('uses the viewer’s own Russian words, so the two cannot drift', () => {
    expect(studioRenderAltRu('KAIZEN', 'Pool Aqua')).toBe(
      WORDS_RU.studioRenderAlt('KAIZEN', 'Pool Aqua'),
    )
    expect(WORDS_RU.dialogName('KAIZEN', 'Pool Aqua')).toContain(
      garmentColour('KAIZEN', 'Pool Aqua', true),
    )
  })
})

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LIBRARY_GUIDES_RU } from '../../lib/guideLibrary.ru'
import { type Guide, GUIDES } from '../../lib/guides'
import { GUIDES_RU } from '../../lib/guides.ru'
import { EXTERNAL_LINK_NEW_TAB_HINT } from './ExternalContactLink'
import { BOOKING_URL, WORKS_ASK, WORKS_ASK_RU } from './FactsBento'
import { FLOOR_CALL, FLOOR_HEADINGS } from './FloorCall'
import { GuidePage } from './GuidePage'

/*
 * "See it live" (owner, 2026-12-10): every guide section headed "On our floor" offers the booking
 * page as a 15-minute video call from the floor, in English and in Russian, and no other section
 * does. A guide that loses the line, or a line that lands under another heading, fails here.
 */
const render = (guide: Guide, locale: 'en' | 'ru') =>
  renderToStaticMarkup(createElement(GuidePage, { guide, cards: [], locale }))

const LINE = (locale: 'en' | 'ru') =>
  `${FLOOR_CALL[locale].lead} <a href="${BOOKING_URL}" target="_blank" rel="noopener noreferrer" data-contact-place="floor-call">${FLOOR_CALL[locale].link}<span class="visually-hidden"> ${EXTERNAL_LINK_NEW_TAB_HINT[locale]}</span></a>`

describe('the floor, offered live under "On our floor" (owner, 2026-12-10)', () => {
  const english = GUIDES.filter((guide) =>
    guide.sections.some((s) => FLOOR_HEADINGS.has(s.heading)),
  )
  const russian = [...GUIDES_RU, ...LIBRARY_GUIDES_RU].filter((guide) =>
    guide.sections.some((s) => FLOOR_HEADINGS.has(s.heading)),
  )

  it('has the guides to look at, the same count in both languages', () => {
    // Ten on 10 Dec 2026: nine in the buyer library and the ball guide.
    expect(english.length).toBe(10)
    expect(russian.length).toBe(english.length)
  })

  for (const [locale, guides] of [
    ['en', english],
    ['ru', russian],
  ] as const) {
    for (const guide of guides) {
      it(`${locale} ${guide.path}: the line appears once per "On our floor", nowhere else`, () => {
        const html = render(guide, locale)
        const floors = guide.sections.filter((s) => FLOOR_HEADINGS.has(s.heading)).length
        expect(html.split(LINE(locale)).length - 1).toBe(floors)
      })
    }
  }

  it('a guide without that heading draws no line', () => {
    const plain = GUIDES.find((guide) => !guide.sections.some((s) => FLOOR_HEADINGS.has(s.heading)))
    if (!plain) throw new Error('every guide has an "On our floor"; pick another control')
    expect(render(plain, 'en')).not.toContain('class="floor-call"')
  })

  it('the home page button names the same video call, in both languages', () => {
    expect(WORKS_ASK.call).toBe('Or book a video call from our floor')
    expect(WORKS_ASK_RU.call).toBe('Или запишитесь на видеозвонок из цеха')
  })
})

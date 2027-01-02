import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { guideAt } from '../../lib/guides'
import { guideAtRu } from '../../lib/i18n/ruNames'
import { OPENED_BALL_ID, OPENED_BALL_SECTION, openedBallWords } from '../../lib/openedBall'
import {
  OPENED_FIELD_OF_VIEW,
  OPENED_VIEW_NAMES,
  OPENED_VIEWS,
  orbitFor,
  shadowAt,
} from '../../lib/openedBallViews'
import { GuidePage, sectionIds } from './GuidePage'
import { reachesForbidden, SRC } from './staticImports.testkit'

/**
 * The ORBX ball taken apart in the soccer ball guide (owner, 2 Jan 2027). What would have to break: the
 * guide's section renamed, so the ball vanishes without an error; the layers' text missing from the
 * server's page; a figure or a claim the owner never gave; a view's still missing; the layers cut off at
 * the sides; or the 3D's code in the page's own script.
 */
const [PATH = '', SECTION = ''] = OPENED_BALL_SECTION.split('#')
const LOCALES = ['en', 'ru'] as const
const guide = (locale: 'en' | 'ru') => (locale === 'ru' ? guideAtRu(PATH) : guideAt(PATH))
const page = (locale: 'en' | 'ru') =>
  renderToStaticMarkup(createElement(GuidePage, { guide: guide(locale), locale }))

/** How wide and how high the camera sees at the ball, in meters, from the orbit it is given. */
function seen(orbit: string, aspect: number) {
  const radius = Number(/([\d.]+)m$/.exec(orbit)?.[1])
  const high = 2 * radius * Math.tan(((OPENED_FIELD_OF_VIEW / 2) * Math.PI) / 180)
  return { high, wide: high * aspect }
}

describe('the ball taken apart stands in the guide', () => {
  for (const locale of LOCALES) {
    it(`${locale}: once, after its section, with every layer as text and a still`, () => {
      expect(sectionIds(guide(locale))).toContain(SECTION)
      const html = page(locale)
      expect(html.split(`id="${OPENED_BALL_ID}"`)).toHaveLength(2)
      expect(html.indexOf(`id="${OPENED_BALL_ID}"`)).toBeGreaterThan(
        html.indexOf(`id="${SECTION}"`),
      )
      const { layers } = openedBallWords(locale)
      expect(layers).toHaveLength(7)
      for (const { name, text } of layers) {
        expect(html).toContain(name)
        expect(html).toContain(text)
      }
      expect(html).toMatch(/<img[^>]*class="opened-ball__still"[^>]*loading="lazy"/)
      expect(html).toContain('data-hero-garment="waiting"')
      expect(html).not.toContain('<model-viewer')
    })
  }

  it('stands on no other guide', () => {
    const other = guideAt('/guides/garment-printing-methods')
    const html = renderToStaticMarkup(createElement(GuidePage, { guide: other }))
    expect(html).not.toContain('opened-ball')
  })

  it('no 3D code reaches the guide before the first movement', () => {
    for (const route of ['app/(frontend)', 'app/(ru)/ru'])
      expect(reachesForbidden(join(SRC, route, PATH, 'page.tsx'))).toEqual([])
  })
})

describe('its words', () => {
  it('give no figure for the ink, the thread or the bladder, and claim nothing about shape or strength', () => {
    for (const locale of LOCALES) {
      const words = openedBallWords(locale)
      for (const index of [4, 5]) expect(JSON.stringify(words.layers[index])).not.toMatch(/\d/)
      expect(JSON.stringify(words)).not.toMatch(/\bround\b|strong|durab|кругл|прочн|CLO\b|\bAI\b/i)
    }
  })

  it('give the same sizes in both languages', () => {
    const digits = (locale: 'en' | 'ru') =>
      openedBallWords(locale).layers.map(({ size = '' }) =>
        size.replace(/[^\d,.]/g, '').replace(',', '.'),
      )
    expect(digits('ru')).toEqual(digits('en'))
  })
})

describe('its views', () => {
  it('each has both files of its still', () => {
    for (const name of OPENED_VIEW_NAMES)
      for (const width of [800, 1400])
        expect(
          existsSync(`public/opened-ball/orbx-${name}-${width}.webp`),
          `${name} ${width}`,
        ).toBe(true)
  })

  it('each fits whole in a phone’s frame, a computer’s and a phone held sideways', () => {
    for (const view of Object.values(OPENED_VIEWS))
      for (const aspect of [0.8, 1.2, 1.5, 2.2]) {
        const { wide, high } = seen(orbitFor(view, aspect), aspect)
        expect(wide).toBeGreaterThan(view.width)
        expect(high).toBeGreaterThan(view.height)
      }
    // NEGATIVE CONTROL: the closed ball's camera, which model-viewer would keep, cuts the line off.
    expect(seen(orbitFor(OPENED_VIEWS.closed, 1.2), 1.2).wide).toBeLessThan(OPENED_VIEWS.line.width)
  })

  it('the shadow is whole while the ball is closed or open on one side, and gone in the line', () => {
    const shadows = [0, OPENED_VIEWS.side.at, 5.2, OPENED_VIEWS.line.at].map(shadowAt)
    expect(shadows.map((each) => each.toFixed(2))).toEqual(['0.60', '0.60', '0.30', '0.00'])
  })
})

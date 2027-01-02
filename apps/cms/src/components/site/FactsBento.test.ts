import type { FooterHours } from '@run-apparel/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { CERTIFICATION_LINES, CERTIFICATION_PROMISE, FACTS } from '../../lib/companyFacts'
import { BOOKING_URL, FactsBento, WORKS_ASK } from './FactsBento'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

// The works' hours as production holds them (Mon–Sat 08:00–17:00 PKT).
const HOURS: FooterHours = { firstDay: 1, lastDay: 6, open: '08:00', close: '17:00' }
const html = (worksCoordinates?: string | null, hours: FooterHours | null = HOURS) =>
  renderToStaticMarkup(createElement(FactsBento, { worksCoordinates, hours }))

/**
 * №05's slab (polish X7, 2026-10-05), and the ask under it since the owner merged №05 and №06
 * (2026-10-16). Neither the suite's database nor CI's holds the works' coordinates, so no browser
 * test here ever draws the pin that production draws; this renders it from the value production
 * holds, and e2e/worksSlab.spec.ts checks where its styles put it.
 */
describe('FactsBento — where we ship | certification, then the ask', () => {
  it('pins the works where the CMS says they are as a tappable link to /inside-the-factory', () => {
    const out = html('32.41° N · 74.46° E')
    // 74.46°E is 70.68% of the way across the strip; 32.41°N is 32.93% of the way down its crop
    // (75.9375°N to 56.25°S, src/lib/worldMap.ts).
    // The rest is the same place in the map's own width, for large text (site.css, `.ship-map__name`).
    expect(out).toContain(
      'style="--pin-x:70.68%;--pin-y:32.93%;--pin-room:29.32cqi;--pin-top:12.09cqi;--pin-below:24.63cqi"',
    )
    expect(out).toMatch(/class="ship-map__name">Sialkot/)
    // Interactive link to /inside-the-factory (44x44px hit target), with accessible name.
    expect(out).toMatch(
      /<a class="ship-map__pin"[^>]*aria-label="Sialkot — inside the factory"[^>]*href="\/inside-the-factory"/,
    )
    expect(out).not.toMatch(/class="ship-map__pin"[^>]*aria-hidden="true"/)
    const ru = renderToStaticMarkup(
      createElement(FactsBento, {
        worksCoordinates: '32.41° N · 74.46° E',
        hours: HOURS,
        locale: 'ru',
      }),
    )
    expect(ru).toMatch(/<a class="ship-map__pin"[^>]*href="\/ru\/inside-the-factory"/)
  })

  it('draws the map with no pin when the coordinates are blank or unreadable, never a default', () => {
    for (const value of [undefined, null, '', '74.46, 32.41']) {
      const out = html(value)
      expect(out, `${value}`).toContain('class="ship-map__land"')
      expect(out, `${value}`).not.toContain('ship-map__pin')
      // No works, no lines: a line from nowhere would be a guess (globe.ts's rule).
      expect(out, `${value}`).not.toContain('ship-map__route')
    }
  })

  /*
   * The flat dotted map WITH route lines (owner, 28 Nov 2026). What would have to break: a line
   * missing, a city printed where a country belongs (owner, 29 Sep 2026), the drawing read out to a
   * screen reader (the line under the map says it), or the Russian page in English.
   */
  it('draws a line from the works to each destination, named by country, silent to a screen reader', () => {
    const out = html('32.41° N · 74.46° E')
    const svg = out.match(/<svg class="ship-map__routes"[^>]*>/)?.[0] ?? ''
    expect(svg).toContain('aria-hidden="true"')
    expect(svg).toContain('viewBox="0 0 256 94"')
    expect(out.match(/class="ship-map__route"/g)).toHaveLength(14)
    expect(out.match(/class="ship-map__end"/g)).toHaveLength(14)
    const names = [...out.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((m) => m[1])
    expect(names).toContain('United Kingdom')
    expect(names).toContain('Japan')
    for (const city of ['London', 'Tokyo', 'New York', 'Los Angeles', 'Sydney', 'Dubai']) {
      expect(names, city).not.toContain(city)
    }
    expect(out).toMatch(/class="ship-map__labels ship-map__labels--wide"/)
    expect(out).toMatch(/class="ship-map__labels ship-map__labels--narrow"/)
    const ru = renderToStaticMarkup(
      createElement(FactsBento, {
        worksCoordinates: '32.41° N · 74.46° E',
        hours: HOURS,
        locale: 'ru',
      }),
    )
    expect(ru).toContain('>Япония</text>')
    expect(ru).not.toContain('>Japan</text>')
  })

  it('sets every line beside the marks it names, and closes on the promise', () => {
    const out = html(null)
    expect(out.match(/class="cert__mark"/g)).toHaveLength(5)
    for (const line of CERTIFICATION_LINES) expect(out).toContain(line)
    expect(out).toContain(CERTIFICATION_PROMISE)
    // The map is decoration (its line says it), and each mark is named for a screen reader.
    expect(out).toMatch(/class="ship-map__land"[^>]*alt=""/)
    expect(out).not.toMatch(/class="cert__mark"[^>]*alt=""/)
  })

  /*
   * What would have to break: the button renamed (one action, one name: polish X20), sent
   * somewhere other than the form, the call link lost, the row moved into the slab, or a line of
   * its own that repeats the lede's "put it in writing" (the owner's rule: nothing said twice).
   */
  it('ends on one ask under the slab: the heading, the button to the form, a call, the clock', () => {
    const out = html(null)
    const ask = out.slice(out.indexOf('class="works-ask"'))
    expect(out.indexOf('class="works-ask"'), 'the ask is not after the slab').toBeGreaterThan(
      out.indexOf('class="works-slab"'),
    )
    expect(ask).toContain(`>${WORKS_ASK.heading}<`)
    expect(ask).toMatch(/class="btn btn--primary" href="\/contact#inquiry">Start a conversation</)
    expect(ask).toContain(
      `class="btn btn--ghost" href="${BOOKING_URL}" target="_blank" rel="noopener noreferrer" data-contact-place="works-ask">${WORKS_ASK.call}`,
    )
    expect(ask).toContain('class="btn btn--ghost" href="https://wa.me/923361777313?text=')
    expect(ask).toContain('data-contact-place="works-ask">WhatsApp us')
    expect(ask).toContain('<span class="visually-hidden"> (opens in a new tab)</span>')
    expect(ask).toContain(`<b>${WORKS_ASK.clock}</b>`)
    // The clock is honest before it hydrates: a placeholder, and no open or closed light.
    expect(ask).toContain('--:-- PKT')
    expect(ask).not.toMatch(/Open now|Opens 08:00/)
    expect(out).not.toMatch(/put it in writing/)
  })

  it('sets the five figures in order, the first as the feature, each as text a crawler reads', () => {
    const out = html(null)
    const figures = [
      ...out.matchAll(
        /class="(fact[^"]*)"><dt[^>]*><span class="fit-words"[^>]*><span class="count-up">([^<]+)</g,
      ),
    ]
    expect(figures.map((match) => match[2])).toEqual(FACTS.map((fact) => fact.value))
    expect(figures.map((match) => match[1])).toEqual([
      'fact fact--feature',
      ...Array(FACTS.length - 1).fill('fact'),
    ])
  })
})

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { stripUntilStable } from '../../../../../scripts/strip-until-stable.mjs'
import { describe, expect, it, vi } from 'vitest'
import { WHAT_WE_ARE, WHAT_WE_MAKE } from '../../lib/companyFacts'
import { WHAT_WE_ARE_RU, WHAT_WE_MAKE_RU } from '../../lib/companyFacts.ru'
import { heroFacts } from '../../lib/heroFacts'
import { HomeHero } from './HomeHero'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

const textOf = (markup: string) => stripUntilStable(markup, /<[^>]*>/g, '')
const firstOf = (html: string, pattern: RegExp) => pattern.exec(html)?.[1] ?? ''

/**
 * The home first screen (owner, 2026-12-17, visual audit theme I, question tool). Under the slogan
 * a plain line says what the company is, in the words every profile opens with (`WHAT_WE_ARE`);
 * the paragraph under it no longer repeats them, and starts at what we make. Four facts follow.
 * The bracket label "[ Family-run since 1889 · Start from 50 pieces per style ]" (D45) left the
 * home page that day: the facts row says both of its facts, each once (his choice).
 */
describe('the home hero, first screen', () => {
  const en = renderToStaticMarkup(createElement(HomeHero))
  const ru = renderToStaticMarkup(HomeHero({ locale: 'ru' }))
  const whatWeMakeRu = WHAT_WE_MAKE_RU.charAt(0).toUpperCase() + WHAT_WE_MAKE_RU.slice(1)
  const SAYS = {
    en: {
      plain: 'Private label sportswear manufacturer in Sialkot, Pakistan.',
      lede: 'Teamwear, activewear, casual wear, outerwear and sports accessories, made to order for the brands, teams and organizations that never look back.',
    },
    ru: {
      plain: 'Производитель спортивной одежды под брендами заказчиков в Сиалкоте, Пакистан.',
      lede: `${whatWeMakeRu} — на заказ для брендов, команд и организаций, которые идут только вперёд.`,
    },
  }

  it('the plain line is the definition every profile opens with, as a sentence', () => {
    expect(SAYS.en.plain).toBe(`${WHAT_WE_ARE.charAt(0).toUpperCase()}${WHAT_WE_ARE.slice(1)}.`)
    expect(SAYS.ru.plain).toBe(
      `${WHAT_WE_ARE_RU.charAt(0).toUpperCase()}${WHAT_WE_ARE_RU.slice(1)}.`,
    )
    expect(textOf(firstOf(en, /<p class="hero-plain">(.*?)<\/p>/s))).toBe(SAYS.en.plain)
    expect(textOf(firstOf(ru, /<p class="hero-plain">(.*?)<\/p>/s))).toBe(SAYS.ru.plain)
  })

  it('the paragraph starts at what we make, and keeps its ending', () => {
    expect(
      SAYS.en.lede.startsWith(`${WHAT_WE_MAKE.charAt(0).toUpperCase()}${WHAT_WE_MAKE.slice(1)},`),
    ).toBe(true)
    expect(textOf(firstOf(en, /<p class="site-lede">(.*?)<\/p>/s))).toBe(SAYS.en.lede)
    expect(textOf(firstOf(ru, /<p class="site-lede">(.*?)<\/p>/s))).toBe(SAYS.ru.lede)
  })

  it('draws the four facts, figure then words, in both languages', () => {
    for (const [html, locale] of [
      [en, 'en'],
      [ru, 'ru'],
    ] as const) {
      const items = [...html.matchAll(/<li class="hero-facts__item">(.*?)<\/li>/gs)].map(
        (m) => m[1] ?? '',
      )
      expect(items.map(textOf)).toEqual(heroFacts(locale).map((f) => `${f.value} ${f.label}`))
      for (const item of items) expect(item).toMatch(/^<span class="hero-facts__value">/)
    }
  })

  // The buttons before the paragraph (owner, 18 Dec 2026): after it they sat behind the cookie card.
  it('puts the order headline, plain line, facts, buttons, paragraph', () => {
    for (const html of [en, ru]) {
      const at = ['<h1', 'hero-plain', 'hero-facts', 'site-actions', 'site-lede'].map((s) =>
        html.indexOf(s),
      )
      expect(at.every((i) => i > 0)).toBe(true)
      expect([...at].sort((a, b) => a - b)).toEqual(at)
    }
  })

  it('no longer draws the bracket label, so no fact is said twice', () => {
    expect(en).not.toContain('class="label"')
    expect(ru).not.toContain('class="label"')
    expect(textOf(en)).not.toContain('Start from')
  })

  // NEGATIVE CONTROL: the hero as it read until 2026-12-17 fails the same extraction.
  it('sees the fault: the old label and the old paragraph do not pass', () => {
    const before = `<p class="label">[ Family-run since 1889 · Start from 50 pieces per style ]</p><p class="site-lede">RUN APPAREL is a ${WHAT_WE_ARE}: ${WHAT_WE_MAKE}, made to order for the brands, teams and organizations that never look back.</p>`
    expect(before).toContain('class="label"')
    expect(textOf(firstOf(before, /<p class="site-lede">(.*?)<\/p>/s))).not.toBe(SAYS.en.lede)
    expect(firstOf(before, /<p class="hero-plain">(.*?)<\/p>/s)).toBe('')
  })
})

describe('the home hero WhatsApp ghost button', () => {
  for (const [locale, expectedLabel, expectedHint] of [
    ['en', 'WhatsApp us', '(opens in a new tab)'],
    ['ru', 'Написать в WhatsApp', '(откроется в новой вкладке)'],
  ] as const) {
    it(`${locale}: renders a ghost WhatsApp button with data-contact-place="hero" and contextual prefill`, () => {
      const html = renderToStaticMarkup(HomeHero({ locale }))
      expect(html).toContain('class="btn btn--ghost" href="https://wa.me/923361777313?text=')
      expect(html).toContain('data-contact-place="hero"')
      expect(html).toContain(expectedLabel)
      expect(html).toContain(expectedHint)
      expect(html.split('btn--primary').length - 1).toBe(1)
    })
  }
})

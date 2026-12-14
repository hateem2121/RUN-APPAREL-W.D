import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { WORDS_EN } from '../src/lib/words'
import { WORDS_RU } from '../src/lib/words.ru'
import { OG_LOCALE, pageLanguage, RU_SHELL, SHELL_SELECTORS } from './pageLanguage'

const INDEX = readFileSync(join(import.meta.dirname, '..', 'index.html'), 'utf8')

describe('the Russian garment page shell (2026-11-16)', () => {
  it('reads the language from the address, and only the Russian folder is Russian', () => {
    expect(pageLanguage('/ru/products/rxps/wine')).toBe('ru')
    expect(pageLanguage('/ru/products/rxps')).toBe('ru')
    expect(pageLanguage('/products/rxps/wine')).toBe('en')
    expect(pageLanguage('/rxps/wine')).toBe('en')
    expect(pageLanguage('/rugby/wine')).toBe('en')
  })

  // An HTMLRewriter selector that matches nothing is a silent no-op: drop a tag from index.html
  // and every Russian page would quietly go back to declaring English.
  it('every tag the Russian shell rewrites is still in index.html', () => {
    expect(INDEX).toMatch(/<html lang="en">/)
    expect(INDEX).toMatch(/<title>/)
    expect(INDEX).toMatch(/<meta\s+name="description"/)
    expect(INDEX).toMatch(/<meta property="og:locale" content="en_US" \/>/)
    // The preloader's lines, inside `.preloader__inner`, including `.preloader__status`.
    expect(INDEX).toContain(
      `<div class="preloader__inner"><span class="visually-hidden">${WORDS_EN.preloader.sentence}</span><span class="label" aria-hidden="true">${WORDS_EN.preloader.label}</span>`,
    )
    expect(INDEX).toContain(
      `<span class="mono preloader__status" aria-hidden="true">${WORDS_EN.preparingEllipsis.toUpperCase()}</span>`,
    )
    expect(INDEX).toMatch(/<noscript>[\s\S]*https:\/\/wear-run\.com\/contact[\s\S]*<\/noscript>/)
    const doc = new DOMParser().parseFromString(INDEX, 'text/html')
    for (const selector of SHELL_SELECTORS) {
      expect(
        doc.querySelector(selector),
        `selector "${selector}" must match index.html`,
      ).not.toBeNull()
    }
    expect(SHELL_SELECTORS).toHaveLength(8)
  })

  // 29 Nov 2026 (AI-mistake audit): the shell's preloader stayed English on all 240 Russian
  // garment pages, because index.html typed it and nothing rewrote it. The Worker's Russian and the
  // script's Russian are one text in two files, so they are held equal here.
  it('the Russian shell says what the Russian page then draws', () => {
    expect(RU_SHELL.preloaderSentence).toBe(WORDS_RU.preloader.sentence)
    expect(RU_SHELL.preloaderLabel).toBe(WORDS_RU.preloader.label)
    expect(RU_SHELL.preloaderStatus).toBe(WORDS_RU.preparingEllipsis)
  })

  it('says en_US for English, as index.html does, and ru_RU for Russian', () => {
    expect(INDEX).toContain(`content="${OG_LOCALE.en}"`)
    expect(OG_LOCALE.ru).toBe('ru_RU')
  })

  it('the Russian floor words are Russian and noscript links to the Russian contact page', () => {
    expect(RU_SHELL.title).toMatch(/[Ѐ-ӿ]/)
    expect(RU_SHELL.description).toMatch(/[Ѐ-ӿ]/)
    expect(RU_SHELL.preloaderSentence).toMatch(/[Ѐ-ӿ]/)
    expect(RU_SHELL.preloaderLabel).toMatch(/[Ѐ-ӿ]/)
    expect(RU_SHELL.preloaderStatus).toMatch(/[Ѐ-ӿ]/)
    expect(RU_SHELL.noscriptText).toMatch(/[Ѐ-ӿ]/)
    expect(RU_SHELL.noscriptContactUrl).toBe('https://wear-run.com/ru/contact')
  })
})

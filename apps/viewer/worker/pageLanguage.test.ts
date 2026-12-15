import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WORDS_EN } from '../src/lib/words'
import { WORDS_RU } from '../src/lib/words.ru'
import {
  applyRussianShellBody,
  OG_LOCALE,
  pageLanguage,
  RU_SHELL,
  russianAssetPreloads,
  SHELL_SELECTORS,
  withPageLanguage,
} from './pageLanguage'
import { RUSSIAN_ASSETS } from './russianAssets'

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
    expect(INDEX).toMatch(/<meta property="og:title"/)
    expect(INDEX).toMatch(/<meta[\s\S]*?property="og:description"/)
    expect(INDEX).toMatch(/<meta[\s\S]*?property="og:image:alt"/)
    expect(INDEX).toMatch(/<meta name="twitter:title"/)
    expect(INDEX).toMatch(/<meta[\s\S]*?name="twitter:description"/)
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
    expect(SHELL_SELECTORS).toHaveLength(13)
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
    expect(RU_SHELL.ogImageAlt).toMatch(/[Ѐ-ӿ]/)
    expect(RU_SHELL.preloaderSentence).toMatch(/[Ѐ-ӿ]/)
    expect(RU_SHELL.preloaderLabel).toMatch(/[Ѐ-ӿ]/)
    expect(RU_SHELL.preloaderStatus).toMatch(/[Ѐ-ӿ]/)
    expect(RU_SHELL.noscriptText).toMatch(/[Ѐ-ӿ]/)
    expect(RU_SHELL.noscriptContactUrl).toBe('https://wear-run.com/ru/contact')
  })

  it('builds modulepreload and style preload tags from the generated Russian asset manifest', () => {
    expect(RUSSIAN_ASSETS.js).toMatch(/^\/assets\/ru-[^/]+\.js$/)
    expect(RUSSIAN_ASSETS.css).toMatch(/^\/assets\/ru-[^/]+\.css$/)
    const markup = russianAssetPreloads()
    expect(markup).toContain(`<link rel="modulepreload" crossorigin href="${RUSSIAN_ASSETS.js}" />`)
    expect(markup).toContain(
      `<link rel="preload" as="style" crossorigin href="${RUSSIAN_ASSETS.css}" />`,
    )
  })
})

describe('withPageLanguage single-pass HTMLRewriter', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function installRecorder() {
    const instances: Array<{ selectors: string[]; headAppends: string[] }> = []
    class RecordingHTMLRewriter {
      private record: { selectors: string[]; headAppends: string[] }
      constructor() {
        this.record = { selectors: [], headAppends: [] }
        instances.push(this.record)
      }
      on(selector: string, handler: { element?: (el: unknown) => void }) {
        this.record.selectors.push(selector)
        if (selector === 'head' && handler.element) {
          handler.element({
            append: (content: string) => {
              this.record.headAppends.push(content)
            },
          })
        }
        return this
      }
      transform(response: Response): Response {
        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers,
        })
      }
    }
    vi.stubGlobal('HTMLRewriter', RecordingHTMLRewriter)
    return instances
  }

  it('rewrites all 13 shell selectors and appends Russian preloads + extra head markup in one pass', () => {
    const instances = installRecorder()
    const html = new Response('<html><head></head></html>', {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    })

    withPageLanguage(html, 'ru', '<script id="viewer-payload" data-for="person">{}</script>')

    expect(instances).toHaveLength(1)
    for (const selector of SHELL_SELECTORS) {
      expect(instances[0]?.selectors).toContain(selector)
    }
    expect(instances[0]?.selectors).toContain('head')
    const appended = instances[0]?.headAppends.join('') ?? ''
    expect(appended).toContain(RUSSIAN_ASSETS.js)
    expect(appended).toContain(RUSSIAN_ASSETS.css)
    expect(appended).toContain('id="viewer-payload"')
  })

  it('applyRussianShellBody registers only the four body-level selectors on an existing rewriter', () => {
    const instances = installRecorder()
    const rewriter = new HTMLRewriter()

    applyRussianShellBody(rewriter)

    expect(instances).toHaveLength(1)
    expect(instances[0]?.selectors).toEqual([
      '.preloader__inner > .visually-hidden',
      '.preloader__inner > .label',
      '.preloader__status',
      'noscript',
    ])
  })

  it('leaves English HTML without extra markup and non-HTML responses untouched without constructing HTMLRewriter', () => {
    const instances = installRecorder()
    const html = new Response('<html><head></head></html>', {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    })
    const json = new Response('{}', {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
    const notModified = new Response(null, {
      status: 304,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    })

    expect(withPageLanguage(html, 'en')).toBe(html)
    expect(withPageLanguage(json, 'ru')).toBe(json)
    expect(withPageLanguage(notModified, 'ru')).toBe(notModified)
    expect(instances).toHaveLength(0)
  })
})

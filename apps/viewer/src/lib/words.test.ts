import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
  categoryName,
  chrome,
  footerLine,
  garmentTwinPath,
  garmentTypeName,
  pageLocale,
  productLineLabel,
  registerRussian,
  russian,
  sitePath,
} from './locale'
import { RU_PACK } from './ru'
import { WORDS_EN, words } from './words'
import { WORDS_RU } from './words.ru'

const WORDS = { en: WORDS_EN, ru: WORDS_RU } as const

beforeAll(() => registerRussian(RU_PACK))

const CYRILLIC = /[Ѐ-ӿ]/

/** A garment's and a colour's names are CMS text and pass through untranslated: take them out. */
const own = (line: string) => line.replaceAll('X-MILO', '').replaceAll('Claret Red', '').trim()

/** Every string a value can produce: plain, a tuple, a function (called with samples), an object. */
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (typeof value === 'function')
    return strings((value as (...a: unknown[]) => unknown)('X-MILO', 'Claret Red'))
  if (Array.isArray(value)) return value.flatMap(strings)
  if (value && typeof value === 'object') return Object.values(value).flatMap(strings)
  return []
}

afterEach(() => window.history.replaceState({}, '', '/'))

describe('the garment page words in two languages (2026-11-16)', () => {
  it('Russian has every key English has, and nothing else', () => {
    expect(Object.keys(WORDS.ru).sort()).toEqual(Object.keys(WORDS.en).sort())
  })

  it('every Russian line that a visitor reads is Russian', () => {
    // Shared with English on purpose: the HD label's second word starts with a space, and a
    // label whose second half is empty in Russian ("ЭКРАН" alone) has nothing to read.
    const latinOnly = new Set(['', ' ', 'HD'])
    for (const [key, value] of Object.entries(WORDS.ru)) {
      for (const line of strings(value)) {
        if (latinOnly.has(own(line))) continue
        expect(line, `WORDS.ru.${key}`).toMatch(CYRILLIC)
      }
    }
  })

  it('no English line slipped into the Russian list', () => {
    for (const [key, value] of Object.entries(WORDS.ru)) {
      const ru = strings(value)
      const en = strings(WORDS.en[key as keyof typeof WORDS.en])
      for (const line of ru) {
        if (own(line) === '') continue
        expect(en, `WORDS.ru.${key} is the English text`).not.toContain(line)
      }
    }
  })
})

describe('the page language follows the address', () => {
  it('an English garment page speaks English, a /ru one Russian', () => {
    window.history.replaceState({}, '', '/products/rxps/wine')
    expect(pageLocale()).toBe('en')
    expect(words()).toBe(WORDS.en)
    expect(sitePath('/contact')).toBe('/contact')
    expect(categoryName('Sportswear')).toBe('Sportswear')

    window.history.replaceState({}, '', '/ru/products/rxps/wine')
    expect(pageLocale()).toBe('ru')
    expect(words()).toBe(WORDS.ru)
    expect(sitePath('/contact')).toBe('/ru/contact')
    expect(sitePath('/')).toBe('/ru')
    expect(categoryName('Sportswear')).toBe('Спортивная одежда')
    expect(chrome().lang).toBe('ru')
    expect(chrome().navLinks.every((link) => link.href.startsWith('/ru/'))).toBe(true)
    expect(garmentTypeName('Soccer Jersey')).toBe('Футбольное джерси')
  })

  it('an English page never uses the Russian pack, even when one is registered', () => {
    window.history.replaceState({}, '', '/products/rxps/wine')
    expect(russian()).toBeNull()
    expect(garmentTypeName('Soccer Jersey')).toBe('Soccer Jersey')
    expect(chrome().lang).toBe('en')
  })

  it('a Russian page whose chunk never arrived draws in English rather than not at all', () => {
    registerRussian(null)
    window.history.replaceState({}, '', '/ru/products/rxps/wine')
    expect(words()).toBe(WORDS.en)
    expect(chrome().lang).toBe('en')
    registerRussian(RU_PACK)
  })

  it('a CMS footer line is translated only when its exact English is known', () => {
    window.history.replaceState({}, '', '/ru/products/rxps/wine')
    expect(footerLine('Reply within 24 hours')).toBe('Ответим в течение 24 часов')
    expect(footerLine('A line the owner typed today')).toBe('A line the owner typed today')
    window.history.replaceState({}, '', '/products/rxps/wine')
    expect(footerLine('Reply within 24 hours')).toBe('Reply within 24 hours')
  })
})

describe('the same garment in the other language', () => {
  it('swaps the folder and keeps the garment and colour', () => {
    expect(garmentTwinPath('/products/rxps/wine')).toBe('/ru/products/rxps/wine')
    expect(garmentTwinPath('/ru/products/rxps/wine')).toBe('/products/rxps/wine')
    // The old viewer host's bare address has no folder: its Russian twin is the website's.
    expect(garmentTwinPath('/rxps/wine')).toBe('/ru/products/rxps/wine')
  })

  it('names the soccer-ball page in Russian on a Russian page only', () => {
    window.history.replaceState({}, '', '/ru/products/kaizen/white')
    expect(productLineLabel('/custom-soccer-ball-manufacturer', 'Custom soccer balls')).toBe(
      'Футбольные мячи на заказ',
    )
    window.history.replaceState({}, '', '/products/kaizen/white')
    expect(productLineLabel('/custom-soccer-ball-manufacturer', 'Custom soccer balls')).toBe(
      'Custom soccer balls',
    )
  })
})

/**
 * WCAG 2.2 SC 2.5.3 Label in Name (W3C Understanding page, read 2026-11-28): a control's spoken name
 * contains the words it shows, best at its start; case and most punctuation do not count. The
 * Russian HD button showed "HD РЕНДЕР" and was named "HD-изображение, …" (audit 2026-11-28, axe
 * `label-content-name-mismatch` on 47 Russian pages), so a voice user saying what they saw got
 * nothing. Each language's label is checked against its own name, case and spacing folded.
 */
describe('a control is named with the words it shows (WCAG 2.5.3)', () => {
  const fold = (text: string) => text.toLowerCase().replaceAll(' ', ' ').replace(/\s+/g, ' ')
  for (const [language, w] of Object.entries(WORDS)) {
    it(`${language}: HD, full screen and view in 3D start their names with their labels`, () => {
      const pairs: [string, string][] = [
        [`HD${w.hdLabelMore}`, w.hdImageName('X-MILO', 'Claret Red')],
        [w.fullLabel.join(''), w.fullScreenName('X-MILO', 'Claret Red')],
        [`${w.viewIn3dLabel}3D`, w.viewIn3d],
      ]
      for (const [label, name] of pairs) expect(fold(name).startsWith(fold(label)), name).toBe(true)
    })

    // Character for character, case aside: a no-break space against a plain one reads as a
    // difference to a strict name check (Loop, 2 Jan 2027), and `fold` above cannot see it.
    it(`${language}: "view in 3D" shows the very words of its name`, () => {
      expect(`${w.viewIn3dLabel}3D`.toLowerCase()).toBe(w.viewIn3d.toLowerCase())
    })
  }
})

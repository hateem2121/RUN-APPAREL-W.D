import { describe, expect, it } from 'vitest'
import { LIBRARY_GUIDES_RU } from './guideLibrary.ru'
import { GUIDES } from './guides'
import { GUIDES_RU } from './guides.ru'
import {
  TEMPLATE_FORM_WORDS,
  templateFieldError,
  templateFormWords,
  templateNotice,
} from './templateDownload'
import { TEMPLATE_FORM_WORDS_RU } from './templateDownload.ru'

/*
 * The template form on the Russian guide (Russian section, 2026-11-15; the language audit found it
 * entirely in English there). What would have to break: a Russian page showing an English word or
 * error, a word with no Russian twin, or the English words changing.
 */
const MISSING = { valid: false, valueMissing: true, typeMismatch: false }
const BAD_EMAIL = { valid: false, valueMissing: false, typeMismatch: true }

describe('the tech pack template form in Russian', () => {
  it('has a Russian word for every English one, and only Russian', () => {
    const shape = (words: object): unknown =>
      Object.fromEntries(
        Object.entries(words).map(([k, v]) => [k, typeof v === 'object' ? shape(v) : typeof v]),
      )
    expect(shape(TEMPLATE_FORM_WORDS_RU)).toEqual(shape(TEMPLATE_FORM_WORDS))
    const flat = (v: unknown): string[] =>
      typeof v === 'string' ? [v] : Object.values(v as object).flatMap(flat)
    for (const word of flat(TEMPLATE_FORM_WORDS_RU).filter((w) => w !== '*'))
      expect(word, word).toMatch(/[А-яЁё]/)
  })

  it('says each field error and each refusal in Russian, and English as before', () => {
    for (const field of ['name', 'email', 'company', 'country'])
      expect(templateFieldError(field, MISSING, 'ru'), field).toMatch(/[А-яЁё]/)
    expect(templateFieldError('email', BAD_EMAIL, 'ru')).toBe(
      'Укажите адрес в виде name@company.com.',
    )
    expect(templateFieldError('name', MISSING)).toBe('Enter your name.')
    for (const error of ['too-many', 'storage', 'invalid', 'anything-else'])
      expect(templateNotice({ error }, 'ru')?.text, error).toMatch(/[А-яЁё]/)
    expect(templateNotice({ error: 'too-many' })?.text).toBe(
      'That is several requests in a short time. Please wait a few minutes and try again.',
    )
    expect(templateNotice({}, 'ru')).toBeNull()
  })

  // A request the owner decides (11 Dec 2026): `?sent=1` thanks them, in their language, and only
  // that exact value does; a refusal's code still wins over it.
  it('thanks a received request, in English or Russian, and only for sent=1', () => {
    expect(templateNotice({ sent: '1' })).toEqual({
      kind: 'ok',
      text: 'Thank you. We review each request and email the template if we can share it.',
    })
    expect(templateNotice({ sent: '1' }, 'ru')).toEqual({
      kind: 'ok',
      text: TEMPLATE_FORM_WORDS_RU.sent,
    })
    expect(templateNotice({ sent: 'yes' })).toBeNull()
    expect(templateNotice({ sent: '1', error: 'storage' })?.kind).toBe('bad')
  })

  it('never writes the word "optional" in the form copy (owner rule Q17)', () => {
    for (const phrase of templateFormWords()) {
      expect(phrase.toLowerCase(), phrase).not.toContain('optional')
    }
  })

  it('explains manual team review before every template download form in English and Russian', () => {
    const enGuidesWithDownload = GUIDES.filter((guide) =>
      guide.sections.some((section) => section.blocks.some((block) => block.kind === 'download')),
    )
    expect(enGuidesWithDownload).toHaveLength(4)

    const allRuGuides = [...GUIDES_RU, ...LIBRARY_GUIDES_RU]
    for (const guide of enGuidesWithDownload) {
      const section = guide.sections.find((s) => s.blocks.some((b) => b.kind === 'download'))
      const textBefore = section?.blocks
        .slice(
          0,
          section.blocks.findIndex((b) => b.kind === 'download'),
        )
        .filter((b): b is { kind: 'text'; text: string } => b.kind === 'text')
        .map((b) => b.text)
        .join(' ')
      expect(textBefore, guide.path).toContain(
        'Each request is read by our team, and if it is approved, the template comes by email.',
      )

      const ruGuide = allRuGuides.find((candidate) => candidate.path === guide.path)
      expect(ruGuide, `ru${guide.path}`).toBeDefined()
      const ruSection = ruGuide?.sections.find((s) => s.blocks.some((b) => b.kind === 'download'))
      const ruTextBefore = ruSection?.blocks
        .slice(
          0,
          ruSection.blocks.findIndex((b) => b.kind === 'download'),
        )
        .filter((b): b is { kind: 'text'; text: string } => b.kind === 'text')
        .map((b) => b.text)
        .join(' ')
      expect(ruTextBefore, `ru${guide.path}`).toContain(
        'Каждый запрос читает наша команда, и если он одобрен, шаблон приходит по почте.',
      )
    }
  })
})

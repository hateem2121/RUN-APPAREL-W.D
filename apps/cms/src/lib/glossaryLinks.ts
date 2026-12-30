import type { GuideLink, GuideSection } from './guides'
import type { Locale } from './locale'

/**
 * The trade words a guide links to the glossary, the first time each is used in its paragraphs and
 * lists (owner, 25 Dec 2026: only 4 of 73 terms were linked from anywhere). The page's own words, now
 * links; no word is added.
 *
 * ⚠️ ONE MEANING ONLY. "Grading" is sizing here; the dyeing and testing guides grade a COLOUR CHANGE,
 * and a Russian guide speaks of «градации тиража», steps of an order. And never a GSM after its number:
 * `keepUnits` holds "240 GSM" on one line, and a link would let it break.
 */
const WORDS: Readonly<Record<Locale, readonly (readonly [id: string, word: RegExp])[]>> = {
  en: [
    ['gsm', /(?<!\d )\bGSM\b/],
    ['tech-pack', /\b[Tt]ech packs?\b/],
    ['grading', /\b[Gg]rading\b(?! color)/],
    ['moq', /\bMOQ\b/],
    ['incoterms', /\bIncoterms\b/],
  ],
  ru: [
    ['gsm', /(?<!\d[ \u00a0])(?:GSM|г\/м²)/],
    ['tech-pack', /[Тт]ехпакет[а-я]*|(?<![А-Яа-яё])ТЗ(?![А-Яа-яё])/],
    ['grading', /[Гг]радаци[а-я]+(?! тиража)/],
    ['moq', /MOQ/],
    ['incoterms', /Инкотермс|Incoterms/],
  ],
}

/** The word's place in `text`, unless an earlier copy or one of `links` is drawn over it. */
function freeWord(text: string, word: RegExp, links: readonly GuideLink[]): string | null {
  const found = word.exec(text)
  if (!found || text.indexOf(found[0]) !== found.index) return null
  const end = found.index + found[0].length
  const taken = links.some(({ phrase }) => {
    const at = text.indexOf(phrase)
    return at >= 0 && at < end && at + phrase.length > found.index
  })
  return taken ? null : found[0]
}

export function withGlossaryLinks(
  sections: readonly GuideSection[],
  locale: Locale,
): readonly GuideSection[] {
  const linked = new Set(
    sections.flatMap(({ blocks }) =>
      blocks.flatMap((block) => ('links' in block ? (block.links ?? []) : []).map((l) => l.href)),
    ),
  )
  const waiting = new Map(WORDS[locale].filter(([id]) => !linked.has(`/glossary#${id}`)))
  return sections.map((section) => ({
    ...section,
    blocks: section.blocks.map((block) => {
      if (block.kind !== 'text' && block.kind !== 'list') return block
      const links = [...(block.links ?? [])]
      for (const text of block.kind === 'text' ? [block.text] : block.items)
        for (const [id, word] of waiting) {
          const phrase = freeWord(text, word, links)
          if (!phrase) continue
          links.push({ phrase, href: `/glossary#${id}` })
          waiting.delete(id)
        }
      return { ...block, links }
    }),
  }))
}

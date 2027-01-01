import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { GLOSSARY_CATEGORIES, GLOSSARY_TERMS } from '../../lib/glossary'
import { ALL_MATERIALS } from '../../lib/materials'
import { GlossaryPage } from './GlossaryPage'

/**
 * The glossary's pictures and its links (D75, 31 Dec 2026: 73 terms and no picture, 129 links of which 68
 * were repeats). What would have to break for these to fail: a term beside another material's picture, a
 * picture's source printed on the page, a link lost on its way to the head of its group, or the repeats back.
 */
describe.each(['en', 'ru'] as const)('the glossary in %s', (locale) => {
  const html = renderToStaticMarkup(GlossaryPage({ locale }))
  const termHtml = (id: string) =>
    html
      .match(new RegExp(`<div class="glossary-term"[^>]* id="${id}">.*?</dl>`, 's'))?.[0]
      .split('<div class="glossary-term"')[1] ?? ''

  // Overlock, jacquard and organic cotton had no entry at all, and the test below was green (1 Jan 2027).
  it('has a picture beside every fabric, fiber, print and seam it names', () => {
    const shown = ['Fabrics', 'Fibers', 'Printing and decoration', 'Construction and performance']
    const bare = GLOSSARY_TERMS.filter(({ category }) => shown.includes(category))
      .map(({ id }) => id)
      .filter((id) => !termHtml(id).includes('/materials/'))
    // A weight is a number, not a material.
    expect(bare).toEqual(['gsm'])
  })

  it('shows each term its own picture, says when one is missing, and gives the rest none', () => {
    const pictured = new Map(ALL_MATERIALS.map((material) => [material.id, material]))
    for (const { id } of GLOSSARY_TERMS) {
      const term = termHtml(id)
      expect(term, id).toContain('glossary-term__definition')
      const material = pictured.get(id)
      expect(term.match(/src="([^"]+)"/)?.[1], id).toBe(
        id === 'compression-fit' || material?.photo ? `/materials/${id}-320.webp` : undefined,
      )
      expect(term.includes(locale === 'ru' ? 'Нужно фото' : 'Photo needed'), id).toBe(
        Boolean(material && !material.photo),
      )
    }
    expect(html.match(/src="\/materials\//g)?.length).toBeGreaterThan(10)
  })

  it('says nowhere whose a picture is (owner, 31 Dec 2026)', () => {
    expect(html).not.toMatch(/photo credits|авторы фотографий|CC BY/i)
  })

  it('keeps every link of every group, and repeats none three times in one', () => {
    const groups = html.split('data-glossary-group').slice(1)
    GLOSSARY_CATEGORIES.forEach((category, index) => {
      const terms = GLOSSARY_TERMS.filter((term) => term.category === category)
      const group = (groups[index] ?? '').split('</section>')[0] ?? ''
      const links = [...group.matchAll(/href="([^"]+)"/g)].map((match) => match[1])
      expect(new Set(links), category).toEqual(new Set(terms.flatMap((term) => term.seeAlso)))
      for (const link of links)
        expect(links.filter((other) => other === link).length, link).toBeLessThan(3)
    })
  })
})

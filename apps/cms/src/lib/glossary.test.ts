import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { FEATURE_NOTES, FIBRE_NOTES, FIT_NOTES } from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'
import { DESCRIPTION_MAX, DESCRIPTION_MIN, TITLE_MAX } from '../../../../scripts/seo-page-rules.mjs'
import { metaTitleOf } from './seo'
import { PUBLIC_PAGE_SOURCES } from '../../publicViewerHeaders.mjs'
import { FAMILY_PAGES } from './familyPages'
import { FAQ_TOPICS, faqVisibleAnswer } from './faqs'
import { GLOSSARY_CATEGORIES, GLOSSARY_INDEX, GLOSSARY_TERMS, termsIn } from './glossary'
import { GUIDES } from './guides'

/**
 * The glossary's rules (PLAN.md D6, Task 3.3): a definition that drifts from the page it came
 * from, an anchor that lands nowhere, or a "Read more" to a page that does not exist.
 */
const FRONTEND = join(import.meta.dirname, '..', 'app', '(frontend)')
const BRAND_SUFFIX = ' | RUN APPAREL'

describe('the glossary terms', () => {
  it('every id is unique and an anchor', () => {
    const ids = GLOSSARY_TERMS.map((term) => term.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  })

  it('every term sits in a listed category, and every category has terms', () => {
    for (const term of GLOSSARY_TERMS) expect(GLOSSARY_CATEGORIES).toContain(term.category)
    for (const category of GLOSSARY_CATEGORIES)
      expect(termsIn(category).length, category).toBeGreaterThan(0)
  })

  /*
   * ⚠️ THE WORDS ARE THE ONES APPROVED. A term written out in glossary.ts must read exactly as the
   * owner approved it (drafts reviewed 2026-10-07, four of them new sentences); every other term
   * is looked up from its source and must be found there word for word. So no definition can
   * say what neither the owner nor the site has said.
   */
  const APPROVED_AS_WRITTEN: Record<string, string> = {
    gsm: 'GSM means grams per square meter: how heavy a fabric is.',
    neoprene:
      'The chemical name is polychloroprene: a rubbery foam that keeps you warm when wet. Neoprene is sold by thickness: thicker is warmer, thinner bends more easily.',
    'raglan-sleeve':
      'A sleeve sewn on a diagonal from the neck to the underarm, for free arm movement.',
    ripstop: 'A fabric woven with a grid that stops tears spreading.',
    'private-label': 'Private label means the garment leaves under your brand, not ours.',
    'oem-odm':
      'OEM means the factory makes a garment to your own design. ODM means it starts from a design the factory already has, which you then change. Either way the garment leaves under your brand. With us you can send a tech pack or a sketch, or start from a garment on our Products page.',
    'tech-pack':
      'The document that describes a garment for the factory: its measurements, fabrics, trims, colors and artwork. A sketch is enough to start; a reference garment or a tech pack is better.',
    // Owner, 11-12 Dec 2026: clothing's standard minimum is 250 per style, with a 50-piece first-order
    // test run; soccer balls and accessories stay at 50.
    moq: 'The fewest pieces a factory makes in one order. At RUN APPAREL it is 250 pieces per style for clothing, or a 50-piece test run for a first order; soccer balls and accessories start at 50.',
    sample:
      'One garment made before bulk production, for you to approve. A sample usually takes 7 working days, and its fee is credited back against your bulk order.',
    'lead-time':
      'The time from order confirmation to a finished order. Usually 2–4 weeks from order confirmation; your quote states the exact date.',
    '3d-garment-reference':
      'A garment you can turn and zoom on your screen. It lets you and your team check the construction, the fit and where the artwork sits before a sample is cut.',
    colorway: 'One color version of a garment. Every colorway of a garment has its own page.',
    incoterms:
      'The International Chamber of Commerce’s rules for who pays for and arranges each part of a shipment.',
    secp: 'The Securities and Exchange Commission of Pakistan. Both companies are registered with it.',
    // F26: the four terms the owner confirmed on 2026-10-07.
    'placement-print':
      'A print in one fixed position on a garment, such as a chest logo or a back number, rather than across the whole fabric.',
    'overlock-seam':
      'A seam whose stitch wraps the fabric’s cut edge, joining and finishing it in one pass so it does not fray.',
    'bar-tack':
      'A short, dense run of zigzag stitches that strengthens a point under strain, such as a pocket corner or a belt loop.',
    'cut-and-sew': 'Garments made by cutting fabric into pattern pieces and sewing them together.',
    // The buyer library's terms, in the drafts' own words (owner approved them word for word,
    // 2026-11-06): the machinery guide's call 9, the software guide's call 9, the team kit guide's
    // call 10. Each is a full stop added to the draft's sentence and nothing else.
    'progressive-bundle-system':
      'A way of organizing a sewing line in which each operator does one small task and bundles of cut pieces move from task to task.',
    'modular-production':
      'A way of organizing a sewing line in which a small team of multi-skilled workers sews all or part of a garment.',
    'dxf-aama':
      'A form of the DXF file used to send flat pattern pieces between pattern CAD systems, with grading kept in the file or a rule file beside it.',
    'gltf-glb':
      'A royalty-free file format for 3D models; a GLB file holds a whole 3D scene in one binary file.',
    plm: 'Software that shares a product’s data with everyone who works on it, from design to production.',
    'team-kit':
      'The shirt, shorts, socks, shin guards and footwear the Laws of the Game make compulsory.',
    // Seven terms the owner approved as proposed on 2026-11-06 ("Approve all seven"): the technology
    // and tech pack guides name them without defining them. Not quoted from any page, so held here.
    'digital-product-passport':
      'A digital record of a product, reached by scanning a code on it, that the EU plans to require for textiles under its ecodesign rules.',
    rfid: 'Radio-frequency identification: a tag read by radio, without needing to be seen, used to track a garment from the factory to the shop.',
    'dope-dyeing':
      'Coloring a synthetic fiber by mixing pigment into the melted material before the fiber is spun, so the color runs all the way through.',
    'point-of-measure':
      'One place on a garment where it is measured, such as chest width or sleeve length, with a note of how to take it.',
    'bill-of-materials':
      'The list of everything a garment is made from: fabrics, thread, trims, labels and packaging.',
    flat: 'A line drawing of a garment laid flat, front and back, showing its seams and details.',
    grading:
      'Making a pattern in every size of a range from one base size, by set amounts at each point of measure.',
  }

  it('a term written out reads exactly as approved', () => {
    for (const [id, words] of Object.entries(APPROVED_AS_WRITTEN)) {
      expect(GLOSSARY_TERMS.find((term) => term.id === id)?.definition, id).toBe(words)
    }
  })

  it('every other term is found, word for word, where it came from', () => {
    const notes = new Set([
      ...Object.values(FIBRE_NOTES),
      ...Object.values(FEATURE_NOTES),
      ...Object.values(FIT_NOTES),
    ])
    const guides = JSON.stringify(GUIDES)
    const answers = new Set(FAQ_TOPICS.flatMap((topic) => topic.entries.map(faqVisibleAnswer)))
    const unsourced = GLOSSARY_TERMS.filter((term) => !(term.id in APPROVED_AS_WRITTEN))
      .filter((term) => {
        if (notes.has(term.definition) || answers.has(term.definition)) return false
        // A fabric: "Usually <the guide's weight>. <the guide's point>".
        const fabric = term.definition.match(/^Usually (\d+ to \d+ GSM)\. (.+)$/)
        if (fabric) return !(guides.includes(fabric[1] ?? '') && guides.includes(fabric[2] ?? ''))
        return !guides.includes(JSON.stringify(term.definition))
      })
      .map((term) => term.id)
    expect(unsourced).toEqual([])
  })

  it('every "Read more" is a page this site serves', () => {
    const served = new Set(PUBLIC_PAGE_SOURCES)
    for (const term of GLOSSARY_TERMS) {
      for (const path of term.seeAlso) {
        expect(served.has(path.split('#')[0] ?? ''), `${term.id} → ${path}`).toBe(true)
      }
    }
  })

  it('names spandex, never the LYCRA brand', () => {
    expect(JSON.stringify(GLOSSARY_TERMS)).not.toMatch(/lycra/i)
  })

  it('links all 7 commercial buyer pages from matching glossary terms', () => {
    const linked = new Set(GLOSSARY_TERMS.flatMap((term) => term.seeAlso))
    for (const page of FAMILY_PAGES) {
      expect(linked.has(page.path), `missing glossary link to ${page.path}`).toBe(true)
    }
  })
})

describe('/glossary has an address, a route and a title that fits', () => {
  it('a route folder', () => {
    expect(existsSync(join(FRONTEND, 'glossary', 'page.tsx'))).toBe(true)
  })

  it('the whole title fits and the description can be the snippet', () => {
    expect((metaTitleOf(GLOSSARY_INDEX) + BRAND_SUFFIX).length).toBeLessThanOrEqual(TITLE_MAX)
    expect(GLOSSARY_INDEX.description.length).toBeGreaterThanOrEqual(DESCRIPTION_MIN)
    expect(GLOSSARY_INDEX.description.length).toBeLessThanOrEqual(DESCRIPTION_MAX)
  })
})

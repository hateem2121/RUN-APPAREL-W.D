import { existsSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SampleBoard } from '../components/site/SampleBoard'
import { GLOSSARY_TERMS } from './glossary'
import { GLOSSARY_TERMS_RU } from './glossary.ru'
import { guideAt } from './guides'
import { ALL_MATERIALS, PHOTO_GAPS, samplesOf } from './materials'

/**
 * What would have to break for these to fail: a sample with no picture file, no name or a guide that is
 * gone; a picture's source printed on the page; a material shown that no garment on the page names, or
 * counted wrongly; or a material that lost or gained its photo without the shot list saying so.
 */
const garment = (shortDescription: string, performanceFeatures: string[] = []) => ({
  shortDescription,
  fabricComposition: '',
  performanceFeatures,
})

describe('the picture library', () => {
  it('names every material in both languages and leads to a guide that exists', () => {
    for (const { id, names, guide } of ALL_MATERIALS) {
      const inGlossary = [GLOSSARY_TERMS, GLOSSARY_TERMS_RU].every((terms) =>
        terms.some((term) => term.id === id),
      )
      expect(Boolean(names) || inGlossary, id).toBe(true)
      expect(guideAt(guide).title, id).toBeTruthy()
    }
    expect(new Set(ALL_MATERIALS.map((entry) => entry.id)).size).toBe(ALL_MATERIALS.length)
  })

  it('has both files of every picture, and none for a material without one', () => {
    for (const { id, photo } of ALL_MATERIALS)
      for (const width of [320, 640])
        expect(existsSync(`public/materials/${id}-${width}.webp`), `${id} ${width}`).toBe(
          Boolean(photo),
        )
  })

  it('says nowhere whose a picture is (owner, 31 Dec 2026)', () => {
    const samples = samplesOf([garment('Rib, fleece and mesh with a zip.')])
    const html = renderToStaticMarkup(
      createElement(SampleBoard, { samples, total: 1, guideTitle: () => 'Guide' }),
    )
    expect(html).toContain('Rib')
    expect(html).not.toMatch(/credit|licence|license|permission|courtesy|CC BY|href="http/i)
  })

  // ⚠️ THE RELEASE WAITS FOR THIS LIST TO BE EMPTY (owner, 31 Dec 2026: "Wait for all photos").
  it('has a picture of every material a page can name', () => {
    expect(PHOTO_GAPS).toEqual([])
  })
})

describe('the samples of a page', () => {
  it('counts the garments that name a material, the most used first, and shows no other', () => {
    const samples = samplesOf([
      garment('A jersey with mesh panels.', ['Interlock knit']),
      garment('A top in double mesh interlock.'),
      garment('A vest.', ['Aero liner mesh']),
    ])
    expect(samples.map((sample) => [sample.id, sample.count])).toEqual([
      ['mesh', 3],
      ['interlock', 2],
    ])
  })

  it('counts each "digital" garment under the method the owner named, never under both', () => {
    const ids = (words: string) => samplesOf([garment(words)]).map((sample) => sample.id)
    expect(ids('Digital printing')).toEqual(['sublimation'])
    expect(ids('Mesh straps under a full digital print.')).toEqual(
      ['screen-printing', 'mesh'].sort(),
    )
  })

  it('leaves no material of a range out, and cuts only where it is told to', () => {
    const everything = [
      garment(
        'Interlock, mesh, single jersey, rib, fleece, waffle, pique, terry, softshell, ripstop, taffeta, leather, neoprene, sublimation, screen print, DTF, silicone print, embroidery, flatlock, cotton.',
      ),
    ]
    expect(samplesOf(everything)).toHaveLength(20)
    expect(samplesOf(everything, 'en', 18)).toHaveLength(18)
  })

  it('does not read a trait of the cloth or a style as a material', () => {
    const samples = samplesOf([
      garment('A soccer jersey with high elasticity.'),
      garment('A cropped puffer jacket, no seam or valve damage.'),
      garment('Compression fit with 4-way stretch, chainstitch hems and eyelets.'),
    ])
    expect(samples).toEqual([])
  })

  it('counts a silicone gripper as a gripper, never as a silicone print', () => {
    const samples = samplesOf([garment('Bib shorts.', ['Silicone leg grippers'])])
    expect(samples.map((sample) => sample.id)).toEqual(['silicone-gripper'])
  })

  it('counts a high-density print and a textured shell, and never a high-density cloth', () => {
    const ids = (words: string) => samplesOf([garment(words)]).map((sample) => sample.id)
    expect(ids('High-density branding')).toEqual(['high-density-ink'])
    expect(ids('A jacket in a high-density bonded softshell.')).toEqual(['softshell'])
    // The commuter suit's whole shell: in the guides' list alone, its page would not show it (1 Jan 2027).
    expect(ids('Shell: 100% Textured Woven Polyester')).toContain('textured-woven-polyester')
  })

  it('counts from the English words on a Russian page too, and answers in Russian', () => {
    const [sample] = samplesOf([garment('Closes with zips.')], 'ru')
    expect(sample).toMatchObject({ id: 'zipper', name: 'Молнии', count: 1 })
  })
})

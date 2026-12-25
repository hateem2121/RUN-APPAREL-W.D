import { describe, expect, it } from 'vitest'
import { proofDetails } from './proofDetails'

describe('proofDetails: the garment’s facts under its colours', () => {
  // The Capsule Core Hoodie's own record, read live on 25 Dec 2026.
  const hoodie = {
    garmentType: "Women's Crop Hoodie",
    fabricComposition: '98% Recycled Polyester / 2% Spandex',
    gsm: '340–380 GSM',
    garmentFit: 'Relaxed flow fit',
    performanceFeatures: [
      'Soft-touch tech fleece',
      'Wide bell sleeves',
      'High-density screen print',
    ],
  }

  it('reads in Russian on the Russian page, in the words approved on 23 Dec 2026', () => {
    expect(proofDetails(hoodie, 'ru')?.rows).toEqual([
      ['Ткань', '98% переработанный полиэстер / 2% спандекс', false],
      ['Плотность', '340–380\u00a0г/м²', false],
      ['Посадка', 'Свободная струящаяся посадка', false],
      [
        'Особенности',
        'Мягкий технологичный флис · Широкие рукава · Плотная объёмная шелкография',
        false,
      ],
    ])
  })

  it('keeps a fact with no Russian yet in English, and says it is English', () => {
    const rows = proofDetails(
      { ...hoodie, performanceFeatures: ['Wide bell sleeves', 'Brand new trick'] },
      'ru',
    )?.rows
    expect(rows?.at(-1)).toEqual(['Особенности', 'Wide bell sleeves · Brand new trick', true])
  })

  it('leaves the English page as the record has it', () => {
    expect(proofDetails(hoodie)?.rows[0]).toEqual([
      'Fabric',
      '98% Recycled Polyester / 2% Spandex',
      false,
    ])
  })
})

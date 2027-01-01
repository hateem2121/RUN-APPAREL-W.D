import { specNote, specNoteRu } from '@run-apparel/shared'
import type { ProductCard } from './content'
import type { Locale } from './locale'
import type { Sample } from './materials'

/**
 * How a garment sits on the body, drawn and not photographed (owner, 1 Jan 2027): one body in one pose, and
 * the space between it and the cloth is the fit. The CMS holds over 40 fit names; these are the shapes
 * behind them, tightest first, then the three that are about length and leg.
 *
 * One meaning per mark, in every drawing: a solid arrow is a push or a movement, a two-headed arrow is the
 * space left, a broken line is a place to compare with. A new drawing keeps to that, and has no words: the
 * site is in two languages.
 *
 * ⚠️ COUNTED FROM THE GARMENT'S OWN FIT WORDS, as a material is: a fit that names none of these shapes
 * ("Contoured, female-specific cut") is counted under none.
 */
type Fit = {
  /** `public/materials/<id>-320.webp` and `-640.webp`. */
  readonly id: string
  readonly found: RegExp
  readonly names: Readonly<Record<Locale, string>>
  /** The garment pages' own explanation of this fit, by its CMS name, or words of its own. */
  readonly note: string | Readonly<Record<Locale, string>>
}

export const FITS: readonly Fit[] = [
  {
    id: 'compression-fit',
    found: /compression(?! belt)/i,
    names: { en: 'Compression fit', ru: 'Компрессионная посадка' },
    note: 'high-support compression',
  },
  {
    id: 'race-fit',
    found: /\b(?:race|aero)\b/i,
    names: { en: 'Race fit', ru: 'Гоночная посадка' },
    note: 'race fit',
  },
  {
    id: 'athletic-fit',
    found: /athletic/i,
    names: { en: 'Athletic fit', ru: 'Спортивная посадка' },
    note: 'athletic fit',
  },
  {
    id: 'regular-fit',
    found: /regular/i,
    names: { en: 'Regular fit', ru: 'Классическая посадка' },
    note: {
      en: 'A standard cut, neither tight nor loose.',
      ru: 'Стандартный крой: не тесный и не свободный.',
    },
  },
  {
    id: 'relaxed-fit',
    found: /relaxed/i,
    names: { en: 'Relaxed fit', ru: 'Свободная посадка' },
    note: 'relaxed athletic fit',
  },
  {
    id: 'boxy-fit',
    found: /boxy/i,
    names: { en: 'Boxy fit', ru: 'Свободный прямой крой' },
    note: 'boxy fit',
  },
  {
    id: 'cropped-fit',
    found: /cropped/i,
    names: { en: 'Cropped cut', ru: 'Укороченный крой' },
    note: 'cropped cut',
  },
  {
    id: 'slim-fit',
    found: /skinny|slim(?! tapered)/i,
    names: { en: 'Skinny fit', ru: 'Плотная узкая посадка' },
    note: 'skinny fit',
  },
  {
    id: 'tapered-fit',
    found: /tapered/i,
    names: { en: 'Tapered fit', ru: 'Зауженный силуэт' },
    note: 'tapered pant silhouette',
  },
]

/** "Relaxed athletic fit" is a relaxed one, "Athletic tapered fit" a tapered one: the plain word comes last. */
const shapeOf = (words: string) =>
  FITS.find((fit) => fit.id !== 'athletic-fit' && fit.found.test(words)) ??
  FITS.find((fit) => fit.found.test(words))

export const FIT_GUIDE = '/guides/sportswear-pattern-making'

/** Every shape, with the garments that have it. */
export function fitSamples(
  garments: ReadonlyArray<Pick<ProductCard, 'garmentFit'>>,
  locale: Locale = 'en',
): Sample[] {
  const shapes = garments.map((garment) => shapeOf(garment.garmentFit ?? ''))
  return FITS.map((fit) => ({
    id: fit.id,
    guide: FIT_GUIDE,
    photo: true,
    name: fit.names[locale],
    words:
      typeof fit.note === 'string'
        ? ((locale === 'ru' ? specNoteRu : specNote)('fit', fit.note) ?? undefined)
        : fit.note[locale],
    count: shapes.filter((shape) => shape === fit).length,
  }))
}

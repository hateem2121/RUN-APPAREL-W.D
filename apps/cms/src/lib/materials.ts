import { GLOSSARY_TERMS } from './glossary'
import { GLOSSARY_TERMS_RU } from './glossary.ru'
import type { Locale } from './locale'
import type { ProductCard } from './content'

/**
 * The picture library: each fabric, fiber, print, seam and trim once (D75, owner, 31 Dec 2026). Buyers
 * read about materials on every page and could see none: the glossary had no picture that day.
 *
 * ⚠️ A SAMPLE IS COUNTED, NEVER CLAIMED. A buyer page shows only what its own garments' CMS words name
 * (`found`), with the count, so a new garment changes the board by itself and no page says more than
 * its garments do.
 *
 * ⚠️ NO SOURCE OR CREDIT IS SHOWN, HERE OR ON THE SITE (owner, 31 Dec 2026: "internal and a privacy
 * matter"). So only a picture that may be shown without one belongs here: the factory's own, one it has
 * permission for, or one free of any condition. A licence that asks for the author's name does not fit.
 * The record of each picture's source is kept outside this public repository.
 *
 * A material with no `photo` has no correct picture yet: its tile says so, and nothing goes live until
 * the factory has photographed it (owner: "Wait for all photos"). `PHOTO_GAPS` is the shot list.
 */
type Material = {
  readonly id: string
  /** Matched against the garment's own English words in the CMS, on the Russian pages too. */
  readonly found: RegExp
  /** The guide that explains it. */
  readonly guide: string
  /** A term the glossary defines takes its name and its words from there. */
  readonly names?: Readonly<Record<Locale, string>>
  /** `public/materials/<id>-320.webp` and `-640.webp` exist: a photo, or a drawing of what no photo shows. */
  readonly photo?: true
}

const FIBERS = '/guides/sportswear-fibers'
const FABRICS = '/guides/sportswear-fabrics-and-weights'
const OUTERWEAR = '/guides/outerwear-and-waterproof-fabrics'
const PRINTING = '/guides/garment-printing-methods'
const SEAMS = '/guides/stitch-and-seam-types'
const TRIMS = '/guides/apparel-trims'
const YARN = '/guides/yarn-count-and-denier'
const DYEING = '/guides/dyeing-and-color-matching'
const CUTTING = '/guides/garment-cutting'
const TECHNOLOGY = '/guides/apparel-manufacturing-technology'
const BALLS = '/guides/how-soccer-balls-are-made'

/** In the order two materials with the same count are shown. */
const MATERIALS: readonly Material[] = [
  // What a buyer asks about first: the cloth.
  {
    id: 'interlock',
    photo: true,
    found: /interlock/i,
    guide: FABRICS,
  },
  { id: 'mesh', photo: true, found: /\bmesh\b/i, guide: FABRICS },
  {
    id: 'single-jersey',
    photo: true,
    found: /(?:single|cotton|flex|stretch) jersey/i,
    guide: FABRICS,
  },
  { id: 'rib', photo: true, found: /\brib(?:bed)?\b/i, guide: FABRICS },
  { id: 'fleece', photo: true, found: /fleece/i, guide: FABRICS },
  {
    id: 'waffle',
    photo: true,
    found: /waffle/i,
    guide: FABRICS,
  },
  {
    id: 'pique',
    photo: true,
    found: /piqu[eé]/i,
    guide: FABRICS,
  },
  { id: 'jacquard', photo: true, found: /jacquard/i, guide: FABRICS },
  {
    id: 'power-knit',
    photo: true,
    names: { en: 'Power knit', ru: 'Эластичный трикотаж' },
    found: /power knit/i,
    guide: FABRICS,
  },
  {
    id: 'spacer-knit',
    photo: true,
    names: { en: 'Spacer knit', ru: 'Объёмный двухслойный трикотаж' },
    found: /spacer/i,
    guide: FABRICS,
  },
  // One garment's CMS words say "puri"; the owner's own picture is named purl (1 Jan 2027).
  {
    id: 'purl-knit',
    photo: true,
    names: { en: 'Purl knit', ru: 'Трикотаж с изнаночными петлями' },
    found: /\bpur[li] knit/i,
    guide: FABRICS,
  },
  {
    id: 'sherpa',
    photo: true,
    names: { en: 'Sherpa', ru: 'Шерпа' },
    found: /sherpa/i,
    guide: FABRICS,
  },
  {
    id: 'textured-woven-polyester',
    photo: true,
    names: { en: 'Textured woven polyester', ru: 'Текстурированный тканый полиэстер' },
    found: /textured woven/i,
    guide: FABRICS,
  },
  { id: 'organic-cotton', photo: true, found: /organic cotton/i, guide: FIBERS },
  { id: 'french-terry', photo: true, found: /terry/i, guide: FABRICS },
  { id: 'softshell', photo: true, found: /softshell/i, guide: OUTERWEAR },
  {
    id: 'ripstop',
    photo: true,
    found: /ripstop/i,
    guide: OUTERWEAR,
  },
  {
    id: 'taffeta',
    photo: true,
    names: { en: 'Taffeta', ru: 'Тафта' },
    found: /taffeta/i,
    guide: OUTERWEAR,
  },
  {
    id: 'leather',
    photo: true,
    names: { en: 'Leather', ru: 'Кожа' },
    found: /leather/i,
    guide: OUTERWEAR,
  },
  {
    id: 'neoprene',
    photo: true,
    found: /neoprene/i,
    guide: FABRICS,
  },
  // Printing and decoration.
  // Two garments say "digital": the sweatshirt's "digital printing" is sublimation, and the skin-suit's "full
  // digital print" is screen printing (owner, 1 Jan 2027). Goes when their CMS words name the method.
  { id: 'sublimation', photo: true, found: /sublimat|digital printing/i, guide: PRINTING },
  {
    id: 'screen-printing',
    photo: true,
    found: /screen[- ]print|full digital print\b/i,
    guide: PRINTING,
  },
  { id: 'dtf', photo: true, found: /\bDTF\b/, guide: PRINTING },
  {
    id: 'silicone-print',
    photo: true,
    names: { en: 'Silicone print', ru: 'Силиконовая печать' },
    found: /silicone print/i,
    guide: PRINTING,
  },
  // Only the print: a jacket's "high-density bonded softshell" is cloth.
  {
    id: 'high-density-ink',
    photo: true,
    names: { en: 'High-density ink', ru: 'Высокоплотная печать' },
    found: /high-density .{0,15}(?:brand|print)/i,
    guide: PRINTING,
  },
  { id: 'embroidery', photo: true, found: /embroider/i, guide: PRINTING },
  // Seams, finishes and trims.
  { id: 'flatlock-seam', photo: true, found: /flatlock/i, guide: SEAMS },
  { id: 'taped-seams', photo: true, found: /taped (?:waterproof )?seams/i, guide: SEAMS },
  { id: 'bonded-seams', photo: true, found: /bonded seams/i, guide: SEAMS },
  {
    id: 'bar-tack',
    photo: true,
    found: /bar[- ]tack/i,
    guide: SEAMS,
  },
  {
    id: 'raglan-sleeve',
    photo: true,
    found: /raglan/i,
    guide: '/guides/sportswear-pattern-making',
  },
  {
    id: 'quilting',
    photo: true,
    names: { en: 'Quilting', ru: 'Стёжка' },
    found: /quilt/i,
    guide: OUTERWEAR,
  },
  {
    id: 'synthetic-fill',
    photo: true,
    names: { en: 'Synthetic fill', ru: 'Синтетический утеплитель' },
    found: /synthetic fill/i,
    guide: OUTERWEAR,
  },
  {
    id: 'garment-wash',
    photo: true,
    names: { en: 'Garment wash', ru: 'Стирка готового изделия' },
    found: /(?:enzyme|acid) wash/i,
    guide: DYEING,
  },
  {
    id: 'dwr',
    photo: true,
    found: /\bDWR\b|hydro-repellent/i,
    guide: OUTERWEAR,
  },
  {
    id: 'zipper',
    photo: true,
    names: { en: 'Zippers', ru: 'Молнии' },
    found: /\bzip(?:s|per|pers|pered)?\b/i,
    guide: TRIMS,
  },
  {
    id: 'elastic',
    photo: true,
    names: { en: 'Elastic', ru: 'Эластичная тесьма' },
    found: /\belastic (?!polyurethane)/i,
    guide: TRIMS,
  },
  {
    id: 'toggle',
    photo: true,
    names: { en: 'Toggles', ru: 'Фиксаторы шнура' },
    found: /toggle/i,
    guide: TRIMS,
  },
  {
    id: 'piping',
    photo: true,
    names: { en: 'Piping', ru: 'Кант' },
    found: /piping/i,
    guide: TRIMS,
  },
  {
    id: 'eva-foam',
    photo: true,
    names: { en: 'EVA foam pads', ru: 'Вставки из EVA' },
    found: /\bEVA\b/,
    guide: TRIMS,
  },
  {
    id: 'chamois-pad',
    photo: true,
    names: { en: 'Chamois pad', ru: 'Велосипедный памперс' },
    found: /chamois/i,
    guide: TRIMS,
  },
  // Drawn: the photo we had spelled another brand's letters in silicone.
  {
    id: 'silicone-gripper',
    photo: true,
    names: { en: 'Silicone leg grippers', ru: 'Силиконовые грипперы' },
    found: /silicone leg gripper/i,
    guide: TRIMS,
  },
  {
    id: 'hook-and-loop',
    photo: true,
    names: { en: 'Hook-and-loop', ru: 'Застёжка-липучка' },
    found: /hook-and-loop|velcro/i,
    guide: TRIMS,
  },
  // The fibers the cloth is made of.
  { id: 'polyester', photo: true, found: /polyester/i, guide: FIBERS },
  {
    id: 'recycled-polyester',
    photo: true,
    found: /recycled[- ]polyester/i,
    guide: FIBERS,
  },
  {
    id: 'nylon',
    photo: true,
    found: /nylon/i,
    guide: FIBERS,
  },
  {
    id: 'spandex',
    photo: true,
    found: /spandex|elastane/i,
    guide: FIBERS,
  },
  { id: 'cotton', photo: true, found: /cotton/i, guide: FIBERS },
  // How a ball is built.
  {
    id: 'hand-stitching',
    photo: true,
    names: { en: 'Hand stitching', ru: 'Ручная сшивка' },
    found: /hand stitching/i,
    guide: BALLS,
  },
  {
    id: 'machine-stitching',
    photo: true,
    names: { en: 'Machine stitching', ru: 'Машинная сшивка' },
    found: /machine stitching/i,
    guide: BALLS,
  },
  {
    id: 'thermobonding',
    photo: true,
    // The soft hyphen lets the long word break on a phone.
    names: { en: 'Thermo\u00ADbonding', ru: 'Термосклейка' },
    found: /thermobond/i,
    guide: BALLS,
  },
  {
    id: 'pu-cover',
    photo: true,
    names: { en: 'PU cover', ru: 'Покрытие из полиуретана' },
    found: /\bPU cover\b|\bcover, PU\b/,
    guide: BALLS,
  },
  {
    id: 'wound-bladder',
    photo: true,
    names: { en: 'Wound bladder', ru: 'Камера с нитяной намоткой' },
    found: /\bwound\b.{0,12}bladder/i,
    guide: BALLS,
  },
  {
    id: 'ball-foam',
    photo: true,
    names: { en: 'Ball foam', ru: 'Подложка из пены' },
    found: /foam (?:laminate|lining)/i,
    guide: BALLS,
  },
  {
    id: 'valve',
    photo: true,
    names: { en: 'Valve', ru: 'Ниппель' },
    // Every bladder has one; the CMS names it only in a test result ("no seam or valve damage").
    found: /bladder/i,
    guide: BALLS,
  },
]

/**
 * Shown in the glossary and the guides only, never counted on a buyer page: a yarn, a stitch or a cutting
 * tool is not what a garment is made of (owner, 1 Jan 2027).
 */
const GUIDE_MATERIALS: readonly Material[] = [
  {
    id: 'polypropylene',
    photo: true,
    names: { en: 'Polypropylene', ru: 'Полипропилен' },
    found: /polypropylene/i,
    guide: FIBERS,
  },
  {
    id: 'latex-bladder',
    photo: true,
    names: { en: 'Latex bladder', ru: 'Латексная камера' },
    found: /\blatex\b/i,
    guide: BALLS,
  },
  {
    id: 'butyl-bladder',
    photo: true,
    names: { en: 'Butyl bladder', ru: 'Бутиловая камера' },
    found: /\bbutyl\b/i,
    guide: BALLS,
  },
  {
    id: 'zipper-coil',
    photo: true,
    names: { en: 'Coil zipper', ru: 'Спиральная молния' },
    found: /\bcoil\b/i,
    guide: TRIMS,
  },
  {
    id: 'zipper-molded',
    photo: true,
    names: { en: 'Molded zipper', ru: 'Тракторная молния' },
    found: /\bmolded\b/i,
    guide: TRIMS,
  },
  {
    id: 'zipper-metal',
    photo: true,
    names: { en: 'Metal zipper', ru: 'Металлическая молния' },
    found: /metal zippers/i,
    guide: TRIMS,
  },
  {
    id: 'zipper-puller',
    photo: true,
    names: { en: 'Zipper puller', ru: 'Пуллер' },
    found: /zipper pullers/i,
    guide: TRIMS,
  },
  {
    id: 'reflective-tape',
    photo: true,
    names: { en: 'Reflective tape', ru: 'Световозвращающая лента' },
    found: /reflective tape/i,
    guide: TRIMS,
  },
  {
    id: 'merino-wool',
    photo: true,
    names: { en: 'Merino wool', ru: 'Шерсть мериноса' },
    found: /merino/i,
    guide: FIBERS,
  },
  {
    id: 'lyocell',
    photo: true,
    names: { en: 'Lyocell', ru: 'Лиоцелл' },
    found: /lyocell/i,
    guide: FIBERS,
  },
  {
    id: 'viscose',
    photo: true,
    names: { en: 'Viscose', ru: 'Вискоза' },
    found: /viscose/i,
    guide: FIBERS,
  },
  {
    id: 'hemp',
    photo: true,
    names: { en: 'Hemp', ru: 'Конопля' },
    found: /hemp/i,
    guide: FIBERS,
  },
  {
    id: 'slub-jersey',
    photo: true,
    names: { en: 'Slub cotton jersey', ru: 'Хлопковая гладь из пряжи с утолщениями' },
    found: /slub/i,
    guide: FABRICS,
  },
  {
    id: 'pongee',
    photo: true,
    names: { en: 'Pongee lining', ru: 'Подкладка из понже' },
    found: /pongee/i,
    guide: OUTERWEAR,
  },
  {
    id: 'hidden-print',
    photo: true,
    names: { en: 'Hidden print', ru: 'Скрытый принт' },
    found: /hidden print/i,
    guide: PRINTING,
  },
  {
    id: 'thermochromic-print',
    photo: true,
    names: { en: 'Thermo\u00ADchromic print', ru: 'Термохромный принт' },
    found: /thermochromic/i,
    guide: PRINTING,
  },
  // Woven in, not printed (owner, 1 Jan 2027).
  {
    id: 'drawcord',
    photo: true,
    names: { en: 'Patterned drawcord', ru: 'Шнур с узором' },
    found: /drawcord/i,
    guide: TRIMS,
  },
  // Drawn, as the air-jet yarn is: no clean photo shows the threads lock, or a snap with our logo.
  {
    id: 'snap',
    photo: true,
    names: { en: 'Snaps', ru: 'Кнопки' },
    found: /\bsnaps\b/i,
    guide: TRIMS,
  },
  {
    id: 'lockstitch',
    photo: true,
    names: { en: 'Lockstitch', ru: 'Челночный стежок' },
    found: /lockstitch/i,
    guide: SEAMS,
  },
  {
    id: 'coverstitch',
    photo: true,
    names: { en: 'Coverstitch', ru: 'Распошивальный стежок' },
    found: /cover-?stitch/i,
    guide: SEAMS,
  },
  {
    id: 'sewn-patch',
    photo: true,
    names: { en: 'Patch', ru: 'Нашивка' },
    found: /\bpatch/i,
    guide: PRINTING,
  },
  {
    id: 'air-jet-yarn',
    photo: true,
    names: { en: 'Air-jet yarn', ru: 'Аэродинамическая пряжа' },
    found: /air-jet/i,
    guide: YARN,
  },
  {
    id: 'light-box',
    photo: true,
    names: { en: 'Color cabinet', ru: 'Световой бокс' },
    found: /color cabinet|D65/,
    guide: DYEING,
  },
  {
    id: 'hybrid-ball',
    photo: true,
    names: { en: 'Hybrid', ru: 'Гибрид' },
    found: /hybrid/i,
    guide: BALLS,
  },
  { id: 'birdseye-mesh', photo: true, found: /birdseye/i, guide: FABRICS },
  {
    id: 'pu-coated-fabric',
    photo: true,
    names: { en: 'PU-coated fabric', ru: 'Ткань с полиуретановым покрытием' },
    found: /PU-coated/,
    guide: OUTERWEAR,
  },
  {
    id: 'membrane-laminated-fabric',
    photo: true,
    names: { en: 'Membrane-laminated fabric', ru: 'Ткань с ламинированной мембраной' },
    found: /membrane-laminated/i,
    guide: OUTERWEAR,
  },
  {
    id: 'recycled-wool',
    photo: true,
    names: { en: 'Recycled wool', ru: 'Переработанная шерсть' },
    found: /recycled wool/i,
    guide: FIBERS,
  },
  {
    id: 'modal',
    photo: true,
    names: { en: 'Modal', ru: 'Модал' },
    found: /\bmodal\b/i,
    guide: FIBERS,
  },
  {
    id: 'open-end-yarn',
    photo: true,
    names: { en: 'Open-end yarn', ru: 'Пневмомеханическая пряжа' },
    found: /open-end/i,
    guide: YARN,
  },
  {
    id: 'combed-cotton',
    photo: true,
    names: { en: 'Combed cotton', ru: 'Гребенной хлопок' },
    found: /combed cotton/i,
    guide: YARN,
  },
  { id: 'dope-dyeing', photo: true, found: /dope dyeing/i, guide: TECHNOLOGY },
  { id: 'dtg', photo: true, found: /\bDTG\b/, guide: PRINTING },
  { id: 'heat-transfer-vinyl', photo: true, found: /heat transfer vinyl/i, guide: PRINTING },
  { id: 'special-inks', photo: true, found: /special inks/i, guide: PRINTING },
  {
    id: 'reflective-ink',
    photo: true,
    names: { en: 'Reflective ink', ru: 'Светоотражающая печать' },
    found: /reflective/i,
    guide: PRINTING,
  },
  // Drawn, in the hand of the fits (`fits.ts`).
  { id: 'placement-print', photo: true, found: /placement print/i, guide: PRINTING },
  { id: 'moisture-wicking', photo: true, found: /moisture-wicking/i, guide: FABRICS },
  {
    id: 'chainstitch',
    photo: true,
    names: { en: 'Chainstitch', ru: 'Цепной стежок' },
    found: /chain ?stitch/i,
    guide: SEAMS,
  },
  { id: 'overlock-seam', photo: true, found: /overlock/i, guide: SEAMS },
  {
    id: 'superimposed-seam',
    photo: true,
    names: { en: 'Superimposed seam', ru: 'Стачной шов' },
    found: /superimposed/i,
    guide: SEAMS,
  },
  {
    id: 'single-ply',
    photo: true,
    names: { en: 'Single-ply construction', ru: 'Однослойная конструкция' },
    found: /single-ply/i,
    guide: SEAMS,
  },
  { id: 'four-way-stretch', photo: true, found: /(?:four|4)-way/i, guide: FABRICS },
  {
    id: 'cord-ends',
    photo: true,
    names: { en: 'Aglets', ru: 'Наконечники' },
    found: /aglet/i,
    guide: TRIMS,
  },
  {
    id: 'eyelet',
    photo: true,
    names: { en: 'Eyelets', ru: 'Люверсы' },
    found: /eyelet/i,
    guide: TRIMS,
  },
  {
    id: 'band-knife',
    photo: true,
    names: { en: 'Band knife', ru: 'Ленточный нож' },
    found: /band knife/i,
    guide: CUTTING,
  },
  {
    id: 'cutting-dies',
    photo: true,
    names: { en: 'Cutting dies', ru: 'Вырубные штампы' },
    found: /\bdies?\b/i,
    guide: CUTTING,
  },
  {
    id: 'marker',
    photo: true,
    names: { en: 'Marker', ru: 'Раскладка' },
    found: /\bmarker\b/i,
    guide: CUTTING,
  },
  {
    id: 'fabric-spreading',
    photo: true,
    names: { en: 'Fabric spreading', ru: 'Настилание ткани' },
    found: /\bspreading\b/i,
    guide: CUTTING,
  },
]

/** Everything the glossary and the guides can show. */
export const ALL_MATERIALS: readonly Material[] = [...MATERIALS, ...GUIDE_MATERIALS]

/** The shot list: what the factory still has to photograph before a release. */
export const PHOTO_GAPS: readonly string[] = ALL_MATERIALS.filter((entry) => !entry.photo).map(
  (entry) => entry.id,
)

export type Sample = Pick<Material, 'id' | 'guide' | 'photo'> & {
  readonly name: string
  /** The glossary's own definition, where it has one. */
  readonly words?: string
  readonly count: number
}

/** The materials a page's garments name, the most used first. */
export function samplesOf(
  garments: ReadonlyArray<
    Pick<ProductCard, 'shortDescription' | 'fabricComposition' | 'performanceFeatures'>
  >,
  locale: Locale = 'en',
  most?: number,
  library: readonly Material[] = MATERIALS,
): Sample[] {
  const texts = garments.map((garment) =>
    [
      garment.shortDescription,
      garment.fabricComposition,
      ...(garment.performanceFeatures ?? []),
    ].join(' | '),
  )
  const terms = locale === 'ru' ? GLOSSARY_TERMS_RU : GLOSSARY_TERMS
  return library
    .map((entry) => {
      const term = terms.find((each) => each.id === entry.id)
      return {
        id: entry.id,
        guide: entry.guide,
        photo: entry.photo,
        name: entry.names?.[locale] ?? term?.name ?? entry.id,
        words: term?.definition,
        count: texts.filter((words) => entry.found.test(words)).length,
      }
    })
    .filter((sample) => sample.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, most)
}

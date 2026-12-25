/**
 * The owner's factory photos (OI-3, 2026-09-25): ten pictures of the building and the rooms an
 * order passes through. The building and its roof sit in №01 "Who we are", the other eight in
 * №04 "How an order works", one for each step (`lib/orderProcess.ts`). A strip below №05 showed
 * all ten a second time until 2026-10-02, when the owner chose to remove it (visual audit VA-29
 * with VA-34: every room it showed was already pictured above it).
 *
 * The files are written by `scripts/build-factory-photos.mjs` from the owner's originals and
 * served from `apps/cms/public/factory/`; `src/factoryPhotos.test.ts` fails if one is missing
 * or is not the size declared here.
 *
 * ⚠️ `shape` IS THE SHAPE OF THE FILE, NOT OF WHAT THE PAGE DRAWS. The script cuts each original
 * to 8:5 (`wide`) or 4:5 (`single`) so a phone never downloads pixels nobody sees. The order
 * timeline then cuts all eight to ONE square in CSS (`.photo-figure__frame--square`), which is
 * what `focus` below steers. Nothing else depends on the order of this list: until 2026-10-02 it
 * WAS the layout of the strip, and `factoryPhotos.test.ts` once checked that no row had a hole.
 *
 * ⚠️ THE BUILDING IS NAMED IN ITS CAPTION (the owner's ruling on these photos). Its sign reads DURUS;
 * DURUS INDUSTRIES is a separate company of the same family and RUN APPAREL produces on its site (six buildings,
 * owner 2026-10-15), which the certification line on this page already says ("the same facility").
 *
 * `alt` says what is in the picture; `caption` says what it is. Neither repeats the other.
 * ⚠️ NO CAPTION IS SHOWN SINCE 2026-10-05 (the owner: "remove all the image names"): the photo
 * frames and the order-step cards draw none, and a test pins that. The words stay here, so one
 * can come back as a one-line change; the `alt` is what a screen reader hears.
 */
export type FactoryPhotoShape = 'wide' | 'single'

/** The words on every picture and film made by AI (owner, 2026-12-10; the stretch and the film 2026-12-24). */
export const AI_LABEL = 'AI illustration'

export type FactoryPhoto = {
  slug: string
  shape: FactoryPhotoShape
  alt: string
  caption: string
  /**
   * Where the subject sits when an order step's card cuts this picture (`OrderSteps.tsx`), as
   * `[across, down]` percentages for `object-position` — set only on the eight pictures the steps
   * draw.
   *
   * ⚠️ CHOSEN FOR A SQUARE, ONE AXIS AT A TIME (visual audit VA-29, by looking at each file
   * 2026-10-02). In the timeline's square a `wide` file kept its full height and a `single` file
   * its full width, so a wide picture moved only across and a tall one only down, and the other
   * number is 50. Since polish D4 (2026-10-05) the cut is the card's: about square on a phone and
   * wider than tall from 560px, where a tall file shows a band of its height and `down` decides
   * which band. The eight were looked at again in the cards on 2026-10-05 and kept.
   */
  focus?: readonly [x: number, y: number]
  /**
   * Set only where the original is narrower than the shape's widest file: the widths this photo's
   * original holds (never an upscale; `scripts/build-factory-photos.mjs` records each original's size).
   */
  widths?: readonly number[]
  /**
   * Wider files, written only for a photo the page also draws across the whole column, and offered
   * ONLY by that figure (`factoryPhotoImage(photo, { full: true })`): the factory gallery's closing
   * photo since 2026-10-26 (owner, "Building full width"). A 2x laptop asks 2,624 px of it in the
   * 1,312 px column, where the shape's widest file is 1,600. Every other place that shows the same
   * photo keeps its own files, so the home page's step 05 downloads nothing new.
   */
  fullWidths?: readonly number[]
  /**
   * Set only on a picture made by AI, and drawn under it as a visible label wherever it is shown
   * (`FactoryFigure`), never left to the alt text alone. The owner's rule of 2026-12-10: AI media
   * carry a caption on each picture (EU AI Act Art. 50(4)-(5): disclosed "at the latest at the time
   * of the first exposure"). The Russian twin has its own words.
   */
  aiLabel?: string
}

/** Drawn only by guides, never by the factory page: the three guide pictures of 2026-12-10. */
export const GUIDES_ONLY: ReadonlySet<string> = new Set([
  'pattern-screen',
  'design-class',
  'lab-samples-ai',
])

/**
 * The photos of `FACTORY_PHOTOS` the home page does not draw: the factory page's and the guides'
 * rooms of 2026-12-09. The home page keeps its nine; its tests read every other photo off it.
 */
export const OFF_HOME_PAGE: ReadonlySet<string> = new Set([
  'cutting',
  'sewing-machine',
  'sewing-closeup',
  'gsm-cutter',
  'specimen-rack',
  'embroidery',
  ...GUIDES_ONLY,
])

/**
 * Widths written per shape; the height follows from the file's ratio.
 *
 * ⚠️ SIZED FOR SHARP SCREENS AT THE WIDEST EACH PHOTO IS DRAWN (polish X16, 2026-10-05). Until then
 * the files stopped at 1,200 (wide) and 800 (tall), and the audit of 3 October measured the step
 * photos 1.4 times stretched on a sharp laptop. Since polish D4 a step card is up to 704 px wide
 * (`ORDER_STEP_SIZES`, as №01's photos, `HALF_COLUMN_SIZES`) and 753 px on an 834 px tablet, so a 2x
 * screen asks for up to 1,408 and 1,506 px. Wide files add 1,600. Tall files add 1,536, the
 * width two of their originals stop at, and 1,200 for 3x phones (a 350-390 px card asks 1,050-1,167),
 * which would otherwise skip from 800 to the 1,536 file. `src/factoryPhotos.test.ts` picks each
 * screen's file the way the browsers do and fails on a photo left short.
 */
export const FACTORY_PHOTO_WIDTHS: Record<FactoryPhotoShape, readonly number[]> = {
  wide: [640, 1200, 1600],
  single: [400, 800, 1200, 1536],
}

export const FACTORY_PHOTO_ASPECT: Record<FactoryPhotoShape, number> = {
  wide: 8 / 5,
  single: 4 / 5,
}

export const FACTORY_PHOTOS: readonly FactoryPhoto[] = [
  {
    slug: 'exterior',
    shape: 'wide',
    // №04's step 05 since 2026-10-17 (owner: the hero already shows the stitching floor). The
    // entrance and its glass tower stand at the middle of the file, measured on a 10% grid.
    focus: [50, 50],
    alt: 'A red-brick factory building with wide steps in front, under a cloudy sky.',
    caption: 'The DURUS INDUSTRIES building in Sialkot, where RUN APPAREL produces',
    // The gallery closes on it across the column; 3,200 is the widest 8:5 crop its 3,555x2,000
    // original holds (the crop is the full 2,000 px height).
    fullWidths: [2400, 3200],
  },
  {
    slug: 'solar-roof',
    shape: 'wide',
    // Its own words since 2026-10-16: "The same building from above" read only after the front of
    // the building, and the community and factory pages show this photo first or alone.
    alt: 'The works from above, the roof covered in solar panels.',
    caption: 'Solar panels across the roof',
  },
  {
    slug: 'showroom',
    shape: 'wide',
    // Right of centre: the rack, the two mannequins on the right and the RUN APPAREL wall behind them.
    focus: [90, 50],
    alt: 'Mannequins in black and blue compression wear in front of a concrete wall with the RUN APPAREL logo.',
    caption: 'Our showroom',
  },
  {
    slug: 'screen-printing',
    shape: 'single',
    // The printer's eyes and the squeegee in the same frame; the ink pots at the foot are the part given up.
    focus: [50, 25],
    alt: 'A printer pulls ink across a screen with a squeegee, pots of colored ink beside him.',
    caption: 'Screen printing',
  },
  {
    slug: 'stitching',
    shape: 'wide',
    // The middle rows of operators and the ZERO Defects sign; the crates in the corner are given up.
    focus: [60, 50],
    alt: 'Rows of sewing machines with operators in red shirts and red crates of cut pieces in the aisle.',
    caption: 'The stitching floor',
  },
  {
    slug: 'lab',
    shape: 'wide',
    // The technician at the color-viewing cabinet, the oven and the sample rack.
    focus: [55, 50],
    alt: 'Two technicians in lab coats at benches with a color-viewing cabinet and an oven.',
    caption: 'The testing lab',
  },
  {
    slug: 'tagging',
    shape: 'wide',
    // Both hands and the tag gun.
    focus: [55, 50],
    // Its original is 1,280 x 896, so the 1,600 file would be an upscale: a 2x laptop asks 1,248-1,408 (X16).
    widths: [640, 1200],
    alt: 'Hands fastening a tag to navy pants with a tag gun.',
    caption: 'Tagging',
  },
  {
    slug: 'final-check',
    shape: 'single',
    // Low: the jacket on the lit table and the sheets beside it, with the hanging jackets just above.
    focus: [50, 80],
    alt: 'A green track jacket laid on a lit table beside inspection sheets, more jackets hanging behind.',
    caption: 'Final check',
  },
  {
    slug: 'packing',
    shape: 'single',
    // The sewn label and the gloved hands; the top of the glove is the part given up.
    focus: [50, 20],
    // Its original's 4:5 crop is 1,245 px wide, so no 1,536 file: a 2x laptop asks 1,248-1,408 (X16).
    widths: [400, 800, 1200],
    alt: 'A gloved hand slides a black T-shirt with a RUN label into a clear bag.',
    caption: 'Packing',
  },
  // The factory page's new rooms (owner, 2026-12-09; `SOURCES` in the script says which file is
  // which). Shown by /inside-the-factory and the guides, never by an order step, so no `focus`;
  // `OFF_HOME_PAGE` lists them for the tests that read the home page.
  {
    slug: 'cutting',
    shape: 'wide',
    alt: 'A cutter in a face mask guides a straight-knife machine through a stack of striped fabric, a second cutter behind him.',
    caption: 'The cutting room',
  },
  {
    slug: 'sewing-machine',
    shape: 'wide',
    alt: 'An operator feeds a red garment through a white multi-needle sewing machine, red thread running from its cones.',
    caption: 'Machine floor',
  },
  {
    slug: 'sewing-closeup',
    shape: 'wide',
    alt: 'Hands guide black fabric under a sewing machine’s needle beside a blue work lamp.',
    caption: 'At the needle',
  },
  {
    slug: 'gsm-cutter',
    shape: 'wide',
    alt: 'A round blue cutter on a yellow pad that cuts a fixed area of fabric for weighing, labeled GSM cutter.',
    caption: 'Fabric weight',
  },
  {
    slug: 'specimen-rack',
    shape: 'single',
    alt: 'A metal rack of mesh shelves holding red, green and navy fabric specimens, labeled before process.',
    caption: 'Specimen rack',
  },
  {
    slug: 'embroidery',
    shape: 'single',
    // Its original's 4:5 crop is 794 px wide, so that is its widest file.
    widths: [400, 794],
    alt: 'An embroidery machine’s needle stitches two lime stripes onto dark olive fleece held in a hoop.',
    caption: 'Logo embroidery',
  },
  {
    // The order's "Approval" step, careers and the testing guide since 2026-12-24 (owner): it replaced a
    // picture of an inspector whose file is labelled as made by AI. He confirmed this one is real.
    slug: 'hand-inspection',
    shape: 'single',
    // The hands and the seam between them; the floor behind is the part given up.
    focus: [50, 60],
    // Its original's 4:5 crop is 882 px wide, so that is its widest file.
    widths: [400, 800, 882],
    alt: 'Hands check the seam of an olive hoodie on a white table, thread clippers beside it.',
    caption: 'Seam check',
  },
  // Three guide pictures (owner, 2026-12-10). Their words never name the 3D program (owner, same day:
  // no enterprise plan).
  {
    slug: 'pattern-screen',
    shape: 'wide',
    alt: 'A monitor shows a blue puffer jacket in 3D beside its flat pattern pieces, next to a black computer tower.',
    caption: 'Pattern on screen',
  },
  {
    // Not taken on our floor: drawn only beside general words about 3D software, never "On our floor".
    slug: 'design-class',
    shape: 'wide',
    alt: 'A designer at a computer works on a sweatshirt in 3D software, the garment on an avatar beside its flat pattern.',
    caption: '3D garment software',
  },
  {
    slug: 'lab-samples-ai',
    shape: 'wide',
    widths: [640, 1200],
    alt: 'AI illustration: two bagged fabric samples labeled for third-party lab testing, beside a lab test report on a clipboard.',
    caption: 'Samples for the lab',
    aiLabel: AI_LABEL,
  },
]

/**
 * THE WHOLE PICTURES (owner, 2026-11-05: "I do not want the images to be cut", and a photo as the
 * whole background of its screen, after Lando Norris, Awwwards Site of the Year 2025, and Scout
 * Motors). Six pictures kept in their original's own proportions, drawn by `PhotoStage.tsx`
 * `object-fit: contain` over a blurred, darkened copy of themselves, so nothing in a picture is
 * ever cut off and the screen is still all picture. Two kinds:
 *
 * - the two archive portraits on /about (real archive photographs, publish OK): Allah Ditta Ghafuree
 *   and M. Iqbal Sandal. One full screen each until 2026-12-24; since then each stands over its own
 *   generation, cut to one 4:5 frame in CSS so the four line up (owner, from the demo of version A).
 * - the four buyer pages' photos, one different picture each (`ORDER_PHOTO_BY_FAMILY`,
 *   `familyPages.ts`): the same pictures as `FACTORY_PHOTOS`' screen-printing, stitching, inspection
 *   and tagging, but whole where those are cut to 8:5 and 4:5. Their `alt` is those pictures' own.
 *
 * ⚠️ NO CAPTION, NO NEW WORDS on a portrait (the owner's 2026-10-05 rule: "remove all the image
 * names"); the `alt` is what a screen reader hears, in the spelling the page already prints
 * ("Ghafuree"). A test fails if a name here drifts from its generation's.
 *
 * ⚠️ `ratio` IS THE ORIGINAL'S SIZE IN PIXELS, so the file's shape is exact, never rounded to a tidy
 * 4:5. `scripts/build-factory-photos.mjs` (`WHOLE_SOURCES`) writes `/factory/<slug>-<width>.webp`
 * at these widths and refuses an upscale; `factoryPhotos.test.ts` fails a missing file, a file of
 * another shape, or a list that disagrees with the script. Allah Ditta Ghafuree's original is 1156
 * px wide, so on a sharp laptop his picture is a little soft: the owner's file, not a choice.
 */
export type WholePhoto = {
  slug: string
  /** The original's width and height in pixels; every file has exactly this shape. */
  ratio: readonly [width: number, height: number]
  widths: readonly number[]
  alt: string
  /** As `FactoryPhoto.aiLabel`; drawn small at the foot of the words' panel (`PhotoStage.tsx`). */
  aiLabel?: string
}

const altOf = (slug: string) => FACTORY_PHOTOS.find((photo) => photo.slug === slug)?.alt ?? ''

export const WHOLE_PHOTOS: readonly WholePhoto[] = [
  {
    slug: 'portrait-ghafuree',
    ratio: [1156, 1548],
    widths: [400, 800, 1156],
    alt: 'Black-and-white portrait of Allah Ditta Ghafuree.',
  },
  {
    slug: 'portrait-sandal',
    ratio: [3780, 2834],
    widths: [400, 800, 1600, 2400],
    alt: 'Black-and-white portrait of M. Iqbal Sandal.',
  },
  {
    slug: 'whole-hand-inspection',
    ratio: [888, 1102],
    widths: [400, 888],
    alt: altOf('hand-inspection'),
  },
  {
    slug: 'whole-stitching',
    ratio: [4875, 2403],
    widths: [640, 1280, 1920, 2560],
    alt: altOf('stitching'),
  },
  {
    slug: 'whole-tagging',
    ratio: [1280, 896],
    widths: [640, 1280],
    alt: altOf('tagging'),
  },
  // The soccer-ball guide's "On our floor" (2026-11-05): RUN's hand-stitching hall, whole, with two
  // marks that are not RUN's blurred (`WHOLE_SOURCES` in the script says which and why).
  {
    slug: 'whole-ball-stitching',
    ratio: [5482, 4000],
    widths: [640, 1280, 1920, 2560],
    alt: 'Rows of workers stitching soccer balls by hand at white benches in a long, bright hall.',
  },
  // The testing lab whole, beside the certificates on /about (2026-12-24): `WHOLE_SOURCES` says why.
  {
    slug: 'whole-lab',
    ratio: [2141, 1205],
    widths: [640, 1280, 1600, 2141],
    alt: altOf('lab'),
  },
  // /about's old leather ball (owner, 2026-12-24). Its age is not known, so it never stands beside a
  // year, and the page says so on the picture (`balls.note`, aboutPages.ts).
  {
    slug: 'whole-old-ball',
    ratio: [1211, 1121],
    widths: [400, 800],
    alt: 'An old brown leather football on a small stand.',
  },
  // Three guide photos (owner, 2026-11-19), each the whole background of the section that names it:
  // the yarn guide's spun and filament cones, the outerwear guide's taped seams, the labels guide's
  // three label kinds. The files are the owner's screenshots; `WHOLE_SOURCES` in the script says
  // why, and what the owner chose to keep in two of them.
  {
    slug: 'whole-yarn-cones',
    ratio: [2302, 1536],
    widths: [640, 1280, 1920, 2302],
    alt: 'A cone of spun cotton yarn beside a cone of filament polyester yarn, each labeled with its count.',
  },
  {
    slug: 'whole-taped-seams',
    ratio: [2302, 1536],
    widths: [640, 1280, 1920, 2302],
    alt: 'The inside of a jacket laid open: stitched seams with no tape on one side, seams sealed with tape on the other.',
  },
  {
    slug: 'whole-neck-labels',
    ratio: [2070, 1544],
    widths: [640, 1280, 2070],
    alt: 'Three RUN APPAREL neck labels side by side: a woven label, a printed satin label and a tagless label printed inside the collar.',
  },
  // Three buyer pages' garment photos (owner, 2026-12-09), each the whole background of "How an
  // order works" on its page (`ORDER_PHOTO_BY_FAMILY`). Two originals are small, so their widest
  // file is the original's own width (`WHOLE_SOURCES` in the script).
  {
    slug: 'whole-print-sweatshirt',
    ratio: [1172, 654],
    widths: [640, 1172],
    alt: 'A printer lifts a screen off a dark olive sweatshirt, a lime logo freshly printed on its front.',
  },
  {
    slug: 'whole-stretch',
    ratio: [2496, 1664],
    widths: [640, 1280, 1920, 2496],
    alt: 'Two hands stretch the chest of a sage long-sleeve sports top printed with the RUN logo.',
    aiLabel: AI_LABEL,
  },
  {
    slug: 'whole-finished-hoodies',
    ratio: [766, 952],
    widths: [400, 766],
    alt: 'Two folded stacks of finished sweatshirts, olive and cream, beside an open carton on a packing table.',
  },
]

/** The archive portraits on /about, in the order of the generations they belong to. */
export const ABOUT_PORTRAITS = ['portrait-ghafuree', 'portrait-sandal'] as const

export function wholePhoto(slug: string): WholePhoto {
  const photo = WHOLE_PHOTOS.find((entry) => entry.slug === slug)
  if (!photo) throw new Error(`factoryPhotos: no whole photo "${slug}"`)
  return photo
}

/**
 * What a stage's `<img>` of `photo` carries. `sizes` is how wide it draws: the screen's width below
 * 900 px (the stage takes the picture's own shape there), and above it the width its height allows,
 * `min(100vw, height-of-screen x ratio)`, since `contain` fits the whole picture in a screen-high
 * box. The smallest file is `src`, the reserved size and the blurred backdrop's source.
 */
export function wholePhotoImage(photo: WholePhoto): {
  src: string
  srcSet: string
  sizes: string
  width: number
  height: number
} {
  const [ow, oh] = photo.ratio
  const smallest = photo.widths[0] ?? ow
  return {
    src: `/factory/${photo.slug}-${smallest}.webp`,
    srcSet: photo.widths.map((w) => `/factory/${photo.slug}-${w}.webp ${w}w`).join(', '),
    sizes: `(max-width: 899px) 100vw, min(100vw, ${((ow / oh) * 100).toFixed(1)}svh)`,
    width: smallest,
    height: Math.round((smallest * oh) / ow),
  }
}

/**
 * The home page hero (owner, 2026-09-29: a factory photo under the headline) — the stitching
 * floor, cut twice by `scripts/build-factory-photos.mjs`: 16:9 for wide screens and 4:5 for
 * phones, so a phone never downloads a 2:1 panorama to show its middle.
 *
 * ⚠️ IT IS THE PAGE'S LARGEST PAINT, so it loads eagerly with high fetch priority on the
 * `<img>` itself (never a `<link rel=preload>`: `e2e/perfBudgets.spec.ts` pins one preload per
 * page), and `factoryPhotos.test.ts` holds the files a first visit downloads under 180 KB.
 */
export type HeroShape = 'heroWide' | 'heroTall'

export const HERO_SHAPES: readonly HeroShape[] = ['heroWide', 'heroTall']

export const HERO_PHOTO = {
  alt: 'Rows of sewing machines on the stitching floor, operators in red shirts at work, red crates of cut pieces in the aisle.',
  widths: { heroWide: [1280, 1440, 1600, 1920, 2560], heroTall: [640, 1080] },
  aspect: { heroWide: 16 / 9, heroTall: 4 / 5 },
} as const satisfies {
  alt: string
  widths: Record<HeroShape, readonly number[]>
  aspect: Record<HeroShape, number>
}

const HERO_FILE: Record<HeroShape, string> = { heroWide: 'hero-wide', heroTall: 'hero-tall' }

/**
 * `/factory/hero-wide-<width>.webp` or `/factory/hero-tall-<width>.webp`. Both also exist as
 * `.avif`: the tall (phone) crops since 2026-09-29 (36–43% lighter, the phone's largest paint), the
 * wide crops since 2026-11-04 (13–35% lighter at the same SSIM).
 */
export function heroPhotoSrc(
  shape: HeroShape,
  width: number,
  format: 'webp' | 'avif' = 'webp',
): string {
  return `/factory/${HERO_FILE[shape]}-${width}.${format}`
}

/**
 * The contact page hero (owner, 2026-09-29: "the image in contact page must also be in the
 * background of hero section, similar to home page") — the showroom, in the same two crops and
 * under the same ink wash as the home hero (`.site-hero--photo`).
 *
 * ⚠️ NO 2560 CROP. The showroom original is 2000x1400, so a 2560-wide file would be an upscale:
 * more bytes, no more detail. A 2560 screen takes the 1920 file, softened further by the wash.
 */
export const CONTACT_HERO_PHOTO = {
  alt: 'The RUN APPAREL showroom: mannequins in black and blue compression wear and rails of garments in front of a concrete wall with the RUN APPAREL logo.',
  widths: { heroWide: [1280, 1440, 1600, 1920], heroTall: [640, 1080] },
} as const satisfies { alt: string; widths: Record<HeroShape, readonly number[]> }

const CONTACT_HERO_FILE: Record<HeroShape, string> = {
  heroWide: 'contact-hero-wide',
  heroTall: 'contact-hero-tall',
}

/** `/factory/contact-hero-wide-<width>.webp` or `…-tall-<width>.webp`; every crop in `.avif` too. */
export function contactHeroSrc(
  shape: HeroShape,
  width: number,
  format: 'webp' | 'avif' = 'webp',
): string {
  return `/factory/${CONTACT_HERO_FILE[shape]}-${width}.${format}`
}

/**
 * The /about hero (owner's version A, 2026-12-24): the front of the works, from his panorama. A 5:2 band
 * for a computer and a square of the entrance for a phone (`ABOUT_HERO_SOURCES` in the script). It is the
 * page's largest paint. Until that day it was another photo of the same building, in the home hero's crops.
 */
export const ABOUT_HERO_PHOTO = {
  alt: 'A red-brick factory building with wide steps in front, under a cloudy sky.',
  widths: { heroWide: [1280, 1600, 1920, 2560, 3200], heroTall: [640, 760, 1200, 1600] },
  aspect: { heroWide: 5 / 2, heroTall: 1 },
} as const satisfies {
  alt: string
  widths: Record<HeroShape, readonly number[]>
  aspect: Record<HeroShape, number>
}

/** "What we make" on /about: `/factory/<slug>-<width>`, each garment whole on a clear 4:5 ground. */
export const MAKE_PICTURE_WIDTHS = [240, 480] as const
export const MAKE_PICTURE_ASPECT = 4 / 5

/**
 * The order step card's own crops (2026-11-11, owner: "Yes, tall copies"), for the eight step
 * photos: `phone` (3:5) for a screen at most 3:5, `card` (9:10, wide photos only) for the other
 * cards. Each is the slice the card already showed, at the original's full detail;
 * `scripts/build-factory-photos.mjs` (`STEP_CROPS`) says how it is cut and writes
 * `/factory/<slug>-<kind>-<width>.webp` at exactly these widths, which the unit test holds equal.
 *
 * ⚠️ A LIST OF ITS OWN, NOT A FIELD ON `FACTORY_PHOTOS`: /press offers that list as it is, and its
 * "last changed" date is a fingerprint of it (`pageDates.test.ts`). These files are the home page's,
 * so /press does not offer them for download and its date does not change because of them. Since
 * 28 Nov 2026 the phone cuts are also the company pages' hero on a phone (`CompanyPhotoHero`:
 * careers, press and community open on their photo as the whole background).
 */
export const STEP_CROP_WIDTHS: Readonly<
  Record<string, { phone: readonly number[]; card?: readonly number[] }>
> = {
  showroom: { phone: [480, 750], card: [800, 1125] },
  lab: { phone: [480, 723], card: [800, 1085] },
  'screen-printing': { phone: [480, 800, 1152] },
  'hand-inspection': { phone: [480, 661] },
  exterior: { phone: [480, 800, 1200], card: [800, 1200, 1600, 1800] },
  'final-check': { phone: [480, 800, 1200, 1344] },
  packing: { phone: [480, 800, 934] },
  tagging: { phone: [480], card: [720] },
}

/** The order step crops' shapes, as width/height (`STEP_CROP_WIDTHS`). */
export const STEP_CROP_ASPECT = { phone: 3 / 5, card: 9 / 10 } as const

/** `/factory/<slug>-<kind>-<width>.webp`: an order step's own crop. */
export function stepPhotoSrc(photo: FactoryPhoto, kind: 'phone' | 'card', width: number): string {
  return `/factory/${photo.slug}-${kind}-${width}.webp`
}

/** A step crop's `srcSet`, or null where the photo has none of that kind. */
export function stepPhotoSrcSet(photo: FactoryPhoto, kind: 'phone' | 'card'): string | null {
  const widths = STEP_CROP_WIDTHS[photo.slug]?.[kind]
  if (!widths?.length) return null
  return widths.map((width) => `${stepPhotoSrc(photo, kind, width)} ${width}w`).join(', ')
}

const ABOUT_HERO_FILE: Record<HeroShape, string> = {
  heroWide: 'works-front-wide',
  heroTall: 'works-front-tall',
}

/** `/factory/works-front-wide-<width>.webp` or `…-tall-<width>.webp`; every crop in `.avif` too. */
export function aboutHeroSrc(
  shape: HeroShape,
  width: number,
  format: 'webp' | 'avif' = 'webp',
): string {
  return `/factory/${ABOUT_HERO_FILE[shape]}-${width}.${format}`
}

/** `/factory/<slug>-<width>.webp`, the path `public/` serves it at. */
export function factoryPhotoSrc(photo: FactoryPhoto, width: number): string {
  return `/factory/${photo.slug}-${width}.webp`
}

/** The widths written for `photo`: its shape's, or its own where the original stops short. */
export function factoryPhotoWidths(photo: FactoryPhoto): readonly number[] {
  return photo.widths ?? FACTORY_PHOTO_WIDTHS[photo.shape]
}

/** Every width written for `photo`: its own, then the wider ones a full-width figure offers. */
export function factoryPhotoFileWidths(photo: FactoryPhoto): readonly number[] {
  return [...factoryPhotoWidths(photo), ...(photo.fullWidths ?? [])]
}

/**
 * What an `<img>` of `photo` carries: every width to choose from, and the smallest as `src` and as
 * the reserved size (only its ratio matters there). The page names the `sizes`, as only the page
 * knows how wide it draws the photo.
 */
export function factoryPhotoImage(
  photo: FactoryPhoto,
  { full = false }: { full?: boolean } = {},
): {
  src: string
  srcSet: string
  width: number
  height: number
} {
  const widths = full ? factoryPhotoFileWidths(photo) : factoryPhotoWidths(photo)
  const smallest = widths[0] ?? FACTORY_PHOTO_WIDTHS[photo.shape][0] ?? 0
  return {
    src: factoryPhotoSrc(photo, smallest),
    srcSet: widths.map((width) => `${factoryPhotoSrc(photo, width)} ${width}w`).join(', '),
    width: smallest,
    height: Math.round(smallest / FACTORY_PHOTO_ASPECT[photo.shape]),
  }
}

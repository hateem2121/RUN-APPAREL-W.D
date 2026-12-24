#!/usr/bin/env node
/**
 * Builds the home page's factory photos (OI-3) from the owner's originals: the building and its
 * roof in №01, one photo per step of "How an order works" in №04. (The "Inside the factory" strip
 * they were first made for was removed on 2026-10-02, owner's choice, visual audit VA-29/VA-34.)
 *
 * ⚠️ THE ORIGINALS NEVER ENTER THE REPOSITORY. They live in the owner's own folder on their
 * Mac (1,280–4,875 px wide, up to 8.7 MB each, measured 2026-10-05; each source's `original`
 * below) and this repo is public; only the web-sized,
 * pre-cropped WebPs this writes are committed, under `apps/cms/public/factory/`.
 *
 * ⚠️ EACH PICTURE IS CROPPED TO ITS TILE HERE, NOT BY `object-fit` IN THE BROWSER. The
 * originals are 0.55:1 portraits and 2:1 panoramas; the tiles are 4:5 and 8:5. Letting CSS
 * crop would ship a 1280×2347 portrait to fill a 490×612 box — four times the bytes for
 * pixels nobody sees. `focus` is where the subject sits in the original, as fractions of its
 * width and height, chosen by looking at each picture (2026-09-25).
 *
 * Output carries no metadata: sharp drops EXIF/XMP unless asked to keep it, the same for
 * every picture, which is ordinary web optimisation.
 *
 * Usage:
 *   node scripts/build-factory-photos.mjs "<folder with the originals>" [slug ...]
 * With slugs, only those pictures are written; without, every one.
 * The page's list, captions and alt text: apps/cms/src/lib/factoryPhotos.ts. Its unit test
 * fails if a file this should have written is missing or the wrong size.
 */
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

/**
 * Tile shapes, as width/height, and the widths written for each: the page's `FACTORY_PHOTO_WIDTHS`
 * says why these (polish X16 added 1,600 wide and 1,200 + 1,536 tall for sharp screens).
 */
export const SHAPES = {
  wide: { aspect: 8 / 5, widths: [640, 1200, 1600] },
  single: { aspect: 4 / 5, widths: [400, 800, 1200, 1536] },
  // The home page hero (owner, 2026-09-29): wide screens, and phones.
  heroWide: { aspect: 16 / 9, widths: [1280, 1920, 2560] },
  heroTall: { aspect: 4 / 5, widths: [640, 1080] },
  // The /about hero (owner's version A, 2026-12-24): a band on a computer, a square on a phone.
  worksWide: { aspect: 5 / 2, widths: [1280, 1600, 1920, 2560, 3200] },
  worksTall: { aspect: 1, widths: [640, 760, 1200, 1600] },
}

/**
 * The AVIF quality per hero shape. The wide crops' 55 was measured on 4 Nov 2026 against the
 * originals (SSIM on luma, 11 px Gaussian window): the smallest quality at which all eight wide
 * crops score at least as well as their WebP (0.950–0.969). At 45, three scored below it; at 55 the
 * eight weigh 838 KB against the WebPs' 1,043 KB. A crop shifted by 8 px scored 0.65, so the score
 * sees a wrong crop.
 */
export const AVIF_QUALITY = { heroTall: 45, heroWide: 55, worksWide: 55, worksTall: 55 }

/**
 * The hero's two crops of the stitching floor (a 4875x2403 original). The tall crop sits right
 * of centre, where the nearest operators are, so a phone shows people rather than crates.
 * Their files are `hero-wide-<w>.webp` / `hero-tall-<w>.webp` (`heroPhotoSrc` in the page's list).
 *
 * ⚠️ `original` IS THE ORIGINAL'S SIZE IN PIXELS, on every source here (measured 2026-10-05, polish
 * X16): no file may be wider than the original's crop (an upscale is bytes with no detail in them),
 * and `factoryPhotos.test.ts` checks every width against it without the originals, which never
 * enter this public repository. `main()` stops if an original no longer has the size recorded.
 */
export const HERO_SOURCES = [
  {
    slug: 'hero-wide',
    file: 'Apparel Stitching Department.png',
    original: [4875, 2403],
    shape: 'heroWide',
    // 1,440 and 1,600 since 18 Dec 2026 (visual audit theme F): a laptop 1,281-1,600 px wide at 1x
    // took the 1,920 file, 114 KB of AVIF, where the 1,440 one is 79 KB and the 1,600 one 90 KB.
    widths: [1280, 1440, 1600, 1920, 2560],
    focus: [0.55, 0.5],
  },
  {
    slug: 'hero-tall',
    file: 'Apparel Stitching Department.png',
    original: [4875, 2403],
    shape: 'heroTall',
    focus: [0.68, 0.55],
  },
]

/**
 * The contact hero's two crops of the showroom (a 2000x1400 original), in the home hero's
 * shapes but with `widths` of their own: nothing past the original's 2000px, so no upscale.
 * The tall crop sits right of centre, on the blue top and the logo on the wall.
 */
export const CONTACT_HERO_SOURCES = [
  {
    slug: 'contact-hero-wide',
    file: "RUN's Showroom.png",
    original: [2000, 1400],
    shape: 'heroWide',
    // 1,440 and 1,600 since 18 Dec 2026, as the home hero's: 78 KB of AVIF at 1,920, 51 at 1,440.
    widths: [1280, 1440, 1600, 1920],
    // As high as the crop goes: any lower and the logo on the wall loses its top (looked at).
    focus: [0.5, 0.4],
  },
  {
    slug: 'contact-hero-tall',
    file: "RUN's Showroom.png",
    original: [2000, 1400],
    shape: 'heroTall',
    widths: [640, 1080],
    focus: [0.74, 0.5],
  },
]

/**
 * The /about hero's two crops of the works (owner's version A, 2026-12-24), from the owner's panorama of
 * the front, 11,136 px wide: 5:2 for the band a computer shows, and a square of the entrance, its name
 * over the door, for a phone. Named for what they show and not `about-hero-*`, the crops of the other
 * photo until that day: browsers keep `/factory/*` for a long time, so an old name could show an old file.
 */
export const ABOUT_HERO_SOURCES = [
  {
    slug: 'works-front-wide',
    // The space is the file's own name.
    file: ' .png',
    original: [11136, 2529],
    shape: 'worksWide',
    focus: [0.5, 0.5],
  },
  {
    slug: 'works-front-tall',
    file: ' .png',
    original: [11136, 2529],
    shape: 'worksTall',
    focus: [0.497, 0.5],
  },
]

/**
 * The six garments of "What we make" on /about (owner's version A, 2026-12-24): the studio pictures the
 * site already shows on the garments' own pages, so they come from there and not from the owner's
 * folder. Each is fitted whole on a clear 4:5 ground, so six cards line up whatever a garment's shape.
 */
export const MAKE_SOURCES = [
  { slug: 'make-teamwear', file: 'r-vpj-blue-render.webp' },
  { slug: 'make-football-kits', file: 'r-avn-black-render.webp' },
  { slug: 'make-activewear', file: 'r-kss-citron-render.webp' },
  { slug: 'make-casual-wear', file: 'r-cch-blush-render.webp' },
  { slug: 'make-outerwear', file: 'r-kmj-lime-render.webp' },
  { slug: 'make-soccer-balls', file: 'kaizen-aqua-render.webp' },
]
export const MAKE_WIDTHS = [240, 480]
const MAKE_ORIGIN = 'https://media.wear-run.com/'

/**
 * THE ORDER STEPS' OWN CROPS (2026-11-11, owner: "Yes, tall copies"). A step's card is about the
 * screen's height and the photo fills it (`object-fit: cover`), so on a phone a wide file showed a
 * narrow slice of itself, stretched 2-3.5x (site check of 11 Nov). These are that same slice, cut
 * from the original at the card's shape:
 *
 * - `phone`, 3:5, for a screen at most 3:5 (a phone held upright, where a card is ~0.46:1);
 * - `card`, 9:10, for the rest of the cards (a tablet held upright, and half a laptop's width,
 *   0.67-0.9:1), wide photos only: a 4:5 photo's own files already fit those.
 *
 * ⚠️ THE SLICE IS TODAY'S, NOT A NEW CHOICE. Each crop keeps the step file's full height and sits
 * where `object-position` put the card's window in that file: `left = file.left + (file.width -
 * crop.width) × across`, with `across` the page's own focus (`STEP_VIEW` = `FACTORY_PHOTOS` focus
 * ÷ 100, which `factoryPhotos.test.ts` holds equal). Because that is linear, the page keeps the same
 * `object-position` and a narrower card shows exactly the window it showed before.
 */
export const STEP_CROPS = {
  phone: { aspect: 3 / 5, widths: [480, 800, 1200] },
  card: { aspect: 9 / 10, widths: [800, 1200, 1600] },
}

/** Across, as a fraction: the page's `focus[0]` for each step photo (lib/factoryPhotos.ts). */
export const STEP_VIEW = {
  showroom: 0.9,
  lab: 0.55,
  'screen-printing': 0.5,
  inspection: 0.5,
  exterior: 0.5,
  'final-check': 0.5,
  packing: 0.5,
  tagging: 0.55,
}

/**
 * The crop box and widths of a step photo's `kind` crop, or null where it has none (a 4:5 photo's
 * `card`). The widths are the kind's list up to the crop's width, then the crop's own width when
 * it is wider still: every file is as sharp as the original allows, and none is an upscale.
 */
export function stepCrop(source, kind) {
  if (kind === 'card' && source.shape !== 'wide') return null
  const file = cropBox(
    source.original[0],
    source.original[1],
    SHAPES[source.shape].aspect,
    source.focus,
  )
  const width = Math.round(file.height * STEP_CROPS[kind].aspect)
  const left = Math.round(file.left + (file.width - width) * STEP_VIEW[source.slug])
  const box = { left, top: file.top, width, height: file.height }
  const listed = STEP_CROPS[kind].widths.filter((w) => w <= width)
  const widths = listed.at(-1) === width ? listed : [...listed, width]
  return { box, widths }
}

/**
 * THE WHOLE PICTURES (owner, 2026-11-05: "I do not want the images to be cut", and the photo as
 * the whole background of its screen). Each is resized and NEVER cropped: the file keeps the
 * original's own proportions, and the page draws it `object-fit: contain` over its own blurred
 * extension (`PhotoStage.tsx`). Two kinds:
 *
 * - the two archive portraits on the /about page, one full screen each (real archive photographs,
 *   publish OK; both are black and white already, saturation 0.0 and 1.5 of 255, measured
 *   2026-11-05, so nothing is converted). Allah Ditta Ghafuree's original is 1156 px wide, so his
 *   widest file is that and no wider (an upscale is bytes with no detail in them).
 * - the four buyer pages' photos, the same pictures as `SOURCES` above but whole: those are cut to
 *   8:5 and 4:5, these keep the original's shape (screen printing and inspection are 0.545:1,
 *   the stitching floor 2.03:1, tagging 1.43:1).
 *
 * `original` is the original's size, checked as for every source here; `widths` never pass it.
 * The smallest width is also the page's blurred backdrop, so it is kept small.
 */
export const WHOLE_SOURCES = [
  {
    slug: 'portrait-ghafuree',
    file: 'Allah Ditta Gafuree Image.png',
    original: [1156, 1548],
    widths: [400, 800, 1156],
  },
  {
    slug: 'portrait-sandal',
    file: 'IQBAL SANDAL.png',
    original: [3780, 2834],
    widths: [400, 800, 1600, 2400],
  },
  {
    slug: 'whole-inspection',
    file: 'QC.png',
    original: [1536, 2816],
    widths: [400, 800, 1536],
  },
  {
    slug: 'whole-stitching',
    file: 'Apparel Stitching Department.png',
    original: [4875, 2403],
    widths: [640, 1280, 1920, 2560],
  },
  {
    slug: 'whole-tagging',
    file: 'Tagging Department.png',
    original: [1280, 896],
    widths: [640, 1280],
  },
  /*
   * The soccer-ball guide's stitching hall (owner, 2026-11-05: the photo is RUN's and its people
   * agreed). Kept whole, so two marks that are not RUN's stay in frame: a red emblem on boxes at the
   * bottom right and a poster and notice on a pillar at the top right, both unreadable. The owner
   * chose "Whole, blur the two marks" (2026-11-05), so `blur` softens exactly those boxes, given as
   * fractions of the original's width and height and found by looking at full-size crops.
   */
  {
    slug: 'whole-ball-stitching',
    file: 'Soccer stitching Center.png',
    original: [5482, 4000],
    widths: [640, 1280, 1920, 2560],
    // The first box reaches 0.90 across: at 0.87 a red shape at its right edge stayed sharp (looked
    // at in the built file).
    blur: [
      [0.75, 0.84, 0.9, 1],
      [0.91, 0.13, 1, 0.26],
    ],
  },
  // The testing lab whole, for the half screen it fills on /about (2026-12-24): the 8:5 cut of the same
  // original stops at 1,600 px, which a sharp laptop stretched 1.3 times there.
  {
    slug: 'whole-lab',
    file: 'apparel lab 2016@0.5x.png',
    original: [2141, 1205],
    widths: [640, 1280, 1600, 2141],
  },
  // /about's old leather ball (owner, 2026-12-24). Of his two, the one with no maker's name on it: the
  // other is stamped "ARIEL", which a buyer could read as a claim about whose ball it is.
  {
    slug: 'whole-old-ball',
    file: 'Vintage Soccer Ball 2.png',
    original: [1211, 1121],
    // No wider: it is drawn 390px at most, and its 1,211px AVIF came out heavier than the WebP.
    widths: [400, 800],
  },
  /*
   * Three guide photos (owner, 2026-11-19). The owner has no camera originals of these, so the
   * files are the screenshots they keep (2,070–2,302 px wide; "use the screenshots"), and no width
   * passes that. Two are used knowingly as they are: the labels photo prints "EST. 1992" on the
   * woven label while /about dates RUN later (owner: "Use it as it is"), and the seam photo carries
   * its own captions and arrows (owner: "Use it as it is"). The same day the owner ruled out a
   * cutting-line picture that was made with AI, so only these three are here.
   */
  {
    slug: 'whole-yarn-cones',
    file: 'spun cotton vs filament polyester yarn cone.png',
    original: [2302, 1536],
    widths: [640, 1280, 1920, 2302],
  },
  {
    slug: 'whole-taped-seams',
    file: 'Seam vs No Seam.png',
    original: [2302, 1536],
    widths: [640, 1280, 1920, 2302],
  },
  {
    slug: 'whole-neck-labels',
    file: 'Different Neck Labels.png',
    original: [2070, 1544],
    widths: [640, 1280, 2070],
  },
  /*
   * Three buyer pages' garment photos (owner, 2026-12-09), replacing the room photos that
   * `ORDER_PHOTO_BY_FAMILY` waited to swap "when garment-specific photos exist". The owner ruled the
   * same day that every file in the media folder counts as real media. Two originals are small
   * (766 and 1,172 px wide), so their widest file is the original's own width, as for Ghafuree's
   * portrait: a little soft on a sharp laptop, the owner's file and not a choice.
   */
  {
    slug: 'whole-print-sweatshirt',
    file: 'Screen Printing 1.png',
    original: [1172, 654],
    widths: [640, 1172],
  },
  {
    slug: 'whole-stretch',
    file: 'Stretch.jpeg',
    original: [2496, 1664],
    widths: [640, 1280, 1920, 2496],
  },
  {
    slug: 'whole-finished-hoodies',
    file: 'Finished Pcs at Packaging.png',
    original: [766, 952],
    widths: [400, 766],
  },
]

/**
 * The photos /about draws, which it offers in AVIF before the WebP (2026-12-24): nineteen pictures
 * where the page had three, so each is as light as it can be. Quality 50, measured that day against the
 * originals as the hero crops were: every one scores its WebP's SSIM or better (the stitching floor
 * 0.0006 under), at about three quarters of the bytes. The hero's own crops need 55: at 45 the phone's
 * scored 0.926 against the WebP's 0.956, and no wash hides it.
 */
export const ABOUT_AVIF = [
  'whole-stitching',
  'sewing-machine',
  'cutting',
  'packing',
  'solar-roof',
  'portrait-ghafuree',
  'portrait-sandal',
  'showroom',
  'whole-old-ball',
  'whole-ball-stitching',
  'whole-lab',
]
const ABOUT_AVIF_QUALITY = 50

/** How strongly a `blur` box is softened, in pixels of the original (5,482 px wide for the hall). */
const BLUR_SIGMA = 40
/** How far a box's edge fades, in pixels of the original: a hard edge read as a pasted patch. */
const BLUR_FEATHER = 30

/**
 * The original with each `blur` box softened, as one PNG in memory: the original file is never
 * written to, and the web sizes are cut from this. A box is `[left, top, right, bottom]` as
 * fractions of the original's width and height. The blurred copy shows through a mask of the boxes
 * whose edges are themselves blurred, so each box fades into the photo instead of ending in a line.
 */
async function withBlurs(sharp, path, boxes, width, height) {
  const blurred = await sharp(path).blur(BLUR_SIGMA).png().toBuffer()
  const rects = boxes
    .map(([x0, y0, x1, y1]) => {
      const x = Math.round(x0 * width)
      const y = Math.round(y0 * height)
      const w = Math.round((x1 - x0) * width)
      const h = Math.round((y1 - y0) * height)
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff"/>`
    })
    .join('')
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
      `<filter id="f"><feGaussianBlur stdDeviation="${BLUR_FEATHER}"/></filter>` +
      `<g filter="url(#f)">${rects}</g></svg>`,
  )
  const patch = await sharp(blurred)
    .ensureAlpha()
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer()
  return sharp(path)
    .composite([{ input: patch }])
    .png()
    .toBuffer()
}

/*
 * Two originals are narrower than their shape's widest file, so they list their own `widths`
 * (polish X16): the tagging floor (1280x896, an 8:5 crop 1,280 wide, so no 1,600) and packing
 * (1568x1556, a 4:5 crop 1,245 wide, so no 1,536).
 */
export const SOURCES = [
  {
    slug: 'exterior',
    file: 'factory exterior image.png',
    original: [3555, 2000],
    shape: 'wide',
    // For the factory gallery's full-width closing photo only (`fullWidths`, lib/factoryPhotos.ts).
    fullWidths: [2400, 3200],
    focus: [0.5, 0.6],
  },
  {
    slug: 'solar-roof',
    file: 'Factory Solar.png',
    original: [3500, 2000],
    shape: 'wide',
    focus: [0.5, 0.5],
  },
  {
    slug: 'showroom',
    file: "RUN's Showroom.png",
    original: [2000, 1400],
    shape: 'wide',
    focus: [0.5, 0.55],
  },
  {
    slug: 'screen-printing',
    file: 'SCREEN PRINTING.png',
    original: [1536, 2816],
    shape: 'single',
    focus: [0.5, 0.45],
  },
  {
    slug: 'inspection',
    file: 'QC.png',
    original: [1536, 2816],
    shape: 'single',
    focus: [0.5, 0.5],
  },
  {
    slug: 'stitching',
    file: 'Apparel Stitching Department.png',
    original: [4875, 2403],
    shape: 'wide',
    focus: [0.5, 0.5],
  },
  {
    slug: 'lab',
    file: 'apparel lab 2016@0.5x.png',
    original: [2141, 1205],
    shape: 'wide',
    focus: [0.55, 0.5],
  },
  {
    slug: 'tagging',
    file: 'Tagging Department.png',
    original: [1280, 896],
    shape: 'wide',
    widths: [640, 1200],
    focus: [0.5, 0.5],
  },
  {
    slug: 'final-check',
    file: 'QC2.png',
    original: [1792, 2560],
    shape: 'single',
    focus: [0.5, 0.6],
  },
  {
    slug: 'packing',
    file: 'Packaging-Department.png',
    original: [1568, 1556],
    shape: 'single',
    widths: [400, 800, 1200],
    focus: [0.55, 0.5],
  },
  /*
   * The factory page's new rooms (owner, 2026-12-09). Four are the owner's Nikon camera originals:
   * the cutting room, which fills the Cutting stage that had a drawn panel since 2026-10-09 (the
   * AI-made cutting picture stays out, ruled out 2026-11-19); a sewing machine and a hand at the
   * needle; the GSM cutter and the lab's specimen rack. Two are the owner's own smaller files, so
   * their widths stop at what each 4:5 crop holds (794 and 882 px).
   */
  {
    slug: 'cutting',
    file: 'DSC_0104.jpg',
    original: [4928, 3264],
    shape: 'wide',
    focus: [0.45, 0.5],
  },
  {
    slug: 'sewing-machine',
    file: 'DSC_2148.JPG',
    original: [3696, 2448],
    shape: 'wide',
    focus: [0.5, 0.5],
  },
  {
    slug: 'sewing-closeup',
    file: 'DSC_2150.JPG',
    original: [3696, 2448],
    shape: 'wide',
    focus: [0.5, 0.5],
  },
  {
    slug: 'gsm-cutter',
    file: 'DSC_0282.JPG',
    original: [4928, 3264],
    shape: 'wide',
    focus: [0.5, 0.55],
  },
  {
    slug: 'specimen-rack',
    file: 'DSC_0283.JPG',
    original: [3264, 4928],
    shape: 'single',
    focus: [0.5, 0.5],
  },
  {
    slug: 'embroidery',
    file: 'Embroidery.png',
    original: [794, 992],
    shape: 'single',
    widths: [400, 794],
    focus: [0.5, 0.5],
  },
  {
    slug: 'hand-inspection',
    file: 'Quality Inspection.png',
    original: [888, 1102],
    shape: 'single',
    widths: [400, 800],
    focus: [0.5, 0.5],
  },
  // Three guide pictures (owner, 2026-12-10, "use as is" / "we own the rights" / "AI illustration").
  {
    slug: 'pattern-screen',
    // The owner's iPhone 14 Pro photo (`Digital Pattern.heic`, 7807x3951). sharp's prebuilt libvips
    // has no HEVC decoder ("Support for this compression format has not been built in"), so the
    // original is first copied to JPEG at quality 95 with macOS `sips`, the same pixels:
    //   sips -s format jpeg -s formatOptions 95 "Digital Pattern.heic" --out "Digital Pattern.jpg"
    // The screen fills the left two thirds; the crop keeps all of it.
    file: 'Digital Pattern.jpg',
    original: [7807, 3951],
    shape: 'wide',
    focus: [0.35, 0.5],
  },
  {
    slug: 'design-class',
    // A screenshot the owner holds the rights to (2026-12-10). 1,760 px wide, so every wide file.
    file: 'Clo3D-for-Digital-Fashion-Design-student-work.png',
    original: [1760, 1174],
    shape: 'wide',
    focus: [0.5, 0.5],
  },
  {
    slug: 'lab-samples-ai',
    // AN AI-MADE PICTURE (its report's text is nonsense: "Manualeave (mg/L)", "Paper pepper paper"),
    // used only with its "AI illustration" label (`aiLabel` in factoryPhotos.ts; owner, 2026-12-10).
    // 1,328 px wide, so no 1,600 file.
    file: 'Fabric Going for Testing.png',
    original: [1328, 886],
    shape: 'wide',
    widths: [640, 1200],
    focus: [0.5, 0.5],
  },
]

/**
 * The largest box of `aspect` that fits in width×height, centred on the focus point and
 * slid back inside the picture where the focus sits near an edge.
 */
export function cropBox(width, height, aspect, [fx, fy]) {
  const boxWidth = Math.min(width, Math.round(height * aspect))
  const boxHeight = Math.min(height, Math.round(boxWidth / aspect))
  const clamp = (value, max) => Math.max(0, Math.min(max, Math.round(value)))
  return {
    left: clamp(width * fx - boxWidth / 2, width - boxWidth),
    top: clamp(height * fy - boxHeight / 2, height - boxHeight),
    width: boxWidth,
    height: boxHeight,
  }
}

async function main() {
  const from = process.argv[2]
  if (!from) {
    console.error(
      'Usage: node scripts/build-factory-photos.mjs "<folder with the originals>" [slug ...]',
    )
    process.exit(2)
  }
  const only = process.argv.slice(3)
  const wanted = ({ slug }) => only.length === 0 || only.includes(slug)
  // sharp is the pipeline's dependency, not this script's (the icon-parity probe's pattern),
  // and it is loaded here so the unit test can import the list without it.
  const sharp = createRequire(resolve(import.meta.dirname, '../tools/asset-pipeline/package.json'))(
    'sharp',
  )
  const out = resolve(import.meta.dirname, '../apps/cms/public/factory')
  mkdirSync(out, { recursive: true })
  for (const source of [
    ...SOURCES,
    ...HERO_SOURCES,
    ...CONTACT_HERO_SOURCES,
    ...ABOUT_HERO_SOURCES,
  ].filter(wanted)) {
    const shape = SHAPES[source.shape]
    const { width, height } = await sharp(join(from, source.file)).metadata()
    // A different original makes the recorded size, and every width checked against it, untrue.
    if (width !== source.original[0] || height !== source.original[1]) {
      throw new Error(
        `${source.file} is ${width}x${height}, recorded as ${source.original.join('x')}: ` +
          'update `original` and check which widths it can give',
      )
    }
    const box = cropBox(width, height, shape.aspect, source.focus)
    for (const w of [...(source.widths ?? shape.widths), ...(source.fullWidths ?? [])]) {
      if (w > box.width) {
        throw new Error(
          `${source.slug}-${w}: the crop is ${box.width}px wide, so that is an upscale`,
        )
      }
      const h = Math.round(w / shape.aspect)
      const target = join(out, `${source.slug}-${w}.webp`)
      const info = await sharp(join(from, source.file))
        .extract(box)
        .resize(w, h)
        .webp({ quality: 72, effort: 6, smartSubsample: true })
        .toFile(target)
      console.log(`${source.slug}-${w}.webp  ${info.width}x${info.height}  ${info.size} bytes`)
      // The heroes also in AVIF, each its page's largest paint: the phone crops since 2026-09-29
      // (36–43% lighter than the WebP at quality 45, the same behind the hero's ink wash), the wide
      // crops since 2026-11-04 (AVIF_QUALITY says why theirs is 55).
      const avifQuality =
        AVIF_QUALITY[source.shape] ??
        (ABOUT_AVIF.includes(source.slug) ? ABOUT_AVIF_QUALITY : undefined)
      if (avifQuality !== undefined) {
        const avif = join(out, `${source.slug}-${w}.avif`)
        const a = await sharp(join(from, source.file))
          .extract(box)
          .resize(w, h)
          .avif({ quality: avifQuality, effort: 6 })
          .toFile(avif)
        console.log(`${source.slug}-${w}.avif  ${a.width}x${a.height}  ${a.size} bytes`)
      }
    }
  }
  // The order steps' own crops (`STEP_CROPS` says why), from the same checked originals.
  for (const source of SOURCES.filter((entry) => entry.slug in STEP_VIEW && wanted(entry))) {
    for (const kind of Object.keys(STEP_CROPS)) {
      const crop = stepCrop(source, kind)
      if (!crop) continue
      for (const w of crop.widths) {
        const h = Math.round((w * crop.box.height) / crop.box.width)
        const info = await sharp(join(from, source.file))
          .extract(crop.box)
          .resize(w, h)
          .webp({ quality: 72, effort: 6, smartSubsample: true })
          .toFile(join(out, `${source.slug}-${kind}-${w}.webp`))
        console.log(
          `${source.slug}-${kind}-${w}.webp  ${info.width}x${info.height}  ${info.size} bytes`,
        )
      }
    }
  }
  // The whole pictures: resized, never cropped (`WHOLE_SOURCES` says why).
  for (const source of WHOLE_SOURCES.filter(wanted)) {
    const { width, height } = await sharp(join(from, source.file)).metadata()
    if (width !== source.original[0] || height !== source.original[1]) {
      throw new Error(
        `${source.file} is ${width}x${height}, recorded as ${source.original.join('x')}: ` +
          'update `original` and check which widths it can give',
      )
    }
    // A source with `blur` boxes is cut from its softened copy, made once (`withBlurs`).
    const input = source.blur
      ? await withBlurs(sharp, join(from, source.file), source.blur, width, height)
      : join(from, source.file)
    for (const w of source.widths) {
      if (w > width)
        throw new Error(
          `${source.slug}-${w}: the original is ${width}px wide, so that is an upscale`,
        )
      const h = Math.round((w * height) / width)
      const info = await sharp(input)
        .resize(w, h)
        .webp({ quality: 72, effort: 6, smartSubsample: true })
        .toFile(join(out, `${source.slug}-${w}.webp`))
      console.log(`${source.slug}-${w}.webp  ${info.width}x${info.height}  ${info.size} bytes`)
      if (ABOUT_AVIF.includes(source.slug)) {
        const avif = await sharp(input)
          .resize(w, h)
          .avif({ quality: ABOUT_AVIF_QUALITY, effort: 6 })
          .toFile(join(out, `${source.slug}-${w}.avif`))
        console.log(`${source.slug}-${w}.avif  ${avif.size} bytes`)
      }
    }
  }
  // "What we make": the live studio pictures, each whole on a clear 4:5 ground (`MAKE_SOURCES`).
  for (const source of MAKE_SOURCES.filter(wanted)) {
    const response = await fetch(`${MAKE_ORIGIN}${source.file}`)
    if (!response.ok) throw new Error(`${source.file}: ${response.status} from ${MAKE_ORIGIN}`)
    const garment = await sharp(Buffer.from(await response.arrayBuffer()))
      .trim()
      .png()
      .toBuffer()
    for (const w of MAKE_WIDTHS) {
      const fitted = sharp(garment).resize(w, (w * 5) / 4, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      const webp = await fitted
        .clone()
        .webp({ quality: 78, effort: 6 })
        .toFile(join(out, `${source.slug}-${w}.webp`))
      const avif = await fitted
        .clone()
        .avif({ quality: 55, effort: 6 })
        .toFile(join(out, `${source.slug}-${w}.avif`))
      console.log(`${source.slug}-${w}  webp ${webp.size}, avif ${avif.size} bytes`)
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) await main()

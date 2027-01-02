import { BALL_FILM_PATH } from './ballFilm'
import { ABOUT_PAGE, FACTORY_PAGE } from './aboutPages'
import { CASE_STUDIES_HUB, CASE_STUDIES_PATH } from './caseStudies'
import { CAREERS_PAGE, COMMUNITY_PAGE, PRESS_PAGE } from './companyPages'
import { CONTACT_HERO_PHOTO, FACTORY_PHOTOS, WHOLE_PHOTOS } from './factoryPhotos'
import { FACTORY_PHOTO_TEXT_RU } from './factoryPhotos.ru'
import { FAMILY_PAGES } from './familyPages'
import { FAQ_INDEX, FAQ_TOPICS } from './faqs'
import { productFilmFor } from '@run-apparel/shared'
import { GARMENT_TYPE_RU } from './garmentTypes.ru'
import { GLOSSARY_INDEX } from './glossary'
import { GUIDES, GUIDES_INDEX } from './guides'
import { JOURNAL_HUB, JOURNAL_PATH } from './journal'
import type { Locale } from './locale'
import { POLICIES, POLICIES_INDEX } from './policies'

/**
 * The picture a shared link shows, one per page type (polish X14; the owner's answer Q11 of
 * 2026-10-03: "fix the address, and one picture per page type").
 *
 * ⚠️ EVERY WEBSITE PAGE SHARED ONE PICTURE, AND IT SHOWED THE OLD ADDRESS. `og-default.png` was
 * made on 8 September, before the move to wear-run.com, and nobody remade it: all 17 website pages
 * sent WhatsApp, LinkedIn and email a card reading `wear-run.help` (audit, 3 October 2026). Now the
 * home page, /products, /contact, each category page, the guides index and each guide have their
 * own, and the two legal pages take the home page's. `og-default.png` stays where it is, unchanged:
 * links already shared, and the platforms' caches, point at it.
 *
 * ⚠️ COMMITTED FILES, NOT DRAWN PER REQUEST (ruling of 2026-10-05). Next's `ImageResponse` draws
 * cards on the server, but on this Worker it brings satori and resvg-wasm (734 KiB compressed by
 * opennextjs-cloudflare issue 1376, 1 September 2026), and a route file under `/products/` would
 * be handed to the viewer's Worker before Next sees it (`viewerForward.mjs`). These cards change
 * when a page's words do, so `scripts/gen-share-images.mjs` draws them from this file and they are
 * committed under `public/share/`, served as static files before the Worker runs.
 *
 * Every word on a card is the page's own (its label and headline). The garments are the owner's
 * uploaded CLO renders since 2026-10-25 (owner's plan), each read from the colour's public garment
 * answer when the cards are drawn; until then they were crops of the 3D snapshot cards in
 * `apps/viewer/public/og/`, which became wide 1200x630 cards that day. The contact card is the
 * contact page's photo. `shareImages.test.ts` checks the words, the garments and the file sizes.
 */

export const SHARE_IMAGE = {
  width: 1200,
  height: 630,
  /** JPEG, not WebP: link previewers are not browsers (`.claude/rules/viewer-headers.md`). */
  type: 'image/jpeg',
  /** Under `public/`, so served at `/share/<file>`. Not `/og/`, which is the viewer's. */
  folder: '/share',
  /** The address printed on every card: the site's own since 2026-09-28. */
  host: 'wear-run.com',
} as const

/**
 * A garment on a card: a live colour, `<product>/<colour>`, drawn from its uploaded render, and its
 * approved garment type. Only colours whose garment card is a render (`og-cards.ts`) are used.
 */
type ShareGarment = { colour: string; type: string }

export type ShareCard = {
  /** The file in `public/share/`. */
  file: string
  /** The page's mono label, brackets included. */
  label: string
  /** The page's headline, in two parts: plain, then the serif accent (empty when it has none). */
  heading: string
  accent: string
  /** What is drawn beside or behind the words. */
  picture:
    | { kind: 'words' }
    | { kind: 'garments'; garments: readonly ShareGarment[] }
    | { kind: 'photo'; photo: 'contact-hero' }
    /** One of the owner's factory photos, by its slug, beside the words (`PAGE_PHOTOS`). */
    | { kind: 'factory'; photo: string }
    /** The Kaizen ball beside the words, large: the soccer ball page (2026-10-31). */
    | { kind: 'ball' }
  /** `og:image:alt`: what is in the picture, not a caption (ogp.me). */
  alt: string
  /**
   * A new address for the same file, `?v=<n>`, when a link previewer kept a bad copy. LinkedIn
   * keys its stored picture to the address and Post Inspector does not replace it: /community was
   * stored at 160 px wide (`articleshare-shrink_160`) on its first fetch (2026-10-07) and still was that evening,
   * while the live file was 1200 x 630. Raise it only for a card a previewer got wrong.
   */
  version?: number
}

const BRAND = `RUN APPAREL, ${SHARE_IMAGE.host}.`

/** "A, B, C and D", in lower case, as the garment types read inside a sentence. */
const listOf = (garments: readonly ShareGarment[]) => {
  const names = garments.map((garment) => garment.type.toLowerCase())
  return names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

const headline = (heading: string, accent: string) => (accent ? `${heading} ${accent}` : heading)

/** A headline as a sentence: "Inside the factory" gains its full stop before the brand (2026-11-15). */
const sentence = (words: string) => (/[.!?…]$/.test(words) ? words : `${words}.`)

function wordsCard(file: string, label: string, heading: string, accent: string): ShareCard {
  return {
    file,
    label,
    heading,
    accent,
    picture: { kind: 'words' },
    alt: `${sentence(headline(heading, accent))} ${BRAND}`,
  }
}

function garmentsCard(
  file: string,
  label: string,
  heading: string,
  accent: string,
  garments: readonly ShareGarment[],
): ShareCard {
  return {
    file,
    label,
    heading,
    accent,
    picture: { kind: 'garments', garments },
    alt: `${sentence(headline(heading, accent))} Four garments from the catalogue: ${listOf(garments)}. ${BRAND}`,
  }
}

/**
 * Four garments per category page, all of that family (`scripts/catalogue-products.json`), each a
 * different garment, and none whose print carries another organisation's mark. Each is shown whole,
 * from its uploaded render, on a paper tile.
 */
const FAMILY_GARMENTS: Record<string, readonly ShareGarment[]> = {
  'teamwear-uniforms': [
    { colour: 'r-vpj/purple', type: 'Soccer Jersey' },
    { colour: 'r-mrp/aqua', type: 'Tennis and Pickleball Shirt' },
    { colour: 'r-xmp/lavender', type: "Men's Cycling Bib Shorts" },
    { colour: 'r-bcd/denim', type: 'Tennis Bra and Skirt Set' },
  ],
  sportswear: [
    { colour: 'r-asb/petrol', type: 'High-Support Sports Bra' },
    { colour: 'r-hfj/aqua', type: "Men's Long-Sleeve Training Jersey" },
    { colour: 'r-prs/olive', type: 'Quarter-Zip Running Shirt' },
    { colour: 'r-ect/lilac', type: "Women's Crop Top and Shorts Set" },
  ],
  outerwear: [
    { colour: 'r-atw/bone', type: 'Sublimated Windbreaker Jacket' },
    { colour: 'r-kmj/orange', type: "Men's Softshell Jacket" },
    { colour: 'r-vcj/burgundy', type: "Men's Softshell Tech Jacket" },
    { colour: 'r-atj/ash', type: "Men's Leather Utility Jacket" },
  ],
  'casual-wear': [
    { colour: 'r-taz/charcoal', type: "Men's Half-Zip Polo Shirt" },
    { colour: 'r-csp/mauve', type: "Men's Half-Zip Fleece Pullover" },
    { colour: 'r-cch/powder-blue', type: "Women's Crop Hoodie" },
    { colour: 'r-et/sage', type: "Men's Tracksuit" },
  ],
}

/**
 * A product line page's own four, where the family's would show another sport: the football kit page
 * (2026-12-06) shows four soccer tops, not the teamwear card's tennis and cycling. Each colour is one
 * the live site lists for that garment (read 2026-12-06); the ball page keeps its ball picture.
 */
const LINE_GARMENTS: Record<string, readonly ShareGarment[]> = {
  '/custom-football-kit-manufacturer': [
    { colour: 'r-cvn/terracotta', type: 'V-Neck Soccer Jersey' },
    { colour: 'r-css/sky', type: 'Polo-Collar Soccer Jersey' },
    { colour: 'r-vpj/orange', type: 'Soccer Jersey' },
    { colour: 'r-srs/charcoal', type: 'Raglan Soccer Tee' },
  ],
}

/** The sports accessories page's tiles, as the other pages' cards have them (owner, 30 Dec 2026). */
const BALLS_SHOWN: readonly ShareGarment[] = [
  { colour: 'kaizen/orange', type: 'Match Soccer Ball' },
  { colour: 'maxfly/red', type: 'Match and Training Soccer Ball' },
  { colour: 'kura/teal', type: 'Match and Training Soccer Ball' },
  { colour: 'orbx/purple-cyan', type: 'Training Soccer Ball' },
]
const BALLS_PATH = '/custom-sports-accessories-manufacturer'

/** A film page's own ball, in the colour its film shows. */
function filmBall(path: string): ShareGarment | null {
  const slug = /^\/videos\/(\w+)-(?:360|how-it-is-made)$/.exec(path)?.[1]
  const film = slug ? productFilmFor(slug) : null
  if (!slug || !film) return null
  const type = BALLS_SHOWN.find(({ colour }) => colour.startsWith(`${slug}/`))?.type
  return { colour: `${slug}/${film.colourSlug}`, type: type ?? 'Match and Training Soccer Ball' }
}

/**
 * The photo beside a page's words where its card had words alone (owner, 30 Dec 2026: "try using image in
 * them as visuals attract more audience"). His own photos of the works, already on the site, each chosen
 * for what its page is about. Never one made by AI: those are shown only with their label.
 */
const PAGE_PHOTOS: Readonly<Record<string, string>> = {
  '/': 'stitching',
  '/guides': 'showroom',
  '/guides/3d-garment-reference': 'pattern-screen',
  '/guides/apparel-design-software': 'design-class',
  '/guides/apparel-manufacturing-machinery': 'sewing-machine',
  '/guides/apparel-manufacturing-technology': 'embroidery',
  '/guides/apparel-trims': 'tagging',
  '/guides/aql-inspection': 'final-check',
  '/guides/clothing-labels': 'whole-neck-labels',
  '/guides/dyeing-and-color-matching': 'lab',
  '/guides/fabric-and-garment-testing': 'specimen-rack',
  '/guides/garment-cutting': 'cutting',
  '/guides/garment-printing-methods': 'screen-printing',
  '/guides/how-a-private-label-order-works': 'stitching',
  '/guides/how-soccer-balls-are-made': 'whole-ball-stitching',
  '/guides/how-to-vet-a-clothing-manufacturer': 'exterior',
  '/guides/how-we-write-our-guides': 'hand-inspection',
  '/guides/minimum-order-and-samples': 'whole-finished-hoodies',
  '/guides/pakistan-vs-china-vs-turkey': 'exterior',
  '/guides/private-label-packaging': 'packing',
  '/guides/shipping-and-import-duties': 'packing',
  '/guides/sportswear-compliance-by-market': 'whole-neck-labels',
  '/guides/sportswear-fabrics-and-weights': 'gsm-cutter',
  '/guides/sportswear-fibers': 'whole-yarn-cones',
  '/guides/sportswear-pattern-making': 'design-class',
  '/guides/stitch-and-seam-types': 'sewing-closeup',
  '/guides/tech-pack-template': 'pattern-screen',
  '/guides/what-sportswear-buyers-ask': 'showroom',
  '/guides/yarn-count-and-denier': 'whole-yarn-cones',
  '/policies': 'exterior',
  '/policies/environmental': 'solar-roof',
  '/policies/equal-opportunity': 'stitching',
  '/policies/health-and-safety': 'lab',
  '/policies/health-and-vaccination': 'exterior',
  '/policies/labor-rights': 'stitching',
  '/policies/quality': 'hand-inspection',
  '/policies/workplace-conduct': 'sewing-machine',
  '/careers': 'sewing-machine',
  '/community': 'whole-ball-stitching',
  '/press': 'exterior',
  '/about': 'whole-old-ball',
  '/inside-the-factory': 'cutting',
  '/faq': 'showroom',
  '/faq/fabrics-and-printing': 'whole-print-sweatshirt',
  '/faq/orders-and-samples': 'whole-finished-hoodies',
  '/faq/quality-and-certifications': 'hand-inspection',
  '/faq/shipping-and-importing': 'packing',
  '/faq/working-with-us': 'exterior',
  '/glossary': 'specimen-rack',
  '/journal': 'embroidery',
  '/case-studies': 'screen-printing',
}

/** The guides about one range show its garments instead, as that range's own page does. */
const PAGE_GARMENTS: Readonly<Record<string, readonly ShareGarment[] | undefined>> = {
  '/guides/outerwear-and-waterproof-fabrics': FAMILY_GARMENTS.outerwear,
  '/guides/how-to-order-team-kits': LINE_GARMENTS['/custom-football-kit-manufacturer'],
  '/guides/cost-to-start-an-activewear-brand': FAMILY_GARMENTS.sportswear,
}

/** What the photo shows, in the page's language. */
function photoAlt(slug: string, locale: Locale): string {
  const photo = [...FACTORY_PHOTOS, ...WHOLE_PHOTOS].find((entry) => entry.slug === slug)
  const alt = locale === 'ru' ? FACTORY_PHOTO_TEXT_RU[slug]?.alt : photo?.alt
  if (!photo || !alt) throw new Error(`shareImages: no ${locale} words for the photo "${slug}"`)
  return alt
}

/**
 * The cards with their pictures: a words-only card takes its film's ball, its range's garments or its
 * page's photo, and a new address (`version`), since previewers keep the old picture under the old one.
 */
function illustrated(
  cards: Map<string, ShareCard>,
  locale: Locale,
): ReadonlyMap<string, ShareCard> {
  const ru = locale === 'ru'
  for (const [path, card] of cards) {
    if (card.picture.kind !== 'words') continue
    const ball = filmBall(path)
    const garments = PAGE_GARMENTS[path]
    const photo = PAGE_PHOTOS[path]
    const withPicture = (picture: ShareCard['picture'], shows: string): ShareCard => ({
      ...card,
      picture,
      alt: `${card.alt.slice(0, -BRAND.length)}${shows} ${BRAND}`,
    })
    const drawn = ball
      ? withPicture(
          { kind: 'garments', garments: [ball] },
          ru ? 'Рядом с надписью сам мяч.' : 'Beside the words, the ball.',
        )
      : garments
        ? (ru ? garmentsCardRu : garmentsCard)(
            card.file,
            card.label,
            card.heading,
            card.accent,
            garments,
          )
        : photo
          ? withPicture({ kind: 'factory', photo }, photoAlt(photo, locale))
          : card
    cards.set(path, drawn === card ? card : { ...drawn, version: 2 })
  }
  return cards
}

/** The file a page's own card is written to: its address, with `-` for `/`. */
const fileFor = (path: string) => `${path === '/' ? 'home' : path.slice(1).replace(/\//g, '-')}.jpg`

/**
 * The two pages that show the Kaizen ball: a new picture takes a new name, because link previewers and
 * browsers keep the old one (owner, 24 Dec 2026; the day is in the name of every ball file).
 */
const ballFileFor = (path: string) => fileFor(path).replace('.jpg', '-2026-12-24.jpg')

/**
 * The home page keeps the words of the picture it replaces (approved 2026-09-05), so the owner's
 * answer, "fix the address", changes the address and nothing else on it.
 */
const HOME = wordsCard(
  fileFor('/'),
  '[ B2B apparel manufacturer · Sialkot, PK ]',
  'Made to order.',
  'Made properly.',
)

const PRODUCTS = garmentsCard(
  fileFor('/products'),
  '[ 3D product references ]',
  'Every garment,',
  'turnable.',
  // One from each family that has a page of its own, in the order of `FAMILIES`.
  [
    { colour: 'r-asb/blush', type: 'High-Support Sports Bra' },
    { colour: 'r-vpj/blue', type: 'Soccer Jersey' },
    { colour: 'r-cch/wine', type: "Women's Crop Hoodie" },
    { colour: 'r-kmj/lime', type: "Men's Softshell Jacket" },
  ],
)

const CONTACT: ShareCard = {
  file: fileFor('/contact'),
  label: '[ Contact ]',
  heading: 'Let’s talk production.',
  accent: '',
  // The contact page's own hero, the showroom (`CONTACT_HERO_PHOTO`).
  picture: { kind: 'photo', photo: 'contact-hero' },
  alt: `Let’s talk production. Behind the words, ${CONTACT_HERO_PHOTO.alt.charAt(0).toLowerCase()}${CONTACT_HERO_PHOTO.alt.slice(1)} ${SHARE_IMAGE.host}.`,
}

const CARDS = illustrated(
  new Map<string, ShareCard>([
    ['/', HOME],
    ['/products', PRODUCTS],
    ['/contact', CONTACT],
    ...FAMILY_PAGES.map(
      (page) =>
        [
          page.path,
          page.path === BALLS_PATH
            ? {
                file: ballFileFor(page.path),
                label: page.eyebrow,
                heading: page.heading,
                accent: page.headingAccent,
                picture: { kind: 'garments' as const, garments: BALLS_SHOWN },
                alt: `${sentence(headline(page.heading, page.headingAccent))} The Kaizen, MaxFly, KURA and ORBX soccer balls. ${BRAND}`,
              }
            : page.familySlug === 'sports-accessories'
              ? {
                  file: ballFileFor(page.path),
                  label: page.eyebrow,
                  heading: page.heading,
                  accent: page.headingAccent,
                  picture: { kind: 'ball' as const },
                  alt: `${sentence(headline(page.heading, page.headingAccent))} The orange Kaizen soccer ball. ${BRAND}`,
                }
              : garmentsCard(
                  fileFor(page.path),
                  page.eyebrow,
                  page.heading,
                  page.headingAccent,
                  LINE_GARMENTS[page.path] ?? FAMILY_GARMENTS[page.familySlug] ?? [],
                ),
        ] as const,
    ),
    [
      GUIDES_INDEX.path,
      wordsCard(
        fileFor(GUIDES_INDEX.path),
        '[ Buyer guides ]',
        GUIDES_INDEX.heading,
        GUIDES_INDEX.headingAccent,
      ),
    ],
    ...GUIDES.map(
      (guide) =>
        [
          guide.path,
          wordsCard(fileFor(guide.path), '[ Buyer guide ]', guide.heading, guide.headingAccent),
        ] as const,
    ),
    // The policies hub and each approved policy (2026-10-07), words from their own lists.
    [
      POLICIES_INDEX.path,
      wordsCard(
        fileFor(POLICIES_INDEX.path),
        '[ Policies ]',
        POLICIES_INDEX.heading,
        POLICIES_INDEX.headingAccent,
      ),
    ],
    ...POLICIES.map(
      (policy) =>
        [
          policy.path,
          wordsCard(fileFor(policy.path), '[ Policy ]', policy.heading, policy.headingAccent),
        ] as const,
    ),
    // The company pages (2026-10-07), words from their own lists.
    [
      CAREERS_PAGE.path,
      wordsCard(
        fileFor(CAREERS_PAGE.path),
        CAREERS_PAGE.eyebrow,
        CAREERS_PAGE.heading,
        CAREERS_PAGE.headingAccent,
      ),
    ],
    [
      COMMUNITY_PAGE.path,
      wordsCard(
        fileFor(COMMUNITY_PAGE.path),
        COMMUNITY_PAGE.eyebrow,
        COMMUNITY_PAGE.heading,
        COMMUNITY_PAGE.headingAccent,
      ),
    ],
    [
      PRESS_PAGE.path,
      wordsCard(
        fileFor(PRESS_PAGE.path),
        PRESS_PAGE.eyebrow,
        PRESS_PAGE.heading,
        PRESS_PAGE.headingAccent,
      ),
    ],
    // The about and factory pages (the about-factory build, 2026-10-09), words from their own lists.
    [
      ABOUT_PAGE.path,
      wordsCard(
        fileFor(ABOUT_PAGE.path),
        '[ About ]',
        ABOUT_PAGE.hero.partLeft,
        `${ABOUT_PAGE.hero.partRight} ${ABOUT_PAGE.hero.accent}.`.toLowerCase(),
      ),
    ],
    [
      FACTORY_PAGE.path,
      wordsCard(
        fileFor(FACTORY_PAGE.path),
        '[ Inside the factory ]',
        FACTORY_PAGE.hero.heading,
        FACTORY_PAGE.hero.accent,
      ),
    ],
    // The FAQ and the glossary (2026-10-07), words from their own lists.
    [
      FAQ_INDEX.path,
      wordsCard(fileFor(FAQ_INDEX.path), '[ FAQ ]', FAQ_INDEX.heading, FAQ_INDEX.headingAccent),
    ],
    ...FAQ_TOPICS.map(
      (topic) =>
        [
          topic.path,
          wordsCard(fileFor(topic.path), '[ FAQ ]', topic.heading, topic.headingAccent),
        ] as const,
    ),
    [
      GLOSSARY_INDEX.path,
      wordsCard(
        fileFor(GLOSSARY_INDEX.path),
        '[ Glossary ]',
        GLOSSARY_INDEX.heading,
        GLOSSARY_INDEX.headingAccent,
      ),
    ],
    // The Journal's and the case studies' hubs (2026-10-07), from their own words. Each post and
    // case study shares its OWN picture, chosen in the CMS (`buildArticleMetadata`, T8).
    [
      JOURNAL_PATH,
      wordsCard(
        fileFor(JOURNAL_PATH),
        JOURNAL_HUB.eyebrow,
        JOURNAL_HUB.heading,
        JOURNAL_HUB.headingAccent,
      ),
    ],
    [
      CASE_STUDIES_PATH,
      wordsCard(
        fileFor(CASE_STUDIES_PATH),
        CASE_STUDIES_HUB.eyebrow,
        CASE_STUDIES_HUB.heading,
        CASE_STUDIES_HUB.headingAccent,
      ),
    ],
    // The five soccer balls' 360° film watch pages: dedicated 1200×630 JPEG share cards
    // so social link previewers never receive `.webp` video stills (`filmWatch.ts`).
    ...(
      [
        ['/videos/kaizen-360', 'KAIZEN'],
        ['/videos/maxfly-360', 'MAXFLY'],
        ['/videos/kura-360', 'KURA'],
        ['/videos/orbx-360', 'ORBX'],
        ['/videos/toro-360', 'TORO'],
      ] as const
    ).map(
      ([path, ball]) =>
        [path, wordsCard(fileFor(path), '[ 360° film ]', `${ball},`, 'turning 360°')] as const,
    ),
    [BALL_FILM_PATH, wordsCard(fileFor(BALL_FILM_PATH), '[ Film ]', 'ORBX,', 'how it is made')],
  ]),
  'en',
)

const listOfRu = (garments: readonly ShareGarment[]) => {
  const names = garments.map((garment) =>
    (GARMENT_TYPE_RU[garment.type] ?? garment.type).toLowerCase(),
  )
  return names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} и ${names[names.length - 1]}`
}

function garmentsCardRu(
  file: string,
  label: string,
  heading: string,
  accent: string,
  garments: readonly ShareGarment[],
): ShareCard {
  return {
    file,
    label,
    heading,
    accent,
    picture: { kind: 'garments', garments },
    alt: `${sentence(headline(heading, accent))} Четыре изделия из каталога: ${listOfRu(garments)}. ${BRAND}`,
  }
}

const ruFileFor = (path: string) => `ru/${fileFor(path)}`

const HOME_RU = wordsCard(
  ruFileFor('/'),
  '[ Контрактный пошив одежды · Сиалкот, Пакистан ]',
  'Шьём на заказ.',
  'Шьём на совесть.',
)

const PRODUCTS_RU = garmentsCardRu(
  ruFileFor('/products'),
  '[ 3D-модели изделий ]',
  'Каждое изделие',
  'можно повернуть.',
  PRODUCTS.picture.kind === 'garments' ? PRODUCTS.picture.garments : [],
)

/*
 * ⚠️ RUSSIAN CARD COPY LIVES HERE AS COMPACT TUPLES, NOT IMPORTED FROM `*.ru.ts` (2026-12-12).
 * `seo.ts` imports this file for every route on the site. Importing the 11 Russian prose modules
 * (`guideLibrary.ru.a.ts`, `guideLibrary.ru.b.ts`, `guides.ru.ts`, `faqs.ru.ts`, etc.) pulled
 * ~600 KiB of Russian article bodies into the shared server chunk and grew the site-only Worker
 * from 16,530 KiB to 18,209 KiB, breaking its 18,000 KiB budget (`scripts/check-cms-worker-size.mjs`).
 * `shareImages.test.ts` imports every Russian page module and asserts exact parity with the tuples
 * below, so any edit to a Russian page's eyebrow, heading or accent fails the test until synced here.
 */
const CONTACT_HERO_PHOTO_ALT_RU =
  'Шоурум RUN APPAREL: манекены в чёрной и синей компрессионной одежде и стойки с одеждой перед бетонной стеной с логотипом RUN APPAREL.'

const CONTACT_RU: ShareCard = {
  file: ruFileFor('/contact'),
  label: '[ Контакты ]',
  heading: 'Обсудим производство.',
  accent: '',
  picture: { kind: 'photo', photo: 'contact-hero' },
  alt: `Обсудим производство. На фоне — ${CONTACT_HERO_PHOTO_ALT_RU.charAt(0).toLowerCase()}${CONTACT_HERO_PHOTO_ALT_RU.slice(1)} ${SHARE_IMAGE.host}.`,
}

const FAMILY_CARDS_RU: readonly (readonly [
  path: string,
  familySlug: string,
  eyebrow: string,
  heading: string,
  accent: string,
])[] = [
  [
    '/custom-teamwear-manufacturer',
    'teamwear-uniforms',
    '[ Командная форма · От 250 изделий на модель · пробная партия 50 ]',
    'Спортивная форма для команд на заказ,',
    'пошив в Пакистане.',
  ],
  [
    '/custom-activewear-manufacturer',
    'sportswear',
    '[ Спортивная одежда · От 250 изделий на модель · пробная партия 50 ]',
    'Одежда для фитнеса под вашим брендом,',
    'пошив в Пакистане.',
  ],
  [
    '/custom-outerwear-manufacturer',
    'outerwear',
    '[ Верхняя одежда · От 250 изделий на модель · пробная партия 50 ]',
    'Куртки и верхняя одежда на заказ,',
    'пошив в Пакистане.',
  ],
  [
    '/private-label-casual-wear-manufacturer',
    'casual-wear',
    '[ Стритвир и повседневная одежда · От 250 изделий на модель · пробная партия 50 ]',
    'Стритвир и повседневная одежда,',
    'пошив в Пакистане.',
  ],
  [
    '/custom-sports-accessories-manufacturer',
    'sports-accessories',
    '[ Спортивные аксессуары · От 50 изделий на модель ]',
    'Футбольные мячи и спортивные аксессуары,',
    'под СТМ в Пакистане.',
  ],
  [
    '/custom-soccer-ball-manufacturer',
    'sports-accessories',
    '[ Футбольные мячи · От 50 изделий на модель ]',
    'Футбольные мячи на заказ,',
    'из Пакистана.',
  ],
  [
    '/custom-football-kit-manufacturer',
    'teamwear-uniforms',
    '[ Футбольная форма · От 20 комплектов ]',
    'Футбольная форма на заказ,',
    'пошив в Пакистане.',
  ],
  [
    '/custom-american-football-uniform-manufacturer',
    'teamwear-uniforms',
    '[ Американский футбол · От 250 изделий на модель · пробная партия 50 ]',
    'Форма для американского футбола на заказ,',
    'пошив в Пакистане.',
  ],
  [
    '/custom-leggings-and-sports-bra-manufacturer',
    'sportswear',
    '[ Легинсы и спорт-бра · От 250 изделий на модель · пробная партия 50 ]',
    'Легинсы и спортивные бюстгальтеры на заказ,',
    'пошив в Пакистане.',
  ],
  [
    '/custom-hoodie-and-tracksuit-manufacturer',
    'casual-wear',
    '[ Худи и спортивные костюмы · От 250 изделий на модель · пробная партия 50 ]',
    'Худи и спортивные костюмы на заказ,',
    'пошив в Пакистане.',
  ],
  [
    '/custom-sublimation-sportswear-manufacturer',
    'teamwear-uniforms',
    '[ Сублимационная печать · От 250 изделий на модель · пробная партия 50 ]',
    'Спортивная одежда с сублимацией,',
    'пошив в Пакистане.',
  ],
  [
    '/low-moq-sportswear-manufacturer',
    'sportswear',
    '[ Малые партии · От 250 изделий на модель · пробная партия 50 ]',
    'Спортивная одежда малыми партиями,',
    'пошив в Пакистане.',
  ],
]

const WORDS_CARDS_RU: readonly (readonly [
  path: string,
  label: string,
  heading: string,
  accent: string,
])[] = [
  ['/guides', '[ Руководства для заказчиков ]', 'Руководства для заказчиков,', 'простыми словами.'],
  [
    '/guides/how-a-private-label-order-works',
    '[ Руководство для заказчика ]',
    'Как устроен заказ под вашим брендом,',
    'шаг за шагом.',
  ],
  [
    '/guides/3d-garment-reference',
    '[ Руководство для заказчика ]',
    '3D-модель изделия,',
    'простыми словами.',
  ],
  [
    '/guides/minimum-order-and-samples',
    '[ Руководство для заказчика ]',
    'Минимальная партия и образцы,',
    'в простых цифрах.',
  ],
  [
    '/guides/garment-printing-methods',
    '[ Руководство для заказчика ]',
    'Способы печати на одежде,',
    'простыми словами.',
  ],
  [
    '/guides/sportswear-fabrics-and-weights',
    '[ Руководство для заказчика ]',
    'Ткани для спортивной одежды и их плотность,',
    'в сравнении.',
  ],
  [
    '/guides/private-label-packaging',
    '[ Руководство для заказчика ]',
    'Упаковка под вашим брендом,',
    'такая, как вам нужно.',
  ],
  [
    '/guides/shipping-and-import-duties',
    '[ Руководство для заказчика ]',
    'Доставка и импортные пошлины,',
    'понятным языком.',
  ],
  [
    '/guides/cost-to-start-an-activewear-brand',
    '[ Руководство для заказчика ]',
    'Сколько стоит запустить',
    'бренд спортивной одежды.',
  ],
  [
    '/guides/pakistan-vs-china-vs-turkey',
    '[ Руководство для заказчика ]',
    'Пакистан, Китай или Турция,',
    'в сравнении.',
  ],
  [
    '/guides/how-soccer-balls-are-made',
    '[ Руководство для заказчика ]',
    'Как делают футбольный мяч,',
    'панель за панелью.',
  ],
  [
    '/guides/how-we-write-our-guides',
    '[ Руководство для заказчика ]',
    'Как мы пишем наши руководства,',
    'и как их проверяем.',
  ],
  [
    '/guides/how-to-vet-a-clothing-manufacturer',
    '[ Руководство для заказчика ]',
    'Как проверить производителя одежды,',
    'до оплаты.',
  ],
  [
    '/guides/clothing-labels',
    '[ Руководство для заказчика ]',
    'Требования к этикеткам одежды,',
    'рынок за рынком.',
  ],
  [
    '/guides/apparel-trims',
    '[ Руководство для заказчика ]',
    'Фурнитура для одежды: молнии и шнуры,',
    'деталь за деталью.',
  ],
  [
    '/guides/sportswear-fibers',
    '[ Руководство для заказчика ]',
    'Волокна для спортивной одежды,',
    'названия и сравнение.',
  ],
  [
    '/guides/yarn-count-and-denier',
    '[ Руководство для заказчика ]',
    'Номер пряжи, текс и денье:',
    'конвертер и руководство.',
  ],
  [
    '/guides/sportswear-pattern-making',
    '[ Руководство для заказчика ]',
    'Как создаются лекала спортивной одежды,',
    'размер за размером.',
  ],
  [
    '/guides/stitch-and-seam-types',
    '[ Руководство для заказчика ]',
    'Виды стежков и швов,',
    'в цифрах.',
  ],
  [
    '/guides/outerwear-and-waterproof-fabrics',
    '[ Руководство для заказчика ]',
    'Верхняя одежда и водонепроницаемые ткани,',
    'испытание за испытанием.',
  ],
  [
    '/guides/dyeing-and-color-matching',
    '[ Руководство для заказчика ]',
    'Крашение и подбор цвета,',
    'от лабдипа до партии.',
  ],
  [
    '/guides/garment-cutting',
    '[ Руководство для заказчика ]',
    'Как кроят одежду:',
    'слой за слоем.',
  ],
  [
    '/guides/sportswear-compliance-by-market',
    '[ Руководство для заказчика ]',
    'Чего закон требует от вашего заказа,',
    'рынок за рынком.',
  ],
  [
    '/guides/apparel-manufacturing-machinery',
    '[ Руководство для заказчика ]',
    'Оборудование для спортивной одежды:',
    'участок за участком.',
  ],
  [
    '/guides/apparel-design-software',
    '[ Руководство для заказчика ]',
    'Программы САПР, 3D и PLM для одежды,',
    'файл за файлом.',
  ],
  [
    '/guides/how-to-order-team-kits',
    '[ Руководство для заказчика ]',
    'Как заказать командную форму:',
    'от списка состава до дозаказа.',
  ],
  [
    '/guides/apparel-manufacturing-technology',
    '[ Руководство для заказчика ]',
    'Что меняется в производстве одежды',
    'и что это значит для вас.',
  ],
  [
    '/guides/tech-pack-template',
    '[ Руководство для заказчика ]',
    'Ваш техпакет страница за страницей —',
    'с бесплатным шаблоном в Excel.',
  ],
  [
    '/guides/aql-inspection',
    '[ Руководство для заказчика ]',
    'Как работает контроль по AQL:',
    'выборка за выборкой.',
  ],
  [
    '/guides/fabric-and-garment-testing',
    '[ Руководство для заказчика ]',
    'Испытания текстиля, тканей и одежды:',
    'метод за методом.',
  ],
  [
    '/guides/what-sportswear-buyers-ask',
    '[ Руководство для заказчика ]',
    'О чём заказчики спортивной одежды',
    'спрашивали нас в 2026 году.',
  ],
  ['/policies', '[ Политики ]', 'Как мы работаем —', 'в письменном виде.'],
  ['/policies/workplace-conduct', '[ Политика ]', 'Как мы относимся друг к другу,', 'в цехе.'],
  ['/policies/health-and-safety', '[ Политика ]', 'Безопасная работа —', 'каждый день.'],
  ['/policies/health-and-vaccination', '[ Политика ]', 'Здоровье —', 'для каждого из нас.'],
  ['/policies/equal-opportunity', '[ Политика ]', 'Равные шансы —', 'на любой должности.'],
  ['/policies/labor-rights', '[ Политика ]', 'Ваши права на работе —', 'в письменном виде.'],
  ['/policies/quality', '[ Политика ]', 'Проверено —', 'на каждом этапе.'],
  ['/policies/environmental', '[ Политика ]', 'Что мы используем', 'и что сберегаем.'],
  ['/careers', '[ Вакансии ]', 'Станьте частью семьи', 'мастеров.'],
  ['/community', '[ Сообщество ]', 'Стабильная работа, честное ремесло —', 'с 1889 года.'],
  ['/press', '[ Пресса ]', 'Для журналистов, исследователей', 'и просто любопытных.'],
  ['/about', '[ О нас ]', 'С 1889', 'всё ещё в строю.'],
  ['/inside-the-factory', '[ Внутри фабрики ]', 'Внутри', 'фабрики'],
  ['/faq', '[ Вопросы и ответы ]', 'Вопросы', 'и простые ответы.'],
  ['/faq/orders-and-samples', '[ Вопросы и ответы ]', 'Заказы', 'и образцы.'],
  ['/faq/quality-and-certifications', '[ Вопросы и ответы ]', 'Качество', 'и сертификаты.'],
  ['/faq/shipping-and-importing', '[ Вопросы и ответы ]', 'Доставка', 'и импорт.'],
  ['/faq/fabrics-and-printing', '[ Вопросы и ответы ]', 'Ткани', 'и печать.'],
  ['/faq/working-with-us', '[ Вопросы и ответы ]', 'Работа', 'с нами.'],
  ['/glossary', '[ Глоссарий ]', 'Каждый термин —', 'простыми словами.'],
  ['/journal', '[ Журнал ]', 'Заметки', 'с производства.'],
  ['/case-studies', '[ Кейсы ]', 'Доказательства,', 'а не обещания.'],
  ['/videos/kaizen-360', '[ Видео 360° ]', 'KAIZEN:', 'обзор 360°'],
  ['/videos/maxfly-360', '[ Видео 360° ]', 'MAXFLY:', 'обзор 360°'],
  ['/videos/kura-360', '[ Видео 360° ]', 'KURA:', 'обзор 360°'],
  ['/videos/orbx-360', '[ Видео 360° ]', 'ORBX:', 'обзор 360°'],
  ['/videos/toro-360', '[ Видео 360° ]', 'TORO:', 'обзор 360°'],
  [BALL_FILM_PATH, '[ Фильм ]', 'ORBX:', 'как его делают'],
]

const CARDS_RU = illustrated(
  new Map<string, ShareCard>([
    ['/', HOME_RU],
    ['/products', PRODUCTS_RU],
    ['/contact', CONTACT_RU],
    ...FAMILY_CARDS_RU.map(
      ([path, familySlug, eyebrow, heading, accent]) =>
        [
          path,
          path === BALLS_PATH
            ? {
                file: `ru/${ballFileFor(path)}`,
                label: eyebrow,
                heading,
                accent,
                picture: { kind: 'garments' as const, garments: BALLS_SHOWN },
                alt: `${sentence(headline(heading, accent))} Футбольные мячи Kaizen, MaxFly, KURA и ORBX. ${BRAND}`,
              }
            : familySlug === 'sports-accessories'
              ? {
                  file: `ru/${ballFileFor(path)}`,
                  label: eyebrow,
                  heading,
                  accent,
                  picture: { kind: 'ball' as const },
                  alt: `${sentence(headline(heading, accent))} Оранжевый футбольный мяч Kaizen. ${BRAND}`,
                }
              : garmentsCardRu(
                  ruFileFor(path),
                  eyebrow,
                  heading,
                  accent,
                  LINE_GARMENTS[path] ?? FAMILY_GARMENTS[familySlug] ?? [],
                ),
        ] as const,
    ),
    ...WORDS_CARDS_RU.map(
      ([path, label, heading, accent]) =>
        [path, wordsCard(ruFileFor(path), label, heading, accent)] as const,
    ),
  ]),
  'ru',
)

/** Every English card the generator draws, once each. */
export const SHARE_CARDS: readonly ShareCard[] = [...new Set(CARDS.values())]

/** Every Russian card the generator draws into `public/share/ru/`, once each. */
export const SHARE_CARDS_RU: readonly ShareCard[] = [...new Set(CARDS_RU.values())]

/** The card a page shares; a page with none of its own (privacy, terms) shares the home page's. */
/**
 * ⚠️ A NEW ADDRESS FOR A CARD WHOSE PICTURE CHANGED, OR WHOSE COPY LINKEDIN KEPT SMALL.
 *
 * Changed picture (2026-10-25): /products and the four category cards were redrawn from the
 * renders. Facebook, WhatsApp and LinkedIn keep a picture under its address, so a redrawn card at
 * the old address would go on showing the old one wherever it was shared; each moved up one.
 *
 * Kept small:
 * Post Inspector, 2026-10-07/08: LinkedIn stored some cards from its first fetch at 160 or 480 px
 * wide (`articleshare-shrink_160` / `_480`) and drew them stretched and blurry, although every file
 * is 1200 x 630 (LinkedIn help a521928: at least 1200 x 627, under 5 MB). Neither the file's size
 * nor its encoding predicted it, and inspecting again never replaced the copy. A new address did:
 * /community went from `shrink_160` to `shrink_1280_800` once it was `?v=2`. Raise a page's number
 * only after Post Inspector shows its copy small; never for a card stored at `shrink_1280_800`.
 */
const CARD_VERSION: Readonly<Record<string, number>> = {
  '/community': 3,
  '/press': 3,
  '/faq': 3,
  '/products': 3,
  '/': 3,
  '/custom-teamwear-manufacturer': 3,
  '/custom-activewear-manufacturer': 3,
  '/custom-outerwear-manufacturer': 2,
  '/private-label-casual-wear-manufacturer': 3,
  '/policies/equal-opportunity': 3,
  // Redrawn 30 Dec 2026 with today's words (`shareImages.drawn.json`).
  '/custom-sports-accessories-manufacturer': 2,
  '/low-moq-sportswear-manufacturer': 2,
  '/ru/custom-activewear-manufacturer': 2,
  '/ru/private-label-casual-wear-manufacturer': 2,
  '/ru/custom-sports-accessories-manufacturer': 2,
}

export function shareCardFor(path: string, locale: Locale = 'en'): ShareCard {
  const [cards, home, prefix] = locale === 'ru' ? [CARDS_RU, HOME_RU, '/ru'] : [CARDS, HOME, '']
  const version = CARD_VERSION[`${prefix}${cards.has(path) ? path : '/'}`]
  const card = cards.get(path) ?? cards.get('/') ?? home
  return version ? { ...card, version } : card
}

/**
 * What a card's file shows, in words: kept in `shareImages.drawn.json` when the file is drawn, so a test
 * can say which files are older than their page.
 */
export const shareCardFingerprint = ({ label, heading, accent, picture }: ShareCard) =>
  [
    label,
    headline(heading, accent),
    picture.kind === 'garments'
      ? picture.garments.map(({ colour }) => colour).join(' ')
      : picture.kind === 'factory'
        ? picture.photo
        : picture.kind,
  ].join(' | ')

/** The absolute address of a card's file on `origin`. */
export const shareImageUrl = (card: ShareCard, origin: string) =>
  `${origin}${SHARE_IMAGE.folder}/${card.file}${card.version ? `?v=${card.version}` : ''}`

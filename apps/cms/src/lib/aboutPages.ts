import { COUNTRY_NAME, POSTAL_ADDRESS } from '@run-apparel/shared'
import { ABOUT } from './aboutCopy'
import {
  CUTTING_LINES,
  FACTS,
  LEAD_TIME,
  PRECISION_MACHINES,
  RELATIONSHIP,
  SAMPLE_TIME,
  SHIPS_TO,
  SITE_COMPANY,
  STANDARD_MINIMUM,
} from './companyFacts'
import { AUTHORS } from './bylines'
import { FAMILY_SINCE } from './press'
import { POLICIES } from './policies'

/**
 * The words of /about and /inside-the-factory (the about-factory build, 2026-10-09).
 *
 * ⚠️ THE OWNER APPROVED EVERY WORD ON 2026-10-09 (11:50), from drafts that showed each edit old
 * beside new, plain-English edits included. Nothing here may
 * state a fact the owner has not given. `siteFacts.test.ts` walks this file like the other copy
 * modules, and refuses the capacity and floor-area figures typed in the source: numbers come
 * from `companyFacts.ts` (`FACTS`, `PRECISION_MACHINES`, `CUTTING_LINES`), never retyped.
 *
 * ⚠️ 1889 IS THE FAMILY'S START, NEVER A FOUNDING DATE, and no year count is stated anywhere —
 * both are owner rulings the copy guard holds.
 *
 * The two pages' shapes are their own (four generations, five stages, gallery sets): they do not fit
 * `CompanyPage`'s section blocks, which is why this module exists beside `companyPages.ts`. The
 * paths themselves are registered in `COMPANY_PATHS` there, so the route ↔ list ↔ sources checks
 * keep one source of truth.
 */

/** The value of a `FACTS` entry, by the first word of its label (`press.ts`'s `fact`). */
const factValue = (prefix: string): string =>
  FACTS.find((fact) => fact.label.startsWith(prefix))?.value ?? ''

const FLOOR = factValue('Sq m')

/** A fact's label as the end of a phrase: "People at the works" → "200 people at the works". */
const lower = (label: string): string => label.charAt(0).toLowerCase() + label.slice(1)

/** One of today's numbers, under the photo of the thing it counts (owner's version A, 2026-12-24). */
export type FloorFigure = {
  /** The photo above it: a slug of `factoryPhotos.ts`. */
  readonly photo: string
  readonly value: string
  readonly words: string
}

/** One of the four generations: the picture, the person, then what happened, by year. */
export type Generation = {
  /** Optional anchor fragment for named leadership profiles linked from article bylines. */
  readonly id?: string
  /** Which generation, in words. */
  readonly generation: string
  readonly name: string
  /** The picture over it: a slug of `factoryPhotos.ts`. */
  readonly photo: string
  /** A small line on the picture, only where it could be read as older than it is. */
  readonly note?: string
  readonly years: readonly { readonly year: string; readonly body: string }[]
  /** Verified editorial and operational scope for named leadership profiles. */
  readonly scope?: string
}

export type Stage = {
  readonly title: string
  readonly body: string
  /** The checkpoint badge, an approved sentence fragment. */
  readonly badge: string
  /** The room photos this stage shows (`factoryPhotos.ts`); stage 3 shows a drawn panel. */
  readonly photos: readonly string[]
}

export type GallerySet = {
  readonly label: string
  readonly photos: readonly string[]
  /** Drawn across both columns on wide screens, after them (owner, 2026-10-26, "Building full width"). */
  readonly full?: true
}

/** The /about page's own words. The hero's two parts sit either side of its card (8.3). */
export const ABOUT_PAGE = {
  path: '/about',
  title: 'About us: family makers in Sialkot since 1889',
  description: `OEM/ODM private label sportswear from Sialkot, Pakistan, by a sister company of ${SITE_COMPANY}, from a family manufacturing and exporting since ${FAMILY_SINCE}.`,
  hero: {
    partLeft: 'SINCE 1889',
    partRight: 'STILL',
    /** The one serif-accent word, lowercase italic as the accent always is. */
    accent: 'running',
    subtitle: `Private label sportswear from Sialkot, Pakistan. The family behind it has made and exported from this city since ${FAMILY_SINCE}.`,
  },
  quickAnswer: `Since 1889, one family in Sialkot has made gear for the world's athletes: first leather footballs/soccer balls, today performance fabric. RUN APPAREL is that family's apparel company, and a sister company of DURUS INDUSTRIES. We engineer and export private label sportswear for partners who go the extra mile.`,
  /*
   * Version A (owner, 2026-12-24, chosen from a demo of three, each word shown to him old beside new).
   * The page had told the family's story three times (a timeline, two portraits, a family line) and
   * never showed today's works, a machine or a garment. So: today first, each number under the photo
   * that proves it; the story once, a person at a time; then the garments, the audits and what a
   * first order takes. The mission quote, word strip, figures band, facts table and department cards
   * he took out on 2026-11-28 stay out (`aboutPages.test.ts`).
   */
  floor: {
    heading: 'On the floor today.',
    // The home page's own sentence, one copy.
    body: ABOUT.body,
    figures: [
      { photo: 'whole-stitching', value: factValue('People'), words: lower('People at the works') },
      {
        photo: 'sewing-machine',
        value: PRECISION_MACHINES.value,
        words: lower(PRECISION_MACHINES.label),
      },
      { photo: 'cutting', value: CUTTING_LINES.value, words: lower(CUTTING_LINES.label) },
      { photo: 'packing', value: factValue('Pieces'), words: lower('Pieces per month') },
      { photo: 'solar-roof', value: FLOOR, words: lower('Sq m under roof') },
    ] as const satisfies readonly FloorFigure[],
  },
  /*
   * The family's story, told once (owner, 2026-12-24). Who started, joined and founded what is his
   * correction of that day: Allah Ditta Ghafuree started Sandal Trading Corporation and renamed it
   * Loyal Sports; M. Iqbal Sandal joined it, then founded DURUS INDUSTRIES with his sons, who are the
   * third generation. The 1904–1980 and 1956–1992 texts are his words, unchanged. No year count and no
   * worker count, both ruled out.
   */
  people: {
    heading: 'Four generations on.',
    lead: 'First leather footballs, today performance fabric. One family, in one city.',
    generations: [
      {
        generation: 'First generation',
        name: 'Allah Ditta Ghafuree',
        photo: 'portrait-ghafuree',
        years: [
          {
            year: '1889',
            body: 'Allah Ditta Ghafuree, a Sialkot leather artisan, begins the family’s craft. He shapes leather footballs by hand.',
          },
          { year: '1904', body: 'The business takes the name Ghafuree Industries.' },
          {
            year: '1904–1980',
            body: "Allah Ditta Ghafuree helps scale Pakistan's daily football output to 200,000. He starts Sandal Trading Corporation in 1942 and renames it Loyal Sports in 1952. The family was exporting to Europe by 1958.",
          },
        ],
      },
      {
        generation: 'Second generation',
        name: 'M. Iqbal Sandal',
        photo: 'portrait-sandal',
        years: [
          {
            year: '1956–1992',
            body: 'M. Iqbal Sandal joins Loyal Sports in 1956. PU-on-leather bonding, synthetic laminated footballs and fiber-texture lamination make balls that are perfectly round. These methods help bring the world’s leading football brands to Pakistani manufacturing.',
          },
          {
            year: '1992',
            body: `He founds ${SITE_COMPANY} with his sons, Jamshaid Iqbal and Junaid Iqbal.`,
          },
        ],
      },
      {
        generation: 'Third generation',
        name: 'Jamshaid Iqbal and Junaid Iqbal',
        photo: 'works-front-tall',
        // Today's building over "1992": the line keeps the photo from claiming that year.
        note: 'The building today',
        years: [
          {
            year: '1992',
            // "start", not "found": beside "they", "found" reads as the past of "find".
            body: `With their father, they start ${SITE_COMPANY}. It brings the family’s businesses together as one. In Arabic, “Durus” means strength, durability and endurance.`,
          },
        ],
      },
      {
        id: 'm-hateem-jamshaid',
        generation: 'Fourth generation',
        // The guides' author, by the same name and title (owner, 2026-10-26, site check S-04). His own
        // name and title without a photo of him (owner, 2026-12-24): the picture is the showroom.
        name: AUTHORS.hateem.name,
        photo: 'showroom',
        years: [
          {
            year: 'Today',
            body: `${AUTHORS.hateem.jobTitle}, RUN APPAREL. Leads buyer partnerships, OEM/ODM costing, pre-production 3D references, and private label program onboarding from Sialkot.`,
          },
        ],
        scope:
          'Author of RUN APPAREL buyer guides on manufacturing cost, country sourcing, and 3D pre-production review.',
      },
    ] as const satisfies readonly Generation[],
    /** RUN APPAREL itself, under the four; the linked words open the journal post on why it began. */
    run: {
      before: 'Members of the family',
      link: { name: 'start RUN APPAREL', href: '/journal/why-we-started-run-apparel' },
      after: `for apparel, apart from sports equipment. ${RELATIONSHIP} RUN APPAREL is built for athletic brands, teams, corporate programs and fitness organizations. The fourth generation of the family leads the company today.`,
    },
    /** The old ball beside the hall where balls are stitched now. */
    balls: {
      note: 'An old leather football. Its date is not known.',
      // The soccer-ball guide's approved line, with IMAC's name in full: a buyer does not know it.
      body: 'We still make soccer balls. Our balls are stitched in our own hall, which the Independent Monitoring Association for Child Labor (IMAC) monitors.',
    },
  },
  whatWeMake: {
    heading: 'What we make.',
    lead: 'We make more than athletic wear, all to the same standard.',
    /** Each category by one garment from its own page: `make-<id>` in /factory (`MAKE_SOURCES`). */
    links: [
      { name: 'Teamwear', href: '/custom-teamwear-manufacturer', id: 'teamwear' },
      { name: 'Football kits', href: '/custom-football-kit-manufacturer', id: 'football-kits' },
      { name: 'Activewear', href: '/custom-activewear-manufacturer', id: 'activewear' },
      { name: 'Casual wear', href: '/private-label-casual-wear-manufacturer', id: 'casual-wear' },
      { name: 'Outerwear', href: '/custom-outerwear-manufacturer', id: 'outerwear' },
      { name: 'Soccer balls', href: '/custom-soccer-ball-manufacturer', id: 'soccer-balls' },
    ],
    also: {
      lead: 'We also make',
      link: { name: 'sports accessories', href: '/custom-sports-accessories-manufacturer' },
    },
  },
  /** The product lines inside those categories that have a page of their own (owner, 23 Dec 2026). */
  linePages: {
    lead: 'Some lines have a page of their own:',
    links: [
      {
        name: 'American football uniforms',
        href: '/custom-american-football-uniform-manufacturer',
      },
      { name: 'leggings and sports bras', href: '/custom-leggings-and-sports-bra-manufacturer' },
      { name: 'hoodies and tracksuits', href: '/custom-hoodie-and-tracksuit-manufacturer' },
      { name: 'sublimated sportswear', href: '/custom-sublimation-sportswear-manufacturer' },
      { name: 'low-MOQ orders', href: '/low-moq-sportswear-manufacturer' },
    ],
    close: '.',
  },
  certificates: {
    // "Our certification ecosystem" until 2026-11-28; the owner kept the lines and asked for plain
    // words.
    heading: 'Audits and certificates',
    // The lines and the closing promise come from `companyFacts.ts` at render time, marked
    // `data-facts` as the policies hub marks them.
  },
  /** The buying facts, as one measured line: our days solid, the buyer's dotted (owner, 2026-12-24). */
  order: {
    heading: 'What a first order takes.',
    lead: `Our standard minimum is ${STANDARD_MINIMUM} pieces per style. For a first order, you can start with a test run of ${factValue('Minimum')} pieces per style.`,
    steps: [
      { title: 'Your sample', body: SAMPLE_TIME },
      { title: 'You approve it', body: '' },
      { title: 'Your order', body: LEAD_TIME },
      { title: 'Shipped', body: SHIPS_TO },
    ],
  },
  crossLink: { name: "See how it's made", href: '/inside-the-factory' },
} as const

/**
 * The environmental policy's four commitment lines, read from the policy's own list so the two
 * pages can never disagree (the words live once, in `policies.ts`, approved 2026-10-07).
 */
export const ENVIRONMENTAL_LINES: readonly string[] = (() => {
  const policy = POLICIES.find((entry) => entry.path === '/policies/environmental')
  const commit = policy?.sections.find((section) => section.id === 'commit')
  const list = commit?.blocks.find((block) => block.kind === 'list')
  return list?.kind === 'list' ? list.items : []
})()

/** The /inside-the-factory page's own words. */
export const FACTORY_PAGE = {
  path: '/inside-the-factory',
  title: 'Inside the factory: manufacturing in Sialkot',
  description: `Cutting, printing, stitching, QC and packing in a ${FLOOR} sq m Sialkot facility, with about 83% of its electricity from solar. Five stages, five checkpoints.`,
  /** The mono label over the hero, built from the shared address constant (never typed), in
      normal letters as every page's hero label is (VA-44; it was uppercased here until the site
      check of 2026-10-26, impeccable I-13). */
  label: `[ ${POSTAL_ADDRESS.street} · ${POSTAL_ADDRESS.locality} · ${COUNTRY_NAME} ]`,
  hero: {
    /** The words before the accent; the page draws `heading` + `accent` as one headline. */
    heading: 'Inside the',
    accent: 'factory',
    subtitle:
      'Every order moves through five stages, and each stage has its own checkpoint. This is how private label sportswear gets made.',
  },
  walkthrough: {
    heading: 'Five stages. Five checkpoints.',
    stages: [
      {
        title: 'Pre-Production & Planning',
        body: 'We talk through your needs, prototype virtually, source certified materials, and approve the sample together.',
        badge: 'Tech pack approved.',
        photos: ['showroom'],
      },
      {
        title: 'Material Preparation & Sourcing',
        body: 'Incoming fabric is checked for colorfastness, shrinkage and tensile strength, and pre-treated before anything reaches the floor.',
        badge: 'Materials approved for the floor.',
        // The GSM cutter beside the lab (owner's camera photo, 2026-12-09).
        photos: ['lab', 'gsm-cutter'],
      },
      {
        title: 'Cutting & Initial Processing',
        /*
         * The owner's choice of 2026-11-06 (buyer library, final read, option a): "90–95%" was a figure
         * no measurement of ours stood behind, and he cuts on an automatic cutter and by knife (his
         * cutting-room answers). The fabrics guide reads this line word for word.
         */
        body: 'Marker software nests the patterns to use as much of the fabric as it can, and our cutting room cuts them on an automatic cutter or by knife.',
        badge: 'Dimensional accuracy verified.',
        // The owner's cutting photo (2026-12-09) replaces the drawn panel of 2026-10-09, and Cutting
        // returns to the gallery below, as that note promised.
        photos: ['cutting'],
      },
      {
        title: 'Assembly, Finishing & Customization',
        body: 'Garments are sewn with overlock, cover-stitch and flatlock seams, reinforced and finished. Sublimation printing and precision embroidery add the custom work.',
        badge: 'Assembly quality verified.',
        // Four, as stage 5: the stitching floor, a sewing machine, printing and embroidery (2026-12-09).
        photos: ['stitching', 'sewing-machine', 'screen-printing', 'embroidery'],
      },
      {
        title: 'Quality Assurance, Packaging & Delivery',
        body: 'Every batch is inspected in line and again at AQL final inspection. Finished garments are wash-tested for shrinkage, colorfastness to washing and appearance after washing. Rework, labels and traceability records follow, and feedback keeps improving the process.',
        badge: 'Batch accepted, shipment authorized.',
        photos: ['inspection', 'final-check', 'tagging', 'packing'],
      },
    ] as const satisfies readonly Stage[],
    /** After the stages, the site keeps telling the order one way (D23, X21): the guide's steps. */
    /** The policies the five stages run under, linked by their own titles under the close (owner,
        2026-10-26: each had 1-2 links pointing to it; claude-seo S-14). */
    policyLinks: [
      '/policies/health-and-safety',
      '/policies/quality',
      '/policies/labor-rights',
    ] as const,
    close: {
      text: 'These five stages happen on one site, across six buildings. The steps you take as a buyer, from first message to shipment, are in',
      linkName: 'How a private label order works',
      href: '/guides/how-a-private-label-order-works',
    },
  },
  /** Decorative, aria-hidden; the same words appear as the stage titles. */
  marquee: ['PRE-PRODUCTION', 'MATERIALS', 'CUTTING', 'ASSEMBLY', 'QC & PACKING'] as const,
  gallery: {
    heading: 'Walk the floor.',
    // No captions anywhere (owner, 2026-10-05, confirmed 2026-10-09): labels name each set.
    sets: [
      // Cutting and Embroidery joined on 2026-12-09 with the owner's new photos.
      { label: 'Cutting', photos: ['cutting'] },
      { label: 'Printing', photos: ['screen-printing'] },
      { label: 'Embroidery', photos: ['embroidery'] },
      { label: 'Stitching', photos: ['stitching', 'sewing-machine', 'sewing-closeup'] },
      {
        label: 'Quality Control',
        photos: [
          'inspection',
          'hand-inspection',
          'final-check',
          'lab',
          'gsm-cutter',
          'specimen-rack',
        ],
      },
      { label: 'Packing', photos: ['tagging', 'packing'] },
      // Closes the gallery across the page: the two columns above then end within 133px of each
      // other, against 482px with it at the foot of the right one (measured 2026-10-26, 1440px).
      { label: 'The Building', photos: ['exterior'], full: true },
    ] as const satisfies readonly GallerySet[],
  },
  howWeRunIt: {
    label: '[ FOR A BETTER TOMORROW ]',
    heading: 'How we run it',
    stat: 'About 83%',
    statWords: "of the factory's electricity comes from the solar panels on our roof",
    // The policy's own solar line is left out here: the stat and its words above say it
    // (owner, 2026-10-26). The policy page keeps all four.
    lines: ENVIRONMENTAL_LINES.filter((line) => !line.startsWith('Solar panels on the roof')),
    link: { name: 'Our environmental policy', href: '/policies/environmental' },
  },
  verification: {
    label: '[ VERIFICATION & QC RECORDS ]',
    heading: 'How to verify our records',
    lead: 'Buyers can check our company registration before ordering, see who holds each audit and certificate, and get the final inspection sheet before shipment.',
    checks: [
      {
        title: 'SECP company registration',
        // The vetting guide's own method (`guideLibrary.ts`, "How to check that a company in
        // Pakistan is registered"): the CUIN record, never the name search (owner, 2026-12-19).
        body: 'Ask us for our CUIN, our registration number with the Securities and Exchange Commission of Pakistan (SECP). The SECP’s online record for that number, on its eServices site, shows the registered name, the date of incorporation and whether the company is active. The SECP’s name search is a different tool, for checking whether a name is available.',
      },
      {
        // `CERTIFICATION`'s approved sentence, word for word (owner, 2026-12-19).
        title: 'Sedex registration and SMETA audit',
        body: 'Our sister company, DURUS INDUSTRIES, is SEDEX-registered and SMETA-audited, and we make our clothes in its buildings.',
      },
      {
        title: 'Supplier certificates on request',
        body: 'RUN APPAREL holds no certificates or audits in its own name. Mill and supplier ISO 9001, OEKO-TEX, and GRS certificates, along with amfori BSCI audits, are shared alongside your fabric selection.',
      },
    ] as const,
    sampleAql: {
      heading: 'Sample final AQL inspection summary (redacted)',
      note: 'Illustrative structure of the final inspection sheet shared before shipment release; client identifiers and order references are redacted.',
      columns: {
        checkpoint: 'Checkpoint',
        standard: 'Standard checked',
        outcome: 'Release requirement',
      },
      rows: [
        {
          checkpoint: 'Sampling standard',
          standard: 'ISO 2859-1 / ANSI Z1.4 General Inspection Level II',
          outcome: 'Lot sampled across sizes and colors',
        },
        {
          checkpoint: 'Defect thresholds',
          standard: 'Critical 0 · Major AQL 2.5 · Minor AQL 4.0',
          outcome: 'Within accept limit before packing release',
        },
        {
          checkpoint: 'Measurements & construction',
          standard: 'Approved tech pack graded spec and seam check',
          outcome: 'Overlock, cover-stitch, and flatlock verified',
        },
        {
          checkpoint: 'Wash & fabric checks',
          standard: 'Shrinkage, colorfastness to washing, appearance after washing',
          outcome: 'Passed lab check against approved standard',
        },
        {
          checkpoint: 'Labeling, packing & traceability',
          standard: 'Care labels, size tags, carton count, batch traceability',
          outcome: 'Batch accepted, shipment authorized',
        },
      ] as const,
    },
    links: [
      {
        name: 'Verification & certification FAQ',
        href: '/faq/quality-and-certifications#verify-records',
      },
      { name: 'Read the AQL inspection guide', href: '/guides/aql-inspection' },
    ] as const,
  },
  crossLink: { name: 'Our story since 1889', href: '/about' },
} as const

/** The pages' paths, for `COMPANY_PATHS` to register (one source of truth, `companyPages.ts`). */
export const ABOUT_FACTORY_PATHS: readonly string[] = [ABOUT_PAGE.path, FACTORY_PAGE.path]

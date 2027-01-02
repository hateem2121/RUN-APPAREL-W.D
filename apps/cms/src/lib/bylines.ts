import { AUTHOR_ROLES_RU } from './bylines.ru'
import { hasRussianTwin, type Locale, ruPath } from './locale'

/**
 * Who wrote a page, when it first went live, and when its words last changed (findability audit,
 * 2026-10-08).
 *
 * WHY. Google's Article guide (updated 2026-09-08) recommends `author`, `datePublished` and
 * `dateModified`; a sitemap's `lastmod` is used only when it is "consistently and verifiably
 * accurate" (Google's sitemap guide, updated 2026-07-08); and a reader, person or AI, trusts a
 * page more when it says who wrote it and when. Until this day the guides said none of it.
 *
 * WHO (owner, 2026-10-08): orders, minimums and samples, packaging, and shipping by the
 * merchandiser; printing and fabrics by the production in-charge; the 3D reference, the cost guide
 * and the country comparison by M. Hateem Jamshaid; the policies and careers by HR. A role is printed as the owner wrote it. In
 * structured data a role is not a person's name, so those pages are the company's
 * (`guideArticleJsonLd` in `structuredData.ts`).
 *
 * ⚠️ THE DATES ARE MEASURED, NEVER TYPED FROM MEMORY. `published` is the time of the commit that
 * first shipped the page; `changed.on` the time of the last commit that changed its visible words,
 * found on 2026-10-08 by rebuilding every earlier version of the page and comparing. `words` is the
 * fingerprint of the words at that moment: `bylines.test.ts` fingerprints them now and fails when
 * they differ, so the words cannot change while the date stands still (the owner's choice: the date
 * is the last real change to the text, kept true automatically). When it fails, set `on` to the time
 * of your change and `words` to the fingerprint the failure prints.
 *
 * ⚠️ A POLICY'S DATE IS THE DAY THE OWNER APPROVED ITS WORDS (`lastReviewed`, policies.ts), and the
 * test holds the two to the same day: new words for a policy mean a new approval.
 */

export type Author =
  | {
      readonly kind: 'person'
      readonly name: string
      /** Google's Article guide: the role in `jobTitle`, never in the name. */
      readonly jobTitle: string
      /** The site page (with anchor) that identifies the person (Google: `author.url`). */
      readonly path: string
      /** Verified personal profile URLs (e.g., LinkedIn), omitted from JSON-LD when empty. */
      readonly sameAs?: readonly string[]
    }
  | { readonly kind: 'role'; readonly role: string }

/** The five soccer balls: new files, colour names and texts, and TORO (owner, 24 and 25 Dec 2026). */
const BALLS = '2026-12-25T08:59:51+05:00'

/** The short answer under every guide's opening lines (owner, 25 Dec 2026), and its Russian twin. */
const GUIDE_ANSWERS = '2026-12-25T14:10:09+05:00'
const RU_GUIDE_ANSWERS = '2026-12-25T14:10:10+05:00'

export const AUTHORS = {
  // One name and one title everywhere, About included (owner, 2026-10-26, site check S-04: the
  // guides said "M. Hateem Jamshaid" with no title and About "M. Hateem Jamshaid Iqbal").
  hateem: {
    kind: 'person',
    name: 'M. Hateem Jamshaid',
    jobTitle: 'Business Development Director',
    path: '/about#m-hateem-jamshaid',
  },
  merchandiser: { kind: 'role', role: 'Merchandiser, RUN APPAREL' },
  production: { kind: 'role', role: 'Production in-charge, RUN APPAREL' },
  hr: { kind: 'role', role: 'HR, RUN APPAREL' },
  // The about and factory pages (the about-factory build, 2026-10-09): factual pages, so a
  // content role rather than a person (owner offered "Content Team" or "Marketing Team" and
  // left the choice; Content was chosen for exactly this reason).
  contentTeam: { kind: 'role', role: 'Content Team, RUN APPAREL' },
} as const satisfies Record<string, Author>

type BylineChange = {
  readonly on: string
  readonly words: string
}

export type Byline = {
  readonly author: Author
  /** ISO 8601 with the zone, as Google's Article guide asks. */
  readonly published: string
  readonly changed: BylineChange
  readonly changedRu: BylineChange
}

const byline = (
  author: Author,
  published: string,
  on: string,
  words: string,
  ruOn: string,
  ruWords: string,
): Byline => ({
  author,
  published,
  changed: { on, words },
  changedRu: { on: ruOn, words: ruWords },
})

/** The first three guides shipped together (#104), the next three in #105, shipping in #107. */
const GUIDES_1 = '2026-09-30T20:06:49+05:00'
const GUIDES_2 = '2026-09-30T20:43:00+05:00'
const GUIDES_3 = '2026-09-30T22:15:50+05:00'
/** The cost guide and the country comparison, approved by the owner (findability audit). */
const NEW_GUIDES = '2026-10-08T16:38:58+05:00'
/** The policies, careers and community pages (#141). */
const POLICIES_LIVE = '2026-10-07T12:40:02+05:00'
/** The commit that shipped the about and factory pages' approved words (092a086). */
const ABOUT_FACTORY_WORDS = '2026-10-09T12:15:37+05:00'
/**
 * "One building" corrected to six buildings on one site, every word approved by the owner. It
 * replaced the dates of the polish build (#128), careers' form (#143) and the factory headline's fix
 * on every page it touched, so those three constants went with it.
 */
const SIX_BUILDINGS = '2026-10-15T15:41:44+05:00'
/**
 * The site check's words (owner, 2026-10-26): About's bands merged and its repeated figures cut,
 * the factory gallery and its policy links, careers' two policy links, the em dashes replaced, and
 * eight guides' approved sections. It replaced the date of the reference garments' links
 * (2026-10-08) on the 3D and fabrics guides, so that constant went with it.
 */
const SITE_CHECK = '2026-10-26T16:22:42+05:00'
/**
 * Wave 1 of the buyer library (owner approved the words, 2026-11-05): the soccer-ball guide and the
 * page on how the guides are written are new; the order and minimum-order guides gained sections;
 * and a sample "usually" takes its days on every page that says so (owner: sample time varies).
 * It replaced the dates of step 05's photo (2026-10-17, the order guide) and of the legal framing
 * (2026-11-04, the country guide and About), their last uses, so those constants went with them.
 */
const WAVE_ONE = '2026-11-05T20:07:40+05:00'
/**
 * The buyer library (owner approved every word, 2026-11-06, "All approved as written"): fifteen new
 * guides, four guides deepened (printing, fabrics, shipping, cost), the ball guide's US age groups,
 * and the factory page's cutting line without its "90–95%". The time the words were committed.
 * It replaced the dates of the factory page's wash tests (2026-11-05) and of the ball guide's fact
 * checks (2026-11-05), their last uses, so those constants went with them.
 */
const LIBRARY = '2026-11-06T17:05:02+05:00'
/** The solar share corrected from about 80% to 83% (owner, 2026-11-11), on the factory page and the environmental policy. */
const SOLAR_83 = '2026-11-10T19:10:00+00:00'
/**
 * The tech pack guide and its free template (C1), and the three small tools in the fabrics, shipping
 * and ball guides (C6): owner approved every word on 2026-11-06. The time the words were committed.
 */
const TECH_PACK_AND_TOOLS = '2026-11-06T20:34:06+05:00'
/**
 * C2, C3 and C7 go live with the team's facts in (owner, 2026-11-08, question tool rounds 1-3: the
 * QC checklist's defect examples, the six check methods, and the C7 counts to 8 November 2026,
 * email and form only). First live AND last changed then; the time the facts were committed.
 */
const HELD_GUIDES_LIVE = '2026-11-08T19:05:18+05:00'
/** The AI-made inspector gave way to a real photo, and two AI items got their label (owner, 24 Dec 2026). */
const REAL_INSPECTION_PHOTO = '2026-12-24T15:07:20+05:00'
/** Missing internal links to Activewear, Teamwear and Soccer Balls plus two tightened search descriptions (owner, 29 Dec 2026). */
const GUIDE_SEO_LINKS = '2026-12-29T11:06:52+05:00'
/** Inline links to the six specialty buyer pages and two replaced EU source URLs (owner, 29 Dec 2026). */
const BUYER_LINKS_AND_EU_SOURCES = '2026-12-29T12:46:10+05:00'
/** Two prints that change, slub jersey and pongee lining, which the owner makes (1 Jan 2027). */
const MORE_MATERIALS = '2027-01-01T17:20:27+05:00'
/*
 * The words' fingerprints, as `bylines.test.ts` computes them. Filled from that test's failure
 * output the first time (the same way every date here is measured, never guessed); the test then
 * fails again if the words move without this moving.
 */
const ABOUT_FACTORY_FINGERPRINTS = {
  '/about': '8323ce51354b',
  '/inside-the-factory': '29282bdc9e17',
} as const

/*
 * Russian byline commit timestamps (backfilled from git history so every Russian guide, policy,
 * careers, about and factory page carries the exact commit time its Russian copy last changed).
 */
/** Russian section launch (#398, commit 1ca9639e). */
const RU_LAUNCH = '2026-11-15T20:54:09+05:00'
/** Russian wording refinements on quality policy and careers (#402, commit cf445ea5). */
const RU_WORDING_FIX = '2026-11-15T18:09:26+00:00'
/** Russian B2B search titles across guides and environmental policy (#727, commit 73be17b2). */
const RU_SEO_TITLES = '2026-12-12T17:55:30+00:00'

/** Headings that grow with the reader's text, and the words of 2 Jan 2027 (D77). */
const LARGE_TEXT = '2027-01-02T11:46:35+05:00'
/** Ball panels are cut first, then screen printed, and the Russian word for a wound bladder (owner, 2 Jan 2027). */
const CUT_THEN_PRINT = '2027-01-02T17:35:01+05:00'

/** The ball guide answers what people search: how a ball is made, and what is inside one (owner, 2 Jan 2027, D81). */
const BALL_GUIDE_ANSWERS = '2027-01-02T19:35:09+05:00'

export const BYLINES: Readonly<Record<string, Byline>> = {
  '/guides/how-a-private-label-order-works': byline(
    AUTHORS.merchandiser,
    GUIDES_1,
    GUIDE_ANSWERS,
    '70f82030385e',
    RU_GUIDE_ANSWERS,
    'f31b73a53852',
  ),
  '/guides/3d-garment-reference': byline(
    AUTHORS.hateem,
    GUIDES_1,
    GUIDE_ANSWERS,
    'eb9131509f47',
    RU_GUIDE_ANSWERS,
    '3e51c70740b2',
  ),
  '/guides/minimum-order-and-samples': byline(
    AUTHORS.merchandiser,
    GUIDES_1,
    BUYER_LINKS_AND_EU_SOURCES,
    'b980dd9781d4',
    BUYER_LINKS_AND_EU_SOURCES,
    'a44fb69fbb9d',
  ),
  '/guides/garment-printing-methods': byline(
    AUTHORS.production,
    GUIDES_2,
    CUT_THEN_PRINT,
    '49fce43f3cf7',
    CUT_THEN_PRINT,
    '66824e27bc23',
  ),
  '/guides/sportswear-fabrics-and-weights': byline(
    AUTHORS.production,
    GUIDES_2,
    MORE_MATERIALS,
    '9141d00e83fe',
    MORE_MATERIALS,
    'bff2e4a5d129',
  ),
  '/guides/private-label-packaging': byline(
    AUTHORS.merchandiser,
    GUIDES_2,
    GUIDE_ANSWERS,
    'e2c13479d12f',
    RU_GUIDE_ANSWERS,
    'a13fb47c5546',
  ),
  '/guides/shipping-and-import-duties': byline(
    AUTHORS.merchandiser,
    GUIDES_3,
    GUIDE_ANSWERS,
    '9e029bd9af5a',
    RU_GUIDE_ANSWERS,
    '5b541364c58b',
  ),
  '/guides/cost-to-start-an-activewear-brand': byline(
    AUTHORS.hateem,
    NEW_GUIDES,
    BUYER_LINKS_AND_EU_SOURCES,
    '699e6f496224',
    BUYER_LINKS_AND_EU_SOURCES,
    '79a7341ba8a4',
  ),
  '/guides/pakistan-vs-china-vs-turkey': byline(
    AUTHORS.hateem,
    NEW_GUIDES,
    GUIDE_ANSWERS,
    '891c624e304c',
    RU_GUIDE_ANSWERS,
    'ef8cdc40dedb',
  ),
  // Writers chosen by the owner, 2026-11-05: the ball guide by production, the page on how the
  // guides are written by the Content Team.
  // 2026-12-15: added links to all four ball 360° film watch pages (EN & RU).
  '/guides/how-soccer-balls-are-made': byline(
    AUTHORS.production,
    WAVE_ONE,
    BALL_GUIDE_ANSWERS,
    '0b646e764063',
    BALL_GUIDE_ANSWERS,
    '4b81e1d8d71f',
  ),
  '/guides/how-we-write-our-guides': byline(
    AUTHORS.contentTeam,
    WAVE_ONE,
    GUIDE_ANSWERS,
    'a5bde58a9dca',
    RU_GUIDE_ANSWERS,
    'a7d28e7f0c23',
  ),
  // The buyer library's new guides, each signed as the owner chose (2026-11-06; drafts' section 1).
  '/guides/how-to-vet-a-clothing-manufacturer': byline(
    AUTHORS.merchandiser,
    LIBRARY,
    BUYER_LINKS_AND_EU_SOURCES,
    'cc1ebfa0f685',
    BUYER_LINKS_AND_EU_SOURCES,
    '4070b65f8cb8',
  ),
  '/guides/clothing-labels': byline(
    AUTHORS.merchandiser,
    LIBRARY,
    GUIDE_SEO_LINKS,
    '8d0446e4451e',
    GUIDE_SEO_LINKS,
    'b0889f922b33',
  ),
  '/guides/apparel-trims': byline(
    AUTHORS.production,
    LIBRARY,
    GUIDE_SEO_LINKS,
    '1c51d5bbd69e',
    GUIDE_SEO_LINKS,
    '6b1c226a1631',
  ),
  '/guides/sportswear-fibers': byline(
    AUTHORS.production,
    LIBRARY,
    GUIDE_ANSWERS,
    '96cf3ac60f40',
    CUT_THEN_PRINT,
    'f3803582f8a1',
  ),
  '/guides/yarn-count-and-denier': byline(
    AUTHORS.production,
    LIBRARY,
    GUIDE_ANSWERS,
    'e24c353df6fd',
    RU_GUIDE_ANSWERS,
    '320a9e2b597c',
  ),
  '/guides/sportswear-pattern-making': byline(
    AUTHORS.production,
    LIBRARY,
    BUYER_LINKS_AND_EU_SOURCES,
    '33f2f3fa8498',
    BUYER_LINKS_AND_EU_SOURCES,
    '0df0eb23fe51',
  ),
  '/guides/stitch-and-seam-types': byline(
    AUTHORS.production,
    LIBRARY,
    BUYER_LINKS_AND_EU_SOURCES,
    'ed00f3dd0edf',
    BUYER_LINKS_AND_EU_SOURCES,
    '61faf1acb3dd',
  ),
  '/guides/outerwear-and-waterproof-fabrics': byline(
    AUTHORS.production,
    LIBRARY,
    MORE_MATERIALS,
    '1711b6eaf534',
    MORE_MATERIALS,
    '8b722475b59c',
  ),
  '/guides/dyeing-and-color-matching': byline(
    AUTHORS.production,
    LIBRARY,
    GUIDE_SEO_LINKS,
    'a89a3901fde1',
    GUIDE_SEO_LINKS,
    '8c9ae9424e82',
  ),
  '/guides/garment-cutting': byline(
    AUTHORS.production,
    LIBRARY,
    CUT_THEN_PRINT,
    '0075c045a4c3',
    CUT_THEN_PRINT,
    'a6c1335b43f2',
  ),
  '/guides/sportswear-compliance-by-market': byline(
    AUTHORS.merchandiser,
    LIBRARY,
    BUYER_LINKS_AND_EU_SOURCES,
    'bac04d51d7b5',
    BUYER_LINKS_AND_EU_SOURCES,
    '63546221b3c5',
  ),
  '/guides/apparel-manufacturing-machinery': byline(
    AUTHORS.production,
    LIBRARY,
    CUT_THEN_PRINT,
    '8ec406afa3cd',
    CUT_THEN_PRINT,
    '6d1fa22c9a9e',
  ),
  '/guides/apparel-design-software': byline(
    AUTHORS.contentTeam,
    LIBRARY,
    GUIDE_ANSWERS,
    '62797b1717c6',
    RU_GUIDE_ANSWERS,
    'accf89e2a0fe',
  ),
  '/guides/how-to-order-team-kits': byline(
    AUTHORS.merchandiser,
    LIBRARY,
    BUYER_LINKS_AND_EU_SOURCES,
    '696424d3473b',
    BUYER_LINKS_AND_EU_SOURCES,
    'de5c363e1563',
  ),
  '/guides/apparel-manufacturing-technology': byline(
    AUTHORS.contentTeam,
    LIBRARY,
    BUYER_LINKS_AND_EU_SOURCES,
    '4ddb6bd04ef0',
    BUYER_LINKS_AND_EU_SOURCES,
    'ffeb6880e1fa',
  ),
  // C1, signed by the merchandiser (owner, 2026-11-06).
  '/guides/tech-pack-template': byline(
    AUTHORS.merchandiser,
    TECH_PACK_AND_TOOLS,
    GUIDE_ANSWERS,
    'a407a24b2304',
    RU_GUIDE_ANSWERS,
    'c5ff09f905b1',
  ),
  // C2, C3 and C7 (held 6-8 Nov 2026 for the team's facts): signed by the merchandiser, the
  // production in-charge and the Content Team.
  '/guides/aql-inspection': byline(
    AUTHORS.merchandiser,
    HELD_GUIDES_LIVE,
    GUIDE_ANSWERS,
    '9b79366c6b10',
    RU_GUIDE_ANSWERS,
    'c81cb18dd895',
  ),
  '/guides/fabric-and-garment-testing': byline(
    AUTHORS.production,
    HELD_GUIDES_LIVE,
    LARGE_TEXT,
    'd2e64632398a',
    LARGE_TEXT,
    '658333527738',
  ),
  '/guides/what-sportswear-buyers-ask': byline(
    AUTHORS.contentTeam,
    HELD_GUIDES_LIVE,
    GUIDE_ANSWERS,
    '26c05607f246',
    RU_GUIDE_ANSWERS,
    'b5eccd028cde',
  ),
  '/policies/workplace-conduct': byline(
    AUTHORS.hr,
    POLICIES_LIVE,
    SIX_BUILDINGS,
    'c46e5065c8c4',
    RU_LAUNCH,
    'cb8d55574f19',
  ),
  '/policies/health-and-safety': byline(
    AUTHORS.hr,
    POLICIES_LIVE,
    SIX_BUILDINGS,
    'f28729f2a376',
    RU_LAUNCH,
    'e8ccf616de35',
  ),
  '/policies/health-and-vaccination': byline(
    AUTHORS.hr,
    POLICIES_LIVE,
    POLICIES_LIVE,
    '0f373df3c882',
    RU_LAUNCH,
    '8943cbfe4ca3',
  ),
  '/policies/equal-opportunity': byline(
    AUTHORS.hr,
    POLICIES_LIVE,
    POLICIES_LIVE,
    'f7b578a1207f',
    RU_LAUNCH,
    '65c4dd356a39',
  ),
  '/policies/labor-rights': byline(
    AUTHORS.hr,
    POLICIES_LIVE,
    POLICIES_LIVE,
    'e7040ea909d2',
    RU_LAUNCH,
    'a8d1abd32d2c',
  ),
  '/policies/quality': byline(
    AUTHORS.hr,
    POLICIES_LIVE,
    POLICIES_LIVE,
    'e442ac2701ef',
    RU_WORDING_FIX,
    '689a1783408f',
  ),
  '/policies/environmental': byline(
    AUTHORS.hr,
    POLICIES_LIVE,
    SOLAR_83,
    '57795f17ef14',
    RU_SEO_TITLES,
    '9d59e5a2da66',
  ),
  '/careers': byline(
    AUTHORS.hr,
    POLICIES_LIVE,
    SITE_CHECK,
    '998d9a7f5371',
    RU_WORDING_FIX,
    '507b84555aa6',
  ),
  // The about and factory pages: first shipped in 092a086; their words last changed in the site
  // check. The fingerprint is `bylines.test.ts`'s of the words at that moment.
  '/about': byline(
    AUTHORS.contentTeam,
    ABOUT_FACTORY_WORDS,
    BALLS,
    ABOUT_FACTORY_FINGERPRINTS['/about'],
    BALLS,
    '2c1d56e4f617',
  ),
  '/inside-the-factory': byline(
    AUTHORS.contentTeam,
    ABOUT_FACTORY_WORDS,
    REAL_INSPECTION_PHOTO,
    ABOUT_FACTORY_FINGERPRINTS['/inside-the-factory'],
    REAL_INSPECTION_PHOTO,
    'b7291b93bf87',
  ),
}

/**
 * The byline of a page that has one; `bylines.test.ts` checks every guide, policy and careers has.
 * When `locale` is `'ru'`, `changed` carries the Russian copy's modification date and fingerprint.
 */
export function bylineFor(path: string, locale: Locale = 'en'): Byline | undefined {
  const entry = BYLINES[path]
  if (!entry) return undefined
  return locale === 'ru' ? { ...entry, changed: entry.changedRu } : entry
}

/**
 * The words the byline prints for its writer. On a Russian page a role is in Russian
 * (`bylines.ru.ts`, which throws at build for a role it lacks); a person's name stays as written.
 */
export const authorName = (author: Author, locale: Locale = 'en'): string => {
  if (author.kind === 'person') return author.name
  if (locale === 'en') return author.role
  const role = AUTHOR_ROLES_RU[author.role]
  if (!role) throw new Error(`bylines.ru.ts: no Russian for the byline role "${author.role}"`)
  return role
}

/**
 * The site path (with anchor) that identifies a named author, localized for Russian pages when the
 * target page has a Russian twin. Shared by `Byline.tsx` and `structuredData.ts` so the visible
 * anchor link and JSON-LD `author.url` cannot drift.
 */
export function authorProfilePath(
  author: Extract<Author, { kind: 'person' }>,
  locale: Locale = 'en',
): string {
  const basePath = author.path.split('#')[0] ?? author.path
  return locale === 'ru' && hasRussianTwin(basePath) ? ruPath(author.path) : author.path
}

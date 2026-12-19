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

/**
 * Structured comparison and reference tables added to five tabular guides (EN & RU) alongside
 * shared GuideTable extraction (2026-12-19). Measured `Asia/Karachi` time from `date`.
 * Replaced the last uses of MINIMUM_SITEWIDE (2026-12-12T10:21:11+05:00) and RU_MINIMUM_SITEWIDE
 * (2026-12-12T07:01:56+00:00), kept here in history.
 */
const SHARED_SPEC_TABLES = '2026-12-19T08:38:09+05:00'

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
/**
 * Expanded 4th-generation profile on /about and self-service verification guidance plus redacted
 * sample AQL summary on /inside-the-factory (EN & RU, 2026-12-19). Measured `Asia/Karachi` time
 * from `date`. Replaced NEW_FACTORY_MEDIA (2026-12-09T19:05:17+05:00), RELATIONSHIP_SENTENCE
 * (2026-12-06T13:28:06+05:00), RU_RELATIONSHIP (2026-12-06T13:59:59+05:00), and RU_FACTORY_MEDIA
 * (2026-12-09T20:53:21+05:00), kept here in history.
 */
const TRUST_AND_VERIFICATION = '2026-12-19T08:39:16+05:00'
/**
 * The factory page's verification steps brought back to the approved copy: the CUIN record, not the
 * SECP name search; DURUS INDUSTRIES in the approved words only; a lead line that promises only
 * what a buyer can check (owner, 2026-12-19). Measured
 * `Asia/Karachi` time from `date`.
 */
const VERIFICATION_COPY_FIX = '2026-12-19T15:14:33+05:00'
/**
 * Inline buyer-page links added across the 29 guides that had none (2026-12-12): existing approved
 * phrases linked to the 7 commercial buyer pages, with visible prose unchanged. The time from `date`.
 * Replaced the last uses of 15 earlier guide dates, kept here in history: PRICE_TERMS
 * (2026-11-06T17:20:46+05:00), GUIDE_PHOTOS (2026-11-19T19:44:55+05:00), PHOTOS_PLACED
 * (2026-11-24T10:38:07+05:00), GUIDE_PHOTOS_SIX (2026-12-10T13:24:58+05:00), GUIDE_PHOTOS_THREE
 * (2026-12-10T14:38:23+05:00), NO_PROGRAM_NAME (2026-12-10T14:49:42+05:00), SEARCH_TITLES
 * (2026-12-10T15:16:02+05:00), FILES_LINK_AND_TITLE (2026-12-10T17:30:29+05:00), GUIDE_LIVE_3D
 * (2026-12-10T19:53:38+05:00), FREE_TEMPLATES (2026-12-10T20:17:28+05:00), GUIDE_DIAGRAMS
 * (2026-12-10T22:10:49+05:00), TEMPLATE_REQUESTS (2026-12-11T09:13:41+05:00), MINIMUM_STANDARD
 * (2026-12-11T09:54:48+05:00), AQL_DIAGRAM (2026-12-11T14:49:45+05:00) and SHIPPING_TRANSIT
 * (2026-12-11T14:56:06+05:00).
 */
const GUIDE_BUYER_LINKS = '2026-12-12T16:03:08+05:00'
/**
 * Static HTML workbook preview tables added directly above all four template request forms in EN
 * and RU, plus Excel metadata/H1 alignment on /guides/tech-pack-template (2026-12-15). Measured
 * `Asia/Karachi` time from `date`. Replaced TEMPLATE_MANUAL_REVIEW (2026-12-12T18:47:00+00:00)
 * and RU_TEMPLATE_MANUAL_REVIEW (2026-12-12T21:07:10+00:00), kept here in history.
 */
const TEMPLATE_PREVIEWS = '2026-12-15T11:29:43+05:00'
/**
 * Guide H1 alignment and apparel-trims search title/description update (2026-12-12): updated H1s
 * on clothing-labels, apparel-trims, yarn-count-and-denier, apparel-design-software, and
 * fabric-and-garment-testing, plus apparel-trims metaTitle and description (re-measured after
 * merging GUIDE_BUYER_LINKS; prior timestamp 2026-12-12T15:57:21+05:00). Measured `Asia/Karachi`
 * time from `date`.
 */
const GUIDE_HEADLINES_AND_JSONLD = '2026-12-12T22:20:05+05:00'
/**
 * Top four guides content, comparison tables, buyer/cross-guide links, ASTM/ISO stitch search
 * title, and HowTo structured data upgrade (2026-12-15). Measured `Asia/Karachi` time from `date`.
 */
const TOP_GUIDES_CONTENT_UPGRADE = '2026-12-15T19:04:07+05:00'
/**
 * Hero calculator jump links, TOC tool anchors, yarn guide converter promotion + comparison
 * section (EN & RU), and GSM/CBM calculator metadata updates (2026-12-15). Measured `Asia/Karachi`
 * time from `date`.
 */
const HERO_CALCULATOR_AND_YARN_GUIDE = '2026-12-15T18:49:38+05:00'
/*
 * The words' fingerprints, as `bylines.test.ts` computes them. Filled from that test's failure
 * output the first time (the same way every date here is measured, never guessed); the test then
 * fails again if the words move without this moving.
 */
const ABOUT_FACTORY_FINGERPRINTS = {
  '/about': '54d62acea4ee',
  '/inside-the-factory': '8cea49fa2a1d',
} as const

/*
 * Russian byline commit timestamps (backfilled from git history so every Russian guide, policy,
 * careers, about and factory page carries the exact commit time its Russian copy last changed).
 */
/** Russian section launch (#398, commit 1ca9639e). */
const RU_LAUNCH = '2026-11-15T20:54:09+05:00'
/** Russian wording refinements on quality policy and careers (#402, commit cf445ea5). */
const RU_WORDING_FIX = '2026-11-15T18:09:26+00:00'
/** Inline buyer-page links added across Russian guides (#725, commit af90b0fb). */
const RU_GUIDE_BUYER_LINKS = '2026-12-12T16:58:57+00:00'
/** Russian B2B search titles across guides and environmental policy (#727, commit 73be17b2). */
const RU_SEO_TITLES = '2026-12-12T17:55:30+00:00'
/** Russian guide H1 alignment and apparel-trims description (#720, commit c2b4a8ed). */
const RU_GUIDE_HEADLINES = '2026-12-12T20:45:35+00:00'
/** Russian twin upgrade for top four guides: activewear tests, tables, stitch title, links, HowTo (2026-12-15). */
const RU_TOP_GUIDES_CONTENT_UPGRADE = '2026-12-15T19:04:08+05:00'

export const BYLINES: Readonly<Record<string, Byline>> = {
  '/guides/how-a-private-label-order-works': byline(
    AUTHORS.merchandiser,
    GUIDES_1,
    SHARED_SPEC_TABLES,
    '4eca961fd09d',
    SHARED_SPEC_TABLES,
    'f99a91c45094',
  ),
  '/guides/3d-garment-reference': byline(
    AUTHORS.hateem,
    GUIDES_1,
    GUIDE_BUYER_LINKS,
    '997aec779b10',
    RU_GUIDE_BUYER_LINKS,
    'db78cfcd8e83',
  ),
  '/guides/minimum-order-and-samples': byline(
    AUTHORS.merchandiser,
    GUIDES_1,
    SHARED_SPEC_TABLES,
    '81f47653353f',
    SHARED_SPEC_TABLES,
    '8007ddd22aa4',
  ),
  '/guides/garment-printing-methods': byline(
    AUTHORS.production,
    GUIDES_2,
    GUIDE_BUYER_LINKS,
    'eecd70bc6067',
    RU_GUIDE_BUYER_LINKS,
    '39249c231cc6',
  ),
  '/guides/sportswear-fabrics-and-weights': byline(
    AUTHORS.production,
    GUIDES_2,
    HERO_CALCULATOR_AND_YARN_GUIDE,
    '84cc51966881',
    HERO_CALCULATOR_AND_YARN_GUIDE,
    '05e9f7c61f5d',
  ),
  '/guides/private-label-packaging': byline(
    AUTHORS.merchandiser,
    GUIDES_2,
    GUIDE_BUYER_LINKS,
    '075d4e100e96',
    RU_GUIDE_BUYER_LINKS,
    'a9d88e5d5f14',
  ),
  '/guides/shipping-and-import-duties': byline(
    AUTHORS.merchandiser,
    GUIDES_3,
    HERO_CALCULATOR_AND_YARN_GUIDE,
    '6bcc3a53db7a',
    HERO_CALCULATOR_AND_YARN_GUIDE,
    '07e9ac18620c',
  ),
  '/guides/cost-to-start-an-activewear-brand': byline(
    AUTHORS.hateem,
    NEW_GUIDES,
    TEMPLATE_PREVIEWS,
    'c0e24f516095',
    TEMPLATE_PREVIEWS,
    '04c2b5a4181f',
  ),
  '/guides/pakistan-vs-china-vs-turkey': byline(
    AUTHORS.hateem,
    NEW_GUIDES,
    SHARED_SPEC_TABLES,
    '40944becffed',
    SHARED_SPEC_TABLES,
    'c233cc983e07',
  ),
  // Writers chosen by the owner, 2026-11-05: the ball guide by production, the page on how the
  // guides are written by the Content Team.
  // 2026-12-15: added links to all four ball 360° film watch pages (EN & RU).
  '/guides/how-soccer-balls-are-made': byline(
    AUTHORS.production,
    WAVE_ONE,
    '2026-12-16T10:27:16+05:00',
    'c80158ba6a4f',
    '2026-12-16T10:27:17+05:00',
    '8057574798ab',
  ),
  '/guides/how-we-write-our-guides': byline(
    AUTHORS.contentTeam,
    WAVE_ONE,
    GUIDE_BUYER_LINKS,
    '76d21609862d',
    RU_GUIDE_BUYER_LINKS,
    '53931a9c214f',
  ),
  // The buyer library's new guides, each signed as the owner chose (2026-11-06; drafts' section 1).
  '/guides/how-to-vet-a-clothing-manufacturer': byline(
    AUTHORS.merchandiser,
    LIBRARY,
    TEMPLATE_PREVIEWS,
    'a295a2f5d843',
    TEMPLATE_PREVIEWS,
    'db639a376506',
  ),
  '/guides/clothing-labels': byline(
    AUTHORS.merchandiser,
    LIBRARY,
    GUIDE_HEADLINES_AND_JSONLD,
    '9aece0d489eb',
    RU_GUIDE_HEADLINES,
    '5db4d4070681',
  ),
  '/guides/apparel-trims': byline(
    AUTHORS.production,
    LIBRARY,
    TOP_GUIDES_CONTENT_UPGRADE,
    '44b2bf79a7ed',
    RU_TOP_GUIDES_CONTENT_UPGRADE,
    '1a9c883a68be',
  ),
  '/guides/sportswear-fibers': byline(
    AUTHORS.production,
    LIBRARY,
    GUIDE_BUYER_LINKS,
    '8e8b36265f0b',
    RU_SEO_TITLES,
    'aa9dbd133e90',
  ),
  '/guides/yarn-count-and-denier': byline(
    AUTHORS.production,
    LIBRARY,
    HERO_CALCULATOR_AND_YARN_GUIDE,
    'aeb941ed9b6d',
    HERO_CALCULATOR_AND_YARN_GUIDE,
    '5ce2660eb32e',
  ),
  '/guides/sportswear-pattern-making': byline(
    AUTHORS.production,
    LIBRARY,
    '2026-12-16T15:07:39+05:00',
    '24e5d329d23f',
    '2026-12-16T15:07:40+05:00',
    '4b5d9f5d4dc4',
  ),
  '/guides/stitch-and-seam-types': byline(
    AUTHORS.production,
    LIBRARY,
    TOP_GUIDES_CONTENT_UPGRADE,
    'a7a4d8194acf',
    RU_TOP_GUIDES_CONTENT_UPGRADE,
    'd2e511fcae5c',
  ),
  '/guides/outerwear-and-waterproof-fabrics': byline(
    AUTHORS.production,
    LIBRARY,
    GUIDE_BUYER_LINKS,
    '15c875ff1006',
    RU_SEO_TITLES,
    'cae1cf62161d',
  ),
  '/guides/dyeing-and-color-matching': byline(
    AUTHORS.production,
    LIBRARY,
    GUIDE_BUYER_LINKS,
    '6dd958f0144c',
    RU_GUIDE_BUYER_LINKS,
    '721a665aca22',
  ),
  '/guides/garment-cutting': byline(
    AUTHORS.production,
    LIBRARY,
    '2026-12-16T15:07:39+05:00',
    '62f8dca5ecec',
    '2026-12-16T15:07:40+05:00',
    '73a42e8c9b17',
  ),
  '/guides/sportswear-compliance-by-market': byline(
    AUTHORS.merchandiser,
    LIBRARY,
    GUIDE_BUYER_LINKS,
    '1b4814889513',
    RU_GUIDE_BUYER_LINKS,
    'c6cba0e4a27e',
  ),
  '/guides/apparel-manufacturing-machinery': byline(
    AUTHORS.production,
    LIBRARY,
    GUIDE_BUYER_LINKS,
    'f5b614ff0c94',
    RU_GUIDE_BUYER_LINKS,
    '13c99c96a6b7',
  ),
  '/guides/apparel-design-software': byline(
    AUTHORS.contentTeam,
    LIBRARY,
    '2026-12-16T15:07:39+05:00',
    '74e1e038853b',
    '2026-12-16T15:07:40+05:00',
    '57b56faa4b01',
  ),
  '/guides/how-to-order-team-kits': byline(
    AUTHORS.merchandiser,
    LIBRARY,
    SHARED_SPEC_TABLES,
    '1824591016ed',
    SHARED_SPEC_TABLES,
    '4a8edd171855',
  ),
  '/guides/apparel-manufacturing-technology': byline(
    AUTHORS.contentTeam,
    LIBRARY,
    GUIDE_BUYER_LINKS,
    'd4a6378a95f2',
    RU_GUIDE_BUYER_LINKS,
    '4c539a7b5ba8',
  ),
  // C1, signed by the merchandiser (owner, 2026-11-06).
  '/guides/tech-pack-template': byline(
    AUTHORS.merchandiser,
    TECH_PACK_AND_TOOLS,
    '2026-12-16T15:07:39+05:00',
    'b15153e88ed0',
    '2026-12-16T15:07:40+05:00',
    '868899cc8807',
  ),
  // C2, C3 and C7 (held 6-8 Nov 2026 for the team's facts): signed by the merchandiser, the
  // production in-charge and the Content Team.
  '/guides/aql-inspection': byline(
    AUTHORS.merchandiser,
    HELD_GUIDES_LIVE,
    SHARED_SPEC_TABLES,
    '9b50075f4b77',
    SHARED_SPEC_TABLES,
    'fb613c4d1d9d',
  ),
  '/guides/fabric-and-garment-testing': byline(
    AUTHORS.production,
    HELD_GUIDES_LIVE,
    TOP_GUIDES_CONTENT_UPGRADE,
    '7b6d5b35d37a',
    RU_TOP_GUIDES_CONTENT_UPGRADE,
    '06fca9d92741',
  ),
  '/guides/what-sportswear-buyers-ask': byline(
    AUTHORS.contentTeam,
    HELD_GUIDES_LIVE,
    GUIDE_BUYER_LINKS,
    '9059a98fc7e6',
    RU_GUIDE_BUYER_LINKS,
    'a5937bd6b795',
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
    TRUST_AND_VERIFICATION,
    ABOUT_FACTORY_FINGERPRINTS['/about'],
    TRUST_AND_VERIFICATION,
    'da6e2303b01b',
  ),
  '/inside-the-factory': byline(
    AUTHORS.contentTeam,
    ABOUT_FACTORY_WORDS,
    VERIFICATION_COPY_FIX,
    ABOUT_FACTORY_FINGERPRINTS['/inside-the-factory'],
    VERIFICATION_COPY_FIX,
    '2806245d3a97',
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

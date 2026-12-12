import { AUTHOR_ROLES_RU } from './bylines.ru'
import type { Locale } from './locale'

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
      /** The site page that identifies the person (Google: `author.url`). */
      readonly path: string
    }
  | { readonly kind: 'role'; readonly role: string }

/**
 * The site-wide minimum (owner, 11-12 Dec 2026): clothing 250 per style as standard with a 50-piece
 * first-order test run, said on three guides; soccer balls and accessories stay at 50, the home page's
 * figure and the footer unchanged. The time from `date`.
 */
const MINIMUM_SITEWIDE = '2026-12-12T10:21:11+05:00'

export const AUTHORS = {
  // One name and one title everywhere, About included (owner, 2026-10-26, site check S-04: the
  // guides said "M. Hateem Jamshaid" with no title and About "M. Hateem Jamshaid Iqbal").
  hateem: {
    kind: 'person',
    name: 'M. Hateem Jamshaid',
    jobTitle: 'Business Development Director',
    path: '/about',
  },
  merchandiser: { kind: 'role', role: 'Merchandiser, RUN APPAREL' },
  production: { kind: 'role', role: 'Production in-charge, RUN APPAREL' },
  hr: { kind: 'role', role: 'HR, RUN APPAREL' },
  // The about and factory pages (the about-factory build, 2026-10-09): factual pages, so a
  // content role rather than a person (owner offered "Content Team" or "Marketing Team" and
  // left the choice; Content was chosen for exactly this reason).
  contentTeam: { kind: 'role', role: 'Content Team, RUN APPAREL' },
} as const satisfies Record<string, Author>

export type Byline = {
  readonly author: Author
  /** ISO 8601 with the zone, as Google's Article guide asks. */
  readonly published: string
  readonly changed: { readonly on: string; readonly words: string }
}

const byline = (author: Author, published: string, on: string, words: string): Byline => ({
  author,
  published,
  changed: { on, words },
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
/** The order steps name FCA and DAP among the terms (owner, 2026-11-06); the order guide draws them. */
const PRICE_TERMS = '2026-11-06T17:20:46+05:00'
/** The solar share corrected from about 80% to 83% (owner, 2026-11-11), on the factory page and the environmental policy. */
const SOLAR_83 = '2026-11-10T19:10:00+00:00'
/**
 * The tech pack guide and its free template (C1), and the three small tools in the fabrics, shipping
 * and ball guides (C6): owner approved every word on 2026-11-06. The time the words were committed.
 */
const TECH_PACK_AND_TOOLS = '2026-11-06T20:34:06+05:00'
/*
 * 29 Nov 2026 (AI-mistake audit): three dates here had outlived their last guide — France's knit
 * line (7 Nov), the four balls (21 Nov) and the SECP-abroad note (15 Nov) — and went, as in
 * `pageDates.ts`, where the same audit made Biome's `noUnusedVariables` an error.
 */
/**
 * The owner's three guide photos (2026-11-19): the yarn cones, the taped seams and the neck labels,
 * each the whole background of the section that names it. The words did not change; a page's date
 * follows what it shows, and the photos are part of that.
 */
const GUIDE_PHOTOS = '2026-11-19T19:44:55+05:00'
/**
 * C2, C3 and C7 go live with the team's facts in (owner, 2026-11-08, question tool rounds 1-3: the
 * QC checklist's defect examples, the six check methods, and the C7 counts to 8 November 2026,
 * email and form only). First live AND last changed then; the time the facts were committed.
 */
const HELD_GUIDES_LIVE = '2026-11-08T19:05:18+05:00'
/**
 * The owner's new factory media (2026-12-09, "Build all of it"): the cutting room fills the factory
 * page's stage 3, new photos join its stages and gallery, and the fabrics, cutting and machinery
 * guides show a camera photo beside the words that name it. The time from `date` as it was built.
 * It replaced the date of the held guides' links in the machinery guide (2026-11-06), whose last
 * use that was.
 */
const NEW_FACTORY_MEDIA = '2026-12-09T19:05:17+05:00'
/**
 * Factory photos in six guides that had none (owner, 2026-12-10, after the media report: "all 6"),
 * each beside the words that name it. The words did not change; a page's date follows what it shows.
 * The time from `date` as it was built.
 * It replaced the last uses of three older dates, which went with them: the guides page's AI check
 * (2026-11-05), the trims guide's mended source (2026-11-15) and the tech pack guide's archived
 * course outline (2026-12-01).
 */
const GUIDE_PHOTOS_SIX = '2026-12-10T13:24:58+05:00'
/**
 * Three more guide pictures (owner, 2026-12-10): the pattern screen in the pattern-making guide, a
 * classroom photo in the design software guide and an AI illustration, labeled as one, in the
 * compliance guide. The words did not change. The time from `date` as it was built.
 * It replaced the last use of the 2026-11-15 search wording date (the compliance guide), which went
 * with it.
 */
const GUIDE_PHOTOS_THREE = '2026-12-10T14:38:23+05:00'
/**
 * No visitor-facing text names the 3D program the team uses (owner, 2026-12-10: no enterprise plan;
 * every one of the 29 wording changes approved that day on the review page). Five guides changed
 * words, and the sources that were the program maker's own help pages went. The time from `date`.
 */
const NO_PROGRAM_NAME = '2026-12-10T14:49:42+05:00'
/**
 * The tech pack guide's free template is a request the owner decides (owner, 2026-12-11): its form
 * section says to request it ("if it is approved, the template comes by email", after the review pass
 * that day), and its description says "a free template on request". The time from `date` as the
 * words last changed.
 */
const TEMPLATE_REQUESTS = '2026-12-11T09:13:41+05:00'
/**
 * New search titles and descriptions for five guides (owner, 2026-12-10, search titles review: the words
 * people search, Search Console 11 Sep-10 Dec 2026); each guide keeps its card name. The time from `date`.
 * It replaced the last uses of two older dates, which went with them: the yarn guide's converter
 * (2026-12-04) and the ball guide's making steps (2026-11-24).
 */
const SEARCH_TITLES = '2026-12-10T15:16:02+05:00'
/**
 * The site's live 3D garment in two guides (owner, 2026-12-10): the fabrics guide turns the Apex Flex
 * Pullover beside its ten fabrics, the 3D reference guide the X-Milo Pro Skin-Suit beside "What it
 * shows". No word of either guide changed; a page's date follows what it shows. The time from `date`.
 * It replaced the last use of the 2026-11-06 "eco-poly" date (the 3D guide; its fabrics-guide use had
 * already gone to the factory media of 2026-12-09), which went with it, and with that date the note
 * on the fabrics guide's fiber list, which pointed at it.
 */
const GUIDE_LIVE_3D = '2026-12-10T19:53:38+05:00'
/**
 * The two guides' drawn diagrams, checked against the real thing and set moving (owner, 10 Dec 2026:
 * "Check how close are the diagrams against the realities ... can we animate"): embroidery's bobbin
 * thread, DTF's white base, seam class 6 drawn as a hem, the screen and DTG notes naming the ink and
 * garment differences, and each panel playing its steps in a loop (`guideDiagrams.ts`,
 * `DiagramMotion.tsx`). The time from `date` as the words changed. None of the diagrams was live
 * before: this replaced the recheck's date (2026-12-10 20:37, GUIDE_DIAGRAMS) and the printing guide's
 * first reality date (21:40), which went with it; those had replaced the first diagrams' date and the
 * last use of the SEO pass date (2026-11-15, the stitch guide's mended sources).
 */
const GUIDE_DIAGRAMS = '2026-12-10T22:10:49+05:00'
/**
 * The AQL guide draws how a single sampling plan decides a lot (owner approved the words, 11 Dec 2026):
 * n, c, c or fewer accepts, more than c rejects, with no figure from either standard
 * (`guideDiagrams.ts`). The time from `date` as the words changed.
 */
const AQL_DIAGRAM = '2026-12-11T14:49:45+05:00'
/**
 * The minimum-order guide states the standard minimum and the first-order test run together, in the
 * owner's sentence (11 Dec 2026, `STANDARD_MINIMUM`), answers "per style or per order?" and "the same
 * for activewear?", and quotes a reorder's minimum with the order. The time from `date` as the words
 * changed.
 */
const MINIMUM_STANDARD = '2026-12-11T09:54:48+05:00'
/**
 * The shipping guide gained five lines of typical transit times under "How long shipping takes",
 * estimates from published sources that the owner approved word for word (11 Dec 2026). The time
 * from `date` as the words changed.
 */
const SHIPPING_TRANSIT = '2026-12-11T14:56:06+05:00'
/**
 * Four guides gained one of the owner's factory photos beside words that name it: packing, the color
 * cabinet, the sewing floor and the final check (the guides audit, owner 2026-11-24). No word changed.
 */
const PHOTOS_PLACED = '2026-11-24T10:38:07+05:00'
/**
 * Three free templates, each offered under its guide's sentence that names it (owner approved every
 * word on 10 Dec 2026): the size chart and grading template in the pattern-making guide, the costing
 * sheet in the cost guide and the factory checklist in the vetting guide. The time from `date` as it
 * was built. It replaced the last uses of two older dates, which went with them: the cost guide's
 * showroom photo (2026-11-25) and the vetting guide's removed stray line (2026-11-20).
 */
/**
 * Pre-form manual review copy added to the three template guides that omitted it (factory
 * checklist, size chart and grading template, costing sheet), matching the tech pack guide's
 * manual-review note. Replaces the last uses of `FREE_TEMPLATES` (2026-12-10T20:17:28+05:00).
 */
const TEMPLATE_MANUAL_REVIEW = '2026-12-12T10:58:46+00:00'
/**
 * The timeline's last entry says the relationship sentence whole (owner's plan of 2026-12-06), and
 * "RUN APPAREL is built for" (his choice that day). The time of the change on its branch. It was
 * the last use of ABOUT_REWORKED (the 28 November 2026 rework, commit 62f082bb), so that went.
 */
const RELATIONSHIP_SENTENCE = '2026-12-06T13:28:06+05:00'
/**
 * The design-software guide with both of its 10 Dec 2026 changes, merged: "Send us your files" opens
 * the inquiry form on "Develop a new product" (owner; 15:26:57+05:00), so its sentence "opens with this
 * topic already chosen" is true at last, and its new search title and description (SEARCH_TITLES,
 * 15:16:02+05:00). The time from `date` when the two met in one guide.
 */
const FILES_LINK_AND_TITLE = '2026-12-10T17:30:29+05:00'
/*
 * The words' fingerprints, as `bylines.test.ts` computes them. Filled from that test's failure
 * output the first time (the same way every date here is measured, never guessed); the test then
 * fails again if the words move without this moving.
 */
const ABOUT_FACTORY_FINGERPRINTS = {
  '/about': 'f3b9dd3b8763',
  '/inside-the-factory': 'bffa7d396844',
} as const

export const BYLINES: Readonly<Record<string, Byline>> = {
  '/guides/how-a-private-label-order-works': byline(
    AUTHORS.merchandiser,
    GUIDES_1,
    PRICE_TERMS,
    'b0ead3f206e3',
  ),
  '/guides/3d-garment-reference': byline(AUTHORS.hateem, GUIDES_1, GUIDE_LIVE_3D, 'c2519e3ad821'),
  '/guides/minimum-order-and-samples': byline(
    AUTHORS.merchandiser,
    GUIDES_1,
    MINIMUM_STANDARD,
    '225584dd8628',
  ),
  '/guides/garment-printing-methods': byline(
    AUTHORS.production,
    GUIDES_2,
    GUIDE_DIAGRAMS,
    '4e482c7bc568',
  ),
  '/guides/sportswear-fabrics-and-weights': byline(
    AUTHORS.production,
    GUIDES_2,
    GUIDE_LIVE_3D,
    '022eda17602c',
  ),
  '/guides/private-label-packaging': byline(
    AUTHORS.merchandiser,
    GUIDES_2,
    PHOTOS_PLACED,
    '50f875c0fbd0',
  ),
  '/guides/shipping-and-import-duties': byline(
    AUTHORS.merchandiser,
    GUIDES_3,
    SHIPPING_TRANSIT,
    'e22e7adecc79',
  ),
  '/guides/cost-to-start-an-activewear-brand': byline(
    AUTHORS.hateem,
    NEW_GUIDES,
    TEMPLATE_MANUAL_REVIEW,
    '2ecb6031b6f3',
  ),
  '/guides/pakistan-vs-china-vs-turkey': byline(
    AUTHORS.hateem,
    NEW_GUIDES,
    MINIMUM_SITEWIDE,
    '8e21b8be9360',
  ),
  // Writers chosen by the owner, 2026-11-05: the ball guide by production, the page on how the
  // guides are written by the Content Team.
  '/guides/how-soccer-balls-are-made': byline(
    AUTHORS.production,
    WAVE_ONE,
    SEARCH_TITLES,
    '620c1cfe2ed1',
  ),
  '/guides/how-we-write-our-guides': byline(
    AUTHORS.contentTeam,
    WAVE_ONE,
    GUIDE_PHOTOS_SIX,
    '18a95e3a46b0',
  ),
  // The buyer library's new guides, each signed as the owner chose (2026-11-06; drafts' section 1).
  '/guides/how-to-vet-a-clothing-manufacturer': byline(
    AUTHORS.merchandiser,
    LIBRARY,
    TEMPLATE_MANUAL_REVIEW,
    'f70c498da6b0',
  ),
  '/guides/clothing-labels': byline(AUTHORS.merchandiser, LIBRARY, SEARCH_TITLES, '573ae53e0e16'),
  '/guides/apparel-trims': byline(AUTHORS.production, LIBRARY, GUIDE_PHOTOS_SIX, 'f5c8aaab5c00'),
  '/guides/sportswear-fibers': byline(
    AUTHORS.production,
    LIBRARY,
    GUIDE_PHOTOS_SIX,
    'f50336d9db47',
  ),
  '/guides/yarn-count-and-denier': byline(
    AUTHORS.production,
    LIBRARY,
    SEARCH_TITLES,
    '8516b2dd5d08',
  ),
  '/guides/sportswear-pattern-making': byline(
    AUTHORS.production,
    LIBRARY,
    TEMPLATE_MANUAL_REVIEW,
    'a67aba6952cd',
  ),
  '/guides/stitch-and-seam-types': byline(
    AUTHORS.production,
    LIBRARY,
    GUIDE_DIAGRAMS,
    '4f3f533e3206',
  ),
  '/guides/outerwear-and-waterproof-fabrics': byline(
    AUTHORS.production,
    LIBRARY,
    GUIDE_PHOTOS,
    'd496addb82bc',
  ),
  '/guides/dyeing-and-color-matching': byline(
    AUTHORS.production,
    LIBRARY,
    PHOTOS_PLACED,
    '2ae23df749a8',
  ),
  '/guides/garment-cutting': byline(AUTHORS.production, LIBRARY, NEW_FACTORY_MEDIA, '356f732b8042'),
  '/guides/sportswear-compliance-by-market': byline(
    AUTHORS.merchandiser,
    LIBRARY,
    GUIDE_PHOTOS_THREE,
    '1e48eb8a2d92',
  ),
  '/guides/apparel-manufacturing-machinery': byline(
    AUTHORS.production,
    LIBRARY,
    NO_PROGRAM_NAME,
    '93c12ebe43b6',
  ),
  '/guides/apparel-design-software': byline(
    AUTHORS.contentTeam,
    LIBRARY,
    FILES_LINK_AND_TITLE,
    'f0771995ec85',
  ),
  '/guides/how-to-order-team-kits': byline(
    AUTHORS.merchandiser,
    LIBRARY,
    MINIMUM_SITEWIDE,
    'd456f90c07e9',
  ),
  '/guides/apparel-manufacturing-technology': byline(
    AUTHORS.contentTeam,
    LIBRARY,
    NO_PROGRAM_NAME,
    '0b3d05611bd7',
  ),
  // C1, signed by the merchandiser (owner, 2026-11-06).
  '/guides/tech-pack-template': byline(
    AUTHORS.merchandiser,
    TECH_PACK_AND_TOOLS,
    TEMPLATE_REQUESTS,
    '7f4e4b268289',
  ),
  // C2, C3 and C7 (held 6-8 Nov 2026 for the team's facts): signed by the merchandiser, the
  // production in-charge and the Content Team.
  '/guides/aql-inspection': byline(
    AUTHORS.merchandiser,
    HELD_GUIDES_LIVE,
    AQL_DIAGRAM,
    '2a69f6e6ee66',
  ),
  '/guides/fabric-and-garment-testing': byline(
    AUTHORS.production,
    HELD_GUIDES_LIVE,
    SEARCH_TITLES,
    '1ba7b9eb3b8e',
  ),
  '/guides/what-sportswear-buyers-ask': byline(
    AUTHORS.contentTeam,
    HELD_GUIDES_LIVE,
    HELD_GUIDES_LIVE,
    'bd1aea93e31c',
  ),
  '/policies/workplace-conduct': byline(AUTHORS.hr, POLICIES_LIVE, SIX_BUILDINGS, 'c46e5065c8c4'),
  '/policies/health-and-safety': byline(AUTHORS.hr, POLICIES_LIVE, SIX_BUILDINGS, 'f28729f2a376'),
  '/policies/health-and-vaccination': byline(
    AUTHORS.hr,
    POLICIES_LIVE,
    POLICIES_LIVE,
    '0f373df3c882',
  ),
  '/policies/equal-opportunity': byline(AUTHORS.hr, POLICIES_LIVE, POLICIES_LIVE, 'f7b578a1207f'),
  '/policies/labor-rights': byline(AUTHORS.hr, POLICIES_LIVE, POLICIES_LIVE, 'e7040ea909d2'),
  '/policies/quality': byline(AUTHORS.hr, POLICIES_LIVE, POLICIES_LIVE, 'e442ac2701ef'),
  '/policies/environmental': byline(AUTHORS.hr, POLICIES_LIVE, SOLAR_83, '57795f17ef14'),
  '/careers': byline(AUTHORS.hr, POLICIES_LIVE, SITE_CHECK, '998d9a7f5371'),
  // The about and factory pages: first shipped in 092a086; their words last changed in the site
  // check. The fingerprint is `bylines.test.ts`'s of the words at that moment.
  '/about': byline(
    AUTHORS.contentTeam,
    ABOUT_FACTORY_WORDS,
    RELATIONSHIP_SENTENCE,
    ABOUT_FACTORY_FINGERPRINTS['/about'],
  ),
  '/inside-the-factory': byline(
    AUTHORS.contentTeam,
    ABOUT_FACTORY_WORDS,
    NEW_FACTORY_MEDIA,
    ABOUT_FACTORY_FINGERPRINTS['/inside-the-factory'],
  ),
}

/** The byline of a page that has one; `bylines.test.ts` checks every guide, policy and careers has. */
export function bylineFor(path: string): Byline | undefined {
  return BYLINES[path]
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

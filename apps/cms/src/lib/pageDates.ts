/**
 * When the words of each page WITHOUT a byline last changed: the home page, /products, the buyer
 * pages, the hubs, the FAQ, the glossary, contact and the legal pages (site check of 2026-10-26,
 * claude-seo S-07). The guides, policies, careers, about and factory pages keep theirs in
 * `bylines.ts`, which this copies.
 *
 * WHY. The sitemap gave these 22 pages no `lastmod`, so Google had no signal to fetch them again
 * after a change; it uses the field only when it is "consistently and verifiably accurate"
 * (Google's sitemap guide, updated 2026-07-08, read again 2026-10-26). A date nobody updates is
 * worse than none, so each one is held by a fingerprint of the words it dates.
 *
 * ⚠️ THE DATES ARE MEASURED, NEVER TYPED FROM MEMORY. `words` is the fingerprint `pageDates.test.ts`
 * computes of what the page shows; it fails when the words differ, so they cannot change while the
 * date stands still. When it fails, set `on` to the time of your change and `words` to the
 * fingerprint the failure prints. A page drawn in JSX is fingerprinted from its source with the
 * imports, comments and spaces taken out, so a change to its markup moves the date too: a date a
 * little early to move is the lesser fault, beside one that stays put while the words change.
 * Imports are left out since 27 Oct: where a page takes a component from is not its words.
 *
 * A page that also shows garments or posts (the home page, /products, a buyer page, the Journal,
 * the case studies) is dated by whichever is newer: its words or its newest item
 * (`searchVisibility.ts`).
 */
export type PageDate = {
  /** ISO 8601 with the zone, like a byline's. */
  readonly on: string
  readonly words: string
}

const page = (on: string, words: string): PageDate => ({ on, words })

/*
 * Each date is the time the commit that brought the page's present words landed on `main`, found
 * on 2026-10-26 by fingerprinting the page at every earlier `main` commit and keeping the oldest
 * that still matched. (A byline's date is its branch commit's time instead, a few hours earlier
 * for #192; this file follows `main`, where the live page changed.)
 */
/** The site check's words (2026-10-26): titles, em dashes, the factory and contact fixes. */
const SITE_CHECK = '2026-10-26T16:22:42+05:00'
/**
 * The legal framing of 2026-11-04 (owner's go-ahead after the legal review): DURUS INDUSTRIES
 * named as a separate family company, never a parent; RUN never a division; no GOTS claim; 1889
 * labelled the family's. `companyRelationship.test.ts` holds the words.
 */
const LEGAL_FRAMING = '2026-11-04T21:34:36+05:00'

/*
 * 27 Oct: the faster-taps work (#278) changed one line, the `Link` import, in 13 of the files
 * these fingerprints read, and the markup rule moved 17 of these dates to that day. Checked with
 * `git diff` against a7191f72 (the commit before it): no other line of those files changed.
 * Imports are now left out of the fingerprint, and each of the 17 is back on the date its words
 * last changed.
 */

/**
 * The accessories and soccer ball pages name all four balls, not the Kaizen alone (owner,
 * 2026-11-21: MaxFly, KURA and ORBX published that day). It replaced their date of 2026-11-05 (the
 * order block's photo, which those two pages draw without a photo): its last uses, so that
 * constant went with it.
 */
const FOUR_BALLS = '2026-11-21T13:57:02+05:00'

/**
 * Wave 1 of the buyer library (owner approved the words, 2026-11-05): a sample "usually" takes its
 * days everywhere the site says so (the owner: sample time varies product to product), and the two
 * new guides join the guides index, the FAQ topics that point back at them, and the lists that name
 * every guide (the home page's and the journal's among them). It replaced the journal's date of
 * 2026-10-31 (the Kaizen), its last use, so that constant went with it.
 */
const WAVE_ONE = '2026-11-05T20:07:40+05:00'

/**
 * The buyer library (owner approved every word, 2026-11-06): fifteen new guides join the guides index,
 * the journal's list of guides and the FAQ topics that point back at them, and the shipping topic's
 * answer on import duty names FCA and DAP. The time the words were committed. It replaced the date
 * of the FAQ topics' closing block (#246, 2026-10-25), its last use, so that constant went with it.
 */
const LIBRARY = '2026-11-06T17:05:02+05:00'
/**
 * FCA (on request) and DAP join the price terms wherever the site lists them (owner, 2026-11-06): the
 * home page's order step, the FAQ's Incoterms answer and its topic's description, and the glossary.
 */
const PRICE_TERMS = '2026-11-06T17:20:46+05:00'
/**
 * The tech pack guide and its template (C1, owner approved 2026-11-06): it joins the guide index and
 * the "Working with us" topic, and the privacy page gains "Template downloads". It replaced the privacy
 * page's date of 2026-11-05 (the UK regulator's new name) and, with the case studies hub's three
 * questions (C9), the hub's date of 2026-10-08 (#152): their last uses, so those constants went with them.
 */
const TECH_PACK_AND_TOOLS = '2026-11-06T20:34:06+05:00'
/** Seven glossary terms the owner approved as proposed (2026-11-06 night, "Approve all seven"). */
const GLOSSARY_SEVEN = '2026-11-06T22:35:29+05:00'
/** The three held guides (C2, C3, C7) joined the guides hub and the FAQ topics that list them; same time as `bylines.ts`. */
const HELD_GUIDES = '2026-11-06T22:45:00+05:00'
/**
 * The SEO pass (owner, 2026-11-15): the three hubs' search titles, and two guides' mended sources
 * (the Green Claims link's lost bracket; two papers whose DOIs failed, now at their journals' homes).
 */
const SEO_PASS = '2026-11-15T04:02:43+05:00'
/** The hubs list the ball and compliance guides' new search wording (owner, 2026-11-15; bylines.ts). */
const SEARCH_WORDING = '2026-11-15T11:30:02+05:00'
/** The solar share corrected to 83% (owner, 2026-11-11): the home page's About band and the policies index draw it. */
const SOLAR_83 = '2026-11-10T19:10:00+00:00'
/** The guides index in five groups and the policies index's lists in one row (owner, 28 Nov 2026; audit). */
const EMPTY_SPACE = '2026-11-28T19:33:57+05:00'
/**
 * The access-and-polish fixes of the audit (28 Nov 2026): Community points to the benefits on
 * Careers instead of repeating them (owner's choice), and each "More" link on the FAQ hub carries its
 * question for a screen reader. The FAQ topic pages share the hub's component file, so they move too.
 */
const ACCESS_POLISH = '2026-11-28T21:31:40+05:00'
/** The case-studies hub says "when", not "how long" (owner, 28 Nov 2026; commit 9c7a94ff). */
const CASE_STUDY_WHEN = '2026-11-28T16:27:55+05:00'

export const PAGE_DATES: Readonly<Record<string, PageDate>> = {
  '/': page(SOLAR_83, '34db3fa0a16e'),
  // 21 Nov 2026: the film's play() call is guarded (ProductsFilm.tsx); the page's words did not
  // change, but its markup's source did, and the fingerprint dates that too (see above).
  '/products': page('2026-11-21T17:25:21+05:00', '143f43c6ada7'),
  '/custom-teamwear-manufacturer': page(WAVE_ONE, 'e6cb83348ba8'),
  '/custom-activewear-manufacturer': page(WAVE_ONE, '3bfa101bf197'),
  '/custom-outerwear-manufacturer': page(WAVE_ONE, 'b7a21d97ca68'),
  '/custom-sports-accessories-manufacturer': page(FOUR_BALLS, '7b23f9dd0e6e'),
  '/custom-soccer-ball-manufacturer': page(FOUR_BALLS, '6c18d45facd1'),
  '/private-label-casual-wear-manufacturer': page(WAVE_ONE, '4bbc455a4420'),
  '/guides': page(EMPTY_SPACE, '900f8ab00627'),
  '/policies': page(EMPTY_SPACE, 'a164ef8730e8'),
  '/community': page(ACCESS_POLISH, '11291fc79a2d'),
  // A longer search description, approved by the owner on 20 Nov 2026 (Ahrefs "too short", 65 characters).
  '/press': page('2026-11-20T09:28:50+05:00', '0940ba624478'),
  '/faq': page(ACCESS_POLISH, 'aa22e4656795'),
  '/faq/orders-and-samples': page(ACCESS_POLISH, '5da806d297c3'),
  '/faq/quality-and-certifications': page(ACCESS_POLISH, '7c1810ae713a'),
  '/faq/shipping-and-importing': page(ACCESS_POLISH, '5ae1e1ee2a1e'),
  '/faq/fabrics-and-printing': page(ACCESS_POLISH, '271b76467042'),
  '/faq/working-with-us': page(ACCESS_POLISH, 'ed1992397f95'),
  '/glossary': page(GLOSSARY_SEVEN, '5e8264b7c1fd'),
  '/journal': page(SEARCH_WORDING, '6b06a10fe777'),
  '/case-studies': page(CASE_STUDY_WHEN, 'c8c1f54c6222'),
  // "What happens next" beside the form (owner, 2026-11-11). Before: the phone became required
  // (2026-11-10T22:50:33+05:00), the wide AVIF hero (2026-11-04T19:52:09+05:00), and the one phone
  // number (2026-10-26T20:13:15+05:00).
  '/contact': page('2026-11-11T09:35:13+00:00', 'a3ccf58e950d'),
  // The language note's remembered answer named (owner, 2026-11-16); Turnstile before it (2026-11-11).
  '/privacy': page('2026-11-26T07:10:37+00:00', '41c09601c673'),
  '/terms': page(SITE_CHECK, '852a77676dab'),
}

/** The date of a page this registry holds. */
export function pageDateFor(path: string): PageDate | undefined {
  return PAGE_DATES[path]
}

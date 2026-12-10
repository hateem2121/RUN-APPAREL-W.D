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

/*
 * 27 Oct: the faster-taps work (#278) changed one line, the `Link` import, in 13 of the files
 * these fingerprints read, and the markup rule moved 17 of these dates to that day. Checked with
 * `git diff` against a7191f72 (the commit before it): no other line of those files changed.
 * Imports are now left out of the fingerprint, and each of the 17 is back on the date its words
 * last changed.
 */

/*
 * 29 Nov 2026 (AI-mistake audit): seven dates outlived their last page when the 28 Nov audit
 * moved those pages to HEROES, EMPTY_SPACE and ACCESS_POLISH — the legal framing of 4 Nov, the
 * buyer library, the price terms, the tech pack, the held guides, the SEO pass and the 83% solar
 * share. Their comments still said pages drew them. Biome had printed each as a warning on every
 * lint run, and warnings never fail CI, so `noUnusedVariables` is an error since then.
 */

/**
 * The home page with both changes of 10 Dec 2026, merged: its booking button says "Or book a video
 * call from our floor" (owner: calls can be held on video from the factory floor, about 15 minutes;
 * 15:20:48+05:00), and the clients' words between №04 and №05 (CLIENT_QUOTES_RU, 15:28:49+05:00).
 * The time from `date` when the two met in one page. The video-call date had no other use and went.
 */
const HOME_CALL_AND_QUOTES = '2026-12-10T16:51:42+05:00'

/**
 * The football kit page and the streetwear block (owner's plan, approved 6 Dec 2026; D55): the new
 * page, the teamwear page's "American football" and its Soccer line, the casual page's streetwear
 * line and question, the ball page's football kit line, and the FAQ's minimum answer. The other buyer
 * pages move too: their shared layout (`FamilyLanding.tsx`) changed for line pages, and /journal
 * reads the buyer pages. It replaced the date of the buyer pages' search rewrite (4 Dec 2026), whose
 * last uses these were.
 */
const FOOTBALL_KIT_PAGE = '2026-12-06T13:37:20+05:00'

/**
 * The press page's downloads gain the pattern-screen photo (owner, 2026-12-10: a factory photo joins the
 * press list), the same time as `bylines.ts`'s date for the three guides that show it and its two
 * companions. It replaced the date of the camera photos of 2026-12-09, whose last use that was.
 */
const GUIDE_PHOTOS_THREE = '2026-12-10T14:38:23+05:00'
/**
 * The guides index shows the five guides' new descriptions (owner, 2026-12-10, search titles review),
 * the same time as `bylines.ts`'s date for those guides.
 */
const SEARCH_TITLES = '2026-12-10T15:16:02+05:00'

/**
 * "Request a sample" (owner, 10 Dec 2026): each subject's radio on /contact carries the id a link
 * lands on (`SUBJECT_IDS`), one more attribute in `ContactPage.tsx`, so its fingerprint moved; the
 * page's words did not change. The time `date` printed when the change was made.
 */
const SUBJECT_LINKS = '2026-12-10T15:15:55+05:00'

/**
 * The clients' words from the case studies on the home page and the seven buyer pages (owner's
 * choice, 10 Dec 2026; `ClientQuotes.tsx`): one new block on each, so their markup moved. On the
 * home page it replaced the date of Meta's domain-verification tag (2026-12-08T15:36:37+05:00, one
 * more line in its metadata), whose last use that was; on the buyer pages FOOTBALL_KIT_PAGE, which
 * /journal and the FAQ keep. The quotes themselves are CMS rows, so a saved quote dates these pages
 * through the sitemap (`sitemapFor`).
 *
 * Then the same quotes on the Russian twins (owner's decision, 10 Dec 2026): `ClientQuotes.tsx`
 * marks them as English there (`lang="en"`, `hrefLang="en"`, the Russian hub's label and
 * «на английском»), and the home page reads them for /ru too, so the eight pages' markup moved
 * again, though no English word did. This date replaced CLIENT_QUOTES (2026-12-10T15:15:15+05:00),
 * whose last use that was; it never reached `main` on its own.
 */
const CLIENT_QUOTES_RU = '2026-12-10T15:28:49+05:00'

/** Seven glossary terms the owner approved as proposed (2026-11-06 night, "Approve all seven"). */
const GLOSSARY_SEVEN = '2026-11-06T22:35:29+05:00'
/** The guides index in five groups and the policies index's lists in one row (owner, 28 Nov 2026; audit). */
const EMPTY_SPACE = '2026-11-28T19:33:57+05:00'
/**
 * The access-and-polish fixes of the audit (28 Nov 2026): Community points to the benefits on
 * Careers instead of repeating them (owner's choice), and each "More" link on the FAQ hub carries its
 * question for a screen reader. The FAQ topic pages share the hub's component file, so they move too.
 */
const ACCESS_POLISH = '2026-11-28T21:31:40+05:00'
/**
 * The case studies show their garments as studio renders, with the owner's approved note that they are
 * renders of similar catalogue garments, not the order (2026-12-10). The time from `date`.
 * It replaced the date of the hub saying "when", not "how long" (28 Nov 2026), whose last use this was.
 */
const CASE_RENDERS = '2026-12-10T16:04:01+05:00'

export const PAGE_DATES: Readonly<Record<string, PageDate>> = {
  // 10 Dec 2026: the video-call button and the clients' words between №04 and №05, on /ru too
  // (HOME_CALL_AND_QUOTES). Before: Meta's domain tag (8 Dec), and the audit fixes of 28 Nov (№02's colour dots change the garment,
  // the shipping map draws its routes with country names, and №03's first frame waits until it is
  // on screen).
  '/': page(HOME_CALL_AND_QUOTES, '1710aefe4c8a'),
  // 21 Nov 2026: the film's play() call is guarded (ProductsFilm.tsx); the page's words did not
  // change, but its markup's source did, and the fingerprint dates that too (see above).
  '/products': page('2026-11-21T17:25:21+05:00', '143f43c6ada7'),
  // 10 Dec 2026: the clients' words before the questions, on the Russian twins too
  // (CLIENT_QUOTES_RU; FOOTBALL_KIT_PAGE before).
  '/custom-teamwear-manufacturer': page(CLIENT_QUOTES_RU, 'f8d779e8acfb'),
  '/custom-activewear-manufacturer': page(CLIENT_QUOTES_RU, '74118bd90d1b'),
  '/custom-outerwear-manufacturer': page(CLIENT_QUOTES_RU, '07d07e2fb92e'),
  '/custom-sports-accessories-manufacturer': page(CLIENT_QUOTES_RU, 'f713b4d59c74'),
  '/custom-soccer-ball-manufacturer': page(CLIENT_QUOTES_RU, '5d89fa0b7f1e'),
  '/custom-football-kit-manufacturer': page(CLIENT_QUOTES_RU, '1aa222796722'),
  '/private-label-casual-wear-manufacturer': page(CLIENT_QUOTES_RU, 'a213a08fbe98'),
  '/guides': page(SEARCH_TITLES, 'a39041d77a00'),
  '/policies': page(EMPTY_SPACE, 'a164ef8730e8'),
  '/community': page(ACCESS_POLISH, '7b171a1b531c'),
  // The new factory photos' downloads (2026-12-09); the relationship sentence of 6 Dec before it.
  '/press': page(GUIDE_PHOTOS_THREE, '2e5dc370354d'),
  '/faq': page(ACCESS_POLISH, 'aa22e4656795'),
  // The football kit minimum joined the minimum answer (2026-12-06); ACCESS_POLISH before it.
  '/faq/orders-and-samples': page(FOOTBALL_KIT_PAGE, 'b6dae05eb335'),
  '/faq/quality-and-certifications': page(ACCESS_POLISH, '7c1810ae713a'),
  '/faq/shipping-and-importing': page(ACCESS_POLISH, '5ae1e1ee2a1e'),
  '/faq/fabrics-and-printing': page(ACCESS_POLISH, '271b76467042'),
  '/faq/working-with-us': page(ACCESS_POLISH, 'ed1992397f95'),
  '/glossary': page(GLOSSARY_SEVEN, '5e8264b7c1fd'),
  '/journal': page(FOOTBALL_KIT_PAGE, '0085e43cce21'),
  '/case-studies': page(CASE_RENDERS, 'c6855e01690b'),
  // The subjects' link ids (SUBJECT_LINKS, 2026-12-10). Before: "What happens next" beside the form
  // (owner, 2026-11-11T09:35:13+00:00), the phone became required (2026-11-10T22:50:33+05:00), the
  // wide AVIF hero (2026-11-04T19:52:09+05:00), and the one phone number (2026-10-26T20:13:15+05:00).
  '/contact': page(SUBJECT_LINKS, '053612fa9f6c'),
  // Meta's two cookies named, `_fbp` and `_fbc` (2026-12-09; the time `date` printed when the words
  // changed). Before: the Global Privacy Control sentence (#616, 2026-12-09T13:37:54+05:00; its
  // fingerprint moved again that day for a non-breaking space, the same words, so the date stayed),
  // the Meta Pixel named (#603, 2026-12-09T09:03:27+05:00), Sentry and the IP address (#530,
  // 2026-11-30T15:44:59+05:00), Ahrefs (#491), the language note (#413) and Turnstile (#376).
  '/privacy': page('2026-12-09T17:02:32+05:00', '60e08fa3f162'),
  '/terms': page(SITE_CHECK, '852a77676dab'),
}

/** The date of a page this registry holds. */
export function pageDateFor(path: string): PageDate | undefined {
  return PAGE_DATES[path]
}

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
 * A TEST FIX, NOT NEW WORDS (owner approved the fix, 10 Dec 2026). The fingerprint took Russian out
 * with a pattern that also cut English code between two template literals whenever Russian lay
 * between them: 2,953 of FamilyLanding.tsx's 18,924 characters, and parts of FamilyCard, PressPage,
 * FaqPages, GlossaryPage and ContactPage. A parser finds the Russian now (`pageDates.test.ts`), so
 * the 17 pages that read those files see more of their own English, and their fingerprints moved
 * while no word on them changed: the home page, the seven buyer pages, /press, /faq and its five
 * topics, /glossary and /contact. Dating them to the fix is a date a little early, never one that
 * stands still while the words change.
 * It replaced the last uses of three dates: Meta's domain tag on the home page
 * (2026-12-08T15:36:37+05:00, itself after the Russian picture names of 29 Nov), the pattern-screen
 * photo in the press downloads (2026-12-10T14:38:23+05:00), and the seven glossary terms
 * (2026-11-06T22:35:29+05:00). The buyer pages and the FAQ's minimum answer were FOOTBALL_KIT_PAGE,
 * the FAQ's other pages ACCESS_POLISH, and /contact 2026-11-11T09:35:13+00:00.
 * Merged after the clients' words (#637), it also replaced CLIENT_QUOTES_RU (2026-12-10T15:28:49+05:00,
 * the quotes on the home page and the seven buyer pages, English and Russian), whose last use that
 * was: the parser dates those eight pages 91 seconds later, with the quotes in them.
 * And after "Request a sample" (#636) it replaced SUBJECT_LINKS (2026-12-10T15:15:55+05:00, the
 * subjects' link ids on /contact): the parser saw the button that change added to the seven buyer
 * pages' closing row, which the old pattern had cut out, so their fingerprints moved too.
 */
const PARSER_FINGERPRINT = '2026-12-10T15:30:20+05:00'

/**
 * A free template is a request the owner decides (owner, 2026-12-11: "Treat it as a request that comes
 * to me and I decide"): the guides index shows the tech pack guide's new description ("a free template on request"). The time `date` printed as the
 * words changed, the same as `bylines.ts`'s date for that guide. It replaced the last use of the
 * search titles date (2026-12-10T15:16:02+05:00, the five guides' new descriptions on the index),
 * which went with it.
 */
const TEMPLATE_REQUESTS = '2026-12-11T09:00:18+05:00'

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
  // 10 Dec 2026: the clients' words between №04 and №05, on /ru too (15:28:49), the parser-based
  // fingerprint (PARSER_FINGERPRINT, 15:30:20) and the video-call button (HOME_CALL_AND_QUOTES). Before:
  // Meta's domain tag (8 Dec), and the audit fixes of 28 Nov (№02's colour dots change the garment,
  // the shipping map draws its routes with country names, and №03's first frame waits until it is
  // on screen).
  '/': page(HOME_CALL_AND_QUOTES, 'd91ff67fb191'),
  // 21 Nov 2026: the film's play() call is guarded (ProductsFilm.tsx); the page's words did not
  // change, but its markup's source did, and the fingerprint dates that too (see above).
  '/products': page('2026-11-21T17:25:21+05:00', '143f43c6ada7'),
  // 10 Dec 2026: the clients' words before the questions, on the Russian twins too (15:28:49), and
  // "Request a sample" in the closing row (15:15:55), both dated by the parser-based fingerprint
  // (PARSER_FINGERPRINT; FOOTBALL_KIT_PAGE before).
  '/custom-teamwear-manufacturer': page(PARSER_FINGERPRINT, '6daddbad4947'),
  '/custom-activewear-manufacturer': page(PARSER_FINGERPRINT, 'ffc390e2eda3'),
  '/custom-outerwear-manufacturer': page(PARSER_FINGERPRINT, '3cebc492a748'),
  '/custom-sports-accessories-manufacturer': page(PARSER_FINGERPRINT, '458130e457b7'),
  '/custom-soccer-ball-manufacturer': page(PARSER_FINGERPRINT, 'c6d311fbf719'),
  '/custom-football-kit-manufacturer': page(PARSER_FINGERPRINT, '707d8bddaec3'),
  '/private-label-casual-wear-manufacturer': page(PARSER_FINGERPRINT, 'a4e19d46e036'),
  '/guides': page(TEMPLATE_REQUESTS, '19052a3b873b'),
  '/policies': page(EMPTY_SPACE, 'a164ef8730e8'),
  '/community': page(ACCESS_POLISH, '7b171a1b531c'),
  // The new factory photos' downloads (2026-12-09); the relationship sentence of 6 Dec before it.
  '/press': page(PARSER_FINGERPRINT, '5e651ce89b37'),
  '/faq': page(PARSER_FINGERPRINT, '8d3cf608d44e'),
  // The football kit minimum joined the minimum answer (2026-12-06); ACCESS_POLISH before it.
  '/faq/orders-and-samples': page(PARSER_FINGERPRINT, '0488c0103eb2'),
  '/faq/quality-and-certifications': page(PARSER_FINGERPRINT, 'fc772cb83386'),
  '/faq/shipping-and-importing': page(PARSER_FINGERPRINT, 'b55ae88ec516'),
  '/faq/fabrics-and-printing': page(PARSER_FINGERPRINT, '27ffb13552d4'),
  '/faq/working-with-us': page(PARSER_FINGERPRINT, '4f41e0fe48ab'),
  '/glossary': page(PARSER_FINGERPRINT, '9d8dbfc5d313'),
  '/journal': page(FOOTBALL_KIT_PAGE, '0085e43cce21'),
  '/case-studies': page(CASE_RENDERS, 'c6855e01690b'),
  // The subjects' link ids (SUBJECT_LINKS, 2026-12-10T15:15:55+05:00), then the parser-based fingerprint
  // (PARSER_FINGERPRINT). Before: "What happens next" beside the form (owner, 2026-11-11T09:35:13+00:00),
  // the phone became required (2026-11-10T22:50:33+05:00), the wide AVIF hero
  // (2026-11-04T19:52:09+05:00), and the one phone number (2026-10-26T20:13:15+05:00).
  '/contact': page(PARSER_FINGERPRINT, '93549f088340'),
  // A free template is a request the owner decides (owner, 2026-12-11), its section corrected after the
  // review passes the same day (the updates paragraph, "we" decide, Resend's second job); the time
  // `date` printed after the last. Before:
  // the template paragraph naming all four free templates (2026-12-10T20:33:18+05:00), Meta's two
  // cookies named, `_fbp` and `_fbc`
  // (2026-12-09T17:02:32+05:00), the Global Privacy Control sentence (#616, 2026-12-09T13:37:54+05:00; its
  // fingerprint moved again that day for a non-breaking space, the same words, so the date stayed),
  // the Meta Pixel named (#603, 2026-12-09T09:03:27+05:00), Sentry and the IP address (#530,
  // 2026-11-30T15:44:59+05:00), Ahrefs (#491), the language note (#413) and Turnstile (#376).
  '/privacy': page('2026-12-11T09:21:14+05:00', '089f4c904e55'),
  '/terms': page(SITE_CHECK, '852a77676dab'),
}

/** The date of a page this registry holds. */
export function pageDateFor(path: string): PageDate | undefined {
  return PAGE_DATES[path]
}

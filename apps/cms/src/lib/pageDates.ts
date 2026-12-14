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
 * The minimum-order guide's new title and description, "Minimum Order for Private Label Clothing"
 * (owner, 11 Dec 2026, `STANDARD_MINIMUM` in `companyFacts.ts`), on the three pages that list the
 * guides: the home page, the guides index and the journal. The same time as `bylines.ts`'s date for
 * that guide. It replaced three dates whose last uses these were: the home page's video-call button
 * and client quotes (2026-12-10 16:51), the guides index's five search titles (2026-12-10 15:16) and
 * the journal's football kit page (2026-12-06 13:37).
 */
const MINIMUM_GUIDE_TITLE = '2026-12-11T09:54:48+05:00'

/**
 * The guides index with both changes of 11 Dec 2026, merged: the minimum-order guide's new title
 * (`MINIMUM_GUIDE_TITLE`) and the tech pack guide's "free template on request" description (owner,
 * #653, 09:00:18) met in one page at 2026-12-11T10:58:38+05:00. That date had no other use and
 * went on 12 Dec 2026, when the index's guide descriptions took the site-wide minimum
 * (`MINIMUM_SITEWIDE`, below).
 */

/** The guides index in five groups and the policies index's lists in one row (owner, 28 Nov 2026; audit). */
const EMPTY_SPACE = '2026-11-28T19:33:57+05:00'
/**
 * The access-and-polish fixes of the audit (28 Nov 2026): Community points to the benefits on
 * Careers instead of repeating them (owner's choice), and each "More" link on the FAQ hub carries its
 * question for a screen reader. The FAQ topic pages share the hub's component file, so they move too.
 */
const ACCESS_POLISH = '2026-11-28T21:31:40+05:00'
/**
 * WCAG 2.2 SC 3.1.2 (Language of Parts, Technique H58): shared language tagging helper applied to
 * English CMS specs, news links, case study facts, and fallback descriptions on Russian routes
 * (2026-12-13). Replaces CASE_LIVE_3D (2026-12-11T14:47:04+05:00) and FILM_WATCH
 * (2026-12-12T15:48:00+05:00), whose last uses moved here.
 */
const LANG_TAGGING = '2026-12-13T19:48:00-08:00'

/**
 * Hub JSON-LD and video still metadata override (2026-12-14), merged with `LANG_TAGGING` and
 * `TOP_GUIDES_SNIPPETS` (2026-12-14T08:40:37+05:00): BreadcrumbList on /products, /contact and
 * /guides, CollectionPage + ItemList on /guides, and dedicated studio still metadata on all four
 * `/videos/<ball>-360` routes. Measured `Asia/Karachi` time from `date`. Replaced
 * `GUIDE_HEADLINES_AND_JSONLD` (2026-12-12T15:57:21+05:00) and `TOP_GUIDES_SNIPPETS`, whose last
 * use was `/guides`.
 */
const HUB_JSONLD_AND_VIDEO_STILLS = '2026-12-14T16:52:48+05:00'

/**
 * The site-wide minimum (owner, 11-12 Dec 2026): clothing 250 per style as standard with a 50-piece
 * first-order test run, said on these pages; soccer balls and accessories stay at 50, the home page's
 * figure and the footer unchanged. The time from `date`.
 */
const MINIMUM_SITEWIDE = '2026-12-12T10:21:11+05:00'

/**
 * Merged in-page inquiry CTAs on /products, /about, the seven buyer pages, and `/contact`
 * (`INQUIRY_CTAS`, 2026-12-12T16:28:47+05:00; merged with `#683` `data-contact-place` at
 * 2026-12-12T23:47:46+05:00) with lazy below-hero product card posters on `/products` (#703,
 * 2026-12-12T15:42:54+05:00), new-tab WhatsApp links with accessible indicators on
 * `FamilyLanding.tsx` and `ContactPage.tsx` (#729, `WHATSAPP_NEW_TAB`, 2026-12-12T23:17:24+05:00,
 * initially 2026-12-12T15:51:55+05:00), and mobile sticky contact bar / `/contact` CTA routing
 * (#733, `MOBILE_CONTACT_ROUTING`, 2026-12-13T01:20:00+05:00). The time `date` printed in
 * Asia/Karachi (+05:00).
 */
const INQUIRY_CTAS_MERGED = '2026-12-13T01:12:17+05:00'

export const PAGE_DATES: Readonly<Record<string, PageDate>> = {
  // 13 Dec 2026: WCAG 2.2 SC 3.1.2 language tagging (#773, LANG_TAGGING, 2026-12-13T19:48:00-08:00)
  // merged with HomePage `locale` for `websiteJsonLd(settings, locale)` (2026-12-12T15:56:55+05:00)
  // and mobile sticky contact bar / `/contact` CTA routing (#733, MOBILE_CONTACT_ROUTING,
  // 2026-12-13T01:20:00+05:00; merged 2026-12-12T22:56:35+05:00). Before: MINIMUM_GUIDE_TITLE
  // (2026-12-11T09:54:48+05:00), the clients' words between №04 and №05 on 10 Dec (15:28:49), the
  // parser-based fingerprint (PARSER_FINGERPRINT, 15:30:20) and the video-call button
  // (HOME_CALL_AND_QUOTES); Meta's domain tag (8 Dec), and the audit fixes of 28 Nov (№02's colour
  // dots change the garment, the shipping map draws its routes with country names, and №03's first
  // frame waits until it is on screen).
  '/': page(LANG_TAGGING, 'bae0a25d5a56'),
  // 14 Dec 2026: merged hub JSON-LD BreadcrumbList (`HUB_JSONLD_AND_VIDEO_STILLS`,
  // 2026-12-14T16:52:48+05:00) with in-page inquiry CTAs (`#732`, 2026-12-14T15:45:43+05:00;
  // `INQUIRY_CTAS`, 2026-12-12T16:28:47+05:00; merged with #703 lazy below-hero product card
  // posters at `INQUIRY_CTAS_MERGED`, 2026-12-13T01:12:17+05:00, #728/#733 at
  // 2026-12-13T02:28:29+05:00, and WCAG 2.2 SC 3.1.2 language tagging #773, `LANG_TAGGING`,
  // 2026-12-13T19:48:00-08:00). Measured Asia/Karachi time from `date`. Before:
  // 2026-12-13T01:47:54+05:00, and 21 Nov 2026 (ProductsFilm.tsx play() guard,
  // 2026-11-21T17:25:21+05:00).
  '/products': page('2026-12-14T18:05:25+05:00', '16ec07aa6a71'),
  // 13 Dec 2026: merged hero WhatsApp button and allowlisted `#inquiry-family-*` inquiry links on
  // the seven buyer pages (`INQUIRY_CTAS`, 2026-12-12T16:28:47+05:00; merged with `#683`
  // `data-contact-place` at 2026-12-12T23:47:46+05:00) with new-tab WhatsApp indicators on
  // `FamilyLanding.tsx` (#729, `WHATSAPP_NEW_TAB`, 2026-12-12T23:17:24+05:00; `#683`
  // `CONTACT_PLACE_ATTRS`, 2026-12-12T14:26:13+05:00). Before: site-wide minimum
  // (MINIMUM_SITEWIDE) / parser-based fingerprint (PARSER_FINGERPRINT; clients' words on 10 Dec
  // 15:28:49 and "Request a sample" at 15:15:55; FOOTBALL_KIT_PAGE before).
  '/custom-teamwear-manufacturer': page(INQUIRY_CTAS_MERGED, '3bcdf25719f2'),
  // 14 Dec 2026: updated EN/RU activewear headings and added Pakistan export duty and shipping FAQs
  // (merged with INQUIRY_CTAS_MERGED).
  '/custom-activewear-manufacturer': page('2026-12-14T18:06:02+05:00', '539a81aa3e3e'),
  '/custom-outerwear-manufacturer': page(INQUIRY_CTAS_MERGED, 'bbc8b60b88a2'),
  '/custom-sports-accessories-manufacturer': page(INQUIRY_CTAS_MERGED, '8489368ec640'),
  '/custom-soccer-ball-manufacturer': page(INQUIRY_CTAS_MERGED, '25587d1cb6f3'),
  '/custom-football-kit-manufacturer': page(INQUIRY_CTAS_MERGED, '0b117bb010d0'),
  '/private-label-casual-wear-manufacturer': page(INQUIRY_CTAS_MERGED, 'eea1eeaaa9c4'),
  // 2026-12-14: merged hub JSON-LD on /guides (HUB_JSONLD_AND_VIDEO_STILLS) with
  // fabric-and-garment-testing, yarn-count-and-denier, and how-soccer-balls-are-made
  // descriptions updated on /guides cards (TOP_GUIDES_SNIPPETS, 2026-12-14T08:40:37+05:00);
  // before: GUIDE_HEADLINES_AND_JSONLD (2026-12-12T15:57:21+05:00), MINIMUM_SITEWIDE
  // (2026-12-12T10:21:11+05:00).
  '/guides': page(HUB_JSONLD_AND_VIDEO_STILLS, '77919d086e16'),
  '/policies': page(EMPTY_SPACE, 'a164ef8730e8'),
  '/community': page(ACCESS_POLISH, '7b171a1b531c'),
  // The new factory photos' downloads (2026-12-09); the relationship sentence of 6 Dec before it.
  '/press': page(LANG_TAGGING, 'defc8ebd922c'),
  '/faq': page(MINIMUM_SITEWIDE, '3259a224ce5a'),
  // The football kit minimum joined the minimum answer (2026-12-06); ACCESS_POLISH before it.
  '/faq/orders-and-samples': page(MINIMUM_SITEWIDE, 'fd02054af150'),
  '/faq/quality-and-certifications': page(PARSER_FINGERPRINT, 'fc772cb83386'),
  '/faq/shipping-and-importing': page(PARSER_FINGERPRINT, 'b55ae88ec516'),
  '/faq/fabrics-and-printing': page(PARSER_FINGERPRINT, '27ffb13552d4'),
  '/faq/working-with-us': page(PARSER_FINGERPRINT, '4f41e0fe48ab'),
  '/glossary': page(MINIMUM_SITEWIDE, '32f009f0f382'),
  '/journal': page(MINIMUM_GUIDE_TITLE, '1c7546d216ea'),
  '/case-studies': page(LANG_TAGGING, '60669c892a7f'),
  // 14 Dec 2026: merged shared FieldError live-region slots in ContactPage (WCAG 2.2 SC 4.1.3 /
  // ARIA19; prior 2026-12-14T08:42:50+05:00) with allowlisted `#inquiry-family-*` category context
  // on /contact (`INQUIRY_CTAS_MERGED`, 2026-12-13T01:12:17+05:00; `INQUIRY_CTAS`,
  // 2026-12-12T16:28:47+05:00; prior merges 2026-12-12T23:47:46+05:00, 2026-12-12T21:55:56+05:00,
  // 2026-12-12T17:20:38+05:00), new-tab WhatsApp links and accessible indicators (#729,
  // `WHATSAPP_NEW_TAB`, 2026-12-12T23:17:24+05:00; prior 2026-12-12T21:38:36+05:00 /
  // 2026-12-12T15:51:55+05:00), `data-contact-place` attributes (#683, 2026-12-12T21:43:33+05:00 /
  // 2026-12-12T21:37:53+05:00 / 2026-12-12T15:26:25+05:00), mobile inquiry top WhatsApp/Email bar
  // and split 3-step guide below the form (#721, 2026-12-12T17:20:42+05:00 /
  // 2026-12-12T15:56:56+05:00), and derived email/phone/non-blank input attributes (#684,
  // 2026-12-12T15:26:53+05:00); the time `date` printed in Asia/Karachi (+05:00). Before: WhatsApp
  // link beside the form's Send button
  // (2026-12-12T12:45:17+05:00), site-wide minimum (MINIMUM_SITEWIDE), the subjects' link ids
  // (SUBJECT_LINKS, 2026-12-10T15:15:55+05:00), then the parser-based fingerprint
  // (PARSER_FINGERPRINT). Before: "What happens next" beside the form (owner,
  // 2026-11-11T09:35:13+00:00), the phone became required (2026-11-10T22:50:33+05:00), the wide
  // AVIF hero (2026-11-04T19:52:09+05:00), and the one phone number (2026-10-26T20:13:15+05:00).
  // 14 Dec 2026: merged BreadcrumbList (`HUB_JSONLD_AND_VIDEO_STILLS`, 2026-12-14T16:52:48+05:00)
  // with shared FieldError live-region slots (#770, 2026-12-14T18:06:04+05:00) and allowlisted
  // `#inquiry-family-*` category context (`INQUIRY_CTAS_MERGED`, #732).
  '/contact': page('2026-12-14T19:53:39+05:00', 'b771f733bb23'),
  // /privacy: "and where on the page" added to the Google Analytics sentence (owner, 2026-12-12);
  // the time `date` printed after the edit. Before: after the post-merge review (owner,
  // 2026-12-12T12:40:45+05:00), "a Google tool" at Stitch Loop's first mention, Cloudflare's request
  // log beside Sentry in "Where it goes", and a retention line; the three sentences naming Stitch
  // Loop, the Google tool that can read what PostHog, Sentry and Cloudflare keep (owner's wording,
  // 2026-12-12T11:39:35+05:00); a free template is a request the owner decides (owner,
  // 2026-12-11T09:21:14+05:00), its section corrected after the review passes the same day (the
  // updates paragraph, "we" decide, Resend's second job); the template paragraph naming all four free
  // templates (2026-12-10T20:33:18+05:00), Meta's two cookies named, `_fbp` and `_fbc`
  // (2026-12-09T17:02:32+05:00), the Global Privacy Control sentence (#616, 2026-12-09T13:37:54+05:00; its
  // fingerprint moved again that day for a non-breaking space, the same words, so the date stayed),
  // the Meta Pixel named (#603, 2026-12-09T09:03:27+05:00), Sentry and the IP address (#530,
  // 2026-11-30T15:44:59+05:00), Ahrefs (#491), the language note (#413) and Turnstile (#376).
  '/videos/kaizen-360': page(HUB_JSONLD_AND_VIDEO_STILLS, '9bd859e7941c'),
  '/videos/maxfly-360': page(HUB_JSONLD_AND_VIDEO_STILLS, '48e533b58ad8'),
  '/videos/kura-360': page(HUB_JSONLD_AND_VIDEO_STILLS, '0466801d7a31'),
  '/videos/orbx-360': page(HUB_JSONLD_AND_VIDEO_STILLS, 'd25155a49dcf'),
  '/privacy': page('2026-12-12T14:26:13+05:00', '236ac75772f7'),
  '/terms': page(SITE_CHECK, '852a77676dab'),
}

/** The date of a page this registry holds. */
export function pageDateFor(path: string): PageDate | undefined {
  return PAGE_DATES[path]
}

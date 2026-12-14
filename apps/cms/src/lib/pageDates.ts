import type { Locale } from './locale'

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
 * (`searchVisibility.ts`). Each entry holds both English (`on`, `words`) and Russian (`ru`)
 * measured timestamps and fingerprints so Russian-only edits advance `/ru/*` dates independently.
 */
export type PageWordStamp = {
  /** ISO 8601 with the zone, like a byline's. */
  readonly on: string
  readonly words: string
}

export type PageDate = PageWordStamp & {
  readonly ru: PageWordStamp
}

const page = (on: string, words: string, ruOn: string, ruWords: string): PageDate => ({
  on,
  words,
  ru: { on: ruOn, words: ruWords },
})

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

/**
 * Top three guides snippet and targeted body copy upgrade (2026-12-14): /guides cards list the
 * updated descriptions for fabric-and-garment-testing, yarn-count-and-denier, and
 * how-soccer-balls-are-made. Measured `Asia/Karachi` time from `date`. Replaced
 * GUIDE_HEADLINES_AND_JSONLD (2026-12-12T15:57:21+05:00), whose last use was /guides.
 */
const TOP_GUIDES_SNIPPETS = '2026-12-14T08:40:37+05:00'

/*
 * Russian section measured commit timestamps (backfilled from git history so every `/ru/*` page
 * carries the exact commit time its Russian copy last changed).
 */
/** Russian section launch (#398, commit 1ca9639e). */
const RU_LAUNCH = '2026-11-15T20:54:09+05:00'
/** 28 Nov look-and-feel audit fixes on Russian pages (#509, commit fb49fd61). */
const RU_AUDIT_POLISH = '2026-11-29T10:06:27+05:00'
/** Site-wide 250-piece minimum / 50-piece first-order test run in Russian copy (#673, commit 022894b4). */
const RU_MINIMUM_SITEWIDE = '2026-12-12T07:01:56+00:00'
/** Russian privacy policy Stitch Loop and Cloudflare log update (#682, commit 69de0683). */
const RU_PRIVACY_STITCH = '2026-12-12T13:29:49+05:00'
/** Trimmed overlong Russian search descriptions (#697, commit 77536005). */
const RU_TRIM_DESCRIPTIONS = '2026-12-12T13:20:48+00:00'
/** Russian B2B search titles and descriptions across six .ru.ts modules (#727, commit 73be17b2). */
const RU_SEO_TITLES = '2026-12-12T17:55:30+00:00'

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
  '/': page(LANG_TAGGING, 'bae0a25d5a56', RU_SEO_TITLES, 'a0c1cbada609'),
  // 14 Dec 2026: merged in-page inquiry CTAs (`INQUIRY_CTAS`, 2026-12-12T16:28:47+05:00; merged
  // with #703 lazy below-hero product card posters at `INQUIRY_CTAS_MERGED`,
  // 2026-12-13T01:12:17+05:00, and #728/#733 at 2026-12-13T02:28:29+05:00) with WCAG 2.2 SC 3.1.2
  // language tagging (#773, `LANG_TAGGING`, 2026-12-13T19:48:00-08:00). Measured Asia/Karachi time
  // from `date`. Before: 2026-12-13T01:47:54+05:00, and 21 Nov 2026 (ProductsFilm.tsx play() guard,
  // 2026-11-21T17:25:21+05:00).
  '/products': page('2026-12-14T15:45:43+05:00', '3ceaae3f141d', RU_LAUNCH, '7bf406ffedc5'),
  // 13 Dec 2026: merged hero WhatsApp button and allowlisted `#inquiry-family-*` inquiry links on
  // the seven buyer pages (`INQUIRY_CTAS`, 2026-12-12T16:28:47+05:00; merged with `#683`
  // `data-contact-place` at 2026-12-12T23:47:46+05:00) with new-tab WhatsApp indicators on
  // `FamilyLanding.tsx` (#729, `WHATSAPP_NEW_TAB`, 2026-12-12T23:17:24+05:00; `#683`
  // `CONTACT_PLACE_ATTRS`, 2026-12-12T14:26:13+05:00). Before: site-wide minimum
  // (MINIMUM_SITEWIDE) / parser-based fingerprint (PARSER_FINGERPRINT; clients' words on 10 Dec
  // 15:28:49 and "Request a sample" at 15:15:55; FOOTBALL_KIT_PAGE before).
  '/custom-teamwear-manufacturer': page(
    INQUIRY_CTAS_MERGED,
    '3bcdf25719f2',
    RU_SEO_TITLES,
    '48549420f24d',
  ),
  // 14 Dec 2026: updated EN/RU activewear headings and added Pakistan export duty and shipping FAQs
  // (merged with INQUIRY_CTAS_MERGED; RU updated in #759, commit c915a173).
  '/custom-activewear-manufacturer': page(
    '2026-12-14T18:06:02+05:00',
    '539a81aa3e3e',
    '2026-12-14T14:33:49+00:00',
    'f1b91a3e083f',
  ),
  '/custom-outerwear-manufacturer': page(
    INQUIRY_CTAS_MERGED,
    'bbc8b60b88a2',
    RU_SEO_TITLES,
    'fbe943ccea6f',
  ),
  '/custom-sports-accessories-manufacturer': page(
    INQUIRY_CTAS_MERGED,
    '8489368ec640',
    RU_SEO_TITLES,
    '9d0422d3eb55',
  ),
  '/custom-soccer-ball-manufacturer': page(
    INQUIRY_CTAS_MERGED,
    '25587d1cb6f3',
    RU_SEO_TITLES,
    '32df227fabfa',
  ),
  '/custom-football-kit-manufacturer': page(
    INQUIRY_CTAS_MERGED,
    '0b117bb010d0',
    RU_SEO_TITLES,
    '981244446889',
  ),
  '/private-label-casual-wear-manufacturer': page(
    INQUIRY_CTAS_MERGED,
    'eea1eeaaa9c4',
    RU_SEO_TITLES,
    '4e8c1c6f898c',
  ),
  // 2026-12-14: fabric-and-garment-testing, yarn-count-and-denier, and how-soccer-balls-are-made
  // descriptions updated on /guides cards (TOP_GUIDES_SNIPPETS); before: GUIDE_HEADLINES_AND_JSONLD
  // (2026-12-12T15:57:21+05:00), RU_GUIDE_HEADLINES (2026-12-12T20:45:35+00:00), MINIMUM_SITEWIDE
  // (2026-12-12T10:21:11+05:00).
  '/guides': page(TOP_GUIDES_SNIPPETS, '5d7304c82fe4', TOP_GUIDES_SNIPPETS, '78a2b046b71b'),
  '/policies': page(EMPTY_SPACE, 'a164ef8730e8', RU_SEO_TITLES, 'c66339b22ac3'),
  '/community': page(ACCESS_POLISH, '7b171a1b531c', RU_AUDIT_POLISH, '6cf71c8a00cc'),
  // The new factory photos' downloads (2026-12-09); the relationship sentence of 6 Dec before it.
  '/press': page(LANG_TAGGING, 'defc8ebd922c', RU_MINIMUM_SITEWIDE, '6d6062827d07'),
  '/faq': page(MINIMUM_SITEWIDE, '3259a224ce5a', RU_TRIM_DESCRIPTIONS, 'fefd6166fc35'),
  // The football kit minimum joined the minimum answer (2026-12-06); ACCESS_POLISH before it.
  '/faq/orders-and-samples': page(
    MINIMUM_SITEWIDE,
    'fd02054af150',
    RU_TRIM_DESCRIPTIONS,
    '0fd83430e43f',
  ),
  '/faq/quality-and-certifications': page(
    PARSER_FINGERPRINT,
    'fc772cb83386',
    RU_LAUNCH,
    '98e4eb0be7ea',
  ),
  '/faq/shipping-and-importing': page(
    PARSER_FINGERPRINT,
    'b55ae88ec516',
    RU_LAUNCH,
    '52d525da4b02',
  ),
  '/faq/fabrics-and-printing': page(PARSER_FINGERPRINT, '27ffb13552d4', RU_LAUNCH, '8f7bc33a6173'),
  '/faq/working-with-us': page(PARSER_FINGERPRINT, '4f41e0fe48ab', RU_LAUNCH, '7b592e2bb86a'),
  '/glossary': page(MINIMUM_SITEWIDE, '32f009f0f382', RU_MINIMUM_SITEWIDE, '1c91fbdaad44'),
  '/journal': page(MINIMUM_GUIDE_TITLE, '1c7546d216ea', RU_LAUNCH, 'fda027631a9d'),
  '/case-studies': page(LANG_TAGGING, '60669c892a7f', RU_AUDIT_POLISH, '16b43bb03058'),
  // 13 Dec 2026: merged allowlisted `#inquiry-family-*` category context on /contact
  // (`INQUIRY_CTAS`, 2026-12-12T16:28:47+05:00; prior merges 2026-12-12T23:47:46+05:00,
  // 2026-12-12T21:55:56+05:00, 2026-12-12T17:20:38+05:00) with new-tab WhatsApp links and
  // accessible indicators (#729, `WHATSAPP_NEW_TAB`, 2026-12-12T23:17:24+05:00; prior
  // 2026-12-12T21:38:36+05:00 / 2026-12-12T15:51:55+05:00), `data-contact-place` attributes (#683,
  // 2026-12-12T21:43:33+05:00 / 2026-12-12T21:37:53+05:00 / 2026-12-12T15:26:25+05:00), mobile
  // inquiry top WhatsApp/Email bar and split 3-step guide below the form (#721,
  // 2026-12-12T17:20:42+05:00 / 2026-12-12T15:56:56+05:00), and derived email/phone/non-blank
  // input attributes (#684, 2026-12-12T15:26:53+05:00); the time `date` printed in Asia/Karachi
  // (+05:00). Before: WhatsApp link beside the form's Send button
  // (2026-12-12T12:45:17+05:00), site-wide minimum (MINIMUM_SITEWIDE), the subjects' link ids
  // (SUBJECT_LINKS, 2026-12-10T15:15:55+05:00), then the parser-based fingerprint
  // (PARSER_FINGERPRINT). Before: "What happens next" beside the form (owner,
  // 2026-11-11T09:35:13+00:00), the phone became required (2026-11-10T22:50:33+05:00), the wide
  // AVIF hero (2026-11-04T19:52:09+05:00), and the one phone number (2026-10-26T20:13:15+05:00).
  // Russian /contact updated on 14 Dec 2026 (#732, commit b0e683ab, FAMILY_INQUIRY_STARTERS_RU in
  // inquiryForm.ru.ts); before: RU_SEO_TITLES (2026-12-12T17:55:30+00:00).
  '/contact': page(
    INQUIRY_CTAS_MERGED,
    'a44778fafd0e',
    '2026-12-14T13:04:23+00:00',
    '431112f7cd26',
  ),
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
  '/videos/kaizen-360': page(LANG_TAGGING, '45553ce6ea51', RU_TRIM_DESCRIPTIONS, '984e4c12eac2'),
  '/videos/maxfly-360': page(LANG_TAGGING, '7067981c1c48', RU_TRIM_DESCRIPTIONS, 'ee444615df4b'),
  '/videos/kura-360': page(LANG_TAGGING, '9ebbbc1cc536', RU_TRIM_DESCRIPTIONS, 'aa3a50a4a805'),
  '/videos/orbx-360': page(LANG_TAGGING, '66986ee1e7af', RU_TRIM_DESCRIPTIONS, 'dbe6786b74ea'),
  '/privacy': page('2026-12-12T14:26:13+05:00', '236ac75772f7', RU_PRIVACY_STITCH, '1e29407b4a2b'),
  '/terms': page(SITE_CHECK, '852a77676dab', RU_AUDIT_POLISH, 'b9fbb8667711'),
}

/** The date of a page this registry holds, in the requested language (`en` by default). */
export function pageDateFor(path: string, locale: Locale = 'en'): PageWordStamp | undefined {
  const entry = PAGE_DATES[path]
  if (!entry) return undefined
  return locale === 'ru' ? entry.ru : entry
}

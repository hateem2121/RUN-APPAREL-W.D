import {
  AI_CRAWLER_UAS,
  AI_TRAINING_TOKEN,
  GOOGLE_EXTENDED,
  TRAINING_ONLY_UAS,
} from '../../htmlLimitedBots.mjs'
import { SITE_ORIGIN } from './seo'

/**
 * `/robots.txt` for the public marketing site.
 *
 * ⚠️ THIS IS A HAND-BUILT FILE AND IT USED TO BE `app/robots.ts`, NEXT'S CONVENTION.
 * The convention returns a `MetadataRoute.Robots` object and can emit only `User-agent`,
 * `Allow`, `Disallow`, `Sitemap` and `Host`. `Content-Signal` — see below — is a field it
 * has no representation for, and there is no escape hatch. So the file is written out
 * here and served by `app/robots.txt/route.ts`, exactly as `/llms.txt` already is.
 *
 * ⚠️ ONLY ONE OF THE TWO MAY EXIST. `app/robots.ts` and `app/robots.txt/route.ts` both
 * answer `/robots.txt`; leaving the old one in place would make which of them wins a
 * property of Next's internals rather than a decision. It is deleted.
 */

/**
 * ⚠️ NOT ACCESS CONTROL, AND SHARED BY EVERY GROUP. Both paths are guarded by
 * authentication; a `Disallow` is a request to well-behaved crawlers. It is worth stating
 * anyway — without it the login screen is a candidate for indexing and `/api/*` is
 * crawlable JSON that costs a D1 read to serve.
 */
export const DISALLOW = ['/admin', '/api/']

/**
 * The one path under `/api/` a crawler may read: the data every garment page is drawn from.
 *
 * ⚠️ WITHOUT THIS, GOOGLE REFUSED EVERY GARMENT PAGE. A renderer obeys robots.txt for each
 * file a page fetches, not only for the page. Measured 2026-09-30 in Search Console's live
 * test of `/products/rxps/wine`: `cms.wear-run.help/api/public/viewer/rxps/wine` was listed
 * "couldn't be loaded: robots.txt", the viewer logged `viewer-load-failed` and drew its
 * did-not-load state, and that state adds `noindex` on purpose (`UnreachableState` in
 * `apps/viewer/src/components/States.tsx`). Verdict: "Excluded by 'noindex' tag", for a page
 * whose own HTML carries no such tag. A plain fetch cannot see it; only a renderer does.
 *
 * A crawler takes the LONGEST matching rule (RFC 9309), so this wins over `Disallow: /api/`
 * by being longer. The JSON itself stays out of search results: the endpoint answers
 * `X-Robots-Tag: noindex` (`endpoints/publicViewer.ts`). The rest of `/api/` stays closed.
 */
export const RENDER_ALLOW = ['/api/public/viewer/']

/**
 * The contact page's per-garment copies, kept out of every crawler's queue.
 *
 * ⚠️ EVERY GARMENT COLOUR MINTS ONE, AND GOOGLE WAS SPENDING ITS VISITS ON THEM. "Ask about
 * this garment" opens `/contact?garment=<slug>&colour=<slug>#inquiry` (`askAboutGarmentPath`
 * in `packages/shared/src/contact.ts`), so the site links to one contact address per colour.
 * Each is a copy of `/contact`, its canonical, and the page store keeps no address with a query
 * string (`apps/cms/pageCache.mjs`), so every visit is drawn fresh. Measured 2026-11-29 in
 * Cloudflare's log for 22-29 Nov, Googlebot from the US: 68 of its 1,623 requests went to
 * `/contact` with or without a query (the free plan hides it), against 28 for the home page and
 * at most 5 for any other page, while 9 pages of the sitemap had gone 10 days without one visit.
 * A cold copy answered its first byte in 3.65 s, kept pages in 0.06-0.27 s. Google's crawl
 * budget guide (developers.google.com/crawling/docs/crawl-budget, updated 2026-07-22): "If
 * Google spends too much time crawling URLs that it shouldn't, Google's crawlers might not
 * explore the rest of your site". The owner asked for the current best practice (2026-11-29).
 *
 * A crawler takes the LONGEST matching rule (RFC 9309) and `?` is an ordinary character there,
 * so `Disallow: /contact?` outweighs `Allow: /` only for an address with a query string:
 * `/contact` itself stays open to every crawler, and a buyer's link works exactly as before.
 * The cost Google states (its robots.txt introduction, updated 2025-12-10): a blocked address
 * that pages link to can still be listed, without a description. These copies were never
 * listed: Search Console filed 100 of them as "Alternate page with proper canonical tag"
 * (27 Nov). `/ru/contact?` is here because a Russian garment page's "Ask" opens one (since
 * 29 Nov 2026, `apps/viewer/src/components/Contact.tsx`), and those copies must stay out too.
 */
export const CRAWL_SKIP = ['/contact?', '/ru/contact?']

/**
 * The owner's answer to "what may be done with this content once it has been read".
 *
 * Cloudflare's Content Signals Policy splits reuse into three, and a value of `yes`
 * permits, `no` refuses, and ABSENCE expresses no preference at all
 * (https://contentsignals.org). Owner decision 2026-09-07, asked as one question with the
 * consequence of each answer stated:
 *
 *   search=yes     be findable. The whole point of the site.
 *   ai-input=yes   let an answer engine quote the real capacity figures to a buyer who
 *                  asks, with a link back. This is what "make the site readable to AI"
 *                  was for.
 *   ai-train=no    do NOT keep this company's photography and copy as material for
 *                  training a model. The owner's objection, on the record.
 *
 * ⚠️ IT IS A STATED PREFERENCE, NOT A BLOCK, AND THE OWNER CHOSE IT KNOWING THAT. Google
 * and Bing ignore the field outright; a badly-behaved scraper ignores everything. What it
 * does is put a reservation of rights in machine-readable form, which carries weight in
 * the EU. The stronger move — `Disallow: /` for the training-only crawlers — was then
 * taken as its own decision: five on 2026-09-07, eight on both hosts since 2026-09-11,
 * seven since 2026-12-06 when Google-Extended was let back in (see the refused group in
 * buildRobotsTxt). Since 2026-12-09 (D56) the shared `__usage_ai-training` token refuses
 * training for every provider that reads it, and Google-Extended is named so it stays allowed.
 *
 * ⚠️ AND CLOUDFLARE USED TO INJECT THE OPPOSITE OF THIS. Its managed robots.txt prepended
 * `Content-Signal: ai-train=no` plus nine `Disallow` lines to this host's file until the
 * owner switched that feature off on 2026-09-04 — so for a period, reading this file in
 * the repository told you nothing about what a crawler received. If the managed feature
 * is ever turned back on, it wins and this line becomes decoration.
 */
export const CONTENT_SIGNAL = 'search=yes, ai-input=yes, ai-train=no'

/**
 * One group's worth of lines.
 *
 * ⚠️ EVERY GROUP CARRIES THE SIGNAL AND THE DISALLOWS, AND THAT IS THE WHOLE REASON THIS
 * IS A FUNCTION. Per RFC 9309 a group for a named user agent REPLACES the `*` group for
 * that agent rather than adding to it. Put `Content-Signal` only in `*` and the AI
 * crawlers it is written for — the ones with a group of their own — never see it; put the
 * `Disallow` lines only in `*` and those same crawlers are invited into `/admin`. Both
 * mistakes read as tidier files.
 */
function group(agents: readonly string[]): string {
  return [
    ...agents.map((agent) => `User-agent: ${agent}`),
    `Content-Signal: ${CONTENT_SIGNAL}`,
    'Allow: /',
    ...RENDER_ALLOW.map((path) => `Allow: ${path}`),
    ...DISALLOW.map((path) => `Disallow: ${path}`),
    ...CRAWL_SKIP.map((path) => `Disallow: ${path}`),
  ].join('\n')
}

/**
 * The refused group: read nothing at all.
 *
 * ⚠️ NO `Allow:` LINE, AND THAT IS THE WHOLE DIFFERENCE. Adding one beside `Disallow: /`
 * makes the group ambiguous — most crawlers resolve a conflict by longest match, and
 * `Allow: /` ties with `Disallow: /` — so the obvious "keep it consistent with the other
 * groups" edit quietly re-opens the crawl.
 *
 * The Content-Signal stays: the refusal and the reason are not the same statement, and a
 * crawler that ignores the `Disallow` should still meet the objection.
 */
function refusedGroup(agents: readonly string[]): string {
  return [
    ...agents.map((agent) => `User-agent: ${agent}`),
    `Content-Signal: ${CONTENT_SIGNAL}`,
    'Disallow: /',
  ].join('\n')
}

/**
 * The crawlers that are welcome: every named AI crawler that is not on the training-only
 * list. Derived rather than typed, so an agent cannot end up in BOTH groups — which is
 * the state where what a crawler does is anybody's guess.
 */
export const ANSWERING_UAS = AI_CRAWLER_UAS.filter((agent) => !TRAINING_ONLY_UAS.includes(agent))

/**
 * Re-exported so a robots.txt parser is written once and read twice: `viewerRobots.test.ts`
 * (the repo's copy of the viewer's static file) and `scripts/public-security-probe.mjs`
 * (the LIVE file, so production is checked to actually serve what the repo says it should
 * — FI-07) both call the same functions rather than each keeping its own copy that could
 * drift. Defined in `robotsTxtParse.ts`, not here, because that file has no other imports
 * and this one does (`./seo`) — see that file's own docblock for why the split matters.
 */
export { agentsOf, lower, robotsTxtGroups } from './robotsTxtParse'

export function buildRobotsTxt(): string {
  return `# What may be done with this content: ${CONTENT_SIGNAL}
# https://contentsignals.org — a stated preference, not a technical block.

${group(['*'])}

# ⚠️ THE AI CRAWLERS ARE NAMED, AND THE POLICY IS REPEATED RATHER THAN INHERITED.
# A named group replaces the wildcard group for that agent, so every line above has to
# appear again here or it does not apply to them. Audit FA-N-17: this file said nothing
# about AI crawlers at all, so "are we open to them?" had no answer on the site. The
# answer is yes for reading and answering, no for training.
#
# These are the ones that read in order to ANSWER a question and cite you for it. They are
# welcome, and they are the same list that ${'`htmlLimitedBots.mjs`'} gives a blocking metadata
# render to: a crawler we invite is a crawler we owe a finished <head>.
${group(ANSWERING_UAS)}

# ⚠️ GOOGLE-EXTENDED IS NAMED, AND IT IS ALLOWED (owner decisions D54, 2026-12-06, and D56,
# 2026-12-09). Google says it will read an opt-out made with the shared token below, when
# Google-Extended is not named, as a refusal of Google-Extended; and a site that allows it is
# eligible to be answered from in the Gemini app. So it has a group of its own, which repeats
# the wildcard group's lines because a named group replaces the wildcard one.
${group([GOOGLE_EXTENDED])}

# ⚠️ AND THESE READ ONLY TO TRAIN. Refused outright — owner decision 2026-09-07, widened to eight on both hosts 2026-09-11, taken
# after the objection above was already on the record and they asked what would make it
# effective. It costs nothing a buyer would notice, because every one of them has a
# sibling above that does the answering: OAI-SearchBot cites you in ChatGPT, Applebot
# serves Siri. Blocking GPTBot has no measurable effect on ChatGPT citations.
# htmlLimitedBots.mjs carries the sources.
#
# Google-Extended left this group on 2026-12-06 (owner decision D54): Google's pages, read
# that day, say it also controls grounding in the Gemini app, not only training, so refusing
# it hid the site from a place a buyer asks. Its allowing group is above.
#
# ⚠️ NEVER PUT A SEARCH CRAWLER IN THIS GROUP. OAI-SearchBot, Claude-SearchBot,
# PerplexityBot, ChatGPT-User or Claude-User here makes this site invisible to the answer
# engines a buyer actually asks — and it would read as tightening security.
${refusedGroup(TRAINING_ONLY_UAS)}

# ⚠️ THE SHARED "NO AI TRAINING" TOKEN (owner decision D56, 2026-12-09). It is not a crawler: it
# is one standing sign for every AI provider that reads it, from the IETF AIPREF draft. Anthropic
# has honoured it since 2026-10-30, Microsoft does from 2027-02-01, and Google aims to in 2027.
# It refuses training only. There is deliberately NO grounding refusal anywhere in this file:
# that would remove the site from AI answers, which is what the answering crawlers above are for.
${refusedGroup([AI_TRAINING_TOKEN])}

# Machine-readable site indexes for AI assistants and answer engines:
# ${SITE_ORIGIN}/llms.txt
# ${SITE_ORIGIN}/llms-full.txt

# ONE SITEMAP SINCE THE DOMAIN MOVE OF 2026-09-28. Owner decision D11 (2026-09-07) named a
# second one here because the garments then lived on another host with its own sitemap. They
# are pages of this site now, at /products/<product>/<colour>, and this sitemap lists them.
Sitemap: ${SITE_ORIGIN}/sitemap.xml
`
}

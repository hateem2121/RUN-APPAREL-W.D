/**
 * Which crawlers must be given a COMPLETE `<head>` rather than a streamed one.
 *
 * ⚠️ SINCE 2026-10-02 THE ANSWER IS EVERYONE (owner's choice, visual audit VA-15): next.config.mjs
 * now receives `.*`, Next's documented switch that turns streamed metadata off for every visitor.
 * Lighthouse 13 no longer names itself in its user agent (13.5.0's phone and desktop strings are
 * plain Chrome, `core/config/constants.js`), so the `Chrome-Lighthouse` entry below no longer
 * catches it; it was served streamed metadata, and its description check reads `head meta` only,
 * so a run that looked before the browser moved the tags into the head reported "no meta
 * description" (1 of 5 runs, on /products and on a guide, 2026-10-01). Measured live the same
 * day, a complete head costs nothing a visitor can feel: 143ms median to the first byte for an
 * agent that already got one, 154ms for a browser. The lists below stay: robots.txt reads them,
 * and they record who could not do without a complete head even before everyone got one.
 *
 * Next 15.2+ streams metadata: it flushes the document shell first and emits `<title>`,
 * the canonical link and the Open Graph tags later, in the body, where React moves them
 * into the head on the client. For a browser that is invisible and faster. For a crawler
 * that does not run JavaScript it means the page has no title and no canonical at all.
 *
 * Next already knows this and blocks for a list of user agents it calls "HTML-limited"
 * (`next/dist/shared/lib/router/utils/html-bots.js`). That list is search engines and
 * link unfurlers, written before answer engines mattered, and it contains no AI crawler.
 *
 * ⚠️ MEASURED HERE, NOT ASSUMED — 2026-09-07, `next start` on the real build, one request
 * per user agent, reading the byte offset of `<title>` against the offset of `</head>`.
 * A 1500 ms delay was added to `generateMetadata` as the positive control, because
 * without one the metadata resolves before the shell flushes and EVERY agent passes,
 * which is a fact about how fast this page happens to be and not about the contract:
 *
 * ```
 *                bytes   </head>@   <title>@   in head?
 *   browser      43225        980      40506   no
 *   Googlebot    43225        980      40506   no    <- deliberate, see below
 *   Bingbot      41730       2589        907   YES   <- on Next's default list
 *   GPTBot       43225        980      40506   no    <- the finding
 *   ClaudeBot    43225        980      40506   no    <- the finding
 * ```
 *
 * Bingbot proves the mechanism works and that the probe can see it; GPTBot and ClaudeBot
 * are the defect. Audit FA-N-18 and FA-N-05 are this one line of configuration.
 *
 * ⚠️ GOOGLEBOT IS ABSENT ON PURPOSE, AND ADDING IT WOULD BE A REGRESSION. Next classes
 * it separately as a bot that spins up a real browser (`HEADLESS_BROWSER_BOT_UA_RE`
 * matches `Googlebot`; the HTML-limited pattern does not), so it executes the JavaScript
 * that moves the tags into the head and gets the faster streamed response. AI crawlers
 * are the opposite case: they read raw HTML and skip client-side rendering entirely
 * (https://www.cite.sh/blog/ai-crawler-guide/), which is exactly why they need this.
 *
 * ⚠️ THIS VALUE REPLACES NEXT'S DEFAULT — IT DOES NOT EXTEND IT.
 * `shouldServeStreamingMetadata` reads `htmlLimitedBots || HTML_LIMITED_BOT_UA_RE_STRING`
 * (`next/dist/server/lib/streaming-metadata.js`), so setting this to the AI crawlers
 * alone would silently drop Bingbot, Slackbot, Twitterbot, LinkedInBot,
 * facebookexternalhit and every other unfurler — trading one broken audience for a
 * larger one, with nothing to say so. Next's own source is therefore embedded below
 * VERBATIM, and `src/htmlLimitedBots.test.ts` asserts it is still byte-identical to the
 * installed Next's default. When a Next upgrade adds a bot, that test fails and names
 * the line to update. Same shape as the two copies of the CSP in
 * `apps/viewer/scripts/csp.test.ts`, and the same reason: a duplicated constant is only
 * safe when something fails the moment the copies disagree.
 */

/**
 * Next 16.5.2's own default (unchanged from 16.5.1), copied verbatim from
 * `next/dist/shared/lib/router/utils/html-bots.js`. Do not edit by hand — the test
 * compares it against the installed package.
 *
 * 2026-12-09, Next 16.4.6 -> 16.5.1: Next changed `[\w-]+-Google|Google-[\w-]+` to
 * `[\w-]-Google|Google-[\w-]`. The patterns are unanchored, so they match the same
 * strings (11 sample agents, 0 differences); the `+` only made a long agent cost
 * quadratic time (a 40,000-character agent: 729 ms before, 0 ms after).
 */
export const NEXT_DEFAULT_HTML_LIMITED_BOTS =
  '[\\w-]-Google|Google-[\\w-]|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight'

/**
 * The AI crawlers this site wants to be legible to.
 *
 * Deliberately a short, named list rather than the ~200 tokens in the community
 * `ai.robots.txt` inventory. Every entry here is a crawler that (a) reads raw HTML with
 * no JavaScript and (b) feeds something a buyer might actually ask — an answer engine,
 * a search index, or an assistant fetching a page a person pasted. Adding a long tail of
 * scrapers would cost a regex alternative each and change nothing a buyer sees.
 *
 * `Google-Extended`, `GoogleOther` and `Applebot-Extended` are NOT here because Next's
 * default already matches them (`Google-[\w-]+` and `applebot` respectively). `Google-Agent` is
 * the one exception, on purpose: see its entry below.
 */
export const AI_CRAWLER_UAS = [
  // OpenAI — training, the ChatGPT search index, and the user-triggered fetcher.
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  // Anthropic.
  'ClaudeBot',
  'Claude-User',
  'Claude-SearchBot',
  'anthropic-ai',
  // Perplexity.
  'PerplexityBot',
  'Perplexity-User',
  // Meta.
  'meta-externalagent',
  'meta-externalfetcher',
  // Added 2026-10-07 (plan E11). Meta's crawler page, read that day
  // (https://developers.facebook.com/docs/sharing/webmasters/web-crawlers), says it "navigates the
  // web to improve Meta AI search result quality", so it is an ANSWERING crawler like
  // OAI-SearchBot: it stays welcome and is NOT in TRAINING_ONLY_UAS. Its published user agent is
  // `meta-webindexer/1.1`. The page does not say whether it honours robots.txt, only that two
  // other Meta agents may bypass it and this one is not named among them.
  'Meta-WebIndexer',
  'FacebookBot',
  // Amazon. Amazonbot may train; Amzn-SearchBot indexes for Amazon search (Alexa included); Amzn-User fetches live for a person's Alexa question.
  'Amazonbot',
  'Amzn-SearchBot',
  'Amzn-User',
  // Google's agent that browses on a person's behalf (2026-12-09). It ignores robots.txt, so the
  // answering group below it is a statement of welcome, not a control. Next's default list
  // already matches it (`Google-[\w-]+`); it is named so `viewerCrawlerAgents.test.ts` holds the
  // garment pages' own list to it, instead of the list matching by a word in its help link.
  'Google-Agent',
  // Mistral.
  'MistralAI-User',
  'MistralAI-Index',
  // Others with a real answer surface.
  'DuckAssistBot',
  'YouBot',
  'cohere-ai',
  'kagi-fetcher',
  'ExaBot',
  'PetalBot',
  'CCBot',
  'Bytespider',
  'Diffbot',
]

/**
 * Crawlers that read only to TRAIN, and are refused the crawl outright in robots.txt.
 *
 * Owner decision 2026-09-07. They had already refused training as a stated preference
 * (`Content-Signal: ai-train=no`, decision D20) and asked what best practice was for
 * making that refusal effective. It is this list, and the reason it costs nothing is that
 * every one of them has a SIBLING that does the answering:
 *
 *   GPTBot              trains OpenAI's models  ·  OAI-SearchBot cites you in ChatGPT
 *   Applebot-Extended   trains Apple's models   ·  Applebot serves Siri and Spotlight
 *   CCBot               fills a public dataset others train from
 *   Bytespider          ByteDance; mixed robots.txt compliance on the record
 *
 * ⚠️ MEASURED BY OTHERS, NOT ASSUMED BY ME. Blocking GPTBot has no measurable effect on
 * ChatGPT citations — the two crawlers are independent access decisions, and it is
 * blocking OAI-SearchBot that removes you from ChatGPT answers
 * (https://cloro.dev/research/ai-crawler-blocks/).
 *
 * ⚠️ `Google-Extended` WAS ON THIS LIST FROM 2026-09-07 TO 2026-12-06, AND IT DOES NOT ONLY
 * TRAIN. Google's own pages (both "Last updated 2026-11-24", read 2026-12-06) say the token
 * also governs GROUNDING — reading a page live to answer — in Google's AI products outside
 * Search, such as the Gemini app: https://developers.google.com/crawling/docs/google-extended
 * and https://developers.google.com/search/docs/fundamentals/gen-ai-controls . Refusing it cost
 * the site the Gemini app; it never touched ranking, AI Overviews or AI Mode, which run off
 * Googlebot. The owner chose to allow it on 2026-12-06, accepting that Google may train on the
 * content (docs/DECISIONS-BETA-WEBSITE.md, D54). It is a product token, not a crawler of its
 * own, so with no group of its own it falls under `*`; `Content-Signal: ai-train=no` still
 * states the objection there. Do not put it back here without asking the owner.
 * SINCE 2026-12-09 (D56) IT HAS A GROUP OF ITS OWN, AN ALLOWING ONE: see `GOOGLE_EXTENDED` below.
 *
 * ⚠️ SO THE DANGEROUS EDIT IS ADDING A SIBLING TO THIS LIST. `OAI-SearchBot`,
 * `Claude-SearchBot`, `PerplexityBot`, `ChatGPT-User` or `Claude-User` here would make
 * this site invisible to the answer engines a buyer actually asks — which is the opposite
 * of what the site is for, and would look like tightening security.
 * `src/lib/robotsTxt.test.ts` asserts each of those five is on the ALLOWED side.
 *
 * ⚠️ EIGHT SINCE 2026-09-11, when the owner refused three more on BOTH hosts. Each is
 * documented by its operator as a training crawler with a separate sibling that answers,
 * and the siblings stay welcome, so the rule above still holds:
 *
 *   ClaudeBot           trains Anthropic's models   ·  Claude-SearchBot and Claude-User answer
 *   meta-externalagent  trains Meta's models        ·  meta-externalfetcher fetches for a person
 *   Amazonbot           may train Amazon's models   ·  Amzn-SearchBot (search, Alexa included) and
 *                                                      Amzn-User (live answers) do not train
 *
 * Checked 2026-09-16 against https://developer.amazon.com/amazonbot ,
 * https://developers.facebook.com/documentation/sharing/webmasters/web-crawlers and
 * https://searchengineland.com/anthropic-claude-bots-470171 . This list was five until
 * then, and said ClaudeBot was left out until someone measured it; that is now done.
 * SEVEN SINCE 2026-12-06, when Google-Extended left (above).
 * `apps/viewer/public/robots.txt` serves the same seven, and `src/viewerRobots.test.ts`
 * fails if the two hosts drift.
 */
export const TRAINING_ONLY_UAS = [
  'GPTBot',
  'Applebot-Extended',
  'CCBot',
  'Bytespider',
  'ClaudeBot',
  'meta-externalagent',
  'Amazonbot',
]

/**
 * The shared "no AI training" policy token, published as a `User-agent` in robots.txt
 * (IETF AIPREF Internet-Draft). It is NOT a crawler and is NOT in `TRAINING_ONLY_UAS`: no
 * request ever carries it, it is a standing sign that applies to every provider that reads it.
 * Owner decision 2026-12-09 (docs/DECISIONS-BETA-WEBSITE.md, D56), read the same day:
 *   Microsoft honours it from 2027-02-01 (blogs.bing.com, 2026-10-30), Anthropic since 2026-10-30
 *   (support.claude.com article 8896518), and Google aims to in 2027 and will read an opt-out
 *   made with it, without a `Google-Extended` group, as a refusal of `Google-Extended`
 *   (developers.google.com/search/blog/2026/10/ai-training-control, 2026-10-30).
 * It is a robots.txt group only, so `AI_CRAWLER_UAS` (a list of user agents a request can carry)
 * does not take it.
 */
export const AI_TRAINING_TOKEN = '__usage_ai-training'

/**
 * Google's product token for Gemini. D54 (2026-12-06) allowed it; D56 (2026-12-09) keeps it allowed
 * but now NAMES it, in a group of its own that repeats the wildcard group. Without that group,
 * Google would read the `AI_TRAINING_TOKEN` refusal as a refusal of this too, and lose the site
 * its place in Gemini app answers (Google: "Websites that specifically allow Google-Extended
 * are eligible to appear in responses and receive clicks via grounding in Gemini Apps").
 */
export const GOOGLE_EXTENDED = 'Google-Extended'

/**
 * Every agent that needed a complete head before 2026-10-02: Next's default plus the AI crawlers.
 * It was the value of `next.config.mjs` -> `htmlLimitedBots` until then.
 *
 * A pattern SOURCE, not a RegExp: Next serialises it into the build output and
 * reconstructs it with `new RegExp(pattern, 'i')`, so it is matched case-insensitively
 * and must not carry flags or delimiters of its own.
 */
export const CRAWLERS_NEEDING_A_HEAD = `${NEXT_DEFAULT_HTML_LIMITED_BOTS}|${AI_CRAWLER_UAS.join('|')}`

/**
 * What next.config.mjs passes: every user agent (VA-15, above). Still a pattern SOURCE, for the
 * reason given for CRAWLERS_NEEDING_A_HEAD.
 */
export const HTML_LIMITED_BOTS = '.*'

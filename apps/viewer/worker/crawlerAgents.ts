/**
 * Which user agents get the per-garment rewrite (`index.ts` explains why ONLY crawlers do).
 *
 * Split out of `index.ts` on 2026-10-08 for the reason `crawlerCacheHeaders.ts` was:
 * `index.ts` needs HTMLRewriter and a service binding, so vitest cannot load it, and this
 * list needs a test.
 *
 * ⚠️ "bot" IS NOT IN EVERY AI AGENT'S NAME, AND THE ONES WITHOUT IT ARE THE ONES ASKING FOR
 * A BUYER. Measured in the findability audit of 2026-10-08: a garment page fetched as
 * Claude-User returned the 16-word "Loading" shell, not the 153-word copy Googlebot gets,
 * because `Claude-User` matches none of "bot", "crawler" or "spider" — and Cloudflare's logs
 * for 5-8 Oct show Claude-User reading 22 pages of the site. Perplexity-User's published
 * string (`…compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user`, read on
 * docs.perplexity.ai/guides/bots that day) has no "bot" either, and ChatGPT-User matched only
 * by luck: its string ends `+https://openai.com/bot` (developers.openai.com/api/docs/bots,
 * same day). Those three fetch a page because a person asked about it, so a miss costs a
 * citation at the moment it matters most.
 *
 * So every AI agent without "bot" in its name is listed by name below.
 * `apps/cms/src/viewerCrawlerAgents.test.ts` fails if a name is added to the website's
 * `AI_CRAWLER_UAS` (apps/cms/htmlLimitedBots.mjs) and this list does not match it.
 *
 * Matching an agent here is not the same as welcoming it. robots.txt still refuses the seven
 * training-only crawlers (eight until Google-Extended was let in on 2026-12-06, D54) on this host (`apps/viewer/public/robots.txt`); a crawler that
 * ignores that gets the same public sentence a person sees.
 */
export const CRAWLER = new RegExp(
  [
    // Almost every major crawler self-identifies with "bot": Googlebot, bingbot,
    // Twitterbot, LinkedInBot, Slackbot-LinkExpanding, Discordbot, TelegramBot,
    // Applebot (iMessage), redditbot, Pinterestbot, Applebot-Extended.
    'bot',
    'crawler',
    'spider',
    // The ones that do not.
    'facebookexternalhit',
    'facebookcatalog',
    'whatsapp',
    'skypeuripreview',
    'vkshare',
    'iframely',
    'embedly',
    'cardyb', // Bluesky
    'mastodon',
    'slack-imgproxy',
    'google-inspectiontool',
    // Added 2026-12-12: generic Google crawler and Bing link/page previewer omit "bot",
    // "crawler", and "spider" (`apps/cms/htmlLimitedBots.mjs` already names BingPreview
    // and notes GoogleOther). Keep `googleother` unhyphenated so `Google-Other` stays unmatched.
    'googleother',
    'bingpreview',
    'link preview',
    'linkpreview',
    // AI agents without "bot" in their name (2026-10-08, above). The fetchers a person
    // triggers by asking a question come first.
    'chatgpt-user',
    'claude-user',
    'claude-agent',
    'perplexity-user',
    'amzn-user',
    'mistralai-user',
    'meta-externalfetcher',
    'kagi-fetcher',
    // Added 2026-12-09. Google's agent that browses on a person's behalf. Its two published strings
    // (developers.google.com/crawling/docs/crawlers-fetchers/google-user-triggered-fetchers, "Last
    // updated 2026-11-27 UTC") both carry `compatible; Google-Agent;`, and it matched this list
    // before only because its help link reads `.../crawlers-fetchers/google-agent`: the word
    // "crawler" inside a URL. Google may change that link, and the name is the stable part.
    'google-agent',
    // Explicitly allowed for Gemini app grounding under owner decisions D54 and D56
    // (`apps/cms/htmlLimitedBots.mjs` exports it as `GOOGLE_EXTENDED`).
    'google-extended',
    // Indexers and the rest.
    'mistralai-index',
    'meta-webindexer',
    'meta-externalagent',
    'cohere-ai',
    'anthropic-ai',
  ].join('|'),
  'i',
)

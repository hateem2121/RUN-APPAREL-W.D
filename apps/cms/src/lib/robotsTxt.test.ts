import { askAboutGarmentPath } from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'
import {
  AI_CRAWLER_UAS,
  AI_TRAINING_TOKEN,
  GOOGLE_EXTENDED,
  TRAINING_ONLY_UAS,
} from '../../htmlLimitedBots.mjs'
import {
  ANSWERING_UAS,
  buildRobotsTxt,
  CONTENT_SIGNAL,
  CRAWL_SKIP,
  DISALLOW,
  RENDER_ALLOW,
} from './robotsTxt'
import { SITE_ORIGIN } from './seo'

/**
 * `/robots.txt` — audit FA-N-17, plus the owner's reuse policy of 2026-09-07.
 *
 * ⚠️ THE ASSERTIONS THAT MATTER ARE THE PER-GROUP ONES, AND THEY ARE THE ONES A
 * REASONABLE PERSON WOULD LEAVE OUT. Per RFC 9309 a group for a named user agent
 * REPLACES the `*` group for that agent rather than adding to it. So a tidy edit that
 * writes `User-agent: GPTBot` + `Allow: /` and stops there does two things at once: it
 * hands every AI crawler the admin panel and the REST API, and it drops the `ai-train=no`
 * signal for precisely the agents it was written for — while making the file read more
 * welcoming than before.
 *
 * The file is parsed into groups the way a crawler would, on blank lines, rather than
 * pattern-matched. An earlier version of the browser test split on every `User-agent:`
 * line, decided `User-agent: GPTBot` was a group with no rules in it, and failed against
 * a file that was correct.
 */

const text = buildRobotsTxt()

/** Records separated by a blank line; a run of consecutive user-agent lines is ONE group. */
const groups = text
  .split(/\n\s*\n/)
  .filter((block) => /^User-agent:/m.test(block))
  .map((block) => ({
    agents: [...block.matchAll(/^User-agent:\s*(.+)$/gm)].map((m) => m[1]?.trim() ?? ''),
    lines: block.split('\n').filter((line) => !line.startsWith('#')),
  }))

/*
 * The five groups, in the order the file writes them (D56, 2026-12-09). Allowed groups are the
 * first three (`*`, the answering crawlers, Google-Extended); the last two refuse everything.
 */
const WILDCARD = 0
const ANSWERING = 1
const GOOGLE = 2
const REFUSED = 3
const TOKEN = 4
const ALLOWED = [WILDCARD, ANSWERING, GOOGLE]

describe('the groups', () => {
  it('there are five: wildcard, answering, Google-Extended, training-only, the training token', () => {
    expect(groups).toHaveLength(5)
    expect(groups[WILDCARD]?.agents).toEqual(['*'])
    expect(groups[ANSWERING]?.agents).toEqual([...ANSWERING_UAS])
    expect(groups[GOOGLE]?.agents).toEqual([GOOGLE_EXTENDED])
    expect(groups[REFUSED]?.agents).toEqual([...TRAINING_ONLY_UAS])
    expect(groups[TOKEN]?.agents).toEqual([AI_TRAINING_TOKEN])
  })

  it.each(ALLOWED)('allowed group %i refuses the admin and the API', (index) => {
    const lines = groups[index]?.lines ?? []
    for (const path of DISALLOW) {
      expect(lines, `group ${index} does not disallow ${path}`).toContain(`Disallow: ${path}`)
    }
    expect(lines).toContain('Allow: /')
  })

  /*
   * ⚠️ THE ONE PATH UNDER /api/ A CRAWLER MUST BE ABLE TO READ. Every garment page fetches
   * its data from /api/public/viewer/, and a renderer obeys robots.txt for that fetch too.
   * Measured 2026-09-30 in Search Console's live test of /products/rxps/wine: the fetch was
   * listed "couldn't be loaded: robots.txt", the page fell into its did-not-load state, and
   * that state adds `noindex` — so Google refused all 205 garment pages. A crawler takes the
   * LONGEST matching rule, so the Allow has to be longer than `Disallow: /api/`, and it has
   * to be in every allowed group because a named group replaces the wildcard one.
   */
  it.each(ALLOWED)('allowed group %i lets a renderer read the garment data', (index) => {
    const lines = groups[index]?.lines ?? []
    for (const path of RENDER_ALLOW) {
      expect(lines, `group ${index} does not allow ${path}`).toContain(`Allow: ${path}`)
      const blocking = DISALLOW.filter((rule) => path.startsWith(rule))
      for (const rule of blocking) expect(path.length).toBeGreaterThan(rule.length)
    }
  })

  // The opening must stay this narrow: the rest of /api/ is the CMS's own REST API.
  it('opens only the viewer data, nothing else under /api/', () => {
    expect(RENDER_ALLOW).toEqual(['/api/public/viewer/'])
  })

  /*
   * ⚠️ NO `Allow:` IN THE REFUSED GROUP. Most crawlers resolve a conflict by longest
   * match, and `Allow: /` ties exactly with `Disallow: /` — so adding one "for
   * consistency" with the two groups above quietly re-opens the crawl, while the file
   * still reads as a refusal.
   */
  it.each([REFUSED, TOKEN])(
    'group %i refuses everything, with nothing that re-allows it',
    (index) => {
      const lines = groups[index]?.lines ?? []
      expect(lines).toContain('Disallow: /')
      expect(lines.some((line) => line.startsWith('Allow:'))).toBe(false)
    },
  )

  /*
   * An agent in two groups is a state where what a crawler does is anybody's guess, and
   * it is one careless copy-paste away. `ANSWERING_UAS` is derived by filtering rather
   * than typed out, so this asserts the derivation still holds.
   */
  it('no crawler appears in more than one group', () => {
    const named = groups.slice(1).flatMap((g) => g.agents)
    expect(new Set(named).size).toBe(named.length)
  })

  /*
   * The reuse policy has to be repeated per group for the same reason the disallows do.
   * Stated as its own test because the failure is invisible: the file still parses, still
   * allows everything it should, and simply stops expressing the owner's objection to the
   * only agents that objection is about.
   */
  it.each([0, 1, 2, 3, 4])('group %i carries the content signal', (index) => {
    expect(groups[index]?.lines).toContain(`Content-Signal: ${CONTENT_SIGNAL}`)
  })
})

/**
 * Whether a crawler may fetch `path` under one group's lines, the way RFC 9309 and Google
 * read them: the longest matching rule path wins, and on a tie the Allow wins. Plain prefixes
 * only; the first test below proves no rule here uses `*` or `$`, which keeps this reading
 * faithful to what a crawler does with the served file.
 */
function crawlable(lines: readonly string[], path: string): boolean {
  let best: { length: number; allow: boolean } | null = null
  for (const line of lines) {
    const match = /^(Allow|Disallow):\s*(\S+)$/.exec(line)
    const rule = match?.[2]
    if (!rule || !path.startsWith(rule)) continue
    const allow = match?.[1] === 'Allow'
    if (!best || rule.length > best.length || (rule.length === best.length && allow)) {
      best = { length: rule.length, allow }
    }
  }
  return best?.allow ?? true
}

describe('the contact page’s per-garment copies', () => {
  it('no rule uses a wildcard, so a prefix reading is the crawler’s reading', () => {
    const rules = groups.flatMap((g) => g.lines).filter((line) => /^(Allow|Disallow):/.test(line))
    expect(rules.length).toBeGreaterThan(0)
    for (const line of rules) expect(line).not.toMatch(/[*$]/)
  })

  /*
   * ⚠️ THE ADDRESS COMES FROM THE BUTTON ITSELF, NOT FROM THIS FILE. 29 Nov 2026: Googlebot
   * spent 68 of 1,623 visits in a week on these copies while 9 sitemap pages waited unvisited
   * (lib/robotsTxt.ts has the account). If "Ask about this garment" ever opens another
   * address, this fails, rather than the copies quietly becoming crawlable again.
   */
  it.each(ALLOWED)(
    'allowed group %i skips the copy each "Ask about this garment" opens',
    (index) => {
      const lines = groups[index]?.lines ?? []
      const [askAddress = ''] = askAboutGarmentPath('r-snp', 'olive').split('#') // a crawler never sends the #part
      expect(askAddress).toContain('?')
      expect(crawlable(lines, askAddress), askAddress).toBe(false)
      expect(crawlable(lines, '/ru/contact?garment=r-snp&colour=olive')).toBe(false)
      for (const path of CRAWL_SKIP) expect(lines).toContain(`Disallow: ${path}`)
    },
  )

  it.each(ALLOWED)('allowed group %i still opens the contact page and every real page', (index) => {
    const lines = groups[index]?.lines ?? []
    for (const path of [
      '/',
      '/contact',
      '/ru/contact',
      '/products/r-snp/olive',
      '/ru/products/r-snp/olive',
      '/guides/how-a-private-label-order-works',
      '/api/public/viewer/r-snp/olive',
    ]) {
      expect(crawlable(lines, path), `${path} became uncrawlable`).toBe(true)
    }
    for (const path of ['/admin', '/api/users']) expect(crawlable(lines, path), path).toBe(false)
  })
})

describe('the owner’s reuse policy', () => {
  /*
   * Owner decision 2026-09-07, asked as one question with the consequence of each answer
   * stated. `no` refuses, `yes` permits, and ABSENCE expresses no preference — so a
   * dropped `ai-train` is not a neutral edit, it withdraws a stated objection.
   */
  it('refuses training, and permits search and answering', () => {
    expect(CONTENT_SIGNAL).toContain('ai-train=no')
    expect(CONTENT_SIGNAL).toContain('search=yes')
    expect(CONTENT_SIGNAL).toContain('ai-input=yes')
  })

  it('names the policy so a reader can look it up', () => {
    expect(text).toContain('contentsignals.org')
  })

  /*
   * ⚠️ AND IT SAYS WHAT IT IS. Cloudflare's own documentation is explicit that this is a
   * preference and not a block, and the owner chose it on that basis. A file that implied
   * enforcement would be the one misleading thing here.
   */
  it('does not claim to be a block', () => {
    expect(text).toMatch(/not a technical block/i)
  })
})

describe('who is welcomed and who is refused', () => {
  /*
   * ⚠️ THE ASSERTION THAT PROTECTS THE BUSINESS. Every one of these reads in order to
   * ANSWER a buyer's question and cite the site for it. Moving any of them into the
   * refused group makes the company invisible to the engines people actually ask — and it
   * would look like tightening security rather than losing leads.
   */
  it.each([
    'OAI-SearchBot',
    'ChatGPT-User',
    'Claude-SearchBot',
    'Claude-User',
    'PerplexityBot',
    'meta-externalfetcher',
    'Meta-WebIndexer', // Meta AI's search index (2026-10-07): an answering crawler, never training-only
    'Amzn-SearchBot',
    'Amzn-User',
  ])('%s is WELCOME', (agent) => {
    expect(groups[ANSWERING]?.agents, `${agent} is not in the allowed group`).toContain(agent)
    expect(groups[REFUSED]?.agents, `${agent} has been moved to the refused group`).not.toContain(
      agent,
    )
  })

  it.each([...TRAINING_ONLY_UAS])('%s is refused', (agent) => {
    expect(groups[REFUSED]?.agents).toContain(agent)
  })

  /*
   * Owner decision 2026-09-11: both hosts refused eight. The last three joined the
   * original five after each operator's own documentation named them training crawlers
   * with a separate answering sibling (checked 2026-09-16; sources in htmlLimitedBots.mjs).
   * Seven since 2026-12-06 (D54): Google-Extended left, because Google's pages say it also
   * controls grounding in the Gemini app, not only training.
   */
  it('refuses exactly the seven crawlers the owner named, and the training token besides', () => {
    expect([...TRAINING_ONLY_UAS].sort()).toEqual(
      [
        'Amazonbot',
        'Applebot-Extended',
        'Bytespider',
        'CCBot',
        'ClaudeBot',
        'GPTBot',
        'meta-externalagent',
      ].sort(),
    )
  })

  /*
   * ⚠️ OWNER DECISIONS 2026-12-06 (D54) AND 2026-12-09 (D56): GOOGLE MAY USE THE SITE, THE GEMINI
   * APP INCLUDED, AND THE SITE REFUSES TRAINING WITH THE SHARED TOKEN. Google will read the token
   * without a Google-Extended group as a refusal of Google-Extended
   * (developers.google.com/search/blog/2026/10/ai-training-control, 2026-10-30), so
   * `Google-Extended` is named, in a group of its own that allows. A named group REPLACES `*` for
   * that agent, so the group must repeat every line of `*`: asserted as equality, not by
   * listing lines, so a rule added to `*` later cannot be missing here.
   */
  it('Google-Extended has its own group, which allows and repeats the wildcard group exactly', () => {
    const body = (index: number) =>
      (groups[index]?.lines ?? []).filter((l) => !/^User-agent:/.test(l))
    expect(groups[GOOGLE]?.agents).toEqual([GOOGLE_EXTENDED])
    expect(body(GOOGLE)).toEqual(body(WILDCARD))
    expect(body(GOOGLE)).toContain('Allow: /')
    expect(body(GOOGLE)).not.toContain('Disallow: /')
    expect(groups[REFUSED]?.agents.map((a) => a.toLowerCase())).not.toContain('google-extended')
    expect(groups[TOKEN]?.agents.map((a) => a.toLowerCase())).not.toContain('google-extended')
  })

  /*
   * ⚠️ THE SHARED TOKEN REFUSES TRAINING, AND NOTHING ELSE. Anthropic honours it since
   * 2026-10-30, Microsoft from 2027-02-01, Google aims to in 2027. It is a `User-agent` value that
   * no request carries, so it is its own group and not a member of the training-only list. And
   * there is NO grounding refusal: `ai-grounding` anywhere in a group would cut the site out of AI
   * answers (Bing's own page says there is no site-wide robots.txt grounding setting).
   */
  it('refuses training with the shared token, in its own group, and never names grounding', () => {
    expect(AI_TRAINING_TOKEN).toBe('__usage_ai-training')
    expect(groups[TOKEN]?.agents).toEqual([AI_TRAINING_TOKEN])
    expect(TRAINING_ONLY_UAS).not.toContain(AI_TRAINING_TOKEN)
    expect(AI_CRAWLER_UAS).not.toContain(AI_TRAINING_TOKEN)
    for (const group of groups) {
      for (const line of group.lines) expect(line, line).not.toMatch(/grounding/i)
    }
  })

  /*
   * The welcomed list is still exactly what `htmlLimitedBots.mjs` gives a blocking
   * metadata render to, minus the refused ones — a crawler we invite is a crawler we owe
   * a finished `<head>`.
   */
  it('the welcomed list is the metadata list minus the refused', () => {
    expect(groups[ANSWERING]?.agents).toEqual(
      AI_CRAWLER_UAS.filter((a) => !TRAINING_ONLY_UAS.includes(a)),
    )
  })
})

describe('the sitemaps', () => {
  // One host since the domain move (2026-09-28): the garments are listed in this sitemap.
  it('offers the one sitemap, on this host', () => {
    const sitemaps = [...text.matchAll(/^Sitemap:\s*(.+)$/gm)].map((m) => m[1]?.trim())
    expect(sitemaps).toEqual([`${SITE_ORIGIN}/sitemap.xml`])
  })

  it('hardcodes neither host', () => {
    // The origins come from lib/seo.ts, which reads the environment.
    expect(buildRobotsTxt()).toContain(SITE_ORIGIN)
  })
})

describe('LLM index discovery notes', () => {
  it('references /llms.txt and /llms-full.txt in comments without introducing non-standard directives', () => {
    expect(text).toContain(`# ${SITE_ORIGIN}/llms.txt`)
    expect(text).toContain(`# ${SITE_ORIGIN}/llms-full.txt`)
    const nonCommentLines = text
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith('#'))
    for (const line of nonCommentLines) {
      expect(line, `non-comment line references llms: ${line}`).not.toMatch(/llms/i)
    }
  })
})

describe('it is a text file', () => {
  it('contains no markup and ends with a newline', () => {
    expect(text).not.toMatch(/<\/[a-z]/i)
    expect(text.endsWith('\n')).toBe(true)
  })
})

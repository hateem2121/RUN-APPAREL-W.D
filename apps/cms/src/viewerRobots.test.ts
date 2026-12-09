import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { AI_TRAINING_TOKEN, GOOGLE_EXTENDED, TRAINING_ONLY_UAS } from '../htmlLimitedBots.mjs'
import { agentsOf, CONTENT_SIGNAL, lower, robotsTxtGroups } from './lib/robotsTxt'

/**
 * The viewer host's robots.txt is a static file (apps/viewer/public/robots.txt), while the
 * site builds its own from lib/robotsTxt.ts. The owner's rule is ONE policy on both hosts
 * (2026-09-11), so this reads the viewer's file and fails when the two drift. Audit L-09:
 * measured live 2026-09-16, the viewer refused nobody, carried no signal and did not point
 * at the site's sitemap.
 *
 * The parsing helpers (`robotsTxtGroups`/`agentsOf`/`lower`) moved into `lib/robotsTxt.ts`
 * (FI-07) so `scripts/public-security-probe.mjs` can check the LIVE file the same way
 * this test checks the repo's copy, without a second robots.txt parser.
 */
const text = readFileSync(
  fileURLToPath(new URL('../../viewer/public/robots.txt', import.meta.url)),
  'utf8',
)
const groups = robotsTxtGroups(text)
// The refused group is the one that refuses the seven crawlers; the token's group refuses too, so
// "the first group with `Disallow: /`" would pick whichever the file happens to write first.
const refused =
  groups.find(
    (lines) => lines.includes('Disallow: /') && !agentsOf(lines).includes(AI_TRAINING_TOKEN),
  ) ?? []
const token = groups.find((lines) => agentsOf(lines).includes(AI_TRAINING_TOKEN)) ?? []
const google = groups.find((lines) => agentsOf(lines).includes(GOOGLE_EXTENDED)) ?? []
const wildcard = groups.find((lines) => agentsOf(lines).includes('*')) ?? []
const withoutAgents = (lines: string[]) => lines.filter((line) => !line.startsWith('User-agent:'))

describe('the viewer host’s robots.txt matches the site’s policy (L-09, FI-06)', () => {
  it('parses four groups: everyone, Google-Extended, the refused seven, and the training token', () => {
    expect(groups).toHaveLength(4)
    expect(refused.length).toBeGreaterThan(0)
    expect(wildcard.length).toBeGreaterThan(0)
    expect(google.length).toBeGreaterThan(0)
    expect(token.length).toBeGreaterThan(0)
  })

  it('refuses exactly the site’s training-only crawlers', () => {
    expect(lower(agentsOf(refused))).toEqual(lower(TRAINING_ONLY_UAS))
  })

  it.each([
    ['the refused group', () => refused],
    ['the training token group', () => token],
  ])('has no Allow line in %s, which would tie with Disallow: /', (_name, lines) => {
    expect(lines().some((line) => line.startsWith('Allow:'))).toBe(false)
  })

  it('lets everyone else crawl everything', () => {
    expect(wildcard).toContain('Allow: /')
    expect(wildcard.some((line) => line.startsWith('Disallow:'))).toBe(false)
  })

  it('states the same reuse policy in every group', () => {
    for (const lines of groups) expect(lines).toContain(`Content-Signal: ${CONTENT_SIGNAL}`)
  })

  it.each([
    'facebookexternalhit',
    'Twitterbot',
    'LinkedInBot',
    'Slackbot',
    'Googlebot',
    'Applebot',
    'OAI-SearchBot',
    'Claude-SearchBot',
    'Claude-User',
    'PerplexityBot',
    'meta-externalfetcher',
    'Meta-WebIndexer',
    'Amzn-SearchBot',
    'Amzn-User',
  ])('never refuses %s (link previews and answer engines)', (agent) => {
    expect(lower(agentsOf(refused))).not.toContain(agent.toLowerCase())
  })

  /*
   * Owner decisions 2026-12-06 (D54) and 2026-12-09 (D56): Google-Extended is allowed on both hosts,
   * and NAMED, because Google will read the shared training token as a refusal of Google-Extended
   * when it is not named (developers.google.com/search/blog/2026/10/ai-training-control). A named
   * group replaces `*`, so its lines must equal the wildcard group's.
   */
  it('names Google-Extended in one group, which allows and repeats the wildcard group exactly', () => {
    expect(agentsOf(google)).toEqual([GOOGLE_EXTENDED])
    expect(withoutAgents(google)).toEqual(withoutAgents(wildcard))
    expect(google).toContain('Allow: /')
    expect(google).not.toContain('Disallow: /')
    expect(lower(agentsOf(refused))).not.toContain('google-extended')
  })

  it('refuses AI training with the shared token, in its own group', () => {
    expect(agentsOf(token)).toEqual([AI_TRAINING_TOKEN])
    expect(token).toContain('Disallow: /')
    expect(lower(TRAINING_ONLY_UAS)).not.toContain(AI_TRAINING_TOKEN)
  })

  // There is no site-wide grounding setting in robots.txt, and a refusal would cut AI citations.
  it('names no grounding refusal anywhere', () => {
    for (const lines of groups)
      for (const line of lines) expect(line, line).not.toMatch(/grounding/i)
  })

  it('names its old sitemap, for the move, and the site that replaced it', () => {
    const sitemaps = text.split('\n').filter((line) => line.startsWith('Sitemap:'))
    expect(sitemaps).toContain('Sitemap: https://viewer.wear-run.help/sitemap.xml')
    expect(sitemaps).toContain('Sitemap: https://wear-run.com/sitemap.xml')
  })
})

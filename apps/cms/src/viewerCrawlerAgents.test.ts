import { describe, expect, it } from 'vitest'
import { CRAWLER } from '../../viewer/worker/crawlerAgents'
import { AI_CRAWLER_UAS, GOOGLE_EXTENDED } from '../htmlLimitedBots.mjs'

/**
 * Every AI agent the website names must also get the garment pages' robot copy.
 *
 * Two lists, two Workers: the website's `AI_CRAWLER_UAS` (robots.txt and Next's complete-head
 * switch read it) and the garment Worker's `CRAWLER` (apps/viewer/worker/crawlerAgents.ts),
 * which decides who gets the 153-word copy instead of the 16-word "Loading" shell. They had
 * drifted: measured 2026-10-08, Claude-User and Perplexity-User were on the first and matched
 * nothing in the second. The Worker cannot import from this app (lint), so this test is the
 * tie, the same shape as `viewerRobots.test.ts`.
 *
 * Each agent is tested by its bare token, so a name is never carried by a "bot" that happens
 * to sit elsewhere in its full string.
 */
describe('the garment pages recognise every AI agent the website names', () => {
  it.each([...AI_CRAWLER_UAS, GOOGLE_EXTENDED, 'Claude-Agent'])('%s', (agent) => {
    expect(CRAWLER.test(agent)).toBe(true)
  })
})

/**
 * Google-Agent (2026-12-09): Google's agent that browses for a person. The two strings below are
 * its published user agents, copied from
 * developers.google.com/crawling/docs/crawlers-fetchers/google-user-triggered-fetchers ("Last
 * updated 2026-11-27 UTC"). `Chrome/W.X.Y.Z` is Google's own placeholder for the version.
 *
 * ⚠️ BEFORE THIS, BOTH STRINGS MATCHED, BUT ONLY BY ACCIDENT: the help link at their end reads
 * `/crawlers-fetchers/google-agent`, and the list has "crawler" in it. A test that feeds the
 * full string passes either way, so each case is also tried with that word taken out of the
 * link. The last case is the control: with the name changed as well, the same string must NOT
 * match, which proves the cases above are reading `google-agent` and not something else in the string.
 */
describe('Google-Agent, by its two published user agents', () => {
  const MOBILE =
    'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/W.X.Y.Z Mobile Safari/537.36 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)'
  const DESKTOP =
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko; compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent) Chrome/W.X.Y.Z Safari/537.36'
  // The link as Google writes it, and the same link with no "crawler" in it.
  const withoutCrawlerInLink = (ua: string) => ua.replace('crawlers-fetchers', 'fetchers-x')

  // Without this, deleting the name from the website's list would also drop it from the loop above.
  it('is named in the website’s list, so the loop above holds the garment pages to it', () => {
    expect(AI_CRAWLER_UAS).toContain('Google-Agent')
  })

  it.each([
    ['mobile', MOBILE],
    ['desktop', DESKTOP],
  ])('the %s agent matches, with its link as published', (_name, ua) => {
    expect(CRAWLER.test(ua)).toBe(true)
  })

  it.each([
    ['mobile', MOBILE],
    ['desktop', DESKTOP],
  ])('the %s agent matches without the word "crawler" in its link', (_name, ua) => {
    const changed = withoutCrawlerInLink(ua)
    expect(changed).not.toMatch(/crawler/i)
    expect(CRAWLER.test(changed)).toBe(true)
  })

  it.each([
    ['mobile', MOBILE],
    ['desktop', DESKTOP],
  ])('control: the same %s string under another name does NOT match', (_name, ua) => {
    // Every spelling of the name, the token AND the end of the link, or the link would still carry it.
    const renamed = withoutCrawlerInLink(ua).replace(/google-agent/gi, 'Google-Other')
    expect(renamed).not.toMatch(/google-agent/i)
    expect(CRAWLER.test(renamed)).toBe(false)
  })
})

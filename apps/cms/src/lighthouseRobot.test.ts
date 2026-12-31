import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { userAgents as lighthouseUserAgents } from 'lighthouse/core/config/constants.js'
import { DEFAULT_PRODUCT } from '../../../scripts/live-products.mjs'
import { CRAWLER } from '../../viewer/worker/crawlerAgents'
import {
  CATEGORIES,
  classifyRun,
  describeExit,
  documentStatus,
  EXPECTED_BELOW_ONE,
  EXTRA_DISABLED_FEATURES,
  evaluate,
  exact,
  FORM_FACTORS,
  launcherDisabledFeatures,
  judgePage,
  LIGHTHOUSE_SPAWN_OPTIONS,
  MAX_NOT_JUDGED,
  LIGHTHOUSE_TIMEOUT_MS,
  LIGHTHOUSE_VERSION,
  LOCAL_NOT_MEASURED,
  lighthouseArgs,
  measuringMachine,
  median,
  PAGES,
  PERFORMANCE_FLOORS,
  paintStall,
  parseArgs,
  plannedRuns,
  WARM_UP_RUNS,
  type Run,
  ROBOT_UA_MARK,
  readReport,
  readRun,
  robotUserAgent,
  stderrTail,
} from '../../../scripts/lighthouse-robot.mjs'

/**
 * The Lighthouse robot's judgement, without running Lighthouse.
 *
 * ⚠️ THE FIXTURES COPY TWO REAL REPORTS, because the failure this robot most needs to avoid
 * can only be shown with a real one. Measured 2026-09-16 on Lighthouse 13.4.1 against
 * wear-run.help: the healthy home page (status 200; below one: performance audits and
 * `seo/is-crawlable`) and a page answering 404 — which carried NO `runtimeError` and was
 * scored like any page, with `seo/http-status-code`, `seo/meta-description` and
 * `best-practices/errors-in-console` failing. A Cloudflare challenge is a 403 page of the
 * same kind, so a robot that trusted `runtimeError` would grade Cloudflare as the site.
 *
 * ⚠️ Nothing counts `scripts/` in coverage (see contrastRules.test.ts), so every rule is
 * shown catching its fault AND passing clean input.
 */

type Shape = {
  status?: number
  version?: string
  formFactor?: string
  scores?: Partial<Record<string, number | null>>
  below?: string[]
  url?: string
}

/** A report in the shape the pinned Lighthouse writes, cut to the fields the robot reads. */
const lhr = ({
  status = 200,
  version = '13.9.1',
  formFactor = 'mobile',
  scores = {},
  below = [],
  url = 'https://wear-run.help/',
}: Shape) => ({
  lighthouseVersion: version,
  configSettings: { formFactor },
  mainDocumentUrl: url,
  finalDisplayedUrl: url,
  categories: Object.fromEntries(
    CATEGORIES.map((category) => [
      category,
      {
        score: category in scores ? scores[category] : 1,
        auditRefs: below
          .filter((id) => id.startsWith(`${category}/`))
          .map((id) => ({ id: id.slice(category.length + 1), weight: 1 })),
      },
    ]),
  ),
  audits: {
    ...Object.fromEntries(below.map((id) => [id.slice(id.indexOf('/') + 1), { score: 0 }])),
    'network-requests': {
      details: { items: [{ url, resourceType: 'Document', statusCode: status }] },
    },
    'http-status-code': status >= 400 ? { score: 0, displayValue: String(status) } : { score: 1 },
  },
})

/**
 * The home page as measured 2026-09-16, minus `seo/is-crawlable`: that one failed only while
 * the launch switch kept the site out of search, and the switch flipped on 2026-09-25.
 */
const HOME_BELOW = [
  'performance/first-contentful-paint',
  'performance/largest-contentful-paint',
  'performance/speed-index',
]
const HOME_SCORES = { performance: 0.85, seo: 0.69 }
/** What the real 404 report had failing, beyond `is-crawlable`. */
const ERROR_PAGE_BELOW = [
  'performance/largest-contentful-paint',
  'best-practices/errors-in-console',
  'seo/is-crawlable',
  'seo/meta-description',
  'seo/http-status-code',
]

const runs = (count: number, shape: Shape): Run[] =>
  Array.from({ length: count }, () => readRun(lhr(shape)))

describe('median', () => {
  it('takes the middle value, or the mean of the middle two', () => {
    expect(median([0.91, 0.69, 0.86, 0.82, 0.96])).toBe(0.86)
    expect(median([0.2, 0.4, 0.6, 0.8])).toBeCloseTo(0.5, 10)
  })

  it('ignores what is not a number, and has no answer for nothing', () => {
    expect(median([null, 0.5, undefined, Number.NaN, 0.7, 0.9])).toBe(0.7)
    expect(median([])).toBeNull()
    expect(median([null, null])).toBeNull()
  })
})

describe('documentStatus — the guard Lighthouse does not provide', () => {
  it('reads the main document status from network-requests, as in the real 404 report', () => {
    expect(documentStatus(lhr({ status: 404 }))).toBe(404)
    expect(documentStatus(lhr({ status: 200 }))).toBe(200)
  })

  it('falls back to the http-status-code audit when there is no network record', () => {
    expect(
      documentStatus({ audits: { 'http-status-code': { score: 0, displayValue: '403' } } }),
    ).toBe(403)
    expect(documentStatus({ audits: { 'http-status-code': { score: 1 } } })).toBe(200)
  })

  it('never assumes a 200 when the report is silent — negative control', () => {
    expect(documentStatus({ audits: {} })).toBeNull()
    expect(documentStatus({})).toBeNull()
  })
})

describe('readRun', () => {
  it('collects weighted audits below 1, and the scores', () => {
    const run = readRun(lhr({ scores: HOME_SCORES, below: HOME_BELOW }))
    expect(run).toMatchObject({
      missing: false,
      version: '13.9.1',
      status: 200,
      formFactor: 'mobile',
    })
    if (run.missing) throw new Error('unreachable')
    expect(run.belowOne).toEqual(HOME_BELOW)
    expect(run.scores.seo).toBe(0.69)
  })

  it('ignores zero-weight and not-applicable audits, which cannot move a score', () => {
    const report = lhr({})
    const seo = report.categories.seo
    if (!seo) throw new Error('the fixture always builds an seo category')
    seo.auditRefs.push({ id: 'informative', weight: 0 })
    seo.auditRefs.push({ id: 'not-applicable', weight: 1 })
    Object.assign(report.audits, { informative: { score: 0 }, 'not-applicable': { score: null } })
    const run = readRun(report)
    if (run.missing) throw new Error('unreachable')
    expect(run.belowOne).toEqual([])
  })

  it('reports a missing report as missing', () => {
    expect(readRun(null)).toEqual({ missing: true, reason: 'no report was written' })
  })
})

describe('classifyRun', () => {
  it('sets a Bot Fight Mode 403 aside instead of judging it', () => {
    expect(classifyRun(readRun(lhr({ status: 403 }))).kind).toBe('inconclusive')
    expect(classifyRun(readRun(lhr({ status: 429 }))).kind).toBe('inconclusive')
  })

  it('calls any other error status a broken page — negative control for the set-aside', () => {
    expect(classifyRun(readRun(lhr({ status: 404 }))).kind).toBe('broken')
    expect(classifyRun(readRun(lhr({ status: 500 }))).kind).toBe('broken')
    expect(classifyRun(readRun(lhr({ status: 200 }))).kind).toBe('valid')
  })

  it('sets aside a page Lighthouse could not load at all', () => {
    const report = { ...lhr({}), runtimeError: { code: 'NO_FCP', message: 'no paint' } }
    expect(classifyRun(readRun(report))).toMatchObject({ kind: 'inconclusive' })
  })

  it('refuses a report from another Lighthouse', () => {
    expect(classifyRun(readRun(lhr({ version: '12.6.1' }))).kind).toBe('wrong-version')
    expect(LIGHTHOUSE_VERSION).toBe('13.9.1')
  })
})

describe('judgePage', () => {
  it('passes the healthy home page as measured', () => {
    const verdict = judgePage({
      page: 'home',
      formFactor: 'mobile',
      machine: 'local',
      runs: runs(5, { scores: HOME_SCORES, below: HOME_BELOW }),
    })
    expect(verdict.failures).toEqual([])
    expect(verdict.inconclusive).toEqual([])
  })

  it('does NOT report the error-page signature when Cloudflare answered 403', () => {
    // The whole reason documentStatus exists: these five runs look like a regression.
    const verdict = judgePage({
      page: 'home',
      formFactor: 'mobile',
      machine: 'local',
      runs: runs(5, {
        status: 403,
        scores: { seo: 0.45, 'best-practices': 0.96 },
        below: ERROR_PAGE_BELOW,
      }),
    })
    expect(verdict.failures).toEqual([])
    expect(verdict.inconclusive.join()).toMatch(/not judged/)
  })

  it('fails the same signature when the page itself answered 404 — negative control', () => {
    const verdict = judgePage({
      page: 'home',
      formFactor: 'mobile',
      machine: 'local',
      runs: runs(5, { status: 404, below: ERROR_PAGE_BELOW }),
    })
    expect(verdict.failures.join()).toMatch(/HTTP 404 in 5 of 5 runs/)
  })

  it('names a new failing audit that appears in most runs', () => {
    const broken = runs(3, {
      scores: HOME_SCORES,
      below: [...HOME_BELOW, 'accessibility/color-contrast'],
    })
    const verdict = judgePage({
      page: 'home',
      formFactor: 'mobile',
      machine: 'local',
      runs: [...broken, ...runs(2, { scores: HOME_SCORES, below: HOME_BELOW })],
    })
    expect(verdict.failures).toEqual([
      'home.mobile: accessibility/color-contrast fails in 3 of 5 valid runs.',
    ])
  })

  it('reports a one-run flake as occasional, not as a failure', () => {
    // inspector-issues failed in 1 of 5 products phone runs on 2026-09-15.
    const verdict = judgePage({
      page: 'products',
      formFactor: 'mobile',
      machine: 'local',
      runs: [
        readRun(
          lhr({ scores: HOME_SCORES, below: [...HOME_BELOW, 'best-practices/inspector-issues'] }),
        ),
        ...runs(4, { scores: HOME_SCORES, below: HOME_BELOW }),
      ],
    })
    expect(verdict.failures).toEqual([])
    expect(verdict.advisories.join()).toMatch(/inspector-issues failed in 1 of 5 runs/)
  })

  it('fails when an expected failure stops failing, so the exemption cannot hide a return', () => {
    // The pre-launch exemption, passed explicitly: the real list is empty since 2026-09-25.
    const verdict = judgePage({
      page: 'home',
      formFactor: 'mobile',
      machine: 'local',
      expectedBelowOne: ['seo/is-crawlable'],
      runs: runs(5, { scores: { performance: 0.85 }, below: HOME_BELOW }),
    })
    expect(verdict.failures.join()).toMatch(/seo\/is-crawlable was expected to fail and now passes/)
  })

  it('fails a noindex that comes back after launch (L-21)', () => {
    expect(EXPECTED_BELOW_ONE).toEqual({})
    const verdict = judgePage({
      page: 'home',
      formFactor: 'mobile',
      machine: 'local',
      runs: runs(5, { scores: HOME_SCORES, below: [...HOME_BELOW, 'seo/is-crawlable'] }),
    })
    expect(verdict.failures).toEqual(['home.mobile: seo/is-crawlable fails in 5 of 5 valid runs.'])
  })

  it('fails a performance median below the floor, and passes one above it', () => {
    const at = (performance: number) =>
      judgePage({
        page: 'products',
        formFactor: 'mobile',
        machine: 'local',
        runs: runs(5, { scores: { ...HOME_SCORES, performance }, below: HOME_BELOW }),
      }).failures
    expect(at(0.5).join()).toMatch(/performance median 0\.500 is below the local floor of 0\.55/)
    expect(at(0.56)).toEqual([])
  })

  it('does not judge a page with too few valid runs', () => {
    const verdict = judgePage({
      page: 'home',
      formFactor: 'mobile',
      machine: 'local',
      runs: [
        ...runs(2, { scores: HOME_SCORES, below: HOME_BELOW }),
        readRun(null),
        readRun(null),
        readRun(null),
      ],
    })
    expect(verdict.failures).toEqual([])
    expect(verdict.inconclusive.join()).toMatch(/2 valid run\(s\), 3 needed/)
  })

  it('fails agentic browsing on the viewer, where nothing is expected to fail', () => {
    const verdict = judgePage({
      page: 'viewer-rxps-wine',
      formFactor: 'mobile',
      machine: 'local',
      runs: runs(5, {
        scores: { performance: 0.56, 'agentic-browsing': 0.67 },
        below: ['agentic-browsing/llms-txt'],
      }),
    })
    expect(verdict.failures).toEqual([
      'viewer-rxps-wine.mobile: agentic-browsing/llms-txt fails in 5 of 5 valid runs.',
    ])
  })

  it('fails a page with no recorded floor instead of borrowing one', () => {
    const verdict = judgePage({
      page: 'viewer-some-other-garment',
      formFactor: 'mobile',
      machine: 'local',
      runs: runs(5, { scores: { performance: 0.9 } }),
    })
    expect(verdict.failures.join()).toMatch(/no performance floor is recorded/)
  })
})

describe('CSP issues — judged like any other audit', () => {
  /** A run carrying the real `inspector-issues` shape: issue types, each with sub-items. */
  const withInspector = (types: string[]) => {
    const report = lhr({
      scores: { ...HOME_SCORES, 'best-practices': 0.96 },
      below: [...HOME_BELOW, 'best-practices/inspector-issues'],
    })
    Object.assign(report.audits, {
      'inspector-issues': {
        score: 0,
        details: {
          items: types.map((issueType) => ({
            issueType,
            subItems: { items: [{ url: 'https://wear-run.help/_next/static/chunks/a.js' }] },
          })),
        },
      },
    })
    return readRun(report)
  }
  const contactDesktop = (types: string[]) =>
    judgePage({
      page: 'contact',
      formFactor: 'desktop',
      machine: 'local',
      runs: Array.from({ length: 5 }, () => withInspector(types)),
    }).failures

  // The 2026-09-16 live pattern, which an exemption briefly sheltered. The report keeps only
  // each issue's URL, so the same shape is also what a REAL enforced block looks like.
  it('fails CSP-only inspector issues in most runs', () => {
    expect(contactDesktop(['Content security policy'])).toEqual([
      'contact.desktop: best-practices/inspector-issues fails in 5 of 5 valid runs.',
    ])
  })

  it('fails every other issue type the same way (positive control)', () => {
    expect(contactDesktop(['Mixed content'])).toEqual([
      'contact.desktop: best-practices/inspector-issues fails in 5 of 5 valid runs.',
    ])
  })

  it('records a CSP-only run under the plain audit id, with no triage suffix', () => {
    const run = withInspector(['Content security policy'])
    expect(run.missing).toBe(false)
    if (run.missing) return
    expect(run.belowOne).toContain('best-practices/inspector-issues')
    expect(run.belowOne.filter((id) => id.includes('['))).toEqual([])
  })
})

describe('evaluate', () => {
  it('is ok when nothing fails, even with a page not judged', () => {
    const verdict = evaluate([
      {
        page: 'home',
        formFactor: 'mobile',
        machine: 'local',
        runs: runs(5, { scores: HOME_SCORES, below: HOME_BELOW }),
      },
      { page: 'contact', formFactor: 'mobile', machine: 'local', runs: runs(5, { status: 403 }) },
    ])
    expect(verdict.ok).toBe(true)
    expect(verdict.lines).toHaveLength(2)
  })

  it('is not ok when any page fails', () => {
    const verdict = evaluate([
      { page: 'home', formFactor: 'mobile', machine: 'local', runs: runs(5, { status: 404 }) },
    ])
    expect(verdict.ok).toBe(false)
  })
})

describe('the page list and its floors cannot drift apart', () => {
  it('takes the viewer page from DEFAULT_PRODUCT, never a typed slug', () => {
    const viewer = PAGES.find((page) => page.name.startsWith('viewer-'))
    expect(viewer?.url).toBe(
      `https://wear-run.com/products/${DEFAULT_PRODUCT.slug}/${DEFAULT_PRODUCT.colourway}`,
    )
  })

  it('has a floor for every page on every form factor', () => {
    const keys = PAGES.flatMap((page) => FORM_FACTORS.map((factor) => `${page.name}.${factor}`))
    for (const machine of ['local', 'github-runner'] as const) {
      const missing = keys.filter((key) => !(key in PERFORMANCE_FLOORS[machine]))
      // The Mac may lack only the pairs LOCAL_NOT_MEASURED names, each with its reason; the
      // runner may lack none.
      expect(missing).toEqual(machine === 'local' ? Object.keys(LOCAL_NOT_MEASURED) : [])
      for (const value of Object.values(PERFORMANCE_FLOORS[machine])) {
        expect(typeof value).toBe('number')
        expect(value).toBeGreaterThanOrEqual(0)
        expect(value).toBeLessThanOrEqual(1)
      }
    }
  })

  it('pins the same Lighthouse that the root package.json installs', () => {
    // `npx lighthouse@x` would fetch at run time, past the lockfile, the release cooldown and
    // Socket. The robot runs the installed binary, so the two versions must never differ.
    const pkg = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'))
    expect(pkg.devDependencies?.lighthouse).toBe(LIGHTHOUSE_VERSION)
  })

  it('a Mac gap is a real gap with a reason, on a page that exists, and nothing more', () => {
    const keys = new Set(PAGES.flatMap((page) => FORM_FACTORS.map((f) => `${page.name}.${f}`)))
    for (const [key, reason] of Object.entries(LOCAL_NOT_MEASURED)) {
      expect(keys.has(key), `${key} is not a page/device pair`).toBe(true)
      expect(key in PERFORMANCE_FLOORS.local, `${key} has a Mac floor: delete its gap`).toBe(false)
      expect(key in PERFORMANCE_FLOORS['github-runner']).toBe(true)
      expect(String(reason).length).toBeGreaterThan(10)
    }
  })

  it('NEGATIVE CONTROL: a Mac run judges an unmeasured guide as missing its floor', () => {
    const { failures } = judgePage({
      page: 'guide-soccer-balls',
      formFactor: 'mobile',
      machine: 'local',
      runs: runs(5, { scores: { performance: 1 } }),
    })
    expect(failures.join()).toMatch(/no performance floor is recorded/)
  })

  it('only exempts pages that exist', () => {
    const names = new Set(PAGES.map((page) => page.name))
    expect(Object.keys(EXPECTED_BELOW_ONE).filter((name) => !names.has(name))).toEqual([])
  })
})

describe('each measuring machine has its own floors', () => {
  it('a GitHub runner is recognised by the variable every runner sets', () => {
    expect(measuringMachine({ GITHUB_ACTIONS: 'true' })).toBe('github-runner')
    expect(measuringMachine({})).toBe('local')
    expect(measuringMachine({ GITHUB_ACTIONS: 'false' })).toBe('local')
  })

  it('judges a page against the floors it is given, not a global', () => {
    const at = (floor: number) =>
      judgePage({
        page: 'products',
        formFactor: 'mobile',
        machine: 'github-runner',
        floors: { 'products.mobile': floor },
        runs: runs(5, { scores: { ...HOME_SCORES, performance: 0.6 }, below: HOME_BELOW }),
      }).failures
    expect(at(0.5)).toEqual([])
    expect(at(0.7).join()).toMatch(
      /performance median 0\.600 is below the github-runner floor of 0\.7/,
    )
  })

  // The 2026-10-24 re-baseline (lighthouse-robot.mjs, "RE-TAKEN 2026-10-24"): the worst job
  // median of the 30 normal jobs of 2026-10-18..24 on ubuntu-26.04, read with
  // scripts/lighthouse-baseline.mjs. It replaced the 2026-09-25 baseline (worst medians home
  // 0.88 / 0.99, products 0.88 / 0.99, contact 0.94 / 0.99, viewer 0.42 / 0.58), taken on the
  // runner image GitHub retired on 2026-09-29, whose floors failed 15 of those 30 jobs.
  const WORST_MEDIAN_2026_10_24 = {
    'home.mobile': 0.86,
    'home.desktop': 0.96,
    'products.mobile': 0.77,
    'products.desktop': 0.96,
    'contact.mobile': 0.86,
    'contact.desktop': 0.98,
    'viewer-rxps-wine.mobile': 0.38,
    'viewer-rxps-wine.desktop': 0.46,
    // Added 2026-11-26 from six dispatches on site/robot-guide-page (lighthouse-robot.mjs,
    // "GUIDE PAGE ADDED 2026-11-26"): phone medians 0.93/0.97/0.93/0.92/0.97/0.98, computer 1.
    'guide-soccer-balls.mobile': 0.92,
    'guide-soccer-balls.desktop': 1,
    // Added 2026-12-12 from live Lighthouse 13.6.0 measurement (5 runs each, Linux cpu ~1120):
    // ru-home 0.86 / 0.83, ru-guide-soccer-balls 0.88 / 1. Re-take from 6 GitHub runner dispatches.
    'ru-home.mobile': 0.86,
    'ru-home.desktop': 0.83,
    'ru-guide-soccer-balls.mobile': 0.88,
    'ru-guide-soccer-balls.desktop': 1,
  }

  it('each runner floor is its baseline worst median minus the recorded margin, no more, no less', () => {
    // The owner's rule (2026-09-26, re-applied 2026-10-24): 0.03 under on a phone, 0.01 on a
    // computer. Pinning equality stops a floor drifting either way without a new baseline —
    // loosening one number to get a green run is exactly what this header forbids.
    const floors = PERFORMANCE_FLOORS['github-runner'] as Record<string, number>
    expect(Object.keys(floors).sort()).toEqual(Object.keys(WORST_MEDIAN_2026_10_24).sort())
    for (const [key, worst] of Object.entries(WORST_MEDIAN_2026_10_24)) {
      const margin = key.endsWith('.mobile') ? 0.03 : 0.01
      expect(floors[key], `${key} is not its baseline minus ${margin}`).toBeCloseTo(
        worst - margin,
        10,
      )
    }
  })

  it('NEGATIVE CONTROL: that rule check sees a floor moved by one hundredth either way', () => {
    const floors = PERFORMANCE_FLOORS['github-runner'] as Record<string, number>
    const moved = (targetKey: string, delta: number) =>
      Object.entries(WORST_MEDIAN_2026_10_24).some(([key, worst]) => {
        const value = key === targetKey ? (floors[key] as number) + delta : floors[key]
        const margin = key.endsWith('.mobile') ? 0.03 : 0.01
        return Math.abs((value as number) - (worst - margin)) > 1e-9
      })
    expect(moved('contact.mobile', 0)).toBe(false)
    expect(moved('contact.mobile', -0.01)).toBe(true)
    expect(moved('contact.mobile', 0.01)).toBe(true)
    expect(moved('ru-home.mobile', 0)).toBe(false)
    expect(moved('ru-home.mobile', -0.01)).toBe(true)
    expect(moved('ru-home.mobile', 0.01)).toBe(true)
  })

  it('catches a phone home page slowing to 0.82, which the 2026-09-17 floor let through', () => {
    const verdict = judgePage({
      page: 'home',
      formFactor: 'mobile',
      machine: 'github-runner',
      runs: runs(5, { scores: { ...HOME_SCORES, performance: 0.82 }, below: HOME_BELOW }),
    })
    expect(verdict.failures.join()).toMatch(
      /performance median 0\.820 is below the github-runner floor of 0\.83/,
    )
  })

  it('prints every run and the median slowest round-trip, so a failure explains itself', () => {
    const scored = [0.61, 0.58, 0.55, 0.9, 0.82].map((performance, index) => ({
      ...readRun(lhr({ scores: { ...HOME_SCORES, performance }, below: HOME_BELOW })),
      rttMs: [596, 518, 126, 280, 375][index],
    })) as Run[]
    const { line } = judgePage({
      page: 'products',
      formFactor: 'mobile',
      machine: 'local',
      runs: scored,
    })
    expect(line).toContain('perf runs 0.61/0.58/0.55/0.9/0.82')
    expect(line).toContain('rtt 375ms')
  })

  it('reads the round-trip time from the report, and says so when it is absent', () => {
    const report = lhr({ scores: HOME_SCORES, below: HOME_BELOW })
    expect((readRun(report) as { rttMs: number | null }).rttMs).toBeNull()
    Object.assign(report.audits, { 'network-rtt': { score: null, numericValue: 212.4 } })
    expect((readRun(report) as { rttMs: number | null }).rttMs).toBe(212.4)
  })
})

/**
 * Reading one saved report file. Pinned before 2026-10-01's change from "check it exists,
 * then read it" to one read that handles a missing file: GitHub's code scan flags the
 * check-then-read as a race (js/file-system-race). These cases held before and after.
 */
describe('readReport', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lighthouse-report-'))

  it('treats a missing report as "no report was written"', () => {
    expect(readReport(join(dir, 'never-written.json'))).toEqual(readRun(null))
  })

  it('treats an empty report the same way', () => {
    const file = join(dir, 'empty.json')
    writeFileSync(file, '')
    expect(readReport(file)).toEqual(readRun(null))
  })

  it('says so when the report is not valid JSON', () => {
    const file = join(dir, 'broken.json')
    writeFileSync(file, '{ not json')
    expect(readReport(file)).toEqual({ missing: true, reason: 'the report was not valid JSON' })
  })

  it('reads a real report', () => {
    const file = join(dir, 'real.json')
    const lhr = { categories: { performance: { score: 0.9, auditRefs: [] } }, audits: {} }
    writeFileSync(file, JSON.stringify(lhr))
    expect(readReport(file)).toEqual(readRun(lhr))
  })
})

/**
 * Issue #5's digest of 2026-10-12: 317 of its rows ("render-scale-degraded R-XPS, 2 browsers")
 * and both rxps/wine "viewer-load-failed" rows of 6 Oct came from THIS robot. Lighthouse 13 sends
 * a plain phone or Mac label (`core/config/constants.js`), so the events intake took its visits
 * for a buyer's. The robot now adds our own tag, which the intake already drops.
 */
describe('the robot names itself on the live site', () => {
  it.each(['mobile', 'desktop'] as const)(
    'a %s run sends Lighthouse’s own label plus our tag',
    (formFactor) => {
      const ua = robotUserAgent(formFactor)
      // Lighthouse's label first, unchanged: the page sees the same device it always measured.
      expect(ua.startsWith(lighthouseUserAgents[formFactor])).toBe(true)
      expect(ua.endsWith(` ${ROBOT_UA_MARK}`)).toBe(true)
      expect(ROBOT_UA_MARK.startsWith('run-apparel-')).toBe(true)

      const args = lighthouseArgs('https://wear-run.com/', formFactor, '/tmp/x.json')
      expect(args).toContain(`--emulatedUserAgent=${ua}`)
      expect(args.includes('--preset=desktop')).toBe(formFactor === 'desktop')
    },
  )

  /*
   * The viewer Worker serves crawlers a different, server-drawn copy (apps/viewer/worker/
   * crawlerAgents.ts). A tag it matched would make the robot measure a page no buyer sees.
   */
  it('is not mistaken for a search crawler by the garment pages', () => {
    for (const formFactor of ['mobile', 'desktop'] as const) {
      expect(CRAWLER.test(robotUserAgent(formFactor))).toBe(false)
    }
  })
})

/**
 * F-04 (investigation of 2026-10-18): 147 Lighthouse runs exited 1 across 82 of 143 jobs, every one
 * set aside as NO_NAVSTART, and none could be explained — the robot printed only the exit code and
 * kept no report. A run must now say why it failed, and a hung Chrome must not eat the job.
 */
describe('a run explains itself', () => {
  /** A report carrying the fields a real Lighthouse 13.5.0 report has for these numbers. */
  const timed = (
    observed: { fcp: number | null; dcl: number | null; load: number | null },
    extra: { benchmarkIndex?: number; ttfb?: number } = {},
  ) => {
    const base = lhr({ scores: HOME_SCORES, below: HOME_BELOW })
    return {
      ...base,
      environment: { benchmarkIndex: extra.benchmarkIndex ?? 1450 },
      audits: {
        ...base.audits,
        'server-response-time': { numericValue: extra.ttfb ?? 412 },
        metrics: {
          details: {
            items: [
              {
                observedFirstContentfulPaint: observed.fcp,
                observedDomContentLoaded: observed.dcl,
                observedLoad: observed.load,
              },
            ],
          },
        },
      },
    }
  }

  it('stderrTail keeps the error and drops progress lines', () => {
    const progress = Array.from(
      { length: 30 },
      (_, i) => `2026-10-18T14:25:${String(i).padStart(2, '0')}.000Z LH:status Auditing: step ${i}`,
    )
    expect(stderrTail([...progress, 'Runtime error encountered: NO_NAVSTART'].join('\n'))).toBe(
      'Runtime error encountered: NO_NAVSTART',
    )
    expect(stderrTail('')).toBe('')
    const many = Array.from({ length: 25 }, (_, i) => `error line ${i}`).join('\n')
    expect(stderrTail(many).split('\n')).toHaveLength(20)
    expect(stderrTail(many).endsWith('error line 24')).toBe(true)
  })

  it('readRun reads the CPU index, server time and observed paints', () => {
    expect(readRun(timed({ fcp: 2330, dcl: 260, load: 300 }))).toMatchObject({
      benchmarkIndex: 1450,
      ttfbMs: 412,
      observedFcpMs: 2330,
      observedDclMs: 260,
      observedLoadMs: 300,
    })
  })

  it('readRun leaves those numbers empty when a report does not carry them', () => {
    expect(readRun(lhr({}))).toMatchObject({
      benchmarkIndex: null,
      ttfbMs: null,
      observedFcpMs: null,
      observedDclMs: null,
      observedLoadMs: null,
    })
  })

  /*
   * GoogleChrome/lighthouse#17148 (open, read 2026-10-18): under phone emulation headless Chrome
   * sometimes withholds the first frame for ~1 or ~2 s after the page has finished loading, so the
   * load event lands BEFORE first paint — "which no normal load produces".
   */
  it('paintStall flags the #17148 signature and not a normal load', () => {
    expect(paintStall(readRun(timed({ fcp: 2330, dcl: 260, load: 300 })))).toBe(true)
    expect(paintStall(readRun(timed({ fcp: 400, dcl: 260, load: 900 })))).toBe(false)
    // Load before paint but only 200 ms after the DOM was ready: a fast page, not a stall.
    expect(paintStall(readRun(timed({ fcp: 460, dcl: 260, load: 300 })))).toBe(false)
    expect(paintStall(readRun(timed({ fcp: null, dcl: null, load: null })))).toBe(false)
    expect(paintStall(readRun(null))).toBe(false)
  })

  it('the page line names server time, CPU and stalls', () => {
    const scored = [
      timed({ fcp: 2330, dcl: 260, load: 300 }, { ttfb: 400 }),
      ...Array.from({ length: 4 }, () => timed({ fcp: 400, dcl: 260, load: 900 }, { ttfb: 412 })),
    ].map(readRun)
    const { line } = judgePage({ page: 'home', formFactor: 'mobile', runs: scored })
    expect(line).toContain('ttfb 412ms')
    expect(line).toContain('cpu 1450')
    expect(line).toContain('stalls 1/5')
  })

  it('a hung Lighthouse is stopped, not waited on for the whole job', () => {
    expect(LIGHTHOUSE_SPAWN_OPTIONS.timeout).toBe(LIGHTHOUSE_TIMEOUT_MS)
    expect(LIGHTHOUSE_TIMEOUT_MS).toBe(180_000)
    // 41 runs at the bound would still be cut by the job's 60 minutes; the bound is for ONE hang.
    expect(LIGHTHOUSE_SPAWN_OPTIONS.killSignal).toBe('SIGKILL')
    expect(LIGHTHOUSE_SPAWN_OPTIONS.stdio).toEqual(['ignore', 'ignore', 'pipe'])
  })

  it('describeExit names a timeout, an error with its own words, and stays quiet on success', () => {
    const url = 'https://wear-run.com/products'
    const timedOut = describeExit(
      { status: null, error: { code: 'ETIMEDOUT' }, stderr: '' },
      url,
      'mobile',
    )
    expect(timedOut.join('\n')).toMatch(
      /^::warning::lighthouse timed out after 180 s for .*products \(mobile\)/,
    )

    const failed = describeExit(
      { status: 1, stderr: 'x LH:status Loading page\nRuntime error encountered: NO_NAVSTART' },
      url,
      'desktop',
    )
    expect(failed[0]).toBe(`::warning::lighthouse exited 1 for ${url} (desktop):`)
    expect(failed.slice(1)).toEqual(['    Runtime error encountered: NO_NAVSTART'])

    expect(describeExit({ status: 0, stderr: 'x LH:status done' }, url, 'mobile')).toEqual([])
  })
})

/**
 * The first Lighthouse run of every job is cold: home.mobile, always the first, averaged 0.747
 * against 0.89–0.91 for its runs 2–5, and was the lowest of its five in 61 of 71 jobs
 * (2026-09-29 → 10-18). One run is made and thrown away before any is measured.
 */
describe('a warm-up run is thrown away', () => {
  const pages = PAGES
  it('plannedRuns puts one unmeasured warm-up first', () => {
    const plan = plannedRuns({ pages, formFactors: FORM_FACTORS, runs: 5, warmUp: WARM_UP_RUNS })
    expect(WARM_UP_RUNS).toBe(1)
    expect(plan).toHaveLength(pages.length * FORM_FACTORS.length * 5 + 1)
    expect(plan[0]).toEqual({ page: pages[0], formFactor: 'mobile', run: 0, measured: false })
    expect(plan.slice(1).every((entry) => entry.measured)).toBe(true)
    expect(plan[1]).toEqual({ page: pages[0], formFactor: 'mobile', run: 1, measured: true })
  })

  it('--warm-up=0 plans exactly the measured runs', () => {
    const plan = plannedRuns({ pages, formFactors: FORM_FACTORS, runs: 5, warmUp: 0 })
    expect(plan).toHaveLength(pages.length * FORM_FACTORS.length * 5)
    expect(plan.every((entry) => entry.measured)).toBe(true)
  })

  it('reads --warm-up, defaults to one, and never warms up when judging old reports', () => {
    expect(parseArgs([]).warmUp).toBe(1)
    expect(parseArgs(['--warm-up=0']).warmUp).toBe(0)
    expect(parseArgs(['--from=/tmp/reports']).warmUp).toBe(0)
    expect(() => parseArgs(['--warm-up=-1'])).toThrow(/--warm-up/)
  })
})

/**
 * F-05 (2026-10-18): a page left with fewer than three valid runs is "not judged", and until now
 * that could never fail the robot — judged on a single 0.75 run, /products was reported as
 * "every judged page meets its rules" and the robot exited 0. With every page unjudged it
 * would pass having measured nothing.
 */
describe('a robot that measured too little says so', () => {
  const pairs = PAGES.flatMap((page) =>
    FORM_FACTORS.map((formFactor) => ({ page: page.name, formFactor })),
  )
  const healthy = () => runs(5, { scores: { performance: 1 } })
  const thin = () => [
    ...runs(2, { scores: { performance: 1 } }),
    ...Array.from({ length: 3 }, () => readRun(null)),
  ]
  const robotRun = (unjudged: number) =>
    evaluate(
      pairs.map((pair, index) => ({
        ...pair,
        machine: 'github-runner' as const,
        runs: index < unjudged ? thin() : healthy(),
      })),
    )

  it('three unjudged pairs fail the robot', () => {
    expect(MAX_NOT_JUDGED).toBe(2)
    const verdict = robotRun(3)
    expect(verdict.ok).toBe(false)
    expect(verdict.failures.join('\n')).toContain(
      `3 of ${pairs.length} page/device pairs were not judged`,
    )
  })

  it('two unjudged pairs pass, each named', () => {
    const verdict = robotRun(2)
    expect(verdict.ok).toBe(true)
    expect(verdict.inconclusive).toHaveLength(2)
  })

  it('a robot that judged everything passes', () => {
    expect(robotRun(0)).toMatchObject({ ok: true, inconclusive: [] })
  })
})

/**
 * F-06: Lighthouse rounds each score to two places, and with four valid runs the median is the
 * mean of the middle two — so run 36983128382 printed "performance median 0.85 is below the
 * github-runner floor of 0.85" for a median of 0.845. (Values moved down 0.02 with the
 * 2026-10-24 floor of 0.83, so the median still FAILS and is still between two scores.)
 */
describe('a failing median is printed exactly', () => {
  it('a median of 0.825 is printed as 0.825', () => {
    const scored = [0.72, 0.82, 0.83, 0.9].map((performance) =>
      readRun(lhr({ scores: { ...HOME_SCORES, performance }, below: HOME_BELOW })),
    )
    const verdict = judgePage({
      page: 'home',
      formFactor: 'mobile',
      machine: 'github-runner',
      runs: [...scored, readRun(null)],
    })
    expect(verdict.failures.join()).toMatch(
      /performance median 0\.825 is below the github-runner floor of 0\.83/,
    )
  })

  it('exact prints three places, and a dash for nothing', () => {
    expect(exact(0.8449999999999999)).toBe('0.845')
    expect(exact(0.9)).toBe('0.900')
    expect(exact(null)).toBe('—')
  })
})

/**
 * GoogleChrome/lighthouse#17148: under phone emulation headless Chrome sometimes withholds the
 * first frame for ~1–2 s, and community A/B tests tie it to two Chrome features, RenderDocument
 * (chrome-launcher disabled it until 1.2.3, shipped with Lighthouse 13.7.0) and TreesInViz. The
 * robot can switch extra features off for an A/B test; nothing is switched off unless asked.
 */
describe('a Chrome feature can be switched off for a test, and only then', () => {
  const chromeFlag = (args: string[]) => args.find((arg) => arg.startsWith('--chrome-flags=')) ?? ''

  it('no extra features adds no flag', () => {
    expect(EXTRA_DISABLED_FEATURES).toEqual([])
    for (const extra of [[], ['']]) {
      const flag = chromeFlag(
        lighthouseArgs('https://wear-run.com/', 'mobile', '/tmp/x.json', true, extra),
      )
      expect(flag).toBe('--chrome-flags=--headless=new --no-first-run --no-sandbox')
    }
  })

  it('reads the launcher’s own list of disabled features', () => {
    const list = launcherDisabledFeatures()
    expect(list).toContain('Translate')
    expect(list).toContain('OptimizationHints')
  })

  /*
   * One flag carrying the launcher's list and ours, so a run's command line names every feature
   * that is off. (Chrome 155 merges repeated --disable-features — checked with `ps` during the
   * 2026-10-18 A/B — so this guards readability, and against a Chrome that stops merging.)
   */
  it('an extra feature keeps the launcher’s list', () => {
    const flag = chromeFlag(
      lighthouseArgs('https://wear-run.com/', 'mobile', '/tmp/x.json', true, ['TreesInViz']),
    )
    expect(flag.match(/--disable-features=/g)).toHaveLength(1)
    expect(flag).toContain(`--disable-features=${launcherDisabledFeatures().join(',')},TreesInViz`)
  })

  it('takes the list from the command line first, then the environment, then the default', () => {
    expect(parseArgs([], {}).extraDisabledFeatures).toEqual([])
    expect(parseArgs([], { EXTRA_DISABLED_FEATURES: '' }).extraDisabledFeatures).toEqual([])
    expect(parseArgs([], { EXTRA_DISABLED_FEATURES: 'TreesInViz' }).extraDisabledFeatures).toEqual([
      'TreesInViz',
    ])
    expect(
      parseArgs(['--extra-disabled-features=A,B'], { EXTRA_DISABLED_FEATURES: 'TreesInViz' })
        .extraDisabledFeatures,
    ).toEqual(['A', 'B'])
    // A feature name is letters and digits only: anything else would reach Chrome's command line.
    expect(() => parseArgs(['--extra-disabled-features=Trees In"Viz'], {})).toThrow(/feature name/)
  })
})

/**
 * Run 38551763539 (measuring the deploy of c865c441, 2026-10-14) was cancelled by run
 * 38552102412, which a cancelled CI run had started and which then skipped its only job:
 * a workflow-level concurrency group is joined before any job's `if:` is read.
 */
describe('only a run that measures takes part in the cancel group', () => {
  const workflow = readFileSync(
    fileURLToPath(new URL('../../../.github/workflows/lighthouse-live.yml', import.meta.url)),
    'utf8',
  )
  it('concurrency belongs to the measuring job, not the workflow', () => {
    expect(workflow).not.toMatch(/^concurrency:/m)
    const job = workflow.slice(workflow.indexOf('\n  measure:'))
    expect(job).toMatch(
      /^ {4}concurrency:\n {6}group: lighthouse-live\n {6}cancel-in-progress: true$/m,
    )
  })

  it('a release that deployed nothing is not measured (31 Dec 2026)', () => {
    const job = workflow.slice(workflow.indexOf('\n  measure:'))
    expect(job).toMatch(/^ {4}needs: \[deployed\]$/m)
    // `!cancelled()` or a timed run, where `deployed` is skipped, would be skipped with it.
    expect(job).toMatch(
      /^ {4}if: \$\{\{ !cancelled\(\) && needs\.deployed\.outputs\.skip != 'true'/m,
    )
  })

  // The step's own shell, with a stub `gh` standing in for the job list of the CI run.
  it.each([
    ['skipped', 'echo skipped', 'skip=true\n'],
    ['deployed', 'echo success', ''],
    ['not found', 'true', ''],
    ['unreadable', 'return 1', ''],
  ])('the deploy job %s: only `skipped` skips the measurement', (_name, gh, written) => {
    const script = workflow
      .slice(workflow.indexOf('id: ask'), workflow.indexOf('\n  measure:'))
      .split('run: |\n')[1]
    const output = join(mkdtempSync(join(tmpdir(), 'lh-gate-')), 'out')
    writeFileSync(output, '')
    const run = spawnSync('bash', ['-e', '-c', `gh() { ${gh}; }\n${script}`], {
      env: { ...process.env, GITHUB_OUTPUT: output, GITHUB_REPOSITORY: 'o/r', RUN_ID: '1' },
    })
    expect(run.status).toBe(0)
    expect(readFileSync(output, 'utf8')).toBe(written)
  })

  it('a dispatch can name features to switch off, carried in the environment', () => {
    expect(workflow).toMatch(/^ {6}extra_disabled_features:$/m)
    expect(workflow).toMatch(/EXTRA_DISABLED_FEATURES: \$\{\{ inputs\.extra_disabled_features \}\}/)
    expect(workflow).not.toMatch(/run:.*inputs\.extra_disabled_features/)
  })
})

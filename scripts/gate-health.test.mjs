import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { outcomes } from './e2e-outcomes.mjs'
import {
  createGitHubGet,
  DEFAULT_CONCURRENCY,
  fetchEchStatus,
  fetchRunEntries,
  HOSTS,
  indexNowMisses,
  mapWithConcurrency,
  offersEch,
  readOutcomeFiles,
  render,
  summariseOutcomes,
  summariseRuns,
} from './gate-health.mjs'
import { INDEXNOW_MISS_TITLE, missAnnotation } from './ping-indexnow.mjs'

/**
 * scripts/gate-health.mjs writes the weekly issue. Each finding it can raise is planted here and
 * must appear, and the same week without the plant must stay quiet: a report that cannot fail is
 * the thing it exists to replace.
 */

const run = (id, event, conclusion, startedAt, minutesLong, extra = {}) => ({
  id,
  event,
  conclusion,
  created_at: startedAt,
  run_started_at: startedAt,
  updated_at: new Date(Date.parse(startedAt) + minutesLong * 60000).toISOString(),
  ...extra,
})
const job = (name, conclusion, completedAt) => ({ name, conclusion, completed_at: completedAt })
const T = '2026-11-27T08:00:00Z'
const after = (min) => new Date(Date.parse(T) + min * 60000).toISOString()

/** A quiet week: two green pull requests, one merge that skipped on proof and deployed. */
function quietWeek() {
  return [
    { run: run(1, 'pull_request', 'success', T, 11) },
    { run: run(2, 'pull_request', 'success', T, 15) },
    {
      run: run(3, 'push', 'success', T, 18),
      jobs: [
        job('e2e (the unexpanded matrix name)', 'skipped', T),
        job('e2e', 'success', after(1)),
        job('verify', 'success', after(6)),
        job('deploy', 'success', after(12)),
      ],
    },
  ]
}
const echOff = HOSTS.map((host) => ({ host, resolver: 'r', offers: false }))
const week = (entries, ech = echOff, files = []) =>
  render({
    runs: summariseRuns(entries),
    outcomes: summariseOutcomes(files),
    ech,
    from: '2026-11-20',
    to: '2026-11-27',
    indexNow: indexNowMisses(entries),
  })

test('a quiet week says so, with its numbers', () => {
  const body = week(quietWeek())
  assert.match(body, /## Nothing needs attention/)
  assert.match(body, /Pull request checks, median \(2 green runs\) \| 13\.0 min \| 21\.3 min/)
  assert.match(body, /Merge until live, median \(1 deploys\) \| 12\.0 min \| 33\.9 min/)
  assert.match(body, /of which 1 skipped the browser tests/)
  assert.match(body, /Off for all 4 hostnames/)
})

test('a re-run is timed from when it began, not from the first attempt', () => {
  const entries = quietWeek()
  entries[2].run.created_at = '2026-11-26T18:00:00Z'
  assert.equal(summariseRuns(entries).main.medianToLiveMin, 12)
})

test('planted: ECH offered again for one hostname is the first finding', () => {
  const ech = echOff.map((e) => (e.host === 'media.wear-run.com' ? { ...e, offers: true } : e))
  const body = week(quietWeek(), ech)
  assert.match(body, /## Look at this/)
  assert.match(body, /Encrypted Client Hello is offered again\*\* for media\.wear-run\.com/)
  assert.match(body, /Offered for: media\.wear-run\.com/)
})

test('a resolver that did not answer is "not checked", never "off"', () => {
  const none = HOSTS.map((host) => ({ host, resolver: 'r', offers: null }))
  const body = week(quietWeek(), none)
  assert.match(body, /No resolver answered, so this was not checked/)
  assert.doesNotMatch(body, /Off for all/)
  const some = [...echOff, { host: HOSTS[0], resolver: 'r2', offers: null }]
  assert.match(week(quietWeek(), some), /1 of 5 lookups got no answer/)
})

test('reading a DNS answer: with ECH, without, unparsed, and unreadable', () => {
  const answer = (data) => ({ Status: 0, Answer: [{ type: 65, data }] })
  assert.equal(offersEch(answer('1 . alpn=h3,h2 ipv4hint=104.21.72.189')), false)
  assert.equal(offersEch(answer('1 . alpn=h2 ech=AEX+DQBB0wAgACAg ipv6hint=2606:4700::1')), true)
  // A resolver that does not parse the record returns hex; the name inside it is the tell.
  assert.equal(
    offersEch(answer('\\# 133 00010000 0500470045FE0D 636C6F7564666C6172652D 6563682E636F6D 0000')),
    true,
  )
  assert.equal(offersEch({ Status: 0 }), false)
  assert.equal(offersEch({ Status: 2 }), null)
  assert.equal(offersEch({ Status: 0, Answer: 'nope' }), null)
  assert.equal(offersEch(null), null)
})

test('planted: the 27 Nov fault, tests skipped on proof and nothing deployed all week', () => {
  const entries = quietWeek()
  entries[2].jobs[3] = job('deploy', 'skipped', after(6))
  const body = week(entries)
  assert.match(body, /Merges passed their tests and nothing deployed all week\*\* \(runs 3;/)
  assert.match(body, /Merge until live, median \(0 deploys\) \| none/)
})

test('a docs-only merge beside a real deploy is not a finding', () => {
  const entries = quietWeek()
  entries.push({
    run: run(4, 'push', 'success', T, 6),
    jobs: [
      job('e2e (the unexpanded matrix name)', 'skipped', T),
      job('e2e', 'success', after(1)),
      job('deploy', 'skipped', after(6)),
    ],
  })
  assert.match(week(entries), /## Nothing needs attention/)
})

test('failed pull requests are counted by gate, the browser-test machines as one', () => {
  const entries = quietWeek()
  entries.push({
    run: run(5, 'pull_request', 'failure', T, 14),
    jobs: [
      job('e2e (site webkit 1/2)', 'failure', T),
      job('e2e (site webkit 2/2)', 'failure', T),
      job('e2e', 'failure', T),
      job('verify', 'success', T),
    ],
  })
  entries.push({
    run: run(6, 'pull_request', 'failure', T, 9),
    jobs: [job('verify', 'failure', T)],
  })
  // Since the split of 28 Nov 2026 a failed half fails the verdict job too: one gate, named by its half.
  entries.push({
    run: run(8, 'pull_request', 'failure', T, 9),
    jobs: [
      job('verify-build', 'failure', T),
      job('verify-tests', 'success', T),
      job('verify', 'failure', T),
    ],
  })
  entries.push({ run: run(7, 'pull_request', 'cancelled', T, 2) })
  const summary = summariseRuns(entries)
  assert.deepEqual(summary.pulls.failedBy, { 'browser tests': 1, verify: 1, 'verify-build': 1 })
  assert.equal(summary.pulls.cancelled, 1)
  // A failed or cancelled run does not pull the median: it is the time a green check takes.
  assert.equal(summary.pulls.medianMin, 13)
})

const flakyFile = (suite, title, status = 'flaky') => ({
  suite,
  tests: [{ status, project: 'webkit', file: 'languageNote.spec.ts', title }],
})

test('planted: a test that needed its retry in two runs is a finding; once is only listed', () => {
  const once = week(quietWeek(), echOff, [flakyFile('site', 'moves nothing')])
  assert.match(once, /## Nothing needs attention/)
  assert.match(once, /`site · webkit · languageNote\.spec\.ts › moves nothing` \| 1 \| 0 \|/)
  const twice = week(quietWeek(), echOff, [
    flakyFile('site', 'moves nothing'),
    flakyFile('site', 'moves nothing', 'unexpected'),
    flakyFile('viewer', 'moves nothing'),
  ])
  assert.match(twice, /\*\*1 browser test failed or needed a retry in two or more runs/)
  assert.match(twice, /`site · webkit · languageNote\.spec\.ts › moves nothing` \| 1 \| 1 \|/)
})

test('no report at all is "not checked", never "none"', () => {
  assert.match(week(quietWeek()), /No report was found for this week, so this was not checked/)
  assert.match(week(quietWeek(), echOff, [{ suite: 'site', tests: [] }]), /None, in 1 reports/)
})

test('planted: a hostile test name reaches the issue as inert code text', () => {
  const hostile =
    'x | y <img src=x onerror=1> [click](https://evil.example) @someone #1 `tick` **bold** _it_ ![i](u)\n## Heading\n- [ ] task'
  const body = week(quietWeek(), echOff, [flakyFile('site', hostile)])
  const rows = body.split('\n').filter((line) => line.includes('languageNote.spec.ts'))
  // One row: a line break in a name cannot start a heading or a task list of its own.
  assert.equal(rows.length, 1)
  assert.doesNotMatch(body, /^## Heading/m)
  const [row] = rows
  // Four pipes: the table's own. One code span: the name cannot close it and start another.
  assert.equal(row.split('|').length, 5)
  assert.equal(row.split('`').length, 3)
  const name = row.split('`')[1]
  assert.doesNotMatch(name, /[<>[\]@#*_!|`\n]/)
  assert.match(name, /evil\.example/) // kept as plain words inside the code span, not a link
})

test('a name made only of marks still fills its cell', () => {
  const body = week(quietWeek(), echOff, [
    { suite: '@@', tests: [{ status: 'flaky', project: '##', file: '**', title: '__' }] },
  ])
  assert.match(body, /\| `· · ›` \| 1 \| 0 \|/)
})

/** scripts/e2e-outcomes.mjs: Playwright's JSON report down to the tests that did not simply pass. */
const report = (stats) => ({
  stats: { expected: 3, skipped: 1, unexpected: 0, flaky: 0, ...stats },
  suites: [
    {
      title: 'a.spec.ts',
      file: 'a.spec.ts',
      specs: [
        { title: 'top', file: 'a.spec.ts', tests: [{ projectName: 'webkit', status: 'expected' }] },
      ],
      suites: [
        {
          title: 'a group',
          specs: [
            {
              title: 'needs a retry',
              file: 'a.spec.ts',
              tests: [{ projectName: 'webkit', status: 'flaky' }],
            },
            {
              title: 'is skipped',
              file: 'a.spec.ts',
              tests: [{ projectName: 'webkit', status: 'skipped' }],
            },
          ],
          suites: [
            {
              title: 'deeper',
              specs: [
                {
                  title: 'fails',
                  file: 'a.spec.ts',
                  tests: [{ projectName: 'firefox', status: 'unexpected' }],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
})

test('outcomes: flaky and failed tests are named with their group path, at any depth', () => {
  const result = outcomes(report({ flaky: 1, unexpected: 1 }), 'site')
  assert.deepEqual(result.tests, [
    { status: 'flaky', project: 'webkit', file: 'a.spec.ts', title: 'a group › needs a retry' },
    {
      status: 'unexpected',
      project: 'firefox',
      file: 'a.spec.ts',
      title: 'a group › deeper › fails',
    },
  ])
  assert.deepEqual(result.stats, { expected: 3, skipped: 1, unexpected: 1, flaky: 1 })
})

test('outcomes: a list that disagrees with the totals is an error, not a short list', () => {
  assert.throws(() => outcomes(report({ flaky: 2, unexpected: 1 }), 'site'), /totals say 2 and 1/)
  assert.throws(() => outcomes({ suites: [] }, 'site'), /not a Playwright JSON report/)
  assert.throws(() => outcomes(report({ flaky: undefined }), 'site'), /no "flaky" total/)
})

// Audit INF-18 (30 Nov 2026): a failed IndexNow ping keeps the deploy green and leaves a warning
// annotation; this weekly issue is where someone reads it.
test('a quiet week says every IndexNow ping landed', () => {
  const entries = quietWeek()
  entries[2].annotations = [{ title: 'some other warning', message: 'cache reservation failed' }]
  const body = week(entries)
  assert.match(body, /## Nothing needs attention/)
  assert.match(body, /Every ping that was sent landed \(1 deploys\)/)
})

test('a missed IndexNow ping is flagged and named, with its run', () => {
  const entries = quietWeek()
  // The annotation exactly as ping-indexnow.mjs writes it, parsed back the way GitHub stores it.
  const command = missAnnotation(
    'IndexNow answered 403 for 3 URLs (Forbidden); the deploy stays green.',
  )
  const [, title, message] = /^::warning title=([^:]+)::(.*)$/.exec(command) ?? []
  assert.equal(title, INDEXNOW_MISS_TITLE)
  entries[2].annotations = [{ title, message }]
  const body = week(entries)
  assert.match(body, /## Look at this/)
  assert.match(body, /1 IndexNow ping did not reach Bing/)
  assert.match(
    body,
    /- run 3: `IndexNow answered 403 for 3 URLs \(Forbidden\); the deploy stays green\.`/,
  )
})

test('negative control: unread warnings are "not checked", never "every ping landed" alone', () => {
  const entries = quietWeek()
  entries[2].annotations = null
  const body = week(entries)
  assert.match(body, /could not be read for 1 run \(3\), so those were not checked/)
})

test('mapWithConcurrency bounds in-flight work, runs in parallel, and preserves input order', async () => {
  assert.ok(DEFAULT_CONCURRENCY >= 6 && DEFAULT_CONCURRENCY <= 8)
  const items = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  let inFlight = 0
  let peakInFlight = 0
  const results = await mapWithConcurrency(items, 3, async (item) => {
    inFlight += 1
    peakInFlight = Math.max(peakInFlight, inFlight)
    // Reverse delay so later items resolve before earlier ones, proving order preservation.
    await new Promise((resolve) => setTimeout(resolve, (items.length - item + 1) * 2))
    inFlight -= 1
    return item * 10
  })
  assert.equal(peakInFlight, 3)
  assert.deepEqual(results, [10, 20, 30, 40, 50, 60, 70, 80, 90, 100])
})

test('mapWithConcurrency fails closed and stops scheduling new items on error', async () => {
  const started = []
  await assert.rejects(
    mapWithConcurrency([1, 2, 3, 4, 5, 6], 2, async (item) => {
      started.push(item)
      if (item === 2) throw new Error('boom')
      await new Promise((resolve) => setTimeout(resolve, 10))
      return item
    }),
    /boom/,
  )
  assert.ok(started.length <= 3, `expected fail-closed stop, started ${started.length} items`)
})

test('fetchRunEntries fetches jobs and annotations concurrently while preserving order and semantics', async () => {
  const runs = [
    { ...run(101, 'push', 'success', T, 10), status: 'completed' },
    { ...run(102, 'pull_request', 'failure', T, 8), status: 'completed' },
    { ...run(103, 'push', 'success', T, 12), status: 'completed' },
    { ...run(104, 'pull_request', 'success', T, 6), status: 'completed' },
    { ...run(105, 'push', 'success', T, 5), status: 'in_progress' },
  ]
  let inFlight = 0
  let peakInFlight = 0
  const get = async (path) => {
    inFlight += 1
    peakInFlight = Math.max(peakInFlight, inFlight)
    await new Promise((resolve) => setTimeout(resolve, 10))
    inFlight -= 1
    if (path.startsWith('actions/runs/101/jobs')) {
      return {
        total_count: 1,
        jobs: [{ id: 1001, name: 'deploy', conclusion: 'success', completed_at: after(10) }],
      }
    }
    if (path.startsWith('actions/runs/102/jobs')) {
      return { total_count: 1, jobs: [{ id: 1002, name: 'verify-tests', conclusion: 'failure' }] }
    }
    if (path.startsWith('actions/runs/103/jobs')) {
      return {
        total_count: 1,
        jobs: [{ id: 1003, name: 'deploy', conclusion: 'success', completed_at: after(12) }],
      }
    }
    if (path.startsWith('check-runs/1001/annotations')) {
      return [{ title: INDEXNOW_MISS_TITLE, message: 'IndexNow answered 503' }]
    }
    if (path.startsWith('check-runs/1003/annotations')) {
      throw new Error('HTTP 500 for annotations')
    }
    throw new Error(`unexpected path: ${path}`)
  }

  const entries = await fetchRunEntries(get, runs, 3)
  assert.equal(peakInFlight, 3)
  assert.deepEqual(
    entries.map((e) => e.run.id),
    [101, 102, 103, 104],
  )
  assert.equal(entries[0].annotations?.length, 1)
  assert.equal(entries[1].jobs?.[0]?.name, 'verify-tests')
  assert.equal(entries[2].annotations, null)
  assert.equal(entries[3].jobs, undefined)
})

test('createGitHubGet retries 429 with Retry-After, secondary rate-limit 403, and 5xx with backoff', async () => {
  const sleeps = []
  const nowMs = Date.parse('2026-12-18T00:00:00Z')
  const responses = [
    new Response('rate limited', { status: 429, headers: { 'retry-after': '2' } }),
    new Response(JSON.stringify({ message: 'You have exceeded a secondary rate limit.' }), {
      status: 403,
    }),
    new Response('server error', {
      status: 503,
      headers: { 'retry-after': 'Fri, 18 Dec 2026 00:00:03 GMT' },
    }),
    new Response(JSON.stringify({ ok: true }), { status: 200 }),
  ]
  const get = createGitHubGet({
    repository: 'owner/repo',
    token: 'tok',
    fetchImpl: async () => responses.shift(),
    sleep: async (ms) => {
      sleeps.push(ms)
    },
    maxRetries: 4,
    baseDelayMs: 100,
    now: () => nowMs,
  })
  const data = await get('actions/runs/1/jobs')
  assert.deepEqual(data, { ok: true })
  assert.deepEqual(sleeps, [2000, 200, 3000])
})

test('createGitHubGet fails closed after exhausting retries and does not retry permission 403', async () => {
  let permCalls = 0
  const permGet = createGitHubGet({
    repository: 'owner/repo',
    token: 'tok',
    fetchImpl: async () => {
      permCalls += 1
      return new Response(JSON.stringify({ message: 'Resource not accessible by integration' }), {
        status: 403,
      })
    },
    sleep: async () => {},
    maxRetries: 3,
    baseDelayMs: 10,
  })
  await assert.rejects(permGet('actions/runs/1/jobs'), /HTTP 403 for actions\/runs\/1\/jobs/)
  assert.equal(permCalls, 1)

  const sleeps = []
  let fiveHundredCalls = 0
  const failingGet = createGitHubGet({
    repository: 'owner/repo',
    token: 'tok',
    fetchImpl: async () => {
      fiveHundredCalls += 1
      return new Response('bad gateway', { status: 502 })
    },
    sleep: async (ms) => {
      sleeps.push(ms)
    },
    maxRetries: 3,
    baseDelayMs: 50,
  })
  await assert.rejects(failingGet('actions/runs/2/jobs'), /HTTP 502 for actions\/runs\/2\/jobs/)
  assert.equal(fiveHundredCalls, 4)
  assert.deepEqual(sleeps, [50, 100, 200])
})

test('fetchEchStatus runs lookups concurrently and preserves resolver-then-host order', async () => {
  let inFlight = 0
  let peakInFlight = 0
  const resolvers = ['https://r1.example/dns-query', 'https://r2.example/resolve']
  const hosts = ['a.example', 'b.example', 'c.example']
  const ech = await fetchEchStatus({
    resolvers,
    hosts,
    concurrency: 6,
    fetchImpl: async (url) => {
      inFlight += 1
      peakInFlight = Math.max(peakInFlight, inFlight)
      await new Promise((resolve) => setTimeout(resolve, 10))
      inFlight -= 1
      if (url.includes('b.example') && url.includes('r2.example')) {
        throw new Error('network error')
      }
      const data = url.includes('c.example')
        ? '1 . alpn=h2 ech=AEX+DQBB0wAgACAg'
        : '1 . alpn=h3,h2 ipv4hint=104.21.72.189'
      return new Response(JSON.stringify({ Status: 0, Answer: [{ type: 65, data }] }), {
        status: 200,
      })
    },
  })
  assert.equal(peakInFlight, 6)
  assert.deepEqual(ech, [
    { host: 'a.example', resolver: 'https://r1.example/dns-query', offers: false },
    { host: 'b.example', resolver: 'https://r1.example/dns-query', offers: false },
    { host: 'c.example', resolver: 'https://r1.example/dns-query', offers: true },
    { host: 'a.example', resolver: 'https://r2.example/resolve', offers: false },
    { host: 'b.example', resolver: 'https://r2.example/resolve', offers: null },
    { host: 'c.example', resolver: 'https://r2.example/resolve', offers: true },
  ])
})

test('readOutcomeFiles loads multiple isolated re-run artifact directories for the same run ID', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gate-health-outcomes-'))
  try {
    const attempt1 = join(dir, '48950285778', '9001')
    const attempt2 = join(dir, '48950285778', '9002')
    mkdirSync(attempt1, { recursive: true })
    mkdirSync(attempt2, { recursive: true })
    writeFileSync(join(attempt1, 'site.json'), JSON.stringify(flakyFile('site', 'retry once')))
    writeFileSync(join(attempt1, 'viewer.json'), JSON.stringify({ suite: 'viewer', tests: [] }))
    writeFileSync(
      join(attempt2, 'site.json'),
      JSON.stringify(flakyFile('site', 'retry once', 'unexpected')),
    )
    writeFileSync(join(attempt2, 'viewer.json'), JSON.stringify(flakyFile('viewer', 'gl glitch')))
    writeFileSync(join(attempt2, 'corrupt.json'), '{not valid json')

    const files = readOutcomeFiles(dir)
    assert.equal(files.length, 4)
    const summary = summariseOutcomes(files)
    assert.equal(summary.reports, 4)
    assert.deepEqual(summary.tests, [
      { name: 'site · webkit · languageNote.spec.ts › retry once', flaky: 1, failed: 1 },
      { name: 'viewer · webkit · languageNote.spec.ts › gl glitch', flaky: 1, failed: 0 },
    ])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

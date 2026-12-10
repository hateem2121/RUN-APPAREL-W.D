/**
 * SC-7 (scripts/check-private-links.mjs) against fake APIs. Each failure it exists for is planted
 * here and must turn it red — and the planted code must never reach its printed lines, because
 * those lines land in a public Actions log. The code below is a non-word on purpose.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  countFrom,
  eventCountQuery,
  hostMentions,
  judgeMonitors,
  requestLogOff,
  run,
} from './check-private-links.mjs'

const CODE = 'zzzz-yyyy-xxxx-wwww'
const NOW = Date.parse('2026-12-07T08:00:00Z')
const DEPLOYED = '2026-12-01T10:00:00Z'

const monitor = (id, url, extra = {}) => ({ id, friendlyName: `m${id}`, url, ...extra })
const HEALTHY = [
  monitor(803703437, 'https://catalogue.wear-run.com/_health'),
  monitor(804007677, 'https://profile.wear-run.com/_health'),
  monitor(111, 'https://wear-run.com/'),
]

/** A fake fetch for both APIs; records every URL it was asked for. */
function fakeApis({ monitors = HEALTHY, observability, events = 0, pages, abrLevel = 1 } = {}) {
  const asked = []
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status })
  const fetchImpl = async (url, init = {}) => {
    asked.push({ url: String(url), auth: init.headers?.authorization ?? null })
    const u = new URL(url)
    if (u.origin === 'https://api.uptimerobot.com') {
      if (pages) return json(pages[Number(u.searchParams.get('cursor') ?? 0)])
      return json({ data: monitors, nextLink: null })
    }
    if (u.pathname.endsWith('/script-settings')) {
      return json({
        result: {
          observability: observability ?? {
            enabled: true,
            logs: { enabled: true, invocation_logs: false },
          },
        },
      })
    }
    if (u.pathname.endsWith('/deployments')) {
      return json({ result: { deployments: [{ created_on: DEPLOYED }] } })
    }
    if (u.pathname.endsWith('/telemetry/query')) {
      const body = JSON.parse(init.body)
      asked.at(-1).body = body
      // Health log lines (5) are always allowed; `events` more carry another URL.
      // `events` non-health events, all in the first day's window; exact unless planted.
      const first = body.timeframe.from === Date.parse(DEPLOYED)
      return json({
        result: {
          statistics: { abr_level: abrLevel },
          calculations: [{ aggregates: [{ value: first ? events : 0 }] }],
        },
      })
    }
    return json({}, 404)
  }
  return { fetchImpl, asked }
}

const ENV = {
  CLOUDFLARE_API_TOKEN: 'cf-token',
  CLOUDFLARE_ACCOUNT_ID: 'acct',
  UPTIMEROBOT_READ_KEY: 'ur-key',
}

describe('SC-7 passes only when all three hold', () => {
  it('health monitors, request log off, 0 events → PASS', async () => {
    const { fetchImpl } = fakeApis()
    const { ok, lines } = await run(fetchImpl, ENV, NOW)
    assert.equal(ok, true, lines.join('\n'))
    assert.match(lines.at(-1), /^PASS/)
    assert.match(lines.join('\n'), /803703437, 804007677/)
  })
})

describe('each planted failure turns it red, and no code is ever printed', () => {
  const cases = [
    [
      'a monitor on a code path (as on 29 Nov 2026)',
      { monitors: [monitor(803703437, `https://catalogue.wear-run.help/${CODE}`), HEALTHY[1]] },
      /FAIL monitors: 803703437 /,
    ],
    [
      'a code path on wear-run.com, upper case, HEAD request style',
      { monitors: [monitor(7, `HTTPS://PROFILE.WEAR-RUN.COM/${CODE.toUpperCase()}/download`)] },
      /FAIL monitors: 7 /,
    ],
    [
      'a code hidden in a header, not the url field',
      {
        monitors: [
          monitor(8, 'https://example.org/', {
            customHttpHeaders: { referer: `https://catalogue.wear-run.help/${CODE}` },
          }),
        ],
      },
      /FAIL monitors: 8 /,
    ],
    [
      'a monitor on the health address with a code in its query',
      { monitors: [monitor(9, `https://profile.wear-run.help/_health?x=${CODE}`)] },
      /FAIL monitors: 9 /,
    ],
    [
      'the automatic request log back on',
      { observability: { enabled: true, logs: { enabled: true, invocation_logs: true } } },
      /FAIL setting/,
    ],
    ['events that carry a link URL', { events: 3 }, /FAIL events: 3 /],
  ]
  for (const [label, planted, expected] of cases) {
    it(label, async () => {
      const { fetchImpl } = fakeApis(planted)
      const { ok, lines } = await run(fetchImpl, ENV, NOW)
      const printed = lines.join('\n')
      assert.equal(ok, false, printed)
      assert.match(printed, expected)
      assert.ok(!printed.toLowerCase().includes(CODE), 'a code reached the printed output')
      assert.ok(!/https?:\/\/(catalogue|profile)\./i.test(printed), 'a URL reached the output')
    })
  }

  it('a missing input is a failure, never a skipped pass', async () => {
    for (const missing of Object.keys(ENV)) {
      const { fetchImpl } = fakeApis()
      const { ok, lines } = await run(fetchImpl, { ...ENV, [missing]: undefined }, NOW)
      assert.equal(ok, false, missing)
      assert.match(lines.join('\n'), new RegExp(`UNREADABLE: .*${missing}`))
    }
  })

  it('a malformed monitor list that quotes a code never reaches the output', async () => {
    const { fetchImpl } = fakeApis()
    const leaky = async (url, init) =>
      new URL(url).origin === 'https://api.uptimerobot.com'
        ? new Response(`{"data":[{"id":1,"url":"https://catalogue.wear-run.help/${CODE}"`, {
            status: 200,
          })
        : fetchImpl(url, init)
    const { ok, lines } = await run(leaky, ENV, NOW)
    const printed = lines.join('\n')
    assert.equal(ok, false)
    assert.match(printed, /UNREADABLE: UptimeRobot monitors \(SyntaxError\)/)
    assert.ok(!printed.includes(CODE), printed)
    assert.ok(!printed.includes('wear-run.help/'), printed)
  })

  it('takes the newest deployment by date, whatever the list order', async () => {
    const { fetchImpl, asked } = fakeApis()
    const shuffled = async (url, init) =>
      String(url).endsWith('/deployments')
        ? new Response(
            JSON.stringify({
              result: {
                deployments: [{ created_on: '2026-11-20T00:00:00Z' }, { created_on: DEPLOYED }],
              },
            }),
          )
        : fetchImpl(url, init)
    await run(shuffled, ENV, NOW)
    const query = asked.find((a) => a.url.endsWith('/telemetry/query')).body
    assert.equal(query.timeframe.from, Date.parse(DEPLOYED))
  })

  it('a SAMPLED count is unreadable, never a pass (abr_level 10, as measured 30 Nov)', async () => {
    const { fetchImpl } = fakeApis({ abrLevel: 10 })
    const { ok, lines } = await run(fetchImpl, ENV, NOW)
    assert.equal(ok, false)
    assert.match(
      lines.join('\n'),
      /UNREADABLE: the Worker's log events \(a sampled count \(abr_level 10\)\)/,
    )
  })

  it('an API error is a failure', async () => {
    const fetchImpl = async () => new Response('', { status: 500 })
    const { ok, lines } = await run(fetchImpl, ENV, NOW)
    assert.equal(ok, false)
    assert.equal(lines.filter((l) => l.startsWith('UNREADABLE')).length, 3)
  })
})

describe('the parts', () => {
  it('code-free paths: bare host, /, /_health (query ignored), security.txt, robots.txt', () => {
    for (const url of [
      'https://catalogue.wear-run.help',
      'https://catalogue.wear-run.help/',
      'https://profile.wear-run.com/_health',
      'https://profile.wear-run.help/.well-known/security.txt',
      // Since 2026-12-10 (the Cloudflare-Verifier shield). No code can look like it: CODE_SHAPE
      // (infra/apex-404/codes.js) has no ".".
      'https://catalogue.wear-run.com/robots.txt',
    ]) {
      assert.deepEqual(hostMentions({ url }), [{ codeFree: true }], url)
    }
    assert.deepEqual(hostMentions({ url: `https://catalogue.wear-run.help/${CODE}/_health` }), [
      { codeFree: false },
    ])
    // A code in a query on the health address is still a code (spec review, 30 Nov 2026).
    assert.deepEqual(hostMentions({ url: `https://catalogue.wear-run.help/_health?x=${CODE}` }), [
      { codeFree: false },
    ])
    // A look-alike host is not a document host.
    assert.deepEqual(hostMentions({ url: `https://xcatalogue.wear-run.help/${CODE}` }), [])
  })

  it('monitors on other hosts are ignored', () => {
    assert.deepEqual(judgeMonitors([monitor(1, 'https://wear-run.com/products')]), {
      watched: [],
      offending: [],
    })
  })

  it('a missing log setting is judged NOT off', () => {
    assert.equal(requestLogOff(undefined), false)
    assert.equal(requestLogOff({ enabled: true }), false)
    assert.equal(requestLogOff({ enabled: true, logs: { invocation_logs: false } }), true)
    assert.equal(requestLogOff({ enabled: false }), true)
  })

  it('the events window starts at the latest deploy, at most 7 days back, and is count-only', async () => {
    const { fetchImpl, asked } = fakeApis()
    await run(fetchImpl, ENV, NOW)
    const query = asked.find((a) => a.url.endsWith('/telemetry/query')).body
    assert.equal(query.timeframe.from, Date.parse(DEPLOYED))
    assert.equal(query.view, 'calculations')
    assert.deepEqual(query.parameters.calculations, [{ operator: 'count' }])
    // Everything but exactly the two bare health URLs — so `/<code>/_health` and
    // `/_health?<code>` are counted and fail the check (spec review, 30 Nov 2026). Four
    // until the .help pair was retired (2026-12-01): those hosts no longer reach the Worker.
    assert.deepEqual(eventCountQuery(0, NOW).parameters.filters.at(-1), {
      key: '$workers.event.request.url',
      operation: 'not_in',
      type: 'string',
      value: [
        'https://catalogue.wear-run.com/_health',
        'https://profile.wear-run.com/_health',
      ].join(','),
    })
    const windows = asked
      .filter((x) => x.url.endsWith('/telemetry/query'))
      .map((x) => x.body.timeframe)
    assert.equal(windows[0].from, Date.parse(DEPLOYED))
    assert.equal(windows.at(-1).to, NOW)
    for (const [i, w] of windows.entries()) {
      assert.ok(w.to - w.from <= 24 * 3600 * 1000, 'a window longer than a day')
      if (i > 0) assert.equal(w.from, windows[i - 1].to, 'windows must not leave a gap')
    }
    assert.throws(() => countFrom({ result: {} }))
  })

  it('pages through monitors, and never sends the key to a foreign nextLink', async () => {
    const pages = [
      {
        data: [HEALTHY[0]],
        nextLink: 'https://api.uptimerobot.com/v3/monitors?limit=200&cursor=1',
      },
      { data: [HEALTHY[1]], nextLink: null },
    ]
    const ok = await run(fakeApis({ pages }).fetchImpl, ENV, NOW)
    assert.equal(ok.ok, true, ok.lines.join('\n'))
    const foreign = fakeApis({ pages: [{ data: [], nextLink: 'https://evil.example/steal' }] })
    const result = await run(foreign.fetchImpl, ENV, NOW)
    assert.equal(result.ok, false)
    assert.ok(!foreign.asked.some((a) => new URL(a.url).origin === 'https://evil.example'))
  })
})

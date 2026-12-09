import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  evaluate,
  expectations,
  judge,
  knownMediaHost,
  loadRules,
  MEDIA_HOSTS,
  parseRule,
  ruleMatches,
  samplesFromPayload,
} from './media-noindex-check.mjs'

/*
 * The live payload's media addresses on 2026-12-06 (GET /api/public/viewer/rxps/wine), and the
 * answers plain GETs read that day, before any rule existed: 200 and no X-Robots-Tag on all four.
 */
const PAYLOAD = {
  product: { glbUrl: 'https://media.wear-run.com/rxps-2026-09-28-optimized.glb' },
  selectedColourway: {
    glbUrl: null,
    poster: { url: 'https://media.wear-run.com/rxps-wine-poster.webp' },
    render: { url: 'https://media.wear-run.com/rxps-wine-render.webp' },
  },
}

const rules = loadRules().map(({ rule }) => rule)

test('one rule per zone, each on its own media host, both chosen by the owner', () => {
  assert.deepEqual(rules.map((rule) => parseRule(rule).host).sort(), [
    'media.wear-run.com',
    'media.wear-run.help',
  ])
})

// The fetched hosts are a fixed list, not file text (CodeQL alert 211). This is the test that
// keeps that list and the rule files, the record of what Cloudflare holds, from drifting apart.
test('MEDIA_HOSTS is exactly the hosts the rule files name, one rule each', () => {
  assert.deepEqual([...MEDIA_HOSTS].sort(), rules.map((rule) => parseRule(rule).host).sort())
})

// NEGATIVE CONTROL: a rule file naming any other host must stop the check, not be fetched.
test('a rule naming a host outside MEDIA_HOSTS throws instead of reaching a URL', () => {
  const samples = /** @type {any} */ (samplesFromPayload(PAYLOAD))
  for (const host of ['evil.example', 'media.wear-run.com.evil.example', 'wear-run.com', '']) {
    assert.throws(() => knownMediaHost(host), /not one of the media hosts/)
    const stray = {
      ...rules[0],
      expression: `(http.host eq "${host || 'x'}" and ends_with(lower(http.request.uri.path), ".glb"))`,
    }
    if (host) assert.throws(() => expectations(samples, [stray]), /not one of the media hosts/)
  }
  for (const host of MEDIA_HOSTS) assert.equal(knownMediaHost(host), host)
})

test('each rule sets exactly one header, X-Robots-Tag: noindex, and is switched on', () => {
  for (const rule of rules) {
    assert.equal(rule.action, 'rewrite')
    assert.equal(rule.enabled, true)
    assert.equal(rule.description, 'media: noindex on 3D model files')
    assert.deepEqual(rule.action_parameters, {
      headers: { 'X-Robots-Tag': { operation: 'set', value: 'noindex' } },
    })
  }
})

test('a rule matches the models on its host, in any letter case, and nothing else', () => {
  const [com] = rules.filter((rule) => parseRule(rule).host === 'media.wear-run.com')
  assert.ok(ruleMatches(com, 'media.wear-run.com', '/rxps-2026-09-28-optimized.glb'))
  assert.ok(ruleMatches(com, 'media.wear-run.com', '/KAIZEN.GLB'))
  // NEGATIVE CONTROLS: pictures, look-alike names and the other zone's host are not matched.
  assert.ok(!ruleMatches(com, 'media.wear-run.com', '/rxps-wine-poster.webp'))
  assert.ok(!ruleMatches(com, 'media.wear-run.com', '/rxps-wine-render.webp'))
  assert.ok(!ruleMatches(com, 'media.wear-run.com', '/model.glb.webp'))
  assert.ok(!ruleMatches(com, 'media.wear-run.help', '/rxps-2026-09-28-optimized.glb'))
  assert.ok(!ruleMatches(com, 'wear-run.com', '/rxps-2026-09-28-optimized.glb'))
})

test('a rule switched off matches nothing', () => {
  const off = { ...rules[0], enabled: false }
  assert.ok(!ruleMatches(off, parseRule(off).host, '/a.glb'))
})

// NEGATIVE CONTROL: a rule widened to the whole host would put noindex on every poster.
test('a widened or reworded expression is refused, not guessed at', () => {
  for (const expression of [
    '(http.host eq "media.wear-run.com")',
    '(http.host eq "media.wear-run.com" and http.request.uri.path contains ".glb")',
    '(http.host eq "media.wear-run.com" and ends_with(http.request.uri.path, ".glb"))',
    '(http.host eq "media.wear-run.com" and ends_with(lower(http.request.uri.path), ".glb")) or true',
  ]) {
    assert.throws(() => parseRule({ ...rules[0], expression }), /unrecognised expression/)
  }
})

test('the payload names a model, a poster and a render', () => {
  assert.deepEqual(samplesFromPayload(PAYLOAD), {
    model: 'https://media.wear-run.com/rxps-2026-09-28-optimized.glb',
    poster: 'https://media.wear-run.com/rxps-wine-poster.webp',
    render: 'https://media.wear-run.com/rxps-wine-render.webp',
  })
})

test('separate-file mode: the model is read off the colourway', () => {
  const payload = {
    product: { glbUrl: null },
    selectedColourway: { ...PAYLOAD.selectedColourway, glbUrl: 'https://media.wear-run.com/x.glb' },
  }
  assert.equal(samplesFromPayload(payload).model, 'https://media.wear-run.com/x.glb')
})

test('a payload without a model or a render is an error, never an empty pass', () => {
  assert.ok('error' in samplesFromPayload({ selectedColourway: PAYLOAD.selectedColourway }))
  assert.ok('error' in samplesFromPayload({ product: PAYLOAD.product }))
  assert.ok('error' in samplesFromPayload(null))
})

test('six reads: the three files on both media hosts, noindex wanted on the models only', () => {
  const samples = /** @type {any} */ (samplesFromPayload(PAYLOAD))
  const list = expectations(samples, rules)
  assert.equal(list.length, 6)
  for (const host of ['media.wear-run.com', 'media.wear-run.help']) {
    assert.deepEqual(
      list.filter((e) => new URL(e.url).host === host).map((e) => e.want),
      ['noindex', 'absent', 'absent'],
    )
  }
})

test('the live state of 2026-12-06 (no rule) FAILS on both model lines and nothing else', () => {
  const samples = /** @type {any} */ (samplesFromPayload(PAYLOAD))
  const before = expectations(samples, rules).map((e) => ({ ...e, status: 200, robots: null }))
  const result = evaluate(before)
  assert.equal(result.ok, false)
  assert.deepEqual(result.counts, { pass: 4, fail: 2, inconclusive: 0 })
})

test('the intended state passes: noindex on the models, none on the pictures', () => {
  const samples = /** @type {any} */ (samplesFromPayload(PAYLOAD))
  const after = expectations(samples, rules).map((e) => ({
    ...e,
    status: 200,
    robots: e.want === 'noindex' ? 'noindex' : null,
  }))
  assert.deepEqual(evaluate(after), {
    ok: true,
    lines: evaluate(after).lines,
    counts: { pass: 6, fail: 0, inconclusive: 0 },
  })
})

test('a picture that carries noindex fails: it would leave Google Images', () => {
  const o = {
    url: 'https://media.wear-run.com/rxps-wine-poster.webp',
    want: /** @type {const} */ ('absent'),
    status: 200,
    robots: 'noindex',
  }
  assert.equal(judge(o).verdict, 'fail')
})

/*
 * `none` is a real X-Robots-Tag value ("noindex, nofollow"). The first version printed a missing
 * header as the word `none` and compared to it, so this exact answer PASSED on a poster.
 */
test('a picture answering X-Robots-Tag: none fails: none means noindex, nofollow', () => {
  for (const robots of ['none', 'None', ' none ']) {
    const o = {
      url: 'https://media.wear-run.com/rxps-wine-render.webp',
      want: /** @type {const} */ ('absent'),
      status: 200,
      robots,
    }
    assert.equal(judge(o).verdict, 'fail', robots)
  }
})

test('a picture passes only when the header is missing, and says so', () => {
  const base = { url: 'https://media.wear-run.com/p.webp', want: /** @type {const} */ ('absent') }
  for (const robots of [null, undefined, '']) {
    const result = judge({ ...base, status: 200, robots })
    assert.equal(result.verdict, 'pass')
    assert.match(result.line, /got=absent/)
  }
})

test('a model answering none or nofollow alone fails: the value must be exactly noindex', () => {
  const base = { url: 'https://media.wear-run.com/a.glb', want: /** @type {const} */ ('noindex') }
  for (const robots of ['none', 'nofollow', 'noindex, nofollow', null]) {
    assert.equal(judge({ ...base, status: 200, robots }).verdict, 'fail', String(robots))
  }
  assert.equal(judge({ ...base, status: 200, robots: 'NoIndex' }).verdict, 'pass')
})

test('the header joined from two rules ("noindex, noindex") fails', () => {
  const o = {
    url: 'https://media.wear-run.com/a.glb',
    want: /** @type {const} */ ('noindex'),
    status: 200,
    robots: 'noindex, noindex',
  }
  assert.equal(judge(o).verdict, 'fail')
})

test('a blocked or failed read is inconclusive, and inconclusive is not a pass', () => {
  const base = { url: 'https://media.wear-run.com/a.glb', want: /** @type {const} */ ('noindex') }
  assert.equal(judge({ ...base, status: 403, robots: 'noindex' }).verdict, 'inconclusive')
  assert.equal(judge({ ...base, error: 'timeout' }).verdict, 'inconclusive')
  assert.equal(judge({ ...base, status: 404, robots: 'noindex' }).verdict, 'fail')
  const result = evaluate([{ ...base, status: 403, robots: null }])
  assert.equal(result.ok, false)
})

test('no reads at all is not a pass', () => {
  assert.equal(evaluate([]).ok, false)
})

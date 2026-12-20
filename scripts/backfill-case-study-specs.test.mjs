import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createCmsClient } from './cms-client.mjs'
import { parseArgs, runBackfill, validateSpecUpdates } from './backfill-case-study-specs.mjs'

describe('backfill-case-study-specs', () => {
  it('parses CLI flags with dry-run default', () => {
    const opts = parseArgs(['--input', 'specs.json'])
    assert.equal(opts.input, 'specs.json')
    assert.equal(opts.apply, false)
  })

  it('validates allowed spec fields and rejects unknown keys', () => {
    const valid = validateSpecUpdates({
      'dutch-sports-club-team-kits-and-windbreakers': {
        fabricWeight: '150 GSM interlock / 65 GSM ripstop',
        stitchClass: '4-needle 6-thread flatlock',
        decorationMethod: 'Sublimation',
        aqlLevel: 'AQL 2.5',
        leadTime: '4 weeks',
      },
    })
    assert.equal(valid.length, 1)
    assert.equal(valid[0].patch.aqlLevel, 'AQL 2.5')

    assert.throws(
      () => validateSpecUpdates({ slug: { unknownField: 'value' } }),
      /Unknown field "unknownField"/,
    )
    assert.throws(() => validateSpecUpdates({ slug: { fabricWeight: '   ' } }), /non-empty string/)
  })

  it('runs in dry-run mode without issuing PATCH requests', async () => {
    const calls = []
    const fetchImpl = async (url, init = {}) => {
      calls.push({ url: String(url), method: init.method || 'GET' })
      return new Response(
        JSON.stringify({
          docs: [{ id: 12, slug: 'dutch-sports-club-team-kits-and-windbreakers' }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }

    const client = createCmsClient({
      base: 'https://cms.wear-run.help',
      apply: false,
      fetchImpl,
    })
    const updates = validateSpecUpdates({
      'dutch-sports-club-team-kits-and-windbreakers': { aqlLevel: 'AQL 2.5' },
    })
    const results = await runBackfill({ updates, client })

    assert.equal(calls.length, 1)
    assert.equal(calls[0].method, 'GET')
    assert.equal(results[0].applied, false)
    assert.equal(results[0].id, 12)
  })

  it('sends PATCH and verifies read-back when apply is true', async () => {
    const calls = []
    const fetchImpl = async (url, init = {}) => {
      const method = init.method || 'GET'
      calls.push({ url: String(url), method, body: init.body })
      if (String(url).includes('where[slug][equals]')) {
        return new Response(JSON.stringify({ docs: [{ id: 19 }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      if (method === 'PATCH') {
        return new Response(JSON.stringify({ doc: { id: 19, leadTime: '5 weeks' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({ id: 19, leadTime: '5 weeks' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }

    const client = createCmsClient({
      base: 'https://cms.wear-run.help',
      key: 'secret-key',
      apply: true,
      fetchImpl,
    })
    const updates = validateSpecUpdates({
      'us-activewear-brand-hoodies-and-t-shirts': { leadTime: '5 weeks' },
    })
    const results = await runBackfill({ updates, client })

    assert.equal(calls.length, 3)
    assert.equal(calls[1].method, 'PATCH')
    assert.equal(calls[1].url, 'https://cms.wear-run.help/api/case-studies/19')
    assert.deepEqual(JSON.parse(calls[1].body), { leadTime: '5 weeks' })
    assert.equal(calls[2].method, 'GET')
    assert.equal(results[0].applied, true)
  })
})

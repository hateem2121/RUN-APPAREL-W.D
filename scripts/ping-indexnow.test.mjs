import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildIndexNowPayload, submitIndexNow } from './ping-indexnow.mjs'

describe('IndexNow payload builder', () => {
  it('constructs standard IndexNow format with host, key and keyLocation', () => {
    const payload = buildIndexNowPayload('wear-run.com', 'test-key-123', [
      'https://wear-run.com/',
      'https://wear-run.com/products',
    ])

    assert.equal(payload.host, 'wear-run.com')
    assert.equal(payload.key, 'test-key-123')
    assert.equal(payload.keyLocation, 'https://wear-run.com/test-key-123.txt')
    assert.equal(payload.urlList.length, 2)
    assert.equal(payload.urlList[0], 'https://wear-run.com/')
  })

  it('handles dry-run submission safely without making network calls', async () => {
    const payload = buildIndexNowPayload('wear-run.com', 'test-key-123', ['https://wear-run.com/'])
    const result = await submitIndexNow(payload, { dryRun: true })

    assert.equal(result.ok, true)
    assert.equal(result.status, 200)
    assert.equal(result.message, 'dry-run-ok')
  })
})

describe('a missed ping is a titled warning (audit INF-18)', () => {
  it("writes GitHub's warning command with the title gate-health.mjs looks for", async () => {
    const { INDEXNOW_MISS_TITLE, missAnnotation } = await import('./ping-indexnow.mjs')
    assert.equal(
      missAnnotation('IndexNow answered 429 for 4 URLs'),
      `::warning title=${INDEXNOW_MISS_TITLE}::IndexNow answered 429 for 4 URLs`,
    )
  })

  it('escapes a line break, so a long error cannot end the command early', async () => {
    const { missAnnotation } = await import('./ping-indexnow.mjs')
    assert.equal(
      missAnnotation('a\nb 100%'),
      '::warning title=IndexNow not delivered::a%0Ab 100%25',
    )
  })
})

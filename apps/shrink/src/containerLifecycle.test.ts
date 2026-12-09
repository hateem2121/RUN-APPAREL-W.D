import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  CONTAINER_TIMEOUT_MS,
  SHRINK_CONTAINER_ID,
  sendToShrinkContainer,
} from './containerRuntime'

/**
 * Two defects fixed on 2026-08-30, and the invariant that keeps the first fix safe.
 *
 * 1. THE CONTAINER ID WAS PER-JOB. `getContainer(env.SHRINK, String(job.rawUploadId))`
 *    against `max_instances: 1` meant a second garment arriving while the first
 *    instance was still warm (containers idle ~3 minutes before sleeping) could not
 *    get an instance at all. It failed, retried twice into the same wall, and
 *    dead-lettered WITHOUT EVER BEING ATTEMPTED.
 *
 * 2. `container.fetch()` HAD NO TIMEOUT. A hung container produced no error and no
 *    report — the fetch waited until the queue's 15-minute invocation ceiling killed
 *    it, and the message retried into the same hang. The owner saw a garment that
 *    never appeared, with nothing anywhere saying why.
 *
 * SINCE 9 DEC 2026 THESE CALL THE CODE instead of reading index.ts as text. The name,
 * the request and the timeout moved into `sendToShrinkContainer` (containerRuntime.ts)
 * when the deprecated `@cloudflare/containers` package was removed, and that module loads
 * under plain vitest. A fake namespace records what the queue side actually asks for.
 *
 * ⚠️ THE LAST TEST IS THE IMPORTANT ONE. The shared id is only safe because jobs are
 * serialised, and the fix and its precondition live in DIFFERENT FILES — index.ts and
 * wrangler.jsonc — so nothing else connects them.
 */
const HERE = import.meta.dirname
const INDEX = join(HERE, 'index.ts')
const WRANGLER = join(HERE, '..', 'wrangler.jsonc')

/** A namespace that records every name asked for and every request sent. */
function recordingNamespace() {
  const names: string[] = []
  const requests: Request[] = []
  return {
    names,
    requests,
    getByName(name: string) {
      names.push(name)
      return {
        fetch: async (request: Request) => {
          requests.push(request)
          return new Response('ok')
        },
      }
    },
  }
}

/** The queue's hard invocation ceiling. A timeout at or above it can never fire. */
const QUEUE_INVOCATION_CEILING_MS = 15 * 60 * 1000

describe('shrink container lifecycle', () => {
  it('uses a STABLE container name, not one derived from the job', async () => {
    const namespace = recordingNamespace()
    await sendToShrinkContainer(namespace, { key: 'uploads/a.glb', flags: [] })
    await sendToShrinkContainer(namespace, { key: 'uploads/b.glb', flags: ['--x'] })
    expect(
      namespace.names,
      'Two jobs asked for different containers. With max_instances: 1 that dead-letters ' +
        'the second garment without ever attempting it.',
    ).toEqual([SHRINK_CONTAINER_ID, SHRINK_CONTAINER_ID])
    // The name the old getContainer(env.SHRINK, 'shrink') used, so the same object is reached.
    expect(SHRINK_CONTAINER_ID).toBe('shrink')
  })

  it('index.ts sends every job through that helper, with the SHRINK binding', () => {
    const code = readFileSync(INDEX, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '')
    expect(code).toMatch(/sendToShrinkContainer\(env\.SHRINK, \{/)
    expect(code, 'index.ts reaches the namespace directly again').not.toMatch(/getByName\(/)
  })

  it('passes a timeout to the container fetch — not merely declaring one', async () => {
    // A constant nothing uses is the failure shape this repo keeps recording.
    const namespace = recordingNamespace()
    await sendToShrinkContainer(namespace, { key: 'k', flags: [] }, 1)
    const signal = namespace.requests[0]?.signal
    expect(signal?.aborted).toBe(false)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(signal?.aborted, 'the request carries no working timeout').toBe(true)
  })

  it('times out below the queue ceiling, so the abort is REPORTED not killed', () => {
    expect(CONTAINER_TIMEOUT_MS).toBeGreaterThan(0)
    expect(
      CONTAINER_TIMEOUT_MS,
      'A timeout at or above the queue ceiling can never fire — the platform kills ' +
        'the invocation first, with nothing reported.',
    ).toBeLessThan(QUEUE_INVOCATION_CEILING_MS)
  })

  it('sends the key and flags, and no S3 credentials (2026-12-01)', async () => {
    const namespace = recordingNamespace()
    await sendToShrinkContainer(namespace, { key: 'uploads/x.glb', flags: ['--simplify'] })
    const request = namespace.requests[0] as Request
    expect(request.method).toBe('POST')
    expect(new URL(request.url).pathname).toBe('/shrink')
    expect(await request.json()).toEqual({ key: 'uploads/x.glb', flags: ['--simplify'] })
  })

  it('keeps the consumer serialised — the precondition for sharing one instance', () => {
    const config = readFileSync(WRANGLER, 'utf8')
    const consumer = config.slice(config.indexOf('"consumers"'))
    const concurrency = consumer.match(/"max_concurrency":\s*(\d+)/)?.[1]

    expect(concurrency, 'Could not read max_concurrency — this guard would be inert.').toBeDefined()
    expect(
      Number(concurrency),
      'max_concurrency rose above 1, which makes the SHARED container id in index.ts ' +
        'unsafe: two jobs could reach one instance at once. Either restore it to 1, or ' +
        'give each job its own id AND raise max_instances to match.',
    ).toBe(1)
  })
})

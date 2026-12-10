import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SHRINK_DETAIL, type ShrinkJobMessage, shrinkFlagsFor } from '@run-apparel/shared'
import { INGEST_HOST, openRawObject } from '../container/ingest'
import worker, { IngestGateway, ShrinkContainer } from './index'

/**
 * One queue message, end to end: the real queue handler in index.ts, the real
 * ShrinkContainer Durable Object and the real IngestGateway entrypoint, with only
 * Cloudflare's pieces faked (the container, the namespace, the CMS binding, the bucket).
 *
 * Why this exists: Cloudflare's migration guide (3 Dec 2026) says nothing about Queue
 * consumers, and this Worker is one. The old `Container` class did the start, the wait,
 * the forwarding and the ingest intercept inside a library; on 9 Dec 2026 they became
 * this repo's own code, so the whole path a garment takes through them is run here.
 * index.ts loads in vitest through the `cloudflare:workers` alias in vitest.config.ts.
 */

const RAW_KEY = 'uploads/APEX FLEX PULLOVER.glb'
const RAW_BYTES = new TextEncoder().encode('glTF raw CLO export')
const SHRUNK_BYTES = new TextEncoder().encode('glTF shrunk model')

/** A report every gate in refusals.ts passes, as a healthy container sends it. */
const PASSING_REPORT = {
  ok: true,
  suggestedFilename: 'apex-flex-pullover-optimized.glb',
  sizeBytes: SHRUNK_BYTES.byteLength,
  variants: [],
  warnings: [],
  translucentMaterialCount: 0,
  textureCheck: { version: 1, ok: true, problems: [] },
  text: 'Shrunk report.',
}

function base64(text: string): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(text)))
}

/**
 * The container, as the documented runtime behaves: `start()` returns at once, intercepts
 * are per container, `/health` answers once the server listens. Its `/shrink` does what
 * container/server.ts does first, with the Container's own client: GET the raw export from
 * INGEST_HOST, which only the registered intercept can answer.
 */
function fakeContainer(opts: { diesAtBoot?: boolean; diesMidJob?: boolean } = {}) {
  const events: string[] = []
  const intercepts = new Map<string, Fetcher>()
  let running = false
  const received: { key: string; flags: string[]; raw: string }[] = []

  const container = {
    get running() {
      return running
    },
    start(options?: ContainerStartupOptions) {
      events.push(`start ${JSON.stringify(options)}`)
      running = true
    },
    setInactivityTimeout: async (ms: number) => {
      events.push(`timeout ${ms}`)
    },
    interceptOutboundHttp: async (addr: string, binding: Fetcher) => {
      events.push(`intercept ${addr}`)
      intercepts.set(addr, binding)
    },
    getTcpPort: (port: number) =>
      ({
        fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
          const request = new Request(input, init)
          const { pathname } = new URL(request.url)
          if (pathname === '/health') {
            if (opts.diesAtBoot) {
              running = false
              throw new Error('Network connection lost.')
            }
            return new Response('ok')
          }
          events.push(`port ${port} ${request.method} ${pathname}`)
          if (opts.diesMidJob) {
            running = false
            throw new Error('Network connection lost.')
          }
          const job = (await request.json()) as { key: string; flags: string[] }
          const gateway = intercepts.get(INGEST_HOST)
          const stream = await openRawObject(job.key, async (url, req) => {
            if (!gateway) throw new TypeError('fetch failed')
            return gateway.fetch(new Request(url, req))
          })
          received.push({ ...job, raw: await new Response(stream).text() })
          return new Response(SHRUNK_BYTES, {
            headers: {
              'content-type': 'model/gltf-binary',
              'x-shrink-report': base64(JSON.stringify(PASSING_REPORT)),
            },
          })
        },
      }) as unknown as Fetcher,
  }
  return { container, events, received }
}

/** The CMS behind the service binding: answers what processJob asks, records the writes. */
function fakeCms() {
  const patches: Record<string, unknown>[] = []
  const media: string[] = []
  const CMS = {
    fetch: async (request: Request) => {
      const { pathname } = new URL(request.url)
      if (request.method === 'GET' && pathname.startsWith('/api/raw-uploads/')) {
        return Response.json({ resultGlb: null })
      }
      if (request.method === 'PATCH' && pathname.startsWith('/api/raw-uploads/')) {
        patches.push((await request.json()) as Record<string, unknown>)
        return Response.json({})
      }
      if (request.method === 'POST' && pathname === '/api/media') {
        media.push(await request.text())
        return Response.json({ doc: { id: 501, url: null } })
      }
      return new Response('unexpected', { status: 500 })
    },
  }
  return { CMS, patches, media }
}

function fakeBucket(objects: Record<string, Uint8Array>) {
  return {
    async get(key: string) {
      const bytes = objects[key]
      if (!bytes) return null
      return { size: bytes.byteLength, body: new Response(bytes).body } as unknown as R2ObjectBody
    },
  } as unknown as R2Bucket
}

/** Wires the Durable Object the way the runtime does: one object per name. */
function buildEnv(
  fake: ReturnType<typeof fakeContainer>,
  cms: ReturnType<typeof fakeCms>,
  opts: { abortThrows?: boolean } = {},
) {
  const names: string[] = []
  const aborts: string[] = []
  const env: Record<string, unknown> = {
    CMS: cms.CMS,
    CMS_ORIGIN: 'https://cms.example',
    CMS_ROBOT_API_KEY: 'robot-test-key',
    R2_INGEST: fakeBucket({ [RAW_KEY]: RAW_BYTES }),
  }
  const objects = new Map<string, ShrinkContainer>()
  env.SHRINK = {
    getByName(name: string) {
      names.push(name)
      let object = objects.get(name)
      if (!object) {
        const ctx = {
          container: fake.container,
          exports: {
            IngestGateway: {
              fetch: (request: Request) =>
                new IngestGateway({} as ExecutionContext, env as never).fetch(request),
            },
          },
          blockConcurrencyWhile: (fn: () => Promise<unknown>) => fn(),
          waitUntil: () => {},
          abort: (reason?: string) => {
            aborts.push(String(reason))
            // The real runtime may end the object here rather than return; see the test below.
            if (opts.abortThrows) throw new Error(`Durable Object reset: ${reason}`)
          },
        } as unknown as DurableObjectState
        object = new ShrinkContainer(ctx, env as never)
        objects.set(name, object)
      }
      const target = object
      return { fetch: (request: Request) => target.fetch(request) }
    },
  }
  return { env, names, aborts }
}

function queueMessage(body: ShrinkJobMessage) {
  const outcome: string[] = []
  return {
    outcome,
    message: {
      body,
      attempts: 1,
      ack: () => outcome.push('ack'),
      retry: () => outcome.push('retry'),
    },
  }
}

const JOB: ShrinkJobMessage = {
  rawUploadId: 42,
  filename: 'APEX FLEX PULLOVER.glb',
  prefix: 'uploads',
  rawKey: RAW_KEY,
  targetProductId: null,
}

/**
 * The one Workers behaviour Node lacks on this path. `createMedia` streams the shrunk model
 * to the CMS as a request body (index.ts, `streamMultipart`); workerd accepts a streamed
 * body as it is, Node's fetch throws "RequestInit: duplex option is required when sending
 * a body" (measured here, 9 Dec 2026). Adding `duplex: 'half'` for a stream body only
 * makes Node do what the Workers runtime already does; nothing else about Request changes.
 */
const NodeRequest = globalThis.Request
class WorkersLikeRequest extends NodeRequest {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(
      input,
      // A Request as `init` (containerRuntime's `new Request(url, request)`) is left alone:
      // Node already copies its body, and spreading one would drop its getters.
      init?.body instanceof ReadableStream && !(init instanceof NodeRequest)
        ? ({ ...init, duplex: 'half' } as RequestInit)
        : init,
    )
  }
}
beforeAll(() => vi.stubGlobal('Request', WorkersLikeRequest))
afterAll(() => vi.unstubAllGlobals())

describe('a queue message through the migrated container', () => {
  it('starts the container, reads the raw export through the gateway, and saves the model', async () => {
    const fake = fakeContainer()
    const cms = fakeCms()
    const { env, names } = buildEnv(fake, cms)
    const { message, outcome } = queueMessage(JOB)

    await worker.queue({ queue: 'glb-shrink', messages: [message] } as never, env as never)

    expect(outcome, JSON.stringify(cms.patches)).toEqual(['ack'])
    expect(names).toEqual(['shrink'])
    // The intercept is on the container before it starts, with the Internet on as before.
    expect(fake.events.slice(0, 3)).toEqual([
      `intercept ${INGEST_HOST}`,
      'start {"enableInternet":true}',
      'timeout 180000',
    ])
    // The container got this job's key and flags, and read the real bytes through R2_INGEST.
    expect(fake.received).toEqual([
      { key: RAW_KEY, flags: shrinkFlagsFor(DEFAULT_SHRINK_DETAIL), raw: 'glTF raw CLO export' },
    ])
    // The shrunk bytes reached the CMS, and the upload ends ready, pointing at them.
    expect(cms.media).toHaveLength(1)
    expect(cms.media[0]).toContain('glTF shrunk model')
    expect(cms.patches[0]).toEqual({ status: 'processing' })
    expect(cms.patches).toContainEqual({
      status: 'ready',
      resultGlb: 501,
      report: 'Shrunk report.',
    })
  })

  it('a second job reuses the running container: no second start', async () => {
    const fake = fakeContainer()
    const cms = fakeCms()
    const { env } = buildEnv(fake, cms)
    for (const id of [1, 2]) {
      const { message } = queueMessage({ ...JOB, rawUploadId: id })
      await worker.queue({ queue: 'glb-shrink', messages: [message] } as never, env as never)
    }
    expect(fake.events.filter((e) => e.startsWith('start'))).toHaveLength(1)
    expect(fake.received).toHaveLength(2)
  })

  it('PLANTED FAULT — a container that dies at boot is retried and reported, nothing saved', async () => {
    const fake = fakeContainer({ diesAtBoot: true })
    const cms = fakeCms()
    const { env, aborts } = buildEnv(fake, cms)
    const { message, outcome } = queueMessage(JOB)

    // The two 4 s pauses before the restarts (RESTART_DELAY_MS) run on a fake clock.
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] })
    try {
      const run = worker.queue({ queue: 'glb-shrink', messages: [message] } as never, env as never)
      await vi.advanceTimersByTimeAsync(20_000)
      await run
    } finally {
      vi.useRealTimers()
    }

    expect(outcome).toEqual(['retry'])
    expect(fake.events.filter((e) => e.startsWith('start'))).toHaveLength(3)
    // A lost link resets the object (ctx.abort), so the retry reconnects from scratch.
    expect(aborts).toHaveLength(1)
    expect(cms.media).toEqual([])
    const failure = cms.patches.at(-1) as { status: string; error?: string; report?: string }
    // 'queued' while an automatic retry is still to come (queueDecisions.failureWrite).
    expect(failure.status).toBe('queued')
    expect(JSON.stringify(failure)).toContain(
      'Container returned 503: The shrink container did not start: it stopped 3 times',
    )
  })

  it('PLANTED FAULT — a container that dies mid-job is retried with the reason, nothing saved', async () => {
    const fake = fakeContainer({ diesMidJob: true })
    const cms = fakeCms()
    const { env, aborts } = buildEnv(fake, cms)
    const { message, outcome } = queueMessage(JOB)

    await worker.queue({ queue: 'glb-shrink', messages: [message] } as never, env as never)

    expect(outcome).toEqual(['retry'])
    expect(cms.media).toEqual([])
    expect(JSON.stringify(cms.patches.at(-1))).toContain(
      'Container returned 500: Container suddenly disconnected, try again',
    )
    // Mid-job the old class answered without resetting; so does this.
    expect(aborts).toEqual([])
  })

  it('PLANTED FAULT — if the reset itself throws, the job is still retried with nothing saved', async () => {
    // Whether the real ctx.abort() returns or throws in its caller is not documented on the
    // pages read (spec review, 9 Dec 2026). If it throws, the 503 is never returned and the
    // stub's fetch rejects instead: the outcome must be the same retry.
    const fake = fakeContainer({ diesAtBoot: true })
    const cms = fakeCms()
    const { env, aborts } = buildEnv(fake, cms, { abortThrows: true })
    const { message, outcome } = queueMessage(JOB)

    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] })
    try {
      const run = worker.queue({ queue: 'glb-shrink', messages: [message] } as never, env as never)
      await vi.advanceTimersByTimeAsync(20_000)
      await run
    } finally {
      vi.useRealTimers()
    }

    expect(aborts).toHaveLength(1)
    expect(outcome).toEqual(['retry'])
    expect(cms.media).toEqual([])
    expect((cms.patches.at(-1) as { status: string }).status).toBe('queued')
  })
})

/**
 * The old class kept a Durable Object alarm set while its container ran. The first deploy of
 * this version can therefore find one pending, and it fires into ShrinkContainer.alarm().
 * That handler must exist and must not set another one, or the object wakes for nothing.
 */
describe('a leftover alarm from the old class', () => {
  it('is received, ends, and schedules nothing', async () => {
    const setAlarm: unknown[] = []
    const ctx = {
      container: fakeContainer().container,
      exports: { IngestGateway: { fetch: async () => new Response('') } },
      blockConcurrencyWhile: (fn: () => Promise<unknown>) => fn(),
      waitUntil: () => {},
      abort: () => {},
      storage: { setAlarm: (at: unknown) => setAlarm.push(at) },
    } as unknown as DurableObjectState
    const object = new ShrinkContainer(ctx, {} as never)
    await expect(Promise.resolve(object.alarm())).resolves.toBeUndefined()
    expect(setAlarm).toEqual([])
  })
})

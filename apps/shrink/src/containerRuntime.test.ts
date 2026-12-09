import { describe, expect, it } from 'vitest'
import { INGEST_HOST } from '../container/ingest'
import {
  type ContainerControl,
  INACTIVITY_TIMEOUT_MS,
  MAX_STARTS,
  PROBE_INTERVAL_MS,
  READY_TIMEOUT_MS,
  RESTART_DELAY_MS,
  type RuntimeClock,
  SHRINK_PORT,
  ShrinkContainerRuntime,
} from './containerRuntime'

/**
 * The container's lifecycle, as the deprecated `Container` class ran it until 9 Dec 2026
 * and as containerRuntime.ts now runs it by hand: start, readiness, the 3-minute idle stop,
 * the ingest intercept and recovery. Each test is one thing that class did silently and
 * that the hand-written version could forget; the planted faults show each check can go red.
 *
 * The fake follows the documented runtime (developers.cloudflare.com/containers/api/
 * durable-object-container/, read 9 Dec 2026): `start()` returns before the server listens
 * and throws if a container is already running; `running` is true from `start()` until
 * the container stops; intercepts last until it stops; and a pending `monitor()` holds the
 * object awake for up to 15 minutes, which is why the fake records every call to it.
 */

/** What `/health` does on each probe: answer, or throw (an Error, or anything else). */
type Probe = (attempt: number) => Response | Error | string

function fakeContainer(
  health: Probe = () => new Response('ok'),
  job: (request: Request) => Promise<Response> = async (request) =>
    new Response(`job ${await request.text()}`),
) {
  const events: string[] = []
  let running = false
  let probes = 0
  let monitorCalls = 0
  let gateway: Fetcher | undefined

  const container = {
    get running() {
      return running
    },
    start(options?: ContainerStartupOptions) {
      if (running) throw new Error('Container is already running')
      events.push(`start ${JSON.stringify(options)}`)
      running = true
    },
    /** Never part of ContainerControl; here only so a call to it can be counted. */
    monitor() {
      monitorCalls++
      return new Promise<void>(() => {})
    },
    async setInactivityTimeout(ms: number | bigint) {
      events.push(`timeout ${ms}`)
    },
    async interceptOutboundHttp(addr: string, binding: Fetcher) {
      events.push(`intercept ${addr}`)
      gateway = binding
    },
    getTcpPort(port: number) {
      return {
        fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
          const request = new Request(input, init)
          const url = new URL(request.url)
          events.push(`port ${port} ${request.method} ${url.host}${url.pathname}`)
          if (url.pathname === '/health') {
            const answer = health(probes++)
            if (!(answer instanceof Response)) throw answer
            return answer
          }
          return job(request)
        },
      } as unknown as Fetcher
    },
  }

  return {
    container: container as ContainerControl & { getTcpPort: typeof container.getTcpPort },
    events,
    get probes() {
      return probes
    },
    get monitorCalls() {
      return monitorCalls
    },
    get gateway() {
      return gateway
    },
    /** The container stops, as after the idle timeout or a crash. */
    stop() {
      running = false
    },
  }
}

/** A clock that only moves when the runtime sleeps, so a 60 s wait takes no real time. */
function fakeClock() {
  let now = 0
  const logs: string[] = []
  const sleeps: number[] = []
  const clock: RuntimeClock = {
    now: () => now,
    sleep: async (ms) => {
      sleeps.push(ms)
      now += ms
    },
    log: (message) => logs.push(message),
  }
  return { clock, logs, sleeps }
}

const GATEWAY = { fetch: async () => new Response('gateway') } as unknown as Fetcher

function runtimeFor(fake: ReturnType<typeof fakeContainer>) {
  const { clock, logs, sleeps } = fakeClock()
  const resets: string[] = []
  const runtime = new ShrinkContainerRuntime(
    fake.container,
    () => GATEWAY,
    (reason) => resets.push(reason),
    clock,
  )
  return { runtime, logs, sleeps, resets }
}

describe('start', () => {
  it('registers the ingest intercept BEFORE starting, with the Internet on as before', async () => {
    const fake = fakeContainer()
    const { runtime, logs } = runtimeFor(fake)
    await runtime.ensureReady()
    expect(fake.events.slice(0, 3)).toEqual([
      `intercept ${INGEST_HOST}`,
      'start {"enableInternet":true}',
      `timeout ${INACTIVITY_TIMEOUT_MS}`,
    ])
    expect(fake.gateway).toBe(GATEWAY)
    expect(logs).toContain('shrink container: started')
  })

  it('does not start a container that is already running', async () => {
    const fake = fakeContainer()
    const { runtime } = runtimeFor(fake)
    await runtime.ensureReady()
    await runtime.ensureReady()
    expect(fake.events.filter((e) => e.startsWith('start'))).toHaveLength(1)
  })

  it('shares one start between jobs that arrive together (start() throws if run twice)', async () => {
    const fake = fakeContainer((attempt) =>
      attempt < 3 ? new Error('not listening') : new Response('ok'),
    )
    const { runtime } = runtimeFor(fake)
    await Promise.all([runtime.ensureReady(), runtime.ensureReady(), runtime.ensureReady()])
    expect(fake.events.filter((e) => e.startsWith('start'))).toHaveLength(1)
  })

  it('starts again, with a fresh intercept, after the container stopped', async () => {
    const fake = fakeContainer()
    const { runtime } = runtimeFor(fake)
    await runtime.ensureReady()
    fake.stop()
    await runtime.ensureReady()
    expect(fake.events.filter((e) => e.startsWith('start'))).toHaveLength(2)
    expect(fake.events.filter((e) => e.startsWith('intercept'))).toHaveLength(2)
  })
})

describe('readiness', () => {
  it('waits for /health to answer 200 before it lets a job through', async () => {
    const fake = fakeContainer((attempt) =>
      attempt < 4 ? new Error('connection refused') : new Response('ok'),
    )
    const { runtime } = runtimeFor(fake)
    await runtime.ensureReady()
    expect(fake.probes).toBe(5)
    expect(fake.events).toContain(`port ${SHRINK_PORT} GET container/health`)
  })

  it('PLANTED FAULT — a server that answers but not 200 is not ready, and says so', async () => {
    const fake = fakeContainer(() => new Response('starting', { status: 503 }))
    const { runtime } = runtimeFor(fake)
    await expect(runtime.ensureReady()).rejects.toThrow(
      `did not answer on port ${SHRINK_PORT} within ${READY_TIMEOUT_MS / 1000} s (/health answered 503)`,
    )
    // Polled for the whole budget at the old class's interval, not given up on early.
    expect(fake.probes).toBe(READY_TIMEOUT_MS / PROBE_INTERVAL_MS + 1)
  })

  it('PLANTED FAULT — a container that keeps dying fails after MAX_STARTS, 8 s of retries', async () => {
    // Every probe fails and the container is gone after it, as on an exit at boot.
    const fake = fakeContainer(() => {
      fake.stop()
      return new Error('exit code 1')
    })
    const { runtime, sleeps } = runtimeFor(fake)
    await expect(runtime.ensureReady()).rejects.toThrow(
      `stopped ${MAX_STARTS} times before answering (exit code 1)`,
    )
    expect(fake.events.filter((e) => e.startsWith('start'))).toHaveLength(MAX_STARTS)
    // The old class retried allocation for about 8 s; two pauses before the two restarts.
    expect(sleeps.filter((ms) => ms === RESTART_DELAY_MS)).toHaveLength(MAX_STARTS - 1)
    expect(RESTART_DELAY_MS * (MAX_STARTS - 1)).toBeGreaterThanOrEqual(8_000)
  })

  it('a failed wait can be retried by the next job', async () => {
    let healthy = false
    const fake = fakeContainer(() => (healthy ? new Response('ok') : new Error('refused')))
    const { runtime } = runtimeFor(fake)
    await expect(runtime.ensureReady()).rejects.toThrow('refused')
    healthy = true
    await expect(runtime.ensureReady()).resolves.toBeUndefined()
  })
})

describe('idle stop', () => {
  it('sets the old 3-minute sleepAfter as the inactivity timeout on every start', () => {
    expect(INACTIVITY_TIMEOUT_MS).toBe(180_000)
  })

  it('renews it on every job that finds the container running', async () => {
    const fake = fakeContainer()
    const { runtime } = runtimeFor(fake)
    await runtime.ensureReady()
    await runtime.ensureReady()
    expect(fake.events.filter((e) => e === `timeout ${INACTIVITY_TIMEOUT_MS}`)).toHaveLength(2)
  })

  it('a restarted object re-arms a running container: timeout and intercept again', async () => {
    const fake = fakeContainer()
    await runtimeFor(fake).runtime.ensureReady()
    fake.events.length = 0
    // A new runtime is what a deploy gives: a new object, the same running container.
    await runtimeFor(fake).runtime.wake()
    expect(fake.events).toEqual([`timeout ${INACTIVITY_TIMEOUT_MS}`, `intercept ${INGEST_HOST}`])
  })

  it('wake does nothing when the container is not running', async () => {
    const fake = fakeContainer()
    await runtimeFor(fake).runtime.wake()
    expect(fake.events).toEqual([])
  })

  it('never leaves a monitor() pending: that would hold the container up to 15 more minutes', async () => {
    // Spec review, 9 Dec 2026: "A pending monitor can keep the Durable Object active for up
    // to 15 minutes", and the inactivity timeout only starts once the object is inactive.
    const fake = fakeContainer()
    const { runtime } = runtimeFor(fake)
    await runtime.ensureReady()
    fake.stop()
    await runtime.forward(new Request('http://shrink-container/shrink', { method: 'POST' }))
    await runtimeFor(fake).runtime.wake()
    expect(fake.monitorCalls).toBe(0)
  })
})

describe('forward', () => {
  it('sends the job to port 8080 as plain http, body and method kept', async () => {
    const fake = fakeContainer()
    const { runtime } = runtimeFor(fake)
    const res = await runtime.forward(
      new Request('https://shrink-container/shrink', { method: 'POST', body: '{"key":"k"}' }),
    )
    expect(await res.text()).toBe('job {"key":"k"}')
    expect(fake.events).toContain(`port ${SHRINK_PORT} POST container/shrink`)
  })

  it('PLANTED FAULT — a container that never gets ready answers 503 with the reason', async () => {
    // A thrown non-Error, as a runtime can throw: the reason must still read as text.
    const fake = fakeContainer(() => 'socket closed')
    const { runtime, resets } = runtimeFor(fake)
    const res = await runtime.forward(new Request('http://shrink-container/shrink'))
    expect(res.status).toBe(503)
    expect(await res.text()).toBe(
      `The shrink container did not start: it did not answer on port ${SHRINK_PORT} within ` +
        `${READY_TIMEOUT_MS / 1000} s (socket closed).`,
    )
    expect(fake.events.some((e) => e.includes('POST'))).toBe(false)
    // An ordinary failure does not reset the object.
    expect(resets).toEqual([])
  })

  it('PLANTED FAULT — a lost link to the container service resets the object, as the old class did', async () => {
    const fake = fakeContainer(() => new Error('Network connection lost.'))
    const { runtime, resets } = runtimeFor(fake)
    const res = await runtime.forward(new Request('http://shrink-container/shrink'))
    expect(res.status).toBe(503)
    expect(await res.text()).toMatch(/did not start: .*Network connection lost/)
    expect(resets).toHaveLength(1)
    expect(resets[0]).toMatch(/Network connection lost/)
  })

  it('PLANTED FAULT — a container that drops mid-job answers 500 in the old words', async () => {
    const lost = fakeContainer(undefined, async () => {
      throw new Error('Network connection lost.')
    })
    const lostRes = await runtimeFor(lost).runtime.forward(new Request('http://c/shrink'))
    expect(lostRes.status).toBe(500)
    expect(await lostRes.text()).toBe('Container suddenly disconnected, try again')

    const crashed = fakeContainer(undefined, async () => {
      throw new Error('out of memory')
    })
    const crashedRes = await runtimeFor(crashed).runtime.forward(new Request('http://c/shrink'))
    expect(crashedRes.status).toBe(500)
    expect(await crashedRes.text()).toBe('Error proxying request to container: out of memory')
  })
})

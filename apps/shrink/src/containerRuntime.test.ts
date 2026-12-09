import { describe, expect, it } from 'vitest'
import { INGEST_HOST } from '../container/ingest'
import {
  type ContainerControl,
  INACTIVITY_TIMEOUT_MS,
  MAX_STARTS,
  PROBE_INTERVAL_MS,
  READY_TIMEOUT_MS,
  type RuntimeClock,
  SHRINK_PORT,
  ShrinkContainerRuntime,
} from './containerRuntime'

/**
 * The container's lifecycle, as the deprecated `Container` class ran it until 9 Dec 2026
 * and as containerRuntime.ts now runs it by hand: start, readiness, the 3-minute idle stop,
 * and the ingest intercept. Each test is one thing that class did silently and that the
 * hand-written version could forget; the planted faults show each check can go red.
 *
 * The fake follows the documented runtime (developers.cloudflare.com/containers/api/
 * durable-object-container/, read 9 Dec 2026): `start()` returns before the server listens
 * and throws if a container is already running; `running` is true from `start()` until
 * the container stops; `monitor()` settles when it stops; intercepts last until it stops.
 */

/** What `/health` does on each probe: answer, or throw (an Error, or anything else). */
type Probe = (attempt: number) => Response | Error | string

function fakeContainer(health: Probe = () => new Response('ok')) {
  const events: string[] = []
  let running = false
  let probes = 0
  let gateway: Fetcher | undefined
  const exits: ((reason: Error | undefined) => void)[] = []

  const container: ContainerControl = {
    get running() {
      return running
    },
    start(options) {
      if (running) throw new Error('Container is already running')
      events.push(`start ${JSON.stringify(options)}`)
      running = true
    },
    monitor() {
      return new Promise<void>((resolve, reject) => {
        exits.push((reason) => (reason ? reject(reason) : resolve()))
      })
    },
    async setInactivityTimeout(ms) {
      events.push(`timeout ${ms}`)
    },
    async interceptOutboundHttp(addr, binding) {
      events.push(`intercept ${addr}`)
      gateway = binding
    },
    getTcpPort(port) {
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
          return new Response(`job ${await request.text()}`, { status: 200 })
        },
      } as unknown as Fetcher
    },
  }

  return {
    container,
    events,
    get probes() {
      return probes
    },
    get gateway() {
      return gateway
    },
    /** The container stops, as after the idle timeout or a crash. */
    stop(reason?: Error) {
      running = false
      for (const exit of exits.splice(0)) exit(reason)
    },
  }
}

/** A clock that only moves when the runtime sleeps, so a 60 s wait takes no real time. */
function fakeClock() {
  let now = 0
  const logs: string[] = []
  const clock: RuntimeClock = {
    now: () => now,
    sleep: async (ms) => {
      now += ms
    },
    log: (message) => logs.push(message),
  }
  return { clock, logs }
}

const GATEWAY = { fetch: async () => new Response('gateway') } as unknown as Fetcher

function runtimeFor(fake: ReturnType<typeof fakeContainer>) {
  const { clock, logs } = fakeClock()
  return { runtime: new ShrinkContainerRuntime(fake.container, () => GATEWAY, clock), logs }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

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
    await settle()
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

  it('PLANTED FAULT — a container that keeps stopping fails after MAX_STARTS, with why', async () => {
    const fake = fakeContainer(() => new Error('connection refused'))
    const { runtime } = runtimeFor(fake)
    // Each probe that fails is followed by the container dying, as on an exit at boot.
    const realFetch = fake.container.getTcpPort
    fake.container.getTcpPort = (port) => {
      const fetcher = realFetch(port)
      return {
        fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
          try {
            return await fetcher.fetch(input, init)
          } finally {
            fake.stop(Object.assign(new Error('exit code 1'), { exitCode: 1 }))
            await settle()
          }
        },
      } as unknown as Fetcher
    }
    await expect(runtime.ensureReady()).rejects.toThrow(
      `stopped ${MAX_STARTS} times before answering (exit code 1)`,
    )
    expect(fake.events.filter((e) => e.startsWith('start'))).toHaveLength(MAX_STARTS)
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

  it('logs how the container stopped (monitor), for exit and for error', async () => {
    const fake = fakeContainer()
    const { runtime, logs } = runtimeFor(fake)
    await runtime.ensureReady()
    fake.stop()
    await settle()
    await runtime.ensureReady()
    fake.stop(new Error('out of memory'))
    await settle()
    expect(logs).toContain('shrink container: exited')
    expect(logs).toContain('shrink container: stopped with an error: out of memory')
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
    const { runtime } = runtimeFor(fake)
    const res = await runtime.forward(new Request('http://shrink-container/shrink'))
    expect(res.status).toBe(503)
    expect(await res.text()).toBe(
      `The shrink container did not start: it did not answer on port ${SHRINK_PORT} within ` +
        `${READY_TIMEOUT_MS / 1000} s (socket closed).`,
    )
    expect(fake.events.some((e) => e.includes('POST'))).toBe(false)
  })
})

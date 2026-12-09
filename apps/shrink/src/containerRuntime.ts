/**
 * How the shrink Worker starts, waits for, feeds and lets go of its Container.
 *
 * ⚠️ THIS REPLACED `@cloudflare/containers` ON 9 DEC 2026. That package's `Container` class
 * did all of it for us, and Cloudflare deprecated it: it is maintained through 31 Dec 2026
 * and gets no updates after ("Cloudflare Containers, rebuilt to scale agent sandboxes",
 * 30 Sep 2026; the migration guide, developers.cloudflare.com/containers/guides/
 * migrate-to-durable-object-container-api/, dated 3 Dec 2026, read 9 Dec 2026). What it
 * did silently is written out below, one behaviour at a time, each with the old value:
 *
 * | The old class                              | Here                                        |
 * |--------------------------------------------|---------------------------------------------|
 * | `defaultPort = 8080`, `fetch()` forwarding | `getTcpPort(SHRINK_PORT).fetch()`           |
 * | starts the container on the first request  | `ensureReady()`, one shared startup promise |
 * | waits for the port (a `ping` fetch)        | polls the server's own `GET /health`        |
 * | `enableInternet = true` by default         | `start({ enableInternet: true })`           |
 * | `sleepAfter = '3m'`                        | `setInactivityTimeout(INACTIVITY_TIMEOUT_MS)`, and no pending `monitor()` |
 * | `outboundByHost` + `ContainerProxy` export | `interceptOutboundHttp(INGEST_HOST, …)`     |
 * | `getContainer(SHRINK, 'shrink')`           | `SHRINK.getByName('shrink')`, same object   |
 *
 * Kept OUT of index.ts so plain vitest can load it with a fake container: index.ts
 * imports `cloudflare:workers`, which only the Workers runtime provides. The class in
 * index.ts only hands this module `ctx.container` and the gateway entrypoint.
 *
 * Nothing here touches the image, the Container's own code or the pipeline, so the same
 * raw export should still produce the same file. The check the owner chose on 9 Dec 2026:
 * one raw CLO export through the live robot just before the merge, the same export again
 * after the deploy, pass = byte-identical GLBs and unchanged print crops (judged by the
 * rendered print, not by file size). Its result is recorded on the pull request.
 */
import { INGEST_HOST } from '../container/ingest'

/**
 * One container instance, shared by every job.
 *
 * `wrangler.jsonc` sets `max_instances: 1`, and the queue consumer sets
 * `max_concurrency: 1`, so jobs are serialised and a shared instance is never asked
 * to run two at once. Using the job id here instead — as this did until 2026-08-30 —
 * meant a second garment arriving while the first instance was still warm could not
 * get an instance at all, and dead-lettered without ever being attempted.
 *
 * ⚠️ THE SAME NAME AS BEFORE 9 DEC 2026, ON PURPOSE. `getContainer(env.SHRINK, 'shrink')`
 * was `SHRINK.get(SHRINK.idFromName('shrink'))` (the old package's dist/lib/utils.js), and
 * `getByName('shrink')` reaches that same Durable Object and its storage. A new name would
 * start a second object beside the old one, against `max_instances: 1`.
 */
export const SHRINK_CONTAINER_ID = 'shrink'

/**
 * Ceiling on one container run, comfortably under the queue's own 15-minute
 * invocation limit so the abort lands in this Worker's catch rather than being
 * killed by the platform with nothing reported.
 *
 * The measured worst case is far below it: a 1.31 GB CLO export took 32.5 s through
 * the whole pipeline. This is a hang detector, not a budget.
 */
export const CONTAINER_TIMEOUT_MS = 600_000

/** The port `container/server.ts` listens on (its `PORT`), and the Dockerfile's `EXPOSE`. */
export const SHRINK_PORT = 8080

/**
 * How long the container keeps running once nothing is asking it for anything. The old
 * class's `sleepAfter = '3m'`: a shrink is a few minutes at most, so let the instance
 * sleep soon after and pay only for active time.
 */
export const INACTIVITY_TIMEOUT_MS = 3 * 60 * 1000

/**
 * How long a cold container may take to answer `/health` before the job fails and the
 * queue retries it (30 s later, `retry_delay` in wrangler.jsonc). The old class gave up
 * after about 8 s to get an instance plus 20 s for the port (its
 * `TIMEOUT_TO_GET_CONTAINER_MS` and `TIMEOUT_TO_GET_PORTS_MS`); one minute covers both,
 * and still leaves nine of `CONTAINER_TIMEOUT_MS`'s ten minutes for the shrink.
 */
export const READY_TIMEOUT_MS = 60_000

/** One `/health` probe; the old class used the same 5 s (`PING_TIMEOUT_MS`). */
export const PROBE_TIMEOUT_MS = 5_000

/** Pause between probes; the old class's `INSTANCE_POLL_INTERVAL_MS`. */
export const PROBE_INTERVAL_MS = 300

/**
 * How many times one readiness wait may call `start()`. Cloudflare's guide: "A container
 * can be temporarily unavailable after `signal()` or `destroy()`. Retry allocation before
 * checking port readiness." Three, then the job fails and the queue's own retry takes over.
 */
export const MAX_STARTS = 3

/**
 * The pause before a SECOND or third start. Without it the three starts could all land
 * within a second of each other, which is a shorter window than the old class gave an
 * instance to free up: it retried allocation for about 8 s (`TIMEOUT_TO_GET_CONTAINER_MS`).
 * Two pauses of 4 s give the same 8 s (spec review, 9 Dec 2026).
 */
export const RESTART_DELAY_MS = 4_000

/**
 * The error the Workers runtime gives when the object's link to the container service is
 * broken. The old class answered it by resetting the Durable Object (`this.ctx.abort()`),
 * "so it retries to reconnect from scratch" — the same object kept in memory keeps the same
 * broken link, and all three queue attempts would hit it (its dist/lib/container.js).
 */
const CONNECTION_LOST = 'Network connection lost'

/**
 * The parts of `ctx.container` this module uses, so a test can stand in for it.
 *
 * ⚠️ `monitor()` IS LEFT OUT ON PURPOSE (spec review, 9 Dec 2026). Cloudflare: "A pending
 * `monitor()` call prevents eviction until the container exits or for up to 15 minutes",
 * and "the inactivity timeout starts after the Durable Object becomes inactive, not … after
 * the last HTTP request" (the API reference and the status-hooks example, read 9 Dec 2026).
 * A monitor kept pending to log exits would therefore stretch the 3-minute idle stop to as
 * much as 15 + 3 minutes of a standard-4 container after every job. The old class stopped
 * the container itself 3 minutes after the last request; here the timeout must be the only
 * thing that decides. Its lifecycle hooks were never overridden, so nothing is lost.
 * containerRuntime.test.ts fails if `monitor()` is ever called.
 */
export type ContainerControl = Pick<
  Container,
  'running' | 'start' | 'getTcpPort' | 'setInactivityTimeout' | 'interceptOutboundHttp'
>

/** Waiting and logging, injected so a test runs the whole readiness loop in milliseconds. */
export interface RuntimeClock {
  now(): number
  sleep(ms: number): Promise<void>
  log(message: string): void
}

const realClock: RuntimeClock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log: (message) => console.log(message),
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * The Durable Object's half: the container itself. One per Durable Object instance;
 * index.ts builds it in the constructor.
 */
export class ShrinkContainerRuntime {
  /** The startup in progress, shared by every request that arrives while it runs. */
  private starting: Promise<void> | undefined

  constructor(
    private readonly container: ContainerControl,
    /**
     * The `IngestGateway` entrypoint (`ctx.exports.IngestGateway` in index.ts). A function,
     * not a value, so it is read when an intercept is registered: after a deploy that is
     * the new version's entrypoint, not the one the object was built with.
     */
    private readonly gateway: () => Fetcher,
    /** Resets the Durable Object (`ctx.abort` in index.ts); see CONNECTION_LOST. */
    private readonly resetObject: (reason: string) => void,
    private readonly clock: RuntimeClock = realClock,
  ) {}

  /**
   * For the Durable Object's constructor. A Durable Object that restarts (after every
   * deploy) "starts without" an inactivity timeout, while its container may still be
   * running from before; the guide says to set the timeout again then. The ingest intercept
   * is registered again too, so the running container reaches THIS version's gateway; the
   * old class did the same (`applyOutboundInterception` in its constructor). Registering a
   * target again replaces its handler and uses no new intercept entries.
   */
  async wake(): Promise<void> {
    if (!this.container.running) return
    await this.container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS)
    await this.container.interceptOutboundHttp(INGEST_HOST, this.gateway())
  }

  /**
   * Start the container if it is not running and wait until `/health` answers 200.
   *
   * Requests that arrive while a start is in progress share it (`starting`), so two never
   * call `start()` at once — `start()` throws when a container is already running. The
   * promise is cleared when it settles, so the NEXT job checks again: a container that
   * stopped in between is started again, and a failed start can be retried.
   */
  ensureReady(): Promise<void> {
    this.starting ??= this.startAndWait().finally(() => {
      this.starting = undefined
    })
    return this.starting
  }

  /**
   * Forward one request to the shrink server inside the container.
   *
   * Every failure comes back as a 5xx with the reason, never as a bare exception, as the
   * old class's `containerFetch` did: `containerFailureError` (containerFailure.ts) puts the
   * text in the owner's report and the queue retries, because the status is not the 422
   * refusal. The texts for a container that drops mid-job are the old class's own.
   */
  async forward(request: Request): Promise<Response> {
    try {
      await this.ensureReady()
    } catch (error) {
      const reason = messageOf(error)
      if (reason.includes(CONNECTION_LOST)) {
        // Reset AFTER the answer is built: the runtime may end this object as it resets.
        const answer = new Response(`The shrink container did not start: ${reason}`, {
          status: 503,
        })
        this.clock.log('shrink container: link lost while starting; resetting the object')
        this.resetObject(`shrink container: ${reason}`)
        return answer
      }
      return new Response(`The shrink container did not start: ${reason}`, { status: 503 })
    }
    const url = new URL(request.url)
    url.protocol = 'http:'
    url.host = 'container'
    try {
      return await this.container.getTcpPort(SHRINK_PORT).fetch(new Request(url, request))
    } catch (error) {
      const reason = messageOf(error)
      // A container that crashes or runs out of memory mid-shrink lands here.
      return new Response(
        reason.includes(CONNECTION_LOST)
          ? 'Container suddenly disconnected, try again'
          : `Error proxying request to container: ${reason}`,
        { status: 500 },
      )
    }
  }

  private async startAndWait(): Promise<void> {
    const deadline = this.clock.now() + READY_TIMEOUT_MS
    let starts = 0
    let lastProblem = 'no answer yet'

    if (this.container.running) {
      // Renewed on every job, as the old class renewed `sleepAfter` on every request.
      await this.container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS)
    }

    for (;;) {
      if (!this.container.running) {
        if (starts >= MAX_STARTS) {
          throw new Error(`it stopped ${starts} times before answering (${lastProblem}).`)
        }
        if (starts > 0) await this.clock.sleep(RESTART_DELAY_MS)
        starts++
        await this.start()
      }

      try {
        const res = await this.container
          .getTcpPort(SHRINK_PORT)
          .fetch('http://container/health', { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) })
        await res.body?.cancel()
        if (res.ok) return
        lastProblem = `/health answered ${res.status}`
      } catch (error) {
        lastProblem = messageOf(error)
      }

      if (this.clock.now() >= deadline) {
        throw new Error(
          `it did not answer on port ${SHRINK_PORT} within ${READY_TIMEOUT_MS / 1000} s (${lastProblem}).`,
        )
      }
      await this.clock.sleep(PROBE_INTERVAL_MS)
    }
  }

  /**
   * One start. The intercept goes FIRST: an intercept lasts only as long as the container
   * it was registered on, and the Container's very first request is the GET of the raw
   * export from INGEST_HOST (container/ingest.ts). Without it that GET goes nowhere and
   * every job fails at the read.
   *
   * `enableInternet: true` keeps what the old class did by default ("The Container class
   * allows Internet access by default. start() does not"). Turning it off would change what
   * the Container can reach, and that is a separate decision from this migration.
   */
  private async start(): Promise<void> {
    await this.container.interceptOutboundHttp(INGEST_HOST, this.gateway())
    this.container.start({ enableInternet: true })
    await this.container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS)
    this.clock.log('shrink container: started')
  }
}

/** The Worker's half: the queue consumer hands one job to the shared container. */
export interface ShrinkNamespace {
  getByName(name: string): { fetch(request: Request): Promise<Response> }
}

export function sendToShrinkContainer(
  namespace: ShrinkNamespace,
  job: { key: string; flags: string[] },
  timeoutMs: number = CONTAINER_TIMEOUT_MS,
): Promise<Response> {
  // ⚠️ A STABLE NAME, NOT `job.rawUploadId`: see SHRINK_CONTAINER_ID above.
  return namespace.getByName(SHRINK_CONTAINER_ID).fetch(
    new Request('http://shrink-container/shrink', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // ⚠️ NO `s3` CREDENTIALS SINCE 2026-12-01. The Container read the raw export with
      // the S3 key pair of a read-only R2 token, passed here per job from two Worker
      // secrets. The token was removed in key clean-ups twice while its secrets stayed
      // put — "R2 User Token" (2026-08-31; every job failed 401 on 2026-09-04, then the
      // dead-letter queue) and `shrink-robot-ingest-read` (on neither key list on
      // 2026-12-01; no garment had run since 25 Oct, so nothing had failed yet). A
      // Worker secret's value cannot be read back, so nothing on the Cloudflare side can
      // show that a key is in use here. Now the Container GETs `INGEST_HOST`, and the
      // intercept registered in `ShrinkContainerRuntime.start` answers it from the
      // `R2_INGEST` binding: no key exists to lose. Do not bring the S3 path back to "fix"
      // a read error; see container/ingest.ts.
      body: JSON.stringify({ key: job.key, flags: job.flags }),
      // ⚠️ NO TIMEOUT UNTIL 2026-08-30. A container that hung produced no error and
      // no report: the fetch simply waited until the queue's own 15-minute ceiling
      // killed the invocation, at which point the message retried into the same hang.
      // The owner saw nothing — not a failure, not an alert, just a garment that
      // never appeared. Ten minutes sits comfortably under that ceiling, so the
      // abort throws into the queue handler's catch and the failure is REPORTED instead.
      signal: AbortSignal.timeout(timeoutMs),
    }),
  )
}

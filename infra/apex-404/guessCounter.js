/**
 * A STRICT count of guesses, one Durable Object per visitor address (owner's choice, 30 Nov 2026).
 *
 * WHY. The Workers rate-limit binding (GUESS_LIMIT, index.js) counts per Cloudflare location and
 * syncs in the background, and Cloudflare says so: "Requests can exceed your configured limit"
 * (developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/, read 30 Nov 2026). Measured
 * live the same day from one Mac: the first ~80 wrong codes all got through, and after the brake
 * engaged about 1 in 3 still did (154 of 350 in 45 s). The same page names Durable Objects for "one
 * strict limit across all locations": every request for one visitor reaches the SAME object, which
 * runs one request at a time, so its count cannot lag.
 *
 * It decides ALONE on the link paths (index.js says why the binding is not asked there); the
 * binding is the fallback when this object is missing, and the health address's limit.
 *
 * WHAT IS KEPT. Only `{ start, total }` for the current minute, under a name that is an HMAC of
 * the visitor's address keyed with the link secrets and the day (index.js), never the address. An alarm two windows after the
 * window starts deletes everything (Cloudflare's "Durable Object Time To Live" example, updated
 * 12 Oct 2026), so a visitor who stops leaves nothing behind.
 *
 * A PLAIN CLASS, not `extends DurableObject`: Cloudflare runs a class with `fetch(request)` and the
 * state's `storage` (Miniflare's Durable Objects page shows the same shape), and a plain class
 * needs no `cloudflare:workers` import, so the Node unit tests run this exact code.
 */

/** Units allowed per window. A wrong code costs 20 (index.js), so 15 wrong codes a minute; a right
 * code costs nothing and only looks (weight 0). */
export const GUESS_BUDGET = 300
export const GUESS_WINDOW_MS = 60_000

export class GuessCounter {
  /** @param {{ storage: DurableObjectStorage }} state */
  constructor(state) {
    this.storage = state.storage
  }

  /**
   * `POST https://guess-counter/charge?w=<units>` → 200 within the budget, 429 over it. The address
   * is internal and holds no code; the Worker's request is never passed through. `w=0` only LOOKS:
   * a right code is refused while the window is over budget, and never spends any of it.
   *
   * @param {Request} request
   */
  async fetch(request) {
    const weight = Number(new URL(request.url).searchParams.get('w'))
    if (!Number.isInteger(weight) || weight < 0 || weight > GUESS_BUDGET) {
      return new Response('bad weight', { status: 400 })
    }
    const now = Date.now()
    /** @type {{ start: number, total: number } | undefined} */
    let window = await this.storage.get('window')
    const live = !!window && now - window.start < GUESS_WINDOW_MS
    // ⚠️ PAST THE BUDGET, EVERY ANSWER IS THE SAME WORK: one read, no write, whatever the weight.
    // A wrong code that still wrote would answer its 429 a little later than a right code's, and
    // timing many refused requests could tell the two apart (spec review, 30 Nov 2026). The window
    // is fixed from its first charge, so not counting refused tries changes nothing.
    if (live && window.total > GUESS_BUDGET) return new Response('over', { status: 429 })
    if (weight === 0) return new Response('ok', { status: 200 })
    if (!live) {
      window = { start: now, total: 0 }
      await this.storage.setAlarm(now + 2 * GUESS_WINDOW_MS)
    }
    window.total += weight
    await this.storage.put('window', window)
    const over = window.total > GUESS_BUDGET
    return new Response(over ? 'over' : 'ok', { status: over ? 429 : 200 })
  }

  /** Two windows after the last one started: nothing worth keeping is left. */
  async alarm() {
    await this.storage.deleteAll()
  }
}

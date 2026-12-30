import type { Payload } from 'payload'

/**
 * A database read that Cloudflare refused for a moment is asked again (30 Dec 2026).
 *
 * Sentry held 46 failed reads for the 30 days before: 42 "Currently processing a long-running export"
 * (the backup before each release, about 3 seconds), 2 lost connections and 2 broken streams. A page
 * drawn in that moment had no garments, and a garment page's data was answered 500. D1 repeats a
 * read twice by itself ("Retry queries", read that day), but at once, so it does not outlast a backup.
 *
 * ⚠️ READS ONLY. A save whose answer was lost may have been stored, and repeating it would store it twice.
 */
const PASSING =
  /long-running export|Network connection lost|disconnected prematurely|object to be reset|because its code was updated|transient issue|D1_ERROR: internal error/

/** 4 seconds in all: past the backup, and inside the 8 a garment page waits for one answer. */
export const WAITS_MS: readonly number[] = [300, 700, 1200, 1800]

function willPass(error: unknown): boolean {
  // Drizzle wraps D1's own message, which travels as `cause`.
  for (let each = error; each instanceof Error; each = each.cause)
    if (PASSING.test(each.message)) return true
  return false
}

async function askAgain<T>(read: () => Promise<T>): Promise<T> {
  for (const wait of WAITS_MS) {
    try {
      return await read()
    } catch (error) {
      if (!willPass(error)) throw error
      await new Promise((resolve) => setTimeout(resolve, wait))
    }
  }
  return read()
}

/** Payload's two reads, each asked again when the database will be back in a moment. */
export function patientReader(
  payload: Pick<Payload, 'find' | 'findGlobal'>,
): Pick<Payload, 'find' | 'findGlobal'> {
  return {
    find: ((args: Parameters<Payload['find']>[0]) =>
      askAgain(() => payload.find(args))) as Payload['find'],
    findGlobal: ((args: Parameters<Payload['findGlobal']>[0]) =>
      askAgain(() => payload.findGlobal(args))) as Payload['findGlobal'],
  }
}

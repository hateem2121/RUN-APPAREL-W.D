/**
 * How the Container reads the raw CLO export, since 2026-12-01: it asks the shrink Worker.
 *
 * ⚠️ IT USED A KEY UNTIL 2026-12-01, AND THE KEY KEPT DISAPPEARING. The Worker passed the
 * S3 credentials of a read-only R2 token in every job, and this file's predecessor signed
 * a GET to R2 with them. Twice the token went away in a key clean-up while its secrets
 * stayed on the Worker: "R2 User Token" on 2026-08-31 (every job failed 401 on
 * 2026-09-04, three tries then the dead-letter queue), and `shrink-robot-ingest-read`,
 * found on neither of Cloudflare's key lists on 2026-12-01. Nothing on the Cloudflare side
 * can show that a Worker secret was made from a key, so a clean-up cannot see this use.
 *
 * Now the Container makes a plain HTTP GET to `INGEST_HOST`, a name that exists nowhere on
 * the internet. Cloudflare's outbound interception hands the request to the Worker
 * (`ShrinkContainer.outboundByHost` in `src/index.ts`), which reads the object through its
 * own `R2_INGEST` binding (`src/ingestGateway.ts`). No key exists, so none can expire.
 * Pattern: developers.cloudflare.com/containers/configuration/workers-connections/
 * (updated 2026-11-09, read 2026-12-01).
 *
 * Pure and free of node: imports so `src/ingestGateway.test.ts` can run it against the
 * real gateway: `server.ts` cannot be imported by a test (it listens at import time).
 */

/** The virtual host the Worker answers. Not a real domain: without the intercept it fails. */
export const INGEST_HOST = 'ingest.r2'

/** The URL for one ingest key, each path segment encoded and the slashes kept. */
export function ingestObjectUrl(key: string): string {
  return `http://${INGEST_HOST}/${key.split('/').map(encodeURIComponent).join('/')}`
}

/**
 * Open the raw export as a stream.
 *
 * The error text is read elsewhere: `missingRawExport` in `src/containerFailure.ts` matches
 * `Could not read raw object … from ingest (404)` to tell the owner the upload expired, so
 * the wording and the status in brackets must stay exactly this shape.
 */
export async function openRawObject(
  key: string,
  fetchImpl: (url: string, init: RequestInit) => Promise<Response> = fetch,
): Promise<ReadableStream<Uint8Array>> {
  let res: Response
  try {
    res = await fetchImpl(ingestObjectUrl(key), { method: 'GET' })
  } catch (error) {
    // No intercept registered (the Worker lost `outboundByHost` or `ContainerProxy`):
    // the name does not resolve. Say where to look rather than "fetch failed".
    throw new Error(
      `Could not read raw object "${key}" from ingest (no answer from ${INGEST_HOST}: ${
        error instanceof Error ? error.message : String(error)
      }).`,
    )
  }
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => {})
    throw new Error(`Could not read raw object "${key}" from ingest (${res.status}).`)
  }
  return res.body
}

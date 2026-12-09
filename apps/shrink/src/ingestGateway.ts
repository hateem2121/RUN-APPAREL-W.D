/**
 * The Worker's half of the Container's raw-export read (see `container/ingest.ts` for why
 * there is no key any more). Served by the `IngestGateway` entrypoint in `index.ts`, which
 * containerRuntime.ts registers for `INGEST_HOST` before every container start; Cloudflare
 * routes the Container's GET here.
 *
 * Read-only by construction: it answers GET and nothing else, and the binding it is given
 * is the ingest bucket alone. The answer streams: a raw CLO export is up to ~1.3 GB
 * (2026-08-21 Cycling Bib), so it is never buffered here.
 */
export async function serveIngestObject(
  request: Request,
  bucket: Pick<R2Bucket, 'get'> | undefined,
): Promise<Response> {
  if (request.method !== 'GET') {
    return new Response('Only GET is answered here.', { status: 405, headers: { allow: 'GET' } })
  }
  if (!bucket) {
    // The wrangler.jsonc `r2_buckets` entry is missing. 503, not 404: a 404 would tell the
    // owner the upload EXPIRED (containerFailure.ts) and stop retries for the wrong reason.
    return new Response('The R2_INGEST binding is missing on the shrink Worker.', { status: 503 })
  }
  let key: string
  try {
    key = new URL(request.url).pathname.slice(1).split('/').map(decodeURIComponent).join('/')
  } catch {
    return new Response('Malformed object key.', { status: 400 })
  }
  if (!key) return new Response('No object key.', { status: 400 })

  const object = await bucket.get(key)
  if (!object) return new Response('No such object in ingest.', { status: 404 })
  return new Response(object.body, {
    headers: { 'content-length': String(object.size), 'content-type': 'application/octet-stream' },
  })
}

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { INGEST_HOST, ingestObjectUrl, openRawObject } from '../container/ingest'
import { missingRawExport } from './containerFailure'
import { serveIngestObject } from './ingestGateway'

/**
 * The Container's read of the raw CLO export, end to end minus Cloudflare's own routing.
 *
 * Why this exists: the read used an R2 key pair until 2026-12-01, and the key was lost
 * twice in clean-ups (2026-08-31, then `shrink-robot-ingest-read` by 2026-12-01). No gate
 * could see it, because only a real garment exercised the read. Here the Container's own
 * client (`openRawObject`) is wired to the Worker's own gateway (`serveIngestObject`) over
 * a fake bucket, so every way the read can fail is a test that goes red: the object is
 * missing, the binding is missing, the intercept is missing, or the registration in
 * index.ts is written in the form that silently registers nothing.
 */

function fakeBucket(objects: Record<string, Uint8Array>) {
  const asked: string[] = []
  return {
    asked,
    async get(key: string) {
      asked.push(key)
      const bytes = objects[key]
      if (!bytes) return null
      return {
        size: bytes.byteLength,
        body: new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(bytes)
            c.close()
          },
        }),
      } as unknown as R2ObjectBody
    },
  }
}

/** The Container's fetch, routed straight to the Worker's gateway as Cloudflare would. */
function viaGateway(bucket: Pick<R2Bucket, 'get'> | undefined) {
  return (url: string, init: RequestInit) => serveIngestObject(new Request(url, init), bucket)
}

async function readAll(stream: ReadableStream<Uint8Array>): Promise<string> {
  return new TextDecoder().decode(await new Response(stream).arrayBuffer())
}

const KEY = 'uploads/X-MILO PRO BIB.glb'
const BYTES = new TextEncoder().encode('glTF raw export bytes')

describe('the Container reads the raw export through the Worker', () => {
  it('returns the exact bytes for a key with a folder and spaces', async () => {
    const bucket = fakeBucket({ [KEY]: BYTES })
    const stream = await openRawObject(KEY, viaGateway(bucket))
    expect(await readAll(stream)).toBe('glTF raw export bytes')
    expect(bucket.asked).toEqual([KEY])
  })

  it('asks the virtual host, encoding each segment and keeping the slash', () => {
    expect(INGEST_HOST).toBe('ingest.r2')
    expect(ingestObjectUrl(KEY)).toBe('http://ingest.r2/uploads/X-MILO%20PRO%20BIB.glb')
  })

  it('PLANTED FAULT — a missing object fails the read, and reads as an expired upload', async () => {
    const read = openRawObject(KEY, viaGateway(fakeBucket({})))
    await expect(read).rejects.toThrow(`Could not read raw object "${KEY}" from ingest (404).`)
    // The owner's sentence depends on that exact wording (containerFailure.ts).
    const message = await read.then(
      () => '',
      (e: Error) => e.message,
    )
    expect(missingRawExport(message)).toMatch(/expired from the upload store/)
  })

  it('PLANTED FAULT — a missing binding fails the read, and is NOT called an expired upload', async () => {
    const read = openRawObject(KEY, viaGateway(undefined))
    await expect(read).rejects.toThrow('from ingest (503).')
    expect(
      missingRawExport(
        await read.then(
          () => '',
          (e: Error) => e.message,
        ),
      ),
    ).toBeNull()
  })

  it('PLANTED FAULT — no intercept (the name does not resolve) fails with a reason', async () => {
    const noIntercept = async () => {
      throw new TypeError('fetch failed')
    }
    await expect(openRawObject(KEY, noIntercept)).rejects.toThrow(
      /Could not read raw object .* from ingest \(no answer from ingest\.r2: fetch failed\)/,
    )
  })

  it('answers GET only, so the Container cannot write or delete', async () => {
    const bucket = fakeBucket({ [KEY]: BYTES })
    for (const method of ['PUT', 'POST', 'DELETE']) {
      const res = await serveIngestObject(
        new Request(ingestObjectUrl(KEY), { method, body: method === 'DELETE' ? null : 'x' }),
        bucket,
      )
      expect(res.status).toBe(405)
    }
    expect(bucket.asked).toEqual([])
  })

  it('refuses an empty or malformed key without touching the bucket', async () => {
    const bucket = fakeBucket({ [KEY]: BYTES })
    expect((await serveIngestObject(new Request('http://ingest.r2/'), bucket)).status).toBe(400)
    expect((await serveIngestObject(new Request('http://ingest.r2/%E0%A4%A'), bucket)).status).toBe(
      400,
    )
    expect(bucket.asked).toEqual([])
  })
})

/**
 * The wiring in index.ts. Until 9 Dec 2026 it was a `ShrinkContainer.outboundByHost` table
 * read by the deprecated package's `ContainerProxy` export, pinned here by reading the
 * source (with a measured trap: a static class field never reached the package's setter).
 * Now it is an `IngestGateway` entrypoint, registered for INGEST_HOST before every start
 * by containerRuntime.ts (containerRuntime.test.ts covers the registration), and index.ts
 * loads in a test through the `cloudflare:workers` alias in vitest.config.ts, so the
 * entrypoint is called rather than read.
 */
describe('index.ts answers the Container through IngestGateway', () => {
  const HERE = import.meta.dirname
  const source = readFileSync(join(HERE, 'index.ts'), 'utf8')
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
  const wrangler = readFileSync(join(HERE, '..', 'wrangler.jsonc'), 'utf8')

  it('serves the exact bytes from the R2_INGEST binding', async () => {
    const { IngestGateway } = await import('./index')
    const bucket = fakeBucket({ [KEY]: BYTES })
    const gateway = new IngestGateway(
      {} as ExecutionContext,
      {
        R2_INGEST: bucket as unknown as R2Bucket,
      } as never,
    )
    const stream = await openRawObject(KEY, (url, init) => gateway.fetch(new Request(url, init)))
    expect(await readAll(stream)).toBe('glTF raw export bytes')
    expect(bucket.asked).toEqual([KEY])
  })

  it('PLANTED FAULT — without the binding it answers 503, not an expired upload', async () => {
    const { IngestGateway } = await import('./index')
    const gateway = new IngestGateway({} as ExecutionContext, {} as never)
    expect((await gateway.fetch(new Request(ingestObjectUrl(KEY)))).status).toBe(503)
  })

  it('hands the runtime ctx.exports.IngestGateway, the entrypoint Cloudflare can call', () => {
    expect(code).toMatch(/export class IngestGateway extends WorkerEntrypoint<Env>/)
    expect(code).toMatch(
      /\(ctx\.exports as unknown as \{ IngestGateway: Fetcher \}\)\.IngestGateway/,
    )
    expect(code).toMatch(
      /new ShrinkContainerRuntime\(\s*container,\s*\(\) => ingestGatewayOf\(ctx\),/,
    )
  })

  it('no longer depends on the deprecated package or its ContainerProxy', () => {
    expect(code).not.toMatch(/@cloudflare\/containers|ContainerProxy|outboundByHost/)
  })

  it('reads the raw file at the key the CMS sends, per-upload folder included (1 Dec 2026)', () => {
    // Payload 3.94 stores a browser upload at `<_objectKey>/<filename>`; `prefix/filename` misses
    // it. The key rule itself is tested in packages/shared (rawUploadKey.test.ts) and pinned to
    // the storage plugin in apps/cms (rawUploadKey.test.ts); this pins the robot to using it.
    expect(code).toMatch(/const key = rawKeyOfJob\(job\)/)
    expect(code).not.toMatch(/job\.prefix\s*\?\s*`\$\{job\.prefix\}\/\$\{job\.filename\}`/)
  })

  it('sends the Container no S3 credentials any more', () => {
    const runtime = readFileSync(join(HERE, 'containerRuntime.ts'), 'utf8')
    for (const file of [source, runtime]) {
      expect(file).not.toMatch(/\bs3:\s*\{/)
      expect(file).not.toMatch(/R2_INGEST_ACCESS_KEY_ID|R2_INGEST_SECRET_ACCESS_KEY/)
    }
  })

  it('binds R2_INGEST to the ingest bucket and omits unused R2_INGEST_BUCKET var', () => {
    expect(wrangler).toMatch(
      /"binding":\s*"R2_INGEST",\s*"bucket_name":\s*"run-apparel-viewer-ingest"/,
    )
    expect(wrangler).not.toMatch(/\bR2_INGEST_BUCKET\b/)
  })

  it('omits aws4fetch from apps/shrink/container/package.json', () => {
    const containerPkg = JSON.parse(
      readFileSync(join(HERE, '..', 'container', 'package.json'), 'utf8'),
    ) as {
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
    }
    expect(containerPkg.dependencies?.aws4fetch).toBeUndefined()
    expect(containerPkg.devDependencies?.aws4fetch).toBeUndefined()
  })
})

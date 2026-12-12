/**
 * Shared bounded concurrency pool for sharp-backed texture passes.
 *
 * The shrink container runs one job at a time on a 4-vCPU `standard-4` instance
 * (`apps/shrink/wrangler.jsonc`), and serial `for ... await` loops across texture passes
 * leave three vCPUs idle on texture-heavy garments. Running up to 4 per-texture tasks in
 * parallel while setting `sharp.concurrency(1)` saturates all four vCPUs without libvips
 * internal thread oversubscription, and keeps peak memory bounded by capping in-flight
 * decoded textures.
 *
 * Determinism and fail-closed invariants:
 *   - Results are always returned in original input index order so callers can apply
 *     document mutations and telemetry counters sequentially.
 *   - When any worker throws, no further items are scheduled, all in-flight tasks settle
 *     cleanly, and the error from the lowest failing input index is rethrown.
 */
import { availableParallelism } from 'node:os'
import sharp from 'sharp'

/**
 * Default upper bound on concurrent sharp texture pipelines.
 * Matches the 4-vCPU `standard-4` container and bounds peak memory on high-core laptops.
 */
export const DEFAULT_TEXTURE_CONCURRENCY_CAP = 4

export function defaultTextureConcurrency(): number {
  return Math.max(1, Math.min(availableParallelism(), DEFAULT_TEXTURE_CONCURRENCY_CAP))
}

export function resolveTextureConcurrency(requested?: number): number {
  if (requested === undefined || !Number.isFinite(requested)) {
    return defaultTextureConcurrency()
  }
  return Math.max(1, Math.floor(requested))
}

/**
 * Execute `worker` over `items` with at most `concurrency` in-flight tasks.
 * Returns results in input index order.
 *
 * Fail-closed: on the first error, stops scheduling new items, waits for all
 * in-flight tasks to settle cleanly, and rethrows the error from the lowest
 * failing input index.
 */
export async function runWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return []

  const limit = Math.max(1, Math.min(Math.floor(concurrency), items.length))
  const results = new Array<R>(items.length)
  let nextIndex = 0
  let failed = false
  let firstErrorIndex = Number.POSITIVE_INFINITY
  let firstError: unknown

  async function runWorker(): Promise<void> {
    while (!failed) {
      const index = nextIndex++
      if (index >= items.length) return
      try {
        results[index] = await worker(items[index]!, index)
      } catch (error) {
        failed = true
        if (index < firstErrorIndex) {
          firstErrorIndex = index
          firstError = error
        }
        return
      }
    }
  }

  await Promise.all(Array.from({ length: limit }, () => runWorker()))

  if (failed) {
    throw firstError
  }

  return results
}

let activeMultiWorkerPools = 0
let savedSharpConcurrency: number | null = null

/**
 * Run sharp-backed texture work through a bounded concurrency pool while coordinating
 * libvips's per-pipeline thread count (`sharp.concurrency(1)`) whenever more than one
 * texture runs at once, preventing N * cores thread oversubscription.
 */
export async function runWithTexturePool<T, R>(
  items: readonly T[],
  concurrency: number | undefined,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return []

  const resolved = resolveTextureConcurrency(concurrency)
  const effective = Math.min(resolved, items.length)
  if (effective <= 1) {
    return runWithConcurrency(items, 1, worker)
  }

  if (activeMultiWorkerPools === 0) {
    savedSharpConcurrency = sharp.concurrency()
    sharp.concurrency(1)
  }
  activeMultiWorkerPools++
  try {
    return await runWithConcurrency(items, effective, worker)
  } finally {
    activeMultiWorkerPools--
    if (activeMultiWorkerPools === 0 && savedSharpConcurrency !== null) {
      sharp.concurrency(savedSharpConcurrency)
      savedSharpConcurrency = null
    }
  }
}

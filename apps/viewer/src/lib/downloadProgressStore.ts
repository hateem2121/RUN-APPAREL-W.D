/**
 * Per-instance external store for 3D model download progress.
 *
 * Keeps 10 Hz byte/rate ticks out of `Stage`'s React state so `<model-viewer>`,
 * `<SpecGroups>`, `<StageControls>`, and `<HdImageButton>` stay idle while
 * only the four progress consumers (`WorkingBlock`, `GarmentSeam`, placeholder
 * blur, and the coarse `role="status"` live region) react to progress updates.
 */

export interface DownloadProgressSnapshot {
  readonly bytesLoaded: number
  readonly bytesTotal: number
  readonly rate: number | null
  readonly downloadAttempt: number
}

export interface DownloadProgressStore {
  getSnapshot(): DownloadProgressSnapshot
  subscribe(listener: () => void): () => void
  update(patch: Partial<DownloadProgressSnapshot>): void
  reset(): void
}

const INITIAL_SNAPSHOT: DownloadProgressSnapshot = Object.freeze({
  bytesLoaded: 0,
  bytesTotal: 0,
  rate: null,
  downloadAttempt: 1,
})

function snapshotsEqual(a: DownloadProgressSnapshot, b: DownloadProgressSnapshot): boolean {
  return (
    Object.is(a.bytesLoaded, b.bytesLoaded) &&
    Object.is(a.bytesTotal, b.bytesTotal) &&
    Object.is(a.rate, b.rate) &&
    Object.is(a.downloadAttempt, b.downloadAttempt)
  )
}

export function createDownloadProgressStore(): DownloadProgressStore {
  let snapshot: DownloadProgressSnapshot = INITIAL_SNAPSHOT
  const listeners = new Set<() => void>()

  const emit = (next: DownloadProgressSnapshot) => {
    if (snapshotsEqual(snapshot, next)) return
    snapshot = next
    for (const listener of listeners) listener()
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    update: (patch) => {
      emit({
        bytesLoaded: patch.bytesLoaded ?? snapshot.bytesLoaded,
        bytesTotal: patch.bytesTotal ?? snapshot.bytesTotal,
        rate: patch.rate !== undefined ? patch.rate : snapshot.rate,
        downloadAttempt: patch.downloadAttempt ?? snapshot.downloadAttempt,
      })
    },
    reset: () => {
      emit(INITIAL_SNAPSHOT)
    },
  }
}

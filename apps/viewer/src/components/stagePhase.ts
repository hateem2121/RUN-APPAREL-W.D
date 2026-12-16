/**
 * The 3D stage's lifecycle, as one value instead of three booleans.
 *
 * WHY. `<Stage>` tracked this with `fallback`, `modelLoaded` and `swapping` —
 * eight combinations, of which four are meaningless and one is actively wrong:
 * `fallback && modelLoaded` says "showing a photograph AND an interactive model
 * is loaded". That state shipped. The `webglcontextlost` handler set `fallback`
 * and left `modelLoaded` true, so the live region announced "Drag to rotate, use
 * scroll or pinch to zoom" over a static poster — the failure
 * apps/viewer/CLAUDE.md names as the most likely way the 3D dies in front of a
 * real buyer. Making it unrepresentable is cheaper than remembering.
 *
 * SCOPE IS DELIBERATELY NARROW. Only the flags that can contradict each other
 * live here. `libReady`, `notice` and `resolvedSrc` stay as they are: they are
 * orthogonal to the lifecycle — a notice is valid in any phase — and folding
 * them in would produce more states than the component has behaviours, which is
 * the failure mode this refactor is supposed to avoid rather than commit.
 */

export type PosterReason =
  | 'no-model'
  | 'no-webgl'
  | 'module-failed'
  | 'context-lost'
  | 'load-failed'
  | 'connection-failed'
  /** The download answered and then stopped sending, three times running (issue #41). Retryable by the visitor. */
  | 'stalled'
  /**
   * No model ON PURPOSE: the garment is live on its pictures while its 3D file is redone
   * ("3D coming soon", owner decision 2026-10-08). Not a fault, so it reports nothing.
   */
  | 'coming-soon'
  /**
   * A search robot's page (the Worker embedded the payload, src/lib/embeddedPayload.ts): the
   * garment's picture, and no 3D file fetched at all. Search Console, 23 Oct 2026: of 1,520 crawl
   * requests in 90 days, half were page resources fetched while rendering, the models are
   * 3.5–9.9 MB each, and seven garments sat "Discovered – currently not indexed", which Google
   * defines as a crawl rescheduled because it "was expected to overload the site". Not a fault,
   * so it reports nothing and says nothing.
   */
  | 'crawler'

export type StagePhase =
  /** Downloading and decoding. The readout is showing real bytes. */
  | { kind: 'loading' }
  /** The model is on screen and interactive. */
  | { kind: 'live' }
  /** Live, but re-binding materials or swapping src for a colour change. */
  | { kind: 'swapping' }
  /** 3D is not available. The poster is the garment. TERMINAL, with the two exceptions below. */
  | { kind: 'poster'; reason: PosterReason }

export type StageEvent =
  | { type: 'loaded' }
  | { type: 'swap-started' }
  | { type: 'context-lost' }
  | { type: 'load-failed'; reason: PosterReason }
  /** The visitor pressed TRY 3D AGAIN (or the browser came back online after a chunk failure). Honoured after a stall, recoverable connection failure, lost WebGL context, or failed renderer chunk. */
  | { type: 'retry' }
  /**
   * The GPU handed a lost WebGL context back (`webglcontextrestored`, lib/contextRestore.ts). Honoured
   * only from a `context-lost` poster (audit VWR-05, 29 Nov 2026).
   */
  | { type: 'context-restored' }
  /**
   * The active GLB URL changed (e.g. switching colourways in separate-GLB mode from a missing or
   * failed model to a valid one). Resets model-specific posters to `loading` while keeping
   * device/session-level posters (`no-webgl`, `module-failed`, `context-lost`, `crawler`) terminal.
   */
  | { type: 'source-changed' }

/**
 * `poster` is TERMINAL, and that is the point rather than an oversight.
 *
 * A GPU that dropped the context does not hand it back because a stray `load`
 * event arrived on a torn-down element; the page has to be reloaded. Modelling
 * it as terminal stops a late event resurrecting a stage that has nothing behind
 * it — which is the same class of bug as the one this module exists to prevent,
 * approached from the other side.
 *
 * ⚠️ ONE EXCEPTION, ON RETRY (issue #41 + transient chunk recovery): a stalled, connection-failed,
 * context-lost, or module-failed poster leaves for `loading` on `retry`. A permanent state (no
 * WebGL, a missing model, a broken file) does not change because someone asked again; a network
 * route, a transient chunk load failure (offline, restricted storage, or reload guard), or a phone
 * GPU that never emitted `webglcontextrestored` (iOS Safari) can. No automatic loader event can
 * leave any poster, so the late-event protection above still holds for every reason.
 *
 * ⚠️ AND ONE DEVICE SIGNAL (audit VWR-05, 29 Nov 2026): the GPU itself saying the lost context is
 * back. Not a stray model event — `webglcontextrestored` on model-viewer's shared canvas, which the
 * browser fires only after `webglcontextlost` — and only a `context-lost` poster answers it. Until then
 * the comment above said the page "has to be reloaded", and on the live page 8 s after
 * `restoreContext()` the 3D was still gone (evidence E-059).
 *
 * ⚠️ AND ONE EXPLICIT SOURCE CHANGE: when `glbUrl` changes to a different model, model-specific
 * posters (`no-model`, `coming-soon`, `load-failed`, `stalled`, `connection-failed`) reset to
 * `loading` so switching to a valid colourway restores 3D. Device/session-level posters
 * (`no-webgl`, `module-failed`, `context-lost`, `crawler`) stay terminal, and stray `loaded` /
 * `swap-started` events remain ignored for every poster reason.
 */
export function stagePhase(current: StagePhase, event: StageEvent): StagePhase {
  if (current.kind === 'poster') {
    const retryable =
      current.reason === 'stalled' ||
      current.reason === 'connection-failed' ||
      current.reason === 'context-lost' ||
      current.reason === 'module-failed'
    if (event.type === 'retry' && retryable) return { kind: 'loading' }
    if (event.type === 'context-restored' && current.reason === 'context-lost') {
      return { kind: 'loading' }
    }
    const modelSpecific =
      current.reason === 'no-model' ||
      current.reason === 'coming-soon' ||
      current.reason === 'load-failed' ||
      current.reason === 'stalled' ||
      current.reason === 'connection-failed'
    if (event.type === 'source-changed' && modelSpecific) {
      return { kind: 'loading' }
    }
    return current
  }

  switch (event.type) {
    case 'loaded':
      return { kind: 'live' }
    case 'swap-started':
      // Only a live model can swap. From `loading`, a swap is just more loading.
      return current.kind === 'live' ? { kind: 'swapping' } : current
    case 'context-lost':
      return { kind: 'poster', reason: 'context-lost' }
    case 'load-failed':
      return { kind: 'poster', reason: event.reason }
    case 'retry':
    case 'context-restored':
    case 'source-changed':
      return current
    default:
      return current
  }
}

/** The model is on screen and can be interacted with. */
export const isLive = (phase: StagePhase): boolean =>
  phase.kind === 'live' || phase.kind === 'swapping'

/** 3D is unavailable; the poster IS the garment. */
export const isPoster = (phase: StagePhase): boolean => phase.kind === 'poster'

/** Mid colour change — still live, but the picture is about to change. */
export const isSwapping = (phase: StagePhase): boolean => phase.kind === 'swapping'

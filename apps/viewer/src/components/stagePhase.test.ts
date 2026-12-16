import { describe, expect, it } from 'vitest'
import { isLive, isPoster, isSwapping, type StagePhase, stagePhase } from './stagePhase'

/**
 * WHY THIS MODULE EXISTS.
 *
 * `<Stage>` tracked its lifecycle with three independent booleans — `fallback`,
 * `modelLoaded` and `swapping` — which is eight combinations, of which four are
 * meaningless and one is actively wrong: `fallback && modelLoaded`, i.e. "we are
 * showing a photograph AND an interactive model is loaded".
 *
 * That state is not hypothetical. It SHIPPED. The `webglcontextlost` handler set
 * `fallback` and left `modelLoaded` true, so the persistent live region fell
 * through to its `modelLoaded ?` branch and announced "Drag to rotate, use
 * scroll or pinch to zoom" over a static poster — in the exact failure
 * apps/viewer/CLAUDE.md names as the most likely way the 3D dies in front of a
 * real buyer. It was fixed by hand on 2026-08-14 by remembering to clear the
 * second flag. This module makes remembering unnecessary.
 *
 * SCOPE, deliberately narrow. Only the three flags that can CONTRADICT each
 * other move here. `libReady` (has the module downloaded), `notice` (is there a
 * message) and `resolvedSrc` (which URL) are genuinely orthogonal to the
 * lifecycle — a notice can be true in any phase — and folding them in would
 * produce a union with more states than the component has behaviours.
 */
describe('stagePhase', () => {
  it('cannot be live and poster at once — the contradiction that shipped', () => {
    const phases: StagePhase[] = [
      { kind: 'loading' },
      { kind: 'live' },
      { kind: 'swapping' },
      { kind: 'poster', reason: 'context-lost' },
    ]
    for (const phase of phases) {
      expect(isLive(phase) && isPoster(phase), `${phase.kind} reports both live and poster`).toBe(
        false,
      )
    }
  })

  it('a lost context leaves the poster, never a live model', () => {
    const after = stagePhase({ kind: 'live' }, { type: 'context-lost' })
    expect(after.kind).toBe('poster')
    expect(isLive(after)).toBe(false)
    // The reason survives, because a device limit and a broken file need
    // different responses and both used to arrive as `model-load-error`.
    expect(after.kind === 'poster' && after.reason).toBe('context-lost')
  })

  it('a load failure BEFORE anything loaded falls back to the poster', () => {
    const after = stagePhase({ kind: 'loading' }, { type: 'load-failed', reason: 'no-model' })
    expect(after.kind).toBe('poster')
  })

  it('a variant swap keeps the model live rather than tearing it down', () => {
    const swapping = stagePhase({ kind: 'live' }, { type: 'swap-started' })
    expect(isSwapping(swapping)).toBe(true)
    // Load-bearing: a swap must NOT read as poster, or the stage tears down to a
    // photograph every time a visitor changes colour.
    expect(isPoster(swapping)).toBe(false)
    expect(stagePhase(swapping, { type: 'loaded' }).kind).toBe('live')
  })

  it('is terminal at poster — nothing revives a lost context by itself', () => {
    // A visitor whose GPU dropped the context does not get the model back from a
    // later `load` event on a torn-down element. Modelling that explicitly stops a
    // stray event resurrecting a dead stage. Only the GPU's own restore does (below).
    const dead = stagePhase({ kind: 'live' }, { type: 'context-lost' })
    expect(stagePhase(dead, { type: 'loaded' }).kind).toBe('poster')
    expect(stagePhase(dead, { type: 'swap-started' }).kind).toBe('poster')
  })
})

/**
 * TRY 3D AGAIN — issue #41 + WebGL recovery. Stalled, connection-failed, and context-lost posters
 * may leave for `loading` on an explicit visitor press; permanent states stay terminal.
 */
describe('retry', () => {
  it('leaves a stalled poster for loading', () => {
    expect(stagePhase({ kind: 'poster', reason: 'stalled' }, { type: 'retry' })).toEqual({
      kind: 'loading',
    })
  })

  it('leaves a context-lost poster for loading while still ignoring automatic events', () => {
    const lost = { kind: 'poster', reason: 'context-lost' } as const
    expect(stagePhase(lost, { type: 'loaded' })).toEqual(lost)
    expect(stagePhase(lost, { type: 'swap-started' })).toEqual(lost)
    expect(stagePhase(lost, { type: 'retry' })).toEqual({ kind: 'loading' })
  })

  it('leaves a module-failed poster for loading while still ignoring automatic events', () => {
    const failed = { kind: 'poster', reason: 'module-failed' } as const
    expect(stagePhase(failed, { type: 'loaded' })).toEqual(failed)
    expect(stagePhase(failed, { type: 'swap-started' })).toEqual(failed)
    expect(stagePhase(failed, { type: 'retry' })).toEqual({ kind: 'loading' })
  })

  it.each(['no-model', 'no-webgl', 'load-failed', 'coming-soon', 'crawler'] as const)(
    'cannot resurrect a %s poster',
    (reason) => {
      expect(stagePhase({ kind: 'poster', reason }, { type: 'retry' })).toEqual({
        kind: 'poster',
        reason,
      })
    },
  )

  it('is ignored outside a poster', () => {
    expect(stagePhase({ kind: 'loading' }, { type: 'retry' })).toEqual({ kind: 'loading' })
    expect(stagePhase({ kind: 'live' }, { type: 'retry' })).toEqual({ kind: 'live' })
    expect(stagePhase({ kind: 'swapping' }, { type: 'retry' })).toEqual({ kind: 'swapping' })
  })

  it('reaches a stalled poster through load-failed, like every other reason', () => {
    expect(stagePhase({ kind: 'loading' }, { type: 'load-failed', reason: 'stalled' })).toEqual({
      kind: 'poster',
      reason: 'stalled',
    })
  })
})

it('allows explicit retry of a connection failure but ignores late loader events', () => {
  const failed = { kind: 'poster', reason: 'connection-failed' } as const
  expect(stagePhase(failed, { type: 'loaded' })).toEqual(failed)
  expect(stagePhase(failed, { type: 'retry' })).toEqual({ kind: 'loading' })
})

/**
 * The GPU handed the context back (audit VWR-05, 29 Nov 2026): the stage leaves the picture for
 * `loading`, so the model returns without a reload. Only a LOST CONTEXT is revived this way — a
 * restored GPU does not give a device WebGL it never had, nor a model that is not there.
 */
describe('context-restored', () => {
  it('takes a lost-context poster back to loading', () => {
    const lost = stagePhase({ kind: 'live' }, { type: 'context-lost' })
    expect(stagePhase(lost, { type: 'context-restored' })).toEqual({ kind: 'loading' })
  })

  it.each([
    'no-model',
    'no-webgl',
    'module-failed',
    'load-failed',
    'stalled',
    'connection-failed',
    'coming-soon',
    'crawler',
  ] as const)('leaves a %s poster where it is', (reason) => {
    expect(stagePhase({ kind: 'poster', reason }, { type: 'context-restored' })).toEqual({
      kind: 'poster',
      reason,
    })
  })

  it('changes nothing while the model is loading or live', () => {
    expect(stagePhase({ kind: 'loading' }, { type: 'context-restored' })).toEqual({
      kind: 'loading',
    })
    expect(stagePhase({ kind: 'live' }, { type: 'context-restored' })).toEqual({ kind: 'live' })
  })
})

/**
 * Explicit source reset: switching to a different `glbUrl` exits model-specific posters back to
 * `loading`, while device/session posters stay terminal and stray `loaded`/`swap-started` events
 * remain ignored for every poster reason.
 */
describe('source-changed', () => {
  it.each(['no-model', 'coming-soon', 'load-failed', 'stalled', 'connection-failed'] as const)(
    'exits a %s poster back to loading',
    (reason) => {
      const poster = { kind: 'poster', reason } as const
      expect(stagePhase(poster, { type: 'source-changed' })).toEqual({ kind: 'loading' })
      // Stray events remain ignored in every poster reason.
      expect(stagePhase(poster, { type: 'loaded' })).toEqual(poster)
      expect(stagePhase(poster, { type: 'swap-started' })).toEqual(poster)
    },
  )

  it.each(['no-webgl', 'module-failed', 'context-lost', 'crawler'] as const)(
    'keeps a device/session %s poster terminal',
    (reason) => {
      const poster = { kind: 'poster', reason } as const
      expect(stagePhase(poster, { type: 'source-changed' })).toEqual(poster)
      expect(stagePhase(poster, { type: 'loaded' })).toEqual(poster)
      expect(stagePhase(poster, { type: 'swap-started' })).toEqual(poster)
    },
  )

  it('leaves loading, live, and swapping phases unchanged', () => {
    expect(stagePhase({ kind: 'loading' }, { type: 'source-changed' })).toEqual({
      kind: 'loading',
    })
    expect(stagePhase({ kind: 'live' }, { type: 'source-changed' })).toEqual({ kind: 'live' })
    expect(stagePhase({ kind: 'swapping' }, { type: 'source-changed' })).toEqual({
      kind: 'swapping',
    })
  })
})

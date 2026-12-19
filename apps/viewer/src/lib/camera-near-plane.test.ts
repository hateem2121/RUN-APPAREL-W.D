import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The INSTALLED package, so these guards track whatever version actually resolves
 * rather than a version written down somewhere. Same technique as
 * `decal-depth-bias.test.ts`, which has guarded its sibling internal since 2026-08-27.
 *
 * Kept in `apps/viewer` (while `camera-near-plane.ts` and its behavioural unit tests live
 * in `packages/shared/src/`) because `packages/shared` has no `@google/model-viewer`
 * dependency.
 */
function modelViewerFile(...parts: string[]): string {
  const require = createRequire(import.meta.url)
  const entry = require.resolve('@google/model-viewer')
  // .../model-viewer/dist/model-viewer.js -> .../model-viewer
  return join(dirname(dirname(entry)), ...parts)
}

describe('⚠️ GUARD — model-viewer still exposes the internals the near plane depends on', () => {
  /*
   * WHY THIS EXISTS. `internalCamera()` is the only bridge to model-viewer's internals
   * in this module, and until 2026-08-29 it shipped with NO guard at all — unlike its
   * sibling `decal-depth-bias.ts`, which carries three.
   *
   * The failure mode is the dangerous one: SILENT. A rename produces no exception and
   * no error. `internalCamera()` returns null, `installAdaptiveNearPlane` returns false,
   * the near plane quietly reverts to model-viewer's `far / 1000`, and the white
   * speckling comes back on every zoomed-out garment. That is precisely the regression
   * the sibling guard was built to prevent, on the module that fixes the defect.
   */

  it("still constructs the scene symbol as Symbol('scene') — the RUNTIME description", () => {
    /*
     * ⚠️ THE TYPE DEFINITION IS NOT ENOUGH, and this is the whole point of reading the
     * built JS instead. `internalCamera()` matches on `symbol.description === 'scene'`,
     * which is the string passed to `Symbol()` at runtime. The `.d.ts` only declares the
     * EXPORT name `$scene`. model-viewer could keep exporting `$scene` while changing the
     * description to `Symbol('modelScene')`, and a types-only guard would stay green
     * while the near plane silently stopped being installed.
     */
    const source = readFileSync(modelViewerFile('lib', 'model-viewer-base.js'), 'utf8')
    expect(source).toContain("Symbol('scene')")
  })

  it("still exposes Symbol('controls'), the ambiguity the description match resolves", () => {
    /*
     * ⚠️ THIS COMMENT WAS WRONG WHEN WRITTEN, on 2026-08-29, and an independent check
     * caught it the same day. It claimed `Symbol('controls')` is why the `isObject3D`
     * filter is load-bearing. It is not: `internalCamera()` tests
     * `symbol.description !== 'scene'` FIRST, so the controls symbol is rejected before
     * the filter is ever reached, and there is exactly ONE `Symbol('scene')` in the
     * installed package.
     *
     * What this assertion actually pins is the ambiguity the DESCRIPTION match resolves:
     * two internal symbols carry a `.camera`, so a lookup selecting on `.camera` alone
     * returns whichever enumerates last — which is what cost a debugging session. The
     * `isObject3D` filter is a second, independent defence, and it is covered by its own
     * test in packages/shared/src/camera-near-plane.test.ts rather than by this one.
     */
    const source = readFileSync(modelViewerFile('lib', 'features', 'controls.js'), 'utf8')
    expect(source).toContain("Symbol('controls')")
  })

  it('still declares $scene as the symbol keying the scene onto the element', () => {
    const source = readFileSync(modelViewerFile('lib', 'model-viewer-base.d.ts'), 'utf8')
    expect(source).toMatch(/export declare const \$scene: unique symbol/)
    expect(source).toMatch(/\[\$scene\]: ModelScene/)
  })

  it('still declares ModelScene.camera, the object the near plane is installed on', () => {
    const source = readFileSync(
      modelViewerFile('lib', 'three-components', 'ModelScene.d.ts'),
      'utf8',
    )
    expect(source).toMatch(/camera: PerspectiveCamera/)
  })
})

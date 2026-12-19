import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The INSTALLED package's material type definitions, so these guards track whatever
 * version actually resolves rather than a version written down somewhere.
 *
 * Kept in `apps/viewer` (while `decal-depth-bias.ts` and its behavioural unit tests live
 * in `packages/shared/src/`) because `packages/shared` has no `@google/model-viewer`
 * dependency.
 */
function materialTypes(): string {
  const require = createRequire(import.meta.url)
  const entry = require.resolve('@google/model-viewer')
  // .../model-viewer/dist/model-viewer.js -> .../model-viewer
  const pkgRoot = dirname(dirname(entry))
  return join(pkgRoot, 'lib', 'features', 'scene-graph', 'material.d.ts')
}

describe('⚠️ GUARD — model-viewer still exposes the internal API this depends on', () => {
  it('declares $backingThreeMaterial on its Material class', () => {
    /*
     * THE WHOLE POINT OF THIS TEST. `$backingThreeMaterial` is a `unique symbol` in
     * model-viewer — an INTERNAL api, not part of its public surface. glTF 2.0 has no
     * polygon-offset property, so a file-based fix would have to move decal geometry,
     * and that is what tore multi-panel prints open along their seams. Reaching into
     * the renderer is the safer trade, but only while this symbol exists.
     *
     * If an upgrade removes or renames it, the failure is SILENT: no exception, no
     * error, the decals simply start flickering again. This repository has paid for
     * that shape three times — a secrets scanner reading 60 bytes, an instrument
     * measuring nothing across 167 loads, an uptime probe green against a 404. So
     * the build fails here instead.
     *
     * Reads the INSTALLED package's type definitions, so it tracks whatever version
     * is actually resolved rather than a version written down somewhere.
     */
    const source = readFileSync(materialTypes(), 'utf8')

    expect(source).toContain('$backingThreeMaterial')
    expect(source).toMatch(/\[\$backingThreeMaterial\]\(\)\s*:\s*MeshPhysicalMaterial/)
  })

  it('still declares isLoaded, which is how pending is told from broken', () => {
    /*
     * ⚠️ THE OLD GUARD COULD NOT HAVE CAUGHT THE COLORWAY BUG. It asserted the
     * symbol existed, which was true the whole time the fix reached 6 of 26
     * decals. What the fix actually depends on now is `isLoaded` — public API,
     * and the only thing separating "this colourway is not open yet" from
     * "model-viewer changed and the bias is dead". If it disappears, every
     * pending material would be reported as a fault and the diagnostic would
     * become unreadable noise.
     */
    const source = readFileSync(materialTypes(), 'utf8')
    expect(source).toMatch(/get isLoaded\(\)\s*:\s*boolean/)
  })

  it('still builds variant-only materials LAZILY — the reason the bias must repeat', () => {
    /*
     * If model-viewer ever loads every material up front, `variant-applied` becomes
     * redundant rather than wrong — the extra pass is harmless. But we should learn
     * it from a failing test rather than from the code quietly doing nothing, so
     * this pins the `lazyLoadInfo` constructor parameter that creates the stubs.
     */
    const source = readFileSync(materialTypes(), 'utf8')
    expect(source).toContain('lazyLoadInfo')
  })
})

describe('⚠️ GUARD — model-viewer still binds materials the way DV-01 depends on', () => {
  const require = createRequire(import.meta.url)
  const root = dirname(require.resolve('@google/model-viewer/package.json'))
  const sceneGraph = join(root, 'lib', 'features', 'scene-graph')

  it('still keeps the three.js materials in a Set called correlatedObjects', () => {
    const source = readFileSync(join(sceneGraph, 'three-dom-element.js'), 'utf8')
    expect(source).toContain("Symbol('correlatedObjects')")
  })

  it('still binds a colourway material from that set, adding the drawn one to it', () => {
    // setActiveMaterial: `this.mesh.material = backingMaterials.values().next().value` /
    // `backingMaterials.add(this.mesh.material)` — the reason the first entry is not
    // enough. If this moves, re-measure with the e2e scene count before trusting either.
    const source = readFileSync(join(sceneGraph, 'nodes', 'primitive-node.js'), 'utf8')
    expect(source).toContain('backingMaterials.add(this.mesh.material)')
  })
})

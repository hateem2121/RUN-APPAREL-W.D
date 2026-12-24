import { devices, expect, test } from '@playwright/test'
import {
  breakLighting,
  captureWebglContexts,
  loseWebglContexts,
  NOTICE,
  restoreWebglContexts,
  waitForModel,
} from './faults'

/**
 * The headline feature — real WebGL. Runs only in the `webgl` project (software
 * SwiftShader). Skips cleanly if the runner has no WebGL context, so CI can
 * never red-flake on GPU availability.
 */
test('3D model loads and switching colourway changes the KHR material variant', async ({
  page,
}) => {
  // Capture any Content-Security-Policy violation from the moment the page's
  // own scripts run (the theme inline-script hash, the model-viewer chunk, the
  // GLB fetch, Draco/KTX2 workers). Registered before goto via addInitScript.
  await page.addInitScript(() => {
    ;(window as unknown as { __csp: string[] }).__csp = []
    document.addEventListener('securitypolicyviolation', (e) => {
      // Source file and line as well as the directive: a bare "connect-src
      // blocked blob" says a rule fired but not which code tripped it, which is
      // the difference between a fix and a guess.
      const where = e.sourceFile ? ` from ${e.sourceFile}:${e.lineNumber}` : ''
      ;(window as unknown as { __csp: string[] }).__csp.push(
        `${e.violatedDirective} blocked ${e.blockedURI}${where}`,
      )
    })
  })

  await page.goto('/n001/wine')

  const hasWebGL = await page.evaluate(() => {
    try {
      const canvas = document.createElement('canvas')
      return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
    } catch {
      return false
    }
  })
  // FAIL, do not skip.
  //
  // This was `test.skip(!hasWebGL, …)`. That made the single most valuable test
  // in the repo — the only one that loads a real Meshopt-compressed GLB in a
  // real browser and asserts it decoded, swapped variant, and tripped no CSP
  // violation — pass silently the moment SwiftShader failed to start on a
  // runner. A green deploy would then prove nothing at all, which is the exact
  // failure shape this suite exists to catch. If the 3D path cannot be
  // exercised, that is a broken build, not a skipped test.
  expect(
    hasWebGL,
    'No WebGL context in this runner. The 3D path is unverified, so this build must not be treated as green — ' +
      'check the SwiftShader flags in playwright.config.ts rather than skipping.',
  ).toBe(true)

  const modelViewer = page.locator('model-viewer')
  await expect(modelViewer).toBeVisible()

  // The camera controls live here rather than in viewer.spec.ts, because they
  // only exist when <model-viewer> is mounted — i.e. they are a property of the
  // 3D path, not of the page. Asserting them in the DOM suite made that suite
  // depend on the runner having a GPU, which headless Firefox does not.
  await expect(page.getByRole('button', { name: 'front' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'back' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'side' })).toBeVisible()

  /**
   * ⚠️ RESERVED-AND-DISABLED, NEVER UNMOUNTED — and this is the only project that
   * can assert it. The row is rendered from first paint so it cannot appear ~23
   * seconds late and shove the colourway rail down mid-read; while the model is
   * still arriving the buttons are `disabled` rather than absent.
   *
   * `motion-and-layout.spec.ts` used to carry this check and it failed all four
   * viewports in CI on 2026-08-17 while passing on every local run: that suite's
   * projects have no guaranteed WebGL (headless Firefox on Linux has none, and
   * playwright.config.ts says the same of WebKit), so <Stage> correctly renders
   * the poster branch with no camera controls at all. macOS headless Firefox DOES
   * have WebGL, which is exactly why the machine could not see it. The existence
   * claim belongs where a context is guaranteed; the overlap claim stayed there.
   */
  const controlsExist = await page.locator('.stage__controls').count()
  expect(controlsExist, 'the camera control row must be rendered, not unmounted').toBe(1)

  /**
   * No snapshot of the garment behind the loading bar — the owner asked for that
   * feature gone and it was still running.
   *
   * ⚠️ IT LOOKED REMOVED AND WAS NOT, and the way it hid is the point.
   * `Stage.tsx` stopped showing its own `.stage__poster-fallback` during loading
   * on 2026-08-05, and `page.css` set `--poster-color: transparent` and
   * `--progress-mask: transparent` on the element to suppress model-viewer's
   * built-in one. Both of those custom properties were REMOVED IN
   * model-viewer 4.x — verified against the installed 4.3.1, where the only
   * survivor is `--progress-bar-color` and `#default-poster` carries a hardcoded
   * `background-color: #fff0`. So the suppression had silently done nothing for
   * an entire major version, and the `poster` attribute was still being handed
   * over and still painted as `#default-poster`'s background-image.
   *
   * Asserting the PROPERTY, not the attribute: React sets `src`-like values on a
   * custom element as properties and never reflects them (apps/viewer/CLAUDE.md),
   * so `getAttribute('poster')` is null either way and would pass vacuously.
   */
  const posterHandedOver = await page.evaluate(() => {
    const mv = document.querySelector('model-viewer') as { poster?: string | null } | null
    return mv?.poster ?? null
  })
  expect(
    posterHandedOver,
    'the garment snapshot is still being given to <model-viewer>, which paints it ' +
      'behind the loading bar — check that no `poster` prop is set in Stage.tsx',
  ).toBeNull()

  /**
   * The two gesture settings that make a phone predictable, both measured on the
   * iOS 26.5 simulator with real touch input on 2026-08-19. Neither had any test
   * at all before this, and both are single attributes that a refactor could drop
   * without a visible symptom on desktop, where nobody pinches.
   *
   * `disableTap` — model-viewer treats a sub-300ms, sub-2px touch as a command:
   * on the model it re-targets the camera, and on a MISS it runs
   * `userAdjustOrbit(0, 0, 1)`, which its own source comments as "Zoom all the
   * way out." The garment is a narrow skinsuit on a full-width canvas, so most of
   * what a thumb can land on is empty grid.
   *
   * `panSensitivity` — a pinch is also a pan, so an asymmetric one slides the
   * garment sideways. Measured: 1.0 pushed it off the screen edge, 0.3 keeps it
   * centred while a two-finger stroke still moves the view 17.5% of the frame at
   * a 4.82deg zoom. See PAN_SENSITIVITY in stageConfig.ts for the full table and for
   * why 0 is not an option.
   *
   * ⚠️ THIS ASSERTED `panSensitivity <= 0.3` UNTIL 2026-09-05. It could not
   * survive adaptive pan, which legitimately exceeds 0.3 once the visitor zooms
   * in — but the replacement below is a STRICTER guard, not a relaxed one. The old
   * assertion caught one failure mode and silently accepted two others:
   *
   *   reverted to model-viewer's default 1.0  -> old FAILED    · new fails (A)
   *   pinned at a flat 0.3, curve gone        -> old passed    · new fails (B)
   *   set to 0, pan dead entirely             -> old PASSED    · new fails (A)
   *
   * That last one matters: with `disable-tap` on and `cameraTarget` fixed at the
   * model centre, two-finger pan is the ONLY way to reach an off-centre print at
   * `min-field-of-view: 1deg`, and "the printed artwork IS the product". A guard
   * that accepts 0 is not guarding the thing it was written for.
   *
   * ⚠️ PROPERTIES, not attributes — same reason as the poster check above.
   */
  const readGesture = () =>
    page.evaluate(() => {
      const mv = document.querySelector('model-viewer') as {
        disableTap?: boolean
        panSensitivity?: number
        getFieldOfView?: () => number
      } | null
      return {
        disableTap: mv?.disableTap ?? null,
        panSensitivity: mv?.panSensitivity ?? null,
        fieldOfView: mv?.getFieldOfView?.() ?? null,
      }
    })

  const gestureConfig = await readGesture()
  expect(
    gestureConfig.disableTap,
    'tap-to-recenter is live again — a tap on the empty canvas around the garment ' +
      'will zoom it all the way out. Check `disable-tap` in Stage.tsx.',
  ).toBe(true)

  // (A) At the framing every visit starts in, the value must still be the measured
  // one. This is the anti-revert guard, and it rejects 0 as firmly as it rejects 1.0.
  expect(gestureConfig.fieldOfView, 'the stage did not start at the framed view').toBeCloseTo(30, 0)
  expect(
    gestureConfig.panSensitivity,
    'pan sensitivity at the DEFAULT framing is no longer 0.30. At 1.0 an asymmetric ' +
      'pinch shoves the garment off screen (measured 2026-08-19); at 0 two-finger pan ' +
      'dies and an off-centre print becomes unreachable at min-field-of-view. See ' +
      'PAN_SENS_OUT in src/lib/adaptive-pan.ts.',
  ).toBeCloseTo(0.3, 2)

  // The model actually finishes loading (not just the poster).
  await page.waitForFunction(
    () => Boolean((document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded),
    undefined,
    { timeout: 20_000 },
  )

  /**
   * (B) THE CURVE GUARD. Zoom in and the sensitivity must MOVE, and move to the
   * place the curve says.
   *
   * Without this, a build that had dropped `applyAdaptivePan` entirely — leaving a
   * flat 0.3 — would pass (A) and every other test in this suite, and the owner's
   * 2026-09-05 complaint would silently return.
   *
   * The expected value is recomputed from the field of view the element actually
   * settled at, not from the one requested, because `min-camera-orbit` and the
   * damper both have a say. Comparing against a hardcoded number here would make
   * this test a second, drifting copy of the curve.
   */
  await page.evaluate(() => {
    const mv = document.querySelector('model-viewer') as { fieldOfView?: string } | null
    if (mv) mv.fieldOfView = '3deg'
  })
  /**
   * ⚠️ WAIT ON THE CONDITION, NOT ON A DURATION. This was `waitForTimeout(1500)`
   * and it passed alone and failed inside the full 428-test run — the suite uses
   * two workers, and under that load the damper had not finished when the read
   * happened. A fixed sleep here is a test that measures machine speed.
   *
   * Settled = the field of view has stopped moving between polls. `camera-change`
   * is what drives the retune, so once the camera is still the sensitivity is
   * final.
   */
  await page.waitForFunction(
    () => {
      const mv = document.querySelector('model-viewer') as { getFieldOfView?: () => number } | null
      const now = mv?.getFieldOfView?.()
      if (typeof now !== 'number') return false
      const w = window as unknown as { __lastFov?: number; __stillFor?: number }
      const moved = w.__lastFov === undefined || Math.abs(w.__lastFov - now) > 0.01
      w.__lastFov = now
      w.__stillFor = moved ? 0 : (w.__stillFor ?? 0) + 1
      return (w.__stillFor ?? 0) >= 3 && now < 10
    },
    undefined,
    { timeout: 15_000, polling: 100 },
  )

  const zoomed = await readGesture()
  expect(zoomed.fieldOfView, 'the camera did not accept the zoom').toBeLessThan(10)
  expect(
    zoomed.panSensitivity,
    'pan sensitivity did not rise when the visitor zoomed in — adaptive pan is not ' +
      'running, so a two-finger slide at full zoom moves the garment 1/57th as far ' +
      'as the frame. Check applyAdaptivePan is still called from the camera-change ' +
      'listener in Stage.tsx.',
  ).toBeGreaterThan(gestureConfig.panSensitivity ?? 0)
  // And it lands where the curve says, within the write step. Recomputed here from
  // the same two endpoints rather than imported, so a change to the module has to
  // be a deliberate change to this expectation too.
  const expected = 0.3 * (30 / Math.min(30, Math.max(1, zoomed.fieldOfView ?? 30))) ** 0.345
  expect(
    zoomed.panSensitivity,
    `pan sensitivity is ${zoomed.panSensitivity} at ${zoomed.fieldOfView}deg, but the ` +
      `curve in src/lib/adaptive-pan.ts says ${expected.toFixed(3)}.`,
  ).toBeCloseTo(expected, 1)

  /**
   * Put it back before the colourway assertions below, which frame the garment.
   *
   * ⚠️ ALSO WAITS ON THE CONDITION. This was `waitForTimeout(800)` and the suite
   * failed once in three full runs with it — the same shape as the settle above,
   * which had already been caught and fixed. A fixed sleep anywhere in this test
   * measures machine load, and under two workers and 444 tests the load is real.
   */
  await page.evaluate(() => {
    const mv = document.querySelector('model-viewer') as { fieldOfView?: string } | null
    if (mv) mv.fieldOfView = '30deg'
    const w = window as unknown as { __lastFov?: number; __stillFor?: number }
    w.__lastFov = undefined
    w.__stillFor = 0
  })
  await page.waitForFunction(
    () => {
      const mv = document.querySelector('model-viewer') as { getFieldOfView?: () => number } | null
      const now = mv?.getFieldOfView?.()
      if (typeof now !== 'number') return false
      const w = window as unknown as { __lastFov?: number; __stillFor?: number }
      const moved = w.__lastFov === undefined || Math.abs(w.__lastFov - now) > 0.01
      w.__lastFov = now
      w.__stillFor = moved ? 0 : (w.__stillFor ?? 0) + 1
      return (w.__stillFor ?? 0) >= 3 && now > 20
    },
    undefined,
    { timeout: 15_000, polling: 100 },
  )

  // The selected colourway binds the matching KHR_materials_variants entry.
  await page.waitForFunction(
    () =>
      (document.querySelector('model-viewer') as { variantName?: string } | null)?.variantName ===
      'N001-WINE',
    undefined,
    { timeout: 20_000 },
  )

  /**
   * ⚠️ THE DEPTH BIAS MUST SURVIVE A COLORWAY CHANGE, AND FOR ONE DAY IT DID NOT.
   *
   * Printed cut-outs are pulled toward the camera so they win the depth test
   * against the cloth (src/lib/decal-depth-bias.ts). The first version applied it
   * once, on `load`. model-viewer builds only the ARRIVING variant's materials;
   * everything reachable solely through KHR_materials_variants is a lazy stub
   * whose backing three.js material does not exist yet — so on the live garment
   * the bias reached **6 of 26 decals** and four of five colourways went on
   * shattering the artwork. Nothing failed, because nothing looked.
   *
   * ⚠️ AND THE FIXTURE COULD NOT HAVE CAUGHT IT UNTIL 2026-08-27 EITHER. Its
   * colourways built byte-identical artwork materials, so `dedup()` merged them
   * into one shared, always-eager material: 6 MASK decals, 6 eager, **0 lazy**.
   * `ink` on PlaceholderColourway now tints each colourway's print as a real CLO
   * export does, giving 18 MASK, 6 eager, 12 lazy — production's shape.
   *
   * ⚠️ Both halves were verified by BREAKING them, not by reasoning. Removing the
   * `variant-applied` listener fails this on "a colourway swap left printed decals
   * un-biased"; reverting the fixture to its pre-`ink` form fails it EARLIER, on
   * "the colourway swap loaded no new cut-outs, so this assertion proves nothing".
   * That second guard is the load-bearing one — without it an inadequate fixture
   * would make this test pass while the bug shipped, which is precisely how the
   * original made it to production.
   *
   * Counted in the browser rather than asserted structurally: under jsdom
   * <model-viewer> is a stub, so this is the only place the real scene graph exists.
   */
  const countBias = () =>
    page.evaluate(() => {
      const backingOf = (
        material: object,
      ): { alphaTest: number; polygonOffset: boolean } | null => {
        for (const source of [material, Object.getPrototypeOf(material)]) {
          if (!source) continue
          for (const symbol of Object.getOwnPropertySymbols(source)) {
            if (symbol.description !== 'backingThreeMaterial') continue
            const value = (material as Record<symbol, unknown>)[symbol]
            if (value && typeof value === 'object')
              return value as { alphaTest: number; polygonOffset: boolean }
          }
        }
        return null
      }
      const mv = document.querySelector('model-viewer') as {
        model?: { materials?: readonly object[] }
      } | null
      let reachable = 0
      let biased = 0
      for (const material of mv?.model?.materials ?? []) {
        const backing = backingOf(material)
        if (!backing || !(backing.alphaTest > 0)) continue
        reachable++
        if (backing.polygonOffset) biased++
      }
      return { reachable, biased }
    })

  /**
   * WHAT THE SCENE DRAWS, NOT WHAT THE WRAPPERS SAY (audit DV-01, 2026-09-03). The
   * count above reads each wrapper's first three.js material; a colourway switch binds
   * a DIFFERENT entry of the wrapper's set to the mesh, so "26 of 26 biased" was true of
   * the wrappers while the live skinsuit drew 1 of 6 and the bib 0 of 5. This walks the
   * three.js scene graph and counts the materials actually bound to meshes.
   */
  const countSceneBias = () =>
    page.evaluate(() => {
      const mv = document.querySelector('model-viewer') as object | null
      if (!mv) return { cutouts: 0, biased: 0 }
      let scene: { traverse: (fn: (o: unknown) => void) => void } | null = null
      for (const symbol of Object.getOwnPropertySymbols(mv)) {
        const value = (mv as Record<symbol, unknown>)[symbol] as {
          isObject3D?: boolean
          traverse?: unknown
        } | null
        if (value?.isObject3D && typeof value.traverse === 'function') {
          scene = value as { traverse: (fn: (o: unknown) => void) => void }
          break
        }
      }
      if (!scene) return { cutouts: -1, biased: -1 }
      const seen = new Set<object>()
      let cutouts = 0
      let biased = 0
      scene.traverse((object) => {
        const material = (object as { material?: unknown }).material
        const list = Array.isArray(material) ? material : material ? [material] : []
        for (const m of list as { alphaTest?: number; polygonOffset?: boolean }[]) {
          if (!m || seen.has(m) || !((m.alphaTest ?? 0) > 0)) continue
          seen.add(m)
          cutouts++
          if (m.polygonOffset) biased++
        }
      })
      return { cutouts, biased }
    })
  const expectSceneFullyBiased = async (where: string) => {
    const scene = await countSceneBias()
    expect(
      scene.cutouts,
      `${where}: the scene must hold printed cut-outs (found the scene: ${scene.cutouts >= 0})`,
    ).toBeGreaterThan(0)
    expect(
      scene.biased,
      `${where}: every cut-out the SCENE draws must be biased — the wrappers' first entry is not what is drawn (DV-01)`,
    ).toBe(scene.cutouts)
  }

  const onArrival = await countBias()
  expect(onArrival.reachable, 'the fixture must carry printed cut-outs to bias').toBeGreaterThan(0)
  await expectSceneFullyBiased('on arrival')
  expect(
    onArrival.biased,
    'every cut-out reachable on arrival must be biased — see decal-depth-bias.ts',
  ).toBe(onArrival.reachable)

  // Switching to Black updates the bound variant — the real 3D swap.
  await page.getByRole('tab', { name: /black/i }).click()
  await page.waitForFunction(
    () =>
      (document.querySelector('model-viewer') as { variantName?: string } | null)?.variantName ===
      'N001-BLACK',
    undefined,
    { timeout: 20_000 },
  )

  // Black's own decal materials now exist. Two claims, and the first is what makes
  // the second mean anything: the swap must actually have brought NEW cut-outs
  // into reach, and every one of them must have been biased by the
  // `variant-applied` listener rather than left behind.
  const afterSwap = await countBias()
  expect(
    afterSwap.reachable,
    'the colourway swap loaded no new cut-outs, so this assertion proves nothing — ' +
      'check that the fixture tints its ink per colourway (PlaceholderColourway.ink)',
  ).toBeGreaterThan(onArrival.reachable)
  expect(
    afterSwap.biased,
    'a colourway swap left printed decals un-biased: they will z-fight with the ' +
      'cloth and the artwork shatters. Stage.tsx must re-apply on `variant-applied`.',
  ).toBe(afterSwap.reachable)
  await expectSceneFullyBiased('after the swap to Black')

  /**
   * A THIRD SWAP, TO A MIDDLE VARIANT — added 2026-08-31 with the 5-colourway fixture.
   *
   * Until then `serve.mjs` mapped five slugs onto THREE variant ids: blush, butter
   * and lime all resolved to N001-CRIMSON. So "click a tab, the variant changes" was
   * only ever proven for the first and last entries, and a swap that had to reach the
   * 4th or 5th variant of the GLB could not be expressed. That is the precise shape of
   * the 2026-08-27 production bug — model-viewer builds only the ARRIVING colourway's
   * materials, and four of five colourways went on flickering while every test passed.
   *
   * `lime` is 4th of five and is neither the arrival variant nor the last one, so it
   * cannot be satisfied by an off-by-one that happens to land on either end.
   */
  await page.getByRole('tab', { name: /lime/i }).click()
  await page.waitForFunction(
    () =>
      (document.querySelector('model-viewer') as { variantName?: string } | null)?.variantName ===
      'N001-LIME',
    undefined,
    { timeout: 20_000 },
  )

  const afterMiddleSwap = await countBias()
  expect(
    afterMiddleSwap.reachable,
    'swapping to a MIDDLE variant loaded no cut-outs at all, so nothing here is ' +
      'being measured. Check that PlaceholderColourway.ink is distinct per colourway ' +
      'or dedup() has merged the decal materials into one eager copy.',
  ).toBeGreaterThan(0)
  expect(
    afterMiddleSwap.biased,
    'a swap to a middle colourway left printed decals un-biased. This is the exact ' +
      'case the fixture could not express before 2026-08-31, and the one that shipped.',
  ).toBe(afterMiddleSwap.reachable)

  // The whole real-3D flow ran under the production CSP with no violations.
  await expectSceneFullyBiased('after the swap to Lime')

  // AND THE OTHER TWO — five tabs, five counts, N of N on each (the audit's DV-01 probe
  // read 1 of 6 on four of five colourways of the live skinsuit; a middle tab and a
  // last tab are the ones an off-by-one hides behind).
  for (const colour of ['blush', 'butter', 'wine']) {
    // Located by ID, not by accessible name. The id is `colourway-tab-<slug>` and
    // the slug is what this loop already reasons about (it derives the variant id
    // from it two lines below); the LABEL is CMS copy that can say anything. When
    // serve.mjs gave one fixture colourway a two-word name on 2026-09-04 — to
    // reproduce a real stranding defect — a name-based lookup here broke on a
    // change that had nothing to do with WebGL. Match on the stable identifier.
    await page.locator(`#colourway-tab-${colour}`).click()
    await page.waitForFunction(
      (expected) =>
        (document.querySelector('model-viewer') as { variantName?: string } | null)?.variantName ===
        expected,
      `N001-${colour.toUpperCase()}`,
      { timeout: 20_000 },
    )
    await expectSceneFullyBiased(`after the swap to ${colour}`)
  }

  const cspViolations = await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)
  expect(cspViolations, cspViolations.join('\n')).toEqual([])
})

/**
 * Losing the WebGL context must not leave a dead grey rectangle.
 *
 * WHY THIS TEST EXISTS. iOS Safari caps canvas memory at 256 MB and kills the
 * context when a page crosses it, and iOS 18.2-18.4 additionally introduced
 * WebGL context-loss crashes that did not occur on 17.x. A QR code on a garment
 * tag is scanned with a phone camera, which opens iOS Safari — so this is the
 * single most likely way the headline feature dies in front of a real buyer.
 *
 * The live model is 19 MB compressed but 3,763,177 triangles: 42.7 MB of vertex
 * data and 29.2 MB of index data once decoded, all of it resident alongside the
 * textures and the canvas.
 *
 * Stage.tsx already falls back to the poster when the model fails to LOAD. This
 * is the other case — it loaded fine and the context went away afterwards — and
 * until now nothing handled it: <model-viewer> stayed mounted over a canvas that
 * would never paint again.
 */
test('a lost WebGL context is reported as such, not as a failed colour swap', async ({ page }) => {
  // WHAT THIS ASSERTS, and what it deliberately does not.
  //
  // Falling back to the poster was ALREADY the behaviour — the pre-existing
  // error handler treats an error with no recorded loaded source as a first-load
  // failure and tears down to the poster, which is the right outcome. Measured:
  // with the webglcontextlost branch removed, the stage still ends up on the
  // poster with the same notice.
  //
  // So asserting the poster proves nothing about this change. What the change
  // adds is that a lost GPU context is DISTINGUISHABLE in the diagnostics from a
  //404 on the model file. Those need different responses — one is a device
  // limit, the other is broken data — and until now both arrived as
  // `model-load-error`. That distinction is what this test pins, and it fails if
  // the branch is removed.
  const diagnostics: string[] = []
  page.on('console', (msg) => {
    if (msg.text().includes('[viewer:')) diagnostics.push(msg.text())
  })

  await page.goto('/n001/wine')
  await page.waitForFunction(
    () => Boolean((document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded),
    undefined,
    { timeout: 20_000 },
  )

  // HOW THIS SIMULATES THE FAILURE, and why it is not `WEBGL_lose_context`.
  //
  // model-viewer 4.x renders into a SHARED, offscreen WebGL canvas and blits to
  // a per-element 2D canvas in the shadow root (verified by probing the live
  // element: the shadow canvas returns a '2d' context and the document contains
  // no other canvas). The real GL context is therefore unreachable from page
  // script, and an earlier draft of this test that called `loseContext()` on the
  // shadow canvas was silently a no-op — it asserted nothing and passed for the
  // wrong reason.
  //
  // What the library actually does on context loss is dispatch its own `error`
  // event with `detail.type = 'webglcontextlost'` — model-viewer-base.js:204:
  //   this.dispatchEvent(new CustomEvent('error',
  //     { detail: { type: 'webglcontextlost', sourceError: event.sourceEvent } }))
  // That event IS the contract between the library and this app, so it is the
  // right thing to assert against.
  await page.evaluate(() => {
    document
      .querySelector('model-viewer')!
      .dispatchEvent(
        new CustomEvent('error', { detail: { type: 'webglcontextlost', sourceError: null } }),
      )
  })

  // The visitor is told what happened — an explanation, not an empty stage.
  //
  // The expected copy changed 2026-08-14, and THIS TEST is the reason it had to.
  // The old string said "the interactive 3D view could not load", which is false
  // in precisely the case this test simulates: the model loaded, and the GPU
  // then took the context away. The replacement describes what is on screen.
  //
  // ⚠️ It changed AGAIN 2026-08-21 and this test is the reason a second time. The
  // 2026-08-14 wording ended "…so this page is showing a photograph of the
  // garment", which was true only while the stage painted a poster; the poster was
  // removed that day and the sentence was not, so this test's own subject — the
  // commonest failure a real buyer meets — would have told them to look at a
  // picture that is not there. What is asserted now is the notice's full text,
  // because matching a fragment is exactly how the stale half survived.
  const notice = page.locator('.stage__error')
  await expect(notice).toBeVisible({ timeout: 10_000 })
  await expect(notice).toHaveText(
    'The 3D view is not available. The colors, fabric and specifications on this page are correct, and you can still send an inquiry below.',
  )
  // The colour's picture stands in for the model, sharp, above the notice (VA-03,
  // owner-approved 2026-10-01; from 2026-08-21 until then no failure state drew one).
  await expect(page.locator('.stage__picture')).toBeVisible()

  // Added 2026-08-14: the live region must not still be offering to rotate a
  // model that is gone. The webglcontextlost branch sets fallback and now also
  // clears modelLoaded — without the second half, `loading` stays false and the
  // region falls through to "Drag to rotate, use scroll or pinch to zoom".
  //
  // ⚠️ 30 Nov 2026: the words moved. The live region now says "Showing … in …" over a model and
  // the keyboard instruction is its own paragraph (Stage.tsx), so "drag to rotate" could no longer
  // appear at all and this check passed whatever the stage said. It asks for today's words.
  const announced = (await page.locator('.stage [role="status"]').allInnerTexts()).join(' ')
  expect(announced).not.toMatch(/Showing/)
  await expect(page.getByText(/press the arrow keys to rotate/i)).toHaveCount(0)

  // The part that only this change provides.
  expect(diagnostics.join('\n')).toContain('[viewer:webgl-context-lost]')
})

/**
 * VWR-05 (audit, 29 Nov 2026, evidence E-059): when the GPU gives a lost context back, the 3D
 * returns without a reload. Before, the stage kept the picture: on the live page, 8 s after
 * `restoreContext()`, `<model-viewer>` was still absent.
 *
 * Unlike the test above, this loses the REAL context (faults.ts, `captureWebglContexts`), because
 * the restore signal exists only on the real canvas — a dispatched `error` event has no GPU behind
 * it to come back.
 */
test.describe('a lost WebGL context', () => {
  let blobSrcBeforeLoss: string | null = null
  let glbRequests = 0

  test.beforeEach(async ({ page }) => {
    glbRequests = 0
    page.on('request', (req) => {
      if (/\.glb(\?|$)/.test(req.url())) glbRequests++
    })
    await captureWebglContexts(page)
    await page.goto('/n001/wine')
    await waitForModel(page)
    expect(glbRequests).toBe(1)
    blobSrcBeforeLoss = await page.evaluate(
      () => (document.querySelector('model-viewer') as { src?: string } | null)?.src ?? null,
    )
    expect(blobSrcBeforeLoss).toMatch(/^blob:/)
    expect(await loseWebglContexts(page), 'no WebGL context was captured to lose').toBeGreaterThan(
      0,
    )
    // The deliberate fallback still happens first: the picture and the notice.
    await expect(page.locator(NOTICE)).toBeVisible()
    await expect(page.locator('model-viewer')).toHaveCount(0)
  })

  test('comes back as a turnable model when the GPU restores it without re-downloading the GLB', async ({
    page,
  }) => {
    const diagnostics: string[] = []
    page.on('console', (msg) => {
      if (msg.text().includes('[viewer:')) diagnostics.push(msg.text())
    })
    await page.evaluate(() => {
      const seen: string[] = []
      ;(window as unknown as { __mountedModelSrcs: string[] }).__mountedModelSrcs = seen
      const canvas = document.querySelector('.stage__canvas')
      if (!canvas) return
      const observer = new MutationObserver(() => {
        const mv = canvas.querySelector('model-viewer') as { src?: string } | null
        if (mv?.src && seen[seen.length - 1] !== mv.src) seen.push(mv.src)
      })
      observer.observe(canvas, { childList: true, subtree: true })
    })
    const requestsBeforeRestore = glbRequests
    await restoreWebglContexts(page)
    await waitForModel(page)
    await expect(page.locator(NOTICE)).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'front' })).toBeEnabled()
    // The live region speaks for the model again, not for the picture (stagePhase.ts).
    await expect
      .poll(async () => (await page.locator('.stage [role="status"]').allInnerTexts()).join(' '))
      .toMatch(/Showing .+ in .+\./)
    await expect(page.getByText(/press the arrow keys to rotate/i)).toHaveCount(1)
    expect(diagnostics.join('\n')).toContain('[viewer:webgl-context-restored]')
    expect(
      diagnostics.filter((line) => line.includes('[viewer:model-load-error]')),
      'restore must not mount <model-viewer> with the revoked blob URL',
    ).toEqual([])
    const mountedSrcs = await page.evaluate(
      () => (window as unknown as { __mountedModelSrcs?: string[] }).__mountedModelSrcs ?? [],
    )
    expect(mountedSrcs).not.toContain(blobSrcBeforeLoss)
    expect(mountedSrcs.length).toBeGreaterThan(0)
    expect(
      glbRequests,
      'restore must reuse the cached GLB blob instead of re-downloading over the network',
    ).toBe(requestsBeforeRestore)
  })

  test('falls back to the picture instead of VARIANT_NOTICE when recovery load fails', async ({
    page,
  }) => {
    // Inject invalid GLB bytes when Stage mints a fresh blob URL on recovery so <model-viewer>
    // dispatches its own real `error` event (Stage.tsx onError) without a network re-fetch.
    await page.evaluate(() => {
      const originalCreate = URL.createObjectURL.bind(URL)
      URL.createObjectURL = () =>
        originalCreate(new Blob(['not a valid glb'], { type: 'model/gltf-binary' }))
    })
    await restoreWebglContexts(page)
    const notice = page.locator(NOTICE)
    await expect(notice).toBeVisible()
    await expect(notice).toHaveText(
      'The 3D view is not available. The colors, fabric and specifications on this page are correct, and you can still send an inquiry below.',
    )
    await expect(notice).not.toContainText(/colourway|colorway/i)
    await expect(page.locator('.stage__picture')).toBeVisible()
    await expect(page.locator('model-viewer')).toHaveCount(0)
  })

  test('stays on the picture while the GPU has not restored it (control)', async ({ page }) => {
    // Without the restore the picture must stay: proves the return above is caused by the
    // GPU's signal, not by something that re-mounts the model regardless.
    await page.waitForTimeout(5_000)
    await expect(page.locator('model-viewer')).toHaveCount(0)
    await expect(page.locator(NOTICE)).toBeVisible()
    await expect(page.getByRole('button', { name: /try 3d again/i })).toBeVisible()
    const announced = (await page.locator('.stage [role="status"]').allInnerTexts()).join(' ')
    expect(announced).not.toMatch(/Showing/)
    await expect(page.getByText(/press the arrow keys to rotate/i)).toHaveCount(0)
  })
})

test('manual TRY 3D AGAIN recovers from context-lost without webglcontextrestored or GLB re-download', async ({
  page,
}) => {
  let glbRequests = 0
  page.on('request', (req) => {
    if (/\.glb(\?|$)/.test(req.url())) glbRequests++
  })
  await page.goto('/n001/wine')
  await waitForModel(page)
  expect(glbRequests).toBe(1)

  // Simulate iOS Safari losing WebGL without ever firing webglcontextrestored.
  await page.evaluate(() => {
    const mv = document.querySelector('model-viewer')
    mv?.dispatchEvent(new CustomEvent('error', { detail: { type: 'webglcontextlost' } }))
  })
  await expect(page.locator(NOTICE)).toBeVisible()
  await expect(page.locator('model-viewer')).toHaveCount(0)

  const retryButton = page.getByRole('button', { name: /try 3d again/i })
  await expect(retryButton).toBeVisible()
  await retryButton.click()

  await waitForModel(page)
  await expect(page.locator(NOTICE)).toHaveCount(0)
  expect(glbRequests, 'manual TRY 3D AGAIN must reuse the cached GLB blob').toBe(1)
})

test('a restored WebGL context after an earlier download retry shows no stale retry readout', async ({
  page,
}) => {
  let glbRequests = 0
  let delayPoster = false
  await page.route(/\/fixtures\/.*\.(webp|png|jpg)/, async (route) => {
    if (delayPoster) await new Promise((resolve) => setTimeout(resolve, 400))
    const response = await route.fetch()
    await route.fulfill({
      response,
      headers: { ...response.headers(), 'cache-control': 'no-store' },
    })
  })
  await page.route(/\.glb(\?|$)/, async (route) => {
    glbRequests++
    // Fail attempt 1 so the initial download succeeds on attempt 2 (downloadAttempt === 2).
    if (glbRequests === 1) {
      await route.abort('failed')
      return
    }
    await route.continue()
  })
  await captureWebglContexts(page)
  await page.goto('/n001/wine')
  await waitForModel(page)
  expect(glbRequests).toBe(2)

  expect(await loseWebglContexts(page), 'no WebGL context was captured to lose').toBeGreaterThan(0)
  await expect(page.locator(NOTICE)).toBeVisible()
  await expect(page.locator('model-viewer')).toHaveCount(0)

  // Hold poster responses and switch to an uncached colourway before restore so
  // placeholderRef.current.complete is false and pictureHeadStart keeps bytesLoaded === 0
  // before downloadWithRetries emits onAttempt(1) — the exact window where a stale
  // downloadAttempt > 1 flips retryWaiting true in WorkingBlock and the live region.
  delayPoster = true
  await page.locator('#colourway-tab-blush').click()

  // Observe every DOM text commit on the stage across restore, including the
  // pictureHeadStart window before downloadWithRetries emits onAttempt(1).
  await page.evaluate(() => {
    const snapshots: string[] = []
    ;(window as unknown as { __restoreSnapshots: string[] }).__restoreSnapshots = snapshots
    const stage = document.querySelector('.stage')
    if (!stage) return
    const record = () => {
      const text = stage.textContent ?? ''
      if (snapshots[snapshots.length - 1] !== text) snapshots.push(text)
    }
    const observer = new MutationObserver(record)
    observer.observe(stage, { childList: true, characterData: true, subtree: true })
  })

  await restoreWebglContexts(page)
  await waitForModel(page)

  const snapshots = await page.evaluate(
    () => (window as unknown as { __restoreSnapshots?: string[] }).__restoreSnapshots ?? [],
  )
  const staleRetry = snapshots.filter((text) =>
    /DOWNLOAD STOPPED|TRYING AGAIN|Trying again/i.test(text),
  )
  expect(staleRetry, 'restore must not flash a stale retry readout or announcement').toEqual([])
})

/**
 * VWR-01 (audit, 29 Nov 2026; owner's decision 30 Nov): a lighting file that is not an HDR keeps the
 * model, lit by model-viewer's neutral light. Before, the whole model failed (`loadfailure`) and the
 * buyer got the picture; live as Sentry VIEWER-R. Planted in the browser's network layer.
 */
test.describe('the lighting file', () => {
  test('when it fails, the model stays, in neutral light, with no uncaught error', async ({
    page,
  }) => {
    const pageErrors: string[] = []
    const diagnostics: string[] = []
    page.on('pageerror', (error) => pageErrors.push(String(error)))
    page.on('console', (msg) => {
      if (msg.text().includes('[viewer:')) diagnostics.push(msg.text())
    })
    await breakLighting(page)
    await page.goto('/n001/wine')
    await waitForModel(page)
    await expect(page.locator(NOTICE)).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'front' })).toBeEnabled()
    expect(
      await page.evaluate(
        () =>
          (document.querySelector('model-viewer') as { environmentImage?: string } | null)
            ?.environmentImage,
      ),
    ).toBe('neutral')
    // Handled, so reported as a diagnostic and never as an uncaught rejection (VIEWER-R was one).
    expect(pageErrors).toEqual([])
    expect(diagnostics.join('\n')).toContain('[viewer:environment-fallback]')
    expect(diagnostics.join('\n')).toContain('not-hdr')
  })

  test('when it is good, the studio light is used, fetched once, and nothing is reported (control)', async ({
    page,
  }) => {
    // Once: the check hands model-viewer the bytes it fetched (lib/environmentImage.ts).
    const lightingRequests: string[] = []
    page.on('request', (request) => {
      if (request.url().endsWith('/env/studio-soft.hdr')) lightingRequests.push(request.url())
    })
    const diagnostics: string[] = []
    page.on('console', (msg) => {
      if (msg.text().includes('[viewer:')) diagnostics.push(msg.text())
    })
    await page.goto('/n001/wine')
    await waitForModel(page)
    expect(
      await page.evaluate(
        () =>
          (document.querySelector('model-viewer') as { environmentImage?: string } | null)
            ?.environmentImage,
      ),
    ).toMatch(/^blob:.*#studio-soft\.hdr$/)
    expect(lightingRequests).toHaveLength(1)
    expect(diagnostics.join('\n')).not.toContain('environment-fallback')
  })

  test('when it is truncated after the #? magic, the model stays in neutral light with no uncaught error', async ({
    page,
  }) => {
    const pageErrors: string[] = []
    const diagnostics: string[] = []
    page.on('pageerror', (error) => pageErrors.push(String(error)))
    page.on('console', (msg) => {
      if (msg.text().includes('[viewer:')) diagnostics.push(msg.text())
    })
    await page.route('**/env/studio-soft.hdr', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/octet-stream',
        body: '#?RADIANCE\n',
      }),
    )
    await page.goto('/n001/wine')
    await waitForModel(page)
    await expect(page.locator(NOTICE)).toHaveCount(0)
    expect(
      await page.evaluate(
        () =>
          (document.querySelector('model-viewer') as { environmentImage?: string } | null)
            ?.environmentImage,
      ),
    ).toBe('neutral')
    expect(pageErrors).toEqual([])
    expect(diagnostics.join('\n')).toContain('[viewer:environment-fallback]')
    expect(diagnostics.join('\n')).toContain('not-hdr')
  })

  test('when it never arrives, the model opens in neutral light with no uncaught error', async ({
    page,
  }) => {
    const pageErrors: string[] = []
    const diagnostics: string[] = []
    page.on('pageerror', (error) => pageErrors.push(String(error)))
    page.on('console', (msg) => {
      if (msg.text().includes('[viewer:')) diagnostics.push(msg.text())
    })
    let releaseHdr!: () => void
    const hdrHold = new Promise<void>((resolve) => {
      releaseHdr = resolve
    })
    await page.route('**/env/studio-soft.hdr', async (route) => {
      await hdrHold
      await route.abort('timedout').catch(() => {})
    })

    await page.clock.install()
    try {
      const hdrRequested = page.waitForRequest('**/env/studio-soft.hdr')
      await page.goto('/n001/wine')
      await hdrRequested
      // The garment first, THEN the jump: 60.5 s also passes the 15 s limit for preparing a model
      // (DECODE_TIMEOUT_MS), so one still opening was given up (CI runs of 24 Dec 2026, twice). The
      // page's own sign, not `loaded`: the limit still counts for a moment after that one is true.
      await waitForModel(page)
      await expect(page.getByRole('button', { name: 'FRONT' })).toBeEnabled()
      await page.clock.fastForward(60_500)
      await page.clock.resume()
      await expect.poll(() => diagnostics.join('\n')).toContain('[viewer:environment-fallback]')
      await expect(page.locator(NOTICE)).toHaveCount(0)
      expect(
        await page.evaluate(
          () =>
            (document.querySelector('model-viewer') as { environmentImage?: string } | null)
              ?.environmentImage,
        ),
      ).toBe('neutral')
      expect(pageErrors).toEqual([])
      expect(diagnostics.join('\n')).toContain('timeout')
    } finally {
      releaseHdr()
    }
  })
})

test.describe('the 3D view shows a focus ring', () => {
  /**
   * ⚠️ ASSERTING THAT THE RULE EXISTS IS NOT ENOUGH, and that is the whole reason
   * this test measures geometry instead.
   *
   * The original rule put the ring on `model-viewer.stage__model`, which is
   * `position: absolute; inset: 0` inside `.stage__canvas` — an `overflow: hidden`
   * box whose edges it therefore matches EXACTLY. An outline at
   * `outline-offset: 2px` paints 2-4px outside the element's border box, i.e.
   * entirely outside the clip, so it had nowhere to go. Measured on the live site
   * 2026-09-04: both boxes at top 77.0, left 11.3, right 363.8, bottom 571.5.
   *
   * The rule shipped, linted, and painted nothing. A test that read
   * `outlineStyle === 'solid'` would have passed against it — the style computes
   * fine, it is the PAINT that is thrown away. Same shape as the `--poster-color`
   * trap in apps/viewer/CLAUDE.md.
   *
   * So the invariant asserted here is the one that actually matters: whatever
   * element carries the ring must have room to paint it. Either it IS the
   * clipping box (an element's own `overflow` never clips its own outline), or it
   * sits far enough inside one.
   */
  // Lives in webgl.spec.ts, not motion-and-layout.spec.ts: `playwright.config.ts`
  // routes only /(webgl|render)\.spec\.ts/ to the project that has a GPU, and the
  // other four projects have no WebGL — so <model-viewer> never mounts there and
  // this test could only ever SKIP. A skipped test reads as green.
  test('the ring has room to paint, not just a rule that computes', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    // The element mounts only after the whole GLB is buffered, and its shadow root
    // is built later still. Querying before that returns null and the test SKIPS,
    // which reads as green — the exact failure this file exists to prevent.
    await page.locator('model-viewer').waitFor({ state: 'attached', timeout: 30_000 })
    await page.waitForFunction(
      () =>
        (document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded === true,
      undefined,
      { timeout: 30_000 },
    )
    // `loaded` is NOT "focusable": model-viewer keeps its focusable inner node at
    // `display: none` until the model is shown, a moment later, and `focus()` on a
    // hidden node is a silent no-op. Measured 2026-09-26 on Playwright 1.63: 6 of 20
    // runs focused nothing (activeElement stayed on the page, inner display "none"),
    // which read as "the ring is missing". Wait for the node the test will focus.
    await page.waitForFunction(
      () => {
        const inner = document
          .querySelector('model-viewer')
          ?.shadowRoot?.querySelector<HTMLElement>('[tabindex="0"]')
        return inner != null && getComputedStyle(inner).display !== 'none'
      },
      undefined,
      { timeout: 30_000 },
    )

    const result = await page.evaluate(() => {
      const mv = document.querySelector('model-viewer') as
        | (HTMLElement & { shadowRoot: ShadowRoot })
        | null
      if (!mv?.shadowRoot) return { skip: 'no model-viewer (poster fallback)' as const }
      const inner = mv.shadowRoot.querySelector<HTMLElement>('[tabindex="0"]')
      if (!inner) return { skip: 'no focusable node in the shadow root' as const }
      inner.focus()

      // Which element actually carries an outline right now?
      const candidates = [mv, ...document.querySelectorAll<HTMLElement>('.stage__canvas, .stage')]
      const outlined = candidates.find((el) => {
        const s = getComputedStyle(el)
        return s.outlineStyle !== 'none' && Number.parseFloat(s.outlineWidth) > 0
      })
      if (!outlined) return { skip: false as const, outlined: null }

      const s = getComputedStyle(outlined)
      const need = Number.parseFloat(s.outlineWidth) + Number.parseFloat(s.outlineOffset)

      // Walk up to the first ancestor that clips.
      let clipper: HTMLElement | null = outlined.parentElement
      while (clipper && getComputedStyle(clipper).overflow === 'visible') {
        clipper = clipper.parentElement
      }
      const selfClips = getComputedStyle(outlined).overflow !== 'visible'
      const a = outlined.getBoundingClientRect()
      const room = clipper
        ? (() => {
            const c = clipper.getBoundingClientRect()
            return Math.min(a.top - c.top, a.left - c.left, c.right - a.right, c.bottom - a.bottom)
          })()
        : Number.POSITIVE_INFINITY

      return {
        skip: false as const,
        outlined:
          outlined.tagName.toLowerCase() + (outlined.className ? `.${outlined.className}` : ''),
        selfClips,
        need,
        room,
        clipper: clipper ? clipper.className || clipper.tagName : null,
      }
    })

    if ('skip' in result && typeof result.skip === 'string') {
      test.skip(true, result.skip)
      return
    }
    const r = result as {
      outlined: string | null
      selfClips: boolean
      need: number
      room: number
      clipper: string | null
    }

    expect(
      r.outlined,
      'nothing carries a focus outline while the 3D view is focused',
    ).not.toBeNull()
    expect(
      r.selfClips || r.room >= r.need,
      `the focus ring is drawn on ${r.outlined}, which needs ${r.need}px outside its own ` +
        `border box, but its clipping ancestor (${r.clipper}) leaves ${r.room}px. The ring ` +
        `is painted and then clipped away — put it on the clipping element itself, whose ` +
        `own overflow does not clip its own outline.`,
    ).toBe(true)
  })
})

test('model_loaded reports how long the visitor actually waited', async ({ page }) => {
  /**
   * ⚠️ THE DURATION WAS COMPUTED ON EVERY LOAD AND THROWN AWAY. The progress bar and
   * the "~8s LEFT" readout cannot exist without it, and `model_loaded` still carried
   * only the product code — so the one question a QR-scan business actually has,
   * "how long does a buyer wait after scanning a tag?", was unanswerable from the
   * data the page already had in its hand.
   *
   * `bytes` rides along because a duration alone is uninterpretable across an
   * 1.8-7.8 MB catalogue: four seconds means very different things for the 1.8 MB
   * pullover and the 7.8 MB bib.
   */
  const events: Array<Record<string, unknown>> = []
  await page.exposeFunction('__captureAnalytics', (detail: Record<string, unknown>) => {
    events.push(detail)
  })
  await page.addInitScript(() => {
    document.addEventListener('run:analytics', (e) => {
      ;(window as unknown as { __captureAnalytics: (d: unknown) => void }).__captureAnalytics(
        (e as CustomEvent).detail,
      )
    })
  })

  await page.goto('/n001/wine')
  await page.locator('model-viewer').waitFor({ state: 'attached', timeout: 30_000 })
  await page.waitForFunction(
    () => (document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded === true,
    undefined,
    { timeout: 30_000 },
  )
  await expect
    .poll(() => events.some((e) => e.event === 'model_loaded'), { timeout: 10_000 })
    .toBe(true)

  const loaded = events.find((e) => e.event === 'model_loaded') as Record<string, string>
  expect(loaded.product, 'the product code was already reported and must remain').toBeTruthy()
  expect(
    loaded.durationMs,
    'model_loaded carried no durationMs — the number is computed for the progress ' +
      'bar on every load and must not be discarded again',
  ).toMatch(/^\d+$/)
  expect(
    Number(loaded.durationMs),
    'a duration of zero means the start timestamp was never stamped',
  ).toBeGreaterThan(0)
  /*
   * ⚠️ `bytes` IS DELIBERATELY NOT ASSERTED, AND THE REASON IS THE SAME FIXTURE GAP
   * DOCUMENTED IN e2e/serve.mjs. The fixture streams the GLB without
   * `content-length`, so `fetchWithProgress` reports `total: 0`, so the field is
   * correctly omitted rather than sent as a lie. Production DOES send the header
   * (measured 2026-09-04, `content-length: 3883016`), so the field will be present
   * in the field data this exists to produce.
   *
   * Asserting it here would mean asserting the fixture's limitation. Asserting the
   * OPPOSITE — that it is absent — would pin the gap in place and fail the day the
   * fixture is fixed. So it is left unasserted with the reason written down, which
   * is the honest third option.
   *
   * This is the second assertion that same missing header has blocked today; the
   * first was the whole `preparing` phase. If the header is ever added — see the
   * warning in serve.mjs about why the attempt was reverted — both become testable.
   */
  expect(
    'bytes' in loaded ? typeof loaded.bytes : 'absent',
    'when bytes IS present it must be a numeric string, never a placeholder',
  ).toMatch(/^(string|absent)$/)
})

test.describe('AR — iOS Quick Look only', () => {
  /**
   * The whole feature is three attributes and a slotted button, and the two things
   * worth guarding are both ABSENCES:
   *
   *   1. `scene-viewer` must never appear in `ar-modes`. Android's Scene Viewer
   *      cannot read a `blob:` URL, and Stage.tsx gives the element a blob so it can
   *      drive the byte-accurate progress readout. model-viewer's own source says a
   *      blob "will cause Scene Viewer to crash or fail silently" — so adding it
   *      would not degrade, it would break, on a device nobody here tests.
   *   2. Our own button must be the one that renders. model-viewer's default AR
   *      button paints inside the shadow root over the canvas, which is the exact
   *      geometry StageControls.tsx measured and moved out in August.
   *
   * ⚠️ WHETHER QUICK LOOK ACTUALLY PLACES THE GARMENT ON A FLOOR CANNOT BE TESTED
   * HERE OR IN THE SIMULATOR — neither has a camera or an ARKit session. That step
   * needs a physical iPhone and is recorded as an owner action in
   * docs/DECISION-AR-SCOPE.md.
   */
  test('is configured for Quick Look and never for Scene Viewer', async ({ page }) => {
    await page.goto('/n001/wine')
    await page.locator('model-viewer').waitFor({ state: 'attached', timeout: 30_000 })
    const config = await page.evaluate(() => {
      const mv = document.querySelector('model-viewer')
      return {
        ar: (mv as unknown as { ar?: boolean })?.ar ?? null,
        modes: mv?.getAttribute('ar-modes') ?? null,
        placement: mv?.getAttribute('ar-placement') ?? null,
        scale: mv?.getAttribute('ar-scale') ?? null,
      }
    })
    // ⚠️ THE PROPERTY, NOT THE ATTRIBUTE — the repo's documented custom-element
    // trap. React sets a boolean JSX prop on a custom element as a property and
    // never reflects it, and model-viewer does not reflect `ar` back: measured
    // `mv.ar === true` while `getAttribute('ar')` is null. The string-valued
    // `ar-modes` / `ar-scale` / `ar-placement` DO arrive as attributes, which is why
    // they are read differently below. The first version of this test asserted
    // `hasAttribute('ar')` and failed against entirely working code.
    expect(config.ar, 'the ar property is gone — AR is off entirely').toBe(true)
    expect(config.modes).toBe('quick-look')
    expect(
      config.modes,
      'scene-viewer is listed. Android cannot read the blob: URL this page gives ' +
        'model-viewer, so AR there crashes or fails silently rather than degrading. ' +
        'See docs/DECISION-AR-SCOPE.md.',
    ).not.toContain('scene-viewer')
    expect(config.modes).not.toContain('webxr')
    expect(
      config.scale,
      'ar-scale is not fixed, so the garment can be resized in AR — which removes ' +
        'the only reason a buyer would use it: judging real size.',
    ).toBe('fixed')
    expect(config.placement).toBe('floor')
  })

  test('offers no AR button on a device that cannot enter AR (negative control)', async ({
    page,
  }) => {
    // Desktop Chrome reports canActivateAR === false. Our button stays in the slot
    // anyway (VA-49), so model-viewer's default can never render in its place, and
    // model-viewer hides the whole slot itself (`display: none`). Asserted as what the
    // visitor gets: nothing drawn, and nothing the Tab key can reach.
    await page.goto('/n001/wine')
    await page.locator('model-viewer').waitFor({ state: 'attached', timeout: 30_000 })
    await page.waitForFunction(
      () =>
        (document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded === true,
      undefined,
      { timeout: 30_000 },
    )
    const canActivate = await page.evaluate(
      () =>
        (document.querySelector('model-viewer') as { canActivateAR?: boolean } | null)
          ?.canActivateAR,
    )
    expect(canActivate, 'desktop unexpectedly reports AR support — rethink this test').toBe(false)
    const ours = page.locator('.stage__ar')
    await expect(ours, 'our AR button left the slot, so the default can take it').toHaveCount(1)
    await expect(ours).toBeHidden()
    expect(
      await ours.evaluate((el: HTMLElement) => {
        el.focus()
        return document.activeElement === el
      }),
      'the AR button is hidden but still takes keyboard focus',
    ).toBe(false)
    // And model-viewer's own default button must not have taken its place.
    const defaultButton = await page.evaluate(() => {
      const mv = document.querySelector('model-viewer') as
        | (HTMLElement & { shadowRoot: ShadowRoot })
        | null
      const el = mv?.shadowRoot?.getElementById('default-ar-button')
      if (!el) return { present: false, area: 0 }
      const box = el.getBoundingClientRect()
      return { present: true, area: Math.round(box.width * box.height) }
    })
    // ⚠️ MEASURE THE BOX, NOT `display`. With AR unavailable the element computes
    // `display: flex` and renders at 0x0 — it paints nothing and covers nothing.
    // Asserting `display === 'none'` failed against correct behaviour. The
    // rendered rectangle is the only thing that answers "is it covering the
    // garment", and it is what StageControls.tsx measured in August.
    expect(
      defaultButton.area,
      "model-viewer's own AR button is painting over the canvas — it covered 26-38px " +
        'of garment when last measured. Our slotted .stage__ar replaces it, and ' +
        'model-viewer shows it only where AR may work.',
    ).toBe(0)
  })

  test.describe('on an iPhone that can open Quick Look', () => {
    // model-viewer decides this ONCE, at import, from two facts (`lib/constants.js`,
    // 4.3.1): "iPhone" in the user agent, and `relList.supports('ar')` on a link.
    // Desktop Chrome has neither, so without this every AR test here runs the
    // desktop path — which is how VA-49 reached production unseen.
    test.use({ userAgent: devices['iPhone 13'].userAgent, viewport: { width: 390, height: 844 } })

    test('only our cube shows, from the first frame to the last, in the corner (VA-49)', async ({
      page,
    }) => {
      await page.addInitScript(() => {
        const supports = DOMTokenList.prototype.supports
        DOMTokenList.prototype.supports = function (this: DOMTokenList, token: string) {
          return token === 'ar' || supports.call(this, token)
        }
        // Every frame of the load: the largest box model-viewer's own button drew.
        const w = window as unknown as { __defaultArMax: number }
        w.__defaultArMax = 0
        const sample = () => {
          const fab = document
            .querySelector('model-viewer')
            ?.shadowRoot?.getElementById('default-ar-button')
          if (fab) {
            const box = fab.getBoundingClientRect()
            w.__defaultArMax = Math.max(w.__defaultArMax, Math.round(box.width * box.height))
          }
          requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      })
      await page.goto('/n001/wine')
      await page.waitForFunction(
        () =>
          (document.querySelector('model-viewer') as { loaded?: boolean } | null)?.loaded === true,
        undefined,
        { timeout: 30_000 },
      )
      expect(
        await page.evaluate(
          () =>
            (document.querySelector('model-viewer') as { canActivateAR?: boolean } | null)
              ?.canActivateAR,
        ),
        'model-viewer did not take this for an AR-capable iPhone — the test would measure nothing',
      ).toBe(true)
      expect(
        await page.evaluate(() => (window as unknown as { __defaultArMax: number }).__defaultArMax),
        "model-viewer's own AR button was drawn during the load: a second button, in another corner",
      ).toBe(0)

      const cube = page.getByRole('button', { name: 'View in your space', exact: true })
      await expect(cube).toBeVisible()
      const box = await cube.boundingBox()
      const stage = await page.locator('model-viewer').boundingBox()
      if (!box || !stage) throw new Error('nothing to measure')
      expect({ width: box.width, height: box.height }).toEqual({ width: 44, height: 44 })
      // The stage's top-right corner, 12px in from both edges.
      expect(Math.round(stage.x + stage.width - (box.x + box.width))).toBe(12)
      expect(Math.round(box.y - stage.y)).toBe(12)
    })
  })
})

/**
 * The offline shell caches the shell — and provably not the garment.
 *
 * ⚠️ THIS LIVES IN THE `webgl` PROJECT ON PURPOSE, AND THE REASON IS THE WHOLE
 * VALUE OF THE TEST. `canRender3D()` returns false without a WebGL context, so in
 * the four DOM projects the page takes the poster path and never downloads a model
 * at all. "No .glb in the cache" would then pass while measuring nothing — this
 * repo's signature failure, recorded in the root CLAUDE.md as fixtures that cannot
 * exhibit the defect. Here a real GLB is really fetched, same-origin, from
 * `e2e/serve.mjs`, so the assertion has something to be wrong about.
 *
 * `docs/DECISION-OFFLINE-SCOPE.md` is the owner decision this defends: 53.69 MB of
 * garments are NOT precached, for four measured reasons.
 */
test('the offline shell caches the shell and never the garment', async ({ page }) => {
  let glbFinished = false
  let swRequestedDuringGlb = false
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/sw.js' && !glbFinished) {
      swRequestedDuringGlb = true
    }
  })
  page.on('requestfinished', (request) => {
    if (new URL(request.url()).pathname.endsWith('.glb')) {
      glbFinished = true
    }
  })

  await page.goto('/n001/wine')

  const hasWebGL = await page.evaluate(() => {
    try {
      return Boolean(document.createElement('canvas').getContext('webgl2'))
    } catch {
      return false
    }
  })
  test.skip(!hasWebGL, 'no WebGL context on this runner')

  // Wait for a real model first — registration is deferred until `model_loaded`, so
  // the GLB transfer finishes before `/sw.js` is requested and the .glb assertion below
  // is not vacuous.
  await page.waitForFunction(
    () => {
      const mv = document.querySelector('model-viewer') as { loaded?: boolean } | null
      return Boolean(mv?.loaded)
    },
    null,
    { timeout: 60_000 },
  )

  // Wait for the worker to take control. Registration happens after `load` + `model_loaded`,
  // so polling beats a fixed timeout, which is a race this suite has already lost twice.
  await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), null, {
    timeout: 30_000,
  })

  expect(swRequestedDuringGlb, '/sw.js was requested before the 3D GLB finished transferring').toBe(
    false,
  )

  const state = await page.evaluate(async () => {
    const cached: string[] = []
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const request of await cache.keys()) cached.push(new URL(request.url).pathname)
    }
    const fetched = performance
      .getEntriesByType('resource')
      .map((entry) => new URL(entry.name).pathname)
    return { cached, glbFetched: fetched.filter((path) => path.endsWith('.glb')) }
  })

  // POSITIVE CONTROL, and it is not optional: without it a worker that failed to
  // install at all would satisfy every assertion below by having an empty cache.
  // The entry stylesheet is inlined into index.html and deliberately omitted from SHELL,
  // so check the cached shell scripts and `/meshopt_decoder.js` instead.
  expect(state.cached, 'the shell decoder must be cached, or the cache is simply empty').toContain(
    '/meshopt_decoder.js',
  )
  expect(
    state.cached.filter((path) => path.endsWith('.js')),
    'the shell scripts must be cached, or the cache is simply empty',
  ).not.toEqual([])

  // The model really was downloaded — this is what makes the next assertion mean
  // something.
  expect(state.glbFetched, 'no GLB was fetched, so the cache assertion proves nothing').not.toEqual(
    [],
  )

  expect(
    state.cached.filter((path) => path.endsWith('.glb')),
    'a garment reached the cache — see docs/DECISION-OFFLINE-SCOPE.md',
  ).toEqual([])

  /**
   * ⚠️ THE RENDERER IS CHECKED AGAINST THE SHELL, NOT THE CACHE, AND THE FIRST
   * VERSION OF THIS GOT IT WRONG — CI caught it, twice green locally beforehand.
   *
   * It asserted `state.cached` held no `model-viewer`, under the message
   * "model-viewer was precached". Those are different claims. The cache holds the
   * precached SHELL *plus* whatever the visitor actually fetched, and `/assets/` is
   * cache-first — so on a page that really renders 3D, model-viewer is fetched and
   * runtime-cached. That is correct: the bytes were already paid for and the file is
   * content-hashed and immutable. Caching it afterwards costs nothing and helps.
   *
   * What must never happen is model-viewer being in the PRECACHE SHELL, which would
   * download 1.0 MB up front for a visitor who may never render 3D — defeating the
   * dynamic import in Stage.tsx and the Save-Data guard in canRender3D().
   *
   * Reading /sw.js also closes the gap the 2026-09-05 verification named: until now
   * the only test of the shell's contents ran against a hand-written fixture bundle
   * in sw.test.ts, so nothing checked what the build actually emitted.
   */
  const shell = await page.evaluate(async () => {
    const source = await fetch('/sw.js').then((response) => response.text())
    const body = source.match(/const SHELL = \[([\s\S]*?)\n\]/)?.[1]
    if (body === undefined) return null
    // `?? ''` then filter, rather than a non-null assertion: a capture group is
    // `string | undefined` to TypeScript, and this file is typechecked by `tsc` as
    // well as run by Playwright. Playwright transpiles without type checking, so a
    // suite that passes locally can still fail `pnpm typecheck` — which is exactly
    // what happened here.
    return [...body.matchAll(/"([^"]+)"/g)].map((match) => match[1] ?? '').filter(Boolean)
  })

  expect(shell, '/sw.js did not parse — the shell could not be read at all').not.toBeNull()
  expect(shell?.length ?? 0, 'an empty shell would satisfy every assertion below').toBeGreaterThan(
    3,
  )
  expect(
    (shell ?? []).filter((path) => path.endsWith('.css')),
    'inlined entry CSS must not be precached in SHELL',
  ).toEqual([])
  expect(
    (shell ?? []).filter((path) => path.includes('model-viewer')),
    'model-viewer is in the PRECACHE SHELL, defeating its own dynamic import',
  ).toEqual([])
  expect(
    (shell ?? []).filter((path) => path.endsWith('.glb')),
    'a garment is in the precache shell — see docs/DECISION-OFFLINE-SCOPE.md',
  ).toEqual([])
})

/*
 * Polish F4 (the owner's answer to Q19, 2026-10-04): ONE pointer. Over the 3D model the dot and
 * ring step aside and the browser's grab hand shows (model-viewer draws it inside its own shadow
 * root); over a control laid on the model they come back and the ring grows. Here, because only
 * this project draws the real model (the DOM projects run the poster-first fallback).
 * packages/shared/src/cursorRules.ts.
 */
test('over the 3D model the dot and ring step aside for the grab hand (F4)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(`Object.defineProperty(Navigator.prototype, 'webdriver', {
    get: () => false,
    configurable: true,
  })`)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/n001/wine')
  await expect(page.locator('model-viewer'), 'no 3D model, so this measures nothing').toBeVisible()
  await page.locator('.cursor-dot').waitFor({ state: 'attached' })
  // As a person the cookie card shows (it hides under automation), and at this size it lies
  // over the camera buttons; answer it first, as a visitor would.
  const decline = page.getByRole('button', { name: /^decline$/i })
  if (await decline.isVisible()) await decline.click()

  const centre = async (selector: string) => {
    const box = await page.locator(selector).first().boundingBox()
    expect(box, `${selector} is not on the page`).not.toBeNull()
    return { x: (box?.x ?? 0) + (box?.width ?? 0) / 2, y: (box?.y ?? 0) + (box?.height ?? 0) / 2 }
  }
  const state = () =>
    page.evaluate(() => ({
      dot: document.querySelector('.cursor-dot')?.getAttribute('data-hidden'),
      ring: document.querySelector('.cursor-ring')?.getAttribute('data-hidden'),
      grows: document.querySelector('.cursor-ring')?.getAttribute('data-pointer'),
      model: getComputedStyle(document.querySelector('model-viewer') as Element).cursor,
      page: getComputedStyle(document.body).cursor,
    }))

  const heading = await centre('h1')
  await page.mouse.move(heading.x, heading.y)
  await page.mouse.move(heading.x + 4, heading.y, { steps: 3 })
  await expect
    .poll(state)
    .toMatchObject({ dot: 'false', ring: 'false', grows: 'false', page: 'none' })

  const model = await centre('model-viewer')
  await page.mouse.move(model.x, model.y, { steps: 4 })
  await expect
    .poll(state, { message: 'the dot and ring stayed over the 3D model' })
    .toMatchObject({ dot: 'true', ring: 'true', model: 'auto' })

  const button = await centre('.camera-btn:not(:disabled)')
  await page.mouse.move(button.x, button.y, { steps: 4 })
  await expect
    .poll(state, { message: 'over a control on the model the dot and ring did not come back' })
    .toMatchObject({ dot: 'false', ring: 'false', grows: 'true' })
})

/*
 * The pan dot lets the pointer through (PR #200, 2026-10-18; stageConfig.ts PAN_TARGET_STYLE).
 * model-viewer's own 8px dot hangs just below and right of the garment's exact centre, outside the
 * layer its controls listen on, so a wheel over it scrolled the page 300px instead of zooming. What
 * would have to break: the slot left to model-viewer's default, our dot taking the pointer, or the
 * dot losing the look a buyer sees while panning. Measured on the build before the fix: 3 of these
 * 9 points were `default-pan-target`, and the wheel moved the page 300px.
 * Since 17 Dec 2026 (theme B) a plain wheel scrolls the page on purpose, so the zoom here is
 * Ctrl + wheel, which is also what a trackpad pinch sends: it must zoom at the very centre too.
 */
test('+ and − zoom the garment, quick presses add up, and FRONT brings it home', async ({
  page,
}) => {
  await page.goto('/n001/wine')
  const model = page.locator('model-viewer')
  await expect
    .poll(() => model.evaluate((element) => (element as unknown as { loaded: boolean }).loaded), {
      timeout: 30000,
    })
    .toBe(true)
  const fov = () =>
    model.evaluate((element) =>
      (element as unknown as { getFieldOfView: () => number }).getFieldOfView(),
    )
  const zoomIn = page.getByRole('button', { name: 'Zoom in' })
  const zoomOut = page.getByRole('button', { name: 'Zoom out' })
  const front = page.getByRole('button', { name: 'front', exact: true })
  const home = await fov()
  // − at the opening view has nowhere to go: it says nothing and leaves FRONT lit (23 Dec 2026).
  await front.click()
  await zoomOut.click()
  await expect(front).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Zoomed out.')).toHaveCount(0)
  await zoomIn.click()
  await expect.poll(fov, 'one press of + did not zoom').toBeLessThan(home * 0.95)
  await page.waitForTimeout(800)
  const one = await fov()
  await front.click()
  await expect.poll(async () => Math.abs((await fov()) - home)).toBeLessThan(0.5)

  // Three presses inside one glide: each starts from the last goal, not from the pose in flight.
  await zoomIn.evaluate((button) => {
    for (let i = 0; i < 3; i += 1) (button as HTMLButtonElement).click()
  })
  await expect.poll(fov, 'quick presses did not add up').toBeLessThan(one * 0.95)
  await page.waitForTimeout(800)
  const three = await fov()
  await zoomOut.click()
  await expect.poll(fov, '− did not zoom out').toBeGreaterThan(three * 1.05)
  await expect(page.getByText('Zoomed out.')).toHaveCount(1)
})

test('Ctrl + wheel at the very centre of the garment zooms it, and never scrolls the page', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/n001/wine')
  const model = page.locator('model-viewer')
  await expect(model, 'no 3D model, so this measures nothing').toBeVisible()
  await expect
    .poll(() => model.evaluate((element) => (element as unknown as { loaded: boolean }).loaded), {
      timeout: 30000,
    })
    .toBe(true)

  // Asked of model-viewer's own tree, a few pixels round the centre, so no pixel rounding decides.
  const probe = await model.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    const hits = [-3, 0, 3].flatMap((dx) =>
      [-3, 0, 3].map((dy) => {
        const hit = element.shadowRoot?.elementFromPoint(cx + dx, cy + dy)
        return hit ? hit.id || hit.className || hit.tagName : 'nothing'
      }),
    )
    const dot = element.querySelector('[slot="pan-target"]')
    const look = dot && getComputedStyle(dot)
    return {
      cx,
      cy,
      hits,
      dot: look && {
        width: dot.getBoundingClientRect().width,
        border: look.borderTopWidth,
        pointerEvents: look.pointerEvents,
      },
    }
  })
  expect(probe.hits, 'what lies round the centre of the garment').not.toContain(
    'default-pan-target',
  )
  expect(probe.hits).not.toContain('nothing')
  // Still the dot a buyer sees while panning: model-viewer's 6px with its 1px ring, 8px across.
  expect(probe.dot).toEqual({ width: 8, border: '1px', pointerEvents: 'none' })

  // The wheel itself, 3px below and right of the centre, where the old dot lay.
  const fov = () =>
    model.evaluate((element) =>
      (element as unknown as { getFieldOfView: () => number }).getFieldOfView(),
    )
  await page.mouse.move(probe.cx + 3, probe.cy + 3)
  const before = await page.evaluate(() => Math.round(window.scrollY))
  const fovBefore = await fov()
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -300)
  await page.keyboard.up('Control')
  await page.waitForTimeout(1200)
  expect(
    await page.evaluate(() => Math.round(window.scrollY)),
    'the page scrolled under the garment',
  ).toBe(before)
  expect(await fov(), 'Ctrl + wheel at the centre did not zoom').toBeLessThan(fovBefore)
})

/*
 * Polish F12 (2026-10-04): the download's percentage came back. Production's models arrive
 * gzipped with no `content-length` (measured live that day), and this server sends none either,
 * so the total is the size in the garment data (`glbBytes`). Slowed through CDP to
 * 60 kB/s, or the 86 kB fixture is gone before a reading can be taken. Since 25 Dec 2026 (D67) a
 * model without that size says it itself, in its first 12 bytes, so the second case, which takes
 * the size out of the data and once expected no percentage, must see the same true one. No total at
 * all is `fetchWithProgress.test.ts`'s, in packages/shared.
 */
for (const withSize of [true, false]) {
  test(
    withSize
      ? 'the download shows a percentage with no content-length, from the size in the data (F12)'
      : 'without the size in the data the model’s own first bytes give the percentage (D67)',
    async ({ page }) => {
      test.setTimeout(90_000)
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Network.enable')
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 50,
        downloadThroughput: 60_000,
        uploadThroughput: 60_000,
      })
      const lengths: (string | null)[] = []
      page.on('response', (response) => {
        if (response.url().includes('/fixtures/n001.glb')) {
          lengths.push(response.headers()['content-length'] ?? null)
        }
      })
      if (!withSize) {
        await page.route('**/api/public/viewer/**', async (route) => {
          const response = await route.fetch()
          const body = (await response.json()) as { product?: { glbBytes?: unknown } }
          if (body.product) body.product.glbBytes = null
          await route.fulfill({ response, json: body })
        })
      }
      await page.goto('/n001/wine')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 60_000 })

      const percents: number[] = []
      const deadline = Date.now() + 60_000
      while (Date.now() < deadline) {
        const title = await page.evaluate(() => {
          const block = document.querySelector('.stage__loading')
          if (!block) return null
          const started = !block
            .querySelector('.working__meta')
            ?.textContent?.startsWith('Preparing')
          return started
            ? `${block.querySelector('.stage__loading-title')?.textContent} ${block.querySelector('.working__pct')?.textContent}`
            : ''
        })
        if (title === null) break // the readout left: the model is in
        const percent = /(\d+)%/.exec(title)
        if (percent && title.startsWith('Working')) percents.push(Number(percent[1]))
        await page.waitForTimeout(60)
      }
      await expect(page.locator('model-viewer'), 'the model never arrived').toBeVisible()
      expect(lengths, 'the model was not fetched once, with no length, as in production').toEqual([
        null,
      ])
      expect(percents.length, `percentages seen: ${percents.join(', ')}`).toBeGreaterThanOrEqual(3)
      expect(Math.max(...percents)).toBeLessThan(100)
    },
  )
}

/**
 * Radius-only camera moves (such as `resetRadius()` after a two-finger release or a
 * programmatic orbit jump at a fixed field of view) must rebuild the projection matrix.
 *
 * `model-viewer` only calls `camera.updateProjectionMatrix()` on field-of-view changes,
 * never on radius-only moves. Without `refreshAdaptiveNearPlane()` in `onCameraChange`,
 * moving from a far orbit (large adaptive `near`) to a close orbit at the same FOV leaves
 * three.js projecting with the stale far-orbit near plane, clipping the garment away.
 */
test('radius-only orbit change refreshes projectionMatrix and keeps the garment unclipped', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/n001/wine')
  await waitForModel(page)

  const readCameraState = () =>
    page.evaluate(() => {
      const mv = document.querySelector('model-viewer') as
        | (HTMLElement & {
            getCameraOrbit?: () => { theta: number; phi: number; radius: number }
            getFieldOfView?: () => number
            getDimensions?: () => { x: number; y: number; z: number }
          })
        | null
      if (!mv) return null
      type CameraInfo = {
        near: number
        far: number
        projectionMatrix: { elements: ArrayLike<number> }
      }
      let camera: CameraInfo | null = null
      for (const symbol of Object.getOwnPropertySymbols(mv)) {
        if (symbol.description !== 'scene') continue
        const scene = (mv as unknown as Record<symbol, unknown>)[symbol] as
          | { isObject3D?: boolean; camera?: CameraInfo }
          | undefined
        if (scene?.isObject3D === true && scene.camera) {
          camera = scene.camera
          break
        }
      }
      if (!camera) return null
      const orbit = mv.getCameraOrbit?.()
      const dims = mv.getDimensions?.()
      return {
        orbitRadius: orbit?.radius ?? Number.NaN,
        fov: mv.getFieldOfView?.() ?? Number.NaN,
        dims,
        near: camera.near,
        far: camera.far,
        proj10: camera.projectionMatrix.elements[10] ?? Number.NaN,
        proj14: camera.projectionMatrix.elements[14] ?? Number.NaN,
      }
    })

  // Count garment cloth pixels (wine) and printed artwork pixels (red bar + light RUN logo)
  // in the central viewport. At 1.0 m the garment fills most of the frame, so sampling (0, 0)
  // as background would sample the garment itself; checking the cloth and print colours
  // directly proves both the garment and its printed artwork survived unclipped.
  const countVisibleGarmentAndPrint = async (savePath?: string) => {
    const shot = await page.locator('model-viewer').screenshot(savePath ? { path: savePath } : {})
    const b64 = shot.toString('base64')
    return page.evaluate(async (encoded) => {
      const img = new Image()
      img.src = `data:image/png;base64,${encoded}`
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')
      if (!ctx) return { cloth: -1, print: -1 }
      ctx.drawImage(img, 0, 0)
      const { data } = ctx.getImageData(0, 0, img.width, img.height)
      let cloth = 0
      let print = 0
      const x0 = Math.floor(img.width * 0.25)
      const x1 = Math.floor(img.width * 0.75)
      const y0 = Math.floor(img.height * 0.2)
      const y1 = Math.floor(img.height * 0.8)
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * img.width + x) * 4
          const r = data[i] ?? 0
          const g = data[i + 1] ?? 0
          const b = data[i + 2] ?? 0
          // Dark wine cloth: low-to-mid luminance with red dominant over green and blue.
          if (r > 55 && r < 145 && r > g + 20 && r > b + 20) cloth++
          // Printed red accent stripe: saturated red well above green and blue.
          if (r > 150 && r > g + 80 && r > b + 80) print++
        }
      }
      return { cloth, print }
    }, b64)
  }

  // Allow unconstrained orbit radius so we can pull far back and then step close at a fixed FOV.
  await page.evaluate(() => {
    const mv = document.querySelector('model-viewer') as
      | (HTMLElement & {
          cameraOrbit?: string
          maxCameraOrbit?: string
          minCameraOrbit?: string
          jumpCameraToGoal?: () => void
        })
      | null
    if (!mv) return
    mv.minCameraOrbit = 'auto auto 0.5m'
    mv.maxCameraOrbit = 'auto auto 6m'
    mv.cameraOrbit = '0deg 75deg 3.2m'
    mv.jumpCameraToGoal?.()
  })

  await expect
    .poll(async () => (await readCameraState())?.orbitRadius ?? 0, { timeout: 15_000 })
    .toBeGreaterThan(3.0)

  const farState = await readCameraState()
  expect(farState, 'internal three.js camera not found').not.toBeNull()
  if (!farState) return

  // Step closer by radius ONLY (FOV untouched). Without refreshAdaptiveNearPlane in
  // onCameraChange, three.js keeps the far-orbit near plane (~1.2 m) while the camera
  // sits at 1.0 m, clipping the garment out of the frame.
  await page.evaluate(() => {
    const mv = document.querySelector('model-viewer') as
      | (HTMLElement & { cameraOrbit?: string; jumpCameraToGoal?: () => void })
      | null
    if (!mv) return
    mv.cameraOrbit = '0deg 75deg 1.0m'
    mv.jumpCameraToGoal?.()
  })

  await expect
    .poll(async () => (await readCameraState())?.orbitRadius ?? 99, { timeout: 15_000 })
    .toBeLessThan(1.1)

  // Let at least two animation frames render at the new radius.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )

  const nearState = await readCameraState()
  expect(nearState, 'internal three.js camera not found after move').not.toBeNull()
  if (!nearState) return

  // Confirm it was a radius-only move: FOV stayed constant while orbitRadius and near shrank.
  expect(nearState.fov, 'field of view changed during a radius-only move').toBeCloseTo(
    farState.fov,
    1,
  )
  expect(nearState.orbitRadius).toBeLessThan(farState.orbitRadius - 1.5)
  expect(nearState.near).toBeLessThan(farState.near * 0.5)

  // Three.js PerspectiveCamera projectionMatrix[14] = -2 * far * near / (far - near).
  const expectedProj14 = (-2 * nearState.far * nearState.near) / (nearState.far - nearState.near)
  const expectedProj10 = -(nearState.far + nearState.near) / (nearState.far - nearState.near)
  expect(
    nearState.proj14,
    'camera.projectionMatrix did not update on a radius-only camera-change event',
  ).not.toBeCloseTo(farState.proj14, 3)
  expect(nearState.proj14).toBeCloseTo(expectedProj14, 3)
  expect(nearState.proj10).toBeCloseTo(expectedProj10, 3)

  // And the rendered garment + printed artwork actually draw on screen rather than being clipped away.
  const shotPath = process.env.NEAR_PLANE_SHOT
  const rendered = await countVisibleGarmentAndPrint(shotPath)
  expect(
    rendered.cloth,
    'the garment cloth was clipped out of the frame after a radius-only move — stale near plane',
  ).toBeGreaterThan(50_000)
  expect(
    rendered.print,
    'the printed artwork was clipped out of the frame after a radius-only move — stale near plane',
  ).toBeGreaterThan(1_000)
})

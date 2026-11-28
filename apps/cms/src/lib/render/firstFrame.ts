/**
 * №03's first frame, without the long task (audit of 28 Nov 2026).
 *
 * ⚠️ WHY. The audit measured one task of about 1.2 s mid-scroll as the live garment started. A CPU
 * profile of that frame on 28 Nov put 1,200 ms in one call, model-viewer 4.4.0's `copyPixels`
 * (lib/three-components/Renderer.js): model-viewer draws a model's first frame the moment it has
 * loaded, and we load a screen early (LiveGarment.tsx), so that frame is drawn OFF screen and copied
 * to a 2D canvas, and the copy makes the page wait for the graphics chip to finish everything it was
 * given, above all compiling the garment's shaders for the first time. Two levers, both here:
 *
 *   1. `pauseRendering` stops model-viewer's draw loop at `before-render` (fired after the model is
 *      ready and before its first draw; `load` comes only after that draw), and LiveGarment resumes
 *      it once the block is ON screen, where model-viewer draws straight into its own canvas and
 *      copies nothing.
 *   2. `compileFirst` asks three.js to compile the scene's shaders in parallel (`compileAsync`, which
 *      uses `KHR_parallel_shader_compile` where the browser has it) before that first draw, so the
 *      draw does not wait for them on the page's thread.
 *
 * The internals are reached the way `camera-near-plane.ts` reaches the camera, by symbol description,
 * and every step is optional: a model-viewer whose insides moved is left to draw as it always did.
 */

type Loop = ((time: number, frame?: unknown) => void) | null

type Three = {
  setAnimationLoop(callback: Loop): void
  compileAsync?: (scene: object, camera: object) => Promise<unknown>
}

type ViewerRenderer = {
  threeRenderer?: Three
  scenes?: { size: number }
  render(time: number, frame?: unknown): void
}

/** The value behind a symbol named `description`, on the element or anywhere up its classes. */
function bySymbol(element: object, description: string): unknown {
  for (let at: object | null = element; at; at = Object.getPrototypeOf(at)) {
    const key = Object.getOwnPropertySymbols(at).find((s) => s.description === description)
    if (key) return (element as Record<symbol, unknown>)[key]
  }
  return undefined
}

function rendererOf(element: unknown): ViewerRenderer | null {
  if (!element || typeof element !== 'object') return null
  const renderer = bySymbol(element, 'renderer') as ViewerRenderer | undefined
  return renderer &&
    typeof renderer.render === 'function' &&
    typeof renderer.threeRenderer?.setAnimationLoop === 'function'
    ? renderer
    : null
}

function sceneOf(element: unknown): { scene: object; camera: object } | null {
  if (!element || typeof element !== 'object') return null
  const scene = bySymbol(element, 'scene') as { isObject3D?: boolean; camera?: object } | undefined
  return scene?.isObject3D === true && scene.camera ? { scene, camera: scene.camera } : null
}

/**
 * Stops model-viewer's draw loop; returns the call that starts it again (once), or `null` when the
 * element has no loop to stop. The resume draws through model-viewer's own `render`, exactly the loop
 * `registerScene` installs, and starts nothing once no model is left to draw (the visitor left).
 */
export function pauseRendering(element: unknown): (() => void) | null {
  const renderer = rendererOf(element)
  const three = renderer?.threeRenderer
  if (!renderer || !three) return null
  three.setAnimationLoop(null)
  let resumed = false
  return () => {
    if (resumed) return
    resumed = true
    if ((renderer.scenes?.size ?? 0) === 0) return
    three.setAnimationLoop((time, frame) => renderer.render(time, frame))
  }
}

/** Compiles the model's shaders in parallel; settles either way, and at once where it cannot. */
export async function compileFirst(element: unknown): Promise<void> {
  const three = rendererOf(element)?.threeRenderer
  const found = sceneOf(element)
  if (!three?.compileAsync || !found) return
  try {
    await three.compileAsync(found.scene, found.camera)
  } catch {
    // A lost context or an unusual material: the first draw compiles what is left, as before.
  }
}

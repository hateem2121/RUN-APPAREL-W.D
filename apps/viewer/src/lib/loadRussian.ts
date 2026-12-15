import { registerRussian } from './locale'
import { reloadOnChunkFailure, type StaleChunkDeps } from './staleChunkReload'

/**
 * Loads the Russian words chunk (`lib/ru.ts`) and registers it. Called by `main.tsx` on a Russian
 * page before the first render; an English page never calls it, so it never fetches the chunk.
 * (The shared modules both chunks use are grouped in `vite.config.ts`, which says why.)
 */
export function loadRussian(deps?: StaleChunkDeps): Promise<void> {
  return reloadOnChunkFailure('ru', import('./ru'), deps).then((m) => registerRussian(m.RU_PACK))
}

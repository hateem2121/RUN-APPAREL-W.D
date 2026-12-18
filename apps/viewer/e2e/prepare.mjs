import { execSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Make the e2e suite runnable from a cold checkout. Run by the Playwright
 * webServer command BEFORE serve.mjs, so the built dist + fixtures exist by
 * the time Playwright polls the server:
 *  1. generate asset-pipeline fixtures (posters + merged GLB) if absent,
 *  2. build the viewer with an EMPTY api base so it calls the same-origin mock.
 */
const viewerDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = join(viewerDir, '..', '..')

// `npx --yes pnpm@12.15.0`, NEVER a bare `pnpm`, for the reason apps/cms/e2e/prepare.mjs
// gives: a bare `pnpm` that is absent or a dangling symlink exits 127 inside this child
// process, and Playwright reports only `Timed out waiting 120000ms from config.webServer`.
const PNPM = 'npx --yes pnpm@12.15.0'

// cover-new.glb joined the seed on 2026-09-27: a checkout seeded before then has n001.glb
// and not it, and would 404 the covered-print fixture instead of re-seeding.
const assetMarkers = ['n001.glb', join('placeholders', 'cover-new.glb')].map((f) =>
  join(repoRoot, 'tools', 'asset-pipeline', 'output', f),
)

if (process.env.E2E_PREBUILT === '1') {
  const required = [join(viewerDir, 'dist', 'index.html'), ...assetMarkers]
  const missing = required.filter((p) => !existsSync(p))
  if (missing.length > 0) {
    throw new Error(
      `[viewer-e2e] E2E_PREBUILT=1 is set, but required prebuilt artifacts are missing:\n  - ${missing.join('\n  - ')}\n` +
        'Download the prebuilt viewer and asset artifacts or unset E2E_PREBUILT to build locally.',
    )
  }
  process.stdout.write('[viewer-e2e] using prebuilt viewer and seeded assets (E2E_PREBUILT=1)\n')
} else {
  const seeded = assetMarkers.every((p) => existsSync(p))
  if (!seeded) {
    execSync(`${PNPM} seed:assets`, { cwd: repoRoot, stdio: 'inherit' })
  }
  execSync(`${PNPM} build`, {
    cwd: viewerDir,
    stdio: 'inherit',
    env: { ...process.env, VITE_API_BASE_URL: '' },
  })
}

/**
 * Build the CMS so `next start` has something to serve.
 *
 * Runs inside Playwright's `webServer.command`, before the readiness poll, so `.next/`
 * always exists by the time serve.mjs answers. Mirrors apps/viewer/e2e/prepare.mjs.
 *
 * ⚠️ `npx --yes pnpm@12.15.0`, NEVER A BARE `pnpm`. This is the exact shape that cost
 * two sessions: `pnpm` may not be on PATH, and on this machine it has been present,
 * absent, AND present-but-broken (a symlink into a Node cellar a later Node replaced —
 * `command -v` finds it and running it fails). A bare `pnpm` here exits 127 inside a
 * child process, and the only symptom Playwright surfaces is
 * `Timed out waiting 120000ms from config.webServer` two minutes later, with the real
 * status buried. The viewer's prepare.mjs carries the same warning for the same reason.
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CMS = join(dirname(fileURLToPath(import.meta.url)), '..')
const REPO = join(CMS, '..', '..')

const run = (label, args) => {
  process.stdout.write(`[cms-e2e] ${label}\n`)
  const result = spawnSync('npx', ['--yes', 'pnpm@12.15.0', ...args], {
    cwd: REPO,
    stdio: 'inherit',
    // ⚠️ Strip a PORT inherited from the developer's shell. `next build` does not read
    // it, but anything this shells out to might, and the failure mode is silent.
    env: { ...process.env, PORT: undefined, NODE_ENV: undefined },
  })
  if (result.status !== 0) {
    throw new Error(
      `[cms-e2e] "${label}" exited ${result.status}. ` +
        'If that status is 127 the command was not found — see the pnpm note at the ' +
        'top of this file before assuming the build is broken.',
    )
  }
}

// Skip the rebuild when E2E_PREBUILT=1 is explicitly set (CI downloads the prebuilt
// `.next` artifact from `verify-build`), failing loudly if the build marker is absent.
// Otherwise preserve local/cold-checkout behavior: reuse an existing build locally, or
// rebuild when CI=1 or `.next/BUILD_ID` is missing.
const buildId = join(CMS, '.next', 'BUILD_ID')

if (process.env.E2E_PREBUILT === '1') {
  if (!existsSync(buildId)) {
    throw new Error(
      `[cms-e2e] E2E_PREBUILT=1 is set, but required build marker is missing: ${buildId}. ` +
        'Download the prebuilt CMS artifact or unset E2E_PREBUILT to build locally.',
    )
  }
  process.stdout.write('[cms-e2e] using prebuilt CMS (.next/BUILD_ID present, E2E_PREBUILT=1)\n')
} else if (process.env.CI || !existsSync(buildId)) {
  run('building the CMS', ['--filter', '@run-apparel/cms', 'build'])
} else {
  process.stdout.write('[cms-e2e] reusing the existing build (set CI=1 to force)\n')
}

// Ensure build-generated static Markdown twins and LLM index templates exist in `public/_md/`
// (gitignored, so CI's `e2e-cms-next` artifact does not include them). Generating them takes
// ~5 s and prevents 503/404 responses on `/llms.txt`, `/ru/llms.txt`, `/llms-full.txt`, and `*.md`.
const mdMarker = join(CMS, 'public', '_md', '_templates', 'llms.json')
if (!existsSync(mdMarker)) {
  process.stdout.write('[cms-e2e] generating static Markdown assets (public/_md)\n')
  const genResult = spawnSync(process.execPath, [join(CMS, 'scripts', 'gen-md-twins.mjs')], {
    cwd: CMS,
    stdio: 'inherit',
    env: { ...process.env, PORT: undefined, NODE_ENV: undefined },
  })
  if (genResult.status !== 0) {
    throw new Error(`[cms-e2e] "generating static Markdown assets" exited ${genResult.status}.`)
  }
}

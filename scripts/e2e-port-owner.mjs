import { spawnSync } from 'node:child_process'

/**
 * Whose server is on a browser-test port, before a `playwright.config.ts` reuses it.
 *
 * SHARED since 30 Nov 2026 by the website's config (4174, `apps/cms/playwright.config.ts`, through
 * `apps/cms/e2e/portOwner.mjs`) and the viewer's (4173, `apps/viewer/playwright.config.ts`). It lives
 * here, outside both apps, because Biome refuses imports between apps (`biome.jsonc`). The viewer's
 * config reused any server on 4173 until then, and on 24 Nov a viewer run most likely tested another
 * session's build.
 *
 * ⚠️ WHY (29 Nov 2026). Locally the config reuses a server already listening on 4174
 * (`reuseExistingServer: !process.env.CI`), and two Claude sessions share this Mac: another session's
 * `next-server`, started in its own worktree, answered one of my runs, and a new test "passed 20 of
 * 20" on ITS build. The viewer's 4173 and the gates' own website run already refuse a busy port
 * (`freePort`, `.claude/skills/gates/run-gates.mjs`); a plain `npx playwright test` here did not.
 *
 * A server counts as this checkout's when its working folder belongs to the same git checkout:
 * compared by `git rev-parse --show-toplevel`, never by path prefix, because worktrees sit INSIDE the
 * main checkout's folder (`.claude/worktrees/…`). A server outside any checkout is foreign too. Where
 * this cannot tell (no `lsof`), it says nothing and the old reuse stands.
 *
 * @param {number} port
 * @param {string} ownRoot this checkout's top folder
 * @param {(command: string, args: string[]) => { status: number | null, stdout?: string | Buffer, error?: Error }} [run]
 * @returns {string | null} why the server on `port` must not be reused, or null
 */
export function foreignServer(port, ownRoot, run = runCommand) {
  const listening = run('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'])
  if (listening.error || listening.status !== 0) return null
  const pid = String(listening.stdout ?? '')
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean)
  if (!pid) return null
  const cwd = String(run('lsof', ['-a', '-p', pid, '-d', 'cwd', '-Fn']).stdout ?? '')
    .split('\n')
    .find((line) => line.startsWith('n'))
    ?.slice(1)
  if (!cwd) return null
  const top = run('git', ['-C', cwd, 'rev-parse', '--show-toplevel'])
  const root = top.status === 0 ? String(top.stdout ?? '').trim() : ''
  if (root === ownRoot) return null
  return (
    `Port ${port} is held by a server started in ${cwd} (process ${pid}), not in this checkout ` +
    `(${ownRoot}). These tests would run against ITS build. Wait for it to finish, or run with CI=1 ` +
    'to start a fresh server of your own.'
  )
}

/** This checkout's top folder, for `foreignServer`. */
export function checkoutRoot(folder, run = runCommand) {
  const top = run('git', ['-C', folder, 'rev-parse', '--show-toplevel'])
  return top.status === 0 ? String(top.stdout ?? '').trim() : folder
}

function runCommand(command, args) {
  return spawnSync(command, args, { encoding: 'utf8', timeout: 5000 })
}

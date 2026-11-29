import { describe, expect, it } from 'vitest'
import { foreignServer } from '../e2e/portOwner.mjs'

/**
 * The website's browser tests reuse a server already on their port when run locally
 * (`reuseExistingServer: !process.env.CI`). On 29 Nov 2026 the server on 4174 was another session's,
 * started in its own worktree, and a new test "passed 20 of 20" on THAT build. `foreignServer` names
 * such a server so `playwright.config.ts` can stop instead. These drive it with a fake command runner
 * shaped like `spawnSync`: what `lsof` and `git` would print on this Mac.
 */
type Reply = { status: number | null; stdout?: string; error?: Error }
function runner(replies: Record<string, Reply>) {
  return (command: string, args: string[]) => {
    const key = [command, ...args].join(' ')
    const found = Object.entries(replies).find(([prefix]) => key.startsWith(prefix))
    return found ? { stdout: '', ...found[1] } : { status: 1, stdout: '' }
  }
}

const OWN = '/Users/me/Sites/repo/.claude/worktrees/mine'
const OTHER = '/Users/me/Sites/repo/.claude/worktrees/other'

describe('foreignServer', () => {
  it('says nothing when no server is on the port', () => {
    const run = runner({ 'lsof -nP -iTCP:4174': { status: 1, stdout: '' } })
    expect(foreignServer(4174, OWN, run)).toBeNull()
  })

  it('lets this checkout reuse its own server, wherever in it the server was started', () => {
    const run = runner({
      'lsof -nP -iTCP:4174': { status: 0, stdout: '4242\n' },
      'lsof -a -p 4242 -d cwd -Fn': { status: 0, stdout: `p4242\nfcwd\nn${OWN}/apps/cms\n` },
      [`git -C ${OWN}/apps/cms rev-parse --show-toplevel`]: { status: 0, stdout: `${OWN}\n` },
    })
    expect(foreignServer(4174, OWN, run)).toBeNull()
  })

  it("names another worktree's server, though its folder sits inside the main checkout's", () => {
    const run = runner({
      'lsof -nP -iTCP:4174': { status: 0, stdout: '67519\n' },
      'lsof -a -p 67519 -d cwd -Fn': { status: 0, stdout: `p67519\nfcwd\nn${OTHER}/apps/cms\n` },
      [`git -C ${OTHER}/apps/cms rev-parse --show-toplevel`]: { status: 0, stdout: `${OTHER}\n` },
    })
    const message = foreignServer(4174, OWN, run)
    expect(message).toContain(`${OTHER}/apps/cms`)
    expect(message).toContain('4174')
  })

  it('names a server started outside any checkout', () => {
    const run = runner({
      'lsof -nP -iTCP:4174': { status: 0, stdout: '777\n' },
      'lsof -a -p 777 -d cwd -Fn': { status: 0, stdout: 'p777\nfcwd\nn/tmp/elsewhere\n' },
      'git -C /tmp/elsewhere': { status: 128, stdout: '' },
    })
    expect(foreignServer(4174, OWN, run)).toContain('/tmp/elsewhere')
  })

  it('cannot tell without lsof, and then keeps the old behaviour rather than blocking', () => {
    const run = runner({ 'lsof -nP -iTCP:4174': { status: null, error: new Error('ENOENT') } })
    expect(foreignServer(4174, OWN, run)).toBeNull()
  })
})

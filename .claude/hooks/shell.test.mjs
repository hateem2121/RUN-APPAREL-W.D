/**
 * Cases for shell.mjs, the parser the guards share. Run from the repo root:
 *
 *   node .claude/hooks/shell.test.mjs
 *
 * Each case says whether a `git push` to main in it would RUN. Seeing one that never runs blocks a
 * harmless command; missing one that runs is a hole in guard-main-branch.mjs, and three of these were
 * (22-23 Dec 2026).
 */
import assert from 'node:assert/strict'
import { segments } from './shell.mjs'

const PUSH = 'git push origin main'
const sees = (command) => segments(command).some((segment) => segment.trim().startsWith(PUSH))

const RUNS = {
  'after a here-string': `cat <<< 'x'\n${PUSH}`,
  'on the heredoc’s own line': `cat <<'EOF' > a && ${PUSH}\nbody\nEOF`,
  'after `<<` in single quotes': `echo '<< EOF'\n${PUSH}`,
  'after `<<` in double quotes': `echo "<< EOF"\n${PUSH}`,
  'after a run of signs a search looks for': `grep -c '<<<<' a.ts; grep 'x[' b; ${PUSH}`,
  'after a heredoc': `cat <<EOF\nbody\nEOF\n${PUSH}`,
  'after a dashed heredoc with a tab': `cat <<-EOF\n\tbody\n\tEOF\n${PUSH}`,
  'after a message in $(cat <<EOF)': `git commit -m "$(cat <<'EOF'\nsay "hi"\nEOF\n)"\n${PUSH}`,
}
const DOES_NOT_RUN = {
  'in a heredoc': `cat <<EOF\n${PUSH}\nEOF\nls`,
  'in a quoted heredoc': `cat <<'EOF'\n${PUSH}\nEOF\nls`,
  'in a heredoc nobody closed': `cat <<EOF\n${PUSH}`,
  'in a message in $(cat <<EOF)': `git commit -m "$(cat <<'EOF'\nsay "hi" && ${PUSH}\nEOF\n)"\nls`,
  'in a heredoc after such a message': `git commit -m "$(cat <<'EOF'\nx\nEOF\n)"\ncat <<'E'\n${PUSH}\nE\nls`,
  'in a heredoc after a comment with an apostrophe': `# don't\ncat <<'EOF'\n${PUSH}\nEOF\nls`,
}

for (const [name, command] of Object.entries(RUNS))
  assert.equal(sees(command), true, `missed: ${name}`)
for (const [name, command] of Object.entries(DOES_NOT_RUN))
  assert.equal(sees(command), false, `seen though it never runs: ${name}`)

console.log(`shell.mjs: ${Object.keys(RUNS).length + Object.keys(DOES_NOT_RUN).length} cases pass`)

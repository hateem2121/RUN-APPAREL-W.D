/**
 * Shell-command parsing shared by the PreToolUse guards.
 *
 * WHY THIS IS SHARED RATHER THAN COPIED. Both guards need the same three
 * operations, and on 2026-08-12 both were bitten by the SAME missing one within
 * ten minutes of each other: a `git commit -F - <<'EOF'` whose message described
 * the commands a guard denies was parsed as those commands. guard-bare-pnpm.mjs
 * blocked its own first commit; guard-pipeline-input.mjs — which had shipped
 * without heredoc handling since 2026-08-06 — then blocked the commit that fixed
 * it, on the phrase `pipeline optimize output/…`.
 *
 * Two copies of a parser that must agree is the shape this repo already has rules
 * about (see isMediaReferenced vs find-orphan-media.mjs in CLAUDE.md, where the
 * two lists silently disagreed and the one that deletes files went blind). One
 * module, imported twice.
 */

/**
 * The next here-document opener the SHELL would see, or null.
 *
 * ⚠️ `<<` INSIDE QUOTES IS TEXT, AND `<<<` IS A HERE-STRING (22 Dec 2026). A bare search took both for
 * openers. `grep -c '<<<<' file; …` crashed the guard, which blocks the command; worse, everything after
 * `echo '<< x'` or `cat <<< 'x'` counted as a body, so a `git push` to main there was never looked at.
 * In double quotes an opener still counts inside `$(…)`: `git commit -m "$(cat <<'EOF' …)"`, and those
 * quotes are still open after the body, so `state` is carried from one opener to the next.
 */
function findOpener(text, state) {
  const opener = /<<-?[ \t]*(?:'([^']+)'|"([^"]+)"|\\?([A-Za-z_][A-Za-z0-9_]*))/y
  let { quote, substitution } = state
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quote === "'") {
      if (char === "'") quote = null
      continue
    }
    if (char === '\\') {
      i++
      continue
    }
    if (quote === '"') {
      if (char === '$' && text[i + 1] === '(') substitution = true
      if (char === '"') quote = null
      if (!substitution) continue
    } else if (char === "'" || char === '"') {
      quote = char
      substitution = false
      continue
    } else if (char === '#' && (i === 0 || /\s/.test(text[i - 1]))) {
      // A comment: an apostrophe in it opens no quote.
      const end = text.indexOf('\n', i)
      if (end === -1) return null
      i = end
      continue
    }
    if (char !== '<' || text[i + 1] !== '<') continue
    if (text[i + 2] === '<') {
      while (text[i + 1] === '<') i++
      continue
    }
    opener.lastIndex = i
    const match = opener.exec(text)
    if (match) {
      Object.assign(state, { quote, substitution })
      return { end: i + match[0].length, delimiter: match[1] ?? match[2] ?? match[3] }
    }
    i++
  }
  return null
}

/**
 * Remove here-document BODIES.
 *
 * Must run before segmentation: segments split on newlines, so any line of prose
 * inside a heredoc otherwise parses as a command. Heredoc text is data.
 *
 * Handles `<<EOF`, `<<'EOF'`, `<<"EOF"` and `<<-EOF` (the dash form allows a
 * tab-indented terminator).
 */
export function stripHeredocs(command) {
  // Consume left to right into `kept`, so an opener that was just handled can
  // never be rediscovered. An earlier version removed the body but left the
  // `<<'EOF'` token in place and rescanned from zero, matching the same opener
  // forever — the test run hung rather than failing, which is the more expensive
  // way to be wrong.
  let rest = command
  let kept = ''
  const state = { quote: null, substitution: false }
  for (;;) {
    const found = findOpener(rest, state)
    if (!found) return kept + rest
    const bodyStart = rest.indexOf('\n', found.end)
    if (bodyStart === -1) return kept + rest // opener with no body: nothing left to scan
    // The rest of the opener's own line runs too: `cat <<EOF > a && git push`.
    kept += rest.slice(0, bodyStart)
    const lines = rest.slice(bodyStart + 1).split('\n')
    const last = lines.findIndex((line) => line.trim() === found.delimiter.trim())
    // An unterminated heredoc means the remainder is all body.
    if (last === -1) return kept
    rest = `\n${lines.slice(last).join('\n')}`
  }
}

/**
 * Split a shell command into separately-executed segments, heredoc bodies removed.
 *
 * Operators inside QUOTES do not separate anything — they are data, for exactly the
 * reason heredoc bodies are. This was a plain `.split(/&&|\|\||;|\n|\|/)` until
 * 2026-08-12, when guard-bare-pnpm.mjs denied an ordinary
 * `grep -n 'pnpm a\|pnpm b' CLAUDE.md`: the regex split on the `\|` *inside the
 * search pattern* and manufactured a segment whose first token was `pnpm`. Note the
 * direction of that failure — a guard that DENIES turns a parsing slip into a
 * blocked legitimate command, and the message blames the user's tooling.
 *
 * An unterminated quote deliberately swallows the remainder. That matches the shell
 * (the text really is inside the string and never executes) and so cannot hide a
 * command that would have run.
 */
export function segments(command) {
  const source = stripHeredocs(command)
  const found = []
  let current = ''
  let quote = null
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (quote) {
      current += char
      if (char === quote) quote = null
      continue
    }
    if (char === '\\') {
      // Consume the escaped character so `\|` outside quotes is not a separator.
      current += char + (source[i + 1] ?? '')
      i++
      continue
    }
    if (char === "'" || char === '"') {
      quote = char
      current += char
      continue
    }
    const twoChar = char + (source[i + 1] ?? '')
    if (twoChar === '&&' || twoChar === '||') {
      found.push(current)
      current = ''
      i++
      continue
    }
    if (char === ';' || char === '\n' || char === '|') {
      found.push(current)
      current = ''
      continue
    }
    current += char
  }
  found.push(current)
  return found
}

/** Naive but sufficient tokenizer: keeps quoted runs whole, then strips the quotes. */
export function tokenize(segment) {
  const tokens = segment.match(/"[^"]*"|'[^']*'|\S+/g) ?? []
  return tokens.map((token) => token.replace(/^["']|["']$/g, ''))
}

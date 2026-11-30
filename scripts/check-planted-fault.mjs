#!/usr/bin/env node
/**
 * SC-5, a standing check the owner chose on 30 Nov 2026: a pull request that touches one of the
 * five areas where most fixes land must show, in its description, a planted fault its checks
 * caught.
 *
 * WHY. The 29 Nov audit found that most corrections landed in five places (scripts, workflows,
 * the CMS Worker's own .mjs files, the website's pages and its components), and that the
 * mistakes which reached `main` had passed a green suite that could not see them
 * (.claude/rules/tests-and-fixtures.md: "A negative control must run both ways"). Asking for the
 * proof in the description makes it part of the review, every time.
 *
 * WHAT COUNTS. A heading (## or ###) whose text names "planted fault" or "negative control", and
 * under it, before the next heading, at least 60 characters of your own words (HTML comments, so
 * the template's hints, do not count) that say what was planted and that a check failed on it
 * (the word "fail", "failed", "caught", "red" or an exit code). Bot pull requests (Dependabot,
 * the weekly skills robot) are not asked: no person writes their description.
 *
 * SAFETY. The description is untrusted text from whoever opened the pull request. It reaches this
 * script only as a file the workflow fetched from GitHub's API (PR_BODY_FILE), is read with regular expressions, and is
 * never printed, evaluated or passed to a shell. The workflow never writes `${{ }}` of it into a
 * `run:` line (zizmor and apps/cms/src/workflowHardening.test.ts both check).
 *
 * Usage: PR_BODY_FILE=body.md PR_AUTHOR=… node scripts/check-planted-fault.mjs < changed-files.txt
 *        (or PR_BODY=… for a run by hand)
 * Exit 0 = not needed or shown; 1 = needed and missing (the reason, in plain words, is printed);
 * 2 = the changed-file list was empty or unreadable, so nothing was checked.
 */
import { appendFileSync, readFileSync, realpathSync } from 'node:fs'

/** The five areas, each with the plain name the message uses. */
export const AREAS = [
  { name: 'scripts/', test: (file) => file.startsWith('scripts/') },
  { name: '.github/workflows/', test: (file) => file.startsWith('.github/workflows/') },
  { name: 'apps/cms/*.mjs', test: (file) => /^apps\/cms\/[^/]+\.mjs$/.test(file) },
  { name: 'apps/cms/src/app/', test: (file) => file.startsWith('apps/cms/src/app/') },
  {
    name: 'apps/cms/src/components/',
    test: (file) => file.startsWith('apps/cms/src/components/'),
  },
]

/** Authors whose descriptions no person writes. */
export const BOT_AUTHORS = new Set(['dependabot[bot]', 'github-actions[bot]'])

const MIN_CHARS = 60
const HEADING = /^(#{2,3})\s+(.*)$/
const NAMES_PROOF = /planted[\s-]*fault|negative[\s-]*control/i
const SAYS_IT_FAILED = /\bfail(?:s|ed|ing)?\b|\bcaught\b|\bred\b|\bexit(?:ed)?(?: code)? [1-9]/i

/**
 * Pure: which changed files fall in the five areas.
 * @param {string[]} files repository-relative paths
 */
export function filesInAreas(files) {
  return files.filter((file) => AREAS.some((area) => area.test(file)))
}

/**
 * Pure: the text of the first planted-fault section, without HTML comments, or null.
 * @param {string} body the pull request description
 */
export function proofSection(body) {
  const lines = String(body ?? '')
    .replace(/<!--[\s\S]*?(-->|$)/g, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
  for (let i = 0; i < lines.length; i += 1) {
    const heading = HEADING.exec(lines[i])
    if (!heading || !NAMES_PROOF.test(heading[2])) continue
    const level = heading[1].length
    const text = []
    for (let j = i + 1; j < lines.length; j += 1) {
      const next = HEADING.exec(lines[j])
      if (next && next[1].length <= level) break
      text.push(lines[j])
    }
    return text.join('\n').trim()
  }
  return null
}

/**
 * Pure: the verdict, with the message a person reads.
 * @param {{ files: string[], body: string, author?: string }} input
 * @returns {{ needed: boolean, ok: boolean, message: string }}
 */
export function judge({ files, body, author = '' }) {
  const touched = filesInAreas(files)
  if (touched.length === 0) {
    return {
      needed: false,
      ok: true,
      message:
        'No planted-fault proof is needed: this pull request touches none of the five areas.',
    }
  }
  if (BOT_AUTHORS.has(author)) {
    return {
      needed: false,
      ok: true,
      message: `Not asked of ${author}: no person writes its description.`,
    }
  }
  const shown =
    touched.slice(0, 5).join(', ') + (touched.length > 5 ? `, and ${touched.length - 5} more` : '')
  const how =
    'Add a section to the description headed "## 🧪 Planted fault" that says what you broke on purpose ' +
    '(for example a wrong value, a removed line, a check pointed at the wrong thing), which check then ' +
    'failed, and that it passed again once the break was undone. Editing the description re-runs this check.'
  const section = proofSection(body)
  if (section === null) {
    return {
      needed: true,
      ok: false,
      message: `This pull request changes ${shown}, one of the five areas where most fixes land, and its description has no planted-fault section. ${how}`,
    }
  }
  if (section.length < MIN_CHARS) {
    return {
      needed: true,
      ok: false,
      message: `The planted-fault section is there but nearly empty (${section.length} characters, at least ${MIN_CHARS} needed; the template's hints do not count). ${how}`,
    }
  }
  if (!SAYS_IT_FAILED.test(section)) {
    return {
      needed: true,
      ok: false,
      message: `The planted-fault section does not say that a check failed on the planted fault (use a word such as "failed" or "caught", or give the exit code). A fault nobody saw fail proves nothing. ${how}`,
    }
  }
  return {
    needed: true,
    ok: true,
    message: `Planted-fault proof found for the changes to ${shown}.`,
  }
}

if (process.argv[1] && import.meta.filename === realpathSync(process.argv[1])) {
  let files = []
  try {
    files = readFileSync(0, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
  } catch {
    files = []
  }
  if (files.length === 0) {
    console.log(
      '::error title=Planted fault not checked::The list of changed files was empty or could not be read, so this was not checked.',
    )
    process.exit(2)
  }
  // The workflow writes the description to a file from GitHub's API (the event payload can be
  // empty for a pull request from a fork); PR_BODY is for a run by hand and for the tests.
  let body = process.env.PR_BODY ?? ''
  if (process.env.PR_BODY_FILE) {
    try {
      body = readFileSync(process.env.PR_BODY_FILE, 'utf8')
    } catch {
      console.log(
        '::error title=Planted fault not checked::The description could not be read, so this was not checked.',
      )
      process.exit(2)
    }
  }
  const verdict = judge({ files, body, author: process.env.PR_AUTHOR ?? '' })
  console.log(verdict.message)
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### Planted fault (SC-5)\n\n${verdict.message}\n`,
    )
  }
  if (!verdict.ok) {
    console.log(`::error title=Planted-fault proof missing::${verdict.message}`)
    process.exit(1)
  }
}

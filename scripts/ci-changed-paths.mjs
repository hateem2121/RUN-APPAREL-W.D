#!/usr/bin/env node
/**
 * Did this push or pull request change anything the shrink service is built from?
 *
 * ci.yml's `changes` job runs this and hands `shrink=true|false` to the jobs that only
 * matter for the shrink Worker + Container: `shrink-image-audit` (on pull requests too)
 * and `deploy-shrink` (on `main`). It replaced deploy-shrink.yml's `on.push.paths` filter
 * on 2026-09-29, when that workflow's deploy moved into ci.yml so the gates it needs are
 * the SAME jobs rather than a second copy of them.
 *
 * WHY A SCRIPT AND NOT `paths:` OR A PATH-FILTER ACTION. A workflow-level `paths:` cannot
 * apply to one job, and a skipped required check counts as passed. A third-party action
 * would be one more thing holding a token; `git diff` is already on the runner.
 *
 * WHY THE LIST IS WHAT IT IS. The old filter named only apps/shrink and
 * tools/asset-pipeline, and missed `packages/shared` — which apps/shrink/src imports
 * (`GLB_HARD_MAX_BYTES`, `SHRINK_DETAIL_LEVELS`) and wrangler bundles — so a change to a
 * shared limit reached the CMS and viewer while the live shrink kept the old value.
 * Markdown under tools/asset-pipeline/ is excluded because c0a6728 (2026-08-12) built and
 * pushed a Docker image for a docs-only commit. ci.yml itself counts because the deploy
 * steps live there now, as the old filter counted deploy-shrink.yml.
 * `.trivyignore` counts because `shrink-image-audit` reads its waivers (added 2026-10-20,
 * owner decision): PR #207 renewed the base image's perl waivers and CI skipped the scan
 * that reads them, so a waiver edit was never tested and a lapsed one stayed invisible
 * until the next shrink change stopped `deploy-shrink`.
 *
 * WHEN IN DOUBT, `true`. A by-hand run, a first push, or a base commit this checkout
 * cannot see all answer `true`: an unneeded image build costs minutes, a skipped one
 * ships nothing and says nothing.
 *
 * `site=…` (2026-10-26, owner yes) says whether `deploy` has anything to ship. Every deploy
 * makes a new CMS Worker version, and the shared page store keys its copies by version, so
 * each one empties the store in every region and the next buyer waits while the page is
 * drawn: 739 ms of processor time per home-page drawing (median, 25-26 Oct), people's home
 * p90 2,244 ms. Main took 54 pushes in the 7½ days to 26 Oct, up to 13 a day, and a docs
 * commit (#265) emptied the store 26 minutes after #264 had filled it.
 * Two choices keep it on the side of deploying:
 * - The list names what can NEVER reach a Worker; anything else counts. No Worker build
 *   reads Markdown or `docs/` (checked 26 Oct), tests and e2e specs are never bundled, and
 *   `.github/` is CI configuration, except ci.yml, whose deploy steps a change should
 *   prove on a real deploy. Everything the shrink counts, the site counts too, because
 *   `deploy-shrink` needs `deploy` and a skipped need skips the job that needs it.
 * - It diffs against the LAST COMMIT THAT DEPLOYED, read from GitHub's records for the
 *   `production` environment, not against the previous push. Otherwise a code push whose
 *   deploy failed, followed by a docs push, would skip and leave the code undeployed. A
 *   skipped `deploy` job leaves no record (no pull request's run ever made one: all 40
 *   records read on 26 Oct were `main`), so the base stays at the last real deploy.
 *   Only a push to `main` can skip: a by-hand run always deploys.
 *
 * BOTH DEPLOYS ARE JUDGED FROM THEIR OWN LAST DEPLOY, AND EACH READS ONLY ITS OWN JOB'S RECORDS
 * (1 Dec 2026). Until then `shrink` was judged by the push's own range (`BEFORE`). Main's CI keeps
 * one run going and one waiting, and a newer merge replaces the waiting run (GitHub's concurrency
 * page, read 1 Dec 2026: `queue: single` is the default). That day #545, the robot reading raw
 * uploads through its own bucket link, merged at 07:48:48Z and its run 46601458915 was replaced,
 * as was #539's 46596965161 (an apps/shrink/package.json bump). No later push's own range held
 * either change, so `deploy-shrink` would never have shipped them. Only #540 touching
 * apps/shrink/package.json again saved it (run 46603945602: `base=e42df685… → shrink=true`).
 * Five more workflow jobs write `production` records too (nightly backup, digest, R2 budget,
 * private-links check, and `deploy-shrink` beside `deploy`): 41 of the newest 100 on 1 Dec. Each
 * record's status links to the job that made it, so `lastDeployedShas` reads the job's name and
 * keeps the newest record of `deploy` for the site and of `deploy-shrink` for the robot.
 * Before this the site took ANY successful record, so a backup run on a commit whose deploy had
 * failed would have hidden that failure from the next docs-only push.
 *
 * Environment: EVENT_NAME, BEFORE (push), BASE_SHA (pull_request), and on a push to main REF,
 * REPOSITORY and GH_TOKEN (needs `deployments: read` and `actions: read`; GITHUB_API_URL is
 * GitHub's own runner variable, and lets the test serve the records). Prints `shrink=…`,
 * `site=…` and `browser_paths=run|skip` (see `touchesBrowserTests`).
 */
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

/**
 * @param {string} file a repo-relative path from `git diff --name-only`
 * @returns {boolean}
 */
export function touchesShrink(file) {
  if (file.startsWith('tools/asset-pipeline/')) return !file.endsWith('.md')
  return (
    file.startsWith('apps/shrink/') ||
    file.startsWith('packages/shared/') ||
    file === 'pnpm-lock.yaml' ||
    file === 'pnpm-workspace.yaml' ||
    file === '.github/workflows/ci.yml' ||
    file === '.trivyignore'
  )
}

/**
 * Folders no Worker is built from. `.github/workflows/ci.yml` is the one exception.
 * `ci-installs/` holds the lockfiles two scheduled workflows install their own command-line tools
 * from (voiceover.yml, android-chrome.yml). It sat under `.github/` until 25 Nov 2026 and moved
 * because Dependabot may not change npm files there (.github/dependabot.yml has the run); it is
 * listed so that the move does not turn its weekly update into a deploy of the site.
 */
/*
 * `infra/cloudflare/` (6 Dec 2026) holds the bodies of Cloudflare rules a person adds through the
 * API (docs/RUNBOOK.md, "Model files kept out of search results"); no Worker or deploy step reads
 * them. `infra/apex-404/` beside it IS a Worker and still counts: the trailing slash keeps it so.
 */
const NOT_SHIPPED_FOLDERS = [
  'docs/',
  '.claude/',
  '.agents/',
  '.github/',
  'ci-installs/',
  'infra/cloudflare/',
]

/**
 * Files at the repo root that no Worker is built from. `skills-lock.json` records the
 * fingerprints of the vendored agent skills; only `scripts/refresh-vendored-skills.mjs`,
 * `refresh-skills.yml` and tests read it (checked 5 Nov 2026). It is not in a skipped folder, so
 * the robot's weekly skills PR #309 counted as shipping, ran a full deploy and emptied the page
 * store in every region for 20 files of skill text. Named by exact path on purpose: a file of
 * the same name anywhere else is still code.
 */
/**
 * And two measuring scripts. `scripts/perf-probe.mjs` and `scripts/first-visit-burst.mjs` are run
 * only by perf-watch.yml, against the live site; no Worker build, no deploy step and no other
 * script imports either (checked 23 Nov 2026). On that day #459 changed one number in
 * perf-probe.mjs and its test, and the merge ran a full deploy that emptied the page store in
 * every region. Named by exact path, like the file above: any other script still counts, because
 * most of scripts/ is run BY the deploy job and a change to one should be proven on a real deploy.
 * `scripts/media-noindex-check.mjs` (6 Dec 2026, owner's choice) is run by hand against the live
 * media hosts; nothing imports it but its own test, and no workflow runs it (checked that day).
 * `scripts/zone-security-probe.mjs` (8 Dec 2026, owner's choice) is run only by uptime.yml against
 * the live hosts. Its one importer, `scripts/https-redirect-probe.mjs`, takes its host names and is
 * itself run only by uptime.yml; no Worker build and no deploy step reads either (checked that
 * day). #595 changed this probe alone, and the merge ran a full deploy for it.
 */
const NOT_SHIPPED_FILES = [
  'skills-lock.json',
  'scripts/perf-probe.mjs',
  'scripts/first-visit-burst.mjs',
  'scripts/media-noindex-check.mjs',
  'scripts/zone-security-probe.mjs',
]

/**
 * @param {string} file a repo-relative path from `git diff --name-only`
 * @returns {boolean} false only for a file that can never change a deployed Worker
 */
export function touchesSite(file) {
  if (file === '.github/workflows/ci.yml') return true
  if (NOT_SHIPPED_FOLDERS.some((folder) => file.startsWith(folder))) return false
  if (NOT_SHIPPED_FILES.includes(file)) return false
  if (file.endsWith('.md')) return false
  if (/\.test\.[cm]?[jt]sx?$/.test(file)) return false
  if (/(^|\/)e2e\//.test(file)) return false
  return true
}

/**
 * Can this file change what a browser test sees? (28 Nov 2026, owner's yes.)
 *
 * `e2e-shard` skips its test steps, on every machine, only when NO changed file can: `changes`
 * hands it `browser_paths=skip` and each machine says so in its log and ends green in about a
 * minute. Measured before it was built: 12% of the last 119 merged pull requests changed nothing
 * a browser test reads, and each of them ran all 6,885 tests.
 *
 * NARROWER THAN `touchesSite`, ON PURPOSE. A test file or an `e2e/` file never reaches a Worker,
 * but it IS the browser tests, so both count here. Only the folders and files that no build, no
 * test server and no spec reads are left out: the same lists as above, and Markdown. Checked the
 * day it was added: no spec, Playwright config or app source opens a file under `docs/`,
 * `.claude/`, `.agents/`, `.github/` or a `.md` file. The picture-and-diagram check that reads
 * `docs/` is its own step on one machine and is never skipped.
 *
 * NOT BY SUITE. Skipping only the viewer's machines for a website change (or the reverse) was
 * looked at and left out: 23 of the website's 84 specs name the viewer's files and 17 of the
 * viewer's 60 name the website's (`grep -lE` for each app's folder and port over the other's
 * `e2e/*.spec.ts`, 28 Nov 2026), and some read them: `liveGarment.spec.ts` serves a file out of
 * `apps/viewer/public`, `siteFooter.spec.ts` reads `apps/cms/public/standards`.
 *
 * @param {string} file a repo-relative path from `git diff --name-only`
 * @returns {boolean} false only for a file no browser test can read
 */
export function touchesBrowserTests(file) {
  if (file === '.github/workflows/ci.yml') return true
  if (NOT_SHIPPED_FOLDERS.some((folder) => file.startsWith(folder))) return false
  if (NOT_SHIPPED_FILES.includes(file)) return false
  if (file.endsWith('.md')) return false
  return true
}

/**
 * WHEN IN DOUBT, `true` (run the tests): no base to diff against, or a base git cannot see.
 *
 * @param {{ eventName?: string, before?: string, baseSha?: string }} event
 * @param {(base: string) => string[] | null} changedSince
 * @returns {boolean}
 */
export function browserTestsChanged(event, changedSince) {
  const base = baseFor(event)
  if (base === null) return true
  const files = changedSince(base)
  if (files === null) return true
  // An empty list is not "nothing can reach them": it is a diff that found nothing, so test.
  if (files.length === 0) return true
  return files.some(touchesBrowserTests)
}

/**
 * The answer `changes` hands to `e2e-shard`.
 *
 * ⚠️ ON `main` A NOTES-ONLY PUSH SKIPS ONLY WHEN NOTHING IS WAITING TO DEPLOY. Found by the
 * reviewer before this was ever pushed (28 Nov 2026): a code commit lands on `main`, its
 * browser tests fail there and the deploy is stopped; a notes-only push follows. Judged by its
 * own files that push would skip the tests, `e2e` would pass, and `deploy` would run, because
 * `site` is measured from the last commit that DEPLOYED and still holds the failed code. So on
 * a push to `main` the tests run whenever `site` is true. A pull request is judged by its own
 * files alone: it deploys nothing, and `main`'s own run decides afterwards.
 *
 * @param {{ onMainPush: boolean, site: boolean, changed: boolean }} facts `changed` is
 *   `browserTestsChanged`'s answer, `site` is `siteChanged`'s
 * @returns {'run' | 'skip'}
 */
export function browserPaths({ onMainPush, site, changed }) {
  if (changed) return 'run'
  if (onMainPush && site) return 'run'
  return 'skip'
}

/** The two jobs whose last deploy decides `site` and `shrink`: ci.yml's job ids. */
export const DEPLOY_JOBS = { site: 'deploy', shrink: 'deploy-shrink' }

/**
 * Did this record ever reach `success`? Not "is its latest status `success`": when a newer record
 * in the same environment succeeds, GitHub adds an `inactive` status to the older successful ones
 * (all 41 older non-`deploy` records read on 1 Dec ended `inactive` or `failure`). While any
 * successful record counted, the newest one was always still `success`; once only one job's
 * records count, a backup that succeeded later has already turned it `inactive`. A deploy job
 * cannot go from `success` to `failure`, so one `success` is enough.
 *
 * @param {{ state: string }[]} statuses
 * @returns {boolean}
 */
export function everSucceeded(statuses) {
  return statuses.some((status) => status.state === 'success')
}

/**
 * The Actions job a record came from, read off its status link
 * (`…/actions/runs/<run>/job/<job>`), or null.
 *
 * @param {{ log_url?: string, target_url?: string }[]} statuses
 * @returns {string | null}
 */
export function jobIdOf(statuses) {
  for (const status of statuses) {
    const match = /\/actions\/runs\/\d+\/job\/(\d+)$/.exec(
      status.log_url || status.target_url || '',
    )
    if (match) return match[1]
  }
  return null
}

/**
 * Reads GitHub's `production` records, newest first, and answers the commit each named job last
 * deployed. It stops as soon as every job is found, so a normal push costs a few calls, not the
 * 200 that reading all 100 records and their jobs would. A job not found among the newest 100
 * answers null, and any failure answers null for every job: null deploys.
 *
 * @param {{ repository?: string, token?: string, jobs: string[], apiUrl?: string, fetchImpl?: typeof fetch }} opts
 * @returns {Promise<Record<string, string | null>>}
 */
export async function lastDeployedShas({
  repository,
  token,
  jobs,
  apiUrl = 'https://api.github.com',
  fetchImpl = fetch,
}) {
  const found = Object.fromEntries(jobs.map((job) => [job, null]))
  if (!repository || !token) return found
  const get = async (path) => {
    const response = await fetchImpl(`${apiUrl}/repos/${repository}/${path}`, {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'x-github-api-version': '2022-11-28',
      },
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return response.json()
  }
  const none = () => Object.fromEntries(jobs.map((job) => [job, null]))
  try {
    const list = await get('deployments?environment=production&per_page=100')
    if (!Array.isArray(list)) return none()
    // GitHub does not document the list's order, so it is sorted here, newest first.
    const newestFirst = [...list].sort(
      (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id,
    )
    for (const deployment of newestFirst) {
      if (jobs.every((job) => found[job] !== null)) break
      const statuses = await get(`deployments/${deployment.id}/statuses?per_page=100`)
      if (!Array.isArray(statuses) || !everSucceeded(statuses)) continue
      const jobId = jobIdOf(statuses)
      if (jobId === null) continue
      const { name } = await get(`actions/jobs/${jobId}`)
      if (jobs.includes(name) && found[name] === null) found[name] = deployment.sha
    }
    return found
  } catch {
    return none()
  }
}

/**
 * @param {{ eventName?: string, ref?: string }} event
 * @param {string | null} deployedSha the last commit that deployed, or null
 * @param {(base: string) => string[] | null} changedSince
 * @returns {boolean}
 */
export function siteChanged({ eventName, ref }, deployedSha, changedSince) {
  if (eventName !== 'push' || ref !== 'refs/heads/main') return true
  if (!deployedSha) return true
  const files = changedSince(deployedSha)
  if (files === null) return true
  return files.some(touchesSite)
}

/**
 * The commit to diff against, or null when there is no trustworthy one.
 *
 * @param {{ eventName?: string, before?: string, baseSha?: string }} event
 * @returns {string | null}
 */
export function baseFor({ eventName, before, baseSha }) {
  if (eventName === 'pull_request') return baseSha || null
  if (eventName === 'push') {
    // GitHub sends forty zeros for a branch's first push.
    if (!before || /^0+$/.test(before)) return null
    return before
  }
  return null // workflow_dispatch, schedule, anything else: rebuild
}

/**
 * On a push to `main` the base is the last commit `deploy-shrink` deployed, not the push's own
 * range: see "BOTH DEPLOYS ARE JUDGED FROM THEIR OWN LAST DEPLOY" at the top. With no such commit
 * (the records unreadable, or none among the newest 100) it builds. A pull request, and a push
 * anywhere else, is still judged by its own range: it deploys nothing, and `shrink-image-audit`
 * only needs to know whether this change touched the image.
 *
 * @param {{ eventName?: string, before?: string, baseSha?: string, ref?: string }} event
 * @param {(base: string) => string[] | null} changedSince files changed since `base`,
 *   or null when git cannot answer (the base commit is not in this checkout)
 * @param {string | null} [deployedSha] the last commit `deploy-shrink` deployed
 * @returns {boolean}
 */
export function shrinkChanged(event, changedSince, deployedSha = null) {
  const onMainPush = event.eventName === 'push' && event.ref === 'refs/heads/main'
  const base = onMainPush ? deployedSha : baseFor(event)
  if (!base) return true
  const files = changedSince(base)
  if (files === null) return true
  return files.some(touchesShrink)
}

/**
 * `deploy-shrink` needs `deploy`, and a skipped need skips the job that needs it. Judged from
 * their own last deploys the two can now differ: a robot change whose run was replaced is newer
 * than the robot's last deploy but older than the site's, so a later docs-only push would say
 * `site=false`, skip `deploy`, and skip the robot with it. So whenever the robot has something
 * to ship, the site deploys too (it redeploys unchanged code, which costs one emptying of the
 * page store; the robot's change otherwise never ships).
 *
 * @param {{ site: boolean, shrink: boolean }} answers
 * @returns {boolean}
 */
export function siteMustDeploy({ site, shrink }) {
  return site || shrink
}

function gitChangedSince(base) {
  try {
    const out = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return out.split('\n').filter(Boolean)
  } catch {
    return null
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ref = process.env.REF
  const event = {
    eventName: process.env.EVENT_NAME,
    before: process.env.BEFORE,
    baseSha: process.env.BASE_SHA,
    ref,
  }
  const onMainPush = event.eventName === 'push' && ref === 'refs/heads/main'
  const deployed = onMainPush
    ? await lastDeployedShas({
        repository: process.env.REPOSITORY,
        token: process.env.GH_TOKEN,
        jobs: [DEPLOY_JOBS.site, DEPLOY_JOBS.shrink],
        apiUrl: process.env.GITHUB_API_URL || undefined,
      })
    : {}
  const robotDeployed = deployed[DEPLOY_JOBS.shrink] ?? null
  const siteDeployed = deployed[DEPLOY_JOBS.site] ?? null

  // The push's own range: what a pull request and the browser-test answer are judged by.
  const base = baseFor(event)
  const files = base === null ? null : gitChangedSince(base)
  let shrinkFiles = null
  const shrink = shrinkChanged(
    event,
    (sha) => {
      shrinkFiles = sha === base ? files : gitChangedSince(sha)
      return shrinkFiles
    },
    robotDeployed,
  )
  console.error(
    onMainPush
      ? `robot last deployed=${robotDeployed ?? 'none'} changed since=${shrinkFiles === null ? 'unknown' : shrinkFiles.length} → shrink=${shrink}`
      : `event=${event.eventName ?? '?'} base=${base ?? 'none'} changed=${files === null ? 'unknown' : files.length} → shrink=${shrink}`,
  )
  console.log(`shrink=${shrink}`)

  let siteFiles = null
  const siteOwn = siteChanged({ eventName: event.eventName, ref }, siteDeployed, (sha) => {
    siteFiles = gitChangedSince(sha)
    return siteFiles
  })
  const site = siteMustDeploy({ site: siteOwn, shrink })
  console.error(
    `site last deployed=${siteDeployed ?? 'none'} changed since=${siteFiles === null ? 'unknown' : siteFiles.length} → site=${site}${site && !siteOwn ? ' (only because the robot has something to ship, and deploy-shrink needs deploy)' : ''}`,
  )
  console.log(`site=${site}`)

  const changed = browserTestsChanged(event, () => files)
  const answer = browserPaths({ onMainPush, site, changed })
  console.error(
    `browser tests: ${answer} (a changed file can reach them: ${changed}; push to main with something to deploy: ${onMainPush && site})`,
  )
  console.log(`browser_paths=${answer}`)
}

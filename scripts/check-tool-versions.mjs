/**
 * Says when a newer release of a tool CI downloads by version number has been out a week.
 *
 * WHY. Dependabot updates every `uses:` pin and every package, but workflows download binary
 * tools by a version number in an `env:` value — actionlint, zizmor, gitleaks, Trivy and
 * gh-actions-lock in ci.yml, age in nightly-backup.yml, and lychee in guide-sources.yml — and
 * Dependabot cannot see those. On 25 Oct 2026 zizmor sat at 1.30.1 for ten days after 1.31.0
 * shipped, and nothing said so (CI audit that day). This runs weekly (tool-versions.yml) and
 * fails, naming the tool and both versions, once a newer release is older than the same 7-day
 * wait Dependabot and pnpm give everything else (.github/dependabot.yml `cooldown`,
 * pnpm-workspace.yaml `minimumReleaseAge`): long enough for a bad release to be pulled, short
 * enough not to rot.
 *
 * Bumping one is still a person's job: a new version needs its checksum (PyPI for zizmor, the
 * release's checksums file or GitHub asset digest for the rest; Trivy's pins live in ci.yml AND
 * security-scans.yml, lychee's in guide-sources.yml AND ci.yml) and a run on this repository's workflows first.
 */
import { readFileSync, realpathSync } from 'node:fs'

/**
 * The pinned tools: the `env:` name, the GitHub repository that releases it, the workflow file
 * that pins it, and an optional required release tag prefix (for repos whose tags are not `vX.Y.Z`).
 */
export const TOOLS = Object.freeze([
  { pin: 'ACTIONLINT_VERSION', repo: 'rhysd/actionlint', workflow: 'ci.yml' },
  { pin: 'ZIZMOR_VERSION', repo: 'zizmorcore/zizmor', workflow: 'ci.yml' },
  { pin: 'GITLEAKS_VERSION', repo: 'gitleaks/gitleaks', workflow: 'ci.yml' },
  // Since 4 Nov 2026: trivy-action's installer died with get.trivy.dev, so ci.yml and
  // security-scans.yml download Trivy themselves, pinned the same way.
  { pin: 'TRIVY_VERSION', repo: 'aquasecurity/trivy', workflow: 'ci.yml' },
  // Since 8 Nov 2026: `verify` checks actions.lock against GitHub with this binary.
  { pin: 'GH_ACTIONS_LOCK_VERSION', repo: 'github/gh-actions-lock', workflow: 'ci.yml' },
  // Backup encryption binary in nightly-backup.yml.
  { pin: 'AGE_VERSION', repo: 'FiloSottile/age', workflow: 'nightly-backup.yml' },
  // Guide source link checker in guide-sources.yml (releases use `lychee-v` tag prefix).
  {
    pin: 'LYCHEE_VERSION',
    repo: 'lycheeverse/lychee',
    workflow: 'guide-sources.yml',
    tagPrefix: 'lychee-v',
  },
])

/** Days a newer release must have been out before it counts as one to adopt. */
export const COOLDOWN_DAYS = 7

const PLAIN_VERSION = /^\d+(?:\.\d+){1,3}$/
const VERSION = /^v?(\d+(?:\.\d+){1,3})$/

/**
 * Parses a release tag into a plain numeric version. When `tagPrefix` is set, the tag MUST
 * start with that exact prefix followed by a plain numeric version; omitting it fails closed.
 *
 * @param {string} tag
 * @param {string | undefined} tagPrefix
 * @returns {string | null}
 */
function parseReleaseTag(tag, tagPrefix) {
  if (tagPrefix !== undefined) {
    if (!tag.startsWith(tagPrefix)) return null
    const rest = tag.slice(tagPrefix.length)
    return PLAIN_VERSION.test(rest) ? rest : null
  }
  return VERSION.test(tag) ? tag.replace(/^v/, '') : null
}

/**
 * Each tool's pinned version, read from its workflow file's text. A pin that is missing,
 * written twice, not a plain version, or from a missing workflow becomes null, so the check
 * reports it instead of passing it.
 *
 * @param {Record<string, string>} sources workflow filename -> file text
 * @returns {Record<string, string | null>}
 */
export function readPins(sources) {
  const out = {}
  for (const { pin, workflow } of TOOLS) {
    const source = sources[workflow] ?? ''
    const found = [...source.matchAll(new RegExp(`^\\s+${pin}:\\s*(\\S+)\\s*$`, 'gm'))]
    const value = found.length === 1 ? found[0][1].replace(/^['"]|['"]$/g, '') : ''
    out[pin] = VERSION.test(value) ? value.replace(/^v/, '') : null
  }
  return out
}

/** -1, 0 or 1, comparing dotted numbers part by part (1.31.1 > 1.30.10). */
export function compareVersions(a, b) {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d > 0 ? 1 : -1
  }
  return 0
}

/**
 * Pure: pins and the latest releases to one verdict per tool.
 *
 * @param {Record<string, string | null>} pins
 * @param {Record<string, { tag: string, publishedAt: string } | null>} latest by repository
 * @param {number} now epoch ms
 */
export function judge(pins, latest, now) {
  return TOOLS.map(({ pin, repo, workflow, tagPrefix }) => {
    const pinned = pins[pin]
    const release = latest[repo]
    const tag = release ? parseReleaseTag(release.tag, tagPrefix) : null
    const published = release ? Date.parse(release.publishedAt) : Number.NaN
    if (!pinned || !tag || !Number.isFinite(published)) {
      return { pin, repo, workflow, pinned, latest: tag, state: 'unreadable' }
    }
    if (compareVersions(tag, pinned) <= 0)
      return { pin, repo, workflow, pinned, latest: tag, state: 'current' }
    const days = Math.floor((now - published) / 86_400_000)
    return {
      pin,
      repo,
      workflow,
      pinned,
      latest: tag,
      days,
      state: days >= COOLDOWN_DAYS ? 'behind' : 'waiting',
    }
  })
}

/** Fixed words around versions and day counts: the only text this prints. */
export function summarize(rows) {
  const lines = rows.map((r) => {
    const name = r.repo.split('/')[1]
    if (r.state === 'unreadable') return `- ${name}: could not read the pin or the latest release`
    if (r.state === 'current') return `- ${name}: ${r.pinned} is current`
    if (r.state === 'waiting')
      return `- ${name}: ${r.latest} is out (${r.days} days), pinned ${r.pinned}; inside the ${COOLDOWN_DAYS}-day wait`
    return `- ${name}: ${r.latest} has been out ${r.days} days, pinned ${r.pinned}. Bump ${r.pin} in ${r.workflow} with its checksum`
  })
  const failing = rows.filter((r) => r.state === 'behind' || r.state === 'unreadable').length
  return { failing, text: lines.join('\n') }
}

async function main() {
  const sources = {}
  for (const { workflow } of TOOLS) {
    if (!(workflow in sources)) {
      sources[workflow] = readFileSync(
        new URL(`../.github/workflows/${workflow}`, import.meta.url),
        'utf8',
      )
    }
  }
  const pins = readPins(sources)
  const headers = {
    accept: 'application/vnd.github+json',
    'user-agent': 'run-apparel-tool-versions',
  }
  if (process.env.GH_TOKEN) headers.authorization = `Bearer ${process.env.GH_TOKEN}`
  const latest = {}
  for (const { repo } of TOOLS) {
    try {
      const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
        headers,
        signal: AbortSignal.timeout(30_000),
      })
      const body = r.ok ? await r.json() : null
      latest[repo] = body
        ? { tag: String(body.tag_name), publishedAt: String(body.published_at) }
        : null
    } catch {
      latest[repo] = null
    }
  }
  const { failing, text } = summarize(judge(pins, latest, Date.now()))
  console.log(text)
  if (failing) {
    console.log(`::error::${failing} pinned tool(s) need attention (see the lines above).`)
    process.exit(1)
  }
}

// Run only when called directly, never when a test imports it (as page-store-digest.mjs does).
const isMain = process.argv[1] && import.meta.filename === realpathSync(process.argv[1])
if (isMain) await main()

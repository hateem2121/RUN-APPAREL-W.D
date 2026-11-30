import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { filesInAreas, judge, proofSection } from './check-planted-fault.mjs'

const SCRIPT = join(import.meta.dirname, 'check-planted-fault.mjs')
const TEMPLATE = readFileSync(
  join(import.meta.dirname, '..', '.github', 'PULL_REQUEST_TEMPLATE.md'),
  'utf8',
)

/** A real proof, in the words PR #522 used for its planted changes. */
const PROOF = `## ✏️ What changed

The buyer guides' tests.

## 🧪 Planted fault

I removed the guide's canonical link on purpose; guides.spec.ts failed on 4 of 4 engines,
then passed again once the line was put back.
`

describe('the five areas', () => {
  it('matches each area, and only direct .mjs children of apps/cms', () => {
    assert.deepEqual(
      filesInAreas([
        'scripts/poster-sizes.mjs',
        '.github/workflows/ci.yml',
        'apps/cms/worker.mjs',
        'apps/cms/scripts/measure-taps.mjs',
        'apps/cms/src/app/(frontend)/page.tsx',
        'apps/cms/src/components/site/Footer.tsx',
        'apps/viewer/src/App.tsx',
        'docs/RUNBOOK.md',
        '.github/CLAUDE.md',
      ]),
      [
        'scripts/poster-sizes.mjs',
        '.github/workflows/ci.yml',
        'apps/cms/worker.mjs',
        'apps/cms/src/app/(frontend)/page.tsx',
        'apps/cms/src/components/site/Footer.tsx',
      ],
    )
  })
})

describe('the verdict', () => {
  it('passes a pull request outside the five areas without asking', () => {
    const verdict = judge({ files: ['docs/RUNBOOK.md', 'apps/viewer/src/App.tsx'], body: '' })
    assert.equal(verdict.needed, false)
    assert.equal(verdict.ok, true)
  })

  it('passes a real proof', () => {
    const verdict = judge({ files: ['scripts/gate-health.mjs'], body: PROOF })
    assert.equal(verdict.ok, true)
    assert.match(verdict.message, /found for the changes to scripts\/gate-health\.mjs/)
  })

  it('negative control: no section fails, naming the file and saying how to fix it', () => {
    const verdict = judge({ files: ['apps/cms/worker.mjs'], body: '## ✏️ What changed\n\nA fix.' })
    assert.equal(verdict.ok, false)
    assert.match(verdict.message, /changes apps\/cms\/worker\.mjs/)
    assert.match(verdict.message, /## 🧪 Planted fault/)
  })

  it('negative control: the unfilled template fails (its hints are comments, so they do not count)', () => {
    const verdict = judge({ files: ['scripts/x.mjs'], body: TEMPLATE })
    assert.equal(verdict.ok, false)
    assert.match(verdict.message, /nearly empty/)
  })

  it('negative control: a section that never says a check failed fails', () => {
    const body =
      '## Planted fault\n\nI changed the threshold to 3 and looked at the output, which was fine.\n'
    const verdict = judge({ files: ['scripts/x.mjs'], body })
    assert.equal(verdict.ok, false)
    assert.match(verdict.message, /does not say that a check failed/)
  })

  it('accepts "negative control" as the heading, and an exit code as the failure', () => {
    const body =
      '### Negative control\n\nPointed the probe at a wrong host on purpose; it exited 2 then exit 1 as designed.\n'
    assert.equal(judge({ files: ['scripts/x.mjs'], body }).ok, true)
  })

  it('a section ends at the next heading, so later sections cannot fill it', () => {
    const body = `## Planted fault\n\n## Evidence\n\n${'The suite failed as planned. '.repeat(5)}\n`
    assert.equal(proofSection(body), '')
    assert.equal(judge({ files: ['scripts/x.mjs'], body }).ok, false)
  })

  it('does not ask Dependabot, whose description no person writes', () => {
    const verdict = judge({
      files: ['.github/workflows/ci.yml'],
      body: '',
      author: 'dependabot[bot]',
    })
    assert.equal(verdict.ok, true)
    assert.equal(verdict.needed, false)
  })
})

describe('the command, as the workflow runs it', () => {
  const run = (files, body) =>
    spawnSync(process.execPath, [SCRIPT], {
      input: files,
      env: { ...process.env, PR_BODY: body, PR_AUTHOR: 'someone', GITHUB_STEP_SUMMARY: '' },
      encoding: 'utf8',
    })

  it('exits 1 with an error annotation when the proof is missing', () => {
    const result = run('scripts/x.mjs\n', 'nothing here')
    assert.equal(result.status, 1)
    assert.match(result.stdout, /::error title=Planted-fault proof missing::/)
  })

  it('exits 0 with the proof', () => {
    assert.equal(run('scripts/x.mjs\n', PROOF).status, 0)
  })

  it('exits 2, "not checked", on an empty file list — never a pass', () => {
    const result = run('', PROOF)
    assert.equal(result.status, 2)
    assert.match(result.stdout, /not checked/)
  })

  it('never prints the description (it is untrusted text)', () => {
    const marker = 'UNTRUSTED-MARKER-7f3a'
    const result = run('scripts/x.mjs\n', `${PROOF}\n${marker}\n::warning::${marker}`)
    assert.equal(result.stdout.includes(marker), false)
  })
})

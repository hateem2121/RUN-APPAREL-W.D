#!/usr/bin/env node
/**
 * Git pre-push hook runner — refuses pushes targeting `main` or `refs/heads/main`,
 * reusing the rules and remediation message from `.claude/hooks/guard-main-branch.mjs`.
 *
 * Git passes ref updates on stdin as `<local_ref> <local_oid> <remote_ref> <remote_oid>`.
 */
import { readFileSync, realpathSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { destinationIsMain, formatMainBranchBlock } from '../../.claude/hooks/guard-main-branch.mjs'

function runPrePush(stdinText) {
  const lines = stdinText.split(/\r?\n/)
  let refCount = 0
  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue
    const parts = line.split(/\s+/)
    const remoteRef = parts[2]
    if (!remoteRef) {
      process.stderr.write(
        'Blocked: pre-push hook received an invalid ref line on stdin (missing remote_ref).\n' +
          'Push refs are required on stdin in the format `<local_ref> <local_oid> <remote_ref> <remote_oid>`.\n',
      )
      return 1
    }
    refCount += 1
    if (destinationIsMain(remoteRef)) {
      process.stderr.write(
        `${formatMainBranchBlock('This push would write to `main`: it names `main` as the destination.')}\n`,
      )
      return 1
    }
  }
  if (refCount === 0) {
    process.stderr.write(
      'Blocked: pre-push hook received no push ref lines on stdin.\n' +
        'Push refs are required on stdin in the format `<local_ref> <local_oid> <remote_ref> <remote_oid>`.\n',
    )
    return 1
  }
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  let stdinText
  try {
    stdinText = readFileSync(0, 'utf8')
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    process.stderr.write(
      `Blocked: pre-push hook could not read push refs from stdin (${detail}).\n` +
        'Push refs are required on stdin in the format `<local_ref> <local_oid> <remote_ref> <remote_oid>`.\n',
    )
    process.exit(1)
  }
  process.exit(runPrePush(stdinText))
}

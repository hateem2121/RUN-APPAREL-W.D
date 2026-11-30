import * as Sentry from '@sentry/browser'
import { expect, it } from 'vitest'
import { sentryOptions } from '../sentry'
import { DSN, letTheVisitEnd, RELEASE, recordingTransport } from './harness'

// The control for ours.test.ts: the SDK's own default integrations DO send a session on a clean
// visit, so the harness can see one (WEB-13: what the live page did until 30 Nov 2026).
it("with the SDK's default integrations, a clean visit sends a session (control)", async () => {
  const sent: string[] = []
  const { integrations: _ours, ...rest } = sentryOptions(DSN)
  Sentry.init({ ...rest, release: RELEASE, transport: recordingTransport(sent) })
  await letTheVisitEnd()
  expect(sent).toContain('session')
})

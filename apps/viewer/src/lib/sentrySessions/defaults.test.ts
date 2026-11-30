import * as Sentry from '@sentry/browser'
import { expect, it } from 'vitest'
import { sentryOptions } from '../sentry'
import { DSN, letTheVisitEnd, RELEASE, recordingTransport } from './harness'

// The control for ours.test.ts: the SDK's own default integrations DO send a session on a clean
// visit, so the harness can see one (WEB-13: what the live page did until 30 Nov 2026).
// And with the SDK's default data collection an error report asks Sentry to infer the IP
// (`infer_ip: "auto"`), so ours.test.ts's "never" is the option at work (PRIV-02).
it("with the SDK's defaults, a clean visit sends a session and an error asks for the IP (control)", async () => {
  const sent: string[] = []
  const bodies: string[] = []
  const { integrations: _ours, dataCollection: _alsoOurs, ...rest } = sentryOptions(DSN)
  Sentry.init({ ...rest, release: RELEASE, transport: recordingTransport(sent, bodies) })
  await letTheVisitEnd()
  expect(sent).toContain('session')
  Sentry.captureException(new Error('planted by sentrySessions/defaults.test.ts'))
  await Sentry.flush(2000)
  expect(bodies.join('\n')).toContain('"infer_ip":"auto"')
})

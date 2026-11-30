import * as Sentry from '@sentry/browser'
import { expect, it } from 'vitest'
import { sentryOptions } from '../sentry'
import { DSN, letTheVisitEnd, RELEASE, recordingTransport } from './harness'

// The page's own options (WEB-13, owner's decision 30 Nov 2026): Sentry hears from a garment page
// only when something breaks. One init, two phases — see harness.ts for why not two tests.
it('sends nothing on a clean visit, and an event (with no session) once something breaks', async () => {
  const sent: string[] = []
  Sentry.init({ ...sentryOptions(DSN), release: RELEASE, transport: recordingTransport(sent) })
  await letTheVisitEnd()
  expect(sent, 'a clean visit').toEqual([])

  Sentry.captureException(new Error('planted by sentrySessions/ours.test.ts'))
  await Sentry.flush(2000)
  expect(sent, 'after a real error').toContain('event')
  expect(sent).not.toContain('session')
})

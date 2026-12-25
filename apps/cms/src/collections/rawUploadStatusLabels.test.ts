import { describe, expect, it } from 'vitest'
import { finishedSinceOpened } from './rawUploadStatusLabels'

describe('an upload that finishes while the product page is open', () => {
  it('offers the reload once it is ready, never before, and never on a page drawn after it', () => {
    expect(finishedSinceOpened('processing', 'ready')).toBe(true)
    expect(finishedSinceOpened('queued', 'ready')).toBe(true)
    expect(finishedSinceOpened('queued', 'processing')).toBe(false)
    expect(finishedSinceOpened('processing', 'failed')).toBe(false)
    expect(finishedSinceOpened('ready', 'ready')).toBe(false)
  })
})

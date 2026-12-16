import { afterEach, describe, expect, it, vi } from 'vitest'
import { shareGarmentLink } from './shareGarment'

const INPUT = {
  title: 'Velocity Tee in Wine — RUN APPAREL',
  text: 'Velocity Tee in Wine — RUN APPAREL',
  url: 'https://wear-run.com/products/n001/wine',
}

function stubNavigator(overrides: {
  share?: ((data?: ShareData) => Promise<void>) | undefined
  clipboard?: { writeText: (text: string) => Promise<void> } | undefined
}) {
  const share = overrides.share
  const clipboard = overrides.clipboard
  vi.stubGlobal('navigator', {
    ...window.navigator,
    share,
    clipboard,
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('shareGarmentLink', () => {
  it('uses navigator.share when available and returns shared', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubNavigator({ share, clipboard: { writeText } })

    const result = await shareGarmentLink(INPUT)

    expect(result).toBe('shared')
    expect(share).toHaveBeenCalledWith(INPUT)
    expect(writeText).not.toHaveBeenCalled()
  })

  it('treats AbortError from navigator.share as silent cancellation without clipboard fallback', async () => {
    const abortError = new DOMException('Share cancelled', 'AbortError')
    const share = vi.fn().mockRejectedValue(abortError)
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubNavigator({ share, clipboard: { writeText } })

    const result = await shareGarmentLink(INPUT)

    expect(result).toBe('cancelled')
    expect(writeText).not.toHaveBeenCalled()
  })

  it('falls back to navigator.clipboard.writeText when navigator.share fails with a non-abort error', async () => {
    const share = vi.fn().mockRejectedValue(new Error('Share unavailable'))
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubNavigator({ share, clipboard: { writeText } })

    const result = await shareGarmentLink(INPUT)

    expect(result).toBe('copied')
    expect(writeText).toHaveBeenCalledWith(INPUT.url)
  })

  it('falls back to navigator.clipboard.writeText when navigator.share is missing', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubNavigator({ share: undefined, clipboard: { writeText } })

    const result = await shareGarmentLink(INPUT)

    expect(result).toBe('copied')
    expect(writeText).toHaveBeenCalledWith(INPUT.url)
  })

  it('returns failed without throwing when both share and clipboard are unavailable or blocked', async () => {
    stubNavigator({ share: undefined, clipboard: undefined })
    await expect(shareGarmentLink(INPUT)).resolves.toBe('failed')

    const writeText = vi.fn().mockRejectedValue(new Error('Clipboard blocked'))
    stubNavigator({ share: undefined, clipboard: { writeText } })
    await expect(shareGarmentLink(INPUT)).resolves.toBe('failed')
  })
})

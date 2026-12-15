export type ShareGarmentResult = 'shared' | 'copied' | 'cancelled' | 'failed'

export interface ShareGarmentInput {
  title: string
  text: string
  url: string
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
  )
}

/**
 * Shares the current garment URL via the native Web Share API when available, falling back to the
 * Clipboard API when `navigator.share` is unavailable or rejects with a non-abort error.
 * User-cancelled share sheets (`AbortError`) resolve quietly as `'cancelled'`.
 */
export async function shareGarmentLink(input: ShareGarmentInput): Promise<ShareGarmentResult> {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined

  if (nav && typeof nav.share === 'function') {
    try {
      await nav.share(input)
      return 'shared'
    } catch (error) {
      if (isAbortError(error)) {
        return 'cancelled'
      }
    }
  }

  if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      await nav.clipboard.writeText(input.url)
      return 'copied'
    } catch {
      return 'failed'
    }
  }

  return 'failed'
}

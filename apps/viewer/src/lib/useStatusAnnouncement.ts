import { useCallback, useEffect, useRef, useState } from 'react'

export interface StatusAnnouncement {
  /** Current text to render inside a `role="status"` live region. */
  message: string
  /**
   * Announce a discrete action in a live region. Clears synchronously and writes on the next
   * animation frame so screen readers (NVDA, JAWS, VoiceOver) re-speak repeated identical actions,
   * while rapid clicks cancel any superseded frame.
   */
  announce: (text: string) => void
  /** Cancel any pending announcement frame and clear the live region text. */
  clear: () => void
}

/**
 * Shared state for discrete status announcements (WCAG 2.2 SC 4.1.3).
 * Dependency-free (React only) so both `Stage` and the lazily loaded `HdImageDialog` can share it
 * without pulling extra code into the entry chunk.
 */
export function useStatusAnnouncement(): StatusAnnouncement {
  const [message, setMessage] = useState('')
  const rafRef = useRef<number | null>(null)

  const clear = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    setMessage('')
  }, [])

  const announce = useCallback((text: string) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    setMessage('')
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null
      setMessage(text)
    })
  }, [])

  useEffect(
    () => () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    },
    [],
  )

  return { message, announce, clear }
}

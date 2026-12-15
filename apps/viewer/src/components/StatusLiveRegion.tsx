export interface StatusLiveRegionProps {
  message: string
  [key: `data-${string}`]: string | undefined
}

/**
 * Always-mounted visually hidden status live region (WCAG 2.2 ARIA22).
 * Never toggles `hidden` so iOS VoiceOver and desktop screen readers do not drop announcements
 * (WCAG Failure F103). Dependency-free (React only) so `Stage` and lazily loaded dialogs can
 * share it without affecting chunk boundaries.
 */
export function StatusLiveRegion({ message, ...dataAttributes }: StatusLiveRegionProps) {
  return (
    <p className="visually-hidden" role="status" {...dataAttributes}>
      {message}
    </p>
  )
}

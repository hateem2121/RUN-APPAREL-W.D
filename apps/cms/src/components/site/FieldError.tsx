import type { Ref } from 'react'

export type FieldErrorProps = {
  /** DOM id placed on the visual error paragraph for `aria-describedby` linkage. */
  id: string
  /** Visible error message; when empty/nullish the visual paragraph stays `hidden`. */
  message: string | null | undefined
  /**
   * Spoken text for the always-mounted live region. Defaults to `message`.
   * Pass a debounced string (e.g. from `useSettled`) for live-as-you-type calculators so rapid
   * typing does not flood the screen reader queue while the visual error updates immediately.
   */
  announced?: string | null | undefined
  /**
   * `'assertive'` (`role="alert"`, ARIA19) for submission and file validation errors;
   * `'polite'` (`role="status"`, ARIA22) for live calculator validation.
   */
  politeness?: 'assertive' | 'polite'
  /** Class name for the visual error paragraph. Defaults to `"inquiry-form__error"`. */
  className?: string
  /** Optional ref attached to the visual error paragraph (e.g. for `bringIntoView`). */
  ref?: Ref<HTMLParagraphElement>
}

/**
 * Shared inline field error primitive (WCAG 2.2 SC 4.1.3 / 3.3.1 / 4.1.2).
 *
 * Keeps the visual `<p>` element (`hidden` when empty, preserving layout collapse and entrance
 * animations) separate from an always-mounted, non-hidden `.visually-hidden` live region so
 * assistive technologies — especially iOS VoiceOver — reliably announce dynamic errors without
 * duplicate speech or `hidden`-toggle race conditions (F103).
 */
export function FieldError({
  id,
  message,
  announced,
  politeness = 'assertive',
  className = 'inquiry-form__error',
  ref,
}: FieldErrorProps) {
  const spoken = announced !== undefined ? announced : message
  const role = politeness === 'assertive' ? 'alert' : 'status'

  return (
    <>
      <p className={className} id={id} hidden={!message} ref={ref}>
        {message || ''}
      </p>
      <span className="visually-hidden" role={role} data-field-error-live={id}>
        {spoken || ''}
      </span>
    </>
  )
}

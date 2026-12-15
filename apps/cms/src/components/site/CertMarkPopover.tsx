'use client'

import { Popover } from '@base-ui/react/popover'
import { IntentLink as Link } from './IntentLink'

export interface CertMarkItem {
  slug: string
  src: string
  width: number
  height: number
  alt: string
}

/**
 * Interactive certification marks trigger + Paper & Ink popover for `FactsBento`.
 *
 * All claims come strictly from `apps/cms/src/lib/companyFacts.ts` and `companyFacts.ru.ts`
 * (passed in as `line` and `promise`). Uses `base-ui` Popover so Escape, outside-click, and
 * focus management work out of the box without any `data-open` selector in `site.css`.
 */
export function CertMarkPopover({
  marks,
  line,
  promise,
  locale,
}: {
  marks: readonly CertMarkItem[]
  line: string
  promise: string
  locale: 'en' | 'ru'
}) {
  const ru = locale === 'ru'
  const label = ru ? 'Подробнее о сертификации' : 'Certification details'
  const faqHref = ru ? '/ru/faq/quality-and-certifications' : '/faq/quality-and-certifications'
  const faqLabel = ru ? 'Вопросы о сертификации' : 'Quality & certifications FAQ'
  const closeLabel = ru ? 'Закрыть' : 'Close'

  return (
    <Popover.Root>
      <Popover.Trigger className="cert__marks cert__trigger" aria-label={`${label}: ${line}`}>
        {marks.map((logo) => (
          // biome-ignore lint/performance/noImgElement: the footer's marks, already-optimised SVGs of a few KB (SiteFooter.tsx says why not next/image).
          <img
            key={logo.slug}
            className="cert__mark"
            src={logo.src}
            width={logo.width}
            height={logo.height}
            alt={logo.alt}
            loading="lazy"
            decoding="async"
          />
        ))}
        <span className="cert__chevron" aria-hidden="true">
          ›
        </span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className="cert__positioner" sideOffset={8} collisionPadding={16}>
          <Popover.Popup className="cert__popover">
            <div className="cert__popover-head">
              <span className="field-label">{ru ? 'Сертификация' : 'Certification'}</span>
              <Popover.Close className="cert__popover-close" aria-label={closeLabel}>
                ×
              </Popover.Close>
            </div>
            <p className="cert__popover-line">{line}</p>
            <p className="cert__popover-note">{promise}</p>
            <Link className="cert__popover-link" href={faqHref}>
              {faqLabel} <span aria-hidden="true">→</span>
            </Link>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

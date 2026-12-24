import {
  askAboutGarmentsMessage,
  askAboutGarmentsMessageRu,
  askAboutGarmentsSubject,
  buildContextualWhatsAppUrl,
  buildEnquirySubject,
  buildEnquirySubjectRu,
  normalizeWhatsAppNumber,
  type QuoteGarmentContext,
} from '@run-apparel/shared'
import type { Locale } from './locale'

type Garments = readonly QuoteGarmentContext[]

const message = (locale: Locale, garments: Garments): string =>
  locale === 'ru'
    ? `Здравствуйте, RUN APPAREL! ${askAboutGarmentsMessageRu(garments).trim()}\n\nХочу обсудить заказ.`
    : `Hi RUN APPAREL, ${askAboutGarmentsMessage(garments).trim()}\n\nI would like to discuss a custom order.`

/**
 * WhatsApp opened with every garment in the quote picker, in the words the message box already uses.
 * Here and not in the shared `WhatsAppContext`, so the garment pages' script does not carry it.
 */
export function kitWhatsAppUrl(number: string, locale: Locale, garments: Garments): string {
  if (garments.length === 0) return buildContextualWhatsAppUrl(number, locale, { kind: 'general' })
  return `https://wa.me/${normalizeWhatsAppNumber(number)}?text=${encodeURIComponent(message(locale, garments))}`
}

/** The same list by email (24 Dec 2026): the message above, under a subject that names the garments. */
export function kitMailtoUrl(email: string, locale: Locale, garments: Garments): string {
  const [first, ...others] = garments
  if (!first) return `mailto:${email}`
  const ru = locale === 'ru'
  const subject =
    others.length === 0
      ? (ru ? buildEnquirySubjectRu : buildEnquirySubject)(first)
      : ru
        ? `Изделия в запросе: ${garments.map((garment) => garment.productCode).join(', ')}`
        : askAboutGarmentsSubject(garments)
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message(locale, garments))}`
}

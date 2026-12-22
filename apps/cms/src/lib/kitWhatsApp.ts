import {
  askAboutGarmentsMessage,
  askAboutGarmentsMessageRu,
  buildContextualWhatsAppUrl,
  normalizeWhatsAppNumber,
  type QuoteGarmentContext,
} from '@run-apparel/shared'
import type { Locale } from './locale'

/**
 * WhatsApp opened with every garment in the quote picker, in the words the message box already uses.
 * Here and not in the shared `WhatsAppContext`, so the garment pages' script does not carry it.
 */
export function kitWhatsAppUrl(
  number: string,
  locale: Locale,
  garments: readonly QuoteGarmentContext[],
): string {
  if (garments.length === 0) return buildContextualWhatsAppUrl(number, locale, { kind: 'general' })
  const text =
    locale === 'ru'
      ? `Здравствуйте, RUN APPAREL! ${askAboutGarmentsMessageRu(garments).trim()}\n\nХочу обсудить заказ.`
      : `Hi RUN APPAREL, ${askAboutGarmentsMessage(garments).trim()}\n\nI would like to discuss a custom order.`
  return `https://wa.me/${normalizeWhatsAppNumber(number)}?text=${encodeURIComponent(text)}`
}

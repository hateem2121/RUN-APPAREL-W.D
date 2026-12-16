import { buildContextualWhatsAppUrlEn, type WhatsAppContext } from './contact.ts'
import { buildContextualWhatsAppUrlRu } from './contact.ru.ts'
import type { Locale } from './siteChrome.ts'

/**
 * Shared localized WhatsApp link builder for server and client website surfaces.
 *
 * Delegates to the English-only builder in `contact.ts` or the Russian-only builder in
 * `contact.ru.ts` so the 3D viewer can import only the English builder on English routes and
 * lazy-load the Russian builder on `/ru/products/*` routes without pulling Cyrillic into English
 * bundles.
 */
export function buildContextualWhatsAppUrl(
  whatsappNumber: string,
  locale: Locale,
  context: WhatsAppContext,
): string {
  return locale === 'ru'
    ? buildContextualWhatsAppUrlRu(whatsappNumber, context)
    : buildContextualWhatsAppUrlEn(whatsappNumber, context)
}

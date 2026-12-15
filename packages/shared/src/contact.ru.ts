import { type EnquiryContext, normalizeWhatsAppNumber, type WhatsAppContext } from './contact.ts'

/**
 * RUSSIAN CONTACT-LINK BUILDERS (split from `contact.ts`).
 *
 * ⚠️ IN A FILE OF THEIR OWN SO AN ENGLISH VIEWER PAGE NEVER DOWNLOADS THEM. The viewer's English
 * garment pages import `contact.ts` only; this package declares `"sideEffects": false`, so the
 * bundler leaves this whole file out of English scripts (`apps/viewer/e2e/russian.spec.ts` guards
 * against any Cyrillic entering English viewer JS). A Russian garment page loads it in its own
 * chunk (`apps/viewer/src/lib/ru.ts`); the website calls `askAboutGarmentMessageRu` on the server.
 */

function garmentMentionRu({ productName, productCode, colourName }: EnquiryContext): string {
  const garment = `${productName} (${productCode})`
  return `Меня интересует изделие ${garment}, расцветка ${colourName}.`
}

export function buildEnquirySubjectRu({ productName, colourName }: EnquiryContext): string {
  return `Запрос по изделию: ${productName} / ${colourName}`
}

export function buildEnquiryBodyRu(ctx: EnquiryContext): string {
  return [
    'Здравствуйте, команда RUN APPAREL!',
    '',
    garmentMentionRu(ctx),
    '',
    'Компания:',
    'Бренд / сайт:',
    'Должность:',
    'Страна / целевой рынок:',
    'Ориентировочное количество:',
    'Желаемый срок поставки:',
    'Требования и доработки:',
    'Есть техпакет, макет или референс? Да / Нет',
    '',
    'Пожалуйста, свяжитесь со мной, чтобы обсудить это изделие.',
    '',
    'С уважением,',
    '[Имя]',
  ].join('\n')
}

/**
 * The message the Russian contact form opens with: the Russian enquiry's own first sentence,
 * then an empty line for the buyer's words.
 */
export function askAboutGarmentMessageRu(ctx: EnquiryContext): string {
  return `${garmentMentionRu(ctx)}\n\n`
}

export function buildMailtoUrlRu(email: string, ctx: EnquiryContext): string {
  const subject = encodeURIComponent(buildEnquirySubjectRu(ctx))
  const body = encodeURIComponent(buildEnquiryBodyRu(ctx))
  return `mailto:${email}?subject=${subject}&body=${body}`
}

export function buildWhatsAppUrlRu(number: string, ctx: EnquiryContext): string {
  const digits = normalizeWhatsAppNumber(number)
  const text = encodeURIComponent(buildEnquiryBodyRu(ctx))
  return `https://wa.me/${digits}?text=${text}`
}

export function buildContextualWhatsAppMessageRu(context: WhatsAppContext): string {
  switch (context.kind) {
    case 'garment':
      return `Здравствуйте, RUN APPAREL! ${garmentMentionRu(context.garment)} Хочу обсудить заказ.`
    case 'family':
      return `Здравствуйте, RUN APPAREL! Меня интересует пошив в категории «${context.name}». Хочу обсудить заказ.`
    case 'guide':
      return `Здравствуйте, RUN APPAREL! Читаю руководство «${context.title}» на wear-run.com и хочу задать вопрос по заказу.`
    case 'template':
      return `Здравствуйте, RUN APPAREL! Смотрю «${context.name}» на wear-run.com и хочу обсудить заказ.`
    case 'page': {
      const path = context.path.trim()
      if (!path || path === '/ru' || path === '/') {
        return 'Здравствуйте, RUN APPAREL! Смотрю сайт wear-run.com и хочу обсудить заказ.'
      }
      return `Здравствуйте, RUN APPAREL! Смотрю страницу ${path} на wear-run.com и хочу обсудить заказ.`
    }
    case 'general':
      return 'Здравствуйте, RUN APPAREL! Смотрю сайт wear-run.com и хочу обсудить заказ.'
  }
}

export function buildContextualWhatsAppUrlRu(number: string, context: WhatsAppContext): string {
  const digits = normalizeWhatsAppNumber(number)
  const text = encodeURIComponent(buildContextualWhatsAppMessageRu(context))
  return `https://wa.me/${digits}?text=${text}`
}

/** Russian fallback context when the viewer cannot reach the CMS or the device is offline. */
export const UNREACHABLE_ENQUIRY_RU: EnquiryContext = {
  productName: 'изделие из каталога',
  productCode: '3D-модель временно недоступна',
  colourName: 'не указана',
}

/**
 * Russian fallback context when the page crashes: names a page error so the team does not read
 * it as a retired QR tag.
 */
export const CRASHED_ENQUIRY_RU: EnquiryContext = {
  productName: 'изделие из каталога',
  productCode: 'Ошибка страницы: модель не загрузилась',
  colourName: 'не указана',
}

/** Russian fallback context when a scanned QR tag points to an unavailable/retired product. */
export const UNAVAILABLE_ENQUIRY_RU: EnquiryContext = {
  productName: 'изделие из каталога',
  productCode: 'QR-ссылка недоступна',
  colourName: 'не указана',
}

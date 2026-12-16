import { SENDING_LABEL_RU, SUMMARY_HEADING_RU } from './inquiryForm.ru'
import type { RequiredField } from './templateDownload'

/**
 * Russian twin of the tech-pack template form's words (`templateDownload.ts`, Russian section,
 * 2026-11-15): the language audit of that day found the whole form in English on
 * /ru/guides/tech-pack-template. Same keys; the labels and errors read as the contact form's
 * (`ui.ru.ts`, `inquiryForm.ru.ts`), so one site says one thing one way. The workbook itself is
 * English, like the posts.
 */
export const TEMPLATE_FORM_WORDS_RU = {
  sla: 'Ручная проверка. Мы рассматриваем каждый запрос и отвечаем по почте в течение 1 рабочего дня.',
  key: ['Поля, отмеченные', '*', 'обязательны.'],
  labels: {
    name: 'Имя',
    email: 'Корпоративная почта',
    company: 'Компания',
    country: 'Страна',
    jobTitle: 'Должность',
    whatsapp: 'Номер WhatsApp',
  },
  moreDetails: 'Указать должность или WhatsApp',
  updates: 'Присылайте мне новости время от времени',
  button: 'Запросить шаблон',
  sending: SENDING_LABEL_RU,
  summaryHeading: SUMMARY_HEADING_RU,
  whatsapp: 'Написать в WhatsApp',
  notice:
    'Мы используем эти данные, чтобы рассмотреть ваш запрос, отправить вам шаблон по почте, если запрос одобрен, и знать, кто его запросил. Мы храним их 2 года с момента нашего последнего контакта с вами. Кроме письма с шаблоном, мы не пишем вам на почту, не отправляем сообщений и не звоним, если только вы не отметите пункт выше или не напишете нам первыми.',
  privacyLink: 'Уведомление о конфиденциальности.',
  sent: 'Спасибо. Мы рассматриваем каждый запрос и присылаем шаблон по почте в течение 1 рабочего дня, если можем им поделиться.',
  sentTemplate: 'Шаблон',
  sentReply: 'Срок ответа',
  sentReplyValue: 'В течение 1 рабочего дня',
  sentEmail: 'Почта',
  requestAnother: 'Запросить ещё один шаблон',
  failed: 'Запрос не отправился. Проверьте подключение и попробуйте ещё раз.',
} as const

export const TEMPLATE_MISSING_RU: Record<RequiredField, string> = {
  name: 'Укажите имя.',
  email: 'Укажите корпоративный адрес электронной почты.',
  company: 'Укажите название компании.',
  country: 'Укажите страну.',
}

/** As the contact form's (`inquiryForm.ru.ts`). */
export const TEMPLATE_EMAIL_FORMAT_RU = 'Укажите адрес в виде name@company.com.'

/** Allowlisted Russian field labels (accusative case after «Проверьте») for invalid template requests. */
export const TEMPLATE_INVALID_FIELDS_RU: Readonly<Record<RequiredField, string>> = {
  name: 'имя',
  email: 'корпоративную почту',
  company: 'компанию',
  country: 'страну',
}

/** The page's message after a refused download, by its code. */
export const TEMPLATE_NOTICES_RU = {
  'too-many':
    'Слишком много запросов за короткое время. Подождите несколько минут и попробуйте ещё раз.',
  storage:
    'Нам не удалось сохранить ваши данные, поэтому запрос не отправлен. Попробуйте ещё раз через несколько минут.',
  invalid: 'Не все обязательные поля заполнены. Проверьте форму и попробуйте ещё раз.',
} as const

export function templateInvalidFieldsNoticeRu(labels: readonly string[]): string {
  const joined =
    labels.length <= 1
      ? (labels[0] ?? '')
      : `${labels.slice(0, -1).join(', ')} и ${labels[labels.length - 1]}`
  return `Запрос не отправлен. Проверьте ${joined}, затем попробуйте ещё раз.`
}

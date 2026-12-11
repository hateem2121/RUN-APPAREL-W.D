import type { TemplateId } from './templateCatalog'

/**
 * The Russian twin of an approved template's email (`templateRequest.ts`), for a request made on a
 * Russian guide. The templates' names are the ones the owner approved for the privacy page on 10 Dec
 * 2026 (`/ru/privacy`, the template downloads section).
 */
export const TEMPLATE_NAMES_RU: Readonly<Record<TemplateId, string>> = {
  'tech-pack': 'шаблон технического задания (ТЗ, техпакета)',
  'size-chart': 'шаблон размерной таблицы и градации',
  'costing-sheet': 'лист расчёта стоимости',
  'factory-checklist': 'чек-лист проверки фабрики',
}

export const TEMPLATE_SENT_EMAIL_RU = {
  subject: (template: string) => `Ваш ${template} от RUN APPAREL`,
  text: (name: string, template: string) =>
    [
      `Здравствуйте, ${name}!`,
      '',
      `Спасибо за запрос. ${template.charAt(0).toUpperCase()}${template.slice(1)} — во вложении.`,
      '',
      'Если у вас есть проект, ответьте на это письмо, и мы поможем.',
      '',
      'RUN APPAREL',
      'wear-run.com',
    ].join('\n'),
}

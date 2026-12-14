/**
 * The Russian for each byline ROLE in `bylines.ts` (Russian section, 2026-11-15), keyed by the
 * English role: the language audit of that day found «Production in-charge, RUN APPAREL» and
 * «Content Team, RUN APPAREL» in English on 19 Russian pages. A person's byline is their name, kept
 * as written (M. Hateem Jamshaid, in Latin letters, as on the Russian about page).
 */
export const AUTHOR_ROLES_RU: Readonly<Record<string, string>> = {
  'Merchandiser, RUN APPAREL': 'Мерчандайзер, RUN APPAREL',
  'Production in-charge, RUN APPAREL': 'Руководитель производства, RUN APPAREL',
  'HR, RUN APPAREL': 'Отдел кадров, RUN APPAREL',
  'Content Team, RUN APPAREL': 'Контент-команда RUN APPAREL',
}

/**
 * The Russian for each person author's `jobTitle` in `bylines.ts`, matching the title printed on
 * `/ru/about` (`aboutPages.ru.ts`) and in Russian guide prose (`guides.ru.ts`).
 */
export const AUTHOR_JOB_TITLES_RU: Readonly<Record<string, string>> = {
  'Business Development Director': 'Директор по развитию бизнеса',
}

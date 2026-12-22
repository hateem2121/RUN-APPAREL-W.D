import type { JOURNAL_CLUSTERS, JOURNAL_HUB } from './journal'

/**
 * Russian twin of the journal hub's words (`journal.ts`, Russian section, 2026-11-15). The posts
 * themselves stay English (owner's decision: database text is English), so /ru/journal is a Russian
 * hub listing English posts, each labelled «на английском».
 */
export const JOURNAL_HUB_RU: { readonly [K in keyof typeof JOURNAL_HUB]: string } = {
  title: 'Журнал',
  metaTitle: 'Журнал: заметки с производства в Сиалкоте',
  eyebrow: '[ Журнал ]',
  heading: 'Заметки',
  headingAccent: 'с производства.',
  description:
    'Заметки с производства в Сиалкоте: ремесло и пошив, истории Сиалкота, устойчивое развитие, взгляд на отрасль и новости RUN APPAREL. Статьи на английском.',
}

/** The topics' names, by their stored value (the value stays as the CMS has it). */
export const JOURNAL_CLUSTER_NAMES_RU: Readonly<
  Record<(typeof JOURNAL_CLUSTERS)[number]['value'], string>
> = {
  'craft-and-making': 'Ремесло и пошив',
  'sialkot-stories': 'Истории Сиалкота',
  sustainability: 'Устойчивое развитие',
  'industry-insight': 'Взгляд на отрасль',
  'company-news': 'Новости компании',
}

/** The label beside an English post on a Russian page. */
export const IN_ENGLISH_RU = 'на английском'

/**
 * Russian summary teasers for published journal cards on `/ru/journal`, guarded by exact English
 * match so edited CMS descriptions never display stale Russian summaries.
 */
export const JOURNAL_POST_SUMMARIES_RU: Readonly<
  Record<string, { readonly en: string; readonly ru: string }>
> = {
  'why-our-case-studies-show-renders': {
    en: 'The pictures on our case studies are studio renders of similar garments from our catalogue, and each says so.',
    ru: 'Изображения в наших кейсах — студийные рендеры похожих изделий из каталога, и под каждым из них это прямо указано.',
  },
  'two-orders-in-our-clients-words': {
    en: 'A sports club in the Netherlands and an independent sportswear brand in the US, and what each said after its order.',
    ru: 'Спортивный клуб из Нидерландов и независимый бренд спортивной одежды из США — отзывы обоих заказчиков после получения партий.',
  },
  'see-our-factory-floor-on-a-video-call': {
    en: 'A call booked through our website can now be a 15-minute video call from the factory floor in Sialkot.',
    ru: 'Звонок, забронированный через сайт, теперь может пройти как 15-минутный видеозвонок прямо из швейного цеха в Сиалкоте.',
  },
  'where-our-fabric-offcuts-go': {
    en: 'Offcuts from the works where we make our clothes go to a local recycler that spins them into yarn, or are reused nearby. It has been so for over three years.',
    ru: 'Обрезки ткани с производства, где шьётся наша одежда, получает местный переработчик и прядёт из них пряжу, либо их повторно используют поблизости — так происходит уже более трёх лет.',
  },
  'why-we-started-run-apparel': {
    en: 'Our family has been in manufacturing in Sialkot since 1889. In January 2025 we started RUN APPAREL to make clothing. Here is why.',
    ru: 'Наша семья занимается производством в Сиалкоте с 1889 года. В январе 2025 года мы открыли RUN APPAREL для пошива одежды — рассказываем, почему приняли это решение.',
  },
  'wear-run-com-is-live': {
    en: 'Our website moved to wear-run.com on 28 September 2026. Every garment has its own page, nearly all in 3D, with buyer guides beside them.',
    ru: '28 сентября 2026 года наш сайт переехал на wear-run.com: у каждого изделия есть своя страница, почти все модели доступны в 3D, а рядом собраны руководства для заказчиков.',
  },
}

/** Returns the Russian summary teaser for a journal post when its English description matches exactly. */
export function russianJournalSummary(slug: string, englishDescription: string): string {
  const entry = Object.hasOwn(JOURNAL_POST_SUMMARIES_RU, slug)
    ? JOURNAL_POST_SUMMARIES_RU[slug]
    : undefined
  return entry && entry.en === englishDescription.trim() ? entry.ru : ''
}

/**
 * The free templates a buyer downloads by giving an email on a guide: what each is called, its file
 * and the guide that offers it. Plain data, so the form (a client component) can read it without
 * pulling a workbook builder into the page's scripts; the builders are in `templateDownloadRoute.ts`.
 *
 * The tech pack template (C1, owner approved 6 Nov 2026) and three more (owner approved every word on
 * 10 Dec 2026, the "Three free templates" review page): the size chart and grading template in the
 * pattern-making guide, the costing sheet in the cost guide and the factory checklist in the vetting
 * guide. Each id is also the value stored in `template-downloads` (`TemplateDownloads.ts`), so an id
 * once used is never renamed: past downloads carry it.
 */
export type TemplateId = 'tech-pack' | 'size-chart' | 'costing-sheet' | 'factory-checklist'

export type TemplateEntry = {
  /** The template's name in a sentence, for the team's email ("The costing sheet was downloaded."). */
  readonly name: string
  /** Display heading on the guides index shelf and cross-guide callouts (English). */
  readonly title: string
  /** Display heading on the guides index shelf and cross-guide callouts (Russian). */
  readonly titleRu: string
  /** Concise 1-line summary for the guides index shelf and cross-guide callouts (English). */
  readonly summary: string
  /** Concise 1-line summary for the guides index shelf and cross-guide callouts (Russian). */
  readonly summaryRu: string
  /** The file the buyer saves. */
  readonly fileName: string
  /** The guide whose form offers it; its download route is this path plus `/download`. */
  readonly page: string
  /** The guide in the email's last line ("— sent from the cost guide on wear-run.com"). */
  readonly guide: string
  /** The download's count in `events` (the contact form's counting, audit FA-I-16). */
  readonly placement: string
  /** English DigitalDocument description for structured data, aligned with manual email delivery. */
  readonly description: string
  /** Russian DigitalDocument description for structured data, noting the English workbook and manual email delivery. */
  readonly descriptionRu: string
}

export const TEMPLATE_CATALOG: Readonly<Record<TemplateId, TemplateEntry>> = {
  'tech-pack': {
    name: 'tech pack template',
    title: 'Tech pack template',
    titleRu: 'Шаблон техпакета',
    summary: '12-sheet Excel workbook for measurements, BOM, and construction.',
    summaryRu: 'Таблица Excel из 12 листов: мерки, спецификация и технология.',
    fileName: 'RUN-APPAREL-tech-pack-template.xlsx',
    page: '/guides/tech-pack-template',
    guide: 'tech pack guide',
    placement: 'tech-pack-guide',
    description:
      'Blank 12-sheet Excel (.xlsx) sportswear tech pack template covering cover, flats, bill of materials, colorways, measurements, construction, labels, packing, tests, sample comments, and revision log. Sent by email after manual review of your request.',
    descriptionRu:
      'Пустой шаблон техпакета спортивной одежды в Excel (.xlsx) из 12 листов: обложка, технические эскизы, спецификация материалов, расцветки, мерки, технология, этикетки, упаковка, испытания, замечания по образцам и журнал изменений. Файл на английском языке отправляется по электронной почте после ручной проверки запроса.',
  },
  'size-chart': {
    name: 'size chart and grading template',
    title: 'Size chart and grading template',
    titleRu: 'Шаблон размерной сетки и градации',
    summary: '5-sheet workbook for body sizes and grading steps.',
    summaryRu: 'Таблица из 5 листов: размеры тела и шаги градации.',
    fileName: 'RUN-APPAREL-size-chart-template.xlsx',
    page: '/guides/sportswear-pattern-making',
    guide: 'pattern making guide',
    placement: 'pattern-making-guide',
    description:
      'Blank 5-sheet Excel (.xlsx) size chart and grading template covering cover, body sizes, size-to-size grading steps, sample fit checks, and revision log. Sent by email after manual review of your request.',
    descriptionRu:
      'Пустой шаблон размерной сетки и градации в Excel (.xlsx) из 5 листов: обложка, размеры тела, шаги градации между размерами, проверки посадки образцов и журнал изменений. Файл на английском языке отправляется по электронной почте после ручной проверки запроса.',
  },
  'costing-sheet': {
    name: 'costing sheet',
    title: 'Costing sheet',
    titleRu: 'Лист расчёта стоимости',
    summary: '5-sheet landed cost and quantity comparison workbook.',
    summaryRu: 'Таблица из 5 листов: расчёт полной стоимости и тиражей.',
    fileName: 'RUN-APPAREL-costing-sheet.xlsx',
    page: '/guides/cost-to-start-an-activewear-brand',
    guide: 'cost guide',
    placement: 'cost-guide',
    description:
      'Blank 5-sheet Excel (.xlsx) apparel costing sheet covering per-piece cost drivers, a landed cost formula with no preset prices, quantity comparisons, and revision log. Sent by email after manual review of your request.',
    descriptionRu:
      'Пустой лист расчёта стоимости одежды в Excel (.xlsx) из 5 листов: факторы цены изделия, формула полной стоимости без предустановленных цен, сравнение тиражей и журнал изменений. Файл на английском языке отправляется по электронной почте после ручной проверки запроса.',
  },
  'factory-checklist': {
    name: 'factory checklist',
    title: 'Factory checklist',
    titleRu: 'Чек-лист проверки фабрики',
    summary: '4-sheet manufacturer vetting checklist.',
    summaryRu: 'Чек-лист из 4 листов для проверки производителя.',
    fileName: 'RUN-APPAREL-factory-checklist.xlsx',
    page: '/guides/how-to-vet-a-clothing-manufacturer',
    guide: 'factory vetting guide',
    placement: 'vetting-guide',
    description:
      'Blank 4-sheet Excel (.xlsx) factory vetting checklist to compare up to three manufacturers across registration papers, 12 buyer questions, and your decision. Sent by email after manual review of your request.',
    descriptionRu:
      'Пустой чек-лист проверки фабрики в Excel (.xlsx) из 4 листов для сравнения до трёх производителей: документы для проверки, 12 вопросов и итоговое решение. Файл на английском языке отправляется по электронной почте после ручной проверки запроса.',
  },
}

/** Every template id, in the order above. */
export const TEMPLATE_IDS = Object.keys(TEMPLATE_CATALOG) as TemplateId[]

/** Where a template's form posts. */
export const templateDownloadAction = (id: TemplateId) => `${TEMPLATE_CATALOG[id].page}/download`

/**
 * Deterministic topic-to-template mapping for the five `GUIDE_TOPICS` groups (`guideTopics.ts`).
 * Keeps `templateCatalog.ts` free of `guides.ts` imports so client bundles (`TemplateDownload.tsx`)
 * never pull the 30 guides' prose into page scripts.
 */
export const TOPIC_TEMPLATE_MAP: Readonly<Record<string, TemplateId>> = {
  'Planning an order': 'costing-sheet',
  'Fabrics and fibres': 'tech-pack',
  'How garments are made': 'size-chart',
  'Printing, labels and trims': 'tech-pack',
  'Quality, rules and shipping': 'factory-checklist',
}

/**
 * Recommended free template for any buyer guide path: a template guide maps to its own template,
 * and every other guide maps deterministically from its topic in `GUIDE_TOPICS`.
 */
export function recommendedTemplateForGuide(
  path: string,
  topics: readonly { name: string; paths: readonly string[] }[],
): TemplateId {
  for (const id of TEMPLATE_IDS) {
    if (TEMPLATE_CATALOG[id].page === path) return id
  }
  const topic = topics.find((entry) => entry.paths.includes(path))
  return (topic ? TOPIC_TEMPLATE_MAP[topic.name] : undefined) ?? 'tech-pack'
}

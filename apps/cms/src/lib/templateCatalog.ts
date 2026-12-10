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
  /** The file the buyer saves. */
  readonly fileName: string
  /** The guide whose form offers it; its download route is this path plus `/download`. */
  readonly page: string
  /** The guide in the email's last line ("— sent from the cost guide on wear-run.com"). */
  readonly guide: string
  /** The download's count in `events` (the contact form's counting, audit FA-I-16). */
  readonly placement: string
}

export const TEMPLATE_CATALOG: Readonly<Record<TemplateId, TemplateEntry>> = {
  'tech-pack': {
    name: 'tech pack template',
    fileName: 'RUN-APPAREL-tech-pack-template.xlsx',
    page: '/guides/tech-pack-template',
    guide: 'tech pack guide',
    placement: 'tech-pack-guide',
  },
  'size-chart': {
    name: 'size chart and grading template',
    fileName: 'RUN-APPAREL-size-chart-template.xlsx',
    page: '/guides/sportswear-pattern-making',
    guide: 'pattern making guide',
    placement: 'pattern-making-guide',
  },
  'costing-sheet': {
    name: 'costing sheet',
    fileName: 'RUN-APPAREL-costing-sheet.xlsx',
    page: '/guides/cost-to-start-an-activewear-brand',
    guide: 'cost guide',
    placement: 'cost-guide',
  },
  'factory-checklist': {
    name: 'factory checklist',
    fileName: 'RUN-APPAREL-factory-checklist.xlsx',
    page: '/guides/how-to-vet-a-clothing-manufacturer',
    guide: 'factory vetting guide',
    placement: 'vetting-guide',
  },
}

/** Every template id, in the order above. */
export const TEMPLATE_IDS = Object.keys(TEMPLATE_CATALOG) as TemplateId[]

/** Where a template's form posts. */
export const templateDownloadAction = (id: TemplateId) => `${TEMPLATE_CATALOG[id].page}/download`

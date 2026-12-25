/**
 * Deterministic Russian lookup table and translator for garment fabric compositions and soccer
 * ball material lines. Shared between the viewer Worker (`apps/viewer/worker/preview.ts`) and
 * the lazy Russian viewer chunk (`apps/viewer/src/lib/ru.ts`) so both crawler HTML and hydrated
 * browser DOM translate fabric specs identically while keeping English bundles free of Cyrillic.
 */

export interface TranslatedFabricText {
  readonly text: string
  readonly translated: boolean
}

export const normalizeKey = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')

/** Optional fabric-layer prefixes before a colon ("Shell:", "Lining:", etc.). */
const FABRIC_PREFIX_RU: Readonly<Record<string, string>> = {
  shell: 'Верх',
  lining: 'Подкладка',
  body: 'Основная часть',
  outer: 'Внешний слой',
  inner: 'Внутренний слой',
  panels: 'Вставки',
  mesh: 'Сетка',
  trim: 'Отделка',
  insulation: 'Утеплитель',
  padding: 'Наполнитель',
  collar: 'Воротник',
  cuffs: 'Манжеты',
  waistband: 'Пояс',
}

/** Fibre and material lookup table (all 12 `FIBRE_NOTES_RU` keys + common fibres). */
const FIBRE_RU: Readonly<Record<string, string>> = {
  polyester: 'полиэстер',
  poly: 'полиэстер',
  'recycled polyester': 'переработанный полиэстер',
  spandex: 'спандекс',
  'spandex stretch': 'эластичный спандекс',
  elastane: 'эластан',
  lycra: 'лайкра',
  nylon: 'нейлон',
  'nylon (polyamide)': 'нейлон (полиамид)',
  polyamide: 'полиамид',
  'recycled nylon': 'переработанный нейлон',
  cotton: 'хлопок',
  'organic cotton': 'органический хлопок',
  'recycled cotton': 'переработанный хлопок',
  'combed cotton': 'гребенной хлопок',
  'ring-spun cotton': 'хлопок кольцевого прядения',
  'genuine leather (cowhide)': 'натуральная коровья кожа',
  'cowhide leather': 'коровья кожа',
  leather: 'натуральная кожа',
  polychloroprene: 'полихлоропрен (неопрен)',
  neoprene: 'неопрен',
  'textured woven polyester': 'фактурный тканый полиэстер',
  'polyester taffeta': 'тафта из полиэстера',
  taffeta: 'тафта',
  viscose: 'вискоза',
  rayon: 'вискоза',
  modal: 'модал',
  lyocell: 'лиоцелл',
  wool: 'шерсть',
  'merino wool': 'шерсть мериноса',
  acrylic: 'акрил',
  fleece: 'флис',
  'brushed fleece': 'флис с начёсом',
  'french terry': 'футер',
  mesh: 'сетка',
  'polyester mesh': 'сетка из полиэстера',
  interlock: 'интерлок',
  jersey: 'джерси',
  pique: 'пике',
  piqué: 'пике',
  ripstop: 'рипстоп',
  softshell: 'эластичная ветрозащитная ткань',
  microfiber: 'микрофибра',
  microfibre: 'микрофибра',
  polyurethane: 'полиуретан',
  polypropylene: 'полипропилен',
  bamboo: 'бамбук',
  linen: 'лён',
  silk: 'шёлк',
}

/** Soccer-ball material parts (matches `productDescriptions.ru.ts` wording). */
const BALL_MATERIAL_RU: Readonly<Record<string, string>> = {
  'thread-wound butyl bladder': 'Бутиловая камера с нитяной намоткой',
  'trinity technology construction': 'Конструкция по технологии Trinity Technology',
}

const formatRuNumber = (value: string): string => value.replace('.', ',')

const PANELS_RU: Partial<Record<Intl.LDMLPluralRule, string>> = { one: 'панель', few: 'панели' }

/** A panel count in Russian: 12 панелей, 32 панели. */
export function panelsRu(count: number): string {
  return `${count} ${PANELS_RU[new Intl.PluralRules('ru').select(count)] ?? 'панелей'}`
}

function translateBallMaterialPartRu(trimmed: string): TranslatedFabricText | null {
  const direct = BALL_MATERIAL_RU[normalizeKey(trimmed)]
  if (direct) return { text: direct, translated: true }

  const panelsMatch = /^(\d+)\s+panels$/i.exec(trimmed)
  if (panelsMatch) {
    return { text: panelsRu(Number(panelsMatch[1])), translated: true }
  }

  const coverMatch =
    /^(\d+(?:\.\d+)?)\s*mm\s+(?:(vimini|prisma|golf|crocodile)-textured\s+|(textured)\s+)?pu\s+cover$/i.exec(
      trimmed,
    )
  if (coverMatch) {
    const thickness = formatRuNumber(coverMatch[1]!)
    const texture = coverMatch[2]?.toLowerCase()
    const textureRu =
      texture === 'vimini'
        ? ' с фактурой Vimini'
        : texture === 'prisma'
          ? ' с фактурой Prisma'
          : texture === 'golf'
            ? ' с фактурой «гольф»'
            : texture === 'crocodile'
              ? ' с фактурой «крокодил»'
              : ''
    const cover = coverMatch[3] ? 'Фактурная покрышка' : 'Покрышка'
    return { text: `${cover} из PU ${thickness}\u00a0мм${textureRu}`, translated: true }
  }

  const padMatch =
    /^extra\s+(\d+(?:\.\d+)?)\s*mm\s+(epdm\s+)?foam\s+pad\s+behind\s+each\s+panel$/i.exec(trimmed)
  if (padMatch) {
    const epdm = padMatch[2] ? ' EPDM' : ''
    return {
      text: `Дополнительная подложка из пены${epdm} ${formatRuNumber(padMatch[1]!)}\u00a0мм под каждой панелью`,
      translated: true,
    }
  }

  const foamMatch =
    /^(\d+(?:\.\d+)?)\s*mm\s+(epdm\s+)?foam\s+(laminate|lining|panel\s+patch)$/i.exec(trimmed)
  if (foamMatch) {
    const thickness = formatRuNumber(foamMatch[1]!)
    const epdm = foamMatch[2] ? ' EPDM' : ''
    const kind = foamMatch[3]!.toLowerCase().replace(/\s+/g, ' ')
    const label =
      kind === 'laminate'
        ? `Ламинирование на пену${epdm}`
        : kind === 'lining'
          ? `Подложка из пены${epdm}`
          : `Усиление панелей из пены${epdm}`
    return { text: `${label} ${thickness}\u00a0мм`, translated: true }
  }

  return null
}

/**
 * Translates a single fabric composition or ball-material bullet (e.g. `"100% Recycled Polyester"`,
 * `"Shell: 100% Textured Woven Polyester"`, or `"16 panels"`). Returns `translated: false` with the
 * original string when unmapped so callers can tag it `lang="en"`.
 */
export function translateFabricPartRu(part: string): TranslatedFabricText {
  const trimmed = part.trim()
  if (!trimmed) return { text: '', translated: true }

  const ball = translateBallMaterialPartRu(trimmed)
  if (ball) return ball

  let rest = trimmed
  let prefixRu = ''
  const colonIdx = rest.indexOf(':')
  if (colonIdx > 0) {
    const rawPrefix = rest.slice(0, colonIdx)
    if (/^[a-z]+$/i.test(rawPrefix)) {
      const mappedPrefix = FABRIC_PREFIX_RU[rawPrefix.toLowerCase()]
      if (!mappedPrefix) return { text: trimmed, translated: false }
      prefixRu = `${mappedPrefix}: `
      rest = rest.slice(colonIdx + 1).trim()
    }
  }

  let percentPrefix = ''
  const pctIdx = rest.indexOf('%')
  if (pctIdx > 0) {
    const rawNumber = rest.slice(0, pctIdx).trim()
    if (/^\d+(?:[.,]\d+)?$/.test(rawNumber)) {
      percentPrefix = `${rawNumber}% `
      rest = rest.slice(pctIdx + 1).trim()
    }
  }

  const mappedFibre = FIBRE_RU[normalizeKey(rest)]
  if (!mappedFibre) return { text: trimmed, translated: false }
  return { text: `${prefixRu}${percentPrefix}${mappedFibre}`, translated: true }
}

/**
 * Translates a full fabric composition string (e.g. `"80% recycled polyester / 20% elastane"`).
 * Only returns `translated: true` when every part translates cleanly; otherwise returns the
 * original string with `translated: false` so callers can tag it `lang="en"`.
 */
export function translateFabricCompositionRu(composition: string): TranslatedFabricText {
  const trimmed = composition.trim()
  if (!trimmed) return { text: '', translated: true }
  const parts = trimmed
    .split(/\s\/\s/)
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.length === 0) return { text: '', translated: true }
  const translatedParts: string[] = []
  for (const part of parts) {
    const result = translateFabricPartRu(part)
    if (!result.translated) return { text: trimmed, translated: false }
    translatedParts.push(result.text)
  }
  return { text: translatedParts.join(' / '), translated: true }
}

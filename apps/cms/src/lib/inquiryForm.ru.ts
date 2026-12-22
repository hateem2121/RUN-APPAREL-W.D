import { checkFiles, MAX_FILES, MAX_TOTAL_BYTES } from './inquiryFiles'
import {
  allowlistedFieldLabels,
  type FamilyInquirySlug,
  type FieldValidity,
  familyFromHash,
  familyProductCategoryFromHash,
  type Notice,
  type ProductCategory,
  type QuantityTier,
  type SUBJECTS,
  type TargetDelivery,
} from './inquiryForm'

/**
 * Russian twin of `inquiryForm.ts` (Russian section, 2026-11-15): the contact form's words on
 * /ru/contact, one for each English one, the limits computed from the same constants. What the form
 * POSTS stays English (the subject's value, the field names), so the server and the team's inquiry
 * email read exactly what they read today; only what a visitor sees is Russian.
 *
 * The client islands (`InquiryFormEnhancer`, `FilePicker`) import this, so it ships in the contact
 * page's script: keep it to the form's own words.
 */

/** «1,5 МБ», «300 КБ»: the Russian units and decimal comma (`formatBytes` writes "1.5 MB"). */
export function formatBytesRu(size: number): string {
  if (size >= 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1).replace('.', ',')} МБ`
  return `${Math.max(1, Math.round(size / 1024))} КБ`
}

export const LIMIT_RU = `${MAX_TOTAL_BYTES / (1024 * 1024)} МБ`

export const REQUIRED_KEY_RU =
  'Поля, отмеченные *, обязательны. Остальные помогут нам ответить быстрее.'

export const MORE_DETAILS_SUMMARY_RU = 'Указать компанию, страну или тему'
export const MORE_DETAILS_SUMMARY_WITHOUT_SUBJECT_RU = 'Указать компанию, страну или должность'

/** Each subject's label by its English value, which is what the form sends. */
export const SUBJECT_LABELS_RU: Readonly<Record<(typeof SUBJECTS)[number], string>> = {
  'Request a quote': 'Запросить расчёт стоимости',
  'Develop a new product': 'Разработать новое изделие',
  Samples: 'Образцы',
  'Private label & branding': 'Private label и брендирование',
  'Repeat or bulk order': 'Повторный или серийный заказ',
}
export const SUBJECT_OTHER_LABEL_RU = 'Другое…'

/** Each order quantity tier's Russian label by its canonical English value. */
export const QUANTITY_TIER_LABELS_RU: Readonly<Record<QuantityTier, string>> = {
  'Test run (50 pcs)': 'Пробная партия (50 шт.)',
  '250-500 pcs': '250–500 шт.',
  '500-2,000 pcs': '500–2\u00a0000 шт.',
  '2,000+ pcs': '2\u00a0000+ шт.',
  'Football kits (20+)': 'Футбольная форма (от 20)',
}

/** Each product category suggestion's Russian label by its canonical English value. */
export const PRODUCT_CATEGORY_LABELS_RU: Readonly<Record<ProductCategory, string>> = {
  Teamwear: 'Командная форма',
  Activewear: 'Одежда для фитнеса',
  'Casual wear': 'Повседневная одежда',
  Outerwear: 'Верхняя одежда',
  'Sports accessories': 'Спортивные аксессуары',
}

/** Each target delivery suggestion's Russian label by its canonical English value. */
export const TARGET_DELIVERY_LABELS_RU: Readonly<Record<TargetDelivery, string>> = {
  '4-6 weeks': '4–6 недель',
  '6-8 weeks': '6–8 недель',
  '2-3 months': '2–3 месяца',
  Flexible: 'Гибкие сроки',
}

const normalizeKey = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase()

function invertLabels<T extends string>(
  labels: Readonly<Record<T, string>>,
): ReadonlyMap<string, T> {
  return new Map(
    (Object.entries(labels) as [T, string][]).map(([en, ru]) => [normalizeKey(ru), en]),
  )
}

const QUANTITY_TIER_BY_RU = invertLabels(QUANTITY_TIER_LABELS_RU)
const PRODUCT_CATEGORY_BY_RU = invertLabels(PRODUCT_CATEGORY_LABELS_RU)
const TARGET_DELIVERY_BY_RU = invertLabels(TARGET_DELIVERY_LABELS_RU)

/**
 * Maps a Russian scope suggestion back to its canonical English value so /ru/contact submissions
 * arrive in uniform English for the Sialkot team, while leaving custom free text untouched.
 */
export function canonicalizeScopeValue(
  kind: 'quantityTier' | 'productCategory' | 'targetDelivery',
  value: string,
): string {
  if (!value) return ''
  const map =
    kind === 'quantityTier'
      ? QUANTITY_TIER_BY_RU
      : kind === 'productCategory'
        ? PRODUCT_CATEGORY_BY_RU
        : TARGET_DELIVERY_BY_RU
  return map.get(normalizeKey(value)) ?? value
}

/** Allowlisted Russian message starters for `#inquiry-family-<slug>` links. */
export const FAMILY_INQUIRY_STARTERS_RU: Readonly<Record<FamilyInquirySlug, string>> = {
  sportswear: 'Запрос по производству спортивной одежды: ',
  'teamwear-uniforms': 'Запрос по производству командной формы: ',
  'casual-wear': 'Запрос по производству повседневной одежды: ',
  outerwear: 'Запрос по производству верхней одежды: ',
  'sports-accessories': 'Запрос по производству спортивных аксессуаров: ',
}

/** Russian starter sentence for an untouched message box from an allowlisted family hash. */
export function familyStarterFromHashRu(hash: string, currentMessage: string): string | null {
  if (currentMessage.trim().length > 0) return null
  const slug = familyFromHash(hash)
  return slug ? FAMILY_INQUIRY_STARTERS_RU[slug] : null
}

/** Russian product category label for an untouched category box from an allowlisted family hash. */
export function familyProductCategoryFromHashRu(
  hash: string,
  currentCategory: string,
): string | null {
  const category = familyProductCategoryFromHash(hash, currentCategory)
  return category ? PRODUCT_CATEGORY_LABELS_RU[category] : null
}

export const SUMMARY_HEADING_RU = 'Проверьте перед отправкой:'
export const SENDING_LABEL_RU = 'Отправляем…'
export const VERIFYING_STATUS_RU = 'Завершаем быструю проверку перед отправкой…'

/** «Отправлено 1,2 МБ из 8,0 МБ (15%)». */
export function uploadProgressLabelRu(loaded: number, total: number): string {
  const percent = total <= 0 ? 0 : Math.min(100, Math.max(0, Math.floor((loaded / total) * 100)))
  return `Отправлено ${formatBytesRu(loaded)} из ${formatBytesRu(total)} (${percent}%)`
}
export const UPLOAD_FINISHING_RU = 'Файлы получены. Завершаем…'
export const UPLOAD_DROPPED_RU =
  'Соединение прервалось до того, как файлы дошли, поэтому ничего не отправлено. Проверьте соединение и снова нажмите «Отправить».'
export const UPLOAD_UNCONFIRMED_RU =
  'Файлы до нас дошли, но соединение прервалось до подтверждения. Прежде чем отправлять ещё раз, напишите нам на почту, чтобы проверить.'
export const RECEIVED_HEADING_RU = 'Получили.'
export const SEND_ANOTHER_RU = 'Отправить ещё один запрос'
export const NEED_US_SOONER_RU = 'Нужен ответ быстрее?'

const MISSING_RU: Record<string, string> = {
  name: 'Укажите имя.',
  email: 'Укажите адрес электронной почты.',
  message: 'Расскажите, что вам нужно сшить. Достаточно одного предложения.',
  phone: 'Укажите телефон, по которому можно позвонить или написать в WhatsApp.',
}

/** `fieldError` in Russian: the same cases, in the same order. */
export function fieldErrorRu(
  name: string,
  validity: FieldValidity,
  customMessage = '',
): string | null {
  if (validity.valid) return null
  if (name === 'files') return customMessage || null
  if (validity.valueMissing) return MISSING_RU[name] ?? null
  if ((name === 'name' || name === 'message') && (validity.patternMismatch || validity.customError))
    return MISSING_RU[name] ?? null
  if (
    name === 'email' &&
    (validity.typeMismatch || validity.patternMismatch || validity.customError)
  )
    return 'Укажите адрес в виде name@company.com.'
  if (name === 'phone' && (validity.patternMismatch || validity.customError))
    return 'Укажите номер телефона из 7–15 цифр, например +44 7700 900123.'
  return null
}

/** `pickProblem` in Russian. */
export function pickProblemRu(files: readonly { size: number }[]): string | null {
  if (files.length > MAX_FILES)
    return `Выбрано файлов: ${files.length}. Можно приложить не больше ${MAX_FILES}. Остальные пришлите на почту или вставьте в сообщение ссылку WeTransfer или Google Drive.`
  const total = files.reduce((sum, file) => sum + file.size, 0)
  if (total > MAX_TOTAL_BYTES)
    return `Общий размер этих файлов — ${formatBytesRu(total)}. Всего можно приложить до ${LIMIT_RU}. Для более крупных файлов вставьте в сообщение ссылку WeTransfer или Google Drive.`
  return null
}

export const ACCEPTED_KINDS_RU =
  'фотографии (JPG, PNG, WebP, HEIC), PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), Keynote, файлы Illustrator и Photoshop'

export const PHONE_FIELD_NOTE_RU =
  'С кодом страны (например, +44 7700 900123). Только для расчёта стоимости и связи в WhatsApp.'

export const MESSAGE_FIELD_NOTE_RU =
  'Укажите тип изделий, примерный тираж и желаемые сроки, если они уже известны.'

export const FILE_FIELD_LABEL_RU = 'Файлы'

export const FILE_BOX_NOTE_RU =
  'Фото, PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), Keynote, Illustrator или Photoshop. Файл слишком большой? Вставьте в сообщение ссылку WeTransfer или Google Drive.'

/** `fileRemovedStatus` in Russian, with Russian plural forms for the remaining file count. */
export function fileRemovedStatusRu(name: string, remaining: number): string {
  const count = Math.max(0, Math.floor(remaining))
  if (count === 0) return `Файл ${name} удалён. Прикреплённых файлов нет.`
  const mod100 = count % 100
  const mod10 = count % 10
  if (mod10 === 1 && mod100 !== 11) return `Файл ${name} удалён. Остался ${count} файл.`
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14))
    return `Файл ${name} удалён. Осталось ${count} файла.`
  return `Файл ${name} удалён. Осталось ${count} файлов.`
}

/** `pickedFileProblem` in Russian. */
export async function pickedFileProblemRu(files: readonly File[]): Promise<string | null> {
  const counted = pickProblemRu(files)
  if (counted) return counted
  const check = await checkFiles(files)
  if (check.ok) return null
  if (check.reason === 'empty') return `Файл «${check.name}» пустой. Выберите его ещё раз.`
  if (check.reason === 'type')
    return `Файл «${check.name}» — неподдерживаемого формата, или его содержимое не соответствует расширению. Мы принимаем: ${ACCEPTED_KINDS_RU}.`
  return pickProblemRu(files)
}

const NOT_SENT_RU = 'Сообщение не отправлено.'

const WRONG_KIND_RU = `${NOT_SENT_RU} Один из файлов неподдерживаемого формата, или его не удалось прочитать. Мы принимаем: ${ACCEPTED_KINDS_RU}.`

const FILE_REASONS_RU: Record<string, string> = {
  'too-many': `${NOT_SENT_RU} Можно приложить не больше ${MAX_FILES} файлов. Отправьте ещё раз с меньшим числом файлов или пришлите остальные на почту.`,
  'too-big': `${NOT_SENT_RU} Общий размер файлов больше ${LIMIT_RU}. Отправьте ещё раз с файлами поменьше или вставьте в сообщение ссылку WeTransfer или Google Drive.`,
  empty: `${NOT_SENT_RU} Один из файлов пустой. Выберите его ещё раз и отправьте.`,
  type: WRONG_KIND_RU,
}

const INVALID_FIELDS_RU: Readonly<Record<string, string>> = {
  name: 'имя',
  email: 'адрес электронной почты',
  phone: 'номер телефона',
  message: 'сообщение',
}

function joinListRu(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} и ${items[items.length - 1]}`
}

export const GARMENT_PICKER_COPY_RU = {
  heading: (count: number, max: number) => `Изделия в запросе (${count} из ${max})`,
  noscriptSummary: 'Выбрать изделия для расчёта',
  searchLabel: 'Поиск изделий в каталоге',
  searchPlaceholder: 'Найти и добавить изделие (до 10)…',
  searchPlaceholderMore: 'Найти и добавить ещё изделие (до 10)…',
  addButton: '+ Добавить',
  emptyList: 'Изделия пока не выбраны. Найдите их выше или опишите задачу в сообщении.',
  noMatches: 'Подходящих изделий в каталоге не найдено.',
  limitReached: 'В одном запросе можно указать до 10 изделий.',
  colourLabel: (code: string) => `Расцветка для ${code}`,
  quantityLabel: (code: string) => `Количество для ${code}`,
  quantityPlaceholder: 'Кол-во',
  removeLabel: (code: string) => `Удалить ${code}`,
  addedStatus: (garment: string) => `Добавлено: ${garment}.`,
  removedStatus: (code: string) => `Удалено: ${code}.`,
} as const

/** `inquiryNotice` in Russian: the same query, the same cases. */
export function inquiryNoticeRu(query: {
  sent?: string
  error?: string
  reason?: string
  fields?: string | readonly string[]
}): Notice | null {
  if (query.sent) {
    return { kind: 'ok', text: 'Спасибо. Мы получили ваш запрос и ответим в течение 24 часов.' }
  }
  if (!query.error) return null
  if (query.error === 'files') {
    return { kind: 'bad', text: FILE_REASONS_RU[query.reason ?? ''] ?? WRONG_KIND_RU }
  }
  if (query.error === 'too-many') {
    return {
      kind: 'bad',
      text: 'Слишком много запросов за короткое время. Подождите несколько минут или напишите нам на почту.',
    }
  }
  if (query.error === 'storage') {
    return {
      kind: 'bad',
      text: 'Не удалось сохранить сообщение. Напишите нам на почту, чтобы оно не потерялось.',
    }
  }
  if (query.error === 'invalid') {
    const labels = allowlistedFieldLabels(query.fields, INVALID_FIELDS_RU)
    if (labels.length > 0) {
      return {
        kind: 'bad',
        text: `${NOT_SENT_RU} Проверьте ${joinListRu(labels)}, затем отправьте форму ещё раз.`,
      }
    }
  }
  return {
    kind: 'bad',
    text: 'Одно из полей формы не заполнено. Проверьте форму и отправьте её ещё раз.',
  }
}

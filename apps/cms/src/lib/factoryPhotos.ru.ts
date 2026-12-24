/**
 * Russian twin of the words in `factoryPhotos.ts`: every `alt` and `caption` of `FACTORY_PHOTOS`
 * and `WHOLE_PHOTOS`, keyed by the photo's `slug`, field names as in English (`caption` only where
 * the English has one; no caption is drawn since 2026-10-05, but the words stay, as in English).
 * `ABOUT_PORTRAITS` only names two of these photos, so it has no entry here. The four
 * `whole-*` buyer-page photos reuse their cut twin's Russian `alt`, as the English does (`altOf`).
 * The heroes' `alt`s, which have no slug, follow as their own constants.
 *
 * The two archive portraits keep the names in Latin letters, as the English page prints them,
 * because a test holds each name to its generation on /about; a Cyrillic spelling is the owner's call.
 */

export type FactoryPhotoTextRu = { alt: string; caption?: string; aiLabel?: string }

const SCREEN_PRINTING_ALT =
  'Печатник протягивает краску ракелем по трафаретной сетке, рядом банки с цветной краской.'
const INSPECTION_ALT = 'Контролёр держит зелёную куртку на молнии под линейным светильником.'
const STITCHING_ALT =
  'Ряды швейных машин, операторы в красных рубашках, в проходе красные ящики с кроеными деталями.'
const LAB_ALT =
  'Два лаборанта в халатах за рабочими столами, рядом световая кабина для оценки цвета и сушильный шкаф.'
const TAGGING_ALT = 'Руки прикрепляют бирку к тёмно-синим брюкам пистолетом для бирок.'
const EXTERIOR_ALT =
  'Краснокирпичное здание фабрики с широкой лестницей перед входом, облачное небо.'

export const FACTORY_PHOTO_TEXT_RU: Readonly<Record<string, FactoryPhotoTextRu>> = {
  // FACTORY_PHOTOS, in its order.
  exterior: {
    alt: EXTERIOR_ALT,
    caption: 'Здание DURUS INDUSTRIES в Сиалкоте, где RUN APPAREL ведёт производство',
  },
  'solar-roof': {
    alt: 'Производственный комплекс сверху: крыша покрыта солнечными панелями.',
    caption: 'Солнечные панели по всей крыше',
  },
  showroom: {
    alt: 'Манекены в чёрной и синей компрессионной одежде перед бетонной стеной с логотипом RUN APPAREL.',
    caption: 'Наш шоурум',
  },
  'screen-printing': { alt: SCREEN_PRINTING_ALT, caption: 'Шелкография' },
  inspection: { alt: INSPECTION_ALT, caption: 'Контроль под лампой' },
  stitching: { alt: STITCHING_ALT, caption: 'Швейный цех' },
  lab: {
    alt: LAB_ALT,
    caption: 'Испытательная лаборатория',
  },
  tagging: { alt: TAGGING_ALT, caption: 'Навешивание бирок' },
  'final-check': {
    alt: 'Зелёная спортивная куртка на освещённом столе рядом с листами контроля, за ней висят другие куртки.',
    caption: 'Финальная проверка',
  },
  packing: {
    alt: 'Рука в перчатке вкладывает чёрную футболку с этикеткой RUN в прозрачный пакет.',
    caption: 'Упаковка',
  },
  cutting: {
    alt: 'Раскройщик в маске ведёт сабельную раскройную машину по настилу полосатой ткани, за ним второй раскройщик.',
    caption: 'Раскройный цех',
  },
  'sewing-machine': {
    alt: 'Оператор проводит красное изделие через белую швейную машину с несколькими иглами, от бобин тянется красная нить.',
    caption: 'Машинный участок',
  },
  'sewing-closeup': {
    alt: 'Руки ведут чёрную ткань под иглу швейной машины рядом с синей рабочей лампой.',
    caption: 'У иглы',
  },
  'gsm-cutter': {
    alt: 'Круглый синий вырубщик на жёлтой подложке, вырезающий образец ткани заданной площади для взвешивания, с табличкой GSM cutter.',
    caption: 'Плотность ткани',
  },
  'specimen-rack': {
    alt: 'Металлический стеллаж с сетчатыми полками, на них красные, зелёные и тёмно-синие образцы ткани, табличка «до обработки».',
    caption: 'Стеллаж образцов',
  },
  embroidery: {
    alt: 'Вышивальная машина наносит две салатовые полосы на тёмную ткань в пяльцах.',
    caption: 'Вышивка логотипа',
  },
  'hand-inspection': {
    alt: 'Руки проверяют шов оливкового худи на белом столе, рядом ножницы для ниток.',
    caption: 'Проверка шва',
  },
  // The three guide pictures of 2026-12-10, as in English (never naming the 3D program).
  'pattern-screen': {
    alt: 'Монитор показывает синюю куртку-пуховик в 3D рядом с её плоскими лекалами, возле чёрного системного блока.',
    caption: 'Лекала на экране',
  },
  'design-class': {
    alt: 'Дизайнер за компьютером работает над свитшотом в 3D-программе: изделие на аватаре рядом с плоскими лекалами.',
    caption: '3D-программа для одежды',
  },
  'lab-samples-ai': {
    alt: 'Иллюстрация, созданная ИИ: два образца ткани в пакетах с пометкой для сторонней лаборатории рядом с протоколом испытаний на планшете.',
    caption: 'Образцы для лаборатории',
    aiLabel: 'Иллюстрация, созданная ИИ',
  },
  // WHOLE_PHOTOS, in its order.
  'portrait-ghafuree': { alt: 'Чёрно-белый портрет: Allah Ditta Ghafuree.' },
  'portrait-sandal': { alt: 'Чёрно-белый портрет: M. Iqbal Sandal.' },
  'whole-inspection': { alt: INSPECTION_ALT },
  'whole-stitching': { alt: STITCHING_ALT },
  'whole-tagging': { alt: TAGGING_ALT },
  'whole-ball-stitching': {
    alt: 'Ряды работников вручную сшивают футбольные мячи за белыми столами в длинном светлом цехе.',
  },
  'whole-lab': { alt: LAB_ALT },
  'whole-old-ball': { alt: 'Старый коричневый кожаный мяч на небольшой подставке.' },
  'whole-yarn-cones': {
    alt: 'Бобина штапельной хлопковой пряжи рядом с бобиной комплексной полиэфирной нити, на каждой указан номер.',
  },
  'whole-taped-seams': {
    alt: 'Изнанка развёрнутой куртки: с одной стороны швы только прострочены, с другой закрыты герметизирующей лентой.',
  },
  'whole-neck-labels': {
    alt: 'Три этикетки RUN APPAREL рядом: тканая, печатная атласная и бесшовная, напечатанная внутри горловины.',
  },
  'whole-print-sweatshirt': {
    alt: 'Печатник поднимает трафарет над тёмной толстовкой, на груди свежий салатовый логотип.',
  },
  'whole-stretch': {
    alt: 'Две руки растягивают грудь шалфейной спортивной футболки с длинным рукавом и логотипом RUN.',
  },
  'whole-finished-hoodies': {
    alt: 'Две стопки сложенных готовых свитшотов, оливковых и кремовых, рядом открытая коробка на упаковочном столе.',
  },
}

/** `HERO_PHOTO.alt`: the home hero, the stitching floor. */
export const HERO_PHOTO_ALT_RU =
  'Ряды швейных машин в цехе пошива, операторы в красных рубашках за работой, в проходе красные ящики с кроеными деталями.'

/** `CONTACT_HERO_PHOTO.alt`: the showroom. */
export const CONTACT_HERO_PHOTO_ALT_RU =
  'Шоурум RUN APPAREL: манекены в чёрной и синей компрессионной одежде и стойки с одеждой перед бетонной стеной с логотипом RUN APPAREL.'

/** `ABOUT_HERO_PHOTO.alt`: the building, the same words as `exterior`'s, as in English. */
export const ABOUT_HERO_PHOTO_ALT_RU = EXTERIOR_ALT

/**
 * A photo with its Russian words, for a Russian page (Russian section, 2026-11-15): the same
 * picture, files and sizes, only `alt` (and `caption`, where it has one) replaced. A photo with no
 * Russian entry throws, so a new English photo cannot reach a Russian page with English alt text.
 */
export function ruPhoto<T extends { slug: string; alt: string; caption?: string }>(photo: T): T {
  const words = FACTORY_PHOTO_TEXT_RU[photo.slug]
  if (!words)
    throw new Error(`factoryPhotos.ru.ts has no Russian words for the photo ${photo.slug}`)
  return { ...photo, ...words }
}

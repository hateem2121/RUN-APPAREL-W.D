import {
  normalizeKey,
  type TranslatedFabricText as TranslatedText,
  translateFabricPartRu,
} from './fabricComposition.ru.ts'
import type { SpecGroupKey } from './specs.ts'

/**
 * The garment facts the CMS holds in English (weight, fit, performance features, standard
 * customisation copy) in Russian, for a search engine's copy of a Russian garment page
 * (`apps/viewer/worker/preview.ts`) and, since 23 Dec 2026, for the page a person sees
 * (`apps/viewer/src/lib/ru.ts`, the Russian chunk). Until then a robot read «Гоночная посадка» and a
 * buyer "Race fit". The owner approved every line that day; of his 16 Nov choice, the garment's own
 * text in English, the colour names stay.
 *
 * A string with no Russian here comes back as it is with `translated: false`, and is drawn with
 * `lang="en"`. `packages/shared` is `"sideEffects": false`, so an English page's script carries none.
 */

/** Returns true when a string contains untranslated English words (2+ Latin letters). */
export function hasEnglishWords(text: string): boolean {
  const stripped = text.replace(/\b(?:3D|DWR|DTF|EVA|UPF|UV|PU|TPU|EPDM|FIFA|Matrix|V)\b/g, '')
  return /[a-z]{2,}/i.test(stripped)
}

/** Garment fit lookup table (all 31 `FIT_NOTES_RU` keys + common catalogue fits). */
const FIT_RU: Readonly<Record<string, string>> = {
  'contoured, masculine-specific cut': 'Анатомический мужской крой',
  'contoured, female-specific cut': 'Анатомический женский крой',
  'kinetic athletic fit': 'Спортивная динамичная посадка',
  'tactical engineered fit': 'Эргономичная тактическая посадка',
  'tapered urban fit': 'Зауженная городская посадка',
  'extended modern commuter fit': 'Удлинённая городская посадка',
  'articulated athletic fit': 'Спортивная посадка с анатомическим кроем рукавов',
  'relaxed athletic fit': 'Свободная спортивная посадка',
  'streamlined aero fit': 'Обтекаемая аэродинамическая посадка',
  'tapered pant silhouette': 'Зауженный силуэт брюк',
  'relaxed flow fit': 'Свободная струящаяся посадка',
  'athletic tapered fit': 'Спортивная зауженная посадка',
  'skinny fit': 'Плотная узкая посадка',
  'relaxed, refined fit': 'Свободная аккуратная посадка',
  'sleek athletic cut': 'Облегающий спортивный крой',
  'cropped cut': 'Укороченный крой',
  'athletic fit': 'Спортивная посадка',
  'high-support compression': 'Компрессионная посадка с высокой поддержкой',
  'high-impact support': 'Поддержка для высоких нагрузок',
  'anatomical, low-bulk fit': 'Анатомическая посадка без лишнего объёма',
  'flexible compression fit': 'Эластичная компрессионная посадка',
  'athletic fit with ergonomic panel design': 'Спортивная посадка с эргономичными вставками',
  'modern athletic fit': 'Современная спортивная посадка',
  'boxy fit': 'Свободный прямой крой',
  'tailored, secure fit': 'Плотная аккуратная посадка',
  'ergonomic athletic fit': 'Эргономичная спортивная посадка',
  'aero race fit': 'Аэродинамическая гоночная посадка',
  'race fit': 'Гоночная посадка',
  'tailored lounge fit': 'Аккуратная свободная посадка',
  'high-stretch, unrestricted fit': 'Эластичная посадка без скованности движений',
  'relaxed, flexible fit': 'Свободная эластичная посадка',
  'compression belt, conical skirt': 'Компрессионный пояс, коническая юбка',
  'athletic regular': 'Классическая спортивная посадка',
  'regular fit': 'Классическая посадка',
  regular: 'Классическая посадка',
  'slim fit': 'Приталенная посадка',
  'relaxed fit': 'Свободная посадка',
  'loose fit': 'Свободный крой',
  'oversized fit': 'Свободный объёмный крой',
  'compression fit': 'Компрессионная посадка',
  'standard fit': 'Стандартная посадка',
  athletic: 'Спортивная посадка',
  'seamless knit, streamlined fit': 'Бесшовный трикотаж, обтекаемая посадка',
  'slim tapered fit': 'Узкая посадка, зауженная книзу',
  'modern streetwear fit': 'Современная посадка в стиле стритвир',
  'windproof athletic fit': 'Спортивная посадка с защитой от ветра',
  'optimized athletic fit': 'Выверенная спортивная посадка',
  'contemporary street fit': 'Современная городская посадка',
}

export function translateFitRu(fit: string): TranslatedText {
  // One space between words, so no pattern below re-scans a run of them (the code scan, #1063).
  const trimmed = fit.trim().replace(/\s+/g, ' ')
  if (!trimmed) return { text: '', translated: true }
  const direct = FIT_RU[normalizeKey(trimmed)]
  if (direct) return { text: direct, translated: true }
  // Ball size pattern, e.g. "Size 5, 69 cm circumference (68.5–69.5 cm)"
  const ballMatch = /^Size\s+(\d+),\s*([\d.,]+)\s*cm\s+circumference\s*\(([^)]+)\)$/i.exec(trimmed)
  if (ballMatch) {
    const [, size, cm, range] = ballMatch
    const ruRange = (range ?? '').replace(/ ?cm\b/gi, '\u00a0см').replaceAll('.', ',')
    return {
      text: `Размер ${size}, окружность ${cm}\u00a0см (${ruRange})`,
      translated: true,
    }
  }
  return { text: trimmed, translated: !hasEnglishWords(trimmed) }
}

/** Weights whose words stand in another order in Russian. */
const WEIGHT_RU: Readonly<Record<string, string>> = {
  '3 mm neoprene (about 700 g/m²)': 'Неопрен 3\u00a0мм (около 700\u00a0г/м²)',
  '1.2 mm thickness': 'Толщина 1,2\u00a0мм',
  '40-60 gsm insulation': 'Утеплитель 40–60\u00a0г/м²',
}

/**
 * Formats fabric weight / thickness values for Russian pages: converts `GSM` to `г/м²`,
 * plus common units (`mm`, `cm`, `g`, `oz`) and weight qualifiers (`insulation`, `neoprene`).
 */
export function translateGsmRu(gsm: string): TranslatedText {
  const trimmed = gsm.trim().replace(/\s+/g, ' ')
  if (!trimmed) return { text: '', translated: true }
  const whole = WEIGHT_RU[normalizeKey(trimmed)]
  if (whole) return { text: whole, translated: true }
  const out = trimmed
    .replace(/(\d)\.(\d)/g, '$1,$2')
    .replace(/ ?\bGSM\b/gi, '\u00a0г/м²')
    .replace(/ ?\bg\/m2\b/gi, '\u00a0г/м²')
    .replace(/\binsulation\b/gi, 'утеплитель')
    .replace(/\bneoprene\b/gi, 'неопрен')
    .replace(/\bthickness\b/gi, 'толщина')
    .replace(/(\d)\s*mm\b/gi, '$1\u00a0мм')
    .replace(/(\d)\s*cm\b/gi, '$1\u00a0см')
    .replace(/(\d)\s*oz\b/gi, '$1\u00a0унц.')
    .replace(/(\d)\s*g\b/gi, '$1\u00a0г')
  return { text: out, translated: !hasEnglishWords(out) }
}

/**
 * Performance features lookup table (covers every key in `FEATURE_NOTES_RU` plus common
 * technical garment attributes).
 */
const PERFORMANCE_FEATURES_RU: Readonly<Record<string, string>> = {
  // American football
  'double mesh interlock': 'Двухслойный сетчатый интерлок',
  'eva foam pad': 'Накладка из пены EVA',
  'eva padding': 'Защитные вставки EVA',
  'silicone printing': 'Силиконовая печать',
  'contrasting ribbed v-neck trim': 'Контрастная окантовка V-образного выреза из рибаны',
  'padded pants with run elastic waistband': 'Брюки с защитными вставками и эластичным поясом',
  'double interlock knit': 'Двойной трикотаж интерлок',
  // Softshells and leather jacket
  'hydro-repellent softshell': 'Водоотталкивающий софтшелл',
  'structural scuba hood with visor': 'Формованный капюшон с козырьком',
  'core ventilation system': 'Система вентиляции корпуса',
  'shock-cord hem': 'Эластичный шнур по низу',
  'reinforced bonded seams': 'Усиленные клеевые швы',
  '1.2 mm cowhide leather': 'Натуральная коровья кожа 1,2\u00a0мм',
  'multi-point adjustable storm hood': 'Штормовой капюшон с многоточечной регулировкой',
  'waterproof utility zippers': 'Водонепроницаемые молнии',
  'adjustable hook-and-loop cuffs': 'Регулируемые манжеты на липучке',
  '3d articulated shoulder panels': 'Анатомические плечевые вставки',
  'insulated taffeta lining': 'Утеплённая подкладка из тафты',
  'reinforced knee panels': 'Усиленные вставки на коленях',
  'taped waterproof seams': 'Проклеенные водонепроницаемые швы',
  'windproof membrane': 'Ветрозащитная мембрана',
  'high-neck scuba hood with toggles': 'Высокий капюшон с фиксаторами',
  'dual-entry utility pockets': 'Карманы с двойным входом',
  'adjustable storm cuffs': 'Регулируемые штормовые манжеты',
  'matte memory-shine finish': 'Матовая отделка с мягким блеском',
  'thermal regulating fabric': 'Ткань с терморегуляцией',
  'adjustable scuba hood system': 'Регулируемый облегающий капюшон',
  'dwr weather-resistant finish': 'Водоотталкивающая пропитка DWR',
  'tactical chest zippers': 'Нагрудные молнии быстрого доступа',
  'dual-layer storm cuffs': 'Двухслойные штормовые манжеты',
  '3d engineered paneling': 'Анатомический крой со вставками',
  // Sherpa, windbreaker
  'high-loft sherpa fleece': 'Объёмный флис с высоким ворсом',
  'bonded mesh lining': 'Сетчатая подкладка на клеевой основе',
  'durable ripstop overlays': 'Прочные накладки из рипстопа',
  'zippered chest pocket': 'Нагрудный карман на молнии',
  'double-needle reinforced stitching': 'Усиленная двойная строчка',
  'ultralight wind-resistant shell': 'Сверхлёгкий ветрозащитный внешний слой',
  'ventilated back yoke': 'Вентилируемая кокетка на спине',
  'breathable mesh lining': 'Дышащая сетчатая подкладка',
  'dwr water-repellent finish': 'Водоотталкивающая пропитка DWR',
  'packable construction': 'Компактная складная конструкция',
  // Tracksuit, hoodie, pullover
  'pullover hood with drawcord': 'Капюшон со шнурком',
  'contrast raglan sleeves': 'Контрастные рукава реглан',
  'tapered pant with ribbed cuffs': 'Зауженные брюки с манжетами из рибаны',
  'elastic waist': 'Эластичный пояс',
  'wrinkle-resistant fabric': 'Устойчивая к сминанию ткань',
  'screen print': 'Трафаретная печать',
  'soft-touch tech fleece': 'Мягкий технологичный флис',
  'structured raglan paneling': 'Структурированные вставки рукава реглан',
  'wide bell sleeves': 'Широкие рукава',
  'oversized hood construction': 'Объёмный капюшон',
  'ribbed hemline': 'Эластичный низ из рибаны',
  'high-density screen print': 'Плотная объёмная шелкография',
  'brushed thermal fleece interior': 'Тёплый флис с начёсом с изнанки',
  'stand-up mock neck': 'Воротник-стойка',
  'half-zip ventilation': 'Молния до груди для вентиляции',
  'ribbed cuffs and hem': 'Манжеты и низ из рибаны',
  'double-stitch construction': 'Двойная прострочка швов',
  // Half-zip polo
  'modern blade collar': 'Плоский воротник-стойка',
  'semi-auto lock zipper placket': 'Планка с молнией с полуавтоматическим замком',
  'split-hem construction': 'Боковые разрезы по низу',
  'odor-resistant moisture wicking': 'Отвод влаги и защита от запаха',
  '4-way stretch mobility': 'Эластичность в четырёх направлениях',
  // Yoga tights
  'squat-proof opacity': 'Не просвечивает при растяжении',
  'color-lock dyeing': 'Стойкое крашение',
  'poly stretch knit': 'Эластичный трикотаж из полиэстера',
  'fade and pill resistant': 'Устойчивость к выцветанию и катышкам',
  'compression architecture': 'Компрессионная конструкция',
  'high-rise ergonomic waistband': 'Высокий эргономичный пояс',
  'hydrophobic fiber technology': 'Гидрофобные волокна',
  'purl knit fabric': 'Трикотаж с изнаночными петлями',
  'shape and opacity retention': 'Сохранение формы и непрозрачности',
  // Running shirt, sweatshirt, training tops
  'quarter-zip airflow regulation': 'Короткая молния для вентиляции',
  'mesh knit and piqué knit panels': 'Вставки из сетки и пике',
  'mesh knit and pique knit panels': 'Вставки из сетки и пике',
  'recycled polyester': 'Переработанный полиэстер',
  'side pocket': 'Боковой карман',
  'metal zip': 'Металлическая молния',
  'flex jersey knit': 'Эластичный трикотаж джерси',
  'clean crew neckline': 'Круглый вырез горловины',
  'precision-finished cuffs and hem': 'Точная обработка манжет и низа',
  'fade-resistant color': 'Стойкий к выцветанию цвет',
  'digital printing': 'Цифровая печать',
  'power knit and waffle knit panels': 'Вставки из эластичного и вафельного трикотажа',
  'poly stretch fabric': 'Эластичная ткань из полиэстера',
  'upper stitch detailing': 'Декоративная верхняя строчка',
  'waffle knit': 'Вафельный трикотаж',
  'invisible zip': 'Потайная молния',
  'convertible stand collar': 'Отложной воротник-стойка',
  'recycled polyester stretch': 'Эластичный переработанный полиэстер',
  // Printing
  'dtf print': 'Печать DTF',
  'dtf print and embroidery': 'Печать DTF и вышивка',
  'screen printing': 'Трафаретная печать',
  'full sublimation print': 'Полная сублимационная печать',
  'sublimation printing': 'Сублимационная печать',
  'digital sublimation print': 'Цифровая сублимационная печать',
  'sublimation print': 'Сублимационная печать',
  // Crop tops, vest, sports bra
  'compression interlock': 'Компрессионный интерлок',
  'athletic spandex': 'Спортивный спандекс',
  'moisture-wicking blend': 'Влагоотводящая смесовая ткань',
  'ventilated cropped cut': 'Вентилируемый укороченный крой',
  'single jersey knit': 'Кулирная гладь',
  'thumb holes': 'Отверстия для больших пальцев',
  'breathable contoured coverage': 'Дышащая ткань по фигуре',
  'matching high-waist shorts': 'Шорты с высокой посадкой в комплекте',
  'recycled-polyester power mesh': 'Эластичная сетка из переработанного полиэстера',
  'reversible zip': 'Двусторонняя молния',
  'mesh panel construction': 'Конструкция с сетчатыми вставками',
  'elastane strap': 'Бретель с эластаном',
  'high-support compression': 'Компрессия с высокой поддержкой',
  'high-impact support': 'Поддержка для высоких нагрузок',
  'power knit fabric': 'Эластичный трикотаж',
  'racer back': 'Спинка-борцовка',
  'custom sublimation': 'Сублимационная печать на заказ',
  'spacer knit fabric': 'Объёмный двухслойный трикотаж',
  'moisture-wicking': 'Отвод влаги',
  'moisture wicking': 'Отвод влаги',
  'strappy back design': 'Открытая спина с бретелями',
  // Wetsuit
  'laminated high-stretch neoprene': 'Ламинированный высокоэластичный неопрен',
  'ergonomic neckline': 'Эргономичная горловина',
  'anatomically engineered panels': 'Анатомические вставки',
  'reinforced chest and shoulder zones': 'Усиленные зоны груди и плеч',
  'flatlock and bonded seams': 'Плоские и клеевые швы',
  // Training vest, training top
  'breathable mesh panels': 'Дышащие сетчатые вставки',
  'sleeveless athletic design': 'Спортивный крой без рукавов',
  'temperature-regulating performance': 'Терморегуляция',
  'flatlock stitching': 'Плоские швы',
  'flatlock seams': 'Плоские швы',
  'full-length front zipper': 'Молния во всю длину спереди',
  'quilted puffer body': 'Стёганый корпус',
  'softshell sleeves': 'Рукава из софтшелла',
  'high stand collar': 'Высокий воротник-стойка',
  'full-length front zip': 'Молния во всю длину спереди',
  'two front pockets': 'Два передних кармана',
  'invisible side zip panels': 'Боковые вставки с потайными молниями',
  'moisture-wicking quick-dry fabric': 'Влагоотводящая быстросохнущая ткань',
  // Soccer
  'interlock knit': 'Трикотаж интерлок',
  'sponsor logo zones': 'Зоны для логотипов спонсоров',
  'diagonal chest and shoulder panels': 'Диагональные вставки на груди и плечах',
  'cotton-poly balance fabric': 'Смесовая ткань из хлопка и полиэстера',
  'fold-over polo collar': 'Отложной воротник-поло',
  'aero liner mesh': 'Лёгкая дышащая сетка',
  'adjustable sides': 'Регулируемые боковые завязки',
  'lightweight 80-100 gsm build': 'Лёгкая ткань 80–100\u00a0г/м²',
  'quick-dry lightweight fabric': 'Быстросохнущая лёгкая ткань',
  'contrast collar and cuffs': 'Контрастные воротник и манжеты',
  '6-panel construction': 'Крой из шести панелей',
  'cylindrical sleeve piping for airflow': 'Округлый кант на рукавах для вентиляции',
  'v-shape collar': 'V-образный воротник',
  'folded sleeve and waist hems': 'Подогнутые края рукавов и низа',
  'recycled-polyester velocity jersey interlock': 'Джерси интерлок из переработанного полиэстера',
  // Tennis
  'suitable for tennis and pickleball': 'Подходит для тенниса и пиклбола',
  'recycled interlock knit': 'Интерлок из переработанного полиэстера',
  'engineered seam placement': 'Эргономичное расположение швов',
  'flex jersey panels': 'Эластичные вставки из джерси',
  'poly-stretch interlock': 'Эластичный интерлок из полиэстера',
  'bra and skirt set': 'Комплект: топ и юбка',
  'high-flexibility construction': 'Высокоэластичная конструкция',
  '22-panel faceted construction': 'Крой из 22 граней',
  'interlock spandex': 'Интерлок со спандексом',
  'textured compression belt': 'Фактурный компрессионный пояс',
  'conical skirt construction': 'Юбка конического кроя',
  // Cycling
  'multi-density chamois pad': 'Многослойная велосипедная подкладка',
  'breathable mesh bib straps': 'Дышащие сетчатые лямки',
  'silicone leg grippers': 'Силиконовые ленты по низу штанин',
  'moisture-wicking fabric': 'Влагоотводящая ткань',
  'moisture management': 'Отвод влаги',
  'four-way stretch': 'Эластичность в четырёх направлениях',
  'quick-dry handle': 'Быстросохнущая гладкая ткань',
  // Lounge set
  'micro rib fleece': 'Мягкий флис в мелкий рубчик',
  'structured quarter-zip polo collar': 'Структурированный воротник-поло на короткой молнии',
  'wide-leg flow pants': 'Широкие свободные брюки',
  'elastic high-rise waist': 'Эластичный пояс с высокой посадкой',
  'premium ribbed trim': 'Эластичная окантовка из рибаны',
  // Seven garments and the balls' FIFA lines (owner, 23 Dec 2026)
  'rebound at 20°c: 135-155 cm': 'Отскок при 20\u00a0°C: 135–155\u00a0см',
  'rebound at 5°c: 125 cm min': 'Отскок при 5\u00a0°C: не менее 125\u00a0см',
  'roundness variation: 1.5% max': 'Отклонение от сферичности: не более 1,5%',
  'water absorption: 10% max': 'Водопоглощение: не более 10%',
  'pressure loss: 15% max': 'Потеря давления: не более 15%',
  'shape retention: circumference change 1.5 cm max, roundness 1.5% max, pressure change 0.1 bar max, no seam or valve damage':
    'Сохранение формы: изменение окружности не более 1,5\u00a0см, отклонение от сферичности не более 1,5%, изменение давления не более 0,1\u00a0бар, без повреждений швов и ниппеля',
  'all-over brush-stroke print': 'Сплошной принт с мазками кисти',
  'contrast v-neck collar and cuffs': 'Контрастный V-образный ворот и манжеты',
  'sponsor and number zones': 'Зоны для спонсоров и номеров',
  'full-zip hood': 'Капюшон, молния во всю длину',
  'flap chest pockets': 'Нагрудные карманы с клапанами',
  'side thigh pockets': 'Боковые карманы на бёдрах',
  'slim tapered trousers': 'Узкие брюки, зауженные книзу',
  'shoulder and thigh branding': 'Логотипы на плече и бедре',
  'boxy drop-shoulder silhouette': 'Прямой силуэт со спущенным плечом',
  'ribbed mock neck': 'Воротник-стойка из рибаны',
  'side-seam paneling': 'Вставки вдоль боковых швов',
  'pre-shrunk fabric': 'Ткань с предварительной усадкой',
  'double-needle hemming': 'Подгибка двойной строчкой',
  'matrix-ripstop shell': 'Верх из рипстопа Matrix',
  'high-loft synthetic fill': 'Объёмный синтетический утеплитель',
  'two-tone wave quilting': 'Двухцветная волнистая стёжка',
  'spread collar with full-length zip': 'Отложной воротник и молния во всю длину',
  'shirred elastic hem and cuffs': 'Низ и манжеты на резинке со сборкой',
  '100% recycled polyester': '100% переработанный полиэстер',
  'textured woven polyester outer shell': 'Внешний слой из фактурного тканого полиэстера',
  'zip pockets': 'Карманы на молниях',
  'zip ankles': 'Молнии у щиколоток',
  'contrast side panels': 'Контрастные боковые вставки',
  'white piping': 'Белый кант',
  'lightweight, no added bulk': 'Лёгкая, без лишнего объёма',
  'sponsor logo zone': 'Зона для логотипа спонсора',
  'architectural vertical seaming': 'Вертикальные рельефные швы',
  'soft-touch enzyme wash': 'Энзимная стирка для мягкости',
  'side-split hem': 'Боковые разрезы по низу',
  'high-density branding': 'Объёмный логотип высокой плотности',
  'contrast side piping': 'Контрастный кант по бокам',
  'ribbed cotton stretch': 'Эластичный хлопковый трикотаж в рубчик',
  'double shoulder straps': 'Двойные бретели',
  'soft-brushed terry knit interior': 'Мягкий начёс изнутри',
  'stitched shoulder yoke': 'Простроченная кокетка на плечах',
  'pill-resistant fabric': 'Ткань, устойчивая к скатыванию',
  'sleeveless crop top': 'Укороченный топ без рукавов',
  'flared legs': 'Расклёшенный низ',
  'cut-and-sew paneling': 'Вшитые вставки',
  // Common generic attributes
  stretch: 'Эластичность',
  'quick-dry': 'Быстросохнущая ткань',
  'quick dry': 'Быстросохнущая ткань',
  breathable: 'Воздухопроницаемость',
  waterproof: 'Водонепроницаемость',
  windproof: 'Ветрозащита',
  'uv protection': 'Защита от УФ-излучения',
  'upf 50+': 'Защита UPF 50+',
  'anti-odor': 'Защита от запаха',
  antimicrobial: 'Антибактериальная обработка',
  'raglan sleeves': 'Рукава реглан',
}

export function translatePerformanceFeatureRu(feature: string): TranslatedText {
  const trimmed = feature.trim()
  if (!trimmed) return { text: '', translated: true }
  const mapped = PERFORMANCE_FEATURES_RU[normalizeKey(trimmed)]
  if (mapped) return { text: mapped, translated: true }
  return { text: trimmed, translated: !hasEnglishWords(trimmed) }
}

/** One bullet of a garment's facts in Russian, or its English when there is none yet. */
export function translateSpecPartRu(group: SpecGroupKey, text: string): TranslatedText {
  if (group === 'fabric') return translateFabricPartRu(text)
  if (group === 'weight') return translateGsmRu(text)
  return group === 'fit' ? translateFitRu(text) : translatePerformanceFeatureRu(text)
}

/** Standard customisation intro paragraphs (matching `seed.ts` / `words.ru.ts`). */
const CUSTOMISATION_INTRO_RU: Readonly<Record<string, string>> = {
  'send us a finished design, a tech pack, artwork, a reference image - or simply an idea. our team develops it with you into a production-ready garment.':
    'Пришлите готовый дизайн, техпакет, макет, референс или просто идею. Вместе с\u00a0вами мы превратим это в\u00a0изделие, готовое к\u00a0производству.',
}

/** Standard customisation step titles (matching `seed.ts` / catalogue defaults). */
const CUSTOMISATION_STEP_TITLE_RU: Readonly<Record<string, string>> = {
  'share your starting point': 'ПОДЕЛИТЕСЬ ИСХОДНЫМИ МАТЕРИАЛАМИ',
  'start where you are': 'НАЧНИТЕ С ТОГО, ЧТО У ВАС ЕСТЬ',
  'define the product': 'ОПРЕДЕЛИТЕ ХАРАКТЕРИСТИКИ ИЗДЕЛИЯ',
  'lock the specification': 'ЗАФИКСИРУЙТЕ СПЕЦИФИКАЦИЮ',
  'add your brand': 'ДОБАВЬТЕ ВАШ БРЕНД',
  'sample, refine and produce': 'ОБРАЗЕЦ, ДОРАБОТКА И ПРОИЗВОДСТВО',
  'sample, refine, and produce': 'ОБРАЗЕЦ, ДОРАБОТКА И ПРОИЗВОДСТВО',
}

/** Standard customisation step bodies (matching `seed.ts` / catalogue defaults). */
const CUSTOMISATION_STEP_BODY_RU: Readonly<Record<string, string>> = {
  'a finished design, a tech pack, artwork, a reference image, or simply an idea - every project starts from wherever you are.':
    'Готовый дизайн, техпакет, макет, референс или просто идея\u00a0— каждый проект начинается с\u00a0того этапа, на\u00a0котором вы находитесь.',
  'together we lock the fabric, colour, fit, trims and performance details around your brief.':
    'Вместе мы подбираем ткань, цвета, посадку, фурнитуру и\u00a0функциональные детали по\u00a0вашему техническому заданию.',
  'together we lock the fabric, color, fit, trims and performance details around your brief.':
    'Вместе мы подбираем ткань, цвета, посадку, фурнитуру и\u00a0функциональные детали по\u00a0вашему техническому заданию.',
  'logos, labels, prints, embroidery and finishing are developed to carry your identity.':
    'Логотипы, этикетки, принты, вышивка и\u00a0отделка разрабатываются под стиль вашего бренда.',
  'you approve a development sample, we refine it together, and production follows the approved standard.':
    'Вы утверждаете образец для разработки, мы вместе дорабатываем его, и\u00a0партия запускается по\u00a0утверждённому эталону.',
}

export function translateCustomisationIntroRu(paragraph: string): TranslatedText {
  const trimmed = paragraph.trim()
  if (!trimmed) return { text: '', translated: true }
  const mapped = CUSTOMISATION_INTRO_RU[normalizeKey(trimmed)]
  if (mapped) return { text: mapped, translated: true }
  return { text: trimmed, translated: !hasEnglishWords(trimmed) }
}

export function translateCustomisationStepRu(step: {
  readonly title: string
  readonly body: string
}): { readonly title: TranslatedText; readonly body: TranslatedText } {
  const titleTrimmed = step.title.trim()
  const bodyTrimmed = step.body.trim()
  const mappedTitle = titleTrimmed ? CUSTOMISATION_STEP_TITLE_RU[normalizeKey(titleTrimmed)] : ''
  const mappedBody = bodyTrimmed ? CUSTOMISATION_STEP_BODY_RU[normalizeKey(bodyTrimmed)] : ''
  return {
    title: !titleTrimmed
      ? { text: '', translated: true }
      : mappedTitle
        ? { text: mappedTitle, translated: true }
        : { text: titleTrimmed, translated: !hasEnglishWords(titleTrimmed) },
    body: !bodyTrimmed
      ? { text: '', translated: true }
      : mappedBody
        ? { text: mappedBody, translated: true }
        : { text: bodyTrimmed, translated: !hasEnglishWords(bodyTrimmed) },
  }
}

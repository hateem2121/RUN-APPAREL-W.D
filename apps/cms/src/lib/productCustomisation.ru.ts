import { panelsRu, type ViewerCustomisationStep } from '@run-apparel/shared'

/**
 * The Russian customisation intro and four build steps for each live product on the Russian 3D
 * garment and ball pages.
 *
 * ⚠️ EACH ENTRY CARRIES THE EXACT ENGLISH SOURCE IT TRANSLATES, AND IS USED ONLY WHILE THE CMS
 * STILL SAYS EXACTLY THAT. The CMS fields are authored in English and can change any day; keeping
 * a Russian translation for stale English would describe a process or specification that no longer
 * matches the garment. Both helpers compare the stored English first and return `undefined` on any
 * mismatch so the viewer falls back to the live English copy tagged `lang="en"`.
 *
 * Server-only data: projected by `buildViewerResponse` into `customisationIntroHtmlRu` and
 * `customisationStepsRu` so the English viewer bundle never carries a Russian lookup table.
 */

interface CustomisationStepTranslation {
  readonly titleEn: string
  readonly titleRu: string
  readonly bodyEn: string
  readonly bodyRu: string
}

export interface ProductCustomisationTranslation {
  readonly intro: { readonly en: string; readonly ru: string }
  readonly steps: readonly CustomisationStepTranslation[]
}

const STEP_TITLE_RU = {
  start: 'С ЧЕГО НАЧАТЬ',
  lock: 'ФИКСИРУЕМ СПЕЦИФИКАЦИЮ',
  brand: 'ДОБАВЛЯЕМ ВАШ БРЕНД',
  sample: 'ОБРАЗЕЦ, СОГЛАСОВАНИЕ, ПАРТИЯ',
  trinity: 'ТЕХНОЛОГИЯ TRINITY',
} as const

const decodeHtmlEntities = (text: string): string =>
  text
    .replaceAll('&#39;', "'")
    .replaceAll('&#x27;', "'")
    .replaceAll('&apos;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&amp;', '&')

const escapeHtml = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

/**
 * Single-pass tag-skipping plain-text extractor. Avoids regex HTML stripping so static analysis
 * never flags incomplete multi-character sanitisation.
 */
export const extractPlainTextFromHtml = (html: string): string => {
  let out = ''
  let inTag = false
  for (let i = 0; i < html.length; i += 1) {
    const ch = html[i]
    if (ch === '<') {
      inTag = true
      continue
    }
    if (ch === '>') {
      inTag = false
      continue
    }
    if (!inTag) out += ch
  }
  return decodeHtmlEntities(out).trim()
}

const ballCustomisation = (name: string, panels: number): ProductCustomisationTranslation => ({
  intro: {
    en: `We make the ${name}, and custom balls built on it, under your own label from a 50-piece order. Send your logo, your artwork or a brief.`,
    ru: `Мы выпускаем ${name} и кастомные мячи на его базе под вашим брендом от 50 штук. Пришлите логотип, макет или краткое описание задачи.`,
  },
  steps: [
    {
      titleEn: 'START WHERE YOU ARE',
      titleRu: STEP_TITLE_RU.start,
      bodyEn: 'Your logo, finished artwork, or a brief describing the ball you want.',
      bodyRu: 'Ваш логотип, готовый макет или описание мяча, который вам нужен.',
    },
    {
      titleEn: 'LOCK THE SPECIFICATION',
      titleRu: STEP_TITLE_RU.lock,
      bodyEn: `The ${name} is the starting point. Tell us if you want another cover, foam, bladder or size.`,
      bodyRu: `${name} — отправная точка. Скажите, если вам нужна другая покрышка, пена, камера или другой размер.`,
    },
    {
      titleEn: 'ADD YOUR BRAND',
      titleRu: STEP_TITLE_RU.brand,
      bodyEn: `Your logo on the panels, colors beyond the five shown here, or a new design across all ${panels} panels.`,
      bodyRu: `Ваш логотип на панелях, расцветки сверх пяти показанных здесь или новый дизайн на все ${panelsRu(panels)}.`,
    },
    {
      titleEn: 'TRINITY TECHNOLOGY',
      titleRu: STEP_TITLE_RU.trinity,
      bodyEn:
        'One ball combines three ways of joining panels: thermobonding, machine stitching and hand stitching. The seams are sealed.',
      bodyRu:
        'В одном мяче сочетаются три способа соединения панелей: термосклейка, машинная и ручная сшивка. Швы герметизируются.',
    },
  ],
})

export const PRODUCT_CUSTOMISATION_RU: Readonly<Record<string, ProductCustomisationTranslation>> = {
  rxps: {
    intro: {
      en: 'A skinsuit is the least forgiving garment in a cycling range: one piece, worn at speed, every seam load-bearing. We work as a custom cycling skinsuit manufacturer for brands and teams: bring a tech pack, race artwork, a competitor sample or a sketch, and we develop it into a production-ready garment with you. Test orders start at 50 pieces.',
      ru: 'Стартовый велокомбинезон — самое требовательное изделие в велолинейке: цельный крой, высокая скорость, каждый шов под нагрузкой. Мы шьём кастомные велокомбинезоны для брендов и команд: принесите техпак, гоночный макет, образец конкурента или эскиз — вместе доведём изделие до серии. Пробные партии — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A tech pack, a sponsor layout, a sample to be matched, or a race calendar and a deadline. You do not need a finished design to begin. Most skinsuit programs start from a sponsor sheet, and our team builds the pattern and print layout around it.',
        bodyRu:
          'Техпак, схема спонсоров, образец-ориентир или гоночный календарь со сроком. Готовый дизайн на старте не нужен: большинство программ начинается со списка спонсоров, а наша команда строит лекала и раскладку печати вокруг него.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          "We fix the four-way stretch nylon knit at 160–220 GSM, the race fit, chamois density for your riders' distances, and the mesh bib strap and gripper specification. Once agreed, that specification is the standard every unit is measured against, and not a starting point that drifts in production.",
        bodyRu:
          'Фиксируем нейлоновый трикотаж 160–220 GSM с растяжением в четырёх направлениях, гоночную посадку, плотность памперса под дистанции ваших гонщиков, сетчатые лямки и грипперы. После согласования эта спецификация становится эталоном для каждой единицы и не плывёт в производстве.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          "The suit takes a full digital print, so sponsor blocks, national colors and gradients cross panels and seams without a join. Artwork is mapped to pattern pieces before printing, so a sponsor's mark never lands on a curve or a seam allowance.",
        bodyRu:
          'Комбинезон принимает сплошную цифровую печать: спонсорские блоки, национальные цвета и градиенты переходят через панели и швы без разрыва. Макет раскладывается по деталям кроя до печати, чтобы логотип спонсора не попадал на изгиб или припуск шва.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'You receive a development suit to ride in, not just to inspect. Fit and print placement are corrected against your feedback, you approve a reference sample, and production is manufactured to that approved standard.',
        bodyRu:
          'Вы получаете рабочий образец, чтобы проехать в нём, а не просто осмотреть на столе. Посадку и расположение печати корректируем по вашим замечаниям, вы утверждаете эталонный образец, и серия шьётся строго по нему.',
      },
    ],
  },
  'r-xmp': {
    intro: {
      en: 'Custom cycling bib shorts are judged on the chamois and the grippers, and nothing else survives hour four. We manufacture bibs to your specification. Send a design, a tech pack, artwork or a written brief and we develop it into a production-ready garment. A first test order can be as small as 50 pieces.',
      ru: 'Кастомные велошорты с лямками оценивают по памперсу и грипперам — на четвёртом часу поездки всё остальное отходит на второй план. Мы шьём велошорты по вашей спецификации: пришлите дизайн, техпак, макет или описание задачи, и мы доведём модель до серии. Первая пробная партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A club design, a sponsor layout, a pair you want bettered, or simply a description of the riding your athletes do. Road, MTB and endurance pull the specification in different directions, so that description is often more useful to us than a drawing.',
        bodyRu:
          'Клубный дизайн, схема спонсоров, пара, которую нужно улучшить, или просто описание того, как катаются ваши спортсмены. Шоссе, МТБ и марафоны тянут спецификацию в разные стороны, поэтому такое описание часто полезнее эскиза.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          "We fix the 90% polyester / 10% spandex compression knit at 180–220 GSM, the aero race fit, and multi-density chamois pad selection for your riders' distances. Mesh bib straps and silicone leg grippers are specified to build, not to a single house pattern.",
        bodyRu:
          'Фиксируем компрессионный трикотаж 90% полиэстер / 10% спандекс плотностью 180–220 GSM, аэродинамичную гоночную посадку и многоплотностный памперс под дистанции ваших гонщиков. Сетчатые лямки и силиконовые грипперы задаются под проект, а не берутся из одного типового лекала.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Full sublimation puts color into the fiber rather than onto it, so a sponsor mark will not crack or peel at the gripper or the seat. Flatlock stitching keeps seams flat beneath the print.',
        bodyRu:
          'Сплошная сублимация вводит цвет в само волокно, а не на поверхность, поэтому логотип спонсора не трескается и не облезает у гриппера или на сиденье. Плоские швы остаются ровными под печатью.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development pair goes out for real rides. Chamois feedback and gripper tension are the two things that usually change; both are corrected, you approve a reference sample, and production follows it.',
        bodyRu:
          'Тестовая пара уходит на реальные выезды. Чаще всего правят посадку памперса и натяжение грипперов — оба пункта корректируем, вы утверждаете эталонный образец, и партия шьётся по нему.',
      },
    ],
  },
  'r-afp': {
    intro: {
      en: 'A custom half-zip pullover that carries a brand from the gym to the street. We work as an OEM and private label activewear manufacturer: bring a tech pack, artwork, a reference garment, or a description of the look you are after. Test runs start from 50 pieces.',
      ru: 'Кастомный пуловер на полумолнии, который ведёт бренд из зала на улицу. Мы работаем как OEM- и private-label-производитель спортивной одежды: принесите техпак, макет, эталонную вещь или описание нужного образа. Пробные партии — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A brand moodboard, a competitor piece you want improved on, a tech pack, or a rough sketch. This garment sells on appearance as much as performance, so references shorten the route to a first sample considerably.',
        bodyRu:
          'Мудборд бренда, изделие конкурента, которое хочется превзойти, техпак или набросок. Эта модель продаётся внешним видом не меньше, чем функциональностью, поэтому референсы заметно сокращают путь к первому образцу.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the waffle-knit recycled-polyester stretch at 160–210 GSM, the sleek athletic cut, and the convertible stand collar. The invisible zip is specified to disappear into the knit rather than interrupt it. That detail separates a private label piece from a blank.',
        bodyRu:
          'Фиксируем вафельный стрейч-трикотаж из переработанного полиэстера 160–210 GSM, спортивный приталенный крой и трансформируемый воротник-стойку. Потайная молния заложена так, чтобы сливаться с трикотажем, а не разрезать его — именно эта деталь отличает вещь под своим брендом от базовой заготовки.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'DTF print holds fine detail and small type cleanly on a waffle texture, where sublimation struggles. Logos, chest marks and sleeve hits are placed to sit flat on the knit relief rather than bridge it.',
        bodyRu:
          'DTF-печать чётко держит мелкие детали и шрифт на вафельной фактуре там, где сублимация теряет резкость. Логотипы на груди и рукавах размещаются так, чтобы ровно лежать на рельефе трикотажа.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'You approve a development sample, we settle collar height, zip pull and print scale together (they read differently on a body than on screen), and production is manufactured to the approved standard.',
        bodyRu:
          'Вы утверждаете рабочий образец, вместе уточняем высоту воротника, пуллер молнии и масштаб печати (на теле они читаются иначе, чем на экране), после чего серия выпускается по утверждённому стандарту.',
      },
    ],
  },
  'r-atw': {
    intro: {
      en: 'At 40–70 GSM every gram is visible in the hand. We manufacture custom cycling windbreakers and packable shells to your specification: bring a design, a tech pack, artwork or a brief describing the conditions your riders face. You can begin with a 50-piece test order.',
      ru: 'При плотности 40–70 GSM каждый грамм чувствуется в руках. Мы производим кастомные веловетровки и компактные куртки по вашей спецификации: принесите дизайн, техпак, макет или описание условий, в которых ездят ваши спортсмены. Начать можно с пробной партии от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Team artwork, an event brief, a tech pack, or the weather your athletes actually ride in. A summer criterium shell and an autumn sportive shell are different products, and that decision is best made before pattern work begins.',
        bodyRu:
          'Командный макет, бриф под старт, техпак или погода, в которой реально тренируются спортсмены. Куртка для летнего критериума и осеннего марафона — два разных изделия, и лучше определиться с этим до разработки лекал.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 100% nylon taffeta between 40 and 70 GSM, the streamlined aero fit, and the ventilated back yoke. DWR finish and breathable mesh lining are specified to your climate, and packable construction is retained through every variant.',
        bodyRu:
          'Фиксируем 100% нейлоновую тафту 40–70 GSM, облегающую аэродинамичную посадку и вентилируемую кокетку на спине. DWR-пропитка и дышащая сетчатая подкладка подбираются под ваш климат, а компактная упаковка сохраняется в любом варианте.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          "Full sublimation carries artwork across the entire panel layout, including the yoke, with no added weight and no stiffening. That is why print is used here rather than an applied transfer that would compromise the shell's whole purpose.",
        bodyRu:
          'Сплошная сублимация переносит графику на все панели, включая кокетку, не добавляя веса и жёсткости. Именно поэтому здесь используется сублимация, а не накладной трансфер, который перечеркнул бы саму идею ультралёгкой ветровки.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development shell is tested for pack size, wind resistance and noise. Those three trade against one another; we settle the balance with you, you approve a reference sample, and production follows it.',
        bodyRu:
          'Рабочий образец проверяется на объём в сложенном виде, ветрозащиту и шуршание ткани. Эти три параметра связаны между собой — мы находим нужный баланс вместе с вами, вы утверждаете эталон, и партия идёт в пошив.',
      },
    ],
  },
  'r-atj': {
    intro: {
      en: 'A 1.2 mm cowhide utility jacket is a hardware and construction program as much as a materials one. We work as a custom leather jacket manufacturer for brands: bring a tech pack, reference garments, hardware you want matched, or a written brief. Test orders begin at 50 pieces.',
      ru: 'Утилитарная куртка из коровьей кожи 1,2 мм — это проект про фурнитуру и конструкцию не меньше, чем про материал. Мы шьём кастомные кожаные куртки для брендов: принесите техпак, референсные изделия, образцы нужной фурнитуры или письменный бриф. Пробные партии — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Reference jackets, a tech pack, hardware samples, or a written specification. Leather rewards precision and punishes revision, so the more reference you bring, the closer the first development piece lands and the fewer hides are spent getting there.',
        bodyRu:
          'Референсные куртки, техпак, образцы фурнитуры или письменная спецификация. Кожа ценит точность и дорого наказывает за переделки, поэтому чем подробнее референсы на старте, тем точнее попадёт первый образец и меньше шкур уйдёт на доводку.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 1.2 mm cowhide, the tactical engineered fit, the thermal-regulating inner lining, and the 3D articulated shoulder panels that keep the arms mobile in a stiff hide. Waterproof utility zippers and adjustable velcro cuffs are specified as named components, not substituted at production.',
        bodyRu:
          'Фиксируем коровью кожу 1,2 мм, тактический инженерный крой, терморегулирующую подкладку и объёмные 3D-плечевые панели, сохраняющие подвижность рук в плотной коже. Водонепроницаемые молнии и регулируемые манжеты на липучках фиксируются по позициям и не заменяются в серии.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Your mark is screen-printed onto the hide, which holds a crisp edge on leather where a heat transfer would not survive the surface. Branding continues into the build itself: the multi-point storm hood, panel splits, stitching color and metal or embossed hardware all carry identity.',
        bodyRu:
          'Ваш логотип наносится на кожу шелкографией — она даёт чёткий край там, где термотрансфер не выдержит поверхность. Брендинг продолжается в самой конструкции: штормовой капюшон с многоточечной регулировкой, линии панелей, цвет отстрочки и металлическая или тисненая фурнитура работают на айдентику.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'You approve a development jacket in the real hide, never a substitute material. Hood adjustment and cuff travel are the usual corrections; once approved, that jacket is the standard production is measured against.',
        bodyRu:
          'Вы утверждаете рабочий образец в настоящей коже, без заменителей. Чаще всего уточняют регулировку капюшона и ход манжет; после утверждения эта куртка становится стандартом для всей партии.',
      },
    ],
  },
  'r-wzu': {
    intro: {
      en: "A bra-vest has to hold like a sports bra and cover like a crop, and most fail at one of the two. We manufacture private label women's activewear to your specification: bring a design, a tech pack, artwork or a size range and a brief. A first order can be as small as 50 pieces.",
      ru: 'Топ-жилет должен держать как спортивный бюстгальтер и закрывать как укороченный топ — большинство моделей проваливает одно из двух. Мы шьём женскую спортивную одежду под вашим брендом по спецификации: принесите дизайн, техпак, макет или размерную сетку с брифом. Первая партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A brand moodboard, your intended size range, a tech pack, or a garment you want improved on. Tell us the training this is for. Support requirement is set by the activity, not by the size, and that decision shapes the whole pattern.',
        bodyRu:
          'Мудборд бренда, нужная размерная сетка, техпак или модель, которую хотите улучшить. Расскажите, для каких тренировок она создаётся: уровень поддержки задаётся нагрузкой, а не размером, и это решение определяет всё лекало.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 85% recycled polyester / 15% spandex power mesh at 150–220 GSM, the athletic fit, mesh panel construction, elastane strap tension, and the reversible zip that lets the piece be worn open or closed. Recycled content is specified and held, not swapped at production.',
        bodyRu:
          'Фиксируем сетку пауэр-меш 85% переработанный полиэстер / 15% спандекс плотностью 150–220 GSM, спортивную посадку, конструкцию сетчатых панелей, натяжение эластановых бретелей и реверсивную молнию, позволяющую носить топ застёгнутым или расстёгнутым. Доля переработанного сырья фиксируется и сохраняется в серии.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'DTF print carries fine detail on stretch mesh without stiffening the panel or blocking airflow, which a heavy transfer would. Placement avoids compression seams entirely, so branding does not move as the garment stretches.',
        bodyRu:
          'DTF-печать передаёт мелкие детали на эластичной сетке, не утяжеляя панель и не перекрывая вентиляцию, как это сделал бы плотный трансфер. Нанесение уходит от компрессионных швов, чтобы логотип не смещался при растяжении.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development vest is trained in, not modeled. Strap tension and zip travel are the usual corrections; you approve a reference sample and production is manufactured to it across your full size range.',
        bodyRu:
          'Рабочий образец проверяется на тренировке, а не только на манекене. Обычно корректируют натяжение бретелей и ход молнии; вы утверждаете эталон, и серия шьётся по нему во всей размерной сетке.',
      },
    ],
  },
  'r-mm': {
    intro: {
      en: 'Twenty-two panels, each mapped to a facet of an old mine cut diamond. It is the most geometrically demanding garment we make, and it is fully customizable. We manufacture custom tennis dresses to your specification from artwork, a tech pack or a brief. You can start with 50 pieces.',
      ru: 'Двадцать две панели, каждая повторяет грань бриллианта старинной огранки old mine. Это самое геометрически сложное изделие в нашем каталоге, и оно полностью кастомизируется. Мы шьём кастомные теннисные платья по вашей спецификации — по макету, техпаку или брифу. Старт — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Club colors, a tournament brief, artwork, or a tech pack. Because the panel layout is the design here, it is worth agreeing how your colors should break across facets before anything is drawn. That conversation costs nothing and saves a sampling round.',
        bodyRu:
          'Клубные цвета, турнирный бриф, макет или техпак. Поскольку здесь сама раскладка панелей и есть дизайн, лучше сразу договориться, как цвета разойдутся по граням, ещё до отрисовки. Этот разговор ничего не стоит и экономит целый цикл образцов.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 90% polyester / 10% spandex stretch knit at 160–250 GSM, the athletic fit, and the 22-panel faceted construction. Panel count is structural rather than decorative, so it is agreed once and held for the life of the program.',
        bodyRu:
          'Фиксируем эластичный трикотаж 90% полиэстер / 10% спандекс плотностью 160–250 GSM, спортивную посадку и конструкцию из 22 гранёных панелей. Число панелей здесь конструктивное, а не декоративное, поэтому оно утверждается один раз и держится всю программу.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Digital sublimation prints each of the 22 panels individually before assembly, so a graphic runs across facets and still meets exactly at the seam. That registration is the whole point of the garment, and it is what a lesser process cannot reproduce at volume.',
        bodyRu:
          'Цифровая сублимация запечатывает каждую из 22 панелей отдельно до сборки, поэтому рисунок переходит через грани и точно стыкуется по шву. Это совмещение — суть модели, которую более простой процесс не удержит в тираже.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'You approve a development dress and, critically, check facet alignment on a body in motion rather than on a hanger. Panel mapping is corrected, and production is manufactured to the approved standard.',
        bodyRu:
          'Вы утверждаете рабочий образец и обязательно проверяете совмещение граней на фигуре в движении, а не на вешалке. Раскладка панелей уточняется, и партия выпускается по утверждённому стандарту.',
      },
    ],
  },
  'r-aj': {
    intro: {
      en: "A custom American football jersey built on a contoured, female-specific block, not a men's pattern resized, which is what most of the market offers. Bring a design, a tech pack, artwork or a brief and we develop it with you. A trial run starts at 50 pieces.",
      ru: 'Кастомное джерси для американского футбола на контурной женской основе, а не уменьшенном мужском лекале, как предлагает большая часть рынка. Принесите дизайн, техпак, макет или бриф — разработаем модель вместе с вами. Пробная партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Team artwork, a sponsor sheet, numbering and name requirements, or a tech pack. Numbers and names change a layout more than most people expect, so bringing the roster early avoids a redesign after the first sample.',
        bodyRu:
          'Командный макет, список спонсоров, требования по номерам и фамилиям или техпак. Номера и фамилии меняют композицию сильнее, чем кажется, поэтому ранний список игроков избавляет от переделки после первого образца.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 88% polyester / 12% spandex double interlock at 220–260 GSM and the contoured, female-specific cut. The contrasting ribbed V-neck trim is specified as a color decision in its own right rather than defaulted to the body color.',
        bodyRu:
          'Фиксируем двойной интерлок 88% полиэстер / 12% спандекс плотностью 220–260 GSM и контурный женский крой. Контрастная рибана V-образного выреза задаётся как отдельное цветовое решение, а не повторяет цвет корпуса по умолчанию.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Two methods work together. Digital sublimation carries the full-body graphic and distressed brushstroke work; silicone printing adds raised numbers and marks with grip and depth that a flat print cannot produce, and that survive a season of contact.',
        bodyRu:
          'Здесь работают два метода вместе: цифровая сублимация отвечает за графику по всему корпусу и эффект мазков кисти, а силиконовая печать даёт объёмные номера и знаки с рельефом и сцеплением, которые выдерживают сезон контактной игры.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development jersey goes to real players. Shoulder mobility and number placement are the usual corrections; you approve a reference sample and production is manufactured to it.',
        bodyRu:
          'Рабочий образец передаётся игрокам. Чаще всего уточняют подвижность плеч и расположение номеров; вы утверждаете эталонный образец, и партия шьётся по нему.',
      },
    ],
  },
  'r-ajm': {
    intro: {
      en: "The men's counterpart to the Aggressor, on a contoured masculine block with an EVA foam pad. We manufacture custom American football jerseys to your specification: bring a design, a tech pack, artwork or a brief. Test orders start from 50 pieces.",
      ru: 'Мужская версия Aggressor на контурном мужском лекале со вставкой из пены EVA. Мы производим кастомные джерси для американского футбола по вашей спецификации: принесите дизайн, техпак, макет или бриф. Пробные заказы — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          "Team artwork, a sponsor layout, numbering, or a tech pack. If you are also running the women's Aggressor, both are developed together so the two read as one kit rather than two designs that happen to share a color.",
        bodyRu:
          'Командный макет, схема спонсоров, нумерация или техпак. Если параллельно запускаете женскую версию Aggressor, мы разрабатываем обе модели вместе, чтобы они читались как единая форма, а не два разных дизайна в одном цвете.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 95% polyester / 5% spandex double mesh interlock at 220–260 GSM, the contoured masculine cut, and EVA foam pad placement and density for your level of contact. Pad specification is agreed per program, not carried over by default.',
        bodyRu:
          'Фиксируем двойной сетчатый интерлок 95% полиэстер / 5% спандекс 220–260 GSM, контурный мужской крой, а также расположение и плотность вставок EVA под ваш уровень контакта. Параметры защиты согласуются под каждый проект отдельно.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Silicone printing gives raised numbers and marks with real depth and grip, and it outlasts a flat transfer under contact. The contrasting ribbed V-neck trim is a second, separate color decision that most suppliers will not offer you.',
        bodyRu:
          'Силиконовая печать создаёт объёмные номера и знаки с реальной глубиной и сцеплением — при контакте она служит дольше плоского трансфера. Контрастная рибана V-выреза — отдельное цветовое решение, которое предлагают далеко не все производители.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development jersey is tested in contact, not merely fitted. Pad position and number durability are the usual corrections; you approve a reference sample and production follows it.',
        bodyRu:
          'Рабочий образец проверяется в контактной работе, а не только на примерке. Обычно уточняют положение вставок и стойкость номеров; вы утверждаете эталон, и партия идёт в производство.',
      },
    ],
  },
  'r-css': {
    intro: {
      en: 'A custom soccer jersey in a 50/50 cotton-poly balance, with the weight and hand of a classic shirt and modern print. We manufacture soccer kit to your specification for clubs and brands; bring a crest, a heritage shirt, artwork or a tech pack. A first order can start at 50 pieces.',
      ru: 'Кастомное футбольное джерси из смесового полотна 50/50 хлопок и полиэстер: вес и ощущение классической футболки в паре с современной печатью. Мы шьём футбольную форму для клубов и брендов — принесите герб, архивную футболку, макет или техпак. Первый заказ — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A club crest, colors, sponsor requirements, a heritage shirt you want referenced, or a tech pack. Retro programs usually begin with a photograph, and that is enough for us to work from.',
        bodyRu:
          'Клубный герб, цвета, требования спонсоров, архивная футболка-ориентир или техпак. Ретро-программы обычно начинаются с фотографии — этого уже достаточно, чтобы начать работу.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 50% polyester / 50% cotton balance fabric at 160–220 GSM, the boxy fit, the fold-over polo collar, and the diagonal chest and shoulder panel construction that carries the pattern. Fabric blend is specified and held. It is the first thing substituted by suppliers competing on price alone.',
        bodyRu:
          'Фиксируем смесовое полотно 50% полиэстер / 50% хлопок плотностью 160–220 GSM, свободный прямой крой, отложной воротник-поло и диагональные панели на груди и плечах. Состав ткани фиксируется и не меняется — именно его первым подменяют поставщики, конкурирующие только ценой.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Digital sublimation prints the tonal geometric pattern, crest, sponsor and numbering into the fabric, so the shirt keeps a soft cotton-blend hand rather than a plastic panel across the chest. Names and numbers are part of the print, not applied afterwards.',
        bodyRu:
          'Цифровая сублимация переносит геометрический узор тон в тон, герб, спонсоров и номера прямо в волокно, сохраняя мягкость смесового хлопка без плотной плёнки на груди. Фамилии и номера входят в печать, а не клеятся поверх.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'You approve a development shirt; collar shape and pattern scale are settled on a body rather than on screen, and production is manufactured to the approved standard across your full size run.',
        bodyRu:
          'Вы утверждаете рабочий образец: форму воротника и масштаб узора уточняем на фигуре, а не на экране, после чего вся размерная сетка отшивается по утверждённому стандарту.',
      },
    ],
  },
  'r-asb': {
    intro: {
      en: 'High-support compression in a breathable spacer knit. We work as an OEM sports bra manufacturer for activewear brands: bring a design, a tech pack, artwork, or your size range and a support requirement. A first production test can be as small as 50 pieces.',
      ru: 'Компрессия с высокой поддержкой из дышащего трикотажа спейсер. Мы работаем как OEM-производитель спортивных бюстгальтеров для брендов спортивной одежды: принесите дизайн, техпак, макет или размерную сетку с требованиями по поддержке. Первая пробная партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A brand moodboard, your size range, a tech pack, or a bra you want bettered. Support requirement comes from the activity and the size range together, so we need both before pattern work. A bra graded from one sample size is the commonest failure in this category.',
        bodyRu:
          'Мудборд бренда, размерная сетка, техпак или модель, которую хотите улучшить. Уровень поддержки зависит и от нагрузки, и от размерного ряда, поэтому оба параметра нужны до построения лекал: слепая градация от одного размера — самая частая ошибка в этой категории.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 95% nylon / 5% spandex spacer knit at 200–240 GSM, the high-support compression level, the moisture-wicking specification, and the strappy back. It is structural here, not decorative, and is graded rather than repeated across sizes.',
        bodyRu:
          'Фиксируем трикотаж спейсер 95% нейлон / 5% спандекс 200–240 GSM, уровень высокой компрессионной поддержки, отвод влаги и спинку на бретелях. Здесь она несёт конструктивную нагрузку, а не декоративную, и градируется под каждый размер.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Screen printing sits cleanly on a thick spacer knit without filling the loft that provides the breathability, which is why it is used here in place of a heavier transfer. Placement avoids the compression band entirely.',
        bodyRu:
          'Шелкография ровно ложится на плотный трикотаж спейсер, не забивая воздушную прослойку, которая отвечает за вентиляцию, поэтому она предпочтительнее тяжёлого трансфера. Зона нанесения полностью обходит компрессионный пояс.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development bra is tested for bounce across your size range, not only on a sample size. Strap and band tension are the usual corrections; you approve a reference sample and production is manufactured to it.',
        bodyRu:
          'Рабочий образец проверяется на фиксацию по всему размерному ряду, а не на одном базовом размере. Чаще всего корректируют натяжение бретелей и пояса; после утверждения эталона партия идёт в производство.',
      },
    ],
  },
  'r-cch': {
    intro: {
      en: 'A cropped hoodie lives or dies on where the hem sits and how the hood holds its shape once it is worn in. We work as a custom cropped hoodie manufacturer for lifestyle and studio brands: send a tech pack, a reference piece or a mood board and we develop it into a production-ready garment. A first test order can be as few as 50 pieces.',
      ru: 'Укороченное худи держится на двух вещах: где сидит нижний край и как капюшон сохраняет форму после носки. Мы шьём кастомные укороченные худи для лайфстайл- и студийных брендов: пришлите техпак, референсную вещь или мудборд, и мы доведём модель до серии. Первая пробная партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A sketch, a hoodie you want bettered, or a description of where it will be worn: yoga studio, recovery, street. Crop length and hood volume are the two decisions that define this garment, and a photograph of the look you want settles both faster than a spec sheet.',
        bodyRu:
          'Эскиз, худи, которое хотите улучшить, или сценарий носки: йога-студия, восстановление, город. Длина укорочения и объём капюшона определяют всю модель, и фотография нужного силуэта решает оба вопроса быстрее таблицы промеров.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the soft-touch tech fleece at 340–380 GSM in a 98% recycled polyester / 2% spandex blend, the relaxed flow fit, the structured raglan paneling, and the ribbed hemline that holds the crop where you want it. Wide bell sleeves and the oversized hood are specified to your proportions, not to one house block.',
        bodyRu:
          'Фиксируем мягкий тек-флис 340–380 GSM состава 98% переработанный полиэстер / 2% спандекс, свободную посадку, структурные реглан-панели и пояс из рибаны, который удерживает нужную длину. Широкие рукава-колокол и объёмный капюшон задаются под ваши пропорции, а не по одному типовому лекалу.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'The body takes a high-density screen print, so a chest logo sits raised and solid rather than sinking into the fleece pile. Placement is set against the raglan seams before printing, so a mark never breaks across a panel join.',
        bodyRu:
          'Корпус принимает плотную шелкографию: логотип на груди остаётся объёмным и чётким, не проваливаясь в ворс флиса. Расположение выверяется по швам реглана до печати, чтобы знак не пересекал стык панелей.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development hoodie is worn and washed, not just measured. Crop length and hood weight are the usual corrections; you approve a reference sample and production is manufactured to that approved standard.',
        bodyRu:
          'Рабочий образец носят и стирают, а не просто измеряют линейкой. Чаще всего уточняют длину укорочения и вес капюшона; вы утверждаете эталон, и серия шьётся строго по нему.',
      },
    ],
  },
  'r-gtd': {
    intro: {
      en: 'A tennis dress has to hold a serve and a hem at the same time. We manufacture tennis and court uniforms to your specification. As a custom tennis uniform manufacturer we take a club design, a sponsor sheet or a written brief and develop it into a production-ready garment with you. Test orders start at 50 pieces.',
      ru: 'Теннисное платье должно одновременно выдерживать подачу и держать линию подола. Мы производим теннисную и кортовую форму по вашей спецификации: берём клубный дизайн, список спонсоров или письменный бриф и вместе доводим изделие до серии. Пробные заказы — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A club colorway, a squad list, a dress you want matched, or simply the level your players compete at. Skirt length and coverage under the skirt are the questions that come up first, and they are easier answered in conversation than on a drawing.',
        bodyRu:
          'Клубная расцветка, состав команды, платье-ориентир или просто уровень турниров, на которых играют спортсменки. Длина юбки и закрытость под ней возникают первыми — и проще всего решить их в разговоре, а не на чертеже.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the stretch knit at 180–220 GSM in an 85% recycled polyester / 15% spandex blend, the engineered seam placement that keeps stitching off the shoulder and underarm, and the flex jersey panels that carry the movement. Once agreed, that specification is the standard every unit is measured against.',
        bodyRu:
          'Фиксируем стрейч-трикотаж 180–220 GSM состава 85% переработанный полиэстер / 15% спандекс, инженерное расположение швов вдали от плеча и подмышки и эластичные панели, работающие в движении. После согласования эта спецификация становится стандартом для каждой единицы.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Digital sublimation puts color into the fiber rather than onto it, so an all-over pattern crosses the bodice and the skirt without a join and will not crack at the waist seam. Artwork is mapped to pattern pieces before printing, so a sponsor mark never lands on a curve.',
        bodyRu:
          'Цифровая сублимация вводит цвет в волокно, поэтому сплошной узор переходит с лифа на юбку без разрыва и не трескается по линии талии. Макет раскладывается по деталям кроя до печати, чтобы логотип спонсора не попадал на изгиб.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development dress is played in. Skirt length and strap position are the usual corrections; both are fixed against your feedback, you approve a reference sample, and production follows it.',
        bodyRu:
          'Рабочий образец проверяется в игре. Чаще всего уточняют длину юбки и посадку бретелей; оба момента правим по вашим замечаниям, вы утверждаете эталон, и серия идёт в пошив.',
      },
    ],
  },
  'r-au': {
    intro: {
      en: 'A football uniform is two garments that have to survive the same contact. We work as a custom American football uniform manufacturer for clubs and programs: bring a team sheet, a numbering font, sponsor artwork or a uniform you want matched, and we develop the jersey and the padded trouser together. A first test order can start at 50 pieces.',
      ru: 'Форма для американского футбола — это два изделия, которые должны выдерживать один и тот же контакт. Мы шьём кастомную форму для клубов и команд: принесите состав, шрифт номеров, макеты спонсоров или эталонный комплект — разработаем джерси и брюки с защитой вместе. Первый пробный заказ — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          "A roster with numbers and names, a helmet color to build around, or a program's existing identity. You do not need finished artwork. Most uniform programs begin with a color and a number font, and the panel layout is built around them.",
        bodyRu:
          'Список игроков с номерами и фамилиями, цвет шлема, от которого нужно оттолкнуться, или действующая айдентика клуба. Готовый макет не обязателен: большинство программ начинается с цвета и шрифта номеров, а раскладка панелей строится вокруг них.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the double mesh interlock at 220–260 GSM in a 95% polyester / 5% spandex blend, the contoured masculine-specific cut, the contrasting ribbed V-neck trim, and the EVA foam pad placement at hip, thigh and knee in the pants. Pad position is set to the positions your players actually play.',
        bodyRu:
          'Фиксируем двойной сетчатый интерлок 220–260 GSM состава 95% полиэстер / 5% спандекс, контурный мужской крой, контрастную рибану V-выреза и расположение вставок EVA на бёдрах и коленях в брюках. Позиции защиты задаются под игровые амплуа вашей команды.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Silicone printing holds a hard edge through contact, which is why numbers and player names are printed this way rather than transferred. Numbering, name panel and sponsor marks are laid out against the chevron yoke before printing so nothing breaks across a seam.',
        bodyRu:
          'Силиконовая печать держит чёткий край в контактной игре, поэтому номера и фамилии печатаются именно ей, а не термотрансфером. Номера, панель фамилии и спонсорские знаки выверяются относительно кокетки-шеврона, чтобы ничего не резалось швом.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development set is worn in contact, not inspected on a table. Pad position and number legibility at distance are the two things that usually change; both are corrected, you approve a reference set, and production is manufactured to it.',
        bodyRu:
          'Рабочий комплект проверяется в контакте, а не на столе. Чаще всего корректируют положение вставок и читаемость номеров с дистанции; после правок вы утверждаете эталонный комплект, и партия идёт в производство.',
      },
    ],
  },
  'r-ect': {
    intro: {
      en: "A training set is judged on whether the two halves still match after twenty washes. As a private label women's activewear manufacturer we develop the crop top and the shorts as one program. Send a tech pack, a sample or a description of the training and we take it to a production-ready garment. Test orders can be as small as 50 pieces.",
      ru: 'Тренировочный комплект проверяется тем, совпадают ли обе его части после двадцати стирок. Как private-label-производитель женской спортивной одежды мы разрабатываем укороченный топ и шорты единой программой. Пришлите техпак, образец или описание тренировок — доведём модель до серии. Пробные партии — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A color story, a set you want bettered, or the kind of session it is for: studio, lifting, running. Sleeve length and rise on the shorts are the decisions that shape the set, and your training description usually answers both.',
        bodyRu:
          'Цветовая история, комплект, который хотите улучшить, или формат занятий: студия, силовые, бег. Длина рукава и посадка шорт задают весь комплект, и описание тренировок обычно сразу отвечает на оба вопроса.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the single jersey knit at 140–190 GSM in a 90% polyester / 10% spandex blend, the cropped cut, the thumb holes that keep the sleeves down through a full session, and the high-waist rise on the matching shorts. Both pieces are specified together so the fabric and the color match across them.',
        bodyRu:
          'Фиксируем кулирную гладь 140–190 GSM состава 90% полиэстер / 10% спандекс, укороченный крой, отверстия для больших пальцев, удерживающие рукава всю тренировку, и высокую посадку шорт. Обе вещи специфицируются вместе, чтобы ткань и оттенок совпадали.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          "Screen printing sits cleanly on a fine single jersey without stiffening it, which is why it is used here rather than a heavier transfer. The printed logo band that finishes the top's hem and the shorts' waist is set out as one layout across both pieces.",
        bodyRu:
          'Шелкография ровно ложится на тонкую кулирную гладь, не делая её жёсткой, поэтому используется вместо плотного трансфера. Печатная лента с логотипом по низу топа и поясу шорт верстается как единая раскладка для обеих вещей.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development set is trained in and washed. Crop length and waistband tension are the usual corrections; you approve a reference set and production is manufactured to that approved standard.',
        bodyRu:
          'Рабочий комплект тестируется на тренировке и после стирки. Чаще всего уточняют длину укорочения и натяжение пояса; вы утверждаете эталон, и серия шьётся строго по нему.',
      },
    ],
  },
  'r-et': {
    intro: {
      en: 'A tracksuit is worn on the way to training and on the way home, so it is judged as often off the field as on it. We work as a custom tracksuit manufacturer for teams and brands: bring a team identity, a sample or a sketch and we develop the hood and the pant as one set. A first test order can be as few as 50 pieces.',
      ru: 'Спортивный костюм носят по дороге на тренировку и обратно, поэтому вне поля на него смотрят не реже, чем на нём. Мы шьём кастомные спортивные костюмы для команд и брендов: принесите айдентику, образец или эскиз — разработаем худи и брюки как единый комплект. Первая пробная партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A team color, a travel kit you want matched, or simply how it will be used: warm-ups, team travel, or everyday wear. Whether the top is a hood or a collar is the first decision, and it changes the pattern more than any other choice here.',
        bodyRu:
          'Командный цвет, дорожный комплект-ориентир или сценарий носки: разминка, выезды, повседневная одежда. Капюшон или воротник у верха — первое решение, и оно меняет лекало сильнее любого другого выбора.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 100% organic cotton fleece at 280–350 GSM, the tapered pant silhouette, the pullover hood with drawcord, the contrast raglan sleeves, and the ribbed cuffs and elastic waist that hold the shape after washing. Once agreed, that specification is what every unit is measured against.',
        bodyRu:
          'Фиксируем 100% органический хлопковый флис 280–350 GSM, зауженный силуэт брюк, худи-пуловер со шнурком, контрастные рукава-реглан, а также манжеты из рибаны и эластичный пояс, держащие форму после стирки. После согласования по этой спецификации проверяется каждое изделие.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'The chest takes a screen print, which is what allows an oversized tonal logo to read as texture rather than as a patch stuck on the front. Placement is set against the raglan seams so a large mark never breaks across the shoulder join.',
        bodyRu:
          'На грудь наносится шелкография — благодаря ей крупный логотип тон в тон читается как фактура, а не как наклеенная заплата. Расположение выверяется по швам реглана, чтобы большой знак не резал плечевой стык.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development set is worn and washed, because cotton fleece moves on the first wash and that is exactly what a reference sample has to account for. Sleeve length and cuff tension are the usual corrections; you approve a reference set and production follows it.',
        bodyRu:
          'Рабочий комплект носят и стирают, потому что хлопковый флис даёт усадку при первой стирке — именно это и должен учесть эталонный образец. Чаще всего уточняют длину рукава и натяжение манжет; вы утверждаете эталон, и партия идёт в пошив.',
      },
    ],
  },
  'r-srs': {
    intro: {
      en: 'A six-panel soccer tee in a 100% recycled polyester jersey interlock, cut for a squad that trains in it as often as it plays in it. We make custom soccer shirts to your specification, from a crest and two team colors or from a full tech pack. An opening order can be 50 pieces.',
      ru: 'Шестипанельная футбольная футболка из интерлока (100% переработанный полиэстер), скроенная для команды, которая тренируется в ней так же часто, как играет. Мы шьём кастомные футбольные футболки по вашей спецификации — от герба и двух клубных цветов до полного техпака. Стартовая партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          "Club colors, a crest, a sponsor list or last season's shirt. The six panels are the canvas, so it helps to decide early which colors sit on the body and which on the arm gussets.",
        bodyRu:
          'Клубные цвета, герб, список спонсоров или футболка прошлого сезона. Шесть панелей — это ваш холст, поэтому стоит сразу решить, какие цвета пойдут на корпус, а какие на ластовицы рукавов.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 100% recycled polyester interlock at 140–180 GSM, the six-panel construction with matching side panels and arm gussets, the self-fabric sleeve piping, and the folded sleeve and waist hems. That becomes the reference every shirt is checked against.',
        bodyRu:
          'Фиксируем интерлок 140–180 GSM (100% переработанный полиэстер), шестипанельную конструкцию с парными боковыми вставками и ластовицами, кант по рукавам из основной ткани и подогнутые края рукавов и низа. По этому эталону проверяется каждая футболка.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Crest, numbers and sponsor marks are placed against the panel lines so a logo never straddles a seam. The decoration method is agreed at specification, matched to the jersey rather than chosen afterwards.',
        bodyRu:
          'Герб, номера и спонсорские знаки размещаются по линиям панелей, чтобы логотип не попадал на шов. Способ нанесения согласуется на этапе спецификации под конкретный трикотаж, а не подбирается задним числом.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development shirt is worn in a training session. Sleeve piping and hem length are the usual adjustments; you approve a reference sample and production is made to it.',
        bodyRu:
          'Рабочий образец проверяется на тренировке. Чаще всего уточняют кант на рукавах и длину низа; вы утверждаете эталон, и серия шьётся по нему.',
      },
    ],
  },
  'r-snp': {
    intro: {
      en: 'A scuba suit in laminated high-stretch neoprene, 88% polychloroprene and 12% nylon, engineered for a low-bulk anatomical fit. We produce custom scuba and dive suits for clubs, schools and brands, developed from your brief. A first run can start at 50 pieces.',
      ru: 'Гидрокостюм из ламинированного высокоэластичного неопрена (88% полихлоропрен, 12% нейлон), спроектированный под компактную анатомическую посадку. Мы производим кастомные гидрокостюмы для клубов, школ и брендов по вашему брифу. Первая партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'How the suit will be used (training, instruction or recreation) and any colors or marks you need. Water temperature and use decide more of this garment than its looks do, so that comes first.',
        bodyRu:
          'Сценарий использования (тренировки, обучение или рекреационный дайвинг) и нужные цвета или знаки. Температура воды и условия эксплуатации определяют конструкцию сильнее внешнего вида, поэтому начинаем именно с них.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the laminated neoprene at 3 mm (about 700 g/m²), the ergonomic neckline, the anatomically engineered panels, the reinforced chest and shoulder zones, and the flatlock and bonded seams. Seam type is agreed once and held for every suit.',
        bodyRu:
          'Фиксируем ламинированный неопрен 3 мм (около 700 г/м²), эргономичный вырез горловины, анатомические панели, усиленные зоны груди и плеч, а также плоские и клеевые швы. Тип швов согласуется один раз и выдерживается в каждом костюме.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'The tonal geometric design is part of the panel layout, and your marks are placed where the neoprene stretches least, so they keep their shape on a body. The decoration method is agreed at specification.',
        bodyRu:
          'Геометрический узор тон в тон заложен в саму раскладку панелей, а ваши логотипы ставятся там, где неопрен тянется меньше всего, чтобы они не деформировались на теле. Способ нанесения фиксируется в спецификации.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development suit is tried in the water, not only on a stand, because fit at the neckline and shoulders only shows in use. You approve a reference suit and production follows it.',
        bodyRu:
          'Рабочий образец пробуют в воде, а не только на манекене: посадка горловины и плеч раскрывается только в деле. Вы утверждаете эталонный костюм, и партия идёт в производство.',
      },
    ],
  },
  'r-pps': {
    intro: {
      en: "A men's sherpa jacket in a high-loft thermal fleece with a bonded mesh lining and ripstop overlays, made for outdoor work, commuting and layering. We manufacture custom fleece jackets for brands and teams, from a sketch, a sample or a tech pack. You can begin with 50 pieces.",
      ru: 'Мужская куртка-шерпа из объёмного термофлиса с приклеенной сетчатой подкладкой и накладками из рипстопа — для работы на улице, поездок по городу и многослойных образов. Мы шьём кастомные флисовые куртки для брендов и команд по эскизу, образцу или техпаку. Начать можно с 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          "A reference jacket, a color story or a sketch. Decide early where the ripstop overlays go, because they carry both the durability and most of the jacket's visual structure.",
        bodyRu:
          'Референсная куртка, цветовая история или эскиз. Лучше сразу решить, где пойдут накладки из рипстопа — именно они дают износостойкость и задают основную визуальную структуру куртки.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 80% cotton / 20% polyester sherpa at 320–440 GSM, the bonded mesh lining, the ripstop overlays, the zippered chest pocket, the elastic cuffs and hem, and the relaxed athletic fit.',
        bodyRu:
          'Фиксируем шерпу 80% хлопок / 20% полиэстер плотностью 320–440 GSM, приклеенную сетчатую подкладку, накладки из рипстопа, нагрудный карман на молнии, эластичные манжеты и низ, а также свободную спортивную посадку.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'High-loft pile does not take every method equally, so branding usually goes on the smooth ripstop overlays or the chest-pocket area. The method is agreed at specification.',
        bodyRu:
          'Высокий ворс подходит не для любого нанесения, поэтому брендинг обычно размещается на гладких накладках из рипстопа или в зоне нагрудного кармана. Метод согласуется на этапе спецификации.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development jacket is checked for sleeve articulation and hem grip, then worn. Double-needle stitching is inspected at the stress points before you approve the reference sample.',
        bodyRu:
          'Рабочий образец проверяется на подвижность рукавов и фиксацию низа, затем тестируется в носке. Двойная строчка контролируется в нагруженных точках до утверждения эталона.',
      },
    ],
  },
  'r-prs': {
    intro: {
      en: 'A quarter-zip running shirt in 100% recycled polyester, mixing mesh and piqué knit panels so the wearer can open it up as the pace rises. We make custom running shirts for clubs, events and brands, to your design. Test orders start as low as 50 pieces.',
      ru: 'Беговая футболка с короткой молнией из 100% переработанного полиэстера, сочетающая сетчатые панели и трикотаж пике, чтобы расстегнуть ворот, когда темп растёт. Мы шьём кастомные беговые футболки для клубов, забегов и брендов по вашему дизайну. Пробные партии — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A club identity, an event, or a shirt you already run in. Say how it will be worn (racing, training or everyday), because that sets where the mesh goes.',
        bodyRu:
          'Клубная айдентика, забег или футболка, в которой вы уже бегаете. Укажите сценарий (старты, тренировки или повседневная носка) — от этого зависит, где расположатся сетчатые зоны.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 100% recycled polyester at 180–220 GSM, the mesh and piqué knit panels, the quarter-zip with its metal zip, and the side pocket. Recycled content is part of the specification, not a substitute found later.',
        bodyRu:
          'Фиксируем 100% переработанный полиэстер 180–220 GSM, панели из сетки и трикотажа пике, короткую металлическую молнию и боковой карман. Переработанное сырьё заложено в спецификацию, а не подбирается позже.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Logos and event marks go on the piqué panels, which hold a mark more cleanly than open mesh. The decoration method is agreed at specification.',
        bodyRu:
          'Логотипы и символика забега размещаются на панелях пике — они держат печать чище, чем открытая сетка. Метод нанесения согласуется в спецификации.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development shirt is run in. Zip length and pocket placement are the usual corrections; you approve the reference sample and production matches it.',
        bodyRu:
          'В рабочем образце выходят на пробежку. Чаще всего уточняют длину молнии и положение кармана; вы утверждаете эталон, и серия шьётся точно по нему.',
      },
    ],
  },
  'r-hfj': {
    intro: {
      en: "A men's full-sleeve training jersey that goes from the gym to the street, with power knit and waffle knit panels for drape and hand-feel. We produce custom training jerseys for brands and teams from your artwork or tech pack. The minimum for a first order is 50 pieces.",
      ru: 'Мужское тренировочное джерси с длинным рукавом, которое переходит из зала на улицу, с панелями из пауэр-трикотажа и вафельного трикотажа для драпировки и фактуры. Мы производим кастомные тренировочные джерси для брендов и команд по вашему макету или техпаку. Минимум для первого заказа — 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Artwork, a brand palette or a jersey you like the cut of. Decide which panels carry color and which carry texture, because the two knits read differently in the same shade.',
        bodyRu:
          'Макет, палитра бренда или джерси с кроем, который вам нравится. Определите, какие панели несут цвет, а какие — фактуру: два вида трикотажа по-разному выглядят даже в одном оттенке.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 95% polyester / 5% spandex stretch at 160–210 GSM, the power knit and waffle knit panels, the upper stitch detailing, and the sleek athletic cut.',
        bodyRu:
          'Фиксируем стрейч 95% полиэстер / 5% спандекс плотностью 160–210 GSM, панели из пауэр-трикотажа и вафельного трикотажа, отстрочку верхней зоны и спортивный приталенный крой.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'A DTF print carries the logo cleanly across the smooth panels without stiffening the stretch. Placement is set so the mark sits flat on the chest rather than across the waffle knit.',
        bodyRu:
          'DTF-печать чётко переносит логотип на гладкие панели, не сковывая эластичность. Расположение задаётся так, чтобы знак ровно лежал на груди, не заходя на вафельный рельеф.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development jersey is worn through a session and washed. Sleeve length and print hand-feel are checked before you approve the reference sample for production.',
        bodyRu:
          'Рабочий образец проходит тренировку и стирку. Перед утверждением эталона для серии проверяются длина рукава и тактильность печати.',
      },
    ],
  },
  'r-vcj': {
    intro: {
      en: "A men's tech jacket in a high-density bonded softshell with a DWR weather-resistant finish and an adjustable scuba hood. We manufacture custom softshell jackets for warm-ups, teams and brands, from a sketch or a tech pack. Production can start from 50 pieces.",
      ru: 'Мужская тек-куртка из плотного клеевого софтшелла с защитной DWR-пропиткой и регулируемым капюшоном-скуба. Мы шьём кастомные софтшелл-куртки для разминок, команд и брендов по эскизу или техпаку. Запуск производства — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'How and where it will be worn (warm-ups, commuting or outdoor use) and your colors. The hood system and cuffs matter more than anything else here, so they are discussed first.',
        bodyRu:
          'Где и как куртку будут носить (разминка, дорога по городу или улица) и ваши цвета. Система капюшона и манжеты здесь важнее всего остального, поэтому начинаем именно с них.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 100% polyester softshell at 220–260 GSM with its DWR finish, the adjustable scuba hood, the tactical chest zippers, the dual-layer storm cuffs, the thermal regulation lining and the 3D engineered paneling.',
        bodyRu:
          'Фиксируем 100% полиэстеровый софтшелл 220–260 GSM с DWR-пропиткой, регулируемый капюшон-скуба, нагрудные молнии, двойные штормовые манжеты, терморегулирующую подкладку и объёмный 3D-крой панелей.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Marks are placed so they do not interrupt the chest zippers or the panel seams. The decoration method is agreed at specification against the DWR finish.',
        bodyRu:
          'Знаки размещаются так, чтобы не пересекать нагрудные молнии и швы панелей. Способ нанесения согласуется в спецификации с учётом DWR-покрытия.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development jacket is checked for hood adjustment, cuff seal and bar-tack strength, then worn. You approve the reference jacket and production follows it.',
        bodyRu:
          'На рабочем образце проверяют регулировку капюшона, прилегание манжет и прочность закрепок, затем тестируют в носке. Вы утверждаете эталонную куртку, и партия идёт в пошив.',
      },
    ],
  },
  'r-xmt': {
    intro: {
      en: "A men's hybrid training vest in a lightweight quick-dry fabric with breathable mesh panels, built for gym, running, CrossFit and cycling. We make custom training vests for teams and brands from your artwork or brief. A trial batch can be 50 pieces.",
      ru: 'Мужская гибридная тренировочная майка из лёгкой быстросохнущей ткани с дышащими сетчатыми панелями — для зала, бега, кроссфита и велоспорта. Мы шьём кастомные тренировочные майки для команд и брендов по вашему макету или брифу. Пробная партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Team artwork, a palette or a single logo. Because the whole vest is printed, the design can run edge to edge. Tell us where the mesh panels should sit so the graphic works with them.',
        bodyRu:
          'Командный макет, палитра или один логотип. Поскольку майка запечатывается полностью, дизайн может идти от края до края — подскажите, где разместить сетчатые панели, чтобы графика работала с ними в паре.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 90% polyester / 10% spandex at 180–220 GSM, the breathable mesh panels, the sleeveless ergonomic construction, the flatlock stitching and the flexible compression fit.',
        bodyRu:
          'Фиксируем 90% полиэстер / 10% спандекс плотностью 180–220 GSM, дышащие сетчатые панели, эргономичный крой без рукавов, плоские швы и гибкую компрессионную посадку.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'A full sublimation print carries color and graphics into the fabric itself, across every panel, so nothing cracks or peels at the armholes.',
        bodyRu:
          'Сплошная сублимация переносит цвет и графику прямо в волокно по всем панелям, поэтому ничего не трескается и не облезает в зоне пройм.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development vest is trained in and washed. Armhole depth and print alignment at the side seams are the usual checks before you approve the reference sample.',
        bodyRu:
          'Рабочий образец проходит тренировку и стирку. До утверждения эталона обычно проверяют глубину проймы и стыковку печати по боковым швам.',
      },
    ],
  },
  'r-ttp': {
    intro: {
      en: 'A tennis dress inspired by the tiger tail butterfly, made in a recycled interlock knit with digital sublimation across the body. We manufacture custom tennis dresses for clubs, academies and brands, developed from your design. An order can start at 50 pieces.',
      ru: 'Теннисное платье, вдохновлённое бабочкой «тигровый хвост», из переработанного интерлока с цифровой сублимацией по всему корпусу. Мы производим кастомные теннисные платья для клубов, академий и брендов по вашему дизайну. Заказ — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Club colors, a pattern idea, or this dress as it is. The butterfly-wing graphic can carry your own colors, so it helps to share them before anything is redrawn.',
        bodyRu:
          'Клубные цвета, идея узора или это платье в исходном виде. Графика крыла бабочки легко адаптируется под вашу палитру, поэтому лучше прислать цвета до перерисовки.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 100% recycled polyester interlock at 170–240 GSM and the dress construction, so every unit matches the approved reference.',
        bodyRu:
          'Фиксируем 100% переработанный полиэстеровый интерлок 170–240 GSM и конструкцию платья, чтобы каждое изделие соответствовало утверждённому эталону.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Digital sublimation puts the full graphic into the fabric before cutting, so the pattern stays clear through stretch and wash. Your marks are placed within that graphic.',
        bodyRu:
          'Цифровая сублимация переносит всю графику в ткань до раскроя, поэтому рисунок остаётся чётким при растяжении и стирках. Ваши логотипы встраиваются прямо в эту композицию.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development dress is played in, because movement on court is where fit shows. You approve a reference dress and production is made to it.',
        bodyRu:
          'В рабочем образце выходят на корт, потому что реальная посадка проявляется только в движении. Вы утверждаете эталонное платье, и серия шьётся по нему.',
      },
    ],
  },
  'r-mrp': {
    intro: {
      en: 'A tennis and pickleball court shirt whose upper pattern follows the giant oceanic manta ray, made in a recycled polyester single jersey. We produce custom court shirts for clubs, leagues and brands from your artwork. You can start with a 50-piece order.',
      ru: 'Футболка для тенниса и пиклбола, верхний узор которой повторяет гигантского океанического ската-манту, из кулирной глади на основе переработанного полиэстера. Мы производим кастомные кортовые футболки для клубов, лиг и брендов по вашему макету. Старт — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Club colors, league marks, or this design recolored. Tell us whether it is for tennis, pickleball or both. It changes nothing in the cut, but it changes where teams want their marks.',
        bodyRu:
          'Клубные цвета, символика лиги или этот дизайн в вашей палитре. Скажите, для тенниса, пиклбола или обоих видов спорта — крой не меняется, но меняется привычное расположение логотипов.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 100% recycled polyester single jersey at 170–240 GSM and the upper panel and sleeve layout that carries the manta ray pattern.',
        bodyRu:
          'Фиксируем 100% переработанный полиэстер (кулирная гладь) 170–240 GSM и раскладку верхних панелей и рукавов, несущую узор манты.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Screen printing lays down the manta ray graphic and your marks in solid, opaque color. Each color is its own screen, so the palette is agreed before sampling.',
        bodyRu:
          'Шелкография наносит графику манты и ваши логотипы плотным укрывистым цветом. На каждый цвет готовится отдельная матрица, поэтому палитру согласуем до пошива образца.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development shirt is played in and washed. Print registration on the upper pattern is checked before you approve the reference sample.',
        bodyRu:
          'Рабочий образец проверяется в игре и после стирки. До утверждения эталона контролируем совмещение печати на верхнем узоре.',
      },
    ],
  },
  'r-taz': {
    intro: {
      en: "A men's half-zip polo in a tech-piqué power knit with a blade collar and a semi-auto lock zipper placket, for golf, team travel and the office. We make custom polos for teams, clubs and brands to your specification. The first order can be as small as 50 pieces.",
      ru: 'Мужское поло на полумолнии из пауэр-трикотажа тек-пике с воротником-стойкой и планкой на молнии с полуавтоматическим фиксатором — для гольфа, командных поездок и офиса. Мы шьём кастомные поло для команд, клубов и брендов по вашей спецификации. Первый заказ — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Club colors, a crest, or a polo you want matched. Say where it will be worn (course, travel or office), because that decides how loud the branding should be.',
        bodyRu:
          'Клубные цвета, герб или поло-ориентир. Подскажите, где его будут носить (гольф-поле, поездки или офис) — от этого зависит, насколько сдержанным должен быть брендинг.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 90% nylon / 10% spandex tech-piqué at 140–180 GSM, the blade collar, the semi-auto lock zipper placket, the split hem and the reinforced shoulder seams, in an athletic tapered fit.',
        bodyRu:
          'Фиксируем тек-пике 90% нейлон / 10% спандекс 140–180 GSM, воротник-стойку, планку на молнии с полуавтоматическим фиксатором, боковые разрезы по низу и усиленные плечевые швы в спортивной приталенной посадке.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'This polo is made ready for custom sublimation or embroidery: sublimation for an all-over or tonal design, embroidery for a crest that should look stitched rather than printed.',
        bodyRu:
          'Поло готово к кастомной сублимации или вышивке: сублимация — для сплошного или тонального рисунка, вышивка — для герба, который должен выглядеть вышитым, а не напечатанным.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development polo is worn and washed. Collar shape and placket length are the usual checks before you approve the reference sample.',
        bodyRu:
          'Рабочий образец носят и стирают. До утверждения эталона обычно проверяют форму воротника и длину планки.',
      },
    ],
  },
  'r-kmj': {
    intro: {
      en: "A men's technical jacket in a hydro-repellent softshell with a structural scuba hood and integrated visor. We manufacture custom technical jackets for brands and teams, developed from your brief or tech pack. A first production run can be 50 pieces.",
      ru: 'Мужская технологичная куртка из водоотталкивающего софтшелла со структурным капюшоном-скуба и встроенным козырьком. Мы производим кастомные технологичные куртки для брендов и команд по вашему брифу или техпаку. Первая партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Your colors and how the jacket will be used: training, commuting or weather protection. The bold wave graphic can carry your palette, so share it early.',
        bodyRu:
          'Ваши цвета и сценарий носки: тренировки, поездки по городу или защита от непогоды. Выразительная волновая графика может нести вашу палитру, поэтому пришлите цвета заранее.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 82% recycled polyester / 18% spandex softshell at 250 GSM, the scuba hood with visor, the core ventilation system, the waterproof zippers, the adjustable cuffs, the shock-cord hem and the reinforced bonded seams.',
        bodyRu:
          'Фиксируем софтшелл 82% переработанный полиэстер / 18% спандекс 250 GSM, капюшон-скуба с козырьком, систему вентиляции корпуса, водонепроницаемые молнии, регулируемые манжеты, утяжку по низу и усиленные клеевые швы.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Marks are placed clear of the ventilation openings and the bonded seams. The decoration method is agreed at specification against the hydro-repellent face.',
        bodyRu:
          'Логотипы размещаются вдали от вентиляционных отверстий и клеевых швов. Метод нанесения согласуется в спецификации с учётом водоотталкивающего внешнего слоя.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development jacket is checked for hood fit, visor shape and seam sealing, then worn. You approve the reference jacket and production follows it.',
        bodyRu:
          'На рабочем образце проверяют посадку капюшона, форму козырька и герметичность швов, затем тестируют в носке. Вы утверждаете эталон, и серия идёт в пошив.',
      },
    ],
  },
  'r-alj': {
    intro: {
      en: "A men's longline jacket in a weather-resistant bonded softshell with a high-neck scuba hood, cut long for commuter coverage. We produce custom longline and puffer jackets for brands, from a sketch, a sample or a tech pack. Orders begin at 50 pieces.",
      ru: 'Мужская удлинённая куртка из всепогодного клеевого софтшелла с высоким воротником и капюшоном-скуба, скроенная удлинённой для защиты в городе. Мы производим кастомные удлинённые и утеплённые куртки для брендов по эскизу, образцу или техпаку. Заказы — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A reference coat, a color story or a sketch. Length is the defining decision on this jacket, so we agree it before anything else.',
        bodyRu:
          'Референсное пальто или куртка, цветовая история или эскиз. Длина — главное решение в этой модели, поэтому согласуем её в первую очередь.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 100% nylon shell, the high-neck scuba hood with toggles, the dual-entry utility pockets, the adjustable storm cuffs, the matte memory-shine finish and the extended commuter fit.',
        bodyRu:
          'Фиксируем верх из 100% нейлона, высокий капюшон-скуба с фиксаторами, утилитарные карманы с двойным входом, регулируемые штормовые манжеты, матовую отделку memory-shine и удлинённую городскую посадку.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Branding usually sits at the chest or the upper sleeve, where the quilting is flattest. The decoration method is agreed at specification.',
        bodyRu:
          'Брендинг обычно размещается на груди или верхней части рукава, где стёжка наиболее ровная. Способ нанесения согласуется на этапе спецификации.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development jacket is worn and its finish checked in daylight, because a memory-shine surface reads differently indoors. You approve the reference jacket and production follows it.',
        bodyRu:
          'Рабочий образец носят и проверяют фактуру при дневном свете, поскольку поверхность memory-shine в помещении выглядит иначе. Вы утверждаете эталон, и серия идёт в производство.',
      },
    ],
  },
  'r-wct': {
    intro: {
      en: "A cropped training top in a compression interlock and moisture-wicking athletic spandex, made for lifting, conditioning and yoga. We manufacture custom women's activewear for private-label brands from your design. A test order can be just 50 pieces.",
      ru: 'Укороченный тренировочный топ из компрессионного интерлока и влагоотводящего спортивного спандекса — для силовых тренировок, функционала и йоги. Мы шьём кастомную женскую спортивную одежду для private-label-брендов по вашему дизайну. Пробная партия — всего от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A brand palette, a logo, or a top you want matched. Crop length is the first decision, because it sets how the top pairs with your leggings.',
        bodyRu:
          'Палитра бренда, логотип или топ-ориентир. Длина укорочения — первое решение, потому что именно она определяет, как топ сочетается с вашими леггинсами.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 75% nylon / 25% spandex compression interlock at 180–260 GSM, the ventilated cropped cut and the contrast panels, and hold that specification for every unit.',
        bodyRu:
          'Фиксируем компрессионный интерлок 75% нейлон / 25% спандекс 180–260 GSM, вентилируемый укороченный крой и контрастные панели и выдерживаем эту спецификацию в каждом изделии.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'A DTF print places your logo cleanly on the chest without stiffening the compression fabric.',
        bodyRu:
          'DTF-печать аккуратно наносит логотип на грудь, не делая компрессионную ткань жёсткой.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development top is trained in and washed. Compression and crop length are checked before you approve the reference sample.',
        bodyRu:
          'Рабочий образец проходит тренировку и стирку. До утверждения эталона проверяются уровень компрессии и длина укорочения.',
      },
    ],
  },
  'r-mss': {
    intro: {
      en: "A men's commuter suit in a weather-resistant textured woven polyester shell with an insulated taffeta lining, a windproof membrane and taped waterproof seams. We make custom rain and commuter suits for brands and teams from your brief. Start with as few as 50 sets.",
      ru: 'Мужской городской костюм-дождевик из всепогодного фактурного тканого полиэстера с утеплённой подкладкой из тафты, ветрозащитной мембраной и проклеенными водонепроницаемыми швами. Мы шьём кастомные дождевые и городские костюмы для брендов и команд по вашему брифу. Старт — от 50 комплектов.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Your colors, and how the suit will be used: commuting, travel or outdoor work. The two-tone panel layout is where your palette goes, so share it early.',
        bodyRu:
          'Ваши цвета и сценарий носки: дорога по городу, поездки или работа на улице. Двухцветная раскладка панелей принимает вашу палитру, поэтому пришлите цвета заранее.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 100% textured woven polyester shell with 100% polyester taffeta lining and 40–60 GSM insulation, the high-neck scuba hood, the utility zipper pockets, the reinforced knee panels, the toggle hem and cuffs, and the taped seams, in a tapered urban fit.',
        bodyRu:
          'Фиксируем верх из 100% фактурного тканого полиэстера, подкладку из 100% полиэстеровой тафты с утеплителем 40–60 GSM, высокий капюшон-скуба, утилитарные карманы на молнии, усиленные коленные панели, утяжки по низу и манжетам и проклеенные швы в зауженной городской посадке.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Marks are placed away from the taped seams so the waterproofing is never broken. The decoration method is agreed at specification.',
        bodyRu:
          'Логотипы размещаются вдали от проклеенных швов, чтобы не нарушать герметичность. Способ нанесения согласуется на этапе спецификации.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development suit is checked for seam taping, hood fit and knee articulation, then worn. You approve the reference set and production follows it.',
        bodyRu:
          'На рабочем комплекте проверяют проклейку швов, посадку капюшона и подвижность коленей, затем тестируют в носке. Вы утверждаете эталонный комплект, и партия идёт в производство.',
      },
    ],
  },
  'r-zt': {
    intro: {
      en: "Women's yoga tights in a poly stretch knit with squat-proof opacity and color-lock dyeing that resists fading and pilling. We produce custom yoga tights for private-label brands, to your specification. Your first order can be 50 pieces.",
      ru: 'Женские леггинсы для йоги из эластичного полиэстерового трикотажа, непрозрачного при приседаниях, со стойким окрашиванием, защищённым от выцветания и катышков. Мы производим кастомные леггинсы для йоги для private-label-брендов по вашей спецификации. Первый заказ — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A brand palette, a pair you want matched, or a list of must-haves. Opacity is the first thing we agree, because it is what a customer tests in the fitting room.',
        bodyRu:
          'Палитра бренда, пара-ориентир или список обязательных требований. Непрозрачность согласуем в первую очередь — именно её покупатель проверяет в примерочной.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 90% polyester / 10% spandex knit at 160–250 GSM, the squat-proof opacity, the color-lock dyeing, the EVA padding and the skinny fit.',
        bodyRu:
          'Фиксируем трикотаж 90% полиэстер / 10% спандекс 160–250 GSM, непрозрачность при приседаниях, стойкое окрашивание, вставки EVA и облегающую посадку.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Your logo is placed at the waistband or hip, where the knit stretches least. The decoration method is agreed at specification.',
        bodyRu:
          'Ваш логотип размещается на поясе или бедре — там, где трикотаж тянется меньше всего. Способ нанесения согласуется в спецификации.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development pair goes through a squat test and a wash test. You approve the reference pair and production is made to it.',
        bodyRu:
          'Рабочая пара проходит проверку на приседания и стирку. Вы утверждаете эталонную пару, и серия шьётся по ней.',
      },
    ],
  },
  'r-bcd': {
    intro: {
      en: 'A tennis bra and skirt set whose structure follows the geometry of a bee hive, in a poly-stretch interlock chosen for flexibility. We manufacture custom tennis sets for clubs, academies and brands. A first set order can be 50 pieces.',
      ru: 'Теннисный комплект из топа и юбки, конструкция которого повторяет геометрию пчелиных сот, из эластичного интерлока поли-стрейч. Мы производим кастомные теннисные комплекты для клубов, академий и брендов. Первый заказ — от 50 комплектов.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Club colors, marks, or this set recolored. The contrast panels are where two colors meet, so choose the pair before anything else.',
        bodyRu:
          'Клубные цвета, логотипы или этот комплект в новой палитре. Контрастные панели — место встречи двух оттенков, поэтому начинаем с выбора цветовой пары.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 88% polyester / 12% spandex interlock at 160–220 GSM and the bra and skirt construction, so every set matches the approved reference.',
        bodyRu:
          'Фиксируем интерлок 88% полиэстер / 12% спандекс 160–220 GSM и конструкцию топа и юбки, чтобы каждый комплект соответствовал утверждённому эталону.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'A DTF print places your mark cleanly on the bra panel and holds up to stretch on court.',
        bodyRu:
          'DTF-печать чётко наносит ваш логотип на панель топа и выдерживает растяжение на корте.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development set is played in. Strap and skirt fit are the usual adjustments; you approve the reference set and production follows it.',
        bodyRu:
          'В рабочем комплекте выходят на корт. Чаще всего уточняют посадку бретелей и юбки; вы утверждаете эталонный комплект, и партия идёт в пошив.',
      },
    ],
  },
  'r-mxt': {
    intro: {
      en: "A men's training top in a performance stretch fabric with a full-length front zipper for ventilation, made for gym work, running and warm-ups. We make custom training jackets for teams and brands. A team order can start at 50 pieces.",
      ru: 'Мужская тренировочная олимпийка из функционального стрейча с полной фронтальной молнией для вентиляции — для зала, бега и разминок. Мы шьём кастомные тренировочные куртки для команд и брендов. Командный заказ — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Team colors, a sponsor sheet or a crest. The side panels are the second color, so we agree the pair before the logos.',
        bodyRu:
          'Командные цвета, список спонсоров или герб. Боковые панели несут второй цвет, поэтому сначала согласуем цветовую пару, а затем логотипы.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 88% polyester / 12% spandex at 220–260 GSM, the full-length front zipper, the invisible side zip panels, the flatlock stitching and the athletic fit with ergonomic panels.',
        bodyRu:
          'Фиксируем 88% полиэстер / 12% спандекс 220–260 GSM, полную фронтальную молнию, боковые панели на потайной молнии, плоские швы и спортивную посадку с эргономичными панелями.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Two methods are specified: DTF print for sponsor marks and graphics, and embroidery for a crest that should look stitched. Placement is set clear of the front zipper.',
        bodyRu:
          'Заложены два метода: DTF-печать для спонсоров и графики и вышивка для герба, который должен выглядеть вышитым. Расположение задаётся вдали от центральной молнии.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development top is worn through a warm-up and washed. Zipper length and sleeve fit are checked before you approve the reference sample.',
        bodyRu:
          'Рабочий образец проходит разминку и стирку. До утверждения эталона проверяются длина молнии и посадка рукавов.',
      },
    ],
  },
  'r-vpj': {
    intro: {
      en: 'A soccer jersey with a tonal abstract geometric sublimation across the body and a clean V-neck, with diagonal panels that leave room for sponsors. We produce custom soccer jerseys for clubs and leagues from your artwork. A club order can begin at 50 pieces.',
      ru: 'Футбольное джерси с абстрактной геометрической сублимацией тон в тон по корпусу, аккуратным V-образным вырезом и диагональными панелями, оставляющими место для спонсоров. Мы производим кастомные футбольные джерси для клубов и лиг по вашему макету. Клубный заказ — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Club colors, a sponsor list and numbering needs. The diagonal panels are made for sponsor placement, so bring the sponsor list at the start.',
        bodyRu:
          'Клубные цвета, список спонсоров и требования к нумерации. Диагональные панели созданы под размещение спонсоров, поэтому лучше прислать их список сразу.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 90% polyester / 10% spandex interlock at 150–180 GSM, the V-neck, the diagonal chest and shoulder panels, and the modern athletic fit.',
        bodyRu:
          'Фиксируем интерлок 90% полиэстер / 10% спандекс 150–180 GSM, V-образный вырез, диагональные панели груди и плеч и современную спортивную посадку.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Sublimation printing carries the geometric pattern, your colors, crest and sponsors into the fabric itself, so nothing lifts after a season of washing.',
        bodyRu:
          'Сублимационная печать переносит геометрический узор, ваши цвета, герб и спонсоров прямо в ткань, поэтому ничего не отслаивается за сезон стирок.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development jersey is played in. Pattern alignment across the diagonal panels is checked before you approve the reference sample.',
        bodyRu:
          'В рабочем образце выходят на поле. До утверждения эталона проверяется совмещение узора по диагональным панелям.',
      },
    ],
  },
  'r-csp': {
    intro: {
      en: "A men's half-zip midlayer with a brushed thermal fleece interior and a stand-up mock neck, made for training, sideline recovery and travel. We manufacture custom pullovers and midlayers for teams and brands. You can order from 50 pieces.",
      ru: 'Мужской средний слой на полумолнии с начёсным термофлисом внутри и воротником-стойкой — для тренировок, восстановления на бровке и поездок. Мы производим кастомные пуловеры и средние слои для команд и брендов. Заказ — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Team colors, a crest, or a pullover you want matched. The large chest graphic can carry your palette, so share it early.',
        bodyRu:
          'Командные цвета, герб или пуловер-ориентир. Крупная графика на груди может нести вашу палитру, поэтому пришлите цвета заранее.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 95% cotton / 5% spandex fleece at 210–260 GSM, the brushed thermal interior, the stand-up mock neck, the half zip, the ribbed cuffs and hem, and the double-stitch construction, in a relaxed athletic fit.',
        bodyRu:
          'Фиксируем флис 95% хлопок / 5% спандекс 210–260 GSM, начёсную теплоизолирующую изнанку, воротник-стойку, полумолнию, манжеты и низ из рибаны и двойную строчку в свободной спортивной посадке.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Your marks are placed on the chest, clear of the half zip. The decoration method is agreed at specification.',
        bodyRu:
          'Ваши знаки размещаются на груди вдали от полумолнии. Способ нанесения согласуется в спецификации.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development pullover is worn and washed, because a cotton fleece moves on the first wash. You approve the reference sample and production follows it.',
        bodyRu:
          'Рабочий образец носят и стирают, так как хлопковый флис даёт усадку при первой стирке. Вы утверждаете эталон, и серия идёт в пошив.',
      },
    ],
  },
  'r-cat': {
    intro: {
      en: "Women's yoga tights built on a compression architecture, with a high-rise ergonomic waistband and a puri knit that holds its shape and opacity. We make custom yoga and training tights for private-label brands. 50 pieces is enough for a first order.",
      ru: 'Женские леггинсы для йоги на компрессионной архитектуре, с высоким эргономичным поясом и трикотажем пури, который держит форму и непрозрачность. Мы шьём кастомные леггинсы для йоги и тренировок для private-label-брендов. Для первого заказа достаточно 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A brand palette, a pair you want matched, or the level of compression you are after. Compression is agreed first, because it defines the garment.',
        bodyRu:
          'Палитра бренда, пара-ориентир или желаемый уровень компрессии. Компрессию согласуем первой, потому что именно она определяет изделие.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 90% nylon / 10% spandex puri knit at 160–240 GSM, the compression architecture, the high-rise ergonomic waistband, the hydrophobic fibers and the skinny fit.',
        bodyRu:
          'Фиксируем трикотаж пури 90% нейлон / 10% спандекс 160–240 GSM, компрессионную архитектуру, высокий эргономичный пояс, гидрофобные волокна и облегающую посадку.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'The waistband carries your mark, where it sits flat and stays visible. The decoration method is agreed at specification.',
        bodyRu:
          'Ваш логотип размещается на поясе, где он ровно лежит и остаётся на виду. Способ нанесения согласуется в спецификации.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development pair is tested in a hot session and washed, to check shape and opacity retention. You approve the reference pair and production is made to it.',
        bodyRu:
          'Рабочий образец проверяется на интенсивной тренировке и после стирки на сохранение формы и непрозрачности. Вы утверждаете эталонную пару, и серия шьётся по ней.',
      },
    ],
  },
  'r-fft': {
    intro: {
      en: 'A training bib for drills, scrimmages and sessions where players need telling apart fast, in an aero liner mesh with adjustable sides. We manufacture custom training bibs for clubs and academies. A squad order can start at 50 pieces.',
      ru: 'Тренировочная манишка для упражнений, двусторонок и занятий, где важно мгновенно различать игроков, из лёгкой сетки с регулируемыми боками. Мы производим кастомные тренировочные манишки для клубов и академий. Командный заказ — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'How many teams you need to tell apart, and in which colors. That sets the number of colorways before any logo is discussed.',
        bodyRu:
          'Сколько групп нужно различать на поле и в каких цветах — это определяет число расцветок ещё до обсуждения логотипов.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 100% polyester aero liner mesh at 80–100 GSM and the adjustable sides that give a more secure fit than a loose bib.',
        bodyRu:
          'Фиксируем сетку 100% полиэстер 80–100 GSM и регулируемые боковины, дающие более надёжную посадку, чем свободная манишка.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Screen printing lays down numbers, crests and sponsor marks in solid, opaque color that stays readable across the pitch.',
        bodyRu:
          'Шелкография наносит номера, гербы и логотипы спонсоров плотным укрывистым цветом, который хорошо читается через всё поле.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development bib is worn in a drill. Side adjustment and print opacity on the mesh are checked before you approve the reference sample.',
        bodyRu:
          'Рабочий образец проверяется на тренировке. До утверждения эталона контролируются боковая регулировка и укрывистость печати на сетке.',
      },
    ],
  },
  'r-wsa': {
    intro: {
      en: 'A tennis dress drawn from the Great Pyramid, with digital sublimation across the bra, a conical skirt and a textured compression belt. We produce custom tennis dresses for clubs, academies and brands. The minimum first order is 50 pieces.',
      ru: 'Теннисное платье по мотивам Великой пирамиды с цифровой сублимацией на лифе, конической юбкой и фактурным компрессионным поясом. Мы производим кастомные теннисные платья для клубов, академий и брендов. Минимум первого заказа — 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Club colors, marks, or this dress recolored. The printed bra panel and the textured belt are the two features that carry a design.',
        bodyRu:
          'Клубные цвета, логотипы или это платье в вашей палитре. Запечатанная панель лифа и фактурный пояс — два элемента, которые несут дизайн.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 88% polyester / 12% spandex interlock at 180–240 GSM, the textured compression belt and the conical skirt construction.',
        bodyRu:
          'Фиксируем интерлок 88% полиэстер / 12% спандекс 180–240 GSM, фактурный компрессионный пояс и конструкцию конической юбки.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Digital sublimation carries the moon-texture graphic and your colors into the bra panel itself, so it stays clear through stretch. Your marks are placed within it.',
        bodyRu:
          'Цифровая сублимация переносит лунную текстуру и ваши цвета прямо в панель лифа, сохраняя чёткость при растяжении. Ваши логотипы встраиваются в эту зону.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development dress is played in. Belt compression and skirt movement are checked before you approve the reference dress.',
        bodyRu:
          'В рабочем образце выходят на корт. До утверждения эталонного платья проверяются компрессия пояса и динамика юбки.',
      },
    ],
  },
  'r-ifs': {
    intro: {
      en: 'A crew-neck sweatshirt in a soft, durable flex jersey with precision-finished cuffs and hem, for warm-ups, travel and everyday wear. We manufacture custom sweatshirts for teams and brands from your artwork. A first run can be 50 pieces.',
      ru: 'Свитшот с круглым вырезом из мягкого прочного эластичного трикотажа с аккуратной отделкой манжет и низа — для разминок, поездок и повседневной носки. Мы шьём кастомные свитшоты для команд и брендов по вашему макету. Первая партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Artwork, a palette, or this design recolored. The all-over pattern can carry your colors, so share them before it is redrawn.',
        bodyRu:
          'Макет, палитра или этот дизайн в других цветах. Сплошной узор может нести ваши оттенки, поэтому пришлите их до перерисовки.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 90% polyester / 10% spandex flex jersey at 180–220 GSM, the crew neckline, the precision-finished cuffs and hem, and the relaxed, refined fit.',
        bodyRu:
          'Фиксируем эластичный трикотаж 90% полиэстер / 10% спандекс 180–220 GSM, круглый вырез, аккуратно обработанные манжеты и низ и свободную выверенную посадку.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Digital printing carries the all-over pattern and your marks across the body, including the raglan sleeves.',
        bodyRu:
          'Цифровая печать переносит сплошной узор и ваши логотипы по всему корпусу, включая рукава-реглан.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development sweatshirt is worn and washed to check fade resistance. You approve the reference sample and production follows it.',
        bodyRu:
          'Рабочий свитшот носят и стирают, чтобы проверить стойкость цвета. Вы утверждаете эталон, и серия идёт в пошив.',
      },
    ],
  },
  'r-cvn': {
    intro: {
      en: 'A soccer jersey in a lightweight, quick-dry flex jersey knit with a contrast collar and cuffs, made for matches and training. We make custom soccer jerseys for clubs, schools and leagues from your design. Orders can start from 50 pieces.',
      ru: 'Футбольное джерси из лёгкого быстросохнущего эластичного трикотажа с контрастным воротником и манжетами — для матчей и тренировок. Мы шьём кастомные футбольные джерси для клубов, школ и лиг по вашему дизайну. Заказы — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Club colors, a crest, a sponsor list and numbering. The contrast collar and cuffs are a second color decision in their own right.',
        bodyRu:
          'Клубные цвета, герб, список спонсоров и нумерация. Контрастные воротник и манжеты — самостоятельное цветовое решение.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 100% polyester flex jersey at 140–180 GSM, the contrast collar and cuffs and the ergonomic athletic fit.',
        bodyRu:
          'Фиксируем эластичный трикотаж 100% полиэстер 140–180 GSM, контрастные воротник и манжеты и эргономичную спортивную посадку.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'A DTF print places crests, numbers and sponsor marks cleanly on the body and holds up through match washing.',
        bodyRu:
          'DTF-печать аккуратно наносит гербы, номера и логотипы спонсоров на корпус и выдерживает регулярные игровые стирки.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development jersey is played in. Number placement and sleeve fit are checked before you approve the reference sample.',
        bodyRu:
          'В рабочем образце выходят на поле. До утверждения эталона проверяются расположение номеров и посадка рукавов.',
      },
    ],
  },
  'r-sps': {
    intro: {
      en: 'A lounge co-ord is judged on how the waffle knit holds its shape and how the wide-leg pants fall once they are worn in. We manufacture custom lounge sets for lifestyle and travel brands: send a tech pack, a reference piece or a mood board and we develop it into a production-ready set. A first test order can be as few as 50 pieces.',
      ru: 'Костюм для отдыха оценивают по тому, как вафельный трикотаж держит форму и как ложатся широкие брюки после носки. Мы производим кастомные комплекты для лайфстайл- и тревел-брендов: пришлите техпак, референсную вещь или мудборд, и мы доведём комплект до серии. Первая пробная партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A sketch, a set you want bettered, or a description of where it will be worn: remote work, travel, off-duty. The polo collar and the width of the leg define this set, and a photograph of the look you want settles both faster than a spec sheet.',
        bodyRu:
          'Эскиз, комплект, который хотите улучшить, или сценарий носки: удалённая работа, поездки, отдых. Воротник-поло и ширина брючин задают этот комплект, и фотография нужного силуэта решает оба вопроса быстрее таблицы промеров.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the waffle-knit cotton blend at 220–270 GSM in a 65% cotton / 30% polyester / 5% spandex blend, the tailored lounge fit, the structured quarter-zip polo collar and the elastic high-rise waist. The boxy cropped top and the wide-leg flow pants are cut to your proportions, not to one house block.',
        bodyRu:
          'Фиксируем смесовый вафельный трикотаж 220–270 GSM состава 65% хлопок / 30% полиэстер / 5% спандекс, выверенную свободную посадку, структурный воротник-поло на короткой молнии и высокий эластичный пояс. Прямой укороченный топ и широкие брюки кроятся под ваши пропорции, а не по одному типовому лекалу.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Tonal high-density branding sits raised on the waffle knit rather than sinking into its texture. Placement is set against the panels before printing, so a mark never breaks across a seam.',
        bodyRu:
          'Плотный брендинг тон в тон остаётся объёмным на вафельном трикотаже, не проваливаясь в его фактуру. Расположение выверяется по панелям до печати, чтобы знак не пересекал шов.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development set is worn and washed, not just measured. Top length and leg width are the usual corrections; you approve a reference sample and production is manufactured to that approved standard.',
        bodyRu:
          'Рабочий комплект носят и стирают, а не просто измеряют. Чаще всего уточняют длину топа и ширину брючин; вы утверждаете эталон, и серия шьётся строго по нему.',
      },
    ],
  },
  // Seven garments that had no build steps at all until 23 Dec 2026 (owner approved both languages).
  'r-avn': {
    intro: {
      en: 'A V-neck soccer jersey with an all-over brush-stroke print and contrast trim. We produce custom soccer jerseys for clubs and teamwear brands from your artwork. A club order can begin at 50 pieces.',
      ru: 'Футбольное джерси с V-образным вырезом, сплошным принтом с мазками кисти и контрастной отделкой. Мы производим футбольные джерси на заказ для клубов и брендов командной формы по вашему макету. Клубный заказ — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Club colors, a sponsor and a number style. You do not need a finished pattern: a reference image or a rough sketch of the print is enough to begin.',
        bodyRu:
          'Клубные цвета, спонсор и стиль номеров. Готовый узор не нужен: чтобы начать, достаточно референса или наброска принта.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 88% polyester / 12% spandex interlock knit at 140–180 GSM, the V-neck, the contrast collar and cuffs, and the modern athletic fit.',
        bodyRu:
          'Фиксируем трикотаж интерлок (88% полиэстер / 12% спандекс, 140–180 г/м²), V-образный вырез, контрастные воротник и манжеты и современную спортивную посадку.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Digital sublimation puts the brush-stroke print, your colors, the sponsor and the number into the fabric itself, so there is no raised print to crack or peel.',
        bodyRu:
          'Цифровая сублимация переносит мазки кисти, ваши цвета, спонсора и номер прямо в ткань, поэтому трескаться и отслаиваться нечему.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'You receive a development jersey to play in. We check how the print meets at the side seams and how clearly the sponsor and number read over it, you approve the reference sample, and production is made to it.',
        bodyRu:
          'В рабочем образце выходят на поле. Мы проверяем, как принт сходится на боковых швах и хорошо ли на нём читаются спонсор и номер, вы утверждаете эталон, и партия шьётся по нему.',
      },
    ],
  },
  'r-cats': {
    intro: {
      en: "A men's full-zip tracksuit: a hooded jacket with flap chest pockets over slim tapered trousers. We produce custom tracksuits for teams and sportswear brands, to your specification. A first test order can be 50 pieces.",
      ru: 'Мужской спортивный костюм на молнии: куртка с капюшоном и нагрудными карманами с клапанами и узкие брюки, зауженные книзу. Мы производим спортивные костюмы на заказ для команд и спортивных брендов по вашей спецификации. Первая пробная партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Team colors, a tracksuit you want matched, or a list of what it has to do: warm-ups, team travel, everyday training.',
        bodyRu:
          'Командные цвета, костюм, который нужно повторить, или список задач: разминка, поездки команды, повседневные тренировки.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 65% polyester / 35% cotton fabric at 350–370 GSM, the full-zip hood, the flap chest pockets, the side thigh pockets and the slim tapered trousers.',
        bodyRu:
          'Фиксируем ткань (65% полиэстер / 35% хлопок, 350–370 г/м²), капюшон и молнию во всю длину, нагрудные карманы с клапанами, боковые карманы на бёдрах и узкие зауженные брюки.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'The shoulder and the thigh are the two places made for a mark on this set, and your logo goes there. The decoration method is agreed at specification.',
        bodyRu:
          'На этом костюме для знака предусмотрены два места: плечо и бедро. Там и размещается ваш логотип. Способ нанесения согласуем в спецификации.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development set is worn through a warm-up. We check the taper of the trousers and the position of the pockets on a body, you approve the reference set, and production is made to it.',
        bodyRu:
          'Рабочий образец проверяют на разминке. Мы смотрим на фигуре, как сужаются брюки и где находятся карманы, вы утверждаете эталон, и партия шьётся по нему.',
      },
    ],
  },
  'r-cso': {
    intro: {
      en: 'A boxy, cropped long-sleeve tee in cotton jersey, made to carry a full-front graphic. We produce custom oversized tees for streetwear and lifestyle brands. Test orders start at 50 pieces.',
      ru: 'Укороченный лонгслив прямого кроя из хлопкового трикотажа, созданный для графики во всю грудь. Мы производим оверсайз-футболки на заказ для уличных и лайфстайл-брендов. Пробная партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Your graphic, a tee you want matched, or a mood board. The size of the front print and the length of the crop are the first two things to agree, because each changes how the other looks.',
        bodyRu:
          'Ваша графика, вещь, которую нужно повторить, или мудборд. Сначала согласуем размер принта и длину изделия: одно меняет вид другого.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 95% cotton / 5% spandex jersey at 140–190 GSM, the boxy drop-shoulder shape, the ribbed mock neck, the side-seam panels and the double-needle hems. The fabric is pre-shrunk, which holds the fit.',
        bodyRu:
          'Фиксируем трикотаж (95% хлопок / 5% спандекс, 140–190 г/м²), прямой силуэт со спущенным плечом, воротник-стойку из рибаны, вставки вдоль боковых швов и подгибку двойной строчкой. Ткань предварительно усажена, поэтому посадка сохраняется.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'The full front is open for your artwork, and the side-seam panels give a second place for a smaller mark. The print method is agreed at specification, to suit the graphic.',
        bodyRu:
          'Вся передняя часть свободна для вашей графики, а вставки вдоль боковых швов дают второе место для небольшого знака. Способ печати согласуем в спецификации под вашу графику.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development tee is worn and washed. We check the crop length and the position of the graphic, you approve the reference sample, and production is made to it.',
        bodyRu:
          'Рабочий образец носят и стирают. Мы проверяем длину изделия и положение графики, вы утверждаете эталон, и партия шьётся по нему.',
      },
    ],
  },
  'r-mpj': {
    intro: {
      en: "A women's cropped puffer jacket with a matrix-ripstop shell, a high-loft synthetic fill and two-tone wave quilting. We produce custom outerwear for brands and private labels, to your specification. A first test order can be 50 pieces.",
      ru: 'Женская укороченная стёганая куртка с верхом из рипстопа Matrix, объёмным синтетическим утеплителем и двухцветной волнистой стёжкой. Мы производим верхнюю одежду на заказ для брендов и частных марок по вашей спецификации. Первая пробная партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A sketch, a jacket you want matched, or two colors. The quilting is two-tone, so the pair of colors is the first decision.',
        bodyRu:
          'Эскиз, куртка, которую нужно повторить, или два цвета. Стёжка двухцветная, поэтому первым делом выбираем пару цветов.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 100% polyester fabric at 70–110 GSM, the matrix-ripstop shell, the high-loft synthetic fill, the wave quilting, the spread collar, the full-length zip, and the shirred elastic hem and cuffs.',
        bodyRu:
          'Фиксируем ткань (100% полиэстер, 70–110 г/м²), верх из рипстопа Matrix, объёмный синтетический утеплитель, волнистую стёжку, отложной воротник, молнию во всю длину, низ и манжеты на резинке со сборкой.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Your logo is placed where the quilting leaves room for it, so a wave does not cut through it. The decoration method is agreed at specification.',
        bodyRu:
          'Логотип размещаем там, где стёжка оставляет для него место, чтобы волна его не пересекала. Способ нанесения согласуем в спецификации.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'You receive a development jacket to wear outdoors. We check the crop length, the fill and the elastic hem on a body, you approve the reference sample, and production is made to it.',
        bodyRu:
          'Рабочий образец носят на улице. Мы проверяем на фигуре длину, утеплитель и резинку по низу, вы утверждаете эталон, и партия шьётся по нему.',
      },
    ],
  },
  'r-tt': {
    intro: {
      en: 'A soccer training trouser in a light nylon and spandex stretch fabric, with a tapered leg, zip pockets and zip ankles. We produce custom training pants for clubs and teamwear brands. A squad order can begin at 50 pieces.',
      ru: 'Футбольные тренировочные брюки из лёгкой эластичной ткани (нейлон и спандекс), зауженные книзу, с карманами на молниях и молниями у щиколоток. Мы производим тренировочные брюки на заказ для клубов и брендов командной формы. Заказ на команду — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Club colors, a training kit it has to match, or two shades for the leg and the side panel. A photo of the kit is enough to begin.',
        bodyRu:
          'Клубные цвета, тренировочный комплект, к которому нужны брюки, или два оттенка: для штанины и боковой вставки. Чтобы начать, достаточно фотографии комплекта.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 88% nylon / 12% spandex fabric at 110–120 GSM, the tapered leg, the side panel with its white piping, the zip pockets, the zip ankles and the plain elastic waistband.',
        bodyRu:
          'Фиксируем ткань (88% нейлон / 12% спандекс, 110–120 г/м²), зауженную книзу штанину, боковую вставку с белым кантом, карманы на молниях, молнии у щиколоток и гладкий эластичный пояс.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Your crest can sit where the RUN mark is on this pair, and your name can repeat inside the waistband. The side panel and the piping can take your club colors. The decoration method is agreed at specification.',
        bodyRu:
          'Ваш герб может занять место знака RUN, а ваше название — повторяться с внутренней стороны пояса. Боковая вставка и кант могут быть в клубных цветах. Способ нанесения согласуем вместе со спецификацией.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development pair is trained in, not only measured. We check the taper, the ankle zips and the waistband on a moving player, you approve the reference pair, and production is made to it.',
        bodyRu:
          'В рабочем образце тренируются, а не только снимают с него мерки. Мы проверяем в движении, как сидят брюки, молнии у щиколоток и пояс, вы утверждаете эталон, и партия шьётся по нему.',
      },
    ],
  },
  'r-umj': {
    intro: {
      en: 'A soccer jersey with a tonal line pattern sublimated across the body and contrast panels at the sides and shoulders. We produce custom soccer jerseys for clubs, academies and teamwear brands. A club order can begin at 50 pieces.',
      ru: 'Футбольное джерси с тоновым узором из линий, нанесённым сублимацией, и контрастными вставками по бокам и на плечах. Мы производим футбольные джерси на заказ для клубов, академий и брендов командной формы. Клубный заказ — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Club colors, a sponsor and an idea for the pattern. The wood-grain lines can become your own motif, so send a crest, a landmark or a texture you like.',
        bodyRu:
          'Клубные цвета, спонсор и идея узора. Линии, похожие на древесные волокна, можно заменить вашим мотивом: пришлите герб, городской символ или фактуру, которая вам нравится.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 88% polyester / 12% spandex double interlock knit at 180–220 GSM, the ribbed crew neck, the contrast panels and the athletic fit.',
        bodyRu:
          'Фиксируем двойной трикотаж интерлок (88% полиэстер / 12% спандекс, 180–220 г/м²), круглый воротник из рибаны, контрастные вставки и спортивную посадку.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Sublimation printing puts the pattern, your colors and your crest into the fabric, so it adds no bulk and nothing peels. The jersey has its own zone for a sponsor logo.',
        bodyRu:
          'Сублимационная печать переносит узор, ваши цвета и герб в ткань: лишнего объёма нет, и ничего не отслаивается. Для логотипа спонсора предусмотрена своя зона.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'You receive a development jersey to play in. We check how the pattern meets the contrast panels and how clearly the sponsor reads, you approve the reference sample, and production is made to it.',
        bodyRu:
          'В рабочем образце выходят на поле. Мы проверяем, как узор сходится с контрастными вставками и хорошо ли читается спонсор, вы утверждаете эталон, и партия шьётся по нему.',
      },
    ],
  },
  'r-xmc': {
    intro: {
      en: 'An oversized T-shirt with vertical seaming, a ribbed mock neck and a soft enzyme-washed finish. We produce custom oversized tees for lifestyle collections and brand campaigns. Test orders start at 50 pieces.',
      ru: 'Оверсайз-футболка с вертикальными швами, воротником-стойкой из рибаны и мягкой на ощупь тканью после энзимной стирки. Мы производим оверсайз-футболки на заказ для лайфстайл-коллекций и рекламных кампаний брендов. Пробная партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A mood board, a tee you want matched, or your logo and one color. The vertical seams shape this tee, so show us how structured or how relaxed you want it.',
        bodyRu:
          'Мудборд, футболка, которую нужно повторить, или ваш логотип и один цвет. Форму этой модели задают вертикальные швы, поэтому покажите, насколько строгим или свободным должен быть силуэт.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 90% polyester / 10% cotton fabric at 160–200 GSM, the vertical seaming, the ribbed mock neck, the side-split hem, the enzyme wash and the contemporary street fit.',
        bodyRu:
          'Фиксируем ткань (90% полиэстер / 10% хлопок, 160–200 г/м²), вертикальные швы, воротник-стойку из рибаны, боковые разрезы по низу, энзимную стирку и современную городскую посадку.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'High-density branding makes your logo stand out from the fabric. It is placed clear of the vertical seams, so a seam does not run through it.',
        bodyRu:
          'Логотип высокой плотности выделяется на ткани. Размещаем его в стороне от вертикальных швов, чтобы шов его не пересекал.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development tee is worn and washed. We check the shape, the feel after the enzyme wash and the position of the logo, you approve the reference sample, and production is made to it.',
        bodyRu:
          'Рабочий образец носят и стирают. Мы проверяем форму, ощущение ткани после энзимной стирки и положение логотипа, вы утверждаете эталон, и партия шьётся по нему.',
      },
    ],
  },
  'r-cmj': {
    intro: {
      en: "A men's hybrid jacket with a quilted puffer body, smooth softshell sleeves and a high stand collar. We produce custom outerwear for brands and private labels, to your specification. A first test order can be 50 pieces.",
      ru: 'Мужская гибридная куртка со стёганым корпусом, гладкими рукавами из софтшелла и высоким воротником-стойкой. Мы производим верхнюю одежду на заказ для брендов и частных марок по вашей спецификации. Первая пробная партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A sketch, a jacket you want matched, or a color. The body and sleeves are two different fabrics, so how their colors sit together is the first decision.',
        bodyRu:
          'Эскиз, куртка, которую нужно повторить, или цвет. Корпус и рукава сшиты из разных тканей, поэтому первым делом решаем, как сочетаются их цвета.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 100% recycled polyester fabric at 70–150 GSM, the quilted puffer body, the softshell sleeves, the stand collar, the full-length zip and the two front pockets.',
        bodyRu:
          'Фиксируем ткань (100% переработанный полиэстер, 70–150 г/м²), стёганый корпус, рукава из софтшелла, воротник-стойку, молнию во всю длину и два передних кармана.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Your logo is placed on the chest or the back, clear of the quilting lines. The decoration method is agreed at specification.',
        bodyRu:
          'Логотип размещаем на груди или на спине, в стороне от линий стёжки. Способ нанесения согласуем в спецификации.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'You receive a development jacket to wear outdoors. We check the length, the quilting and the sleeves on a body, you approve the reference sample, and production is made to it.',
        bodyRu:
          'Рабочий образец носят на улице. Мы проверяем на фигуре длину, стёжку и рукава, вы утверждаете эталон, и партия шьётся по нему.',
      },
    ],
  },
  'r-kss': {
    intro: {
      en: "A women's sports bra with high-impact support, a splatter print and a racer back. We produce custom sports bras for activewear brands and private labels, to your specification. A first test order can be 50 pieces.",
      ru: 'Женский спортивный бюстгальтер с поддержкой для высоких нагрузок, принтом в виде брызг и спинкой-борцовкой. Мы производим спортивные бюстгальтеры на заказ для брендов спортивной одежды и частных марок по вашей спецификации. Первая пробная партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A mood board, your size range, or a bra you want matched. Tell us the sport and the sizes first: the support depends on both.',
        bodyRu:
          'Мудборд, размерная сетка или модель, которую нужно повторить. Сначала назовите вид спорта и размеры: от них зависит поддержка.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 88% polyester / 12% spandex power knit at 220–260 GSM, the high-impact support, the racer back and the elastic band.',
        bodyRu:
          'Фиксируем трикотаж power knit (88% полиэстер / 12% спандекс, 220–260 г/м²), поддержку для высоких нагрузок, спинку-борцовку и эластичный пояс.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Digital sublimation puts your artwork and colors into the fabric itself, so there is no raised print to crack or peel. Your own words can go on the band.',
        bodyRu:
          'Цифровая сублимация переносит ваш рисунок и цвета прямо в ткань, поэтому нет накладного принта, который трескается или отслаивается. На поясе можно разместить вашу надпись.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development bra is tested in movement across your sizes. We check the support, the straps and the band, you approve the reference sample, and production is made to it.',
        bodyRu:
          'Рабочий образец проверяют в движении на ваших размерах. Мы проверяем поддержку, бретели и пояс, вы утверждаете эталон, и партия шьётся по нему.',
      },
    ],
  },
  'r-det': {
    intro: {
      en: "Men's training pants with a tapered leg, zip pockets and zip ankles. We produce custom training pants for sports brands, clubs and private labels, to your specification. A first test order can be 50 pieces.",
      ru: 'Мужские тренировочные брюки зауженного кроя с карманами на молниях и молниями у щиколоток. Мы производим тренировочные брюки на заказ для спортивных брендов, клубов и частных марок по вашей спецификации. Первая пробная партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A sketch, a pair you want matched, or a color. The piping and the logo carry the second color, so choose the two together.',
        bodyRu:
          'Эскиз, брюки, которые нужно повторить, или цвет. Кант и логотип задают второй цвет, поэтому выбирайте оба сразу.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 98% recycled polyester / 2% spandex fabric at 140–180 GSM, the tapered leg, the elastic waist, the zip pockets and the zip ankles.',
        bodyRu:
          'Фиксируем ткань (98% переработанный полиэстер, 2% спандекс, 140–180 г/м²), зауженный крой, эластичный пояс, карманы на молниях и молнии у щиколоток.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Your logo goes on the thigh as a DTF print, and the piping can follow your brand color.',
        bodyRu: 'Логотип наносим на бедро печатью DTF, а кант можно сделать в цвете вашего бренда.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'You receive a development pair to train in. We check the taper, the waist and the zips on a body, you approve the reference sample, and production is made to it.',
        bodyRu:
          'В рабочем образце тренируются. Мы проверяем на фигуре посадку, пояс и молнии, вы утверждаете эталон, и партия шьётся по нему.',
      },
    ],
  },
  'r-ecte': {
    intro: {
      en: "A women's cropped, sleeveless top in ribbed cotton stretch with double shoulder straps and a racer back. We produce custom training tops for activewear brands and private labels, to your specification. A first test order can be 50 pieces.",
      ru: 'Женский укороченный топ без рукавов из хлопкового трикотажа в рубчик, с двойными бретелями и спинкой-борцовкой. Мы производим тренировочные топы на заказ для брендов спортивной одежды и частных марок по вашей спецификации. Первая пробная партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A mood board, a top you want matched, or two colors. The trim draws the shape of this top, so its color is the first decision.',
        bodyRu:
          'Мудборд, топ, который нужно повторить, или два цвета. Окантовка рисует форму топа, поэтому первым делом выбираем её цвет.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 95% cotton / 5% spandex rib at 140–190 GSM, the cropped length, the double shoulder straps, the racer back and the curved front hem.',
        bodyRu:
          'Фиксируем трикотаж в рубчик (95% хлопок, 5% спандекс, 140–190 г/м²), укороченную длину, двойные бретели, спинку-борцовку и закруглённый низ спереди.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Screen printing puts your logo below the neckline and your own words at the back hem. The ink is chosen to stretch with the rib.',
        bodyRu:
          'Трафаретной печатью наносим ваш логотип под вырезом и ваши слова сзади по низу. Краску подбираем так, чтобы она тянулась вместе с рубчиком.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development top is worn in training and washed. We check the straps, the length and how the print stretches, you approve the reference sample, and production is made to it.',
        bodyRu:
          'Рабочий образец носят на тренировках и стирают. Мы проверяем бретели, длину и то, как тянется печать, вы утверждаете эталон, и партия шьётся по нему.',
      },
    ],
  },
  'r-ets': {
    intro: {
      en: "A men's sweatshirt in brushed terry knit with a mock neck and a stitched shoulder yoke in a second tone. We produce custom sweatshirts for lifestyle brands, teams and private labels, to your specification. A first test order can be 50 pieces.",
      ru: 'Мужской свитшот из трикотажа с начёсом, с воротником-стойкой и простроченной кокеткой второго тона. Мы производим свитшоты на заказ для лайфстайл-брендов, команд и частных марок по вашей спецификации. Первая пробная партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A sketch, a sweatshirt you want matched, or two colors. The yoke and the body are cut separately, so how the two tones sit together is the first decision.',
        bodyRu:
          'Эскиз, свитшот, который нужно повторить, или два цвета. Кокетку и корпус кроят отдельно, поэтому первым делом решаем, как сочетаются два тона.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 100% recycled polyester terry at 220–300 GSM, the brushed interior, the mock neck, the stitched yoke and the ribbed cuffs and hem.',
        bodyRu:
          'Фиксируем трикотаж с начёсом (100% переработанный полиэстер, 220–300 г/м²), воротник-стойку, простроченную кокетку, манжеты и низ из рибаны.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Your logo sits on the chest below the yoke, and your own words can go on the back of the collar. The decoration method is agreed at specification.',
        bodyRu:
          'Логотип размещаем на груди под кокеткой, а ваши слова могут быть сзади на воротнике. Способ нанесения согласуем в спецификации.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development sweatshirt is worn and washed. We check the collar, the yoke and the brushed side after washing, you approve the reference sample, and production is made to it.',
        bodyRu:
          'Рабочий образец носят и стирают. После стирки мы проверяем воротник, кокетку и начёс, вы утверждаете эталон, и партия шьётся по нему.',
      },
    ],
  },
  'r-fff': {
    intro: {
      en: "A women's two-piece set in cotton stretch jersey: a sleeveless crop top and high-waisted flared pants. We produce custom yoga and studio sets for activewear brands and private labels, to your specification. A first test order can be 50 pieces.",
      ru: 'Женский комплект из эластичного хлопкового трикотажа: укороченный топ без рукавов и расклёшенные брюки с высокой посадкой. Мы производим комплекты для йоги и студии на заказ для брендов спортивной одежды и частных марок по вашей спецификации. Первая пробная партия — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'A mood board, a set you want matched, or two colors. The panels need a light and a dark tone, so choose the pair together.',
        bodyRu:
          'Мудборд, комплект, который нужно повторить, или два цвета. Для вставок нужны светлый и тёмный тон, поэтому выбирайте их вместе.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 85% cotton / 15% spandex jersey at 220–270 GSM, the crop top, the wide waistband, the two-tone panels and the width of the flare.',
        bodyRu:
          'Фиксируем трикотаж (85% хлопок, 15% спандекс, 220–270 г/м²), укороченный топ, широкий пояс, двухцветные вставки и ширину клёша.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Your logo goes on the top and the thigh as a DTF print, and your own words can go at the back of the waist.',
        bodyRu:
          'Логотип наносим на топ и на бедро печатью DTF, а ваши слова могут быть сзади на поясе.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'A development set is worn through a full practice. We check the waistband, the panels in a stretch and the length of the flare, you approve the reference sample, and production is made to it.',
        bodyRu:
          'В рабочем образце проходят полную практику. Мы проверяем длину клёша, пояс и вставки при растяжении, вы утверждаете эталон, и партия шьётся по нему.',
      },
    ],
  },
  'r-gcj': {
    intro: {
      en: 'A soccer jersey with a stepped glitch pattern sublimated over the body and sleeves, and a contrast V-neck collar. We produce custom soccer jerseys for clubs, academies and teamwear brands. A club order can begin at 50 pieces.',
      ru: 'Футбольное джерси со ступенчатым узором в стиле глитч, нанесённым сублимацией на корпус и рукава, и контрастным V-образным воротом. Мы производим футбольные джерси на заказ для клубов, академий и брендов командной формы. Клубный заказ — от 50 штук.',
    },
    steps: [
      {
        titleEn: 'START WHERE YOU ARE',
        titleRu: STEP_TITLE_RU.start,
        bodyEn:
          'Club colors, a sponsor and an idea for the pattern. The glitch steps can be redrawn from your crest, a skyline or a sound wave.',
        bodyRu:
          'Цвета клуба, спонсор и идея узора. Ступени глитча можно нарисовать заново по вашему гербу, силуэту города или звуковой волне.',
      },
      {
        titleEn: 'LOCK THE SPECIFICATION',
        titleRu: STEP_TITLE_RU.lock,
        bodyEn:
          'We fix the 88% polyester / 12% spandex knit at 160–210 GSM, the V-neck collar, the contrast cuffs and hem band, and the athletic fit.',
        bodyRu:
          'Фиксируем трикотаж (88% полиэстер, 12% спандекс, 160–210 г/м²), V-образный ворот, контрастные манжеты и полосу по низу, спортивную посадку.',
      },
      {
        titleEn: 'ADD YOUR BRAND',
        titleRu: STEP_TITLE_RU.brand,
        bodyEn:
          'Sublimation printing puts the pattern, your colors and your crest into the fabric, so nothing peels. The chest has its own zone for a sponsor and the back for a number.',
        bodyRu:
          'Сублимация переносит узор, ваши цвета и герб в саму ткань, поэтому ничего не отслаивается. На груди есть зона для спонсора, на спине — для номера.',
      },
      {
        titleEn: 'SAMPLE, APPROVE, PRODUCE',
        titleRu: STEP_TITLE_RU.sample,
        bodyEn:
          'You receive a development jersey to play in. We check how the pattern meets at the side seams and how clearly the sponsor and the number read, you approve the reference sample, and production is made to it.',
        bodyRu:
          'В рабочем образце играют. Мы проверяем, как узор сходится на боковых швах и хорошо ли читаются спонсор и номер, вы утверждаете эталон, и партия шьётся по нему.',
      },
    ],
  },
  kaizen: ballCustomisation('Kaizen', 16),
  maxfly: ballCustomisation('MaxFly', 20),
  kura: ballCustomisation('KURA', 12),
  orbx: ballCustomisation('ORBX', 32),
  toro: ballCustomisation('TORO', 12),
}

/**
 * The Russian customisation intro HTML for `slug`, only when `englishHtml`'s plain text still
 * matches the approved English source text verbatim. Returns `undefined` when unmapped or drifted.
 */
export function russianCustomisationIntroHtml(
  slug: string,
  englishHtml: string,
): string | undefined {
  const entry = PRODUCT_CUSTOMISATION_RU[slug]
  if (!entry) return undefined
  const plain = extractPlainTextFromHtml(englishHtml)
  if (!plain || plain !== entry.intro.en.trim()) return undefined
  return `<div class="payload-richtext"><p>${escapeHtml(entry.intro.ru)}</p></div>`
}

/**
 * The Russian customisation steps for `slug`, only when every stored English step still matches
 * the approved English source verbatim. Returns `undefined` when unmapped, empty, or drifted.
 */
export function russianCustomisationSteps(
  slug: string,
  englishSteps: readonly ViewerCustomisationStep[],
): ViewerCustomisationStep[] | undefined {
  const entry = PRODUCT_CUSTOMISATION_RU[slug]
  if (!entry || englishSteps.length === 0 || englishSteps.length !== entry.steps.length) {
    return undefined
  }
  const translated: ViewerCustomisationStep[] = []
  for (let i = 0; i < englishSteps.length; i += 1) {
    const step = englishSteps[i]!
    const mapped = entry.steps[i]!
    if (step.title.trim() !== mapped.titleEn || step.body.trim() !== mapped.bodyEn) {
      return undefined
    }
    translated.push({
      number: step.number,
      title: mapped.titleRu,
      body: mapped.bodyRu,
    })
  }
  return translated
}

import { COUNTRY_NAME, POSTAL_ADDRESS } from '@run-apparel/shared'
import { ABOUT_RU } from './aboutCopy.ru'
import type { ABOUT_PAGE, FACTORY_PAGE } from './aboutPages'
import { AUTHORS } from './bylines'
import {
  CUTTING_LINES,
  FACTS,
  PRECISION_MACHINES,
  SITE_COMPANY,
  STANDARD_MINIMUM,
} from './companyFacts'
import { LEAD_TIME_RU, RELATIONSHIP_RU, SHIPS_TO_RU } from './companyFacts.ru'
import { ruFigure, SAMPLE_TIME_RU } from './faqs.ru'
import { POLICIES_RU } from './policies.ru'
import { FAMILY_SINCE } from './press'

/**
 * Russian twin of `aboutPages.ts` (`ABOUT_PAGE`, `FACTORY_PAGE`, `ENVIRONMENTAL_LINES`): same
 * shape, same order, same tuple lengths; prose translated only.
 *
 * ⚠️ THE OWNER APPROVED THE ENGLISH ON 2026-10-09; nothing here says more. Every figure is read from
 * the constant the English reads (`FACTS`, `FAMILY_SINCE`). 1889 is the family's start, never a
 * founding date. Durus is «родственная компания» (owner, 2026-11-04). People's and
 * companies' names stay in Latin letters, as every brand name does. The postal address
 * (the factory hero's label) stays the English one: it is where mail is sent.
 *
 * `Widen` keeps the English shape — the same keys, the same number of entries in every tuple, the
 * same photo ids' places — while letting each string be Russian.
 */
type Widen<T> = T extends string
  ? string
  : T extends readonly unknown[]
    ? { readonly [K in keyof T]: Widen<T[K]> }
    : T extends object
      ? { readonly [K in keyof T]: Widen<T[K]> }
      : T

const factValue = (prefix: string): string =>
  FACTS.find((fact) => fact.label.startsWith(prefix))?.value ?? ''

const FLOOR = factValue('Sq m')

/** The /about page's words. */
export const ABOUT_PAGE_RU: Widen<typeof ABOUT_PAGE> = {
  path: '/about',
  title: 'О нас: семья мастеров Сиалкота с 1889 года',
  description: `Спортивная одежда под вашим брендом (OEM/ODM) из Сиалкота, Пакистан. Мы — родственная компания ${SITE_COMPANY}; семья в производстве и экспорте с ${FAMILY_SINCE} года.`,
  hero: {
    partLeft: 'С 1889',
    partRight: 'ВСЁ ЕЩЁ',
    /** The serif accent, lowercase italic as the accent always is: "still running" → «всё ещё в строю». */
    accent: 'в строю',
    subtitle: `Спортивная одежда под вашим брендом из Сиалкота, Пакистан. Семья, которая стоит за ней, производит и экспортирует из этого города с ${FAMILY_SINCE} года.`,
  },
  quickAnswer:
    'С 1889 года одна семья в Сиалкоте делает экипировку для спортсменов всего мира: сначала кожаные футбольные мячи, сегодня — одежду из функциональных тканей. RUN APPAREL — швейная компания этой семьи и родственная компания DURUS INDUSTRIES. Мы разрабатываем и экспортируем спортивную одежду под брендами партнёров, которые не останавливаются на достигнутом.',
  // Version A (owner, 2026-12-24): every Russian line was shown to him beside the English.
  floor: {
    heading: 'Сегодня в цехах.',
    body: ABOUT_RU.body,
    figures: [
      { photo: 'whole-stitching', value: factValue('People'), words: 'человек на производстве' },
      { photo: 'sewing-machine', value: PRECISION_MACHINES.value, words: 'высокоточных машин' },
      { photo: 'cutting', value: CUTTING_LINES.value, words: 'линии раскроя' },
      { photo: 'packing', value: ruFigure(factValue('Pieces')), words: 'изделий в месяц' },
      { photo: 'solar-roof', value: ruFigure(FLOOR), words: 'кв. м под крышей' },
    ],
  },
  people: {
    heading: 'Четыре поколения спустя.',
    lead: 'Сначала кожаные футбольные мячи, сегодня — функциональные ткани. Одна семья, один город.',
    generations: [
      {
        generation: 'Первое поколение',
        name: 'Allah Ditta Ghafuree',
        photo: 'portrait-ghafuree',
        years: [
          {
            year: '1889',
            body: 'Allah Ditta Ghafuree, мастер по коже из Сиалкота, начинает семейное ремесло. Он вручную изготавливает кожаные футбольные мячи.',
          },
          { year: '1904', body: 'Компания получает название Ghafuree Industries.' },
          {
            year: '1904–1980',
            // The owner's English of 2026-12-24, word for word: nothing added (no years of leadership,
            // no worker count — both ruled out).
            body: 'Allah Ditta Ghafuree помогает довести ежедневный выпуск футбольных мячей в Пакистане до 200 000. В 1942 году он открывает Sandal Trading Corporation, а в 1952 году переименовывает её в Loyal Sports. К 1958 году семья уже экспортировала в Европу.',
          },
        ],
      },
      {
        generation: 'Второе поколение',
        name: 'M. Iqbal Sandal',
        photo: 'portrait-sandal',
        years: [
          {
            year: '1956–1992',
            body: 'M. Iqbal Sandal приходит в Loyal Sports в 1956 году. Соединение полиуретана с кожей, синтетические ламинированные футбольные мячи и ламинирование с фактурой волокна делают мячи идеально круглыми. Эти методы помогают привести ведущие мировые футбольные бренды на пакистанские производства.',
          },
          {
            year: '1992',
            body: `Он основывает ${SITE_COMPANY} вместе с сыновьями, Jamshaid Iqbal и Junaid Iqbal.`,
          },
        ],
      },
      {
        generation: 'Третье поколение',
        name: 'Jamshaid Iqbal и Junaid Iqbal',
        photo: 'works-front-tall',
        note: 'Здание сегодня',
        years: [
          {
            year: '1992',
            body: `Вместе с отцом они основывают ${SITE_COMPANY}. Компания объединяет предприятия семьи. По-арабски «Durus» означает силу, прочность и выносливость.`,
          },
        ],
      },
      {
        id: 'm-hateem-jamshaid',
        generation: 'Четвёртое поколение',
        name: AUTHORS.hateem.name,
        photo: 'showroom',
        years: [
          {
            year: 'Сегодня',
            // `AUTHORS.hateem.jobTitle` ("Business Development Director"), as `guides.ru.ts` writes it.
            body: 'Директор по развитию бизнеса, RUN APPAREL. Отвечает за работу с брендами-партнёрами, расчёт себестоимости OEM/ODM, 3D-макеты до пошива и запуск программ под собственной маркой в Сиалкоте.',
          },
        ],
        scope:
          'Автор руководств RUN APPAREL по себестоимости производства, выбору страны пошива и 3D-согласованию до образца.',
      },
    ],
    run: {
      before: 'Члены семьи',
      // The post is in English only: the link opens it from both languages.
      link: { name: 'основывают RUN APPAREL', href: '/journal/why-we-started-run-apparel' },
      after: `, чтобы заниматься одеждой отдельно от спортивного инвентаря. ${RELATIONSHIP_RU} RUN APPAREL создана для спортивных брендов, команд, корпоративных программ и фитнес-организаций. Сегодня ею руководит четвёртое поколение семьи.`,
    },
    balls: {
      note: 'Старый кожаный футбольный мяч. Год изготовления неизвестен.',
      body: 'Мы и сейчас делаем футбольные мячи. Их сшивают в нашем собственном цехе, работу которого контролирует Независимая ассоциация по мониторингу детского труда (IMAC).',
    },
  },
  whatWeMake: {
    heading: 'Что мы делаем.',
    lead: 'Мы делаем не только спортивную одежду, и всё — по единому стандарту.',
    links: [
      { name: 'Командная форма', href: '/custom-teamwear-manufacturer', id: 'teamwear' },
      { name: 'Футбольная форма', href: '/custom-football-kit-manufacturer', id: 'football-kits' },
      { name: 'Одежда для фитнеса', href: '/custom-activewear-manufacturer', id: 'activewear' },
      {
        name: 'Повседневная одежда',
        href: '/private-label-casual-wear-manufacturer',
        id: 'casual-wear',
      },
      { name: 'Верхняя одежда', href: '/custom-outerwear-manufacturer', id: 'outerwear' },
      { name: 'Футбольные мячи', href: '/custom-soccer-ball-manufacturer', id: 'soccer-balls' },
    ],
    also: {
      lead: 'Мы делаем и',
      link: { name: 'спортивные аксессуары', href: '/custom-sports-accessories-manufacturer' },
    },
  },
  linePages: {
    lead: 'У некоторых линий есть своя страница:',
    links: [
      {
        name: 'форма для американского футбола',
        href: '/custom-american-football-uniform-manufacturer',
      },
      {
        name: 'легинсы и спортивные бюстгальтеры',
        href: '/custom-leggings-and-sports-bra-manufacturer',
      },
      { name: 'худи и спортивные костюмы', href: '/custom-hoodie-and-tracksuit-manufacturer' },
      { name: 'одежда с сублимацией', href: '/custom-sublimation-sportswear-manufacturer' },
      { name: 'заказы малыми партиями', href: '/low-moq-sportswear-manufacturer' },
    ],
    close: '.',
  },
  certificates: {
    heading: 'Аудиты и сертификаты',
  },
  order: {
    heading: 'Первый заказ: объём и сроки.',
    lead: `Стандартная минимальная партия — ${STANDARD_MINIMUM} шт. на модель. Первый заказ можно начать с пробной партии в ${factValue('Minimum')} шт. на модель.`,
    steps: [
      { title: 'Ваш образец', body: SAMPLE_TIME_RU },
      { title: 'Вы его утверждаете', body: '' },
      { title: 'Ваш заказ', body: LEAD_TIME_RU },
      { title: 'Отгрузка', body: SHIPS_TO_RU },
    ],
  },
  crossLink: { name: 'Посмотрите, как это делается', href: '/inside-the-factory' },
}

/**
 * `ENVIRONMENTAL_LINES`: the environmental policy's four commitment lines, read from the Russian
 * policy's own list, so the two Russian pages can never disagree.
 */
const ENVIRONMENTAL_LINES_RU: readonly string[] = (() => {
  const policy = POLICIES_RU.find((entry) => entry.path === '/policies/environmental')
  const commit = policy?.sections.find((section) => section.id === 'commit')
  const list = commit?.blocks.find((block) => block.kind === 'list')
  return list?.kind === 'list' ? list.items : []
})()

/** The /inside-the-factory page's words. */
export const FACTORY_PAGE_RU: Widen<typeof FACTORY_PAGE> = {
  path: '/inside-the-factory',
  title: 'Внутри фабрики: производство в Сиалкоте',
  description: `Раскрой, печать, пошив, контроль качества и упаковка на площади ${ruFigure(FLOOR)} кв. м в Сиалкоте; около 83% электроэнергии — от солнца. Пять этапов, пять проверок.`,
  /** The hero's mono label, built from the shared address constant as the English builds it. */
  label: `[ ${POSTAL_ADDRESS.street} · ${POSTAL_ADDRESS.locality} · ${COUNTRY_NAME} ]`,
  hero: {
    heading: 'Внутри',
    accent: 'фабрики',
    subtitle:
      'Каждый заказ проходит пять этапов, и на каждом этапе есть своя контрольная точка. Так шьётся спортивная одежда под вашим брендом.',
  },
  walkthrough: {
    heading: 'Пять этапов. Пять контрольных точек.',
    stages: [
      {
        title: 'Подготовка к производству и планирование',
        body: 'Мы обсуждаем ваши задачи, создаём виртуальный прототип, подбираем сертифицированные материалы и вместе утверждаем образец.',
        badge: 'Техническое задание (ТЗ, техпакет) утверждено.',
        photos: ['showroom'],
      },
      {
        title: 'Подготовка и закупка материалов',
        body: 'Поступающую ткань проверяют на устойчивость окраски, усадку и прочность на разрыв, а затем проводят её предварительную обработку — прежде чем что-либо попадёт в цех.',
        badge: 'Материалы допущены в цех.',
        photos: ['lab', 'gsm-cutter'],
      },
      {
        title: 'Раскрой и первичная обработка',
        // The owner's choice of 2026-11-06 (see `aboutPages.ts`): no percentage of fabric used.
        body: 'Программа раскладки размещает лекала так, чтобы использовать как можно больше ткани, а наш раскройный цех кроит по ним детали на автоматическом раскройном комплексе или ножом.',
        badge: 'Точность размеров подтверждена.',
        photos: ['cutting'],
      },
      {
        title: 'Сборка, отделка и персонализация',
        body: 'Изделия шьются оверлочными, распошивальными и плоскими (флэтлок) швами, укрепляются и проходят отделку. Сублимационная печать и точная вышивка добавляют индивидуальное оформление.',
        badge: 'Качество сборки подтверждено.',
        photos: ['stitching', 'sewing-machine', 'screen-printing', 'embroidery'],
      },
      {
        title: 'Контроль качества, упаковка и отгрузка',
        body: 'Каждая партия проверяется на линии и ещё раз на финальной инспекции по AQL. Готовые изделия проходят испытания стиркой: на усадку, устойчивость окраски к стирке и внешний вид после стирки. Затем — доработка, этикетки и записи для прослеживаемости, а обратная связь помогает постоянно улучшать процесс.',
        badge: 'Партия принята, отгрузка разрешена.',
        photos: ['inspection', 'final-check', 'tagging', 'packing'],
      },
    ],
    policyLinks: ['/policies/health-and-safety', '/policies/quality', '/policies/labor-rights'],
    close: {
      text: 'Эти пять этапов проходят на одной площадке, в шести зданиях. Шаги, которые вы проходите как заказчик, от первого сообщения до отгрузки, описаны в руководстве',
      linkName: 'Как устроен заказ одежды под ваш бренд',
      href: '/guides/how-a-private-label-order-works',
    },
  },
  /** Decorative, aria-hidden; the same words appear as the stage titles. */
  marquee: ['ПОДГОТОВКА', 'МАТЕРИАЛЫ', 'РАСКРОЙ', 'СБОРКА', 'КОНТРОЛЬ И УПАКОВКА'],
  gallery: {
    heading: 'Пройдитесь по цеху.',
    sets: [
      { label: 'Раскрой', photos: ['cutting'] },
      { label: 'Печать', photos: ['screen-printing'] },
      { label: 'Вышивка', photos: ['embroidery'] },
      { label: 'Пошив', photos: ['stitching', 'sewing-machine', 'sewing-closeup'] },
      {
        label: 'Контроль качества',
        photos: [
          'inspection',
          'hand-inspection',
          'final-check',
          'lab',
          'gsm-cutter',
          'specimen-rack',
        ],
      },
      { label: 'Упаковка', photos: ['tagging', 'packing'] },
      { label: 'Здание', photos: ['exterior'], full: true },
    ],
  },
  howWeRunIt: {
    label: '[ РАДИ ЛУЧШЕГО ЗАВТРА ]',
    heading: 'Как мы ведём дело',
    stat: 'Около 83%',
    statWords: 'электроэнергии фабрики дают солнечные панели на нашей крыше',
    // The policy's own solar line is left out here, as in English: the stat above says it.
    lines: ENVIRONMENTAL_LINES_RU.filter((line) => !line.startsWith('Солнечные панели на крыше')),
    link: { name: 'Наша экологическая политика', href: '/policies/environmental' },
  },
  verification: {
    label: '[ ПРОВЕРКА ДОКУМЕНТОВ И ОТК ]',
    heading: 'Как проверить наши документы',
    lead: 'До заказа можно проверить регистрацию нашей компании и узнать, на кого оформлен каждый аудит и сертификат, а итоговый лист инспекции вы получите до отгрузки.',
    checks: [
      {
        title: 'Регистрация компании в SECP',
        body: 'Запросите у нас CUIN — наш регистрационный номер в Комиссии по ценным бумагам и биржам Пакистана (SECP). Онлайн-запись SECP по этому номеру на сайте eServices показывает зарегистрированное название, дату регистрации и то, действует ли компания. Поиск по названию на сайте SECP — другой инструмент: он проверяет, свободно ли название.',
      },
      {
        title: 'Регистрация в SEDEX и аудит SMETA',
        body: 'Наша родственная компания DURUS INDUSTRIES зарегистрирована в SEDEX и прошла аудит SMETA, а мы шьём одежду в её зданиях.',
      },
      {
        title: 'Сертификаты поставщиков по запросу',
        body: 'У RUN APPAREL нет собственных сертификатов или аудитов на своё имя. Сертификаты фабрик и поставщиков — ISO 9001, OEKO-TEX и GRS, а также аудиты amfori BSCI — предоставляются вместе с выбранной тканью.',
      },
    ],
    sampleAql: {
      heading: 'Пример сводки финальной инспекции AQL (обезличенный)',
      note: 'Типовая структура итогового листа инспекции, который передаётся до разрешения отгрузки; данные заказчика и номера партий скрыты.',
      columns: {
        checkpoint: 'Контрольная точка',
        standard: 'Проверяемый стандарт',
        outcome: 'Условие выпуска',
      },
      rows: [
        {
          checkpoint: 'Схема выборки',
          standard: 'ISO 2859-1 / ANSI Z1.4, общий уровень инспекции II',
          outcome: 'Выборка по всем размерам и цветам партии',
        },
        {
          checkpoint: 'Допуски по дефектам',
          standard: 'Критические 0 · Значительные AQL 2.5 · Мелкие AQL 4.0',
          outcome: 'В пределах допуска до разрешения упаковки',
        },
        {
          checkpoint: 'Обмеры и пошив',
          standard: 'Утверждённая таблица промеров техпакета и проверка швов',
          outcome: 'Проверены оверлочные, распошивальные и плоские швы',
        },
        {
          checkpoint: 'Испытания ткани и стиркой',
          standard: 'Усадка, устойчивость окраски к стирке, внешний вид после стирки',
          outcome: 'Лабораторная проверка по утверждённому стандарту пройдена',
        },
        {
          checkpoint: 'Маркировка, упаковка и прослеживаемость',
          standard: 'Ярлыки по уходу, размерники, учёт коробов, прослеживаемость партии',
          outcome: 'Партия принята, отгрузка разрешена',
        },
      ],
    },
    links: [
      {
        name: 'Вопросы о проверке и сертификации',
        href: '/faq/quality-and-certifications#verify-records',
      },
      { name: 'Руководство по инспекции AQL', href: '/guides/aql-inspection' },
    ],
  },
  crossLink: { name: 'Наша история с 1889 года', href: '/about' },
}

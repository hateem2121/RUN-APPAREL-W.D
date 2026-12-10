import type { DiagramWords } from './guideDiagrams'
import type { GuideDiagram } from './guides'

/**
 * The Russian words of the guides' diagrams (`guideDiagrams.ts` says what each draws and from which
 * source). Same panels, same keys and codes; each heading is the Russian guide's own name for the
 * class or method (the class tables of the stitch guide, the seven methods of the printing guide),
 * so the drawing and its section use one word.
 */
export const DIAGRAM_WORDS_RU: Readonly<Record<GuideDiagram, DiagramWords>> = {
  'stitch-classes': {
    caption:
      'Шесть классов стежков, схемы по ISO 4915. Классы с 100 по 400 показаны сбоку вдоль шва, 500 и 600 — поперёк шва. Простая линия — игольная нить, цветная — любая другая нить.',
    panels: [
      {
        key: '100',
        tag: '100',
        heading: ['Цепной стежок с одной', 'игольной нитью'],
        note: ['Одна нить образует петли', 'сама с собой на изнанке'],
      },
      {
        key: '200',
        tag: '200',
        heading: ['Ручной стежок'],
        note: ['Одна нить проходит', 'сквозь ткань и обратно'],
      },
      {
        key: '300',
        tag: '300',
        heading: ['Челночный стежок'],
        note: ['Игольная и челночная нити', 'переплетаются внутри ткани'],
      },
      {
        key: '400',
        tag: '400',
        heading: ['Многониточный', 'цепной стежок'],
        note: ['Петли игольной нити держит', 'нить петлителя снизу'],
      },
      {
        key: '500',
        tag: '500',
        heading: ['Оверлочный стежок'],
        note: ['Петли нити обходят', 'край ткани'],
      },
      {
        key: '600',
        tag: '600',
        heading: ['Плоский (распошивальный)', 'цепной стежок'],
        note: ['Нити закрывают обе', 'поверхности ткани'],
      },
    ],
  },
  'seam-classes': {
    caption:
      'Каждый класс швов в поперечном сечении слоёв, по таблице классов ISO 4916. Волнистый конец значит, что ткань продолжается; прямой конец — срез.',
    panels: [
      {
        key: '1',
        tag: 'ISO 1 · ASTM SS',
        heading: ['Стачной'],
        note: ['Слои лежат друг на друге,', 'срезы вместе'],
      },
      {
        key: '2',
        tag: 'ISO 2 · ASTM LS',
        heading: ['Накладной'],
        note: ['Два слоя перекрываются', 'на разных уровнях'],
      },
      {
        key: '3',
        tag: 'ISO 3 · ASTM BS',
        heading: ['Окантовочный'],
        note: ['Полоса перегнута', 'через срез ткани'],
      },
      {
        key: '4',
        tag: 'ISO 4 · ASTM FS',
        heading: ['Плоский'],
        note: ['Два среза сведены', 'встык'],
      },
      {
        key: '5',
        tag: 'ISO 5 · ASTM OS',
        heading: ['Декоративный'],
        note: ['Один слой, в шве', 'нет среза'],
      },
      {
        key: '6',
        tag: 'ISO 6 · ASTM EF',
        heading: ['Обработка края'],
        note: ['Один слой, обработанный', 'по срезу'],
      },
      {
        key: '7',
        tag: 'ISO 7',
        heading: ['Пришивание отдельных', 'деталей'],
        note: ['Отдельная деталь', 'на одном слое'],
      },
      {
        key: '8',
        tag: 'ISO 8',
        heading: ['Однослойная конструкция'],
        note: ['Одна полоса со срезами', 'с двух сторон, подогнута'],
      },
    ],
  },
  'print-layers': {
    caption:
      'Где находится каждый принт: схематичный поперечный разрез ткани. Цветная часть — принт.',
    panels: [
      {
        key: 'screen',
        heading: ['Шелкография'],
        note: ['Краска продавлена через', 'сетку на ткань'],
      },
      {
        key: 'sublimation',
        heading: ['Сублимационная печать'],
        note: ['Краситель переходит', 'в само волокно'],
      },
      {
        key: 'dtf',
        heading: ['DTF (печать на плёнку)'],
        note: ['Краска и клей с плёнки', 'прижаты поверх ткани'],
      },
      {
        key: 'dtg',
        heading: ['DTG (прямая печать', 'по ткани)'],
        note: ['Краска печатается прямо', 'и впитывается в волокна'],
      },
      {
        key: 'vinyl',
        heading: ['Термотрансферная плёнка'],
        note: ['Вырезанная плёнка', 'прижата поверх ткани'],
      },
      {
        key: 'embroidery',
        heading: ['Вышивка'],
        note: ['Нить прошита', 'сквозь ткань'],
      },
      {
        key: 'special',
        heading: ['Спецэффектные краски'],
        note: ['Например, объёмная краска', 'поднимается рельефом'],
      },
    ],
  },
}

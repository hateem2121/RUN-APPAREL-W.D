import type { Family } from './families'

/**
 * Russian twin of `families.ts`: same shape (one entry per family, same field names); translate
 * prose only.
 *
 * ⚠️ A FAMILY'S ENGLISH `name` IS THE PRODUCTS COLLECTION'S `category`, MATCHED BY STRING EQUALITY,
 * and its `slug` is a public address, so neither changes; these are the words shown in their place.
 * `FAMILY_NAMES_RU` is keyed by that English `name`, `FAMILY_TEXT_RU` and `FAMILY_PHOTO_ALT_RU` by
 * `slug`, with `Family`'s own field names.
 */

export const FAMILY_NAMES_RU: Readonly<Record<string, string>> = {
  Sportswear: 'Спортивная одежда',
  'Teamwear & Uniforms': 'Командная форма и униформа',
  'Casual Wear': 'Повседневная одежда',
  Outerwear: 'Верхняя одежда',
  'Sports Accessories': 'Спортивные аксессуары',
}

/** The home page card's line and the words over its list, by family slug. */
export const FAMILY_TEXT_RU: Readonly<
  Record<string, { readonly body: Family['body']; readonly listLabel: string }>
> = {
  sportswear: {
    body: 'Спортивная экипировка для тренировочных нагрузок и дней соревнований.',
    listLabel: 'Назначение',
  },
  'teamwear-uniforms': {
    body: 'Форма для команд, униформа для персонала и комплекты в едином стиле — большими партиями.',
    listLabel: 'Назначение',
  },
  'casual-wear': {
    body: 'Вещи на каждый день — по тому же стандарту пошива.',
    listLabel: 'В ассортименте',
  },
  outerwear: {
    body: 'Слои для любой погоды, рассчитанные на движение, а не только на защиту.',
    listLabel: 'В ассортименте',
  },
  'sports-accessories': {
    body: 'Детали, которые завершают комплект.',
    listLabel: 'В ассортименте',
  },
}

/**
 * The words of the cards' lists, by the English word the admin holds (Site Settings, `familyLists`);
 * approved by the owner on 24 Dec 2026. A word missing here is shown in English, marked as English.
 */
export const FAMILY_LIST_RU: Readonly<Record<string, string>> = {
  'Gym & training': 'Фитнес и тренировки',
  Running: 'Бег',
  'Yoga & pilates': 'Йога и пилатес',
  Athleisure: 'Атлейжер',
  'Outdoor & hiking': 'Туризм и походы',
  'Combat sports': 'Единоборства',
  Soccer: 'Футбол',
  'American football': 'Американский футбол',
  'Tennis and pickleball': 'Теннис и пиклбол',
  Cycling: 'Велоспорт',
  Training: 'Тренировки',
  'Water sports': 'Водные виды спорта',
  Basketball: 'Баскетбол',
  Rugby: 'Регби',
  Cricket: 'Крикет',
  Baseball: 'Бейсбол',
  Volleyball: 'Волейбол',
  Hockey: 'Хоккей',
  'Hoodies & sweatshirts': 'Худи и свитшоты',
  'Tracksuits & joggers': 'Спортивные костюмы и джоггеры',
  'Polos & T-shirts': 'Поло и футболки',
  Shorts: 'Шорты',
  'Loungewear sets': 'Домашние комплекты',
  Windbreakers: 'Ветровки',
  Puffers: 'Дутые куртки',
  Leather: 'Кожа',
  Fleece: 'Флис',
  Softshell: 'Софтшелл',
  'Rain jackets': 'Дождевики',
  'Gilets & vests': 'Жилеты',
  'Bomber & track jackets': 'Бомберы и олимпийки',
  Parkas: 'Парки',
  'Varsity jackets': 'Куртки варсити',
  'Soccer balls': 'Футбольные мячи',
  'Bags & backpacks': 'Сумки и рюкзаки',
  'Caps & headwear': 'Кепки и головные уборы',
  Socks: 'Носки',
  Gloves: 'Перчатки',
}

/** `FAMILY_PHOTOS`' alt text, by family slug. */
export const FAMILY_PHOTO_ALT_RU: Readonly<Record<string, string>> = {
  'sports-accessories': 'Синий сетчатый рюкзак RUN, рядом с ним чёрный и красный.',
}

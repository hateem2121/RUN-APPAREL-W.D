import { FACTS, STANDARD_MINIMUM } from './companyFacts'

/**
 * Russian twin of `pageDescriptions.ts`: same shape, the same names with `_RU`; translate prose
 * only.
 *
 * Each description stays within `MAX_PAGE_DESCRIPTION` (160) and the home title within the 60
 * characters a result shows whole. `WHAT_WE_ARE` returns English words, so its Russian is written
 * here; both minimums are read from `companyFacts.ts` (`STANDARD_MINIMUM` and `FACTS`).
 */
const FIRST_ORDER_MINIMUM =
  FACTS.find((entry) => entry.label.startsWith('Minimum order'))?.value ?? ''

export const HOME_TITLE_RU = 'RUN APPAREL | Контрактный пошив спортивной одежды СТМ'

export const HOME_DESCRIPTION_RU =
  'RUN APPAREL — контрактное производство спортивной одежды оптом в Пакистане: форма, фитнес, верхняя одежда, аксессуары СТМ. ' +
  `От ${STANDARD_MINIMUM} шт., пробный заказ — ${FIRST_ORDER_MINIMUM} шт.`

/** `WHAT_WE_ARE`, in the case the sentence needs. */
const WHAT_WE_ARE_RU = 'производителем спортивной одежды под вашим брендом в Сиалкоте, Пакистан'

export const CONTACT_DESCRIPTION_RU = `Свяжитесь с RUN APPAREL, ${WHAT_WE_ARE_RU}. Мы отвечаем в течение 24 часов.`

export const PRODUCTS_DESCRIPTION_RU =
  'Вся одежда RUN APPAREL в 3D. Поверните изделие, посмотрите, как оно сшито, и проверьте принт до отправки образца.'

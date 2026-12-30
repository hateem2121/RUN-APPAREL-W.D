/**
 * The Russian catalogue name of each garment type, keyed by the exact English type (the products'
 * own words, as the English pages print them), in the English list's order. Short, as a Russian
 * apparel catalogue prints them: cycling bibs are «велотрусы с лямками», soccer is «футбол» and
 * American football «американский футбол»; «джерси» is neuter, as the other Russian files use it.
 */
export const GARMENT_TYPE_RU: Readonly<Record<string, string>> = {
  'Cropped Long-Sleeve Tee': 'Укороченный лонгслив',
  'Cropped Training Top': 'Укороченный тренировочный топ',
  'High-Support Sports Bra': 'Спортивный бюстгальтер с высокой поддержкой',
  // The two ball types, added 28 Nov 2026: missing, they left three Russian ball pages titled in English.
  'Match and Training Soccer Ball': 'Матчевый и тренировочный футбольный мяч',
  // "Pro" went on 24 Dec 2026 (owner): an official FIFA match needs a marked ball, and Kaizen has no mark.
  'Match Soccer Ball': 'Матчевый футбольный мяч',
  "Men's American Football Jersey": 'Мужское джерси для американского футбола',
  "Men's American Football Uniform": 'Мужская форма для американского футбола',
  "Men's Cycling Bib Shorts": 'Мужские велотрусы с лямками',
  "Men's Full-Zip Tracksuit": 'Мужской спортивный костюм на молнии',
  "Men's Full-Zip Training Top": 'Мужская тренировочная кофта на молнии',
  "Men's Half-Zip Fleece Pullover": 'Мужской флисовый пуловер с молнией до груди',
  "Men's Half-Zip Polo Shirt": 'Мужское поло с молнией до груди',
  "Men's Hybrid Puffer Jacket": 'Мужская гибридная стёганая куртка',
  "Men's Insulated Commuter Suit": 'Мужской утеплённый костюм для города',
  "Men's Leather Utility Jacket": 'Мужская кожаная куртка-утилити',
  "Men's Long-Sleeve Training Jersey": 'Мужское тренировочное джерси с длинным рукавом',
  "Men's Longline Softshell Jacket": 'Мужская удлинённая куртка софтшелл',
  "Men's Mock-Neck Sweatshirt": 'Мужской свитшот с воротником-стойкой',
  "Men's Sherpa Fleece Jacket": 'Мужская флисовая куртка шерпа',
  "Men's Sleeveless Training Vest": 'Мужская тренировочная майка',
  "Men's Softshell Jacket": 'Мужская куртка софтшелл',
  "Men's Softshell Tech Jacket": 'Мужская техническая куртка софтшелл',
  "Men's Tracksuit": 'Мужской спортивный костюм',
  "Men's Training Pants": 'Мужские тренировочные брюки',
  "Men's Training Pullover": 'Мужской тренировочный пуловер',
  'Neoprene Wetsuit': 'Неопреновый гидрокостюм',
  'Oversized T-Shirt': 'Футболка свободного кроя',
  'Polo-Collar Soccer Jersey': 'Футбольное джерси с воротником-поло',
  // Until the CMS says "Match Soccer Ball" (see above).
  'Pro Match Soccer Ball': 'Профессиональный матчевый футбольный мяч',
  'Quarter-Zip Running Shirt': 'Беговая футболка с короткой молнией',
  'Raglan Soccer Tee': 'Футбольная футболка реглан',
  'Soccer Jersey': 'Футбольное джерси',
  'Soccer Training Pants': 'Футбольные тренировочные брюки',
  'Sublimated Windbreaker Jacket': 'Ветровка с сублимационной печатью',
  Sweatshirt: 'Свитшот',
  'Tennis Bra and Skirt Set': 'Теннисный комплект: топ-бра и юбка',
  'Tennis and Pickleball Shirt': 'Футболка для тенниса и пиклбола',
  'Training Bib (Scrimmage Vest)': 'Тренировочная манишка',
  'Training Soccer Ball': 'Тренировочный футбольный мяч',
  'V-Neck Soccer Jersey': 'Футбольное джерси с V-образным вырезом',
  "Women's American Football Jersey": 'Женское джерси для американского футбола',
  "Women's Compression Yoga Tights": 'Женские компрессионные легинсы для йоги',
  "Women's Crop Hoodie": 'Женское укороченное худи',
  "Women's Crop Top and Flared Pants Set": 'Женский комплект: топ и расклешённые брюки',
  "Women's Crop Top and Shorts Set": 'Женский комплект: кроп-топ и шорты',
  "Women's Cropped Puffer Jacket": 'Женская укороченная стёганая куртка',
  "Women's Cycling Skinsuit": 'Женский стартовый велокомбинезон',
  "Women's Polo Lounge Set": 'Женский комплект для отдыха с поло',
  "Women's Ribbed Crop Top": 'Женский укороченный топ в рубчик',
  "Women's Tennis Dress": 'Женское теннисное платье',
  "Women's Yoga Tights": 'Женские легинсы для йоги',
  "Women's Zip-Up Sports Vest": 'Женский спортивный жилет на молнии',
}

/**
 * Shorter Russian types for a garment page's TITLE only (owner, 29 Nov 2026: "titles only").
 * Measured as Googlebot that day: seven Russian main-colour pages had titles of 63-69 characters
 * with the colour and the brand already dropped, because the name and the type are never the part
 * dropped (`pageTitle.ts`). The full names above stay where the website prints them, on the home
 * and guide cards; a garment page names its type only in its title. A short form drops the man's
 * «Мужской» the product name already implies, or says the same in fewer words. Alphabetical.
 */
export const GARMENT_TYPE_RU_TITLE: Readonly<Record<string, string>> = {
  'High-Support Sports Bra': 'Бюстгальтер с высокой поддержкой',
  "Men's American Football Jersey": 'Джерси для американского футбола',
  "Men's American Football Uniform": 'Форма для американского футбола',
  "Men's Full-Zip Training Top": 'Тренировочная кофта на молнии',
  // «полумолния» is not a dictionary word (LanguageTool flagged it, PR #510); this keeps the meaning.
  "Men's Half-Zip Fleece Pullover": 'Флисовый пуловер, молния до груди',
  "Men's Long-Sleeve Training Jersey": 'Тренировочное джерси с длинным рукавом',
  "Women's American Football Jersey": 'Женское джерси, американский футбол',
}

/** A garment type's Russian name for a page title: the short one where there is one. */
export function garmentTypeRuTitle(english: string): string | undefined {
  return GARMENT_TYPE_RU_TITLE[english] ?? GARMENT_TYPE_RU[english]
}

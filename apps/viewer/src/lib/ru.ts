// Viewer-only Cyrillic companions and stand-ins (6 @font-face rules): imported here instead of
// main.tsx so Vite emits a lazy ru-*.css chunk loaded by loadRussian() before root.render() on
// /ru/products/* routes, keeping English index.html and index-*.css free of Cyrillic CSS and the
// 3 CMS-only headline .woff2 files.
import '@run-apparel/ui/cyrillic-viewer.css'
import {
  ballTitleColourRu,
  ballTitleNameRu,
  buildContextualWhatsAppUrlRu,
  buildMailtoUrlRu,
  buildWhatsAppUrlRu,
  CHROME_RU,
  CRASHED_ENQUIRY_RU,
  FAMILY_RU,
  garmentTypeRuTitle,
  picturedColourRu,
  picturedNameRu,
  PRODUCT_LINE_LABELS_RU,
  ruFooter,
  specGroupsRu,
  translateSpecPartRu,
  UNAVAILABLE_ENQUIRY_RU,
  UNREACHABLE_ENQUIRY_RU,
  viewerDataRu,
} from '@run-apparel/shared'
import type { RussianPack } from './locale'
import { WORDS_RU } from './words.ru'

/**
 * THE RUSSIAN GARMENT PAGE'S WORDS, AS ONE CHUNK (2026-11-16). `main.tsx` imports this file
 * dynamically, and only on `/ru/products/…`, so an English page's script holds none of it
 * (`lib/locale.ts` says why, with the measurement).
 */
export const RU_PACK: RussianPack = {
  words: WORDS_RU,
  chrome: CHROME_RU,
  footerLine: ruFooter,
  familyName: (english) => FAMILY_RU[english] ?? english,
  // For the page title only: the short title form where there is one (owner, 29 Nov 2026).
  garmentType: (english) => garmentTypeRuTitle(english) ?? english,
  viewerData: viewerDataRu,
  ballTitleName: ballTitleNameRu,
  ballTitleColour: ballTitleColourRu,
  picturedName: picturedNameRu,
  picturedColour: picturedColourRu,
  productLineLabel: (path, english) => PRODUCT_LINE_LABELS_RU[path] ?? english,
  specGroups: specGroupsRu,
  translateSpecPart: translateSpecPartRu,
  buildMailtoUrl: buildMailtoUrlRu,
  buildWhatsAppUrl: buildWhatsAppUrlRu,
  buildContextualWhatsAppUrl: buildContextualWhatsAppUrlRu,
  unreachableEnquiry: UNREACHABLE_ENQUIRY_RU,
  crashedEnquiry: CRASHED_ENQUIRY_RU,
  unavailableEnquiry: UNAVAILABLE_ENQUIRY_RU,
}

import { picturedColourRu, picturedName, picturedNameRu } from '@run-apparel/shared'

/**
 * A garment and one of its colours, named in the page's language.
 *
 * 29 Nov 2026 (AI-mistake audit): the website built "<name> in <colour>" in English for both
 * languages, in two components — 400 hidden gallery labels on 7 Russian pages and the home
 * showcase's poster — and showed the CMS's English "Studio render: <name> in <colour>" on 109
 * Russian cards. The viewer already says these in Russian (`apps/viewer/src/lib/words.ru.ts`:
 * `dialogName`, `studioRenderAlt`); `garmentColour.test.ts` holds the website's words equal to its.
 */
export function garmentColour(
  name: string,
  colour: string,
  ru: boolean,
  /** A ball's picture says it is a ball (owner, 24 Dec 2026): "KAIZEN soccer ball in Orange". */
  garmentType?: string,
): string {
  return ru
    ? `${picturedNameRu(name, garmentType)}, расцветка ${picturedColourRu(colour, garmentType)}`
    : `${picturedName(name, garmentType)} in ${colour}`
}

/**
 * A studio render's words for a Russian page. An English page keeps the alt typed in the CMS,
 * which can say more than the name and colour; the Russian page has only these two to go on.
 */
export function studioRenderAltRu(name: string, colour: string, garmentType?: string): string {
  return `${garmentColour(name, colour, true, garmentType)}: студийный рендер`
}

/**
 * A product picture's alt on a Russian page: a render as the viewer says one, a poster as the
 * garment and its colour. Both are typed in the CMS by one formula ("Studio render: <name> in
 * <colour>", "<name> in <colour>"), so nothing typed is lost; a photo's free-text alt is not a
 * product picture and never comes here.
 */
export function productPictureAltRu(
  name: string,
  colour: string,
  kind: 'render' | 'poster',
  garmentType?: string,
): string {
  return kind === 'render'
    ? studioRenderAltRu(name, colour, garmentType)
    : garmentColour(name, colour, true, garmentType)
}

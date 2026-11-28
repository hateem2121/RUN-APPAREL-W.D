import archivoHeadline from '@run-apparel/ui/fonts/archivo-latin-860-122.woff2'
import cormorantCyrillic from '@run-apparel/ui/fonts/cormorant-italic-500-cyrillic.woff2'
import robotoFlexHeadline from '@run-apparel/ui/fonts/roboto-flex-cyrillic-860-122.woff2'
import archivoCaps from '@run-apparel/ui/fonts/archivo-latin-860-122-caps.woff2'
import serifPunctuation from '@run-apparel/ui/fonts/instrument-serif-italic-punctuation.woff2'
import serifLatin from '@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2'
import type { Locale } from '../../lib/locale'

/**
 * ⚠️ THE NO-SWAP HEADLINES' FONTS, ASKED FOR IN THE PAGE'S <head> (look-and-feel audit, 28 Nov 2026;
 * owner's decision that day: "load the headline font early and keep the no-jump rule").
 *
 * The guide, legal, family and not-found headlines draw "Archivo Optional" and "Instrument Serif
 * Optional" (`font-display: optional`, site.css "The guide headlines never swap"), so they can
 * never jump. But a font declared in a stylesheet is only asked for once that stylesheet has
 * arrived and the headline is laid out, which on a first visit is after the moment `optional`
 * allows: measured on the live site, `CSS.getPlatformFontsForNode` found Arial + Georgia in the
 * `h1` of every such page, 5 of 5 loads, fast and slowed; locally on slow 4G 2 of 2 on each of the
 * 15 affected pages checked. web.dev's "Prevent layout shifting and flashes of invisible text by
 * preloading optional fonts": since Chrome 83 a PRELOADED optional font holds the first render
 * until it arrives or about 100ms pass, so the headline is drawn in the brand font from the start
 * and still never swaps.
 *
 * Small files, because the window is short: preloading the 62 KB variable Archivo still missed it
 * on slow 4G on every such page, so the sans is one fixed cut at the headline's weight and width
 * (`packages/ui/scripts/cut-archivo.py`: 14,616 B, and 6,492 B for the Cyrillic companion). The
 * serif is the Latin file (preload ignores `unicode-range`, so naming latin-ext would download it
 * for letters a headline rarely has). A Russian page asks for the two Cyrillic companions
 * (`packages/ui/src/cyrillic.css`) and, in place of the two Latin files, two subsets of them with only
 * what its headlines draw besides Cyrillic: capitals, digits and punctuation (6,084 + 6,556 B). With
 * the full Latin files, four preloads did not fit the window on slow 4G: the last one in line missed. Each
 * import is the URL the stylesheet's `url()` builds to (measured: both gave `/_next/static/media/
 * archivo-latin-wdth-100-125.2msm5_9yhm1n4.woff2`), so the preload IS the download the face uses.
 * `crossOrigin="anonymous"` because a font is always fetched in CORS mode (MDN, rel=preload) and a
 * preload in another mode is fetched twice.
 *
 * ⚠️ <link> ELEMENTS, NOT `preload()` FROM react-dom. `preload()` became an HTTP `Link` header,
 * which Next caps: on a Russian page the two Cyrillic hints did not fit, and were then in neither
 * the header nor the HTML (measured on /ru/privacy, 28 Nov 2026). React places these in <head>.
 *
 * Not by the root not-found page either: Next renders that page into every page as a fallback, so
 * its preload reached the home page too (`headlineFonts.test.ts` exempts it and says so).
 *
 * Rendered by each component that draws a no-swap headline, never by the layout: the home,
 * products, contact and about headlines swap from stand-ins sized to them, and the layout's own
 * comment records a preload costing those pages first paint (68ms, 2026-09-05).
 * `headlineFonts.test.ts` fails when a headline uses `hero-guide`, `hero-legal`, `hero-family` or
 * `hero-notfound` in a file that does not render this.
 */
export function HeadlineFonts({ locale = 'en' }: { locale?: Locale }) {
  const files =
    locale === 'ru'
      ? [robotoFlexHeadline, cormorantCyrillic, archivoCaps, serifPunctuation]
      : [archivoHeadline, serifLatin]
  return files.map((href) => (
    <link
      key={href}
      rel="preload"
      href={href}
      as="font"
      type="font/woff2"
      crossOrigin="anonymous"
    />
  ))
}

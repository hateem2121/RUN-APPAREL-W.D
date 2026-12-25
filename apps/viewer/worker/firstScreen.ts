import {
  askAboutGarmentPath,
  buildMailtoUrl,
  buildMailtoUrlRu,
  buildWhatsAppUrl,
  buildWhatsAppUrlRu,
  CHROME_EN,
  CHROME_RU,
  FAMILY_RU,
  isBall,
  type Locale,
  type ViewerApiSuccess,
  viewerDataRu,
} from '@run-apparel/shared'
import { seamPictureUrl } from '../src/lib/garmentContour'
import { placeholderAsset } from '../src/lib/placeholder'
import { SITE_ORIGIN } from '../src/lib/siteLinks'
import { WORDS_EN } from '../src/lib/words'
import { WORDS_RU } from '../src/lib/words.ru'

/**
 * THE GARMENT PAGE'S FIRST SCREEN, DRAWN BY THE PAGE FILE ITSELF (owner, 18 Dec 2026, theme F of the
 * 17 Dec visual audit: "Page first").
 *
 * WHY. The page waited for the app's code before it showed anything but "PREPARING…". Measured
 * 18 Dec on the live `rxps/wine`, Chrome's Slow 4G (562.5 ms, 1.44 Mbps) and a 4x slower processor,
 * 3 runs each: the name and the picture appeared at 3.28–3.54 s on a phone and 3.53–3.84 s on a
 * computer, whose opening screen left at 4.20–4.38 s. The waterfall said why: the page (20.7 KB,
 * with the garment's data) was in at 0.96 s, then 113 KB of the app's code and 100 KB of fonts
 * shared the line with the 41 KB picture, and the app drew nothing until all of it had run. The
 * page already carries the data (`personPayload.ts`) and every style (index.html inlines page.css),
 * so it can draw the name, the picture and the two contact buttons itself; the app replaces this
 * markup when it starts and the 3D arrives into the page, as on the website's home page.
 *
 * ⚠️ THE SAME CLASSES AS THE APP'S PAGE, SO NOTHING MOVES WHEN IT TAKES OVER. A subset: the bar's
 * wordmark and phone contact link, the name line over the garment (phones), the stage and its
 * picture, the name and buttons beside the garment (computers), the name under it (tablets) and the
 * phone's contact bar. `page.css` shows each where the app's page shows it (`.first-screen`).
 * `e2e/firstScreen.spec.ts` holds the app's page to these positions.
 *
 * ⚠️ ONLY WHERE THE STAGE WOULD SHOW THIS PICTURE: a garment with a 3D file and a poster, exactly
 * the case `posterPreload` preloads it for. Anything else keeps the opening screen.
 */
export function firstScreenMarkup(data: ViewerApiSuccess, lang: Locale): string {
  const payload = lang === 'ru' ? viewerDataRu(data) : data
  const { product, selectedColourway: colour, colourways, siteSettings } = payload
  const separate = product.variantMode === 'separate-glb-per-colour'
  const has3D = Boolean(separate ? colour.glbUrl : product.glbUrl)
  const poster = placeholderAsset(colour, product)
  if (!has3D || !poster?.url) return ''

  const ru = lang === 'ru'
  const w = ru ? WORDS_RU : WORDS_EN
  const c = ru ? CHROME_RU : CHROME_EN
  const site = (path: string) =>
    `${SITE_ORIGIN}${ru ? (path === '/' ? '/ru' : `/ru${path}`) : path === '/' ? '' : path}`
  const enquiry = {
    productName: product.productName,
    productCode: product.productCode,
    colourName: colour.displayName,
  }
  const noun = product.category === 'Sports Accessories' ? 'product' : 'garment'
  const ask = site(askAboutGarmentPath(product.slug, colour.slug))
  const whatsapp = (ru ? buildWhatsAppUrlRu : buildWhatsAppUrl)(
    siteSettings.whatsappNumber,
    enquiry,
  )
  const mailto = (ru ? buildMailtoUrlRu : buildMailtoUrl)(siteSettings.email, enquiry)
  const contactLabel = c.navLinks[c.navLinks.length - 1]?.label ?? ''
  const index = Math.max(
    0,
    colourways.findIndex((each) => each.slug === colour.slug),
  )
  const category = ru ? (FAMILY_RU[product.category.trim()] ?? product.category) : product.category
  const description =
    (ru && product.shortDescriptionRu) || product.shortDescription || w.developmentReference
  const englishOnRussian = ru && !product.shortDescriptionRu && Boolean(product.shortDescription)

  // ProductIdentityFields. Beside the garment, index.html's first script measures where the three
  // lines end and adds "Read more" (its words here), as ProductIdentity.tsx will.
  const identity = (clamped: boolean) =>
    '<div class="product-info__labels">' +
    `<span class="label">[ ${text(category.toUpperCase())} / <span translate="no">${text(product.productCode)}</span> ]</span>` +
    `<span class="label product-info__colour">[ ${text(w.colourwayCount)} ${String(index + 1).padStart(2, '0')} / ${text(colour.displayName.toUpperCase())}${isBall(product.garmentType) ? '\u00a0' : ' '}]</span>` +
    '</div>' +
    `<h1 class="display display--hero" translate="no">${accentFirst(product.productName)}</h1>` +
    `<p class="product-info__statement"${clamped ? ` id="first-screen-statement" data-clamped="" data-more="${attr(w.readMore)}"` : ''}${englishOnRussian ? ' lang="en"' : ''}>${text(description)}</p>` +
    `<p class="product-info__colour-note">${text(w.colourwaysAreExamples)}</p>`
  // ColourwayTabs as a picture of itself: choosing a colour needs the app.
  const colours =
    '<section class="colourways is-inview" aria-hidden="true">' +
    `<p class="colourways__name">${nameParts(colour.displayName)}</p>` +
    '<div class="colourways__list">' +
    colourways
      .map(
        (each) =>
          `<span class="colourway-tab" aria-selected="${each.slug === colour.slug}">` +
          (each.hexSwatch
            ? `<span class="colourway-tab__swatch" style="background: ${attr(each.hexSwatch)}"></span>`
            : '') +
          `<span class="colourway-tab__label">${nameParts(each.displayName)}</span></span>`,
      )
      .join('') +
    '</div></section>'
  const askButton = `<a class="btn btn--primary contact__ask" href="${attr(ask)}">${text(w.askAbout(noun))}</a>`
  const whatsappButton = (place: string) =>
    `<a class="btn btn--ghost" href="${attr(whatsapp)}" target="_blank" rel="noopener noreferrer" data-contact-place="${place}">${text(w.whatsappUs)}<span aria-hidden="true"> ↗</span><span class="visually-hidden"> ${text(c.footer.newTab)}</span></a>`
  const size =
    poster.width && poster.height ? ` width="${poster.width}" height="${poster.height}"` : ''

  return (
    '<div class="page first-screen" data-first-screen="">' +
    '<header class="notch-shell"><div class="notch-strip" aria-hidden="true"></div><div class="notch">' +
    `<a class="notch__wordmark" href="${attr(site('/'))}" translate="no">${text(siteSettings.temporaryWordmark)}</a>` +
    `<nav class="notch__nav" aria-label="${attr(c.navLabel)}">` +
    // The menu opens only once the app runs: its box, so the bar is the app's width.
    '<span class="notch__menu-btn" aria-hidden="true"><span class="notch__icon"><span class="notch__icon-line"></span><span class="notch__icon-line"></span><span class="notch__icon-line"></span></span></span>' +
    // The menu's links as Header.tsx draws them, Contact last (owner, 18 Dec 2026); closed until the
    // app, and the switch's box empty until then.
    '<div class="notch__menu" popover="auto">' +
    c.navLinks
      .slice(0, -1)
      .map(
        ({ href, label }) =>
          `<a class="nav-link" href="${attr(`${SITE_ORIGIN}${href}`)}"${href === (ru ? '/ru/products' : '/products') ? ' aria-current="true"' : ''}>${text(label)}</a>`,
      )
      .join('') +
    c.menuLinks
      .map(
        ({ href, label }) =>
          `<a class="nav-link nav-link--menu" href="${attr(`${SITE_ORIGIN}${href}`)}">${text(label)}</a>`,
      )
      .join('') +
    `<a class="nav-link" href="${attr(ask)}">${text(contactLabel)}</a>` +
    '<span class="theme-toggle" aria-hidden="true"></span>' +
    '</div></nav></div></header>' +
    '<main id="main-content"><div class="stage-block">' +
    `<p class="stage-block__title" aria-hidden="true" translate="no"><span class="stage-block__title-name">${text(product.productName)}</span> <span class="stage-block__title-code">· ${text(product.productCode)}</span></p>` +
    `<div class="first-screen__panel"><section class="stage" aria-label="${attr(w.productReference)}"><div class="stage__inner"><div class="stage__canvas">` +
    // The stage's own request (address AND mode), so the preload in the head is its one download.
    `<img class="stage__placeholder" src="${attr(seamPictureUrl(poster.url))}" crossorigin="anonymous" alt="" fetchpriority="high"${size}>` +
    // The controls row is always drawn and holds its height while empty (page.css `.stage__plinth`).
    '</div><div class="stage__plinth"></div></div></section></div>' +
    `<div class="stage__aside"><section class="product-info product-info--aside">${identity(true)}</section>` +
    colours +
    `<div class="stage__contact">${askButton}${whatsappButton('garment-top')}<a class="btn btn--ghost" href="${attr(mailto)}" data-contact-place="garment-top">${text(w.emailUs)}</a></div></div>` +
    // The phone bar's room: a hidden copy that wraps as the bar does, at any text size (page.css).
    `<div class="action-bar first-screen__bar-room" aria-hidden="true" inert>${askButton}${whatsappButton('garment-bar')}</div>` +
    `</div><div class="content"><section class="product-info">${identity(false)}</section></div></main>` +
    `<aside class="action-bar" aria-label="${attr(w.contactBarLabel)}">${askButton}${whatsappButton('garment-bar')}</aside>` +
    '</div>'
  )
}

/** `headingWithAccent(name, 'first')` (SerifAccent.tsx) as markup. */
function accentFirst(name: string): string {
  const words = name.trim().split(/\s+/)
  if (words.length < 2) return text(name)
  const [accent, ...rest] = words
  return `<span class="serif-accent">${text((accent ?? '').toLowerCase())}</span> ${text(rest.join(' '))}`
}

/** `ColourName` and `nameParts` (ColourwayTabs.tsx) as markup; firstScreen.test.ts holds them equal. */
function nameParts(name: string): string {
  const parts = name.split(/\s*\/\s*/)
  return parts
    .map((part, i) => (i < parts.length - 1 ? `${part} /` : part))
    .map((part) => `<span class="colourway-tab__part">${text(part)}</span>`)
    .join(' ')
}

function text(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function attr(value: string): string {
  return text(value).replace(/"/g, '&quot;')
}

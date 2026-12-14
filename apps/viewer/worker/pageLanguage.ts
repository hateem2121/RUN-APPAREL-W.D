import { garmentPathPrefix, type Locale, RU_GARMENT_PATH_PREFIX } from '@run-apparel/shared'
import { RUSSIAN_ASSETS } from './russianAssets'

/**
 * THE RUSSIAN GARMENT PAGE'S SHELL (owner, 2026-11-16: `/ru/products/<product>/<colour>`).
 *
 * The viewer ships ONE `index.html`, written in English. A Russian page must not reach a browser
 * or a robot declaring `lang="en"`: a screen reader would read the Russian words with English
 * rules, and Yandex and Google would take the page's language from it. So a Russian page's shell
 * is rewritten here, on every request, a person's as well as a robot's; the app then sets the
 * garment's own title as it does in English (App.tsx).
 *
 * ⚠️ AN HTMLRewriter SELECTOR THAT MATCHES NOTHING IS A SILENT NO-OP (viewer-headers rule), so
 * `pageLanguage.test.ts` asserts that every tag rewritten here is still in `index.html`.
 */

/** The page's language, from its address. */
export function pageLanguage(pathname: string): Locale {
  return garmentPathPrefix(pathname) === RU_GARMENT_PATH_PREFIX ? 'ru' : 'en'
}

/** `og:locale` for each language: `en_US` as index.html and the website's cards, `ru_RU` as the Russian site's. */
export const OG_LOCALE: Readonly<Record<Locale, string>> = { en: 'en_US', ru: 'ru_RU' }

/** The shell's generic words in Russian, the floor until the garment's own replace them. */
export const RU_SHELL = {
  // The preloader's three lines, as `WORDS_RU` has them (pageLanguage.test.ts holds them equal):
  // until 29 Nov 2026 index.html's English stood on every Russian page until the script drew.
  preloaderSentence: 'Загружаем 3D-модель изделия.',
  preloaderLabel: '[ 3D-МОДЕЛЬ ИЗДЕЛИЯ ]',
  preloaderStatus: 'Готовим…',
  noscriptText:
    'Для просмотра этой 3D-модели изделия нужен JavaScript. Включите его, чтобы увидеть изделие, или свяжитесь с\u00a0RUN APPAREL:',
  noscriptContactUrl: 'https://wear-run.com/ru/contact',
  noscriptContactLabel: 'wear-run.com/ru/contact',
  title: 'RUN APPAREL\u00a0— 3D-модель изделия',
  description:
    'RUN APPAREL\u00a0— интерактивная 3D-модель изделия для B2B-партнёров. Поворачивайте, приближайте и\u00a0смотрите расцветки.',
} as const

const RU_NOSCRIPT_HTML =
  '<main><p style="margin: 2rem; max-width: 36rem; font: 1rem/1.5 system-ui, sans-serif">' +
  `${RU_SHELL.noscriptText} <a href="${RU_SHELL.noscriptContactUrl}">${RU_SHELL.noscriptContactLabel}</a>.` +
  '</p></main>'

/** The tags this file rewrites, by selector: `pageLanguage.test.ts` checks each is in index.html. */
export const SHELL_SELECTORS = [
  'html',
  'title',
  'meta[name="description"]',
  'meta[property="og:locale"]',
  '.preloader__inner > .visually-hidden',
  '.preloader__inner > .label',
  '.preloader__status',
  'noscript',
] as const

/**
 * Preload hints for the lazy Russian bundle (`src/lib/ru.ts` and its stylesheet).
 *
 * Appended into `<head>` only on Russian HTML responses so the browser downloads
 * `ru-*.js` and `ru-*.css` alongside `index-*.js` instead of waiting for `index-*.js`
 * to execute `loadRussian()`.
 */
export function russianAssetPreloads(
  assets: { readonly js: string; readonly css: string } = RUSSIAN_ASSETS,
): string {
  return (
    `<link rel="modulepreload" crossorigin href="${assets.js}" />` +
    `<link rel="preload" as="style" crossorigin href="${assets.css}" />`
  )
}

/**
 * Attaches the Russian shell rewrites and optional `<head>` markup to an `HTMLRewriter`
 * so a single streaming pass handles both language rewriting and per-request head injection.
 */
export function applyPageLanguage(
  rewriter: HTMLRewriter,
  lang: Locale,
  extraHeadMarkup = '',
): HTMLRewriter {
  const headMarkup = (lang === 'ru' ? russianAssetPreloads() : '') + extraHeadMarkup
  if (lang === 'ru') {
    rewriter
      .on('html', {
        element(el) {
          el.setAttribute('lang', 'ru')
        },
      })
      .on('title', {
        element(el) {
          el.setInnerContent(RU_SHELL.title)
        },
      })
      .on('meta[name="description"]', {
        element(el) {
          el.setAttribute('content', RU_SHELL.description)
        },
      })
      .on('meta[property="og:locale"]', {
        element(el) {
          el.setAttribute('content', OG_LOCALE.ru)
        },
      })
      .on('.preloader__inner > .visually-hidden', {
        element(el) {
          el.setInnerContent(RU_SHELL.preloaderSentence)
        },
      })
      .on('.preloader__inner > .label', {
        element(el) {
          el.setInnerContent(RU_SHELL.preloaderLabel)
        },
      })
      .on('.preloader__status', {
        element(el) {
          el.setInnerContent(RU_SHELL.preloaderStatus)
        },
      })
      .on('noscript', {
        element(el) {
          el.setInnerContent(RU_NOSCRIPT_HTML, { html: true })
        },
      })
  }
  if (headMarkup) {
    rewriter.on('head', {
      element(el) {
        el.append(headMarkup, { html: true })
      },
    })
  }
  return rewriter
}

/**
 * A Russian page's shell: `lang="ru"`, `og:locale`, the generic title and description, the
 * preloader copy, the `<noscript>` notice in Russian, and preload links for the Russian bundle.
 * An English page passes through untouched, byte for byte (unless `extraHeadMarkup` is provided).
 */
export function withPageLanguage(response: Response, lang: Locale, extraHeadMarkup = ''): Response {
  if (lang === 'en' && !extraHeadMarkup) return response
  if (response.status === 204 || response.status === 304) return response
  if (!(response.headers.get('content-type') ?? '').includes('text/html')) return response
  return applyPageLanguage(new HTMLRewriter(), lang, extraHeadMarkup).transform(response)
}

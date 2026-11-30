'use client'

import { DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { IntentLink as Link } from '../../components/site/IntentLink'

/**
 * The Russian section's crash page (audit WEB-12, 30 Nov 2026). Until then only
 * `(frontend)/error.tsx` existed, and it cannot reach these pages: `(ru)` is a ROOT layout of its
 * own (`layout.tsx` beside this file), and Next 16.4.6's `error.md` says an `error.js` wraps the
 * pages and nested layouts below it, never a root layout's siblings in another group. So a server
 * error on /ru/... showed Next's plain English screen to a Russian visitor.
 *
 * It is `(frontend)/error.tsx` in Russian, and the same rules hold, for the same reasons:
 * - it renders inside the Russian layout, so the Russian header and footer stay;
 * - `DEFAULT_SITE_SETTINGS`, never the CMS: this must survive the outage that caused it;
 * - the button calls `retry()` (re-fetch and re-render), never `reset()`, which re-renders the
 *   same failed data (site check-up, 2026-10-22);
 * - the error's text never reaches the page (`src/errorPages.test.ts`).
 * The words reuse the site's own Russian (the products button is `ui.ru.ts`'s) and are string
 * constants, not JSX text, on purpose: `scripts/check-russian-text.mjs` reads a JSX sentence only
 * when it fits on one line with no `{…}` beside it, so the headline and the lede written in the
 * markup were never sent to the checker (found 30 Nov 2026). As strings it reads every one.
 */
const WORDS = {
  label: '[ Ошибка · Что-то пошло не так ]',
  heading: 'Страница не загрузилась.',
  headingAccent: 'Попробуйте ещё раз.',
  lede: 'Сбой произошёл на нашей стороне, а не на вашей. Обычно помогает повторная попытка. Если не поможет, напишите нам, и мы пришлём то, что вы искали.',
  retry: 'Попробовать ещё раз',
  products: 'Смотреть изделия в 3D',
  email: 'Или напишите нам на почту:',
} as const

/** Keeps a short accent on one line, as `&nbsp;` does in the English page. */
const unbroken = (text: string) => text.replaceAll(' ', '\u00a0')

export default function RussianSiteError({ retry }: { error: Error; retry: () => void }) {
  return (
    <section className="site-hero">
      <div className="blueprint site-hero__grid" aria-hidden="true" />
      <div className="site-container">
        <p className="label">{WORDS.label}</p>
        <h1 className="display display--hero">
          {WORDS.heading} <span className="serif-accent">{unbroken(WORDS.headingAccent)}</span>
        </h1>
        <p className="site-lede">{WORDS.lede}</p>
        <div className="site-actions">
          <button className="btn btn--primary" type="button" onClick={() => retry()}>
            {WORDS.retry}
          </button>
          <Link className="btn btn--ghost" href="/ru/products">
            {WORDS.products}
          </Link>
        </div>
        <p className="site-lede">
          {WORDS.email}{' '}
          <a className="prose__link" href={`mailto:${DEFAULT_SITE_SETTINGS.email}`}>
            {DEFAULT_SITE_SETTINGS.email}
          </a>
        </p>
      </div>
    </section>
  )
}

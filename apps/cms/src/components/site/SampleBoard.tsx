import '../../app/(frontend)/samples.css'
import { t } from '../../lib/i18n/ui'
import type { Locale } from '../../lib/locale'
import type { Sample } from '../../lib/samples'
import { garmentPagesFor } from '../../lib/seo'
import { IntentLink as Link } from './IntentLink'
import { SectionHeading } from './SectionHeading'

/**
 * The sample card on a buyer page: what its garments are made of, seen and not described (D75).
 *
 * ⚠️ NO SCRIPT. A sample is the browser's own modal dialog, opened by its button's `command` in the
 * server's HTML (docs/DECISION-UI-LIBRARIES.md, "The first exception"): it opens before the page's scripts
 * run, keeps Tab inside, closes on Escape and on a tap outside, and gives focus back. A browser without
 * button commands opens it by `popovertarget`, as a popover that does not keep Tab inside (D77). The large
 * picture is `loading="lazy"` inside a closed card, so it is asked for only when its sample opens.
 */
export function SampleBoard({
  samples,
  fits = [],
  total,
  guideTitle,
  locale = 'en',
}: {
  samples: readonly Sample[]
  /** How its garments sit, drawn (`fits.ts`); one that none of them has is left out. */
  fits?: readonly Sample[]
  /** The garments counted: "7 of 9". */
  total: number
  guideTitle: (path: string) => string
  locale?: Locale
}) {
  const worn = fits.filter((fit) => fit.count > 0)
  if (samples.length + worn.length === 0) return null
  const ru = locale === 'ru'
  const tiles = (list: readonly Sample[]) => (
    <ul className="samples">
      {list.map((sample) => (
        <SampleTile
          key={sample.id}
          sample={sample}
          count={
            ru ? `${sample.count} из ${total} изделий` : `${sample.count} of ${total} products`
          }
          guideTitle={guideTitle(sample.guide)}
          locale={locale}
        />
      ))}
    </ul>
  )
  return (
    <section className="site-section site-section--tight" data-site-reveal>
      <div className="site-container">
        <div className="section-head">
          <SectionHeading>
            {ru ? (
              <>
                Из чего <span className="serif-accent">это&nbsp;сделано.</span>
              </>
            ) : (
              <>
                What they are <span className="serif-accent">made&nbsp;of.</span>
              </>
            )}
          </SectionHeading>
          <p className="site-lede">
            {t(
              locale,
              'Materials and methods named on the products above. Tap one to see it large.',
            )}
          </p>
        </div>
        {tiles(samples)}
        {worn.length > 0 ? (
          <>
            <h3 className="samples__title">{t(locale, 'How they fit')}</h3>
            {tiles(worn)}
          </>
        ) : null}
      </div>
    </section>
  )
}

/** One sample and the card it opens, on a buyer page and in a guide (`GuidePage.tsx`). */
export function SampleTile({
  sample,
  count,
  guideTitle,
  locale,
}: {
  sample: Sample
  /** "7 of 9 products"; a guide counts no garments. */
  count?: string
  /** The words of the link to the sample's guide; none on that guide itself. */
  guideTitle?: string
  locale: Locale
}) {
  const id = `sample-${sample.id}`
  // The large picture says what it is; the tile's says nothing, its button being named beside it.
  const described = locale === 'ru' ? `Изображение: ${sample.name}` : `Picture of ${sample.name}`
  const picture = (width: number, alt = '') =>
    sample.photo ? (
      // biome-ignore lint/performance/noImgElement: pre-built files; next/image cannot resize on Workers (PhotoStage.tsx)
      <img
        className="sample__picture"
        src={`/materials/${sample.id}-${width}.webp`}
        width={width}
        height={width}
        alt={alt}
        loading="lazy"
        decoding="async"
      />
    ) : (
      <span className="sample__picture sample__gap">{t(locale, 'Photo needed')}</span>
    )
  return (
    <li>
      <button
        type="button"
        className="sample"
        popoverTarget={id}
        {...{ command: 'show-modal', commandfor: id }}
      >
        {picture(320)}
        <span className="sample__name">{sample.name}</span>
        {count ? <span className="sample__count">{count}</span> : null}
      </button>
      <dialog
        className="sample-card"
        id={id}
        popover="auto"
        aria-labelledby={`${id}-name`}
        {...{ closedby: 'any' }}
      >
        {/* The press outside, for Safari 26.2 to 27.2: it opens the modal and does not know `closedby`. */}
        <button
          type="button"
          className="sample-card__outside"
          tabIndex={-1}
          aria-hidden="true"
          popoverTarget={id}
          popoverTargetAction="hide"
          {...{ command: 'close', commandfor: id }}
        />
        {/* The focus lands here, in lower case so React writes the attribute out: on the link under the picture,
            a phone held sideways opened the card at its foot. Chromium takes it on a child only (D77). */}
        <div className="sample-card__body" tabIndex={-1} {...{ autofocus: '' }}>
          {picture(640, described)}
          <h3 className="sample-card__name" id={`${id}-name`}>
            {sample.name}
          </h3>
          {/* The count opens onto its garments, closed until asked: the count is the words. */}
          {count && sample.named ? (
            <details className="sample-card__garments">
              <summary>{count}</summary>
              <ul>
                {sample.named.map((garment) =>
                  garment.slug && garment.defaultColourSlug ? (
                    <li key={garment.slug}>
                      <a
                        href={`${garmentPagesFor(locale)}/${garment.slug}/${garment.defaultColourSlug}`}
                        translate="no"
                      >
                        {garment.productName}
                      </a>
                    </li>
                  ) : null,
                )}
              </ul>
            </details>
          ) : null}
          {sample.words ? <p>{sample.words}</p> : null}
          {guideTitle ? (
            // Tab puts the focus here first, and focus would fetch the whole guide for a mere look (D77).
            <Link className="prose__link" href={sample.guide} prefetch={false}>
              {guideTitle}
            </Link>
          ) : null}
          <button
            type="button"
            className="btn btn--ghost"
            popoverTarget={id}
            popoverTargetAction="hide"
            {...{ command: 'close', commandfor: id }}
          >
            {t(locale, 'Close')}
          </button>
        </div>
      </dialog>
    </li>
  )
}

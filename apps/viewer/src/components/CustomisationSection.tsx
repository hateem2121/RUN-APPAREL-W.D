import type { ViewerApiSuccess } from '@run-apparel/shared'
import { useId, useState } from 'react'
import { pageLocale } from '../lib/locale'
import { words } from '../lib/words'

/**
 * Open on a roomy screen, closed on a phone.
 *
 * ⚠️ IT WAS CLOSED EVERYWHERE UNTIL 2026-08-20, and what it hid is the clearest
 * explanation of the business on the page: the four steps from "share your
 * starting point" to "sample, refine and produce". For a buyer who has never
 * heard of this company that IS the pitch, and it sat behind a tap most visitors
 * never take, below the fold, at the end of a page they reached by scanning a
 * tag on a garment.
 *
 * Still collapsed on a phone. The four steps are ~550px of copy there, which
 * pushes the contact section — the only conversion path — that much further from
 * a thumb, and a phone visitor who wants the detail can ask for it. The trade
 * only pays where the height is free.
 *
 * ⚠️ READ ONCE, NOT SUBSCRIBED. This is the initial value of a `useState`, so a
 * visitor who opens or closes it keeps their choice, and one who rotates a tablet
 * mid-visit is not overridden mid-read. That is deliberate: a control that
 * reopens itself because the viewport changed is a control fighting its user.
 * `matchMedia` rather than `innerWidth` so it agrees with the 900px seam in
 * page.css by asking the same question the stylesheet does.
 */
function opensByDefault(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(min-width: 900px)').matches
}

export function CustomisationSection({ data }: { data: ViewerApiSuccess }) {
  const { product } = data
  const [open, setOpen] = useState(opensByDefault)
  const panelId = useId()
  const ru = pageLocale() === 'ru'
  const introRu = ru ? product.customisationIntroHtmlRu?.trim() : ''
  const introHtml = introRu || product.customisationIntroHtml
  const introFallbackEn = ru && !introRu && Boolean(product.customisationIntroHtml)
  const stepsRu = ru && product.customisationStepsRu?.length ? product.customisationStepsRu : null
  const steps = stepsRu ?? product.customisationSteps
  const stepsFallbackEn = ru && !stepsRu && product.customisationSteps.length > 0

  return (
    <section className="customise" aria-labelledby="customise-heading" data-reveal>
      {/*
        ⚠️ THE NUMBER IS WRITTEN ONCE (visual audit VA-39, 2026-10-02). It read "№02 —
        CUSTOMIZATION — №02", which looks like a typo, where the website's labels carry it once
        ("№02 — What we make"). Sentence case here, as the website writes its source: `.section-number`
        (packages/ui/src/base.css) sets `text-transform: uppercase`, so a visitor still sees capitals,
        and a screen reader gets the words as written rather than a shouted line (MDN, text-transform,
        read 2026-10-02: it changes the drawing, not the text). `sectionLabels.test.tsx` holds it.
      */}
      <p className="section-number">{words().customisationNumber}</p>
      <h2 id="customise-heading" className="display display--section display--grows">
        {words().fromIdeaTo[0]}
        <span className="serif-accent">{words().fromIdeaTo[1]}</span>.
      </h2>
      {introHtml ? (
        // The only writer is an authenticated CMS editor, and the HTML is produced
        // server-side by convertLexicalToHTML from a lexical document — never a raw
        // string a user typed. The realistic alternative, a lexical renderer in the
        // viewer bundle, would ship a parser to every QR scan to re-derive markup the
        // CMS already computed. The CSP is hash-locked (scripts/csp.mjs), so an
        // injected <script> here would not execute either.
        <div
          className="customise__intro"
          lang={introFallbackEn ? 'en' : undefined}
          // biome-ignore lint/security/noDangerouslySetInnerHtml: CMS-authored, serialised server-side — see above
          dangerouslySetInnerHTML={{ __html: introHtml }}
        />
      ) : (
        <p className="customise__intro">{words().customisationIntro}</p>
      )}
      {steps.length > 0 && (
        <>
          <button
            type="button"
            className="btn btn--ghost steps-toggle"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((value) => !value)}
          >
            {words().howWeBuild} <span aria-hidden="true">{open ? '−' : '+'}</span>
          </button>
          <div
            id={panelId}
            className={`steps-collapse${open ? ' steps-collapse--open' : ''}`}
            inert={open ? undefined : true}
          >
            <div className="steps">
              {steps.map((step) => (
                <div className="step" key={step.number}>
                  <span className="step__num">{String(step.number).padStart(2, '0')}</span>
                  <div lang={stepsFallbackEn ? 'en' : undefined}>
                    <h3 className="step__title">{step.title}</h3>
                    <p className="step__body">{step.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  )
}

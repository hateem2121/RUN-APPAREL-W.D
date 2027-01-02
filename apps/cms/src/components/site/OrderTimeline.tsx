import type { Locale } from '../../lib/locale'
import { OrderSteps } from './OrderSteps'
import { SectionHeading } from './SectionHeading'

/**
 * №04 "How an order works" (owner, 2026-09-29). Four phases, two steps each, every step marked
 * with who acts — the words are `lib/orderProcess.ts`, which says only what the owner confirmed.
 *
 * ⚠️ FOUR FULL-SCREEN STAGE CARDS, TWO STEPS TO A CARD (owner, option A3, 2026-10-15; D42), drawn
 * by `OrderSteps`, which the order guide draws too (Q41). The heading and its line come first, in
 * the page's column; the cards take the screen's whole width under them, outside the column, so
 * nothing has to stretch past it. Until D42 the heading stayed on the left while eight half-width
 * cards passed on the right.
 *
 * "Start with step 1", the button after the cards, went with D42 (owner, 2026-10-16): the hero's
 * "Start a conversation" and the page's closing ask under №05 already lead to the same form.
 */
export function OrderTimeline({ locale = 'en' }: { locale?: Locale } = {}) {
  const ru = locale === 'ru'
  return (
    <section className="site-section order-section">
      {/*
       * ⚠️ THE HEADING RISES IN, NOT THE SECTION (home page audit, 2026-10-17). On the section, the
       * 24px rise still ran while the first card was stopped, and a stopped card moves with a moved
       * ancestor, so the card drifted under the bar. As №01's (`AboutSection.tsx`).
       */}
      <div className="site-container" data-site-reveal>
        {/* The heading beside its line from 900px (`.section-head`, polish D1), as №02's is. */}
        <div className="section-head">
          <div className="section-head__title">
            {ru ? (
              <p className="section-number">№04 · Как проходит заказ</p>
            ) : (
              <p className="section-number">№04 · How an order works</p>
            )}
            <SectionHeading>
              {ru ? (
                <>
                  От эскиза <span className="serif-accent">до вашей двери.</span>
                </>
              ) : (
                <>
                  From a sketch <span className="serif-accent">to your&nbsp;door.</span>
                </>
              )}
            </SectionHeading>
          </div>
          <p className="site-lede">
            {ru
              ? 'Четыре этапа, восемь шагов — и вы всегда знаете, чей сейчас ход.'
              : 'Four stages, eight steps, and you always know whose move it is.'}
          </p>
        </div>
      </div>
      <OrderSteps locale={locale} />
    </section>
  )
}

'use client'

import { LOOM_MARK_BANDS, LOOM_MARK_PATHS, LOOM_MARK_VIEWBOX } from '@run-apparel/shared'
import { useEffect, useRef, useState } from 'react'
import {
  arrived,
  clientNavigationTarget,
  garmentNavigationTarget,
  MOTION_REST_AFTER_MS,
  NAV_PROGRESS_DELAY_MS,
  NAV_PROGRESS_GIVE_UP_MS,
  satinOrder,
  WEAVE_LIFT_MS,
  weavePicks,
  weaveSpread,
} from '../../lib/navProgress'

/**
 * A thin line at the top of the screen from a tap on a link inside the site until the next page
 * has arrived (site check-up #3, 2026-10-22: in-site taps waited 2.3–2.8 s with nothing moving).
 * lib/navProgress.ts has which taps count and why this is not loading.js.
 *
 * Decoration for the eye: hidden from screen readers, which Next's route announcer already tells
 * when the page changes. `data-state` drives site.css: absent (nothing), `loading`, `done`.
 *
 * T7, the woven tap (owner's pick, 29-30 Oct 2026; D51): with motion allowed, threads of the paper are
 * laid over the old page under the header, hold while the next page is on its way (S4 and words
 * after 1 s), and pass on through to show it. It replaces the line there; under reduced motion the
 * line stays, because nothing may move (D8). A tap on a garment card is a full cross-Worker page
 * load, which sets `data-kind="garment"` immediately on the top line and skips the weave so the
 * tapped card's picture stays visible for the MO3 view transition (CardOpening.tsx).
 */
export function NavProgress({ lang = 'en' }: { lang?: 'en' | 'ru' } = {}) {
  const [state, setState] = useState<'idle' | 'loading' | 'done'>('idle')
  const [kind, setKind] = useState<'garment' | null>(null)
  const timers = useRef<number[]>([])
  const weave = useRef<HTMLDivElement>(null)
  const [words, setWords] = useState('')

  useEffect(() => {
    let frame = 0
    const clear = () => {
      for (const id of timers.current) window.clearTimeout(id)
      timers.current = []
      cancelAnimationFrame(frame)
    }
    let laidAt = 0
    let ending = 0
    const layWeave = (to: URL) => {
      const el = weave.current
      if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return
      window.clearTimeout(ending)
      const picks = weavePicks(window.innerHeight)
      const { gap, total } = weaveSpread(picks)
      const rank = satinOrder(picks)
      const host = el.querySelector('.nav-weave__picks') as HTMLElement
      host.replaceChildren(
        ...Array.from({ length: picks }, (_, k) => {
          const pick = document.createElement('i')
          pick.className = k % 2 ? 'from-right' : 'from-left'
          pick.style.top = `${(k * 100) / picks}%`
          pick.style.height = `calc(${100 / picks}% + 2px)`
          pick.style.setProperty('--lay', `${Math.round((rank[k] ?? 0) * gap)}ms`)
          return pick
        }),
      )
      // The Russian section says only "Загрузка…": titleOf names a page from its English path.
      setWords(
        lang === 'ru'
          ? 'Загрузка…'
          : to.pathname === '/'
            ? 'Loading Home…'
            : `Loading ${titleOf(to.pathname)}…`,
      )
      el.removeAttribute('data-weave')
      el.removeAttribute('data-rest')
      void el.offsetWidth
      el.dataset.weave = 'cover'
      laidAt = performance.now() + total
      timers.current.push(
        window.setTimeout(() => {
          el.dataset.weave = 'hold'
        }, 1000),
        // The mark rests after five seconds of holding (C1, WCAG 2.2 SC 2.2.2); the words stay.
        window.setTimeout(() => {
          el.dataset.rest = 'true'
        }, 1000 + MOTION_REST_AFTER_MS),
      )
    }
    const liftWeave = () => {
      const el = weave.current
      if (!el?.dataset.weave) return
      // ⚠️ THE PAGE IS HERE, SO EVERY THREAD LETS GO AT ONCE (24 Dec 2026). They left one after another,
      // and only once all were laid: live, 0.47 s over a page that had arrived, 0.76 s at worst.
      // Threads still being laid go back the way they came; laid ones pass on through.
      el.dataset.weave = performance.now() < laidAt ? 'back' : 'lift'
      ending = window.setTimeout(() => el.removeAttribute('data-weave'), WEAVE_LIFT_MS + 20)
    }
    const finish = () => {
      clear()
      liftWeave()
      setState((now) => (now === 'loading' ? 'done' : 'idle'))
      timers.current.push(
        window.setTimeout(() => {
          setState('idle')
          setKind(null)
        }, 400),
      )
    }
    const reset = () => {
      clear()
      liftWeave()
      setState('idle')
      setKind(null)
    }
    const onClick = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest('a') : null
      const click = {
        defaultPrevented: event.defaultPrevented,
        button: event.button,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        anchor: anchor
          ? {
              href: anchor.href,
              target: anchor.target,
              hasDownload: anchor.hasAttribute('download'),
              inProductCard: Boolean(anchor.closest('.product-card')),
            }
          : null,
      }
      const here = new URL(window.location.href)
      const to = clientNavigationTarget(click, here)
      if (to) {
        clear()
        setKind(null)
        timers.current.push(
          // The weave waits like the line (12 Nov 2026, D1): a page that arrives sooner is never woven.
          window.setTimeout(() => layWeave(to), NAV_PROGRESS_DELAY_MS),
          window.setTimeout(() => setState('loading'), NAV_PROGRESS_DELAY_MS),
          window.setTimeout(finish, NAV_PROGRESS_GIVE_UP_MS),
        )
        // The address changes when Next commits the new page; watch for it once a frame.
        const watch = () => {
          if (arrived(to, new URL(window.location.href))) finish()
          else frame = requestAnimationFrame(watch)
        }
        frame = requestAnimationFrame(watch)
        return
      }
      const garmentTo = garmentNavigationTarget(click, here)
      if (!garmentTo) return
      clear()
      setKind('garment')
      setState('loading')
      timers.current.push(window.setTimeout(finish, NAV_PROGRESS_GIVE_UP_MS))
    }
    // Bubbling, not capture: by then `<Link>` has said whether it took the click.
    document.addEventListener('click', onClick)
    // Back and Forward finish whatever was running.
    window.addEventListener('popstate', finish)
    // Back-forward cache (bfcache) restoration clears any loading line left by a garment tap.
    window.addEventListener('pageshow', reset)
    return () => {
      clear()
      document.removeEventListener('click', onClick)
      window.removeEventListener('popstate', finish)
      window.removeEventListener('pageshow', reset)
    }
  }, [lang])

  return (
    <>
      <div
        className="nav-progress"
        aria-hidden="true"
        data-state={state === 'idle' ? undefined : state}
        data-kind={kind ?? undefined}
      />
      <div className="nav-weave" aria-hidden="true" ref={weave}>
        <div className="nav-weave__picks" />
        <div className="nav-weave__wait">
          <LoomMark />
          <span className="mono">{words}</span>
        </div>
      </div>
    </>
  )
}

/** The last part of an address, as a word: /inside-the-factory is "Inside the factory". */
function titleOf(pathname: string) {
  const word = (pathname.split('/').filter(Boolean).pop() ?? '').replaceAll('-', ' ')
  return word ? word[0]?.toUpperCase() + word.slice(1) : 'the page'
}

/** S4, as the garment pages draw it (apps/viewer WorkingBlock.tsx). */
function LoomMark() {
  return (
    <svg className="loom-mark" viewBox={LOOM_MARK_VIEWBOX} aria-hidden="true">
      <defs>
        <g id="nav-loom-m">
          {LOOM_MARK_PATHS.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        {LOOM_MARK_BANDS.map(([y, h], i) => (
          <clipPath id={`nav-loom-${i}`} key={y}>
            <rect
              className={`loom-mark__pick loom-mark__pick--${i}`}
              x="0"
              y={y}
              width="8000"
              height={h + 40}
            />
          </clipPath>
        ))}
      </defs>
      <use className="loom-mark__bed" href="#nav-loom-m" />
      {LOOM_MARK_BANDS.map(([y], i) => (
        <g clipPath={`url(#nav-loom-${i})`} key={y}>
          <use href="#nav-loom-m" />
        </g>
      ))}
    </svg>
  )
}

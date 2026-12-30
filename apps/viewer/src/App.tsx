import type { ViewerApiSuccess, ViewerColourway } from '@run-apparel/shared'
import {
  DEFAULT_SITE_SETTINGS,
  ballTitleName,
  garmentPageTitle,
  isBall,
  isViewerApiError,
  PAGE_TITLE_BRAND,
  type TrackerWindow,
  trackerEvent,
  viewerApiPath,
} from '@run-apparel/shared'
import {
  lazy,
  memo,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { ConsentBanner } from './components/ConsentBanner'
import { ContactClicks } from './components/ContactClicks'
import { ContactSection, GarmentSharePrintButtons, MobileActionBar } from './components/Contact'
import { CustomisationSection } from './components/CustomisationSection'
import { ProductFilm } from './components/ProductFilm'
import { GarmentTrail } from './components/GarmentTrail'
import { Header } from './components/Header'
import { LanguageNote } from './components/LanguageNote'
import { LazyPieceBoundary } from './components/LazyPieceBoundary'
import { Preloader } from './components/Preloader'
import { ProductPanel } from './components/ProductPanel'
import { RelatedGarments } from './components/RelatedGarments'
import { StageBand } from './components/StageBand'
import { RetiredNotice, UnavailableState, UnreachableState } from './components/States'
import { startActionBarHeight } from './lib/actionBarHeight'
import { track } from './lib/analytics'
import { type ViewerFetchFailure, ViewerFetchError, fetchViewerData } from './lib/api'
import { diagnostic } from './lib/diagnostic'
import { type EmbeddedPayload, takeEmbeddedPayload } from './lib/embeddedPayload'
import { type PictureRequest, pictureWaitLeft, waitForFirstPicture } from './lib/firstPicture'
import { isFocusUnclaimed } from './lib/focusHandoff'
import { PRELOADER_PICTURE_WAIT_MS } from './lib/motion'
import { currentRoute, onRouteChange, type Route, setColourwayUrl } from './lib/router'
import { reloadOnChunkFailure } from './lib/staleChunkReload'
import { useIdentityInAside } from './lib/useIdentityInAside'
import { chrome, garmentTypeName, russian } from './lib/locale'
import { words } from './lib/words'
import { usePrinting } from './lib/usePrinting'

type AppState =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  /**
   * ⚠️ NOT THE SAME STATE AS `unavailable`, since 2026-09-07 — audit FA-P-05/P-06.
   *
   * They were one state and one screen: a 500 from the CMS, a dropped connection
   * and a phone with no signal all rendered "THIS REFERENCE IS NO LONGER LIVE —
   * the QR code you scanned points to a garment we no longer show here". Measured
   * on the live site by forcing the API to 500, and again by going offline (the
   * service worker precaches the shell, so the page loads and only the payload is
   * missing). A buyer holding the garment was told it had been retired, and given
   * no way to try again.
   *
   * A 404 keeps `unavailable`, which is what that copy is true of.
   */
  | { kind: 'unreachable'; reason: ViewerFetchFailure }
  | {
      kind: 'ready'
      data: ViewerApiSuccess
      selected: ViewerColourway
      retiredNotice: string | null
    }

/**
 * Never let a retired colourway swap the garment silently.
 *
 * `retiredNotice` was `response.fallbackMessage ?? response.product.retiredMessage`,
 * and `??` only falls through on null/undefined — so an EMPTY STRING from the CMS
 * (the likeliest way a message goes missing: a field cleared rather than unset)
 * produced a falsy notice, `{retiredNotice && …}` rendered nothing, and the URL
 * was rewritten and a different colour shown with no explanation at all.
 *
 * The visitor scanned a QR code printed on a physical garment tag. Showing them a
 * different colourway without a word is the one outcome this whole fallback path
 * exists to prevent.
 */
/**
 * The focus target when the preloader leaves — the page wrapper, not `<main>`.
 * See the effect below for what moved and why, and `page.css` for the one rule
 * this id needs (`outline: none`, because nothing can focus it deliberately).
 */
const PAGE_TOP_ID = 'viewer-top'

/**
 * The retired-colour notice. The CMS holds it in English only, so a Russian page says it in its own
 * words (lib/words.ru.ts); an English one uses its own when the CMS has none.
 * `||`, not `??`, and deliberately: an empty string is the exact case being fixed here.
 */
const noticeFor = (response: ViewerApiSuccess) =>
  (russian() ? '' : response.fallbackMessage || response.product.retiredMessage) ||
  words().retiredNotice

/** A Russian page reads a ball's colours in Russian; every other page the data as it came. */
const inPageLanguage = (response: ViewerApiSuccess): ViewerApiSuccess =>
  russian()?.viewerData(response) ?? response

/**
 * In `<StrictMode>` React invokes lazy `useState` initializers twice synchronously. Because
 * `takeEmbeddedPayload()` removes `#viewer-payload` on the first read, we briefly retain the
 * consumed payload for the current microtask so the second StrictMode pass sees the same data,
 * then clear it immediately so retries, back/forward navigation, and subsequent tests fetch fresh.
 */
let strictModeEmbeddedCache: { apiPath: string; value: EmbeddedPayload } | null = null

interface InitialHydration {
  state: AppState
  crawlerCopy: boolean
  hydrated: boolean
  route: Route | null
  apiError: string | null
  retired: boolean
}

function readInitialHydration(): InitialHydration {
  const route = currentRoute()
  if (!route) {
    return {
      state: { kind: 'loading' },
      crawlerCopy: false,
      hydrated: false,
      route: null,
      apiError: null,
      retired: false,
    }
  }
  const apiPath = viewerApiPath(route.productSlug, route.colourSlug)
  let embedded = takeEmbeddedPayload(apiPath)
  if (embedded) {
    strictModeEmbeddedCache = { apiPath, value: embedded }
    const retained = embedded
    queueMicrotask(() => {
      if (strictModeEmbeddedCache?.value === retained) strictModeEmbeddedCache = null
    })
  } else if (strictModeEmbeddedCache?.apiPath === apiPath) {
    embedded = strictModeEmbeddedCache.value
  }
  if (!embedded) {
    return {
      state: { kind: 'loading' },
      crawlerCopy: false,
      hydrated: false,
      route,
      apiError: null,
      retired: false,
    }
  }
  const answer = embedded.payload
  if (isViewerApiError(answer)) {
    return {
      state: { kind: 'unavailable' },
      crawlerCopy: embedded.forRobot,
      hydrated: true,
      route,
      apiError: answer.error ?? 'unknown',
      retired: false,
    }
  }
  const response = inPageLanguage(answer)
  const retired = Boolean(response.requestedColourwayUnavailable)
  return {
    state: {
      kind: 'ready',
      data: response,
      selected: response.selectedColourway,
      retiredNotice: retired ? noticeFor(response) : null,
    },
    crawlerCopy: embedded.forRobot,
    hydrated: true,
    route,
    apiError: null,
    retired,
  }
}

const MemoConsentBanner = memo(ConsentBanner)
const MemoContactClicks = memo(ContactClicks)
const MemoLanguageNote = memo(LanguageNote)
const MemoGarmentTrail = memo(GarmentTrail)

/**
 * Shared chrome for the viewer's unavailable and unreachable screens: keeps site navigation,
 * the skip link, the cookie choice, and `garment-error` contact click tracking active even when
 * no garment payload is loaded.
 */
function ErrorPageShell({ children }: { children: ReactNode }) {
  return (
    <div className="page">
      <a className="skip-link" href="#main-content">
        {chrome().skipLink}
      </a>
      <MemoConsentBanner />
      <MemoContactClicks email={DEFAULT_SITE_SETTINGS.email} bootIfAccepted />
      <Header wordmark={DEFAULT_SITE_SETTINGS.temporaryWordmark} />
      {children}
    </div>
  )
}
const MemoProductFilm = memo(ProductFilm)
const MemoCustomisationSection = memo(CustomisationSection)
const MemoRelatedGarments = memo(RelatedGarments)

/*
 * ⚠️ THE FOOTER AND ITS STYLESHEETS LOAD LAZILY AS ONE CACHED CHUNK.
 * Keeping `footer.css` and `footer-prompt.css` out of `main.tsx` drops ~9,000 B raw (~2.3 KB gzip)
 * from every garment page's uncached HTML document and caches the footer under `/assets/*`.
 *
 * A missing Footer chunk reloads the page once (`reloadOnChunkFailure`) and never blanks the
 * garment page: `<LazyPieceBoundary piece="footer">` below catches any refused reload (guard hit,
 * offline, no storage) so the garment, specs and contact buttons stay usable. ONE shared promise
 * ensures preload + render share one request and at most one reload.
 */
let footerModule: Promise<typeof import('./components/Footer')> | undefined
const loadFooter = () => {
  footerModule ??= reloadOnChunkFailure('footer', import('./components/Footer'))
  return footerModule
}
const LazyFooter = lazy(() => loadFooter().then((m) => ({ default: m.Footer })))

export default function App() {
  const [initial] = useState<InitialHydration>(readInitialHydration)
  const [state, setState] = useState<AppState>(initial.state)
  const stateRef = useRef(state)
  stateRef.current = state
  const retiredTrackedRef = useRef(false)
  const apiErrorReportedRef = useRef(false)
  const loadControllerRef = useRef<AbortController | null>(null)
  const loadSeqRef = useRef(0)
  const cancelPendingLoad = useCallback(() => {
    loadSeqRef.current += 1
    loadControllerRef.current?.abort()
    loadControllerRef.current = null
  }, [])
  /*
   * No opening screen over a page that already shows the garment (owner, 18 Dec 2026, theme F):
   * the Worker drew the garment's name, picture and buttons into the page file
   * (worker/firstScreen.ts), so they are on screen while this code downloads, and this render
   * replaces them in place. Read before the first commit, while that markup is still in #root.
   */
  const [preloaderGone, setPreloaderGone] = useState(
    () => initial.state.kind === 'ready' && document.querySelector('[data-first-screen]') !== null,
  )
  // The opening screen leaves once the stage has its picture too (B2, lib/firstPicture.ts).
  const [pictureSettled, setPictureSettled] = useState(false)
  /**
   * Action glow on contact buttons (PostHog 3D lead-capture engagement cue).
   * Lights up after 8 seconds dwell on a 3D garment, or on the first 3D camera
   * interaction or colourway selection, whichever happens first.
   */
  const [actionGlow, setActionGlow] = useState(false)
  // `variantSwapReady` lived here until 2026-08-15. Its only consumer was the hover
  // thumbnail in <ColourwayTabs>, removed by owner decision; <Stage> still exposes
  // `onModelReadyChange` (optional) for the next thing that needs to know.
  const polishStarted = useRef(false)
  const loadedFor = useRef<string | null>(null)
  /**
   * Which column the product's name and description belong to.
   *
   * Called here, above every early return, because hooks must be. The value is
   * used far below in the ready branch, where the `.stage__aside` and `.content`
   * placements are two lines apart and the exclusivity between them is visible.
   *
   * ⚠️ NOT "is the layout two columns". A landscape phone IS two columns and is
   * still the wrong home for a paragraph — see `useIdentityInAside.ts` for the
   * 726px-band measurement that put the height clause in that query.
   *
   * Never while printing (polish F14, lib/usePrinting.ts): paper takes the one-column
   * arrangement whatever screen it is printed from, so page.css lays out one sheet, not two.
   */
  const printing = usePrinting()
  const identityInAside = useIdentityInAside() && !printing
  /**
   * Where the garment's facts go (polish D10, owner-approved 2026-10-03): the four corners of
   * the 3D window on every computer, which is exactly where the name and description sit beside
   * the garment, and under the description everywhere else. Not while the stage has no garment
   * (LA-16): then the window holds the picture and the notice, and the facts go under the stage.
   * ONE value, handed to both places, so the facts are drawn exactly once at every width.
   */
  const [stageFallback, setStageFallback] = useState(false)
  // A ball fills the window, and its 12 long facts covered the print (Kaizen, live, 2026-11-01):
  // an accessory lists its facts under the description at every width.
  const specsInCorners =
    identityInAside &&
    !stageFallback &&
    !(state.kind === 'ready' && state.data.product.category === 'Sports Accessories')
  /**
   * The page came from the Worker's copy for a search robot (the payload was embedded), so the
   * stage shows the garment's picture and fetches no 3D file (`PosterReason` 'crawler' says why).
   * Set once and never cleared: a colourway change keeps the visitor a robot.
   */
  const [crawlerCopy, setCrawlerCopy] = useState(initial.crawlerCopy)

  // Start fetching the footer chunk (JS + footer.css + footer-prompt.css) as soon as the app
  // mounts so Vite preloads it in parallel with the garment payload, before visitors scroll down.
  useEffect(() => {
    void loadFooter().catch(() => {})
  }, [])

  const load = useCallback(async () => {
    cancelPendingLoad()
    const seq = loadSeqRef.current
    const controller = new AbortController()
    loadControllerRef.current = controller

    const route = currentRoute()
    if (!route) {
      if (loadSeqRef.current !== seq) return
      if (loadControllerRef.current === controller) loadControllerRef.current = null
      setState({ kind: 'unavailable' })
      diagnostic('route-unparsed', { reason: window.location.pathname })
      return
    }
    try {
      // A search robot's page carries the payload already (src/lib/embeddedPayload.ts), so
      // its renderer never depends on the request Google's fetcher sometimes drops. A person's
      // page may too (2026-11-15, one request fewer before the picture); only a robot's copy
      // skips the 3D.
      const embedded = takeEmbeddedPayload(viewerApiPath(route.productSlug, route.colourSlug))
      if (embedded?.forRobot) setCrawlerCopy(true)
      const answer =
        embedded?.payload ??
        (await fetchViewerData(route.productSlug, route.colourSlug, controller.signal))
      if (controller.signal.aborted || loadSeqRef.current !== seq) return
      if (loadControllerRef.current === controller) loadControllerRef.current = null
      if (isViewerApiError(answer)) {
        setState({ kind: 'unavailable' })
        // A real product that will not load and a URL nobody ever published look
        // identical on screen. They must not look identical in the diagnostics.
        diagnostic('viewer-api-error', {
          product: route.productSlug,
          variant: route.colourSlug ?? '',
          reason: answer.error ?? 'unknown',
        })
        return
      }
      const response = inPageLanguage(answer)
      const retired = response.requestedColourwayUnavailable
      // Two different reasons to rewrite the URL, and only one of them is a
      // retirement. `retired` is "you asked for a colour that is gone"; a null
      // colourSlug is "/n001", where nothing was asked for and nothing is gone.
      // Both want the address bar to end up on a real, shareable colour path;
      // only the first wants the notice or the analytics event.
      if (retired || route.colourSlug === null) {
        // Silently normalise the URL to the valid default path — no redirect loops.
        setColourwayUrl(response.product.slug, response.selectedColourway.slug, true)
      }
      if (retired) {
        track('retired_colourway_fallback', { product: response.product.productCode })
      }
      setState({
        kind: 'ready',
        data: response,
        selected: response.selectedColourway,
        retiredNotice: retired ? noticeFor(response) : null,
      })
      if (loadedFor.current !== response.product.slug) {
        loadedFor.current = response.product.slug
        track('viewer_page_loaded', { product: response.product.productCode })
      }
    } catch (error) {
      if (controller.signal.aborted || loadSeqRef.current !== seq) return
      if (loadControllerRef.current === controller) loadControllerRef.current = null
      // The KIND decides which screen, and it is deliberately conservative:
      // anything that is not a recognised transport/server failure — malformed
      // JSON, a thrown parse error, a bug in here — is treated as `network`,
      // because "we could not load this, try again" is true of all of them and
      // "this garment is retired" is true of none.
      const reason: ViewerFetchFailure = error instanceof ViewerFetchError ? error.kind : 'network'
      setState({ kind: 'unreachable', reason })
      // Network failure, CORS, a 5xx, malformed JSON — all previously swallowed
      // whole. The visitor still gets a calm screen; the difference is that now
      // somebody can find out why they got it.
      diagnostic('viewer-load-failed', {
        product: route.productSlug,
        variant: route.colourSlug ?? '',
        failure: reason,
        reason: error instanceof Error ? error.message : String(error),
      })
    }
  }, [cancelPendingLoad])

  useEffect(() => {
    if (initial.hydrated) {
      if (initial.state.kind === 'unavailable' && initial.route) {
        if (!apiErrorReportedRef.current) {
          apiErrorReportedRef.current = true
          diagnostic('viewer-api-error', {
            product: initial.route.productSlug,
            variant: initial.route.colourSlug ?? '',
            reason: initial.apiError ?? 'unknown',
          })
        }
        return () => cancelPendingLoad()
      }
      if (initial.state.kind === 'ready' && initial.route) {
        const response = initial.state.data
        if (initial.retired || initial.route.colourSlug === null) {
          setColourwayUrl(response.product.slug, response.selectedColourway.slug, true)
        }
        if (initial.retired && !retiredTrackedRef.current) {
          retiredTrackedRef.current = true
          track('retired_colourway_fallback', { product: response.product.productCode })
        }
        if (loadedFor.current !== response.product.slug) {
          loadedFor.current = response.product.slug
          track('viewer_page_loaded', { product: response.product.productCode })
        }
        return () => cancelPendingLoad()
      }
    }
    void load()
    return () => cancelPendingLoad()
  }, [initial, load, cancelPendingLoad])

  /**
   * The retry the unreachable screen offers — audit FA-P-05 ("there is no retry
   * and no try again").
   *
   * ⚠️ IT MUST NOT GO BACK TO `{ kind: 'loading' }`, and that is the whole reason
   * this local flag exists. The loading branch renders `<div className="page"
   * aria-hidden="true" />` behind the preloader — which is correct on first paint
   * and wrong on a retry, because `preloaderGone` is already true by then: the
   * visitor would watch the page they are reading turn into an empty, aria-hidden
   * div. So the error screen stays on screen and its button reports the attempt.
   */
  const [retrying, setRetrying] = useState(false)
  const retry = useCallback(async () => {
    setRetrying(true)
    try {
      await load()
    } finally {
      setRetrying(false)
    }
  }, [load])

  /**
   * Come back on its own when the network does.
   *
   * The offline case is the one where the visitor's action ("walk to the window")
   * and the recovery are separable, and a page that has already told them it is
   * offline should not also make them find a button. `online` fires on the window
   * when the OS regains a connection; it is not a promise that anything is
   * reachable, so this is exactly the same attempt the button makes.
   *
   * ⚠️ `useLayoutEffect`, NOT `useEffect`: the listener must exist the moment "[ NO CONNECTION ]"
   * does. A passive effect runs after the browser has had the chance to paint, so an `online`
   * event in that gap was lost and the page stayed offline until a tap. Measured 2026-09-26: that
   * gap failed e2e/viewer.spec.ts "it comes back on its own…" on CI's mobile Safari (both
   * attempts, run 36173627945), which fires `online` as soon as the message is visible. A layout
   * effect runs in the same task as the commit, so no script — the OS's event included — can
   * observe the message without the listener.
   */
  useLayoutEffect(() => {
    if (state.kind !== 'unreachable') return
    const onOnline = () => void retry()
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [state.kind, retry])

  /**
   * Keep the stage band's bottom reserve equal to the action bar's real height.
   *
   * Runs after the ready render, because the bar does not exist before it. See
   * `lib/actionBarHeight.ts` for why this is measured rather than computed: the bar
   * grows with the visitor's text-size setting since the type scale became rem, and
   * between Chrome's "Large" and "Very Large" its labels wrap and it jumps 30px at
   * once — not a function any CSS expression fits.
   */
  const ready = state.kind === 'ready'
  // ⚠️ BEFORE THE PAINT, NOT AFTER IT: until then the stage reserves the fixed 72px, and on a phone the
  // garment was painted 7px shorter for a moment as the app took over (e2e/firstScreen.spec.ts).
  useLayoutEffect(() => {
    if (!ready) return
    return startActionBarHeight()
  }, [ready])

  // Back/forward: reselect locally when possible, refetch otherwise.
  useEffect(
    () =>
      onRouteChange(() => {
        const route = currentRoute()
        if (!route) return
        const previous = stateRef.current
        if (previous.kind === 'ready' && previous.data.product.slug === route.productSlug) {
          const match = previous.data.colourways.find((c) => c.slug === route.colourSlug)
          if (match) {
            cancelPendingLoad()
            setState((current) =>
              current.kind === 'ready' && current.data.product.slug === route.productSlug
                ? { ...current, selected: match }
                : current,
            )
            return
          }
        }
        void load()
      }),
    [load, cancelPendingLoad],
  )

  useEffect(() => {
    if (state.kind === 'ready') {
      /*
       * The SAME title the Worker writes for a search robot (worker/preview.ts), from the
       * same shared function. Google reads the title after running the page, so until
       * 2026-09-30 the title it indexed was this file's old wording, not the Worker's.
       */
      const { productName, garmentType } = state.data.product
      const ru = russian()
      const ball = isBall(garmentType)
      const colour = state.selected.displayName
      document.title = garmentPageTitle({
        productName,
        productCode: state.data.product.productCode,
        // A Russian page's title names the type in Russian (GARMENT_TYPE_RU), as its website twin.
        garmentType: garmentTypeName(garmentType ?? ''),
        colour: ball && ru ? ru.ballTitleColour(colour) : colour,
        ballName: ball ? (ru?.ballTitleName ?? ballTitleName)(productName) : null,
        brand: PAGE_TITLE_BRAND,
        isDefaultColour: state.selected.isDefault,
      })
    }
  }, [state])

  // Start the refined-motion layer once, after the first ready render — lazily
  // imported so Motion + Lenis stay out of the initial shell chunk.
  useEffect(() => {
    if (state.kind === 'ready' && !polishStarted.current) {
      polishStarted.current = true
      // ⚠️ A polish chunk deleted by a deploy reloads the page once (staleChunkReload.ts, owner
      // 2026-10-22); the wrap covers the import only, so an error inside startPolish is no reload.
      void reloadOnChunkFailure('polish', import('./polish'))
        .then((m) => m.startPolish())
        .catch(() => {})
    }
  }, [state.kind])

  // 3D garment engagement cue: pulse CTA after 8s dwell on the 3D model, unless already
  // triggered by a 3D camera interaction or colourway selection.
  useEffect(() => {
    if (state.kind !== 'ready' || actionGlow) return
    const productCode = state.data.product.productCode
    const variantSlug = state.selected.slug
    const colourName = state.selected.displayNameEn ?? state.selected.displayName
    const timer = window.setTimeout(() => {
      if (actionGlowRef.current) return
      actionGlowRef.current = true
      setActionGlow(true)
      track('garment_3d_engaged', {
        product: productCode,
        variant: variantSlug,
        trigger: 'dwell',
      })
      trackerEvent(window as unknown as TrackerWindow, 'garment_3d_engaged', {
        garment_code: productCode,
        colour: colourName,
        trigger: 'dwell',
      })
    }, 8_000)
    return () => window.clearTimeout(timer)
  }, [state, actionGlow])

  /**
   * Hand focus to the TOP OF THE PAGE when the preloader leaves.
   *
   * EVERY visit to this viewer is a fresh QR scan, so this transition happens on
   * essentially 100% of sessions rather than on an occasional in-app route
   * change. For the time the CMS fetch takes — 1.77-2.27s when this was written,
   * 0.56-0.72s across all 11 live products on 2026-09-04 — the entire document is
   * `aria-hidden="true"` (see the loading branch below) except the preloader
   * overlay. When the data arrives, the overlay unmounts and a full page appears
   * — with focus still on <body> and nothing announced. A screen-reader user's
   * virtual cursor is left pointing at what was, a moment ago, a hidden document.
   *
   * ⚠️ IT WAS `<main>` UNTIL 2026-09-07, AND THAT PUT THE HEADER BEHIND THE
   * VISITOR — audit FA-H-26. Measured in a real browser: `document.activeElement`
   * before any key press was `<main>`, so Tab 1 went to the `model-viewer` element
   * and Tab 2-4 to the camera buttons, while `.skip-link` stayed at `top: -75.5px`
   * throughout. Everything BEFORE `<main>` in the document — the skip link, the
   * wordmark (a link home since the same day) and the theme toggle — was reachable
   * only by tabbing backwards, or by tabbing forward through the entire page and
   * the browser's own chrome. On the marketing site, which hands off no focus,
   * Tab 1 focuses the skip link exactly as it should.
   *
   * The hand-off itself is unchanged and still required; only its target moves, to
   * the page wrapper, which is ABOVE the skip link. That restores the ordinary
   * document order — Tab 1 is the skip link again — while still moving the virtual
   * cursor out of the departed overlay and into the live document, which is the
   * whole reason this effect exists.
   *
   * ⚠️ NOT the skip link itself, which was the obvious alternative: `.skip-link`
   * reveals on `:focus`, not `:focus-visible`, so focusing it would flash a black
   * "Skip to main content" chip into the top-left corner of every visit, mouse and
   * touch included. `<main id="main-content">` keeps its `tabIndex={-1}` because
   * that is what makes the skip link actually skip.
   *
   * Guarded on `preloaderGone` rather than on `state.kind` alone so focus moves
   * when the overlay has actually left, not while it still covers the page.
   *
   * ⚠️ `preventScroll: true` IS LOAD-BEARING, and without it this accessibility
   * fix was a layout bug on every single visit. Measured 2026-08-17 on the live
   * site at four viewports: the page arrived at `scrollY: 69` on desktop and
   * `scrollY: 117` where the header wraps — **the header's own height, to the
   * pixel, every time.**
   *
   * `focus()` scrolls its element into view. <main> starts directly under the
   * sticky header and is taller than the viewport, so the browser scrolls the
   * minimum that makes it fill the viewport, which is precisely the header's
   * height. There is no `scrollTo` anywhere in this app; this one call was the
   * whole cause.
   *
   * It was not cosmetic. At 390x844 the sticky header then covered the top
   * **29px of the garment** and the control pill covered 38px at the bottom, so
   * a QR visitor met a product cropped at both ends — reported as "the model
   * gets cut off", and initially diagnosed as a stage-height problem.
   *
   * The hand-off itself is unchanged and still required; only the scroll side
   * effect goes. `e2e/motion-and-layout.spec.ts` → "the page opens at the very
   * top" pins it, and waits for this hand-off before measuring — asserting
   * straight after the <h1> appears is flaky in the direction that PASSES.
   *
   * ⚠️ AND IT YIELDS TO A VISITOR WHO HAS ALREADY MOVED FOCUS (visual audit VA-05,
   * 2026-10-02). The page behind the curtain is live — Tab-able — from the moment
   * the data arrives until the curtain has gone, up to 1.2 s (the 400 ms floor plus
   * the 800 ms wipe, `lib/motion.ts`), and a keyboard user does not wait for it.
   * Measured with normal motion: Tab at 1.5 s reached "Skip to main content" and
   * the hand-off pulled focus to the wrapper within 400 ms; a phone menu opened in
   * that window lost its focus the same way, with the menu still open. Only a focus
   * nobody has claimed is handed over (`isFocusUnclaimed`, `lib/focusHandoff.ts`),
   * and the flag below is set either way, so the hand-off never comes back later and
   * takes it. `e2e/focus-handoff.spec.ts` presses Tab and opens the menu during the
   * curtain.
   */
  const focusHandedOff = useRef(false)
  useEffect(() => {
    if (state.kind !== 'ready' || !preloaderGone || focusHandedOff.current) return
    focusHandedOff.current = true
    if (!isFocusUnclaimed(document)) return
    document.getElementById(PAGE_TOP_ID)?.focus({ preventScroll: true })
  }, [state.kind, preloaderGone])

  /*
   * The opening screen stays until the stage's first picture has decoded (B2), at most
   * PRELOADER_PICTURE_WAIT_MS. The stage names that picture (`onPicture`): the poster while the 3D
   * downloads, the HD copy when there is no 3D. Until it has said, the allowance already runs, so
   * a page whose stage never draws cannot hold the screen.
   */
  // The stage reports only when its picture changes (Stage.tsx), so a new object is a new picture.
  const [stagePicture, setStagePicture] = useState<PictureRequest | null | undefined>(undefined)
  // When the allowance began, so a second picture named mid-wait gets only what is left (M5).
  const waitStartedRef = useRef<number | null>(null)
  useEffect(() => {
    if (state.kind !== 'ready' || pictureSettled) return
    let live = true
    const settle = () => {
      if (live) setPictureSettled(true)
    }
    waitStartedRef.current ??= performance.now()
    const left = pictureWaitLeft(
      waitStartedRef.current,
      performance.now(),
      PRELOADER_PICTURE_WAIT_MS,
    )
    if (stagePicture === undefined) {
      const timer = window.setTimeout(settle, left)
      return () => {
        live = false
        window.clearTimeout(timer)
      }
    }
    void waitForFirstPicture(stagePicture, left).then(settle)
    return () => {
      live = false
    }
  }, [state.kind, stagePicture, pictureSettled])

  // Stable identity: this is in <Preloader>'s effect dependency array, and a new
  // arrow function per App render re-ran that effect — clearing and rescheduling
  // both of its timeouts every time, on the component whose whole job is timing.
  const onPreloaderExited = useCallback(() => setPreloaderGone(true), [])

  const readyData = state.kind === 'ready' ? state.data : null
  const readySelected = state.kind === 'ready' ? state.selected : null
  const actionGlowRef = useRef(actionGlow)
  actionGlowRef.current = actionGlow

  const enquiry = useMemo(
    () =>
      readyData && readySelected
        ? {
            productName: readyData.product.productName,
            productCode: readyData.product.productCode,
            colourName: readySelected.displayName,
          }
        : null,
    [readyData, readySelected],
  )

  const garment = useMemo(
    () =>
      readyData && readySelected
        ? {
            productSlug: readyData.product.slug,
            colourSlug: readySelected.slug,
            colourNameEn: readySelected.displayNameEn,
            noun: (readyData.product.category === 'Sports Accessories' ? 'product' : 'garment') as
              | 'product'
              | 'garment',
          }
        : null,
    [readyData, readySelected],
  )

  const onCameraInteract = useCallback(() => {
    if (actionGlowRef.current || !readyData || !readySelected) return
    actionGlowRef.current = true
    setActionGlow(true)
    track('garment_3d_engaged', {
      product: readyData.product.productCode,
      variant: readySelected.slug,
      trigger: 'camera_interaction',
    })
    trackerEvent(window as unknown as TrackerWindow, 'garment_3d_engaged', {
      garment_code: readyData.product.productCode,
      colour: readySelected.displayNameEn ?? readySelected.displayName,
      trigger: 'camera_interaction',
    })
  }, [readyData, readySelected])

  const onSelectColourway = useCallback(
    (colourway: ViewerColourway) => {
      if (!readyData || !readySelected) return
      if (colourway.slug === readySelected.slug) return
      cancelPendingLoad()
      if (!actionGlowRef.current) {
        actionGlowRef.current = true
        setActionGlow(true)
        const selectedSlug = colourway.slug
        track('garment_3d_engaged', {
          product: readyData.product.productCode,
          variant: selectedSlug,
          trigger: 'colourway_selected',
        })
        trackerEvent(window as unknown as TrackerWindow, 'garment_3d_engaged', {
          garment_code: readyData.product.productCode,
          colour: colourway.displayNameEn ?? colourway.displayName,
          trigger: 'colourway_selected',
        })
      }
      setColourwayUrl(readyData.product.slug, colourway.slug)
      setState({ kind: 'ready', data: readyData, selected: colourway, retiredNotice: null })
      // The SLUG, not `variantId`. Measured live 2026-08-30: the beacon was reporting
      // `variant: "Colorway 5"` — CLO's internal export label — so the analytics could
      // not say which colour anyone looked at, and the labels do not even map to
      // position (a five-colourway garment emits "Colorway 6"). The slug is the better
      // identifier on both counts: it is what the customer scanned off the QR tag, and
      // `Products.ts` forbids ever renaming it, whereas `variantId` is re-minted by
      // whatever CLO writes on the next export.
      track('colourway_selected', { variant: colourway.slug })
    },
    [readyData, readySelected, cancelPendingLoad],
  )

  if (state.kind === 'unavailable') {
    return (
      <ErrorPageShell>
        <UnavailableState />
      </ErrorPageShell>
    )
  }

  if (state.kind === 'unreachable') {
    return (
      <ErrorPageShell>
        <UnreachableState reason={state.reason} onRetry={retry} retrying={retrying} />
      </ErrorPageShell>
    )
  }

  const preloader = preloaderGone ? null : (
    <Preloader
      // Under automation the screen gets out of the way at once, as every loader does there
      // (Preloader.tsx), so the rest of the suite sees the bare page and not paper (PR #383).
      done={state.kind === 'ready' && (pictureSettled || navigator.webdriver)}
      onExited={onPreloaderExited}
    />
  )

  if (state.kind === 'loading') {
    return (
      <>
        {preloader}
        <div className="page" aria-hidden="true" />
      </>
    )
  }

  const { data, selected, retiredNotice } = state
  const selectedIndex = data.colourways.findIndex((c) => c.slug === selected.slug)
  if (!enquiry || !garment) return null

  return (
    <>
      {preloader}
      {/* `tabIndex={-1}` makes this focusable WITHOUT putting it in the tab order:
          the effect above hands focus here when the preloader leaves, and the next
          Tab then continues from the top of the document into the skip link. */}
      <div className="page" id={PAGE_TOP_ID} tabIndex={-1}>
        {/* First focusable thing on the page: a keyboard user should not have to
            tab through the header to reach the garment. Visually hidden until
            focused — see `.skip-link` in the stylesheet. */}
        <a className="skip-link" href="#main-content">
          {chrome().skipLink}
        </a>
        {/* The cookie choice. ⚠️ STRAIGHT AFTER THE SKIP LINK since 2026-10-01, for the TAB
            ORDER: it was the last element of the page, so a keyboard user met the question
            only after the whole garment page while it covered the foot of the screen (visual
            audit, WCAG 2.2 SC 2.4.11). It is `position: fixed`, and `.page` sets no transform
            or containment, so it is still an overlay and no part of the layout the stage band
            is measured against. */}
        <MemoConsentBanner />
        {/* Counts a tap on the WhatsApp, phone or inquiry-email link for Google Analytics, only
            for a visitor who accepted (ContactClicks.tsx). Draws nothing. */}
        <MemoContactClicks email={data.siteSettings.email} />
        <Header wordmark={data.siteSettings.temporaryWordmark} garment={garment} />
        {/* "This page is also in your language" (owner, 2026-11-16): straight after the bar in the
            reading order, `position: fixed` like the cookie card, so no part of the layout the
            stage band is measured against. Nothing until a person touches the page and the
            opening screen has gone (LanguageNote.tsx). */}
        <MemoLanguageNote
          ready={preloaderGone}
          product={data.product.productCode}
          pathname={window.location.pathname}
        />
        {/* `tabIndex={-1}` is what makes the skip link actually skip. <main> is not
            focusable by default, so following the fragment moves the SCROLL
            position but leaves focus in the header — the next Tab then walks back
            through exactly the links the user just asked to skip. */}
        <main id="main-content" tabIndex={-1}>
          {/*
            ⚠️ NO LABEL ROW ABOVE THE GARMENT (polish D8 and M5, owner-approved 2026-10-04).
            "[ 3D PRODUCT REFERENCE ]" sat on its own line here from 2026-09-17; the stage band
            now starts under the bar (--header-h, tokens.css) and the garment has the 32px.
          */}
          {/*
            The garment and the control that recolours it, in one band.

            Until 2026-08-13 the tablist lived in `.content` BELOW <ProductPanel>,
            which is 613px tall on a phone — so the swatches sat 686px under the
            canvas and, measured on the live site, scrolling them into view left
            ZERO pixels of the garment on screen. Every colour change was made
            blind, then undone by a scroll back up.

            The tablist and its panel were always declared to belong together
            (`aria-controls` → COLOURWAY_PANEL_ID); only the layout disagreed.
            They are siblings here so the DOM order finally matches the ARIA, and
            `.stage-block` is what draws the band's bottom edge — see page.css.
          */}
          <StageBand
            key={data.product.slug}
            data={data}
            selected={selected}
            selectedIndex={Math.max(selectedIndex, 0)}
            identityInAside={identityInAside}
            specsInCorners={specsInCorners}
            enquiry={enquiry}
            garment={garment}
            actionGlow={actionGlow}
            onCameraInteract={onCameraInteract}
            onSelectColourway={onSelectColourway}
            onFallbackChange={setStageFallback}
            onPicture={setStagePicture}
            forCrawler={crawlerCopy}
          />
          {retiredNotice && <RetiredNotice message={retiredNotice} />}
          <div className="content" id="garment-specs">
            {/* Where the garment sits on the website (polish S5). Here, under the garment band,
                not above it: the owner gave the garment the row a label once took (D8, M5). */}
            <MemoGarmentTrail product={data.product} />
            <ProductPanel
              data={data}
              selected={selected}
              selectedIndex={Math.max(selectedIndex, 0)}
              showIdentity={!identityInAside}
              showSpecs={!specsInCorners}
            />
            {!printing && (
              <div className="related__links" data-garment-actions="">
                <GarmentSharePrintButtons enquiry={enquiry} garment={garment} />
              </div>
            )}
            {/* The product's 360° film, part of №01 and unnumbered so the sections after keep theirs
                (owner, 2026-11-20). Renders nothing for a product without a film. */}
            <MemoProductFilm data={data} />
            <MemoCustomisationSection data={data} />
            {/* Before the contact section, so the page still ends on its one prompt (S6, Q42). */}
            <MemoRelatedGarments data={data} />
            <ContactSection
              settings={data.siteSettings}
              enquiry={enquiry}
              garment={garment}
              actionGlow={actionGlow}
            />
          </div>
        </main>
        <MobileActionBar
          settings={data.siteSettings}
          enquiry={enquiry}
          garment={garment}
          actionGlow={actionGlow}
        />
        <LazyPieceBoundary piece="footer">
          <Suspense fallback={null}>
            <LazyFooter settings={data.siteSettings} garment={garment} />
          </Suspense>
        </LazyPieceBoundary>
      </div>
    </>
  )
}

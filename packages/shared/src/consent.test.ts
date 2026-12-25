import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AHREFS_ANALYTICS_KEY,
  ATTRIBUTION_STORAGE_KEY,
  acceptTrackers,
  APOLLO_APP_ID,
  CONSENT_COPY,
  CONSENT_STORAGE_KEY,
  cancelTrackers,
  captureVisitSource,
  declineTrackers,
  deferTrackers,
  effectiveConsent,
  followOtherTab,
  forgetTrackers,
  loaderTiming,
  META_EVENTS,
  META_PIXEL_ID,
  GA_MEASUREMENT_ID,
  GPC_SUPPORT,
  parseConsent,
  POSTHOG_API_HOST,
  POSTHOG_PROJECT_TOKEN,
  POSTHOG_UI_HOST,
  posthogConfig,
  questionAvailable,
  readConsent,
  releaseTrackers,
  restoreTrackers,
  safeStorage,
  sendsGpc,
  startTrackers,
  TRACKER_CSP,
  TRACKERS_DEFER_MAX_MS,
  TRACKERS_DELAY_MS,
  TRACKERS_IDLE_TIMEOUT_MS,
  TRACKERS_STEP_FALLBACK_MS,
  type TrackerWindow,
  POSTHOG_LEAD_EVENTS,
  TEMPLATE_DOWNLOADED_EVENT,
  trackerEvent,
  writeConsent,
  noteLanding,
} from './consent'

/** A Storage that behaves like the browser's, small enough to read in one glance. */
/** A localStorage holding a stored Accept, as a visitor who accepted has. */
function acceptedStore() {
  const store = fakeStorage()
  writeConsent(store, 'accepted')
  return store
}

function fakeStorage(seed: Record<string, string> = {}) {
  const data = new Map(Object.entries(seed))
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    key: (index: number) => [...data.keys()][index] ?? null,
    get length() {
      return data.size
    },
  }
}

/** A window with only what `startTrackers` touches; records every script it is asked to load. */
function fakeWindow() {
  const scripts: {
    src: string
    async: boolean
    onload: (() => void) | null
    attributes: Record<string, string>
    setAttribute(name: string, value: string): void
  }[] = []
  const win: TrackerWindow = {
    document: {
      createElement: () => {
        const attributes: Record<string, string> = {}
        const script = {
          src: '',
          async: false,
          onload: null,
          attributes,
          setAttribute: (name: string, value: string) => {
            attributes[name] = value
          },
        }
        scripts.push(script)
        return script
      },
      head: { appendChild: (node) => node },
    },
  }
  return { win, scripts }
}

describe('the stored choice', () => {
  it('reads back only the two words it writes', () => {
    expect(parseConsent('accepted')).toBe('accepted')
    expect(parseConsent('declined')).toBe('declined')
  })

  /*
   * FAILS CLOSED. Anything that is not exactly `accepted` must never start a tracker: a
   * half-written value, another script's junk under the same key, or a future format this
   * build does not know. `null` means "ask again", which is the safe reading.
   */
  it.each([null, undefined, '', 'true', 'ACCEPTED', 'accepted ', '{"choice":"accepted"}', 1])(
    'treats %j as no choice at all',
    (raw) => {
      expect(parseConsent(raw)).toBeNull()
    },
  )

  it('round-trips through storage', () => {
    const storage = fakeStorage()
    expect(readConsent(storage)).toBeNull()
    writeConsent(storage, 'declined')
    expect(storage.data.get(CONSENT_STORAGE_KEY)).toBe('declined')
    expect(readConsent(storage)).toBe('declined')
  })

  // Safari's private mode and a blocked-storage setting both THROW on access.
  it('a storage that throws reads as no choice, and writing to it does not throw', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
      removeItem: () => {
        throw new Error('denied')
      },
      key: () => null,
      length: 0,
    }
    expect(readConsent(broken)).toBeNull()
    expect(() => writeConsent(broken, 'accepted')).not.toThrow()
  })
})

describe('reaching the browser storage', () => {
  it('hands back the real storage when it can be reached', () => {
    const storage = fakeStorage()
    expect(safeStorage(() => storage)).toBe(storage)
  })

  // Safari with storage blocked throws on the property access itself.
  it('hands back a stand-in that keeps nothing when reaching it throws', () => {
    const storage = safeStorage(() => {
      throw new Error('SecurityError')
    })
    writeConsent(storage, 'accepted')
    expect(readConsent(storage)).toBeNull()
  })
})

describe('the words on the choice', () => {
  /*
   * TWO LEVELS SINCE 17 DEC 2026 (owner-approved words, visual audit theme C): the card says
   * what the visit is used for, ads included (Meta's Business Tools Terms, 3 Nov 2025), and
   * that nothing is stored before the choice; its link names who counts it. The five services
   * are named where that link lands, `/privacy#cookies` (CNIL, "Que dit la loi ?": a first
   * level for each purpose, a second for the detail and the list; read 17 Dec 2026), which
   * `apps/cms/e2e/consent.spec.ts` follows in a browser.
   */
  it('asks in the approved words: the purposes, ads among them, and nothing stored before choosing', () => {
    expect(CONSENT_COPY.text).toBe(
      'May we count your visit and use it for our ads? Nothing is stored until you choose.',
    )
    expect(CONSENT_COPY.more).toBe('Who counts it')
  })
})

describe('starting the trackers', () => {
  it('loads exactly four scripts: Google Analytics, PostHog, Apollo and Ahrefs', () => {
    const { win, scripts } = fakeWindow()
    startTrackers(win)
    expect(scripts.map((s) => s.src.split('?')[0])).toEqual([
      'https://www.googletagmanager.com/gtag/js',
      '/rw/static/array.js',
      'https://assets.apollo.io/micro/website-tracker/tracker.iife.js',
      'https://analytics.ahrefs.com/analytics.js',
    ])
    expect(scripts[0]?.src).toContain(`id=${GA_MEASUREMENT_ID}`)
    expect(scripts.every((s) => s.async)).toBe(true)
  })

  // Ahrefs' script finds its key on its own element (`document.currentScript`); without the
  // attribute it logs "missing data-key" and counts nothing (analytics.js, read 2026-11-26).
  it('puts the Ahrefs key on the Ahrefs script element, and on no other', () => {
    const { win, scripts } = fakeWindow()
    startTrackers(win)
    expect(scripts[3]?.attributes).toEqual({ 'data-key': AHREFS_ANALYTICS_KEY })
    expect(scripts.slice(0, 3).every((s) => Object.keys(s.attributes).length === 0)).toBe(true)
  })

  /*
   * ⚠️ THE ORDER OF THE QUEUE IS THE PRIVACY SETTING. Google reads `consent default` only if
   * it is queued BEFORE `config`; queued after, the tag has already run with everything
   * granted. Advertising stays denied for good: the owner asked for visitor counts, not ads.
   */
  it('queues consent before config, with analytics granted and every advertising use denied', () => {
    const { win } = fakeWindow()
    startTrackers(win)
    const queue = (win.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>))
    const names = queue.map((entry) => entry[0])
    expect(names.indexOf('consent')).toBeGreaterThanOrEqual(0)
    expect(names.indexOf('consent')).toBeLessThan(names.indexOf('config'))
    expect(queue.find((entry) => entry[0] === 'consent')).toEqual([
      'consent',
      'default',
      {
        analytics_storage: 'granted',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      },
    ])
    expect(queue.find((entry) => entry[0] === 'config')?.[1]).toBe(GA_MEASUREMENT_ID)
  })

  // gtag.js ignores plain arrays: each queue entry must be a real `arguments` object.
  it('queues `arguments` objects, which is the only shape gtag.js accepts', () => {
    const { win } = fakeWindow()
    startTrackers(win)
    for (const entry of win.dataLayer ?? []) {
      expect(Array.isArray(entry)).toBe(false)
      expect(Object.prototype.toString.call(entry)).toBe('[object Arguments]')
    }
  })

  it('hands Apollo its app id once its script has loaded, and not before', () => {
    const { win, scripts } = fakeWindow()
    const seen: string[] = []
    startTrackers(win)
    win.trackingFunctions = { onLoad: ({ appId }) => void seen.push(appId) }
    expect(seen).toEqual([])
    scripts[2]?.onload?.()
    expect(seen).toEqual([APOLLO_APP_ID])
  })

  /*
   * Sentry VIEWER-K (1 Nov and 21 Nov 2026): Apollo's script reads `localStorage` as it starts,
   * and a browser that blocks site storage refuses the read with "SecurityError: The operation is
   * insecure." Its `onLoad` is asynchronous, so the refusal arrived as a promise nobody held.
   */
  it('holds the promise Apollo returns, so a browser that blocks storage reports nothing', () => {
    const { win, scripts } = fakeWindow()
    const refused = Promise.reject(new Error('The operation is insecure.'))
    // The test's own hold, so the old code fails on the assertion below and not as a stray
    // rejection in the runner. A promise is "unhandled" only while nobody has given it a
    // rejection handler, so what is checked is that the page's code gave it one.
    refused.catch(() => {})
    const then = vi.spyOn(refused, 'then')
    startTrackers(win)
    win.trackingFunctions = { onLoad: () => refused }
    scripts[2]?.onload?.()
    expect(then.mock.calls.some(([, onRejected]) => typeof onRejected === 'function')).toBe(true)
  })

  it('does not let Apollo throw out of its own script load', () => {
    const { win, scripts } = fakeWindow()
    startTrackers(win)
    win.trackingFunctions = {
      onLoad: () => {
        throw new Error('The operation is insecure.')
      },
    }
    expect(() => scripts[2]?.onload?.()).not.toThrow()
  })

  // A second Accept click, or two banners on one page, must not double-count every visit.
  it('does nothing the second time', () => {
    const { win, scripts } = fakeWindow()
    startTrackers(win)
    startTrackers(win)
    expect(scripts).toHaveLength(4)
  })
})

/*
 * POSTHOG'S QUEUE IS THE ONLY THING ITS SCRIPT READS (array.js 1.435.8, 2026-10-04): an array
 * whose `_i` holds `[token, config, name]`, and whose `init` is NOT a function. A real,
 * already-running PostHog has an `init` function, and the script stops when it sees one; a
 * queue shaped that way would load the script and start nothing, silently.
 */
describe('starting PostHog', () => {
  const queueOf = (hostname?: string) => {
    const { win } = fakeWindow()
    if (hostname !== undefined) win.location = { hostname }
    startTrackers(win)
    return win.posthog as unknown[] & { _i: unknown[][]; people: unknown[]; init?: unknown }
  }

  it('leaves the queue its script reads: an array, `_i` = [[token, config, "posthog"]]', () => {
    const queue = queueOf('wear-run.com')
    expect(Array.isArray(queue)).toBe(true)
    expect(queue._i).toEqual([[POSTHOG_PROJECT_TOKEN, posthogConfig('wear-run.com'), 'posthog']])
    expect(queue.people).toEqual([])
    expect(typeof queue.init).not.toBe('function')
  })

  // Through the site's own address since 26 Nov 2026 (consent.ts POSTHOG_PROXY_PATH); the proxy
  // passes it on to the US project (apps/cms/posthogProxy.mjs, whose test pins the same path).
  it("sends to the US project the owner chose, through the site's own address", () => {
    expect(POSTHOG_API_HOST).toBe('/rw')
    expect(POSTHOG_UI_HOST).toBe('https://us.posthog.com')
    expect(POSTHOG_PROJECT_TOKEN).toMatch(/^phc_[A-Za-z0-9]+$/)
  })

  it('on wear-run.com it records, with typing hidden and no errors, surveys or profiles', () => {
    expect(posthogConfig('wear-run.com')).toEqual({
      capture_performance: {
        web_vitals: true,
        web_vitals_attribution: true,
        network_timing: false,
      },
      api_host: '/rw',
      ui_host: 'https://us.posthog.com',
      defaults: '2026-05-30',
      person_profiles: 'identified_only',
      capture_exceptions: false,
      disable_surveys: true,
      session_recording: { maskAllInputs: true, recordHeaders: false, recordBody: false },
      enable_recording_console_log: false,
    })
  })

  /*
   * PRIV-01 (audit of 29 Nov 2026). These three rules are PostHog's own, copied from its
   * recorder (posthog-recorder.js 1.456.0, read 30 Nov 2026): what a replay carries is this
   * page's setting when it states one, and the project dashboard's otherwise. The test turns
   * every dashboard switch ON — the case a stray click produces — and asks what gets recorded.
   */
  const ALL_ON_IN_DASHBOARD = {
    consoleLogRecordingEnabled: true,
    networkPayloadCapture: { recordHeaders: true, recordBody: true },
    capturePerformance: { network_timing: true },
  }
  function whatPostHogRecords(config: Record<string, unknown>) {
    const remote = ALL_ON_IN_DASHBOARD
    const local = (config.session_recording ?? {}) as Record<string, unknown>
    const perf = config.capture_performance
    const localTiming =
      perf !== null && typeof perf === 'object'
        ? (perf as Record<string, unknown>).network_timing
        : perf
    return {
      console: config.enable_recording_console_log ?? remote.consoleLogRecordingEnabled,
      headers:
        local.recordHeaders !== false &&
        Boolean(local.recordHeaders || remote.networkPayloadCapture.recordHeaders),
      bodies:
        local.recordBody !== false &&
        Boolean(local.recordBody || remote.networkPayloadCapture.recordBody),
      networkTiming:
        typeof localTiming === 'boolean' ? localTiming : remote.capturePerformance.network_timing,
    }
  }

  it('a PostHog dashboard switch cannot add the console or network requests to a recording', () => {
    expect(whatPostHogRecords(posthogConfig('wear-run.com'))).toEqual({
      console: false,
      headers: false,
      bodies: false,
      networkTiming: false,
    })
    // Web vitals are a different switch and stay on.
    expect(posthogConfig('wear-run.com').capture_performance).toMatchObject({ web_vitals: true })
    // Negative control: the config as it was before 30 Nov 2026 lets the dashboard decide, and
    // with every switch on it records all four. If this stops failing the rules above are wrong.
    const before = {
      ...posthogConfig('wear-run.com'),
      session_recording: { maskAllInputs: true },
      capture_performance: { web_vitals: true, web_vitals_attribution: true },
    }
    delete (before as Record<string, unknown>).enable_recording_console_log
    expect(whatPostHogRecords(before)).toEqual({
      console: true,
      headers: true,
      bodies: true,
      networkTiming: true,
    })
  })

  // Same rule as Google's `traffic_type: internal`, and the same lesson of 2026-09-30.
  it('anywhere else it is opted out from the start and never records', () => {
    for (const host of [
      'localhost',
      '127.0.0.1',
      'viewer.wear-run.help',
      'www.wear-run.com',
      'wear-run.com.evil.example',
      undefined,
    ]) {
      const config = posthogConfig(host)
      expect(config.opt_out_capturing_by_default, String(host)).toBe(true)
      expect(config.disable_session_recording, String(host)).toBe(true)
      // Everything else, the privacy settings included, is the same as on the real site.
      expect(config.session_recording).toEqual({
        maskAllInputs: true,
        recordHeaders: false,
        recordBody: false,
      })
      expect(config.enable_recording_console_log).toBe(false)
      expect(config.capture_exceptions).toBe(false)
    }
    // The negative control: the real site is NOT opted out, or the check above proves nothing.
    expect(posthogConfig('wear-run.com').opt_out_capturing_by_default).toBeUndefined()
  })

  it('the queue a page builds carries that page’s own host rule', () => {
    expect(queueOf('localhost')._i[0]?.[1]).toEqual(posthogConfig('localhost'))
    expect(queueOf()._i[0]?.[1]).toEqual(posthogConfig(undefined))
  })
})

// Field data of 3 Nov 2026: p75 first paint 5.8 s for 16 Pakistani Android Chrome visitors
// against 1.1-1.8 s in the lab. The attribution build splits that into server / network / page.
describe('web vitals with attribution', () => {
  it.each(['wear-run.com', 'localhost', undefined])(
    'are on, with their breakdown, on %s',
    (host) => {
      expect(posthogConfig(host).capture_performance).toEqual({
        web_vitals: true,
        web_vitals_attribution: true,
        network_timing: false,
      })
    },
  )
})

describe('a named event for Google (polish S10, the key event `ask_about_garment`)', () => {
  const events = (win: TrackerWindow) =>
    (win.dataLayer ?? [])
      .map((entry) => Array.from(entry as ArrayLike<unknown>))
      .filter((entry) => entry[0] === 'event')

  it('is queued once the visitor accepted and the tag is running', () => {
    const { win } = fakeWindow()
    startTrackers(win)
    trackerEvent(win, 'ask_about_garment', { garment_code: 'R-XMP', colour: 'Wine' })
    expect(events(win)).toEqual([
      ['event', 'ask_about_garment', { garment_code: 'R-XMP', colour: 'Wine' }],
    ])
  })

  it('queues nothing before Accept, so no event waits for a tag a later Accept starts', () => {
    const { win } = fakeWindow()
    trackerEvent(win, 'ask_about_garment')
    expect(win.dataLayer).toBeUndefined()
  })
})

describe('forgetting the trackers', () => {
  it('removes what Apollo and Google stored, and nothing else', () => {
    const storage = fakeStorage({
      apolloAnonId: 'x',
      [`${APOLLO_APP_ID}_eventQueue`]: '[]',
      [`${APOLLO_APP_ID}_canTrack`]: '{}',
      'run-theme': 'dark',
      [CONSENT_STORAGE_KEY]: 'declined',
    })
    const cookies: string[] = []
    forgetTrackers(storage, {
      hostname: 'wear-run.com',
      readCookies: () => '_ga=GA1.1.1; _ga_YBY5G3HQLD=GS2.1; other=1',
      writeCookie: (value) => void cookies.push(value),
    })
    expect([...storage.data.keys()].sort()).toEqual([CONSENT_STORAGE_KEY, 'run-theme'].sort())
    expect(cookies.filter((c) => c.startsWith('_ga=')).length).toBeGreaterThan(0)
    expect(cookies.filter((c) => c.startsWith('_ga_YBY5G3HQLD=')).length).toBeGreaterThan(0)
    expect(cookies.some((c) => c.startsWith('other='))).toBe(false)
    expect(cookies.every((c) => c.includes('Max-Age=0'))).toBe(true)
  })

  it('removes what PostHog stored, in storage and in cookies, and nothing else', () => {
    const persistence = `ph_${POSTHOG_PROJECT_TOKEN}_posthog`
    const storage = fakeStorage({
      [persistence]: '{"distinct_id":"x"}',
      [`__ph_opt_in_out_${POSTHOG_PROJECT_TOKEN}`]: '1',
      'run-theme': 'dark',
      // A name that merely CONTAINS the prefix is someone else's and must stay.
      graph_ph_note: 'keep',
      [CONSENT_STORAGE_KEY]: 'declined',
    })
    const cookies: string[] = []
    forgetTrackers(storage, {
      hostname: 'wear-run.com',
      readCookies: () => `${persistence}=%7B%7D; other=1`,
      writeCookie: (value) => void cookies.push(value),
    })
    expect([...storage.data.keys()].sort()).toEqual(
      [CONSENT_STORAGE_KEY, 'graph_ph_note', 'run-theme'].sort(),
    )
    // Expired on the registrable domain, where PostHog sets it, as well as on the host.
    expect(cookies).toContain(`${persistence}=; Max-Age=0; Path=/; Domain=.wear-run.com`)
    expect(cookies.some((c) => c.startsWith('other='))).toBe(false)
  })
})

describe('the hosts the security policy must admit', () => {
  it('names Google, Apollo, Ahrefs and Meta, each host exactly (PostHog needs none)', () => {
    expect(TRACKER_CSP.script).toEqual([
      'https://www.googletagmanager.com',
      'https://assets.apollo.io',
      'https://analytics.ahrefs.com',
      'https://connect.facebook.net',
    ])
    // Meta sends every event as an image to www.facebook.com (measured 2026-12-09), and nothing
    // else: no wider Facebook host, and none for fetch or beacons.
    expect(TRACKER_CSP.img).toContain('https://www.facebook.com')
    const all = [...TRACKER_CSP.script, ...TRACKER_CSP.connect, ...TRACKER_CSP.img].join(' ')
    expect(all).not.toMatch(/\*\.facebook|\*\.fbcdn/)
    expect(TRACKER_CSP.connect.join(' ')).not.toMatch(/facebook/)
    expect(TRACKER_CSP.connect).toContain('https://analytics.ahrefs.com')
    expect(TRACKER_CSP.connect).not.toContain('https://*.ahrefs.com')
    expect(TRACKER_CSP.connect).toContain('https://aplo-evnt.com')
  })

  /*
   * ⚠️ THE ABSENCE IS THE POINT. Apollo's script can load LiveIntent's (`d-code.liadm.com`)
   * to fetch a hashed copy of the visitor's email address, which is identifying a PERSON.
   * The owner chose company-level tracking only (2026-09-30), and leaving this host out of
   * the policy is what makes the browser enforce that whatever Apollo's server decides.
   */
  it('does NOT admit LiveIntent, so a visitor is never identified as a person', () => {
    const all = [...TRACKER_CSP.script, ...TRACKER_CSP.connect, ...TRACKER_CSP.img].join(' ')
    expect(all).not.toMatch(/liadm/)
  })

  /*
   * PostHog's own guide suggests `*.posthog.com`, which as a SCRIPT source admits code served
   * for any PostHog project, an attacker's included (commit review, 2026-10-04). Since 26 Nov
   * 2026 PostHog loads and sends through `/rw` on the page's own origin, so the policies need
   * no PostHog host at all, and naming one again would only open a second way out.
   */
  it('admits no PostHog host: it is reached through the site itself', () => {
    const all = [...TRACKER_CSP.script, ...TRACKER_CSP.connect, ...TRACKER_CSP.img].join(' ')
    expect(all).not.toMatch(/posthog/)
  })

  /*
   * Google Analytics 4 began sending some hits to `https://www.google.com/g/collect`, and the
   * garment page's policy refused one on 2026-10-13 (Sentry VIEWER-F: a `user_engagement` hit
   * from /products/r-asb/petrol, lost). Google's CSP guide (updated 2026-09-18) now lists
   * `*.google.com` for Analytics without ads. The policy names the one host GA4 used, not the
   * wildcard: `*.google.com` would also admit `docs.google.com`, where a Google Form could
   * receive whatever an injected script sent it. A move to another host is refused and
   * reported to Sentry, the way this one was.
   */
  it('admits www.google.com for GA4 hits, and no wider Google host', () => {
    expect(TRACKER_CSP.connect).toContain('https://www.google.com')
    const all = [...TRACKER_CSP.script, ...TRACKER_CSP.connect, ...TRACKER_CSP.img].join(' ')
    expect(all).not.toMatch(/\*\.google\.com/)
    expect(TRACKER_CSP.script).not.toContain('https://www.google.com')
  })

  it('never uses a bare wildcard or a scheme-only source', () => {
    for (const host of [...TRACKER_CSP.script, ...TRACKER_CSP.connect, ...TRACKER_CSP.img]) {
      expect(host).toMatch(/^https:\/\/(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+$/)
    }
  })
})

describe('the two buttons', () => {
  const jar = { hostname: 'wear-run.com', readCookies: () => '', writeCookie: () => {} }

  it('Accept remembers the choice and starts the four trackers', () => {
    const { win, scripts } = fakeWindow()
    const storage = fakeStorage()
    acceptTrackers(win, storage)
    expect(readConsent(storage)).toBe('accepted')
    expect(scripts).toHaveLength(4)
  })

  it('a first Decline remembers the choice, starts nothing and needs no reload', () => {
    const { win, scripts } = fakeWindow()
    const storage = fakeStorage()
    expect(declineTrackers(win, storage, jar)).toBe(false)
    expect(readConsent(storage)).toBe('declined')
    expect(scripts).toHaveLength(0)
  })

  // A started script cannot be stopped, so withdrawing on the same page asks for a reload.
  it('a Decline after Accept clears what was stored and asks for a reload', () => {
    const { win } = fakeWindow()
    const storage = fakeStorage()
    acceptTrackers(win, storage)
    storage.setItem('apolloAnonId', 'x')
    expect(declineTrackers(win, storage, jar)).toBe(true)
    expect(readConsent(storage)).toBe('declined')
    expect(storage.getItem('apolloAnonId')).toBeNull()
  })
})

// Polish audit X13: Back or Forward can restore a page exactly as it was left, so a choice made
// on another page in between must be caught up on (`restoreTrackers`, called on `pageshow`).
describe('a page brought back by Back or Forward', () => {
  const jar = { hostname: 'wear-run.com', readCookies: () => '', writeCookie: () => {} }
  const pageViews = (win: TrackerWindow) =>
    (win.dataLayer ?? [])
      .map((entry) => Array.from(entry as ArrayLike<unknown>))
      .filter((entry) => entry[0] === 'event' && entry[1] === 'page_view').length

  it('still unanswered: the question stays, nothing starts', () => {
    const { win, scripts } = fakeWindow()
    expect(restoreTrackers(win, fakeStorage(), jar)).toEqual({ answered: false, reload: false })
    expect(scripts).toHaveLength(0)
  })

  it('accepted on another page since: the four trackers start here, and the question closes', () => {
    const { win, scripts } = fakeWindow()
    const storage = fakeStorage({ [CONSENT_STORAGE_KEY]: 'accepted' })
    expect(restoreTrackers(win, storage, jar)).toEqual({ answered: true, reload: false })
    expect(scripts).toHaveLength(4)
  })

  it('accepted and already running: the restore is counted once, and nothing loads twice', () => {
    const { win, scripts } = fakeWindow()
    const storage = fakeStorage()
    acceptTrackers(win, storage)
    expect(pageViews(win)).toBe(0)
    restoreTrackers(win, storage, jar)
    expect(pageViews(win)).toBe(1)
    expect(scripts).toHaveLength(4)
    const last = win.dataLayer?.at(-1)
    expect(Object.prototype.toString.call(last)).toBe('[object Arguments]')
  })

  it('declined on another page since, with Google running here: asks for a reload', () => {
    const { win } = fakeWindow()
    const storage = fakeStorage()
    acceptTrackers(win, storage)
    writeConsent(storage, 'declined')
    expect(restoreTrackers(win, storage, jar)).toEqual({ answered: true, reload: true })
    expect(pageViews(win)).toBe(0)
  })

  it('declined, nothing running: clears what the trackers stored again, no reload', () => {
    const { win, scripts } = fakeWindow()
    const storage = fakeStorage({ [CONSENT_STORAGE_KEY]: 'declined', apolloAnonId: 'x' })
    expect(restoreTrackers(win, storage, jar)).toEqual({ answered: true, reload: false })
    expect(storage.getItem('apolloAnonId')).toBeNull()
    expect(scripts).toHaveLength(0)
  })
})

// Site check-up 2026-10-22: a choice made in one tab never reached the other open tabs, which
// kept asking (or kept their old trackers running). `followOtherTab` runs on the `storage` event.
describe('a choice made in another tab', () => {
  const jar = { hostname: 'wear-run.com', readCookies: () => '', writeCookie: () => {} }
  const asked = { key: CONSENT_STORAGE_KEY }

  it('accepted there: the four trackers start here, once, and the question closes', () => {
    const { win, scripts } = fakeWindow()
    const storage = fakeStorage({ [CONSENT_STORAGE_KEY]: 'accepted' })
    expect(followOtherTab(asked, win, storage, jar)).toEqual({ answered: true, reload: false })
    expect(scripts).toHaveLength(4)
    // A second event (or a tab that already ran them) loads nothing twice.
    followOtherTab(asked, win, storage, jar)
    expect(scripts).toHaveLength(4)
  })

  it('declined there, nothing running here: forgets what was stored, no reload', () => {
    const { win, scripts } = fakeWindow()
    const storage = fakeStorage({ [CONSENT_STORAGE_KEY]: 'declined', apolloAnonId: 'x' })
    expect(followOtherTab(asked, win, storage, jar)).toEqual({ answered: true, reload: false })
    expect(storage.getItem('apolloAnonId')).toBeNull()
    expect(scripts).toHaveLength(0)
  })

  it('declined there, Google running here: a started script cannot be stopped, so it reloads', () => {
    const { win } = fakeWindow()
    const storage = fakeStorage()
    acceptTrackers(win, storage)
    writeConsent(storage, 'declined')
    expect(followOtherTab(asked, win, storage, jar)).toEqual({ answered: true, reload: true })
  })

  it('does not count a page view for a tab that already runs (unlike a Back restore)', () => {
    const { win } = fakeWindow()
    const storage = fakeStorage()
    acceptTrackers(win, storage)
    const before = win.dataLayer?.length
    followOtherTab(asked, win, storage, jar)
    expect(win.dataLayer?.length).toBe(before)
  })

  it('ignores every other key, so the theme switch in another tab does nothing here', () => {
    const { win, scripts } = fakeWindow()
    const storage = fakeStorage({ [CONSENT_STORAGE_KEY]: 'accepted' })
    expect(followOtherTab({ key: 'run-theme' }, win, storage, jar)).toBeNull()
    expect(scripts).toHaveLength(0)
  })

  it('a cleared storage (key null) is re-read, and with no answer left the question stays', () => {
    const { win, scripts } = fakeWindow()
    expect(followOtherTab({ key: null }, win, fakeStorage(), jar)).toEqual({
      answered: false,
      reload: false,
    })
    expect(scripts).toHaveLength(0)
  })

  it('fails closed: junk under the consent key starts nothing', () => {
    const { win, scripts } = fakeWindow()
    const storage = fakeStorage({ [CONSENT_STORAGE_KEY]: 'yes please' })
    expect(followOtherTab(asked, win, storage, jar)).toEqual({ answered: false, reload: false })
    expect(scripts).toHaveLength(0)
  })
})

describe('when the browser gives no storage and no cookies', () => {
  const noStorage = () =>
    safeStorage(() => {
      throw new Error('SecurityError')
    })

  // The stand-in must answer every method the real one has, or a Decline would throw.
  it('the stand-in storage answers every call and keeps nothing', () => {
    const storage = noStorage()
    storage.setItem('anything', 'x')
    storage.removeItem('anything')
    expect(storage.getItem('anything')).toBeNull()
    expect(storage.key(0)).toBeNull()
    expect(storage.length).toBe(0)
  })

  it('Decline still works, and asks for no reload, when nothing can be stored or read', () => {
    const { win } = fakeWindow()
    const jar = {
      hostname: 'wear-run.com',
      readCookies: () => {
        throw new Error('cookies blocked')
      },
      writeCookie: () => {},
    }
    expect(() => declineTrackers(win, noStorage(), jar)).not.toThrow()
    expect(declineTrackers(win, noStorage(), jar)).toBe(false)
  })

  it('forgetting survives a storage whose every method throws', () => {
    const hostile = {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
      key: () => {
        throw new Error('denied')
      },
      length: 3,
    }
    const jar = { hostname: 'wear-run.com', readCookies: () => '', writeCookie: () => {} }
    expect(() => forgetTrackers(hostile, jar)).not.toThrow()
  })
})

/*
 * VISITS THAT ARE NOT REAL VISITORS MUST NOT BE COUNTED (2026-09-30). Read out of the
 * owner's Analytics that day, before the site had even deployed the tag: 13 "users" and 15
 * page views, every one from hostName `localhost`, which was this project's own checking.
 * Anywhere that is not the real site marks itself `traffic_type: internal`, the parameter
 * Google Analytics' own internal-traffic filter drops.
 */
describe('only the real site counts as a real visit', () => {
  const config = (hostname?: string) => {
    const { win } = fakeWindow()
    if (hostname !== undefined) win.location = { hostname }
    startTrackers(win)
    const entry = (win.dataLayer ?? [])
      .map((e) => Array.from(e as ArrayLike<unknown>))
      .find((e) => e[0] === 'config')
    return entry
  }

  it('on wear-run.com the visit is sent as it is', () => {
    expect(config('wear-run.com')).toEqual(['config', GA_MEASUREMENT_ID])
  })

  it('anywhere else it is marked internal: a developer’s machine, a preview, the old host', () => {
    for (const host of [
      'localhost',
      '127.0.0.1',
      'viewer.wear-run.help',
      'www.wear-run.com',
      'wear-run.com.evil.example',
    ]) {
      expect(config(host), host).toEqual([
        'config',
        GA_MEASUREMENT_ID,
        { traffic_type: 'internal' },
      ])
    }
  })

  it('an unknown place is internal too: the safe direction is to count too little', () => {
    expect(config()).toEqual(['config', GA_MEASUREMENT_ID, { traffic_type: 'internal' }])
  })
})

/*
 * STEP 3 (3 Nov 2026): the trackers start when the browser is idle. Measured live after the
 * Accept tap: 152 ms (home) and 401 ms (/products) of long tasks, longest 280 ms, just as the
 * visitor makes first taps. The fake window below has a hand-driven idle queue, plus a timer
 * for the ceiling, both on vitest's fake clock.
 */
describe('starting the trackers 3 s after Accept, one per quiet moment', () => {
  const jar = { hostname: 'wear-run.com', readCookies: () => '', writeCookie: () => {} }

  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  // This package is typed without DOM or Node globals (it runs in Workers too), so the timers
  // vi.useFakeTimers() replaces are reached through globalThis with their shape stated here, and
  // looked up at each call: a copy taken now would be the REAL timer, captured before beforeEach.
  const timerHost = () =>
    globalThis as unknown as {
      setTimeout(callback: () => void, ms: number): number
      clearTimeout(handle: number | undefined): void
    }
  const setTimeout = (callback: () => void, ms: number) => timerHost().setTimeout(callback, ms)
  const clearTimeout = (handle: number | undefined) => timerHost().clearTimeout(handle)

  /** A window with a timer and `requestIdleCallback` as a browser has them. */
  function idleWindow() {
    const { win, scripts } = fakeWindow()
    win.setTimeout = (callback, ms) => setTimeout(callback, ms)
    const queue = new Map<number, () => void>()
    const timers = new Map<number, number>()
    let next = 1
    win.requestIdleCallback = (callback, options) => {
      const handle = next++
      const run = () => {
        const cb = queue.get(handle)
        if (!cb) return
        queue.delete(handle)
        clearTimeout(timers.get(handle))
        cb()
      }
      queue.set(handle, callback)
      timers.set(handle, setTimeout(run, options?.timeout ?? 0))
      return handle
    }
    /** One quiet moment: what is waiting now runs; what it asks for waits for the next. */
    const goIdle = () => {
      for (const [handle, cb] of [...queue]) {
        queue.delete(handle)
        clearTimeout(timers.get(handle))
        cb()
      }
    }
    /** The 3 s after Accept, then quiet moments until nothing waits. */
    const settle = () => {
      vi.advanceTimersByTime(TRACKERS_DELAY_MS)
      while (queue.size) goIdle()
    }
    return { win, scripts, goIdle, settle, waiting: () => queue.size }
  }

  it('loads nothing at the tap, nor in the 3 s after it', () => {
    const { win, scripts, goIdle } = idleWindow()
    startTrackers(win)
    goIdle()
    vi.advanceTimersByTime(TRACKERS_DELAY_MS - 1)
    goIdle()
    expect(scripts).toHaveLength(0)
    expect(win.dataLayer).toBeUndefined()
    expect(win.runTrackersStarted).toBeFalsy()
  })

  it('then starts one tracker per quiet moment: Google, PostHog, Apollo, Ahrefs', () => {
    const { win, scripts, goIdle } = idleWindow()
    startTrackers(win)
    vi.advanceTimersByTime(TRACKERS_DELAY_MS)
    expect(scripts).toHaveLength(0)
    const hosts = () => scripts.map((s) => s.src.replace(/^https?:\/\/([^/]+).*/, '$1'))
    goIdle()
    expect(hosts()).toEqual(['www.googletagmanager.com'])
    expect(win.runTrackersStarted).toBe(true)
    goIdle()
    expect(hosts()).toHaveLength(2)
    expect(scripts[1]?.src).toBe('/rw/static/array.js')
    goIdle()
    expect(hosts()).toHaveLength(3)
    expect(hosts()[2]).toBe('assets.apollo.io')
    goIdle()
    expect(hosts()).toHaveLength(4)
    expect(hosts()[3]).toBe('analytics.ahrefs.com')
    // The fifth moment is Meta's file, which loads only on the live site: none here.
    goIdle()
    expect(hosts()).toHaveLength(4)
    expect(win.runTrackersPending).toBeUndefined()
  })

  it('never waits past the ceiling when the browser is never idle', () => {
    const { win, scripts } = idleWindow()
    startTrackers(win)
    vi.advanceTimersByTime(TRACKERS_DELAY_MS + TRACKERS_IDLE_TIMEOUT_MS - 1)
    expect(scripts).toHaveLength(0)
    vi.advanceTimersByTime(1 + 2 * TRACKERS_IDLE_TIMEOUT_MS)
    expect(scripts).toHaveLength(3)
    vi.advanceTimersByTime(TRACKERS_IDLE_TIMEOUT_MS)
    expect(scripts).toHaveLength(4)
  })

  it('asks the browser for the 2 s ceiling, after the 3 s', () => {
    const { win } = fakeWindow()
    win.setTimeout = (callback, ms) => setTimeout(callback, ms)
    const asked: unknown[] = []
    win.requestIdleCallback = (_cb, options) => {
      asked.push(options)
      return 1
    }
    startTrackers(win)
    expect(asked).toEqual([])
    vi.advanceTimersByTime(TRACKERS_DELAY_MS)
    expect(asked).toEqual([{ timeout: 2000 }])
  })

  it('a browser without requestIdleCallback paces each tracker step with a positive fallback delay instead of 0 ms', () => {
    const { win, scripts } = fakeWindow()
    const delays: number[] = []
    win.setTimeout = (callback, ms) => {
      delays.push(ms)
      return setTimeout(callback, ms)
    }
    startTrackers(win)
    expect(delays).toEqual([TRACKERS_DELAY_MS])
    vi.advanceTimersByTime(TRACKERS_DELAY_MS)
    expect(scripts).toHaveLength(0)

    // Each tracker step must wait TRACKERS_STEP_FALLBACK_MS (> 0), not 0 ms (iOS Safari INP).
    expect(TRACKERS_STEP_FALLBACK_MS).toBeGreaterThan(0)
    expect(delays.at(-1)).toBe(TRACKERS_STEP_FALLBACK_MS)
    vi.advanceTimersByTime(TRACKERS_STEP_FALLBACK_MS - 1)
    expect(scripts).toHaveLength(0)

    vi.advanceTimersByTime(1)
    expect(scripts).toHaveLength(1)
    expect(delays.at(-1)).toBe(TRACKERS_STEP_FALLBACK_MS)

    vi.advanceTimersByTime(TRACKERS_STEP_FALLBACK_MS)
    expect(scripts).toHaveLength(2)
    expect(delays.at(-1)).toBe(TRACKERS_STEP_FALLBACK_MS)

    vi.advanceTimersByTime(TRACKERS_STEP_FALLBACK_MS)
    expect(scripts).toHaveLength(3)
    expect(delays.at(-1)).toBe(TRACKERS_STEP_FALLBACK_MS)

    vi.advanceTimersByTime(TRACKERS_STEP_FALLBACK_MS)
    expect(scripts).toHaveLength(4)
  })

  it('defers tracker startup while initial 3D load is active until released, bounded by TRACKERS_DEFER_MAX_MS', () => {
    const { win, scripts, goIdle } = idleWindow()
    startTrackers(win)
    deferTrackers(win)

    // Past TRACKERS_DELAY_MS, trackers stay deferred while 3D is still loading.
    vi.advanceTimersByTime(TRACKERS_DELAY_MS)
    goIdle()
    expect(scripts).toHaveLength(0)

    // Releasing after TRACKERS_DELAY_MS immediately schedules the first tracker.
    releaseTrackers(win)
    goIdle()
    expect(scripts).toHaveLength(1)
  })

  it('boots deferred trackers at TRACKERS_DEFER_MAX_MS ceiling even if initial 3D load never finishes', () => {
    const { win, scripts, goIdle } = idleWindow()
    deferTrackers(win)
    startTrackers(win)

    vi.advanceTimersByTime(TRACKERS_DEFER_MAX_MS - 1)
    goIdle()
    expect(scripts).toHaveLength(0)

    vi.advanceTimersByTime(1)
    goIdle()
    expect(scripts).toHaveLength(1)
  })

  it('still cancels deferred trackers on Decline and boots immediately on lead events', () => {
    const cancelled = idleWindow()
    deferTrackers(cancelled.win)
    startTrackers(cancelled.win)
    cancelTrackers(cancelled.win)
    vi.advanceTimersByTime(TRACKERS_DEFER_MAX_MS)
    releaseTrackers(cancelled.win)
    cancelled.goIdle()
    expect(cancelled.scripts).toHaveLength(0)

    const lead = idleWindow()
    deferTrackers(lead.win)
    startTrackers(lead.win)
    trackerEvent(lead.win, 'contact_click', { method: 'whatsapp' })
    lead.goIdle()
    expect(lead.scripts).toHaveLength(1)

    const askLead = idleWindow()
    deferTrackers(askLead.win)
    startTrackers(askLead.win)
    trackerEvent(askLead.win, 'ask_about_garment', { garment_code: 'R-SNP', colour: 'Wine' })
    askLead.goIdle()
    expect(askLead.scripts).toHaveLength(1)
  })

  it('keeps the order: consent default is queued before config, after the wait too', () => {
    const { win, settle } = idleWindow()
    startTrackers(win)
    settle()
    const names = (win.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>)[0])
    expect(names.indexOf('consent')).toBe(0)
    expect(names.indexOf('consent')).toBeLessThan(names.indexOf('config'))
  })

  it('counts a second call while waiting as the same wait: four scripts, once', () => {
    const { win, scripts, settle } = idleWindow()
    startTrackers(win)
    startTrackers(win)
    vi.advanceTimersByTime(TRACKERS_DELAY_MS)
    startTrackers(win)
    settle()
    startTrackers(win)
    expect(scripts).toHaveLength(4)
  })

  it('Decline before the first start cancels it: nothing loads, no reload', () => {
    const { win, scripts, settle } = idleWindow()
    const storage = fakeStorage()
    acceptTrackers(win, storage)
    expect(declineTrackers(win, storage, jar)).toBe(false)
    // Nothing is cancelled: the timer and the idle callback still fire, find their queue gone,
    // and do nothing.
    settle()
    vi.advanceTimersByTime(TRACKERS_IDLE_TIMEOUT_MS * 4)
    expect(scripts).toHaveLength(0)
    expect(win.dataLayer).toBeUndefined()
    expect(win.runTrackersStarted).toBeFalsy()
    expect(readConsent(storage)).toBe('declined')
  })

  it('Decline between two trackers stops the rest and asks for a reload', () => {
    const { win, scripts, goIdle, settle } = idleWindow()
    const storage = fakeStorage()
    acceptTrackers(win, storage)
    vi.advanceTimersByTime(TRACKERS_DELAY_MS)
    goIdle()
    expect(scripts).toHaveLength(1)
    expect(declineTrackers(win, storage, jar)).toBe(true)
    settle()
    vi.advanceTimersByTime(TRACKERS_IDLE_TIMEOUT_MS * 4)
    expect(scripts).toHaveLength(1)
  })

  it('Decline after all four behaves as before: asks for a reload', () => {
    const { win, settle } = idleWindow()
    const storage = fakeStorage()
    acceptTrackers(win, storage)
    settle()
    expect(declineTrackers(win, storage, jar)).toBe(true)
  })

  it('another tab declining while we wait cancels the start, with no reload', () => {
    const { win, scripts, settle } = idleWindow()
    const storage = fakeStorage({ [CONSENT_STORAGE_KEY]: 'accepted' })
    startTrackers(win)
    writeConsent(storage, 'declined')
    expect(followOtherTab({ key: CONSENT_STORAGE_KEY }, win, storage, jar)).toEqual({
      answered: true,
      reload: false,
    })
    settle()
    expect(scripts).toHaveLength(0)
  })

  it('a Back restore that finds Decline while we wait cancels the start', () => {
    const { win, scripts, settle } = idleWindow()
    const storage = fakeStorage({ [CONSENT_STORAGE_KEY]: 'accepted' })
    restoreTrackers(win, storage, jar)
    writeConsent(storage, 'declined')
    expect(restoreTrackers(win, storage, jar)).toEqual({ answered: true, reload: false })
    settle()
    expect(scripts).toHaveLength(0)
  })

  it('a returning visitor who accepted still gets all four, the same way', () => {
    const { win, scripts, settle } = idleWindow()
    startTrackers(win) // what the banner does on load for a stored "accepted"
    settle()
    expect(scripts).toHaveLength(4)
  })

  it('a tap during the wait is sent after the consent default, and dropped by a Decline', () => {
    const kept = idleWindow()
    startTrackers(kept.win)
    trackerEvent(kept.win, 'contact_click', { method: 'whatsapp' })
    expect(kept.win.dataLayer).toBeUndefined()
    kept.settle()
    const queue = (kept.win.dataLayer ?? []).map((e) => Array.from(e as ArrayLike<unknown>))
    expect(queue.map((e) => e[0])).toEqual(['consent', 'js', 'config', 'event'])
    expect(queue.at(-1)).toEqual(['event', 'contact_click', { method: 'whatsapp' }])

    const dropped = idleWindow()
    startTrackers(dropped.win)
    trackerEvent(dropped.win, 'contact_click', { method: 'whatsapp' })
    cancelTrackers(dropped.win)
    dropped.settle()
    expect(dropped.win.dataLayer).toBeUndefined()
  })

  it('a tap after Google started but before PostHog goes straight to Google', () => {
    const { win, goIdle } = idleWindow()
    startTrackers(win)
    vi.advanceTimersByTime(TRACKERS_DELAY_MS)
    goIdle()
    trackerEvent(win, 'contact_click', { method: 'email' })
    const last = Array.from((win.dataLayer ?? []).at(-1) as ArrayLike<unknown>)
    expect(last).toEqual(['event', 'contact_click', { method: 'email' }])
  })

  it.each([
    ['inquiry_sent', {}],
    ['contact_click', { method: 'whatsapp', place: 'hero' }],
    [TEMPLATE_DOWNLOADED_EVENT, { template: 'tech-pack' }],
    ['ask_about_garment', { garment_code: 'R-SNP', colour: 'Wine' }],
  ] as const)(
    'after Accept, a queued lead event (%s) boots trackers at once instead of waiting for TRACKERS_DELAY_MS',
    (eventName, params) => {
      const { win, scripts, goIdle, settle } = idleWindow()
      const storage = fakeStorage()
      acceptTrackers(win, storage)
      // 0 ms elapsed: nothing has booted yet.
      goIdle()
      expect(scripts).toHaveLength(0)

      // Lead event fires while trackers are pending: boots immediately on the next idle slice.
      trackerEvent(win, eventName, { ...params })
      goIdle()
      expect(scripts).toHaveLength(1)
      expect(scripts[0]?.src).toContain('googletagmanager.com')
      const queue = (win.dataLayer ?? []).map((e) => Array.from(e as ArrayLike<unknown>))
      expect(queue.map((e) => e[0])).toEqual(['consent', 'js', 'config', 'event'])
      expect(queue.at(-1)).toEqual(['event', eventName, params])

      // Remaining trackers finish, and the original 3 s timer firing later does NOT double-boot.
      settle()
      expect(scripts).toHaveLength(4)
      vi.advanceTimersByTime(TRACKERS_DELAY_MS * 2)
      settle()
      expect(scripts).toHaveLength(4)
    },
  )

  it('a non-lead event during the wait does NOT bypass TRACKERS_DELAY_MS', () => {
    const { win, scripts, goIdle } = idleWindow()
    startTrackers(win)
    trackerEvent(win, 'language_note_shown', { lang: 'ru' })
    goIdle()
    expect(scripts).toHaveLength(0)
    vi.advanceTimersByTime(TRACKERS_DELAY_MS)
    goIdle()
    expect(scripts).toHaveLength(1)
  })

  it('before Accept, after Decline, or under GPC, a lead event never queues or boots trackers', () => {
    // Before Accept
    const fresh = idleWindow()
    trackerEvent(fresh.win, 'inquiry_sent')
    trackerEvent(fresh.win, 'contact_click', { method: 'whatsapp', place: 'hero' })
    trackerEvent(fresh.win, TEMPLATE_DOWNLOADED_EVENT, { template: 'tech-pack' })
    trackerEvent(fresh.win, 'ask_about_garment', { garment_code: 'R-SNP', colour: 'Wine' })
    trackerEvent(fresh.win, 'spec_sheet_printed', { garment_code: 'R-SNP', colour: 'Wine' })
    trackerEvent(fresh.win, 'garment_link_shared', {
      garment_code: 'R-SNP',
      colour: 'Wine',
      method: 'share',
    })
    fresh.settle()
    expect(fresh.scripts).toHaveLength(0)
    expect(fresh.win.dataLayer).toBeUndefined()

    // Under GPC with no stored Accept: drive the real boot decision (mirroring ConsentBanner)
    const gpcWin = idleWindow()
    gpcWin.win.navigator = { globalPrivacyControl: true }
    const gpcChoice = effectiveConsent(fakeStorage(), gpcWin.win.navigator)
    expect(gpcChoice).toBe('declined')
    if (gpcChoice === 'accepted') startTrackers(gpcWin.win)
    expect(gpcWin.win.runTrackersPending).toBeUndefined()
    trackerEvent(gpcWin.win, 'inquiry_sent')
    gpcWin.settle()
    expect(gpcWin.scripts).toHaveLength(0)
    expect(gpcWin.win.dataLayer).toBeUndefined()

    // After Decline during the wait
    const declined = idleWindow()
    const storage = fakeStorage()
    acceptTrackers(declined.win, storage)
    declineTrackers(declined.win, storage, jar)
    trackerEvent(declined.win, 'inquiry_sent')
    declined.settle()
    expect(declined.scripts).toHaveLength(0)
    expect(declined.win.dataLayer).toBeUndefined()
  })

  it('Decline after an early start, before the idle callback runs, still cancels trackers', () => {
    const { win, scripts, settle } = idleWindow()
    const storage = fakeStorage()
    acceptTrackers(win, storage)
    // contact_click skips TRACKERS_DELAY_MS and queues the first idle callback.
    trackerEvent(win, 'contact_click', { method: 'whatsapp', place: 'hero' })
    // Visitor declines before that idle callback runs.
    declineTrackers(win, storage, jar)
    settle()
    expect(scripts).toHaveLength(0)
    expect(win.dataLayer).toBeUndefined()
  })
})

/** Every call made to Meta's queue, as plain arrays, oldest first. */
function metaCalls(win: TrackerWindow): unknown[][] {
  const fbq = win.fbq as { queue?: ArrayLike<unknown>[] } | undefined
  return (fbq?.queue ?? []).map((entry) => Array.from(entry))
}
const liveJar = { hostname: 'wear-run.com', readCookies: () => '', writeCookie: () => {} }

/*
 * The Meta Pixel (owner, 2026-12-09). Each test is a way it could break its promise without anyone
 * seeing it: starting before Accept or off the live site, losing the inquiry that matters most,
 * sending more than the three events, or staying after Decline.
 */
describe('the Meta Pixel', () => {
  function liveWindow() {
    const made = fakeWindow()
    made.win.location = { hostname: 'wear-run.com' }
    return made
  }

  it('never starts off the live site, so no test or preview reaches the real dataset', () => {
    for (const hostname of [
      undefined,
      'localhost',
      '127.0.0.1',
      'wear-run.help',
      'cms.wear-run.help',
    ]) {
      const { win, scripts } = fakeWindow()
      if (hostname) win.location = { hostname }
      startTrackers(win)
      expect(win.fbq).toBeUndefined()
      expect(scripts).toHaveLength(4)
      expect(scripts.some((s) => s.src.includes('facebook'))).toBe(false)
    }
  })

  it('never starts before Accept: an event alone starts nothing', () => {
    const { win, scripts } = liveWindow()
    trackerEvent(win, 'inquiry_sent')
    trackerEvent(win, 'contact_click', { method: 'whatsapp' })
    expect(win.fbq).toBeUndefined()
    expect(scripts).toHaveLength(0)
  })

  it('on the live site after Accept: autoConfig off, init with no matching data, one PageView, then its file', () => {
    const { win, scripts } = liveWindow()
    startTrackers(win)
    expect(metaCalls(win)).toEqual([
      ['set', 'autoConfig', false, META_PIXEL_ID],
      ['init', META_PIXEL_ID],
      ['track', 'PageView'],
    ])
    expect(scripts).toHaveLength(5)
    expect(scripts[4]?.src).toBe('https://connect.facebook.net/en_US/fbevents.js')
    expect(scripts[4]?.async).toBe(true)
  })

  /*
   * ⚠️ THE INQUIRY. `inquiry_sent` fires on the page after Send, before the 3 s delay runs out, so it
   * waits in the queue; the queue is emptied when Google starts. Meta must be there by then.
   */
  it('a sent inquiry that waited for the start reaches Meta as exactly one Lead', () => {
    const { win } = liveWindow()
    let held: (() => void) | undefined
    win.setTimeout = (callback) => {
      held = callback
      return 0
    }
    startTrackers(win)
    trackerEvent(win, 'inquiry_sent')
    delete win.setTimeout // the quiet moments then run at once
    held?.()
    const tracks = metaCalls(win).filter((c) => c[0] === 'track')
    expect(tracks).toEqual([
      ['track', 'PageView'],
      ['track', 'Lead'],
    ])
  })

  it('after the start: an inquiry is a Lead, a contact tap is a Contact, and nothing else is sent', () => {
    const { win } = liveWindow()
    startTrackers(win)
    trackerEvent(win, 'inquiry_sent')
    trackerEvent(win, 'contact_click', { method: 'email' })
    for (const other of [
      'ask_about_garment',
      'spec_sheet_printed',
      'garment_link_shared',
      'job_application_sent',
      'garment_3d_engaged',
      'page_view',
      'toString',
      '__proto__',
    ]) {
      trackerEvent(win, other, { garment_code: 'R-SNP' })
    }
    const tracks = metaCalls(win).filter((c) => c[0] === 'track')
    expect(tracks).toEqual([
      ['track', 'PageView'],
      ['track', 'Lead'],
      ['track', 'Contact'],
    ])
    // No parameters ever go with them: no garment, no method, nothing typed.
    expect(tracks.every((c) => c.length === 2)).toBe(true)
    expect(META_EVENTS).toEqual({ inquiry_sent: 'Lead', contact_click: 'Contact' })
  })

  it('Decline after Accept tells Meta to stop before the reload', () => {
    const { win } = liveWindow()
    startTrackers(win)
    expect(declineTrackers(win, fakeStorage(), liveJar)).toBe(true)
    expect(metaCalls(win).at(-1)).toEqual(['consent', 'revoke'])
  })

  it('a Decline made in another tab tells Meta to stop too', () => {
    const { win } = liveWindow()
    startTrackers(win)
    const storage = fakeStorage({ [CONSENT_STORAGE_KEY]: 'declined' })
    expect(followOtherTab({ key: CONSENT_STORAGE_KEY }, win, storage, liveJar)?.reload).toBe(true)
    expect(metaCalls(win).at(-1)).toEqual(['consent', 'revoke'])
  })

  // Meta counts a pushState move itself (measured 2026-12-09); a back/forward restore is not one,
  // so the site sends that PageView (the plan's rule; Meta's own handling of a restore is not measured).
  it('a page restored by Back or Forward is one more PageView; a declined restore revokes', () => {
    const accepted = liveWindow()
    startTrackers(accepted.win)
    restoreTrackers(accepted.win, fakeStorage({ [CONSENT_STORAGE_KEY]: 'accepted' }), liveJar)
    expect(metaCalls(accepted.win).filter((c) => c[0] === 'track')).toEqual([
      ['track', 'PageView'],
      ['track', 'PageView'],
    ])
    const declined = liveWindow()
    startTrackers(declined.win)
    restoreTrackers(declined.win, fakeStorage({ [CONSENT_STORAGE_KEY]: 'declined' }), liveJar)
    expect(metaCalls(declined.win).at(-1)).toEqual(['consent', 'revoke'])
  })

  it('Decline removes what Meta stored on this site (measured: _fbp, two localStorage keys)', () => {
    const storage = fakeStorage({
      lastExternalReferrer: 'facebook',
      lastExternalReferrerTime: '1',
      'run-theme': 'dark',
      [CONSENT_STORAGE_KEY]: 'declined',
    })
    const cookies: string[] = []
    forgetTrackers(storage, {
      hostname: 'wear-run.com',
      readCookies: () => '_fbp=fb.1.1.1; other=1',
      writeCookie: (value) => void cookies.push(value),
    })
    expect([...storage.data.keys()].sort()).toEqual([CONSENT_STORAGE_KEY, 'run-theme'].sort())
    expect(cookies).toContain('_fbp=; Max-Age=0; Path=/; Domain=.wear-run.com')
    expect(cookies.some((c) => c.startsWith('other='))).toBe(false)
  })

  /*
   * ⚠️ `_fbc` WAS LEFT BEHIND (measured live on wear-run.com, 9 Dec 2026, every Meta event request
   * blocked before it left): a visit carrying `?fbclid=…`, as every click on a Facebook or Instagram
   * ad does, made fbevents set `_fbc=fb.1.<time>.<fbclid>` on `.wear-run.com` for 90 days beside
   * `_fbp`. Accept, then Decline, removed `_fbp` and the two localStorage keys and kept `_fbc`, while
   * the privacy page says declining removes what these services stored in your browser.
   */
  it('Decline removes the ad-click cookie _fbc too (left behind until 9 Dec 2026)', () => {
    const cookies: string[] = []
    forgetTrackers(fakeStorage({}), {
      hostname: 'wear-run.com',
      readCookies: () => '_fbc=fb.1.1796817572970.IwAR0abc; _fbp=fb.1.1.1; _fbcx=keep',
      writeCookie: (value) => void cookies.push(value),
    })
    expect(cookies).toContain('_fbc=; Max-Age=0; Path=/; Domain=.wear-run.com')
    expect(cookies).toContain('_fbc=; Max-Age=0; Path=/')
    expect(cookies).toContain('_fbp=; Max-Age=0; Path=/; Domain=.wear-run.com')
    // Exact names only: a cookie that merely starts with "_fbc" is not Meta's and stays.
    expect(cookies.some((c) => c.startsWith('_fbcx='))).toBe(false)
  })
})

describe('loaderTiming: how long a loading screen showed, after Accept only (12 Nov 2026, F3)', () => {
  type Captured = Array<[string, Record<string, unknown>]>
  const windowWith = (posthog: unknown, started: boolean) => {
    const timers: Array<() => void> = []
    const win = {
      posthog,
      runTrackersStarted: started,
      setTimeout: (fn: () => void) => timers.push(fn),
      document: { createElement: () => ({}), head: { appendChild: () => {} } },
    }
    return { win: win as unknown as Parameters<typeof loaderTiming>[0], timers }
  }

  it('sends nothing, and waits for nothing, when the visitor has not accepted', () => {
    const { win, timers } = windowWith(undefined, false)
    loaderTiming(win, 'curtain', 1520, 'ready')
    expect(timers).toHaveLength(0)
  })

  it('sends one event with the loader, the whole milliseconds and the reason', () => {
    const seen: Captured = []
    const posthog = {
      capture: (name: string, props: Record<string, unknown>) => seen.push([name, props]),
    }
    const { win } = windowWith(posthog, true)
    loaderTiming(win, 'garment_opening', 2350.6, 'ready')
    expect(seen).toEqual([
      ['loader_timing', { loader: 'garment_opening', shown_ms: 2351, reason: 'ready' }],
    ])
  })

  it('waits for PostHog to finish starting, then sends once', () => {
    const seen: Captured = []
    const { win, scripts } = fakeWindow()
    startTrackers(win)
    loaderTiming(win, 'curtain', 1600, 'cap')
    expect(seen).toHaveLength(0)
    win.posthog = {
      capture: (name: string, props: Record<string, unknown>) => seen.push([name, props]),
    }
    scripts[1]?.onload?.()
    expect(seen).toEqual([['loader_timing', { loader: 'curtain', shown_ms: 1600, reason: 'cap' }]])
  })
})

/**
 * Leads in PostHog (owner, 10 Dec 2026, "Count leads in PostHog"): the media report found PostHog
 * had page views but no lead event, so which page brought a lead could not be read. What would have
 * to break for these to fail: a lead that never reaches PostHog, one sent before Accept, any other
 * event leaking into it, or a lead made before the trackers start and lost in their queue.
 */
describe('lead events reach PostHog after Accept, and only those', () => {
  type Captured = Array<[string, Record<string, unknown>, Record<string, unknown> | undefined]>
  const started = (seen: Captured) => {
    const timers: Array<() => void> = []
    const win = {
      runTrackersStarted: true,
      setTimeout: (fn: () => void) => timers.push(fn),
      posthog: {
        capture: (
          name: string,
          props: Record<string, unknown>,
          options?: Record<string, unknown>,
        ) => seen.push([name, props, options]),
      },
      dataLayer: [] as unknown[],
      document: { createElement: () => ({}), head: { appendChild: () => {} } },
    }
    return { win: win as unknown as Parameters<typeof trackerEvent>[0], timers }
  }

  it('names the five lead and viewer garment events forwarded to PostHog', () => {
    expect([...POSTHOG_LEAD_EVENTS].sort()).toEqual(
      [
        'ask_about_garment',
        'contact_click',
        'garment_3d_engaged',
        'inquiry_sent',
        TEMPLATE_DOWNLOADED_EVENT,
      ].sort(),
    )
  })

  it('sends each lead and viewer garment event to PostHog with sendBeacon transport and only its own small values', () => {
    const seen: Captured = []
    const { win } = started(seen)
    trackerEvent(win, 'inquiry_sent')
    trackerEvent(win, 'contact_click', { method: 'whatsapp', place: 'hero' })
    trackerEvent(win, TEMPLATE_DOWNLOADED_EVENT, { template: 'tech-pack' })
    trackerEvent(win, 'garment_3d_engaged', {
      garment_code: 'R-SNP',
      colour: 'Wine',
      trigger: 'dwell',
    })
    trackerEvent(win, 'ask_about_garment', { garment_code: 'R-SNP', colour: 'Wine' })
    expect(seen).toEqual([
      ['inquiry_sent', {}, { transport: 'sendBeacon' }],
      ['contact_click', { method: 'whatsapp', place: 'hero' }, { transport: 'sendBeacon' }],
      [TEMPLATE_DOWNLOADED_EVENT, { template: 'tech-pack' }, { transport: 'sendBeacon' }],
      [
        'garment_3d_engaged',
        { garment_code: 'R-SNP', colour: 'Wine', trigger: 'dwell' },
        { transport: 'sendBeacon' },
      ],
      ['ask_about_garment', { garment_code: 'R-SNP', colour: 'Wine' }, { transport: 'sendBeacon' }],
    ])
  })

  it('Decline forgets where the page load began, so a later Accept finds no source', () => {
    const page = { location: { pathname: '/', search: '?utm_source=google' }, document: {} }
    const win = page as unknown as TrackerWindow
    noteLanding(win)
    expect(win.runLanding).toEqual({ path: '/', search: '?utm_source=google' })
    cancelTrackers(win)
    noteLanding(win)
    expect(win.runLanding).toBeNull()
    expect(captureVisitSource(win)).toEqual({})
  })

  it('omits sendBeacon transport for non-beacon events like loaderTiming', () => {
    const seen: Captured = []
    const { win } = started(seen)
    loaderTiming(win, 'garment_opening', 1200, 'ready')
    expect(seen).toEqual([
      ['loader_timing', { loader: 'garment_opening', shown_ms: 1200, reason: 'ready' }, undefined],
    ])
  })

  it('keeps non-lead events out of PostHog (Google still hears them)', () => {
    const seen: Captured = []
    const { win } = started(seen)
    trackerEvent(win, 'job_application_sent')
    trackerEvent(win, 'language_note_shown', { lang: 'ru' })
    expect(seen).toEqual([])
    expect((win as unknown as { dataLayer: unknown[] }).dataLayer.length).toBeGreaterThan(0)
  })

  it('sends nothing, and waits for nothing, for a visitor who has not accepted', () => {
    const seen: Captured = []
    const { win, timers } = started(seen)
    const declined = win as unknown as { runTrackersStarted: boolean }
    declined.runTrackersStarted = false
    trackerEvent(win, 'inquiry_sent')
    expect(seen).toEqual([])
    expect(timers).toHaveLength(0)
  })

  it('a lead made before the trackers start reaches PostHog once array.js initializes, still by sendBeacon', () => {
    const seen: Array<[string, Record<string, unknown>, unknown]> = []
    const timers: Array<() => void> = []
    const { win, scripts } = fakeWindow()
    win.setTimeout = (fn: () => void) => timers.push(fn)
    startTrackers(win)
    loaderTiming(win, 'curtain', 1200, 'ready')
    trackerEvent(win, 'inquiry_sent')
    expect(seen).toEqual([])
    while (timers.length > 0) timers.shift()?.()
    win.posthog = {
      capture: (name: string, props: Record<string, unknown>, options?: unknown) =>
        seen.push([name, props, options]),
    }
    scripts[1]?.onload?.()
    // The page may already be leaving when array.js lands, so the queue keeps the lead's transport,
    // and an event that is no lead keeps none.
    expect(seen).toEqual([
      ['loader_timing', { loader: 'curtain', shown_ms: 1200, reason: 'ready' }, undefined],
      ['inquiry_sent', {}, { transport: 'sendBeacon' }],
    ])
  })
})

describe('PostHog pre-boot beacon fallback on pagehide and visibilitychange', () => {
  function beaconWindow(
    options: {
      hostname?: string | undefined
      href?: string | null
      pathname?: string
      sendBeaconResult?: boolean
      hasSendBeacon?: boolean
      storedDistinctId?: string
      storedSesid?: unknown
      rawStorage?: string
      cookieDistinctId?: string
      cookieSesid?: unknown
      rawCookie?: string
      gpc?: boolean
      webdriver?: boolean
      userAgent?: string
    } = {},
  ) {
    const { win, scripts } = fakeWindow()
    const winListeners = new Map<string, Array<() => void>>()
    const docListeners = new Map<string, Array<() => void>>()
    const beacons: Array<{ url: string; body: string }> = []
    const fetches: Array<{ url: string; init: Record<string, unknown> }> = []
    const storageWrites: Array<[string, string]> = []

    const timers: Array<() => void> = []
    win.setTimeout = (fn) => timers.push(fn)
    if (options.hostname !== undefined) {
      const href =
        options.href === null ? undefined : (options.href ?? `https://${options.hostname}/contact`)
      win.location = {
        hostname: options.hostname,
        ...(href !== undefined ? { href } : {}),
        ...(options.pathname !== undefined ? { pathname: options.pathname } : {}),
      }
    }
    win.addEventListener = (type, fn) => {
      const list = winListeners.get(type) ?? []
      list.push(fn)
      winListeners.set(type, list)
    }
    win.document.addEventListener = (type, fn) => {
      const list = docListeners.get(type) ?? []
      list.push(fn)
      docListeners.set(type, list)
    }
    win.document.visibilityState = 'visible'
    const key = `ph_${POSTHOG_PROJECT_TOKEN}_posthog`
    if (options.rawCookie !== undefined) {
      win.document.cookie = options.rawCookie
    } else if (options.cookieDistinctId !== undefined || options.cookieSesid !== undefined) {
      const cookiePayload: Record<string, unknown> = {}
      if (options.cookieDistinctId !== undefined)
        cookiePayload.distinct_id = options.cookieDistinctId
      if (options.cookieSesid !== undefined) cookiePayload.$sesid = options.cookieSesid
      win.document.cookie = `${key}=${encodeURIComponent(JSON.stringify(cookiePayload))}`
    }
    const initialStore: Record<string, string> = {}
    if (options.rawStorage !== undefined) {
      initialStore[key] = options.rawStorage
    } else if (options.storedDistinctId !== undefined || options.storedSesid !== undefined) {
      const storagePayload: Record<string, unknown> = {}
      if (options.storedDistinctId !== undefined) {
        storagePayload.distinct_id = options.storedDistinctId
      }
      if (options.storedSesid !== undefined) storagePayload.$sesid = options.storedSesid
      initialStore[key] = JSON.stringify(storagePayload)
    }
    const store = fakeStorage(initialStore)
    win.localStorage = {
      getItem: (k) => store.getItem(k),
    }
    // Track any accidental write attempts via Object.assign if called
    ;(win.localStorage as unknown as { setItem: (k: string, v: string) => void }).setItem = (
      k,
      v,
    ) => {
      storageWrites.push([k, v])
    }
    win.crypto = { randomUUID: () => 'ephemeral-uuid-1234' }
    const nav: Record<string, unknown> = {}
    if (options.gpc) nav.globalPrivacyControl = true
    if (options.webdriver !== undefined) nav.webdriver = options.webdriver
    if (options.userAgent !== undefined) nav.userAgent = options.userAgent
    if (options.hasSendBeacon !== false) {
      nav.sendBeacon = (url: string, body = '') => {
        beacons.push({ url, body })
        return options.sendBeaconResult ?? true
      }
    }
    win.navigator = nav
    win.fetch = (url, init) => {
      fetches.push({ url, init: (init ?? {}) as Record<string, unknown> })
      return Promise.resolve({})
    }

    const firePagehide = () => {
      for (const fn of winListeners.get('pagehide') ?? []) fn()
    }
    const fireHidden = () => {
      win.document.visibilityState = 'hidden'
      for (const fn of docListeners.get('visibilitychange') ?? []) fn()
    }

    return {
      win,
      scripts,
      timers,
      beacons,
      fetches,
      storageWrites,
      firePagehide,
      fireHidden,
    }
  }

  it('flushes queued lead events via sendBeacon to /rw/capture/ on pagehide on wear-run.com', () => {
    const ctx = beaconWindow({
      hostname: 'wear-run.com',
      href: 'https://wear-run.com/contact',
      pathname: '/contact',
      storedDistinctId: 'anon-existing-99',
      storedSesid: [1765600000000, '019b1234-session-id', 1765599000000],
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    })
    startTrackers(ctx.win)
    trackerEvent(ctx.win, 'contact_click', { method: 'whatsapp', location: 'contact_hero' })
    expect(ctx.beacons).toHaveLength(0)

    ctx.firePagehide()
    expect(ctx.beacons).toHaveLength(1)
    expect(ctx.beacons[0]?.url).toBe('/rw/capture/')
    const payload = JSON.parse(ctx.beacons[0]?.body ?? '{}')
    expect(payload).toEqual({
      api_key: POSTHOG_PROJECT_TOKEN,
      event: 'contact_click',
      distinct_id: 'anon-existing-99',
      properties: {
        method: 'whatsapp',
        location: 'contact_hero',
        $process_person_profile: false,
        $host: 'wear-run.com',
        $lib: 'web',
        $lib_version: 'beacon',
        $current_url: 'https://wear-run.com/contact',
        $pathname: '/contact',
        $session_id: '019b1234-session-id',
        $device_type: 'Desktop',
      },
    })
    expect(ctx.storageWrites).toEqual([])
  })

  it('reuses distinct_id and $sesid from localStorage or cookie, and falls back to crypto UUIDs for first-time accepters', () => {
    const fromCookie = beaconWindow({
      hostname: 'wear-run.com',
      cookieDistinctId: 'cookie-id-42',
      cookieSesid: [1765600000000, 'cookie-session-42', 1765599000000],
    })
    startTrackers(fromCookie.win)
    trackerEvent(fromCookie.win, 'inquiry_sent')
    fromCookie.firePagehide()
    expect(fromCookie.beacons).toHaveLength(1)
    const cookiePayload = JSON.parse(fromCookie.beacons[0]?.body ?? '{}')
    expect(cookiePayload.distinct_id).toBe('cookie-id-42')
    expect(cookiePayload.properties.$session_id).toBe('cookie-session-42')
    expect(fromCookie.storageWrites).toEqual([])

    // Consented first-time accepter with no persisted PostHog storage yet gets fallback UUIDs.
    const fresh = beaconWindow({ hostname: 'wear-run.com' })
    let uuidSeq = 0
    fresh.win.crypto = { randomUUID: () => `fallback-uuid-${++uuidSeq}` }
    startTrackers(fresh.win)
    trackerEvent(fresh.win, 'inquiry_sent')
    fresh.fireHidden()
    expect(fresh.beacons).toHaveLength(1)
    const freshPayload = JSON.parse(fresh.beacons[0]?.body ?? '{}')
    expect(freshPayload.distinct_id).toBe('fallback-uuid-1')
    expect(freshPayload.properties.$session_id).toBe('fallback-uuid-2')
    expect(fresh.storageWrites).toEqual([])

    // Preserves persisted distinct_id while generating fallback sessionId.
    const distinctOnly = beaconWindow({
      hostname: 'wear-run.com',
      storedDistinctId: 'anon-no-session',
    })
    startTrackers(distinctOnly.win)
    trackerEvent(distinctOnly.win, 'contact_click', { method: 'whatsapp', location: 'hero' })
    distinctOnly.firePagehide()
    expect(distinctOnly.beacons).toHaveLength(1)
    const distinctOnlyPayload = JSON.parse(distinctOnly.beacons[0]?.body ?? '{}')
    expect(distinctOnlyPayload.distinct_id).toBe('anon-no-session')
    expect(distinctOnlyPayload.properties.$session_id).toBe('ephemeral-uuid-1234')

    // Preserves persisted sessionId while generating fallback distinct_id.
    const sessionOnly = beaconWindow({
      hostname: 'wear-run.com',
      storedSesid: [1765600000000, 'session-without-distinct', 1765599000000],
    })
    startTrackers(sessionOnly.win)
    trackerEvent(sessionOnly.win, 'contact_click', { method: 'whatsapp', location: 'hero' })
    sessionOnly.firePagehide()
    expect(sessionOnly.beacons).toHaveLength(1)
    const sessionOnlyPayload = JSON.parse(sessionOnly.beacons[0]?.body ?? '{}')
    expect(sessionOnlyPayload.distinct_id).toBe('ephemeral-uuid-1234')
    expect(sessionOnlyPayload.properties.$session_id).toBe('session-without-distinct')
  })

  it('falls back to crypto.getRandomValues when randomUUID is absent, and fails closed when crypto is unavailable', () => {
    const getRandomOnly = beaconWindow({ hostname: 'wear-run.com' })
    getRandomOnly.win.crypto = {
      getRandomValues: (arr: Uint8Array) => {
        for (let i = 0; i < arr.length; i += 1) arr[i] = i + 1
        return arr
      },
    }
    startTrackers(getRandomOnly.win)
    trackerEvent(getRandomOnly.win, 'inquiry_sent')
    getRandomOnly.firePagehide()
    expect(getRandomOnly.beacons).toHaveLength(1)
    const payload = JSON.parse(getRandomOnly.beacons[0]?.body ?? '{}')
    const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    expect(payload.distinct_id).toMatch(uuidV4)
    expect(payload.properties.$session_id).toMatch(uuidV4)

    // When storage is malformed and crypto is unavailable, fail closed.
    const noCrypto = beaconWindow({
      hostname: 'wear-run.com',
      rawStorage: '{not-valid-json',
      rawCookie: `ph_${POSTHOG_PROJECT_TOKEN}_posthog=%ZZbad`,
    })
    delete noCrypto.win.crypto
    startTrackers(noCrypto.win)
    trackerEvent(noCrypto.win, 'inquiry_sent')
    noCrypto.firePagehide()
    expect(noCrypto.beacons).toHaveLength(0)
    expect(noCrypto.fetches).toHaveLength(0)
    expect(noCrypto.storageWrites).toEqual([])
  })

  it('includes captured external referrer and UTM fields in exit beacons and prevents wear-run.com self-referrals', () => {
    const session = fakeStorage()
    const entry = beaconWindow({
      hostname: 'wear-run.com',
      href: 'https://wear-run.com/products/rxps/wine?utm_source=google&utm_medium=cpc&utm_campaign=fall&utm_term=hoodie&utm_content=hero',
      pathname: '/products/rxps/wine',
    })
    entry.win.sessionStorage = session
    entry.win.localStorage = acceptedStore()
    entry.win.document.referrer = 'https://www.google.com/search?q=custom+activewear'
    startTrackers(entry.win)

    // Simulate internal navigation to /contact where document.referrer becomes wear-run.com.
    const contact = beaconWindow({
      hostname: 'wear-run.com',
      href: 'https://wear-run.com/contact',
      pathname: '/contact',
    })
    contact.win.sessionStorage = session
    contact.win.localStorage = acceptedStore()
    contact.win.document.referrer = 'https://wear-run.com/products/rxps/wine'
    startTrackers(contact.win)
    trackerEvent(contact.win, 'contact_click', { method: 'whatsapp', location: 'contact_hero' })
    contact.firePagehide()

    expect(contact.beacons).toHaveLength(1)
    const props = JSON.parse(contact.beacons[0]?.body ?? '{}').properties
    expect(props).toMatchObject({
      $referrer: 'https://www.google.com/search?q=custom+activewear',
      $referring_domain: 'www.google.com',
      $initial_referring_domain: 'www.google.com',
      utm_source: 'google',
      utm_medium: 'cpc',
      utm_campaign: 'fall',
      utm_term: 'hoodie',
      utm_content: 'hero',
      method: 'whatsapp',
      location: 'contact_hero',
    })
  })

  it('reads and stores no source once the stored answer is not Accept (a late PostHog onload after Decline)', () => {
    // #971 review, 19 Dec 2026: PostHog's onload ran after Decline and wrote run-attribution again.
    const session = fakeStorage()
    const page = beaconWindow({
      hostname: 'wear-run.com',
      href: 'https://wear-run.com/?utm_source=google',
      pathname: '/',
    })
    page.win.sessionStorage = session
    const consent = acceptedStore()
    page.win.localStorage = consent
    page.win.document.referrer = 'https://www.google.com/'
    startTrackers(page.win)
    while (page.timers.length > 0) page.timers.shift()?.()
    session.removeItem('run-attribution')
    writeConsent(consent, 'declined')
    const registered: Array<Record<string, unknown>> = []
    page.win.posthog = {
      register_for_session: (props: Record<string, unknown>) => registered.push(props),
      capture: () => {},
    }
    for (const script of page.scripts) script.onload?.()
    expect(session.getItem('run-attribution')).toBeNull()
    expect(registered).toEqual([])
  })

  it('passes preserved external attribution to PostHog on boot and queue flush, and survives throwing sessionStorage', () => {
    const session = fakeStorage()
    const landing = beaconWindow({
      hostname: 'wear-run.com',
      href: 'https://wear-run.com/?utm_source=linkedin&utm_medium=social',
      pathname: '/',
    })
    landing.win.sessionStorage = session
    landing.win.localStorage = acceptedStore()
    landing.win.document.referrer = 'https://www.linkedin.com/feed/'
    startTrackers(landing.win)

    // Internal navigation overwrites document.referrer with wear-run.com before PostHog boots.
    const nextPage = beaconWindow({
      hostname: 'wear-run.com',
      href: 'https://wear-run.com/contact',
      pathname: '/contact',
    })
    nextPage.win.sessionStorage = session
    nextPage.win.localStorage = acceptedStore()
    nextPage.win.document.referrer = 'https://wear-run.com/'
    startTrackers(nextPage.win)
    trackerEvent(nextPage.win, 'inquiry_sent')
    while (nextPage.timers.length > 0) nextPage.timers.shift()?.()

    // The snippet queue carries ['register_for_session', attribution]: kept for this visit only.
    const phQueue = nextPage.win.posthog as unknown[]
    expect(phQueue).toContainEqual([
      'register_for_session',
      {
        $referrer: 'https://www.linkedin.com/feed/',
        $referring_domain: 'www.linkedin.com',
        $initial_referring_domain: 'www.linkedin.com',
        utm_source: 'linkedin',
        utm_medium: 'social',
      },
    ])

    const registered: Array<Record<string, unknown>> = []
    const captured: Array<[string, Record<string, unknown>]> = []
    nextPage.win.posthog = {
      register_for_session: (props: Record<string, unknown>) => registered.push(props),
      capture: (name: string, props: Record<string, unknown>) => captured.push([name, props]),
    }
    nextPage.scripts[1]?.onload?.()
    expect(registered).toEqual([
      {
        $referrer: 'https://www.linkedin.com/feed/',
        $referring_domain: 'www.linkedin.com',
        $initial_referring_domain: 'www.linkedin.com',
        utm_source: 'linkedin',
        utm_medium: 'social',
      },
    ])
    expect(captured).toEqual([
      [
        'inquiry_sent',
        {
          $referrer: 'https://www.linkedin.com/feed/',
          $referring_domain: 'www.linkedin.com',
          $initial_referring_domain: 'www.linkedin.com',
          utm_source: 'linkedin',
          utm_medium: 'social',
        },
      ],
    ])

    // Restricted browser where sessionStorage throws still captures in-memory attribution for the page.
    const restricted = beaconWindow({
      hostname: 'wear-run.com',
      href: 'https://wear-run.com/contact?utm_source=newsletter',
      pathname: '/contact',
    })
    Object.defineProperty(restricted.win, 'sessionStorage', {
      get() {
        throw new Error('SecurityError')
      },
    })
    restricted.win.localStorage = acceptedStore()
    restricted.win.document.referrer = 'https://chatgpt.com/'
    expect(() => startTrackers(restricted.win)).not.toThrow()
    trackerEvent(restricted.win, 'inquiry_sent')
    restricted.firePagehide()
    expect(restricted.beacons).toHaveLength(1)
    const restrictedProps = JSON.parse(restricted.beacons[0]?.body ?? '{}').properties
    expect(restrictedProps.$referring_domain).toBe('chatgpt.com')
    expect(restrictedProps.utm_source).toBe('newsletter')

    // Decline / cancelTrackers clears sessionStorage attribution, and forgets the landing (below).
    cancelTrackers(nextPage.win)
    expect(session.length).toBe(0)
  })

  it('records sanitized landingPage in ATTRIBUTION_STORAGE_KEY without altering PostHog register_for_session, and skips mid-session internal hops', () => {
    expect(ATTRIBUTION_STORAGE_KEY).toBe('run-attribution')

    // Viewer landing with UTMs records landingPage + PostHog fields under run-attribution.
    const session = fakeStorage()
    const viewer = beaconWindow({
      hostname: 'wear-run.com',
      href: 'https://wear-run.com/products/rxps/wine?utm_source=chatgpt.com',
      pathname: '/products/rxps/wine?utm_source=chatgpt.com#top',
    })
    viewer.win.sessionStorage = session
    viewer.win.localStorage = acceptedStore()
    viewer.win.document.referrer = 'https://chatgpt.com/c/123'
    startTrackers(viewer.win)
    expect(JSON.parse(session.getItem(ATTRIBUTION_STORAGE_KEY) ?? '{}')).toEqual({
      landingPage: '/products/rxps/wine',
      $referrer: 'https://chatgpt.com/c/123',
      $referring_domain: 'chatgpt.com',
      $initial_referring_domain: 'chatgpt.com',
      utm_source: 'chatgpt.com',
    })
    while (viewer.timers.length > 0) viewer.timers.shift()?.()
    const phQueue = viewer.win.posthog as unknown[]
    expect(phQueue).toContainEqual([
      'register_for_session',
      {
        $referrer: 'https://chatgpt.com/c/123',
        $referring_domain: 'chatgpt.com',
        $initial_referring_domain: 'chatgpt.com',
        utm_source: 'chatgpt.com',
      },
    ])

    // Direct landing on a garment page stores landingPage alone and does not register empty PostHog props.
    const directSession = fakeStorage()
    const directViewer = beaconWindow({
      hostname: 'wear-run.com',
      href: 'https://wear-run.com/products/rxps/wine',
      pathname: '/products/rxps/wine',
    })
    directViewer.win.sessionStorage = directSession
    directViewer.win.localStorage = acceptedStore()
    directViewer.win.document.referrer = ''
    startTrackers(directViewer.win)
    expect(JSON.parse(directSession.getItem(ATTRIBUTION_STORAGE_KEY) ?? '{}')).toEqual({
      landingPage: '/products/rxps/wine',
    })
    while (directViewer.timers.length > 0) directViewer.timers.shift()?.()
    const directPhQueue = directViewer.win.posthog as unknown[]
    expect(
      directPhQueue.some((entry) => Array.isArray(entry) && entry[0] === 'register_for_session'),
    ).toBe(false)

    // Delayed consent after an internal cross-app hop (viewer -> /contact, no UTMs, internal referrer)
    // must NOT write /contact as landingPage.
    const midSession = fakeStorage()
    const delayedContact = beaconWindow({
      hostname: 'wear-run.com',
      href: 'https://wear-run.com/contact',
      pathname: '/contact',
    })
    delayedContact.win.sessionStorage = midSession
    delayedContact.win.localStorage = acceptedStore()
    delayedContact.win.document.referrer = 'https://wear-run.com/products/rxps/wine'
    startTrackers(delayedContact.win)
    expect(midSession.getItem(ATTRIBUTION_STORAGE_KEY)).toBeNull()
  })

  /**
   * PostHog, left to itself, writes `document.referrer`'s host as the visit's source. For a page
   * reached from another of ours that is wear-run.com: 8 visits in the 30 days to 24 Dec 2026, one
   * with 3 contact taps, were counted as sent by our own site.
   */
  it('never lets PostHog name one of our own pages as the source of a visit', () => {
    const contactFrom = (referrer: string, record?: Record<string, string>) => {
      const page = beaconWindow({
        hostname: 'wear-run.com',
        href: 'https://wear-run.com/contact',
        pathname: '/contact',
      })
      const session = fakeStorage()
      if (record) session.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(record))
      page.win.sessionStorage = session
      page.win.localStorage = acceptedStore()
      page.win.document.referrer = referrer
      startTrackers(page.win)
      trackerEvent(page.win, 'contact_click', { method: 'whatsapp' })
      page.firePagehide()
      while (page.timers.length > 0) page.timers.shift()?.()
      const beacon = JSON.parse(page.beacons[0]?.body ?? '{}').properties
      return {
        registered: (page.win.posthog as unknown[]).filter(
          (entry) => Array.isArray(entry) && entry[0] === 'register_for_session',
        ),
        beacon: [beacon.$referrer, beacon.$referring_domain],
        kept: session.getItem(ATTRIBUTION_STORAGE_KEY),
      }
    }

    // Accept pressed on the second page: where the visit came from is lost, so it is unknown.
    for (const own of ['https://wear-run.com/pages/careers', 'https://cms.wear-run.help/x']) {
      expect(contactFrom(own)).toEqual({
        registered: [['register_for_session', { $referrer: '', $referring_domain: '' }]],
        beacon: ['', ''],
        kept: null,
      })
    }

    // Our record says the visit was typed or tapped open: PostHog's own word for that.
    const direct = contactFrom('https://wear-run.com/products/rxps/wine', { landingPage: '/' })
    expect(direct.registered).toEqual([
      ['register_for_session', { $referrer: '$direct', $referring_domain: '$direct' }],
    ])
    expect(direct.beacon).toEqual(['$direct', '$direct'])

    // A real source is still the source: a tagged link opened from an app, as PostHog records it.
    expect(
      contactFrom('https://wear-run.com/', { landingPage: '/', utm_source: 'chatgpt.com' })
        .registered,
    ).toEqual([
      [
        'register_for_session',
        { $referrer: '$direct', $referring_domain: '$direct', utm_source: 'chatgpt.com' },
      ],
    ])
    // With no referrer at all, PostHog is left to say so itself.
    expect(contactFrom('').registered).toEqual([])
  })

  it('never sends beacons from automated browsers (navigator.webdriver or HeadlessChrome / Chrome-Lighthouse)', () => {
    const webdriver = beaconWindow({
      hostname: 'wear-run.com',
      webdriver: true,
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0.0.0 Safari/537.36',
    })
    startTrackers(webdriver.win)
    trackerEvent(webdriver.win, 'contact_click', { method: 'whatsapp', location: 'contact_hero' })
    webdriver.firePagehide()
    webdriver.fireHidden()
    expect(webdriver.beacons).toHaveLength(0)
    expect(webdriver.fetches).toHaveLength(0)

    for (const ua of [
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Linux; Android 11; moto g power) AppleWebKit/537.36 Chrome-Lighthouse Safari/537.36',
    ]) {
      const headless = beaconWindow({
        hostname: 'wear-run.com',
        webdriver: false,
        userAgent: ua,
      })
      startTrackers(headless.win)
      trackerEvent(headless.win, 'inquiry_sent')
      headless.firePagehide()
      headless.fireHidden()
      expect(headless.beacons).toHaveLength(0)
      expect(headless.fetches).toHaveLength(0)
    }
  })

  it('derives $pathname from location.pathname or currentUrl and omits it when missing or invalid', () => {
    const persisted = {
      storedDistinctId: 'anon-path-1',
      storedSesid: [1765600000000, 'session-path-1', 1765599000000],
    }
    const fromHref = beaconWindow({
      hostname: 'wear-run.com',
      href: 'https://wear-run.com/products/rxps/wine?utm_source=ig#fit',
      ...persisted,
    })
    startTrackers(fromHref.win)
    trackerEvent(fromHref.win, 'ask_about_garment', { product: 'rxps', colour: 'wine' })
    fromHref.firePagehide()
    expect(JSON.parse(fromHref.beacons[0]?.body ?? '{}').properties.$pathname).toBe(
      '/products/rxps/wine',
    )

    const invalidHref = beaconWindow({
      hostname: 'wear-run.com',
      href: 'not-a-valid-url',
      ...persisted,
    })
    startTrackers(invalidHref.win)
    trackerEvent(invalidHref.win, 'inquiry_sent')
    invalidHref.firePagehide()
    const invalidProps = JSON.parse(invalidHref.beacons[0]?.body ?? '{}').properties
    expect(invalidProps.$pathname).toBeUndefined()
    expect(invalidProps.$host).toBe('wear-run.com')

    const missingHref = beaconWindow({
      hostname: 'wear-run.com',
      href: null,
      ...persisted,
    })
    startTrackers(missingHref.win)
    trackerEvent(missingHref.win, 'inquiry_sent')
    missingHref.firePagehide()
    const missingProps = JSON.parse(missingHref.beacons[0]?.body ?? '{}').properties
    expect(missingProps.$pathname).toBeUndefined()
    expect(missingProps.$current_url).toBeUndefined()
  })

  it('maps $device_type from userAgent and omits it when userAgent is absent', () => {
    const cases: Array<[string | undefined, string | undefined]> = [
      [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        'Desktop',
      ],
      [
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
        'Mobile',
      ],
      [
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
        'Mobile',
      ],
      [
        'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
        'Tablet',
      ],
      [
        'Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        'Tablet',
      ],
      [undefined, undefined],
      ['', undefined],
    ]
    for (const [ua, expected] of cases) {
      const ctx = beaconWindow({
        hostname: 'wear-run.com',
        storedDistinctId: 'anon-dev-1',
        storedSesid: [1765600000000, 'session-dev-1', 1765599000000],
        ...(ua !== undefined ? { userAgent: ua } : {}),
      })
      startTrackers(ctx.win)
      trackerEvent(ctx.win, 'inquiry_sent')
      ctx.firePagehide()
      const props = JSON.parse(ctx.beacons[0]?.body ?? '{}').properties
      expect(props.$device_type).toBe(expected)
    }
  })

  it('falls back to fetch with keepalive when sendBeacon is absent or returns false', () => {
    const persisted = {
      storedDistinctId: 'anon-fetch-1',
      storedSesid: [1765600000000, 'session-fetch-1', 1765599000000],
    }
    const noBeacon = beaconWindow({
      hostname: 'wear-run.com',
      hasSendBeacon: false,
      ...persisted,
    })
    startTrackers(noBeacon.win)
    trackerEvent(noBeacon.win, 'inquiry_sent')
    noBeacon.firePagehide()
    expect(noBeacon.fetches).toHaveLength(1)
    expect(noBeacon.fetches[0]?.url).toBe('/rw/capture/')
    expect(noBeacon.fetches[0]?.init.keepalive).toBe(true)
    expect(noBeacon.fetches[0]?.init.method).toBe('POST')

    const rejected = beaconWindow({
      hostname: 'wear-run.com',
      sendBeaconResult: false,
      ...persisted,
    })
    startTrackers(rejected.win)
    trackerEvent(rejected.win, 'inquiry_sent')
    rejected.firePagehide()
    expect(rejected.beacons).toHaveLength(1)
    expect(rejected.fetches).toHaveLength(1)
  })

  it('never sends beacons off wear-run.com', () => {
    for (const hostname of ['localhost', '127.0.0.1', 'wear-run.help', undefined]) {
      const ctx = beaconWindow({ hostname })
      startTrackers(ctx.win)
      trackerEvent(ctx.win, 'contact_click', { method: 'whatsapp', location: 'contact_hero' })
      ctx.firePagehide()
      ctx.fireHidden()
      expect(ctx.beacons).toHaveLength(0)
      expect(ctx.fetches).toHaveLength(0)
    }
  })

  it('never sends beacons before Accept, under GPC without Accept, or after Decline', () => {
    const unaccepted = beaconWindow({ hostname: 'wear-run.com' })
    trackerEvent(unaccepted.win, 'inquiry_sent')
    unaccepted.firePagehide()
    expect(unaccepted.beacons).toHaveLength(0)
    expect(unaccepted.fetches).toHaveLength(0)

    const gpcOnly = beaconWindow({ hostname: 'wear-run.com', gpc: true })
    expect(effectiveConsent(fakeStorage(), gpcOnly.win.navigator)).toBe('declined')
    trackerEvent(gpcOnly.win, 'contact_click', { method: 'whatsapp', location: 'contact_hero' })
    gpcOnly.firePagehide()
    expect(gpcOnly.beacons).toHaveLength(0)

    const declined = beaconWindow({ hostname: 'wear-run.com' })
    startTrackers(declined.win)
    trackerEvent(declined.win, 'contact_click', { method: 'whatsapp', location: 'contact_hero' })
    cancelTrackers(declined.win)
    declined.firePagehide()
    expect(declined.beacons).toHaveLength(0)
  })

  it('never double-sends: beacon then array.js load sends once, and posthog.capture then pagehide sends once', () => {
    // Path 1: hidden triggers beacon first, then array.js finishes loading.
    const beaconFirst = beaconWindow({
      hostname: 'wear-run.com',
      storedDistinctId: 'anon-dedup-1',
      storedSesid: [1765600000000, 'session-dedup-1', 1765599000000],
    })
    const captured1: Array<[string, Record<string, unknown>]> = []
    startTrackers(beaconFirst.win)
    trackerEvent(beaconFirst.win, 'contact_click', { method: 'whatsapp', location: 'contact_hero' })
    beaconFirst.fireHidden()
    expect(beaconFirst.beacons).toHaveLength(1)
    while (beaconFirst.timers.length > 0) beaconFirst.timers.shift()?.()
    beaconFirst.win.posthog = {
      capture: (name: string, props: Record<string, unknown>) => captured1.push([name, props]),
    }
    beaconFirst.scripts[1]?.onload?.()
    beaconFirst.firePagehide()
    expect(captured1).toEqual([])
    expect(beaconFirst.beacons).toHaveLength(1)

    // Path 2: array.js loads first and captures, then pagehide fires.
    const captureFirst = beaconWindow({ hostname: 'wear-run.com' })
    const captured2: Array<[string, Record<string, unknown>]> = []
    startTrackers(captureFirst.win)
    trackerEvent(captureFirst.win, 'inquiry_sent')
    while (captureFirst.timers.length > 0) captureFirst.timers.shift()?.()
    captureFirst.win.posthog = {
      capture: (name: string, props: Record<string, unknown>) => captured2.push([name, props]),
    }
    captureFirst.scripts[1]?.onload?.()
    captureFirst.firePagehide()
    expect(captured2).toEqual([['inquiry_sent', {}]])
    expect(captureFirst.beacons).toHaveLength(0)
  })

  it('preserves win.posthog as `this` across onload flushes, loaderTiming, trackerEvent, and beacon deduplication', () => {
    type StrictCapture = Array<[string, Record<string, unknown>]>
    function strictPostHog(seen: StrictCapture) {
      return {
        qu: seen,
        capture(this: { qu: StrictCapture }, name: string, props: Record<string, unknown>) {
          this.qu.push([name, props])
        },
      }
    }

    // 1. Pre-boot array stub keeps queueing, then onload flush binds `this` to win.posthog.
    const seen1: StrictCapture = []
    const ctx1 = beaconWindow({ hostname: 'wear-run.com' })
    startTrackers(ctx1.win)
    loaderTiming(ctx1.win, 'curtain', 1420.4, 'ready')
    trackerEvent(ctx1.win, 'garment_3d_engaged', {
      garment_code: 'R-SNP',
      colour: 'Wine',
      trigger: 'dwell',
    })
    while (ctx1.timers.length > 0) ctx1.timers.shift()?.()
    expect(seen1).toEqual([])
    expect(ctx1.win.runPostHogQueue).toHaveLength(2)

    ctx1.win.posthog = strictPostHog(seen1)
    expect(ctx1.scripts[1]?.onload).toBeTypeOf('function')
    ctx1.scripts[1]?.onload?.()
    expect(seen1).toEqual([
      ['loader_timing', { loader: 'curtain', shown_ms: 1420, reason: 'ready' }],
      ['garment_3d_engaged', { garment_code: 'R-SNP', colour: 'Wine', trigger: 'dwell' }],
    ])
    expect(ctx1.win.runPostHogQueue).toEqual([])

    // 2. Immediate loaderTiming and trackerEvent calls after array.js boots preserve `this`.
    loaderTiming(ctx1.win, 'model_3d', 890, 'loaded')
    trackerEvent(ctx1.win, 'ask_about_garment', { garment_code: 'R-SNP', colour: 'Wine' })
    expect(seen1).toEqual([
      ['loader_timing', { loader: 'curtain', shown_ms: 1420, reason: 'ready' }],
      ['garment_3d_engaged', { garment_code: 'R-SNP', colour: 'Wine', trigger: 'dwell' }],
      ['loader_timing', { loader: 'model_3d', shown_ms: 890, reason: 'loaded' }],
      ['ask_about_garment', { garment_code: 'R-SNP', colour: 'Wine' }],
    ])

    // 3. pagehide/visibilitychange after array.js loads delegates to flushPostHogQueue without double-sending.
    const seen2: StrictCapture = []
    const ctx2 = beaconWindow({ hostname: 'wear-run.com' })
    startTrackers(ctx2.win)
    trackerEvent(ctx2.win, 'inquiry_sent')
    while (ctx2.timers.length > 0) ctx2.timers.shift()?.()
    ctx2.win.posthog = strictPostHog(seen2)
    ctx2.firePagehide()
    ctx2.fireHidden()
    expect(ctx2.scripts[1]?.onload).toBeTypeOf('function')
    ctx2.scripts[1]?.onload?.()
    expect(seen2).toEqual([['inquiry_sent', {}]])
    expect(ctx2.beacons).toHaveLength(0)
    expect(ctx2.win.runPostHogQueue).toEqual([])
  })

  it('isolates capture errors so remaining queued events still send, the queue clears, and callers never crash', () => {
    const seen: Array<[string, Record<string, unknown>]> = []
    const ctx = beaconWindow({ hostname: 'wear-run.com' })
    startTrackers(ctx.win)
    loaderTiming(ctx.win, 'curtain', 1000, 'ready')
    trackerEvent(ctx.win, 'inquiry_sent')
    trackerEvent(ctx.win, 'contact_click', { method: 'whatsapp', location: 'contact_hero' })
    while (ctx.timers.length > 0) ctx.timers.shift()?.()

    let calls = 0
    ctx.win.posthog = {
      qu: seen,
      capture(
        this: { qu: Array<[string, Record<string, unknown>]> },
        name: string,
        props: Record<string, unknown>,
      ) {
        calls += 1
        if (calls === 1) throw new Error('posthog internal error')
        this.qu.push([name, props])
      },
    }

    expect(ctx.scripts[1]?.onload).toBeTypeOf('function')
    expect(() => ctx.scripts[1]?.onload?.()).not.toThrow()
    expect(seen).toEqual([
      ['inquiry_sent', {}],
      ['contact_click', { method: 'whatsapp', location: 'contact_hero' }],
    ])
    expect(ctx.win.runPostHogQueue).toEqual([])

    // Immediate posthogCapture errors are also swallowed so callers like the viewer dwell timer never crash.
    ctx.win.posthog = {
      capture() {
        throw new Error('posthog immediate error')
      },
    }
    expect(() =>
      trackerEvent(ctx.win, 'garment_3d_engaged', {
        garment_code: 'R-SNP',
        colour: 'Wine',
        trigger: 'dwell',
      }),
    ).not.toThrow()
    expect(() => loaderTiming(ctx.win, 'model_3d', 500, 'ready')).not.toThrow()
  })
})

/**
 * Global Privacy Control (owner decision, 9 Dec 2026): with no stored answer, a browser sending it
 * is treated as having declined, the question is not shown and cannot be opened by hand. A stored
 * Accept wins, and its question stays reachable so the visitor can withdraw. Every case below runs
 * twice, with and without the signal, so each proves the signal is what changed the answer.
 */
describe('Global Privacy Control', () => {
  const jar = { hostname: 'wear-run.com', readCookies: () => '', writeCookie: () => {} }
  const gpc = { globalPrivacyControl: true }
  const noGpc = { globalPrivacyControl: false }

  it('counts only the exact `true` the spec defines; absent, false or junk is no signal', () => {
    expect(sendsGpc(gpc)).toBe(true)
    for (const nav of [
      noGpc,
      {},
      undefined,
      null,
      { globalPrivacyControl: 'true' },
      { globalPrivacyControl: 1 },
    ]) {
      expect(sendsGpc(nav)).toBe(false)
    }
  })

  it('no stored answer: GPC reads as Decline, without it the question is asked', () => {
    expect(effectiveConsent(fakeStorage(), gpc)).toBe('declined')
    expect(effectiveConsent(fakeStorage(), noGpc)).toBeNull()
    expect(effectiveConsent(fakeStorage(), undefined)).toBeNull()
  })

  it('writes nothing: "nothing is stored until you choose" stays true under GPC', () => {
    const storage = fakeStorage()
    effectiveConsent(storage, gpc)
    questionAvailable(storage, gpc)
    expect(storage.length).toBe(0)
  })

  it('a stored Accept wins over GPC, and a stored Decline stays a Decline', () => {
    expect(effectiveConsent(fakeStorage({ [CONSENT_STORAGE_KEY]: 'accepted' }), gpc)).toBe(
      'accepted',
    )
    expect(effectiveConsent(fakeStorage({ [CONSENT_STORAGE_KEY]: 'declined' }), gpc)).toBe(
      'declined',
    )
  })

  it('junk under the key is no answer, so GPC still decides (fails closed)', () => {
    expect(effectiveConsent(fakeStorage({ [CONSENT_STORAGE_KEY]: 'yes please' }), gpc)).toBe(
      'declined',
    )
  })

  it('the question can be opened by hand under GPC only by a visitor who accepted, to withdraw', () => {
    expect(questionAvailable(fakeStorage(), gpc)).toBe(false)
    expect(questionAvailable(fakeStorage({ [CONSENT_STORAGE_KEY]: 'declined' }), gpc)).toBe(false)
    expect(questionAvailable(fakeStorage({ [CONSENT_STORAGE_KEY]: 'accepted' }), gpc)).toBe(true)
    // Without GPC it always can, whatever the answer.
    for (const seed of [
      {},
      { [CONSENT_STORAGE_KEY]: 'declined' },
      { [CONSENT_STORAGE_KEY]: 'accepted' },
    ]) {
      expect(questionAvailable(fakeStorage(seed), noGpc)).toBe(true)
    }
  })

  it('a Back restore with no answer: GPC closes the question as declined and clears; without it nothing changes', () => {
    const withGpc = fakeWindow()
    withGpc.win.navigator = gpc
    const storage = fakeStorage({ apolloAnonId: 'x' })
    expect(restoreTrackers(withGpc.win, storage, jar)).toEqual({ answered: true, reload: false })
    expect(storage.getItem('apolloAnonId')).toBeNull()
    expect(withGpc.scripts).toHaveLength(0)

    const without = fakeWindow()
    without.win.navigator = noGpc
    const kept = fakeStorage({ apolloAnonId: 'x' })
    expect(restoreTrackers(without.win, kept, jar)).toEqual({ answered: false, reload: false })
    expect(kept.getItem('apolloAnonId')).toBe('x')
  })

  it('a Back restore with a stored Accept under GPC still starts the four trackers', () => {
    const { win, scripts } = fakeWindow()
    win.navigator = gpc
    const storage = fakeStorage({ [CONSENT_STORAGE_KEY]: 'accepted' })
    expect(restoreTrackers(win, storage, jar)).toEqual({ answered: true, reload: false })
    expect(scripts).toHaveLength(4)
  })

  it('another tab cleared the storage while this one runs on an Accept: GPC stops it (reload), without GPC it keeps asking', () => {
    const withGpc = fakeWindow()
    withGpc.win.navigator = gpc
    const storage = fakeStorage()
    acceptTrackers(withGpc.win, storage)
    storage.removeItem(CONSENT_STORAGE_KEY)
    expect(followOtherTab({ key: null }, withGpc.win, storage, jar)).toEqual({
      answered: true,
      reload: true,
    })

    const without = fakeWindow()
    without.win.navigator = noGpc
    const other = fakeStorage()
    acceptTrackers(without.win, other)
    other.removeItem(CONSENT_STORAGE_KEY)
    expect(followOtherTab({ key: null }, without.win, other, jar)).toEqual({
      answered: false,
      reload: false,
    })
  })

  it('another tab accepted under GPC: that explicit Accept starts the trackers here too', () => {
    const { win, scripts } = fakeWindow()
    win.navigator = gpc
    const storage = fakeStorage({ [CONSENT_STORAGE_KEY]: 'accepted' })
    expect(followOtherTab({ key: CONSENT_STORAGE_KEY }, win, storage, jar)).toEqual({
      answered: true,
      reload: false,
    })
    expect(scripts).toHaveLength(4)
  })

  it('gpc.json says the site honours it, in the shape the spec reads', () => {
    expect(GPC_SUPPORT).toEqual({ gpc: true, lastUpdate: '2026-12-09' })
    expect(Object.isFrozen(GPC_SUPPORT)).toBe(true)
  })
})

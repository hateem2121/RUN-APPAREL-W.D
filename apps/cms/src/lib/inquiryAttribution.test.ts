import {
  ATTRIBUTION_STORAGE_KEY as SHARED_ATTRIBUTION_KEY,
  captureVisitSource,
  CONSENT_STORAGE_KEY,
  noteLanding,
  type TrackerWindow,
} from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'
import {
  AI_SEARCH_DOMAINS,
  ATTRIBUTION_MAX_LENGTHS,
  ATTRIBUTION_STORAGE_KEY,
  type AttributionWindowLike,
  captureEntryAttribution,
  pageBeforeContact,
  type EntryAttribution,
  deriveAcquisitionChannel,
  extractInquiryAttribution,
  normalizeReferrerDomain,
  readEntryAttribution,
  sanitizeAttributionPath,
} from './inquiryAttribution'

function makeMemoryStorage() {
  const store = new Map<string, string>()
  return {
    store,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
  }
}

describe('deriveAcquisitionChannel', () => {
  it.each(AI_SEARCH_DOMAINS)('classifies AI referring domain %s as AI Search', (domain) => {
    expect(deriveAcquisitionChannel({ utmSource: '', utmMedium: '', referrerDomain: domain })).toBe(
      'AI Search',
    )
  })

  it.each(AI_SEARCH_DOMAINS)('classifies AI utm_source %s as AI Search', (domain) => {
    expect(deriveAcquisitionChannel({ utmSource: domain, utmMedium: '', referrerDomain: '' })).toBe(
      'AI Search',
    )
  })

  it.each(['ChatGPT', 'openai', 'perplexity', 'claude', 'gemini', 'copilot', 'www.chatgpt.com'])(
    'classifies AI utm_source variant %s as AI Search',
    (utmSource) => {
      expect(deriveAcquisitionChannel({ utmSource, utmMedium: '', referrerDomain: '' })).toBe(
        'AI Search',
      )
    },
  )

  it('classifies subdomains of AI domains as AI Search', () => {
    expect(
      deriveAcquisitionChannel({
        utmSource: '',
        utmMedium: '',
        referrerDomain: 'labs.perplexity.ai',
      }),
    ).toBe('AI Search')
  })

  it('classifies organic search, organic social, paid search, paid social, email, referral, and direct', () => {
    expect(
      deriveAcquisitionChannel({ utmSource: '', utmMedium: '', referrerDomain: 'google.co.uk' }),
    ).toBe('Organic Search')
    expect(
      deriveAcquisitionChannel({ utmSource: 'yandex', utmMedium: '', referrerDomain: '' }),
    ).toBe('Organic Search')
    expect(
      deriveAcquisitionChannel({ utmSource: '', utmMedium: '', referrerDomain: 'linkedin.com' }),
    ).toBe('Organic Social')
    expect(
      deriveAcquisitionChannel({ utmSource: 'google', utmMedium: 'cpc', referrerDomain: '' }),
    ).toBe('Paid Search')
    expect(
      deriveAcquisitionChannel({ utmSource: 'linkedin', utmMedium: 'cpc', referrerDomain: '' }),
    ).toBe('Paid Social')
    expect(
      deriveAcquisitionChannel({ utmSource: 'meta', utmMedium: 'paid_social', referrerDomain: '' }),
    ).toBe('Paid Social')
    expect(
      deriveAcquisitionChannel({ utmSource: 'newsletter', utmMedium: 'email', referrerDomain: '' }),
    ).toBe('Email')
    expect(
      deriveAcquisitionChannel({
        utmSource: '',
        utmMedium: '',
        referrerDomain: 'sourcing-directory.example',
      }),
    ).toBe('Referral')
    expect(deriveAcquisitionChannel({ utmSource: '', utmMedium: '', referrerDomain: '' })).toBe(
      'Direct',
    )
  })
})

describe('sanitizeAttributionPath', () => {
  it('keeps clean root-relative paths and strips query and hash', () => {
    expect(
      sanitizeAttributionPath('/custom-outerwear-manufacturer?utm_source=chatgpt.com#top', 240),
    ).toBe('/custom-outerwear-manufacturer')
  })

  it('rejects protocol-relative URLs, full URLs, and non-path strings', () => {
    expect(sanitizeAttributionPath('//evil.example/phish', 240)).toBe('')
    expect(sanitizeAttributionPath('https://wear-run.com/contact', 240)).toBe('')
    expect(sanitizeAttributionPath('javascript:alert(1)', 240)).toBe('')
    expect(sanitizeAttributionPath('', 240)).toBe('')
    expect(sanitizeAttributionPath(null, 240)).toBe('')
  })

  it('clamps over-long paths to the maximum length', () => {
    const longPath = `/${'a'.repeat(500)}`
    expect(sanitizeAttributionPath(longPath, ATTRIBUTION_MAX_LENGTHS.landingPage)).toHaveLength(
      ATTRIBUTION_MAX_LENGTHS.landingPage,
    )
  })
})

describe('normalizeReferrerDomain', () => {
  it('extracts and lowercases the host from a full URL, stripping www.', () => {
    expect(normalizeReferrerDomain('https://www.ChatGPT.com/c/abc?x=1')).toBe('chatgpt.com')
    expect(normalizeReferrerDomain('www.perplexity.ai')).toBe('perplexity.ai')
  })

  it('drops own-site hosts and malformed values', () => {
    expect(normalizeReferrerDomain('https://wear-run.com/products')).toBe('')
    expect(normalizeReferrerDomain('https://www.wear-run.com/')).toBe('')
    expect(normalizeReferrerDomain('https://wear-run.help/')).toBe('')
    expect(normalizeReferrerDomain('https://example.test/page', 160, 'example.test')).toBe('')
    expect(normalizeReferrerDomain('not a host!')).toBe('')
    expect(normalizeReferrerDomain('localhost')).toBe('')
  })

  it('rejects hostnames exceeding the maximum length', () => {
    expect(normalizeReferrerDomain(`${'a'.repeat(200)}.com`)).toBe('')
  })
})

describe('extractInquiryAttribution', () => {
  it('derives acquisitionChannel server-side and ignores client-tampered channel or locale', () => {
    const attr = extractInquiryAttribution(
      {
        acquisitionChannel: 'Injected Channel',
        locale: 'fr',
        landingPage: '/custom-outerwear-manufacturer?utm_source=chatgpt.com',
        sourcePage: '/contact',
        referrerDomain: 'https://www.chatgpt.com/c/123',
        utmSource: 'chatgpt.com',
        utmMedium: 'referral',
        utmCampaign: 'q1-outerwear',
      },
      { locale: 'en', fallbackSourcePage: '/contact' },
    )
    expect(attr).toEqual({
      acquisitionChannel: 'AI Search',
      landingPage: '/custom-outerwear-manufacturer',
      sourcePage: '/contact',
      referrerDomain: 'chatgpt.com',
      utmSource: 'chatgpt.com',
      utmMedium: 'referral',
      utmCampaign: 'q1-outerwear',
      locale: 'en',
    })
  })

  it('clamps UTM fields and falls back to fallbackSourcePage when sourcePage is missing', () => {
    const attr = extractInquiryAttribution(
      {
        landingPage: '/ru',
        utmSource: 's'.repeat(300),
        utmMedium: 'm'.repeat(300),
        utmCampaign: 'c'.repeat(300),
      },
      { locale: 'ru', fallbackSourcePage: '/ru/contact' },
    )
    expect(attr.utmSource).toHaveLength(ATTRIBUTION_MAX_LENGTHS.utmSource)
    expect(attr.utmMedium).toHaveLength(ATTRIBUTION_MAX_LENGTHS.utmMedium)
    expect(attr.utmCampaign).toHaveLength(ATTRIBUTION_MAX_LENGTHS.utmCampaign)
    expect(attr.sourcePage).toBe('/ru/contact')
    expect(attr.locale).toBe('ru')
    expect(attr.acquisitionChannel).toBe('Referral')
  })

  it('records no channel when no source was recorded, and Direct only for an accepted direct visit (owner, 19 Dec 2026)', () => {
    const options = { locale: 'en' as const, fallbackSourcePage: '/contact' }
    // A visitor who declined: the form sends empty source fields.
    expect(extractInquiryAttribution({}, options).acquisitionChannel).toBeUndefined()
    // An accepted visitor who typed the address: a landing page, nothing else.
    expect(extractInquiryAttribution({ landingPage: '/' }, options).acquisitionChannel).toBe(
      'Direct',
    )
  })
})

/** localStorage holding the visitor's answer to the cookie question, as the site writes it. */
function answered(choice: 'accepted' | 'declined') {
  const store = new Map<string, string>()
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    key: (index: number) => [...store.keys()][index] ?? null,
    get length() {
      return store.size
    },
  }
  storage.setItem(CONSENT_STORAGE_KEY, choice)
  return storage
}

describe('captureEntryAttribution & readEntryAttribution', () => {
  it('uses the shared run-attribution key and reads viewer-written PostHog fields', () => {
    expect(ATTRIBUTION_STORAGE_KEY).toBe('run-attribution')
    expect(ATTRIBUTION_STORAGE_KEY).toBe(SHARED_ATTRIBUTION_KEY)

    const storage = makeMemoryStorage()
    storage.setItem(
      ATTRIBUTION_STORAGE_KEY,
      JSON.stringify({
        landingPage: '/products/rxps/wine',
        $referrer: 'https://chatgpt.com/c/thread-42',
        $referring_domain: 'www.chatgpt.com',
        $initial_referring_domain: 'www.chatgpt.com',
        utm_source: 'chatgpt.com',
        utm_medium: 'referral',
        utm_campaign: 'garment-3d',
      }),
    )

    const contactWin: AttributionWindowLike = {
      location: { pathname: '/contact', search: '', hostname: 'wear-run.com' },
      document: { referrer: 'https://wear-run.com/products/rxps/wine' },
      sessionStorage: storage,
      localStorage: answered('accepted'),
    }

    const expected = {
      landingPage: '/products/rxps/wine',
      referrerDomain: 'chatgpt.com',
      utmSource: 'chatgpt.com',
      utmMedium: 'referral',
      utmCampaign: 'garment-3d',
    }
    expect(readEntryAttribution(contactWin)).toEqual(expected)
    expect(captureEntryAttribution(contactWin)).toEqual(expected)
  })

  /** One document, as a browser keeps it: its address moves without a reload, its referrer does not. */
  const visit = (
    landing: { pathname: string; search: string },
    referrer = '',
    { storage = makeMemoryStorage(), navigation = 'navigate' } = {},
  ) => {
    const session = {
      getItem: storage.getItem.bind(storage),
      setItem: storage.setItem.bind(storage),
      removeItem: (key: string) => void storage.store.delete(key),
    }
    const win = {
      location: { ...landing, hostname: 'wear-run.com' },
      document: { referrer },
      sessionStorage: session,
      localStorage: undefined as unknown,
      performance: { getEntriesByType: () => [{ type: navigation }] },
    }
    noteLanding(win as unknown as TrackerWindow)
    return {
      win: win as unknown as AttributionWindowLike,
      storage,
      stored: () => [...storage.store.keys()],
      record: () => JSON.parse(storage.store.get(ATTRIBUTION_STORAGE_KEY) ?? '{}'),
      goTo: (pathname: string) => {
        win.location = { pathname, search: '', hostname: 'wear-run.com' }
      },
      answer: (choice: 'accepted' | 'declined') => {
        win.localStorage = answered(choice)
        // What Decline does to a page's memory (consent.ts cancelTrackers; consent.test.ts holds it).
        if (choice === 'declined') (win as unknown as TrackerWindow).runLanding = null
      },
    }
  }
  const channel = (entry: EntryAttribution) =>
    extractInquiryAttribution(entry, { locale: 'en', fallbackSourcePage: '/contact' })
      .acquisitionChannel

  it('an Accept on a later page still names the page and campaign the visit began on', () => {
    const page = visit({ pathname: '/products/rxps/wine', search: '?utm_source=chatgpt.com' })
    page.goTo('/products/rxps/black') // a colour tap: the address loses its utm_…
    expect(captureEntryAttribution(page.win).landingPage).toBe('')
    expect(page.stored()).toEqual([]) // nothing before the answer
    page.answer('accepted')
    const entry = captureEntryAttribution(page.win)
    expect(entry).toMatchObject({ landingPage: '/products/rxps/wine', utmSource: 'chatgpt.com' })
    expect(channel(entry)).not.toBe('Direct')
  })

  it('reading the record for an inquiry leaves PostHog’s half of it whole', () => {
    const page = visit({ pathname: '/', search: '?utm_source=google' }, 'https://www.google.com/')
    page.answer('accepted')
    captureVisitSource(page.win as unknown as TrackerWindow) // the banner starts the trackers first
    captureEntryAttribution(page.win)
    expect(page.record()).toMatchObject({
      landingPage: '/',
      $referring_domain: 'www.google.com',
      utm_source: 'google',
    })
  })

  it('Decline, a move inside the site, then Accept records no source, never "Direct"', () => {
    const page = visit({ pathname: '/', search: '?utm_source=google' })
    page.answer('declined')
    page.goTo('/contact')
    page.answer('accepted')
    const entry = captureEntryAttribution(page.win)
    expect(entry.landingPage).toBe('')
    expect(channel(entry)).toBeUndefined()
    expect(page.stored()).toEqual([])
  })

  it.each(['reload', 'back_forward'])(
    'a page reached by %s with nothing recorded is not "Direct"',
    (navigation) => {
      // Arrived with a campaign, the address changed, then reloaded before (or after) the answer.
      const page = visit({ pathname: '/products/rxps/black', search: '' }, '', { navigation })
      page.answer('accepted')
      expect(channel(captureEntryAttribution(page.win))).toBeUndefined()
      expect(page.stored()).toEqual([])
      // A reload that still carries the campaign keeps it.
      const tagged = visit({ pathname: '/', search: '?utm_source=google' }, '', { navigation })
      tagged.answer('accepted')
      expect(captureEntryAttribution(tagged.win).utmSource).toBe('google')
    },
  )

  it('a second arrival in the same tab does not mix into the first one’s record', () => {
    const first = visit({ pathname: '/', search: '' }, 'https://www.linkedin.com/')
    first.answer('accepted')
    const entry = captureEntryAttribution(first.win)
    expect(channel(entry)).toBe('Organic Social')
    const second = visit(
      { pathname: '/contact', search: '?utm_source=google&utm_medium=cpc' },
      'https://www.google.com/',
      { storage: first.storage },
    )
    second.answer('accepted')
    expect(captureEntryAttribution(second.win)).toEqual(entry)
  })

  it('returns NO_ENTRY for delayed-consent mid-session internal hops so /contact is not labeled Direct', () => {
    const storage = makeMemoryStorage()
    const midSessionContact: AttributionWindowLike = {
      location: { pathname: '/contact', search: '', hostname: 'wear-run.com' },
      document: { referrer: 'https://wear-run.com/products/rxps/wine' },
      sessionStorage: storage,
      localStorage: answered('accepted'),
    }
    const entry = captureEntryAttribution(midSessionContact)
    expect(entry).toEqual({
      landingPage: '',
      referrerDomain: '',
      utmSource: '',
      utmMedium: '',
      utmCampaign: '',
    })
    expect([...storage.store.keys()]).toEqual([])
    expect(
      extractInquiryAttribution(entry, { locale: 'en', fallbackSourcePage: '/contact' })
        .acquisitionChannel,
    ).toBeUndefined()

    // Direct arrival on /contact (empty referrer) still records /contact as Direct after Accept.
    const directContact: AttributionWindowLike = {
      location: { pathname: '/contact', search: '', hostname: 'wear-run.com' },
      document: { referrer: '' },
      sessionStorage: storage,
      localStorage: answered('accepted'),
    }
    const directEntry = captureEntryAttribution(directContact)
    expect(directEntry.landingPage).toBe('/contact')
    expect(
      extractInquiryAttribution(directEntry, { locale: 'en', fallbackSourcePage: '/contact' })
        .acquisitionChannel,
    ).toBe('Direct')
  })

  it('reads and stores nothing until the cookie question is answered Accept (owner, 19 Dec 2026)', () => {
    const landing = (extra: Partial<AttributionWindowLike>): AttributionWindowLike => ({
      location: {
        pathname: '/custom-outerwear-manufacturer',
        search: '?utm_source=google',
        hostname: 'wear-run.com',
      },
      document: { referrer: 'https://www.google.com/' },
      ...extra,
    })
    const empty = {
      landingPage: '',
      referrerDomain: '',
      utmSource: '',
      utmMedium: '',
      utmCampaign: '',
    }
    // No answer yet, a Decline, and Global Privacy Control with no stored Accept.
    for (const extra of [
      {},
      { localStorage: answered('declined') },
      { navigator: { globalPrivacyControl: true } },
    ]) {
      const storage = makeMemoryStorage()
      const win = landing({ ...extra, sessionStorage: storage })
      expect(captureEntryAttribution(win)).toEqual(empty)
      expect([...storage.store.keys()]).toEqual([])
      storage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify({ landingPage: '/x' }))
      expect(readEntryAttribution(win)).toBeNull()
    }
    // A stored Accept wins over Global Privacy Control.
    const storage = makeMemoryStorage()
    const accepted = landing({
      localStorage: answered('accepted'),
      navigator: { globalPrivacyControl: true },
      sessionStorage: storage,
    })
    expect(captureEntryAttribution(accepted).utmSource).toBe('google')
    expect([...storage.store.keys()]).toEqual([ATTRIBUTION_STORAGE_KEY])
  })

  it('captures first-touch entry metadata into sessionStorage and preserves it across pages', () => {
    const storage = makeMemoryStorage()
    const landingWin: AttributionWindowLike = {
      location: {
        pathname: '/custom-outerwear-manufacturer',
        search: '?utm_source=chatgpt.com&utm_medium=ai&utm_campaign=outerwear',
        hostname: 'wear-run.com',
      },
      document: { referrer: 'https://chatgpt.com/c/thread-1' },
      sessionStorage: storage,
      localStorage: answered('accepted'),
    }

    const first = captureEntryAttribution(landingWin)
    expect(first).toEqual({
      landingPage: '/custom-outerwear-manufacturer',
      referrerDomain: 'chatgpt.com',
      utmSource: 'chatgpt.com',
      utmMedium: 'ai',
      utmCampaign: 'outerwear',
    })
    expect([...storage.store.keys()]).toEqual([ATTRIBUTION_STORAGE_KEY])

    // Navigating to /contact internally must NOT overwrite the first-touch entry.
    const contactWin: AttributionWindowLike = {
      location: { pathname: '/contact', search: '', hostname: 'wear-run.com' },
      document: { referrer: 'https://wear-run.com/custom-outerwear-manufacturer' },
      sessionStorage: storage,
      localStorage: answered('accepted'),
    }
    const second = captureEntryAttribution(contactWin)
    expect(second).toEqual(first)
    expect(readEntryAttribution(contactWin)).toEqual(first)
  })

  it('falls back cleanly when sessionStorage throws or contains corrupt JSON', () => {
    const brokenStorage = {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    const win: AttributionWindowLike = {
      location: {
        pathname: '/custom-outerwear-manufacturer',
        search: '?utm_source=chatgpt.com',
        hostname: 'wear-run.com',
      },
      document: { referrer: '' },
      sessionStorage: brokenStorage,
      localStorage: answered('accepted'),
    }
    expect(captureEntryAttribution(win)).toEqual({
      landingPage: '/custom-outerwear-manufacturer',
      referrerDomain: '',
      utmSource: 'chatgpt.com',
      utmMedium: '',
      utmCampaign: '',
    })
    expect(readEntryAttribution(win)).toBeNull()

    const corruptStorage = makeMemoryStorage()
    corruptStorage.setItem(ATTRIBUTION_STORAGE_KEY, '{not-json')
    expect(
      readEntryAttribution({ sessionStorage: corruptStorage, localStorage: answered('accepted') }),
    ).toBeNull()
  })
})

/**
 * Every inquiry said it came from /contact, the form's own page (24 Dec 2026). The team now sees the
 * page before it, only for a visitor who accepted (owner, that day), and nothing new is stored: the
 * browser already keeps this tab's own list of our pages (the Navigation API).
 */
describe('pageBeforeContact', () => {
  const at = (
    urls: readonly (string | null)[],
    { index = urls.length - 1, answer = 'accepted' as 'accepted' | 'declined', referrer = '' } = {},
  ): AttributionWindowLike => ({
    location: { pathname: '/contact', search: '', hostname: 'wear-run.com' },
    document: { referrer },
    localStorage: answered(answer),
    navigation: {
      currentEntry: { index },
      entries: () => urls.map((url) => ({ url: url && `https://wear-run.com${url}` })),
    },
  })

  it('is the last page that is not the contact page, without its query', () => {
    expect(pageBeforeContact(at(['/', '/products/r-taz/coral?utm_source=x', '/contact']))).toBe(
      '/products/r-taz/coral',
    )
    // A tap on "Start a conversation", a change of language and a refused Send are all still contact.
    expect(
      pageBeforeContact(
        at(['/guides/aql-inspection', '/contact#inquiry', '/ru/contact', '/contact?error=invalid']),
      ),
    ).toBe('/guides/aql-inspection')
    // Back from a later page: what is ahead in the list does not count.
    expect(pageBeforeContact(at(['/press', '/contact', '/faq'], { index: 1 }))).toBe('/press')
  })

  it('is empty for a visitor who arrived on it, and for one who did not accept', () => {
    expect(pageBeforeContact(at(['/contact']))).toBe('')
    expect(pageBeforeContact(at([null, '/contact']))).toBe('')
    expect(pageBeforeContact(at(['/press', '/contact'], { answer: 'declined' }))).toBe('')
  })

  it('in a new tab, is the page that opened it', () => {
    const referrer = 'https://wear-run.com/products/kaizen/orange'
    expect(pageBeforeContact(at(['/contact'], { referrer }))).toBe('/products/kaizen/orange')
    // The tab's own list comes first: the referrer still names the page before the tab's first one.
    expect(pageBeforeContact(at(['/contact', '/faq', '/contact'], { referrer }))).toBe('/faq')
    // Another site's address is the source of the visit, never one of our pages.
    expect(pageBeforeContact(at(['/contact'], { referrer: 'https://google.com/search' }))).toBe('')
    expect(pageBeforeContact(at(['/contact'], { referrer: 'https://wear-run.com/contact' }))).toBe(
      '',
    )
  })

  it('names nothing in a browser without the list: its referrer can be two pages back', () => {
    const { navigation: _none, ...older } = at([], { referrer: 'https://wear-run.com/press' })
    expect(pageBeforeContact(older)).toBe('')
  })
})

/** The visit of 26 Dec 2026: a link in Google's AI answer, no referrer, an inquiry filed as Direct. */
describe('a visit from a link in Google’s AI answers', () => {
  const visit = (search: string) => {
    const sessionStorage = makeMemoryStorage()
    const localStorage = makeMemoryStorage()
    localStorage.setItem(CONSENT_STORAGE_KEY, 'accepted')
    const win = {
      location: { pathname: '/low-moq-sportswear-manufacturer', search, hostname: 'wear-run.com' },
      document: { referrer: '' },
      sessionStorage,
      localStorage,
    }
    const entry = captureEntryAttribution(win as unknown as AttributionWindowLike)
    return extractInquiryAttribution({ ...entry }, { locale: 'en', fallbackSourcePage: '/contact' })
  }

  it('is AI Search, and names Google AI as its source', () => {
    const inquiry = visit('?googsrc=ai-uk')
    expect(inquiry.acquisitionChannel).toBe('AI Search')
    expect(inquiry.utmSource).toBe('google-ai')
    expect(inquiry.landingPage).toBe('/low-moq-sportswear-manufacturer')
  })

  it('gives way to a source the link names, and only an AI value counts', () => {
    expect(visit('?utm_source=linkedin&googsrc=ai-uk').acquisitionChannel).toBe('Organic Social')
    expect(visit('?googsrc=maps').acquisitionChannel).toBe('Direct')
    expect(visit('').acquisitionChannel).toBe('Direct')
  })
})

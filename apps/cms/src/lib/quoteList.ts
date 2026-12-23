import { MAX_QUOTE_GARMENTS, parseGarmentPairToken } from '@run-apparel/shared'
import { useSyncExternalStore } from 'react'

/**
 * The garments a buyer picks on /products to ask about together, as `slug:colour` (owner, 23 Dec 2026).
 *
 * ⚠️ KEPT IN THE PAGE'S OWN ADDRESS, NEVER ON THE DEVICE. The privacy notice says the site stores
 * nothing unless a visitor chooses, so there is no localStorage here: `#quote=…` brings the list back
 * on Back or a reload, and a `#` part is never sent to the server, so the kept page still answers.
 */
const MARK = '#quote='
const listeners = new Set<() => void>()
let picked: readonly string[] | null = null

/** The pairs an address holds: well-formed ones only, at most what one form takes. */
export function quoteFromHash(hash: string): readonly string[] {
  if (!hash.startsWith(MARK)) return []
  const pairs = hash
    .slice(MARK.length)
    .split(',')
    .map(parseGarmentPairToken)
    .flatMap((pair) => (pair ? [`${pair.productSlug}:${pair.colourSlug}`] : []))
  return [...new Set(pairs)].slice(0, MAX_QUOTE_GARMENTS)
}

/** The list with `pair` added, or taken out when it is already there. A full list takes no more. */
export function toggled(list: readonly string[], pair: string): readonly string[] {
  if (list.includes(pair)) return list.filter((each) => each !== pair)
  return list.length < MAX_QUOTE_GARMENTS ? [...list, pair] : list
}

const read = () => {
  picked ??= quoteFromHash(window.location.hash)
  return picked
}

export function toggleQuote(pair: string) {
  picked = toggled(read(), pair)
  const { pathname, search } = window.location
  // `null`, not `history.state`: Next's own state in it makes the router ignore the call and write its
  // old address back, and in Safari's engine Back then opened an empty list (e2e, 23 Dec 2026).
  window.history.replaceState(
    null,
    '',
    picked.length > 0 ? `${MARK}${picked.join(',')}` : `${pathname}${search}`,
  )
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The list, or `null` on the server and until the page's scripts have run. */
export const useQuoteList = () => useSyncExternalStore(subscribe, read, () => null)

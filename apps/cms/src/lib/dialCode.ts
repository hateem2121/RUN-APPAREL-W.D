import { COUNTRIES, type Country } from './dialCodes'

/**
 * The phone field's country code: filled from the chosen country, and editable (owner,
 * 2026-09-29). Pure, so the one rule that matters is a unit test rather than a feeling.
 *
 * ⚠️ AN EDIT WINS OVER THE COUNTRY, UNTIL THE BUYER CLEARS IT. A buyer in Dubai ordering for a
 * team in Canada may choose "Canada" and still want their own +971; if changing the country
 * then overwrote the code they typed, the form would be quietly correcting them. Clearing the
 * code field hands it back to the country, so there is always a way back to automatic.
 */
export type DialState = { dial: string; edited: boolean }

const BY_CODE = new Map(COUNTRIES.map((country) => [country.code, country]))

export function countryByCode(code: string): Country | undefined {
  return BY_CODE.get(code.trim().toUpperCase())
}

const RU_REGIONS =
  typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['ru'], { type: 'region' }) : null

/**
 * A country's Russian name (Russian section, 2026-11-15), from the browser's own `Intl.DisplayNames`
 * (Node has it too, so the page and the lookup agree): «Россия», «Пакистан». No word list ships.
 * A code it cannot name comes back unnamed, and the English name stands in.
 */
export function russianCountryName(country: Country): string {
  const name = RU_REGIONS?.of(country.code)
  return name && name !== country.code ? name : country.name
}

/**
 * Common short country names buyers type instead of the full ISO display name, in both languages.
 * Kept as whole-name entries in `BY_NAME` so partial prefixes (like "Paki") still never match.
 */
const COUNTRY_ALIASES: readonly (readonly [string, string])[] = [
  ['USA', 'US'],
  ['U.S.', 'US'],
  ['U.S.A.', 'US'],
  ['America', 'US'],
  ['США', 'US'],
  ['UK', 'GB'],
  ['U.K.', 'GB'],
  ['Great Britain', 'GB'],
  ['Britain', 'GB'],
  ['Великобритания', 'GB'],
  ['UAE', 'AE'],
  ['U.A.E.', 'AE'],
  ['ОАЭ', 'AE'],
  ['Holland', 'NL'],
  ['KSA', 'SA'],
  ['КСА', 'SA'],
  ['РФ', 'RU'],
]

// Both languages' names, exact ISO alpha-2 codes and common aliases find the country,
// so "US", "GB", "USA", "UK", "Great Britain" and «Россия» all fill the dial code.
const BY_NAME = new Map<string, Country>([
  ...COUNTRIES.map((country) => [country.code.toLowerCase(), country] as const),
  ...COUNTRIES.map((country) => [russianCountryName(country).toLowerCase(), country] as const),
  ...COUNTRIES.map((country) => [country.name.toLowerCase(), country] as const),
  ...COUNTRY_ALIASES.flatMap(([alias, code]) => {
    const country = BY_CODE.get(code)
    return country ? ([[alias.toLowerCase(), country]] as const) : []
  }),
])

/**
 * The country as the buyer typed it (polish D7: a box that suggests as you type, where a list
 * was). Only a whole name, ISO-2 code or curated alias counts, in any case: a half-typed "Paki"
 * must not fill a code.
 */
export function countryByName(name: string): Country | undefined {
  return BY_NAME.get(name.trim().replace(/\s+/g, ' ').toLowerCase())
}

/** The country changed. An unknown or empty country leaves nothing to fill in. */
export function nextDialCode(previous: DialState, countryCode: string): DialState {
  if (previous.edited) return previous
  return { dial: countryByCode(countryCode)?.dial ?? '', edited: false }
}

/** The buyer typed in the code field. An empty field is automatic again. */
export function editDialCode(value: string): DialState {
  return { dial: value, edited: value.trim() !== '' }
}

import { describe, expect, it } from 'vitest'
import { DOCUMENT_HOSTS, RETIRED_DOCUMENT_HOSTS } from '../../../../infra/apex-404/documents.js'
import { Products } from '../collections/Products'
import { CatalogueDefaults } from '../globals/CatalogueDefaults'
import { SiteSettings } from '../globals/SiteSettings'
import {
  PRIVATE_DOCUMENT_HOSTS,
  PRIVATE_LINK_MESSAGE,
  privateDocumentLinkError,
  privateHostInText,
  validateCatalogueUrl,
} from './privateDocumentLinks'

/**
 * The three "Catalogue link" fields are PUBLIC: the product API
 * (`/api/public/viewer/:product/:colourway`) emits `catalogueUrl` twice, measured
 * 2026-09-11. The most likely way a private document link leaks is not an attacker — it
 * is someone pasting the new link into the field whose label says "Catalogue link".
 * These tests keep that from saving.
 */
type Field = {
  name?: string
  validate?: (value: unknown) => unknown
  fields?: Field[]
  tabs?: { fields: Field[] }[]
}

/** A named field anywhere in a Payload field tree, tabs and groups included. */
function findField(fields: Field[], name: string): Field | undefined {
  for (const field of fields) {
    if (field.name === name) return field
    const nested = [...(field.fields ?? []), ...(field.tabs ?? []).flatMap((tab) => tab.fields)]
    const found = nested.length > 0 ? findField(nested, name) : undefined
    if (found) return found
  }
  return undefined
}

const PRIVATE = 'https://catalogue.wear-run.help/zzzz-yyyy-xxxx-wwww-vvvv-uuuu'

describe('privateDocumentLinkError', () => {
  it('guards exactly the hosts the Worker serves, plus the retired .help pair', () => {
    expect([...PRIVATE_DOCUMENT_HOSTS].sort()).toEqual(
      [...DOCUMENT_HOSTS, ...RETIRED_DOCUMENT_HOSTS].sort(),
    )
    // Named, not only derived: a wear-run.com link in a public field would be published
    // by the product API exactly as a wear-run.help one would (decided 2026-09-17). And a
    // .help link still carries the live code after that pair was retired (2026-12-01): the
    // same words open the wear-run.com address, so the guard keeps refusing it.
    expect(PRIVATE_DOCUMENT_HOSTS).toContain('catalogue.wear-run.com')
    expect(PRIVATE_DOCUMENT_HOSTS).toContain('profile.wear-run.com')
    expect(PRIVATE_DOCUMENT_HOSTS).toContain('catalogue.wear-run.help')
    expect(PRIVATE_DOCUMENT_HOSTS).toContain('profile.wear-run.help')
  })

  it.each([
    PRIVATE,
    'http://PROFILE.wear-run.help/tttt-ssss-rrrr-qqqq-pppp-oooo',
    'catalogue.wear-run.help/zzzz-yyyy-xxxx-wwww-vvvv-uuuu',
    'https://catalogue.wear-run.help./anything',
    '  https://profile.wear-run.help  ',
    // 2026-09-15: parsing the trimmed text as ONE url missed every one of these — the
    // private host was still in the text, just not where a single `new URL()` looked.
    'Catalogue: https://catalogue.wear-run.help/zzzz-yyyy-xxxx-wwww-vvvv-uuuu',
    'https://example.com/go?next=https://catalogue.wear-run.help/zzzz-yyyy',
    'https://wear-run.help/contact https://profile.wear-run.help/tttt-ssss-rrrr',
    'catalogue.wear-run.help:443/zzzz-yyyy-xxxx-wwww-vvvv-uuuu',
    // 2026-09-16 (re-review, New Breakage — this fix's own regression). Each of these
    // four is a host-NORMALISATION look-alike: a browser's `new URL()` resolves every
    // one to the exact private hostname, but the plain lower-cased text scan above
    // never sees "catalogue.wear-run.help" as a literal substring, so all four saved
    // once the earlier `new URL(text).hostname` parse was removed in favour of the
    // text scan alone.
    'https://catalogue%2ewear-run.help/x',
    'https://catalogue。wear-run.help/x',
    'https://cata­logue.wear-run.help/x',
    'https://ｃatalogue.wear-run.help/x',
    // The Outlook Safe Links shape: the private host is percent-encoded inside
    // ANOTHER host's query string. One percent-decode pass turns %3A%2F%2F back into
    // "://", and the literal private host then matches the plain text scan.
    'https://eur01.safelinks.protection.outlook.com/?url=https%3A%2F%2Fcatalogue.wear-run.help%2Fx&data=1',
    // 2026-09-17: the same document links on wear-run.com, in the same tricky shapes.
    'https://catalogue.wear-run.com/zzzz-yyyy-xxxx-wwww-vvvv-uuuu',
    'profile.wear-run.com/tttt-ssss-rrrr-qqqq-pppp-oooo',
    'Profile: https://PROFILE.wear-run.com/tttt-ssss-rrrr',
    'https://catalogue%2ewear-run.com/x',
    'https://eur01.safelinks.protection.outlook.com/?url=https%3A%2F%2Fprofile.wear-run.com%2Fx&data=1',
  ])('refuses %j', (value) => {
    expect(privateDocumentLinkError(value)).toBe(PRIVATE_LINK_MESSAGE)
  })

  /**
   * A negative control MUST run both ways (root CLAUDE.md). The "refuses %j" case
   * above proves the REAL guard catches the Safe Links shape; this proves a guard
   * reduced to text-scan-only (a) — without percent-decoding (b) or URL-token
   * hostname parsing (c) — would NOT: it recreates pattern (a) alone, locally, rather
   * than reaching into the module's internals.
   */
  describe('negative control: text-scan-only would let the Safe Links shape save', () => {
    it('the plain text scan, with no decoding and no URL-token parse, does not match it', () => {
      const safeLinks =
        'https://eur01.safelinks.protection.outlook.com/?url=https%3A%2F%2Fcatalogue.wear-run.help%2Fx&data=1'
      expect(privateHostInText(safeLinks.toLowerCase())).toBeNull()
    })
  })

  /**
   * The text scan compares whole host names, with no pattern built from them (2026-10-01:
   * GitHub's code scan flagged the host list flowing into a RegExp). A "whole host name"
   * is a maximal run of host characters, with one trailing dot allowed — exactly what the
   * old `(?<![a-z0-9.-])HOST\.?(?![a-z0-9.-])` pattern meant.
   */
  describe('privateHostInText', () => {
    it.each([
      ['see catalogue.wear-run.help/x', 'catalogue.wear-run.help'],
      ['profile.wear-run.com.', 'profile.wear-run.com'],
      ['(catalogue.wear-run.com)', 'catalogue.wear-run.com'],
    ])('finds the whole host in %j', (text, host) => {
      expect(privateHostInText(text)).toBe(host)
    })

    it.each([
      'xcatalogue.wear-run.help',
      'catalogue.wear-run.help.example.com',
      'catalogue.wear-run.help..',
      'catalogue-wear-run.help',
      'catalogue.wear-run.helpx',
    ])('does not find a look-alike in %j', (text) => {
      expect(privateHostInText(text)).toBeNull()
    })
  })

  it.each([
    'https://wear-run.help/catalogue',
    'https://viewer.wear-run.help/rxps/wine',
    'https://catalogue.wear-run.help.example.com/',
    // The company's other addresses are ordinary public ones — only the two document
    // hosts on each zone are private (2026-09-17).
    'https://wear-run.com/',
    'https://go.wear-run.com/anything',
    'https://catalogue.wear-run.com.example.com/',
    '',
    42,
    undefined,
  ])('lets %j through to the other rules', (value) => {
    expect(privateDocumentLinkError(value)).toBeNull()
  })
})

describe('validateCatalogueUrl', () => {
  it('keeps the rules the fields already had', () => {
    expect(validateCatalogueUrl('https://wear-run.help/catalogue')).toBe(true)
    expect(validateCatalogueUrl('')).toBe('A catalogue link is required.')
    expect(validateCatalogueUrl(undefined)).toBe('A catalogue link is required.')
    expect(validateCatalogueUrl('/catalogue')).toContain('https://')
  })

  it('refuses a private document link before anything else', () => {
    expect(validateCatalogueUrl(PRIVATE)).toBe(PRIVATE_LINK_MESSAGE)
  })
})

describe('all three public catalogue link fields use it', () => {
  it.each([
    ['Products', () => findField(Products.fields as Field[], 'catalogueUrl')],
    ['CatalogueDefaults', () => findField(CatalogueDefaults.fields as Field[], 'catalogueUrl')],
    ['SiteSettings', () => findField(SiteSettings.fields as Field[], 'catalogueUrl')],
  ])('%s refuses a private link and accepts an ordinary one', (_name, find) => {
    const validate = find()?.validate
    expect(validate, 'the catalogueUrl field has no validate').toBeTypeOf('function')
    expect(validate?.(PRIVATE)).toBe(PRIVATE_LINK_MESSAGE)
    expect(validate?.('https://wear-run.help/contact')).toBe(true)
  })

  it('the field finder can actually fail (negative control)', () => {
    expect(findField([{ name: 'a', tabs: [{ fields: [{ name: 'b' }] }] }], 'b')?.name).toBe('b')
    expect(findField([{ name: 'a' }], 'catalogueUrl')).toBeUndefined()
  })
})
